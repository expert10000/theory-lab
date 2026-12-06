import { assertSpatialDoubleWellJob, type SpatialDoubleWellJob, type SpatialDoubleWellResult,
  type SpatialWellSample, type SpatialWellState } from "../contracts/spatial-double-well";

export const SPATIAL_WELL_REVISION = "48e2036ba7c7dd5c79d54749341a79d41770cbb7";
const HALF_WIDTH = 5, POINTS = 241, CENTER = 1.5, STIFFNESS = .3;
const dot = (a: number[], b: number[], dx: number) => a.reduce((sum, v, i) => sum + v * b[i] * dx, 0);
const maxDiff = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

function grid(halfWidth: number, points: number) {
  const dx = 2 * halfWidth / (points - 1);
  return { x: Array.from({ length: points }, (_, i) => -halfWidth + i * dx), dx };
}

/** Smooth confining double well. At x=±1.5 the linear term changes the bare well energy by ±δ/2. */
export function spatialWellPotential(x: number, detuning: number, stiffness = STIFFNESS) {
  return stiffness * (x * x - CENTER * CENTER) ** 2 - detuning * x / (2 * CENTER);
}

function sturmCount(diagonal: number[], hopping: number, energy: number) {
  let pivot = diagonal[0] - energy, count = pivot < 0 ? 1 : 0;
  for (let i = 1; i < diagonal.length; i++) {
    if (Math.abs(pivot) < 1e-14) pivot = pivot < 0 ? -1e-14 : 1e-14;
    pivot = diagonal[i] - energy - hopping * hopping / pivot;
    if (pivot < 0) count++;
  }
  return count;
}

function eigenvalues(diagonal: number[], hopping: number, levels: number) {
  const low = Math.min(...diagonal) - 2 * hopping - 1;
  const high = Math.max(...diagonal) + 2 * hopping + 1;
  return Array.from({ length: levels }, (_, level) => {
    let a = low, b = high;
    for (let iteration = 0; iteration < 67; iteration++) {
      const mid = (a + b) / 2;
      if (sturmCount(diagonal, hopping, mid) <= level) a = mid;
      else b = mid;
    }
    return (a + b) / 2;
  });
}

function solveShifted(diagonal: number[], hopping: number, shift: number, rhs: number[]) {
  const n = diagonal.length, c = new Array<number>(n - 1), d = new Array<number>(n);
  let pivot = diagonal[0] - shift;
  if (Math.abs(pivot) < 1e-13) pivot = pivot < 0 ? -1e-13 : 1e-13;
  c[0] = -hopping / pivot; d[0] = rhs[0] / pivot;
  for (let i = 1; i < n; i++) {
    pivot = diagonal[i] - shift + hopping * c[i - 1];
    if (Math.abs(pivot) < 1e-13) pivot = pivot < 0 ? -1e-13 : 1e-13;
    if (i < n - 1) c[i] = -hopping / pivot;
    d[i] = (rhs[i] + hopping * d[i - 1]) / pivot;
  }
  const out = new Array<number>(n); out[n - 1] = d[n - 1];
  for (let i = n - 2; i >= 0; i--) out[i] = d[i] - c[i] * out[i + 1];
  return out;
}

function eigenvectors(diagonal: number[], hopping: number, energies: number[], dx: number, levels = 2) {
  const vectors: number[][] = [], n = diagonal.length;
  for (let level = 0; level < levels; level++) {
    let v = Array.from({ length: n }, (_, i) => Math.sin((level + 1) * Math.PI * (i + 1) / (n + 1)));
    for (let iteration = 0; iteration < 7; iteration++) {
      v = solveShifted(diagonal, hopping, energies[level] + 1e-7, v);
      for (const previous of vectors) {
        const projection = v.reduce((sum, value, i) => sum + value * previous[i], 0) * dx;
        v = v.map((value, i) => value - projection * previous[i]);
      }
      const norm = Math.hypot(...v) * Math.sqrt(dx);
      if (!Number.isFinite(norm) || norm < 1e-14) throw new Error("Spatial eigenvector iteration failed");
      v = v.map(value => value / norm);
    }
    if (v[Math.floor(n * .35)] < 0) v = v.map(value => -value);
    vectors.push(v);
  }
  return vectors;
}

export function spatialWellEigensystem(x: number[], dx: number, detuning: number, stiffness = STIFFNESS,
  levels = 2) {
  if (!Number.isInteger(levels) || levels < 2 || levels > 6) throw new Error("Invalid bounded eigenlevel count");
  const potential = x.map(value => spatialWellPotential(value, detuning, stiffness));
  const hopping = 1 / (2 * dx * dx);
  const diagonal = potential.slice(1, -1).map(value => 2 * hopping + value);
  const energies = eigenvalues(diagonal, hopping, Math.max(3, levels));
  const vectors = eigenvectors(diagonal, hopping, energies, dx, levels).map(inner => [0, ...inner, 0]);
  return { potential, hopping, energies, vectors };
}
const eigensystem = spatialWellEigensystem;

function spatialState(x: number[], dx: number, potential: number[], hopping: number,
  energy: number, amplitude: number[], leftBasis: number[], rightBasis: number[]): SpatialWellState {
  const density = amplitude.map(value => value * value);
  const norm = density.reduce((sum, value) => sum + value * dx, 0);
  const leftProbability = density.reduce((sum, value, i) => sum + (x[i] < 0 ? value * dx : x[i] === 0 ? value * dx / 2 : 0), 0);
  const projectedLeft = dot(amplitude, leftBasis, dx) ** 2;
  const projectedRight = dot(amplitude, rightBasis, dx) ** 2;
  let residual2 = 0;
  for (let i = 1; i < x.length - 1; i++) {
    const hPsi = (2 * hopping + potential[i]) * amplitude[i] - hopping * (amplitude[i - 1] + amplitude[i + 1]);
    residual2 += (hPsi - energy * amplitude[i]) ** 2 * dx;
  }
  return { energy, amplitude, density, norm, residual: Math.sqrt(residual2), leftProbability,
    rightProbability: norm - leftProbability, projectedLeft, projectedRight,
    subspaceWeight: projectedLeft + projectedRight };
}

export function spatialWellLowEnergies(detuning: number, stiffness: number, halfWidth = HALF_WIDTH, points = POINTS) {
  const { x, dx } = grid(halfWidth, points);
  const hopping = 1 / (2 * dx * dx);
  return eigenvalues(x.slice(1, -1).map(value => 2 * hopping + spatialWellPotential(value, detuning, stiffness)), hopping, 3);
}

export function computeSpatialDoubleWell(job: SpatialDoubleWellJob, stiffness = STIFFNESS): Pick<SpatialDoubleWellResult,"grid"|"units"|"reference"|"samples"|"source"> {
  assertSpatialDoubleWellJob(job);
  const { maxDetuning, samples } = job.model.parameters;
  const { x, dx } = grid(HALF_WIDTH, POINTS);
  const zero = eigensystem(x, dx, 0, stiffness);
  let leftBasis = zero.vectors[0].map((v, i) => (v + zero.vectors[1][i]) / Math.SQRT2);
  let rightBasis = zero.vectors[0].map((v, i) => (v - zero.vectors[1][i]) / Math.SQRT2);
  const halfLeft = (basis: number[]) => dot(basis.map((v, i) => x[i] < 0 ? v : 0), basis, dx);
  if (halfLeft(leftBasis) < halfLeft(rightBasis)) [leftBasis, rightBasis] = [rightBasis, leftBasis];
  const mean = (zero.energies[0] + zero.energies[1]) / 2;
  const bareTunnel = (zero.energies[0] - zero.energies[1]) / 2;
  const xLL = dot(leftBasis.map((v, i) => v * x[i]), leftBasis, dx);
  const xRR = dot(rightBasis.map((v, i) => v * x[i]), rightBasis, dx);
  const xLR = dot(leftBasis.map((v, i) => v * x[i]), rightBasis, dx);
  const rows: SpatialWellSample[] = [];
  for (let index = 0; index < samples; index++) {
    const detuning = maxDetuning * (2 * index / (samples - 1) - 1);
    const solved = index === (samples - 1) / 2 ? zero : eigensystem(x, dx, detuning, stiffness);
    const states = [0, 1].map(level => spatialState(x, dx, solved.potential, solved.hopping,
      solved.energies[level], solved.vectors[level], leftBasis, rightBasis)) as [SpatialWellState, SpatialWellState];
    const leftEnergy = mean - detuning * xLL / (2 * CENTER);
    const rightEnergy = mean - detuning * xRR / (2 * CENTER);
    const tunnel = bareTunnel - detuning * xLR / (2 * CENTER);
    const effectiveDetuning = leftEnergy - rightEnergy;
    const radius = Math.hypot(effectiveDetuning / 2, tunnel);
    const modelGap = 2 * radius;
    const modelLeft = modelGap === 0 ? .5 : (1 - effectiveDetuning / modelGap) / 2;
    const gap = states[1].energy - states[0].energy;
    const gapRelativeError = Math.abs(gap - modelGap) / gap;
    const leftProbabilityError = Math.max(Math.abs(states[0].leftProbability - modelLeft),
      Math.abs(states[1].leftProbability - (1 - modelLeft)));
    const leakage = Math.max(...states.map(state => Math.abs(1 - state.subspaceWeight)));
    rows.push({ detuning, potential: solved.potential, states, thirdEnergy: solved.energies[2],
      overlap: dot(states[0].amplitude, states[1].amplitude, dx), gap,
      model: { leftEnergy, rightEnergy, tunnel, effectiveDetuning,
        energies: [mean - radius, mean + radius], gap: modelGap,
        leftProbabilities: [modelLeft, 1 - modelLeft] }, gapRelativeError,
      leftProbabilityError, leakage, withinGuideTolerance:
        gapRelativeError <= .05 && leftProbabilityError <= .05 && leakage <= .05 });
  }
  const refinedZero = spatialWellLowEnergies(0, stiffness, HALF_WIDTH, 481).slice(0, 2) as [number, number];
  const enlargedZero = spatialWellLowEnergies(0, stiffness, 6, 289).slice(0, 2) as [number, number];
  let maxGridEnergyDifference = maxDiff(zero.energies.slice(0, 2), refinedZero);
  let maxBoxEnergyDifference = maxDiff(zero.energies.slice(0, 2), enlargedZero);
  for (const row of rows) {
    const delta = row.detuning;
    if (delta === 0) continue;
    const base = row.states.map(state => state.energy);
    maxGridEnergyDifference = Math.max(maxGridEnergyDifference,
      maxDiff(base, spatialWellLowEnergies(delta, stiffness, HALF_WIDTH, 481).slice(0, 2)));
    maxBoxEnergyDifference = Math.max(maxBoxEnergyDifference,
      maxDiff(base, spatialWellLowEnergies(delta, stiffness, 6, 289).slice(0, 2)));
  }
  return { source: { repository: "https://github.com/expert10000/theory", revision: SPATIAL_WELL_REVISION,
      sections: ["51.5", "51.13", "51.26"] },
    grid: { x, dx, halfWidth: HALF_WIDTH, points: POINTS, boundary: "dirichlet" },
    units: { length: "dimensionless", energy: "dimensionless", mass: 1, hbar: 1 },
    reference: { zeroDetuningEnergies: zero.energies.slice(0, 2) as [number, number], tunnel: Math.abs(bareTunnel),
      gridRefinedEnergies: refinedZero, boxEnlargedEnergies: enlargedZero,
      maxGridEnergyDifference, maxBoxEnergyDifference }, samples: rows };
}

/** Recompute the fixed model on reopen so a rehashed but altered result is refused. */
export function consistentSpatialDoubleWellResult(job: SpatialDoubleWellJob, result: SpatialDoubleWellResult) {
  try {
    assertSpatialDoubleWellJob(job);
    if (result.schema !== "quantum-spatial-double-well-result/v1" || result.operation !== "spatial_double_well" ||
        result.jobId !== job.jobId || JSON.stringify(result.model) !== JSON.stringify(job.model) ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) || result.provenance.solver !== "tridiagonal-sturm-inverse-iteration/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    return JSON.stringify({ source: result.source, grid: result.grid, units: result.units,
      reference: result.reference, samples: result.samples }) === JSON.stringify(computeSpatialDoubleWell(job));
  } catch { return false; }
}
