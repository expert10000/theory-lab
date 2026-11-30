import type { BoseChainOpenJob, BoseChainOpenResult, BoseChainOpenRow } from "../contracts/bose-chain-open";
import { boseChainBasis } from "./bose-chain";

type Matrix = { re: Float64Array; im: Float64Array };
const at = (size: number, row: number, column: number) => row * size + column;
const near = (actual: number, expected: number, tolerance = 2e-6) =>
  Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance * (1 + Math.abs(expected));

export function boseChainOpenBasis(sites: number): number[][] {
  return [0, 1, 2].flatMap(particles => boseChainBasis(sites, particles));
}

function operators(basis: number[][], ratio: number) {
  const size = basis.length, sites = basis[0].length;
  const lookup = new Map(basis.map((row, index) => [row.join(","), index]));
  const h = new Float64Array(size * size);
  const jumpTarget: number[][] = Array.from({ length: sites }, () => Array(size).fill(-1));
  const jumpFactor: number[][] = Array.from({ length: sites }, () => Array(size).fill(0));
  for (const [index, row] of basis.entries()) {
    h[at(size, index, index)] = ratio * row.reduce((sum, n) => sum + n * (n - 1) / 2, 0);
    for (let site = 0; site < sites - 1; site++) if (row[site + 1]) {
      const next = [...row]; next[site]++; next[site + 1]--;
      const neighbor = lookup.get(next.join(","))!;
      const value = -Math.sqrt((row[site] + 1) * row[site + 1]);
      h[at(size, index, neighbor)] = value;
      h[at(size, neighbor, index)] = value;
    }
    for (let site = 0; site < sites; site++) if (row[site]) {
      const next = [...row]; next[site]--;
      jumpTarget[site][index] = lookup.get(next.join(","))!;
      jumpFactor[site][index] = Math.sqrt(row[site]);
    }
  }
  return { h, lookup, jumpTarget, jumpFactor };
}

function derivative(state: Matrix, basis: number[][], h: Float64Array,
  jumpTarget: number[][], jumpFactor: number[][], channel: "dephasing" | "loss", rate: number): Matrix {
  const size = basis.length, sites = basis[0].length;
  const re = new Float64Array(size * size), im = new Float64Array(size * size);
  for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) {
    const position = at(size, a, b);
    let real = 0, imaginary = 0;
    for (let k = 0; k < size; k++) {
      const left = h[at(size, a, k)], right = h[at(size, k, b)];
      real += left * state.im[at(size, k, b)] - state.im[at(size, a, k)] * right;
      imaginary -= left * state.re[at(size, k, b)] - state.re[at(size, a, k)] * right;
    }
    const damping = channel === "dephasing"
      ? basis[a].reduce((sum, n, site) => sum + (n - basis[b][site]) ** 2, 0)
      : basis[a].reduce((sum, n) => sum + n, 0) + basis[b].reduce((sum, n) => sum + n, 0);
    re[position] = real - rate * .5 * damping * state.re[position];
    im[position] = imaginary - rate * .5 * damping * state.im[position];
  }
  if (channel === "loss" && rate) for (let site = 0; site < sites; site++)
    for (let a = 0; a < size; a++) if (jumpTarget[site][a] >= 0)
      for (let b = 0; b < size; b++) if (jumpTarget[site][b] >= 0) {
        const target = at(size, jumpTarget[site][a], jumpTarget[site][b]);
        const source = at(size, a, b), factor = rate * jumpFactor[site][a] * jumpFactor[site][b];
        re[target] += factor * state.re[source];
        im[target] += factor * state.im[source];
      }
  return { re, im };
}

function offset(state: Matrix, slope: Matrix, step: number): Matrix {
  return { re: Float64Array.from(state.re, (value, index) => value + step * slope.re[index]),
    im: Float64Array.from(state.im, (value, index) => value + step * slope.im[index]) };
}

function rk4(state: Matrix, step: number, basis: number[][], h: Float64Array,
  jumpTarget: number[][], jumpFactor: number[][], channel: "dephasing" | "loss", rate: number): Matrix {
  const action = (value: Matrix) => derivative(value, basis, h, jumpTarget, jumpFactor, channel, rate);
  const k1 = action(state), k2 = action(offset(state, k1, step / 2));
  const k3 = action(offset(state, k2, step / 2)), k4 = action(offset(state, k3, step));
  const re = new Float64Array(state.re.length), im = new Float64Array(state.im.length);
  for (let index = 0; index < re.length; index++) {
    re[index] = state.re[index] + step * (k1.re[index] + 2 * k2.re[index] + 2 * k3.re[index] + k4.re[index]) / 6;
    im[index] = state.im[index] + step * (k1.im[index] + 2 * k2.im[index] + 2 * k3.im[index] + k4.im[index]) / 6;
  }
  return { re, im };
}

function initialDensity(job: BoseChainOpenJob, size: number): Matrix {
  const re = new Float64Array(size * size), im = new Float64Array(size * size);
  const count = job.initial.amplitudesRe.length, offset = size - count;
  for (let a = 0; a < count; a++) for (let b = 0; b < count; b++) {
    const ar = job.initial.amplitudesRe[a], ai = job.initial.amplitudesIm[a];
    const br = job.initial.amplitudesRe[b], bi = job.initial.amplitudesIm[b];
    re[at(size, offset + a, offset + b)] = ar * br + ai * bi;
    im[at(size, offset + a, offset + b)] = ai * br - ar * bi;
  }
  return { re, im };
}

function expandedDensity(row: BoseChainOpenRow, size: number): Matrix | null {
  if (row.densityRe.length !== size * (size + 1) / 2 || row.densityIm.length !== row.densityRe.length) return null;
  const re = new Float64Array(size * size), im = new Float64Array(size * size);
  let index = 0;
  for (let a = 0; a < size; a++) for (let b = a; b < size; b++) {
    const real = row.densityRe[index], imaginary = row.densityIm[index++];
    if (!Number.isFinite(real) || !Number.isFinite(imaginary) || (a === b && Math.abs(imaginary) > 1e-7)) return null;
    re[at(size, a, b)] = re[at(size, b, a)] = real;
    im[at(size, a, b)] = imaginary;
    im[at(size, b, a)] = -imaginary;
  }
  return { re, im };
}

/** Complex Hermitian eigenvalues equal those of its doubled real-symmetric embedding. */
function smallestEigenvalue(state: Matrix, size: number): number | null {
  const dimension = size * 2, matrix = new Float64Array(dimension * dimension);
  for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) {
    const real = state.re[at(size, a, b)], imaginary = state.im[at(size, a, b)];
    matrix[at(dimension, a, b)] = real;
    matrix[at(dimension, a, b + size)] = -imaginary;
    matrix[at(dimension, a + size, b)] = imaginary;
    matrix[at(dimension, a + size, b + size)] = real;
  }
  for (let sweep = 0; sweep < 80; sweep++) {
    let largest = 0;
    for (let p = 0; p < dimension; p++) for (let q = p + 1; q < dimension; q++) {
      const off = matrix[at(dimension, p, q)];
      largest = Math.max(largest, Math.abs(off));
      if (Math.abs(off) < 1e-11) continue;
      const tau = (matrix[at(dimension, q, q)] - matrix[at(dimension, p, p)]) / (2 * off);
      const t = (tau < 0 ? -1 : 1) / (Math.abs(tau) + Math.sqrt(1 + tau * tau));
      const c = 1 / Math.sqrt(1 + t * t), s = t * c;
      matrix[at(dimension, p, p)] -= t * off;
      matrix[at(dimension, q, q)] += t * off;
      matrix[at(dimension, p, q)] = matrix[at(dimension, q, p)] = 0;
      for (let k = 0; k < dimension; k++) {
        if (k === p || k === q) continue;
        const kp = matrix[at(dimension, k, p)], kq = matrix[at(dimension, k, q)];
        matrix[at(dimension, k, p)] = matrix[at(dimension, p, k)] = c * kp - s * kq;
        matrix[at(dimension, k, q)] = matrix[at(dimension, q, k)] = s * kp + c * kq;
      }
    }
    if (largest < 1e-9) return Math.min(...Array.from({ length: dimension }, (_, index) => matrix[at(dimension, index, index)]));
  }
  return null;
}

function evidence(state: Matrix, basis: number[][], patterns: number[][], lookup: Map<string, number>) {
  const size = basis.length, sites = basis[0].length;
  const occupation = Array(sites).fill(0) as number[], sectorWeights = [0, 0, 0];
  const parityProbabilities = Array(patterns.length).fill(0) as number[];
  const patternLookup = new Map(patterns.map((row, index) => [row.join(""), index]));
  let trace = 0, purity = 0;
  for (let a = 0; a < size; a++) {
    const probability = state.re[at(size, a, a)], row = basis[a];
    trace += probability;
    sectorWeights[row.reduce((sum, n) => sum + n, 0)] += probability;
    parityProbabilities[patternLookup.get(row.map(n => n % 2).join(""))!] += probability;
    for (let site = 0; site < sites; site++) occupation[site] += probability * row[site];
    for (let b = 0; b < size; b++)
      purity += state.re[at(size, a, b)] ** 2 + state.im[at(size, a, b)] ** 2;
  }
  const coherenceRe: number[] = [], coherenceIm: number[] = [], connectedDensity: number[] = [];
  for (let site = 0; site < sites - 1; site++) {
    let real = 0, imaginary = 0, pair = 0;
    for (let k = 0; k < size; k++) {
      const row = basis[k];
      pair += state.re[at(size, k, k)] * row[site] * row[site + 1];
      if (!row[site + 1]) continue;
      const next = [...row]; next[site]++; next[site + 1]--;
      const neighbor = lookup.get(next.join(","))!;
      const factor = Math.sqrt((row[site] + 1) * row[site + 1]);
      real += factor * state.re[at(size, k, neighbor)];
      imaginary += factor * state.im[at(size, k, neighbor)];
    }
    coherenceRe.push(real); coherenceIm.push(imaginary);
    connectedDensity.push(pair - occupation[site] * occupation[site + 1]);
  }
  return { trace, purity, occupation, sectorWeights, parityProbabilities,
    coherenceRe, coherenceIm, connectedDensity };
}

/** Reintegrate the bounded master equation and recompute every retained observable. */
export function consistentBoseChainOpenResult(job: BoseChainOpenJob, result: BoseChainOpenResult): boolean {
  const { sites, interactionRatio, channel, rate } = job.model.parameters;
  const basis = boseChainOpenBasis(sites), size = basis.length;
  const patterns = [...new Set(basis.map(row => row.map(n => n % 2).join("")))].sort().map(key => [...key].map(Number));
  if (result.jobId !== job.jobId || JSON.stringify(result.source) !== JSON.stringify(job.source) ||
      JSON.stringify(result.model) !== JSON.stringify(job.model) || JSON.stringify(result.grid) !== JSON.stringify(job.grid) ||
      result.basis.occupations.length !== size || result.basis.occupations.some((row, index) =>
        row.length !== sites || row.some((n, site) => n !== basis[index][site])) ||
      JSON.stringify(result.parityPatterns) !== JSON.stringify(patterns) || result.rows.length !== 21 ||
      job.initial.amplitudesRe.length !== size - 1 - sites || job.initial.amplitudesIm.length !== job.initial.amplitudesRe.length)
    return false;
  const { h, lookup, jumpTarget, jumpFactor } = operators(basis, interactionRatio);
  let reference = initialDensity(job, size);
  let maximumTraceError = 0, minimumEigenvalue = 1;
  for (const [index, row] of result.rows.entries()) {
    const time = index * job.grid.duration / 20;
    if (row.index !== index || !near(row.time, time, 1e-9)) return false;
    const state = expandedDensity(row, size);
    if (!state) return false;
    const measured = evidence(state, basis, patterns, lookup);
    const minimum = smallestEigenvalue(state, size);
    if (minimum === null || minimum < -1e-7 || measured.purity > 1.000002 || measured.purity < -1e-7 ||
        !near(row.trace, measured.trace) || !near(measured.trace, 1, 1e-7) || !near(row.purity, measured.purity) ||
        row.occupation.length !== sites || row.coherenceRe.length !== sites - 1 || row.coherenceIm.length !== sites - 1 ||
        row.connectedDensity.length !== sites - 1 || row.sectorWeights.length !== 3 ||
        row.parityProbabilities.length !== patterns.length) return false;
    maximumTraceError = Math.max(maximumTraceError, Math.abs(measured.trace - 1));
    minimumEigenvalue = Math.min(minimumEigenvalue, minimum);
    for (const field of ["occupation", "coherenceRe", "coherenceIm", "connectedDensity",
      "sectorWeights", "parityProbabilities"] as const)
      if (measured[field].some((value, position) => !near(row[field][position], value))) return false;
    if (!near(row.sectorWeights.reduce((sum, value) => sum + value, 0), 1, 1e-7) ||
        !near(row.parityProbabilities.reduce((sum, value) => sum + value, 0), 1, 1e-7)) return false;
    if (channel === "loss") {
      const survival = Math.exp(-rate * time);
      if (![ (1 - survival) ** 2, 2 * survival * (1 - survival), survival ** 2 ]
        .every((value, sector) => near(row.sectorWeights[sector], value, 3e-5))) return false;
    } else if (!near(row.sectorWeights[2], 1, 1e-7) ||
        !near(row.sectorWeights[0], 0, 1e-7) || !near(row.sectorWeights[1], 0, 1e-7)) return false;
    for (let position = 0; position < size * size; position++)
      if (!near(state.re[position], reference.re[position], 8e-5) ||
          !near(state.im[position], reference.im[position], 8e-5)) return false;
    if (index < 20) {
      const interval = job.grid.duration / 20, substeps = Math.ceil(interval / .004), step = interval / substeps;
      for (let substep = 0; substep < substeps; substep++)
        reference = rk4(reference, step, basis, h, jumpTarget, jumpFactor, channel, rate);
    }
  }
  return near(result.diagnostics.maximumTraceError, maximumTraceError, 1e-9) &&
    result.diagnostics.maximumHermiticityError <= 1e-7 &&
    near(result.diagnostics.minimumEigenvalue, minimumEigenvalue, 1e-8) &&
    maximumTraceError <= 1e-7;
}
