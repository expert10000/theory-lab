import type { BoseChainResult } from "../contracts/bose-chain";
import type { BoseChainQuenchJob, BoseChainQuenchRequest, BoseChainQuenchResult } from "../contracts/bose-chain-quench";
import { boseChainBasis, boseChainEigensystem } from "./bose-chain";

export function boseChainQuenchJob(source: BoseChainResult, sourceResultSha256: string,
  request: BoseChainQuenchRequest, jobId: string): BoseChainQuenchJob {
  const { sites, particles, interactionRatio } = source.model.parameters;
  if ((sites !== 3 && sites !== 4) || particles !== 2 || request.sourceRunId !== source.runId ||
      request.sourceResultSha256 !== sourceResultSha256)
    throw new Error("Quench requires an exact saved 3–4-site, N=2 chain ground state");
  return { schema: "quantum-bose-chain-quench-job/v1", jobId, engine: "native",
    source: { runId: source.runId, resultSha256: sourceResultSha256 },
    model: { type: "bose_hubbard_chain_quench", parameters: {
      sites, particles: 2, initialRatio: interactionRatio, targetRatio: request.targetRatio,
      hopping: 1, boundary: "open" } },
    grid: { duration: request.duration, samples: request.samples, timeUnits: "hbar/J" },
    initial: { groundEnergyJ: source.spectrum.energies[0], gapJ: source.spectrum.gap,
      amplitudes: [...source.states[0].amplitudes] } };
}

const close = (actual: number, expected: number, tolerance = 2e-7) =>
  Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance * (1 + Math.abs(expected));

/** Independently re-evolve and recompute every retained sample before display. */
export function consistentBoseChainQuenchResult(job: BoseChainQuenchJob,
  result: BoseChainQuenchResult): boolean {
  const { sites, initialRatio, targetRatio } = job.model.parameters;
  const basis = boseChainBasis(sites, 2), size = basis.length;
  if (result.jobId !== job.jobId || JSON.stringify(result.source) !== JSON.stringify(job.source) ||
      JSON.stringify(result.model) !== JSON.stringify(job.model) ||
      JSON.stringify(result.grid) !== JSON.stringify(job.grid) ||
      result.basis.occupations.length !== size ||
      result.basis.occupations.some((row, i) => row.length !== sites || row.some((n, j) => n !== basis[i][j])) ||
      result.rows.length !== job.grid.samples || job.initial.amplitudes.length !== size) return false;
  const initial = boseChainEigensystem(basis, initialRatio);
  const target = boseChainEigensystem(basis, targetRatio);
  if (!initial || !target || !close(job.initial.groundEnergyJ, initial.energies[0]) ||
      !close(job.initial.gapJ, initial.energies[1] - initial.energies[0])) return false;
  const a0 = job.initial.amplitudes;
  if (!close(a0.reduce((sum, v) => sum + v * v, 0), 1)) return false;
  const sourceProjection = initial.vectors[0].map((_, column) =>
    a0.reduce((sum, value, k) => sum + value * initial.vectors[k][column], 0));
  if (!close(Math.abs(sourceProjection[0]), 1) || sourceProjection.slice(1).some(v => !close(v, 0))) return false;
  const coefficients = target.vectors[0].map((_, column) =>
    a0.reduce((sum, value, k) => sum + value * target.vectors[k][column], 0));
  const lookup = new Map(basis.map((row, index) => [row.join(","), index]));
  let largestNorm = 0, largestEnergy = 0, firstEnergy = NaN;
  for (const [index, row] of result.rows.entries()) {
    const time = index * job.grid.duration / (job.grid.samples - 1);
    if (row.index !== index || !close(row.time, time, 1e-9) ||
        row.amplitudesRe.length !== size || row.amplitudesIm.length !== size ||
        row.occupation.length !== sites || row.coherenceRe.length !== sites - 1 ||
        row.coherenceIm.length !== sites - 1 || row.connectedDensity.length !== sites - 1) return false;
    for (let k = 0; k < size; k++) {
      let re = 0, im = 0;
      for (let column = 0; column < size; column++) {
        const phase = target.energies[column] * time;
        const weight = target.vectors[k][column] * coefficients[column];
        re += weight * Math.cos(phase);
        im -= weight * Math.sin(phase);
      }
      if (!close(row.amplitudesRe[k], re, 2e-6) || !close(row.amplitudesIm[k], im, 2e-6)) return false;
    }
    const probability = row.amplitudesRe.map((re, k) => re * re + row.amplitudesIm[k] ** 2);
    const norm = probability.reduce((sum, value) => sum + value, 0);
    const occupation = Array(sites).fill(0) as number[];
    for (let k = 0; k < size; k++) for (let site = 0; site < sites; site++)
      occupation[site] += probability[k] * basis[k][site];
    if (!close(row.norm, norm) || !close(norm, 1) ||
        occupation.some((value, site) => !close(row.occupation[site], value))) return false;
    let energy = 0;
    for (let k = 0; k < size; k++) {
      const occupations = basis[k];
      const diagonal = targetRatio * occupations.reduce((sum, n) => sum + n * (n - 1) / 2, 0);
      energy += diagonal * probability[k];
      for (let site = 0; site < sites - 1; site++) if (occupations[site + 1]) {
        const next = [...occupations]; next[site]++; next[site + 1]--;
        const neighbor = lookup.get(next.join(","))!;
        energy -= 2 * Math.sqrt((occupations[site] + 1) * occupations[site + 1]) *
          (row.amplitudesRe[k] * row.amplitudesRe[neighbor] +
           row.amplitudesIm[k] * row.amplitudesIm[neighbor]);
      }
    }
    if (!close(row.energyJ, energy)) return false;
    if (index === 0) firstEnergy = energy;
    largestNorm = Math.max(largestNorm, Math.abs(norm - 1));
    largestEnergy = Math.max(largestEnergy, Math.abs(energy - firstEnergy));
    for (let site = 0; site < sites - 1; site++) {
      let coherenceRe = 0, coherenceIm = 0, pair = 0;
      for (let k = 0; k < size; k++) {
        const occupations = basis[k];
        pair += probability[k] * occupations[site] * occupations[site + 1];
        if (!occupations[site + 1]) continue;
        const next = [...occupations]; next[site]++; next[site + 1]--;
        const neighbor = lookup.get(next.join(","))!;
        const factor = Math.sqrt((occupations[site] + 1) * occupations[site + 1]);
        coherenceRe += factor * (row.amplitudesRe[neighbor] * row.amplitudesRe[k] +
          row.amplitudesIm[neighbor] * row.amplitudesIm[k]);
        coherenceIm += factor * (row.amplitudesRe[neighbor] * row.amplitudesIm[k] -
          row.amplitudesIm[neighbor] * row.amplitudesRe[k]);
      }
      if (!close(row.coherenceRe[site], coherenceRe) || !close(row.coherenceIm[site], coherenceIm) ||
          !close(row.connectedDensity[site], pair - occupation[site] * occupation[site + 1])) return false;
    }
  }
  return close(result.diagnostics.postQuenchEnergyJ, firstEnergy, 1e-9) &&
    close(result.diagnostics.maximumNormDrift, largestNorm, 1e-12) &&
    close(result.diagnostics.maximumEnergyDriftJ, largestEnergy, 1e-12) &&
    largestNorm <= 1e-7 && largestEnergy <= 1e-7;
}
