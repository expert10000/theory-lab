import type { BoseChainJob, BoseChainResult, BoseChainState } from "../contracts/bose-chain";

export function boseChainJob(sites: number, particles: number, interactionRatio: number, jobId: string): BoseChainJob {
  return { schema: "quantum-bose-chain-job/v1", jobId, engine: "native",
    model: { type: "bose_hubbard_chain", parameters: { sites, particles, interactionRatio, hopping: 1, boundary: "open" } } };
}

export function boseChainBasis(sites: number, particles: number): number[][] {
  const rows: number[][] = [];
  function visit(prefix: number[], remaining: number) {
    if (prefix.length === sites - 1) { rows.push([...prefix, remaining]); return; }
    for (let n = 0; n <= remaining; n++) visit([...prefix, n], remaining - n);
  }
  visit([], particles);
  return rows;
}
const close = (actual: number, expected: number) =>
  Number.isFinite(actual) && Math.abs(actual - expected) <= 2e-7 * (1 + Math.abs(expected));

/** Independent small real-symmetric Jacobi eigensystem for stored levels and quenches. */
export function boseChainEigensystem(basis: number[][], ratio: number):
  { energies: number[]; vectors: number[][] } | null {
  const dimension = basis.length, sites = basis[0].length;
  const lookup = new Map(basis.map((row, index) => [row.join(","), index]));
  const matrix = Array.from({ length: dimension }, () => Array(dimension).fill(0) as number[]);
  const vectors: number[][] = Array.from({ length: dimension }, (_, i) =>
    Array.from({ length: dimension }, (_, j) => i === j ? 1 : 0));
  for (const [index, row] of basis.entries()) {
    matrix[index][index] = ratio * row.reduce((sum, n) => sum + n * (n - 1) / 2, 0);
    for (let site = 0; site < sites - 1; site++) {
      if (!row[site + 1]) continue;
      const next = [...row]; next[site]++; next[site + 1]--;
      const neighbor = lookup.get(next.join(","))!;
      const hopping = -Math.sqrt((row[site] + 1) * row[site + 1]);
      matrix[index][neighbor] = hopping;
      matrix[neighbor][index] = hopping;
    }
  }
  for (let sweep = 0; sweep < 80; sweep++) {
    let largest = 0;
    for (let p = 0; p < dimension; p++) for (let q = p + 1; q < dimension; q++) {
      const off = matrix[p][q];
      largest = Math.max(largest, Math.abs(off));
      if (Math.abs(off) < 1e-12) continue;
      const tau = (matrix[q][q] - matrix[p][p]) / (2 * off);
      const t = (tau < 0 ? -1 : 1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t), s = t * c;
      matrix[p][p] -= t * off;
      matrix[q][q] += t * off;
      matrix[p][q] = 0; matrix[q][p] = 0;
      for (let k = 0; k < dimension; k++) {
        if (k === p || k === q) continue;
        const kp = matrix[k][p], kq = matrix[k][q];
        matrix[k][p] = matrix[p][k] = c * kp - s * kq;
        matrix[k][q] = matrix[q][k] = s * kp + c * kq;
      }
      for (let k = 0; k < dimension; k++) {
        const kp = vectors[k][p], kq = vectors[k][q];
        vectors[k][p] = c * kp - s * kq;
        vectors[k][q] = s * kp + c * kq;
      }
    }
    if (largest < 1e-10) {
      const order = Array.from({ length: dimension }, (_, i) => i).sort((a, b) => matrix[a][a] - matrix[b][b]);
      return { energies: order.map(i => matrix[i][i]),
        vectors: vectors.map(row => order.map(i => row[i])) };
    }
  }
  return null;
}

function stateEvidence(basis: number[][], a: number[], ratio: number) {
  const sites = basis[0].length, lookup = new Map(basis.map((row, index) => [row.join(","), index]));
  const occupation = Array(sites).fill(0) as number[];
  const oneBody = Array.from({ length: sites }, () => Array(sites).fill(0) as number[]);
  const connectedDensity = Array.from({ length: sites }, () => Array(sites).fill(0) as number[]);
  const action = Array(basis.length).fill(0) as number[];
  for (let k = 0; k < basis.length; k++) {
    const row = basis[k], p = a[k] * a[k];
    for (let i = 0; i < sites; i++) occupation[i] += p * row[i];
    action[k] += ratio * row.reduce((sum, n) => sum + n * (n - 1) / 2, 0) * a[k];
    for (let i = 0; i < sites - 1; i++) {
      if (row[i + 1]) {
        const next = [...row]; next[i]++; next[i + 1]--;
        action[lookup.get(next.join(","))!] -= Math.sqrt((row[i] + 1) * row[i + 1]) * a[k];
      }
      if (row[i]) {
        const next = [...row]; next[i]--; next[i + 1]++;
        action[lookup.get(next.join(","))!] -= Math.sqrt(row[i] * (row[i + 1] + 1)) * a[k];
      }
    }
  }
  for (let i = 0; i < sites; i++) for (let j = 0; j < sites; j++) {
    oneBody[i][j] = i === j ? occupation[i] : basis.reduce((sum, row, k) => {
      if (!row[j]) return sum;
      const next = [...row]; next[i]++; next[j]--;
      return sum + a[lookup.get(next.join(","))!] * a[k] * Math.sqrt((row[i] + 1) * row[j]);
    }, 0);
    connectedDensity[i][j] = basis.reduce((sum, row, k) => sum + a[k] * a[k] * row[i] * row[j], 0)
      - occupation[i] * occupation[j];
  }
  return { occupation, oneBody, connectedDensity, action };
}

function consistentState(state: BoseChainState, index: number, basis: number[][],
  energy: number, ratio: number): boolean {
  const a = state.amplitudes, sites = basis[0].length;
  if (state.index !== index || a.length !== basis.length || state.occupation.length !== sites ||
      state.oneBody.length !== sites || state.connectedDensity.length !== sites) return false;
  const norm = a.reduce((sum, value) => sum + value * value, 0);
  const first = a.find(value => Math.abs(value) > 1e-12);
  if (first === undefined || first < 0 || !close(norm, 1) ||
      !close(state.normalizationError, Math.abs(Math.sqrt(norm) - 1))) return false;
  const evidence = stateEvidence(basis, a, ratio);
  const residual = Math.hypot(...evidence.action.map((value, k) => value - energy * a[k]));
  if (!close(state.residual, residual) || residual > 1e-7) return false;
  for (let i = 0; i < sites; i++) {
    if (!close(state.occupation[i], evidence.occupation[i]) ||
        state.oneBody[i].length !== sites || state.connectedDensity[i].length !== sites) return false;
    for (let j = 0; j < sites; j++) {
      if (!close(state.oneBody[i][j], evidence.oneBody[i][j]) ||
          !close(state.connectedDensity[i][j], evidence.connectedDensity[i][j])) return false;
    }
  }
  return true;
}

/** Recompute finite-sector observables and Hamiltonian residuals before display or export. */
export function consistentBoseChainResult(job: BoseChainJob, result: BoseChainResult): boolean {
  const { sites, particles, interactionRatio: ratio } = job.model.parameters;
  const basis = boseChainBasis(sites, particles), energies = result.spectrum.energies;
  if (result.jobId !== job.jobId || JSON.stringify(result.model) !== JSON.stringify(job.model) ||
      result.engine.name !== "native" || result.basis.occupations.length !== basis.length ||
      result.basis.occupations.some((row, i) => row.length !== sites || row.some((n, j) => n !== basis[i][j])) ||
      energies.length !== basis.length || result.states.length !== Math.min(8, basis.length) ||
      !close(result.spectrum.gap, energies[1] - energies[0]) ||
      energies.some((energy, i) => i > 0 && energy < energies[i - 1] - 1e-8)) return false;
  const trace = basis.reduce((sum, row) => sum + ratio * row.reduce((s, n) => s + n * (n - 1) / 2, 0), 0);
  if (!close(energies.reduce((sum, energy) => sum + energy, 0), trace)) return false;
  const traceSquare = basis.reduce((sum, row) => {
    const diagonal = ratio * row.reduce((s, n) => s + n * (n - 1) / 2, 0);
    const bonds = row.slice(0, -1).reduce((s, n, i) => s + (n + 1) * row[i + 1], 0);
    return sum + diagonal * diagonal + 2 * bonds;
  }, 0);
  if (!close(energies.reduce((sum, energy) => sum + energy * energy, 0), traceSquare)) return false;
  const reference = boseChainEigensystem(basis, ratio);
  if (!reference || energies.some((energy, index) => !close(energy, reference.energies[index]))) return false;
  for (const [index, state] of result.states.entries()) {
    if (!consistentState(state, index, basis, energies[index], ratio)) return false;
    for (let prior = 0; prior < index; prior++) {
      if (!close(state.amplitudes.reduce((sum, value, k) => sum + value * result.states[prior].amplitudes[k], 0), 0)) return false;
    }
  }
  return true;
}
