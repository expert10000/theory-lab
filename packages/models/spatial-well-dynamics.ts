import { assertSpatialWellDynamicsRequest, type SpatialWellDynamicsFrame,
  type SpatialWellDynamicsRequest, type SpatialWellDynamicsResult } from "../contracts/spatial-well-dynamics";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";

const FRAMES = 49, SUBSTEPS = 32;
type Complex = [number, number];
const mul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: Complex, b: Complex): Complex => {
  const norm = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / norm, (a[1] * b[0] - a[0] * b[1]) / norm];
};
const sub = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]];
const halfLine = (x: number[], density: number[], dx: number) => density.reduce((sum, value, i) =>
  sum + value * dx * (x[i] < 0 ? 1 : x[i] === 0 ? .5 : 0), 0);

/** One Cayley step on the fixed-grid Dirichlet Hamiltonian. */
export function crankNicolsonStep(re: number[], im: number[], diagonal: number[], hopping: number, dt: number) {
  const n = diagonal.length, q = dt / 2, off: Complex = [0, -q * hopping];
  const upper: Complex[] = new Array(n), rhs: Complex[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const hRe = diagonal[i] * re[i] - hopping * ((i ? re[i - 1] : 0) + (i + 1 < n ? re[i + 1] : 0));
    const hIm = diagonal[i] * im[i] - hopping * ((i ? im[i - 1] : 0) + (i + 1 < n ? im[i + 1] : 0));
    rhs[i] = [re[i] + q * hIm, im[i] - q * hRe];
  }
  const solved: Complex[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const pivot = i ? sub([1, q * diagonal[i]], mul(off, upper[i - 1])) : [1, q * diagonal[i]] as Complex;
    upper[i] = i + 1 < n ? div(off, pivot) : [0, 0];
    solved[i] = div(i ? sub(rhs[i], mul(off, solved[i - 1])) : rhs[i], pivot);
  }
  for (let i = n - 2; i >= 0; i--) solved[i] = sub(solved[i], mul(upper[i], solved[i + 1]));
  return { re: solved.map(value => value[0]), im: solved.map(value => value[1]) };
}

function modelHalfLine(time: number, left: number[], right: number[], x: number[], dx: number,
  leftEnergy: number, rightEnergy: number, tunnel: number) {
  const halfDelta = (leftEnergy - rightEnergy) / 2, radius = Math.hypot(halfDelta, tunnel);
  const cosine = Math.cos(radius * time), sine = Math.sin(radius * time);
  const density = left.map((l, i) => {
    const real = cosine * l, imaginary = -sine / radius * (halfDelta * l + tunnel * right[i]);
    return real * real + imaginary * imaginary;
  });
  return halfLine(x, density, dx);
}

function propagate(source: SpatialWellBarrierResult, barrierIndex: number, detuningIndex: number, refined: boolean) {
  const panel = source.barriers[barrierIndex], chosen = panel.samples[detuningIndex];
  const { x, dx } = source.grid, zero = panel.samples[(panel.samples.length - 1) / 2];
  const even = zero.states[0].amplitude, odd = zero.states[1].amplitude;
  let left = even.map((v, i) => (v + odd[i]) / Math.SQRT2);
  let right = even.map((v, i) => (v - odd[i]) / Math.SQRT2);
  if (halfLine(x, left.map(v => v * v), dx) < halfLine(x, right.map(v => v * v), dx))
    [left, right] = [right, left];
  const duration = Math.PI / panel.tunnelGap;
  const substeps = SUBSTEPS * (refined ? 2 : 1), timeStep = duration / ((FRAMES - 1) * substeps);
  const hopping = 1 / (2 * dx * dx), diagonal = chosen.potential.slice(1, -1).map(v => 2 * hopping + v);
  let re = left.slice(1, -1), im = new Array<number>(re.length).fill(0);
  const rows: SpatialWellDynamicsFrame[] = [];
  for (let frame = 0; frame < FRAMES; frame++) {
    const fullRe = [0, ...re, 0], fullIm = [0, ...im, 0];
    const density = fullRe.map((v, i) => v * v + fullIm[i] * fullIm[i]);
    const norm = density.reduce((sum, value) => sum + value * dx, 0);
    const leftProbability = halfLine(x, density, dx);
    let energy = 0;
    for (let i = 0; i < re.length; i++) {
      const hRe = diagonal[i] * re[i] - hopping * ((i ? re[i - 1] : 0) + (i + 1 < re.length ? re[i + 1] : 0));
      const hIm = diagonal[i] * im[i] - hopping * ((i ? im[i - 1] : 0) + (i + 1 < im.length ? im[i + 1] : 0));
      energy += (re[i] * hRe + im[i] * hIm) * dx;
    }
    const time = frame * substeps * timeStep;
    rows.push({ time, density, leftProbability, rightProbability: norm - leftProbability,
      modelLeftProbability: modelHalfLine(time, left, right, x, dx,
        chosen.model.leftEnergy, chosen.model.rightEnergy, chosen.model.tunnel), norm, energy });
    if (frame + 1 === FRAMES) break;
    for (let step = 0; step < substeps; step++) ({ re, im } = crankNicolsonStep(re, im, diagonal, hopping, timeStep));
  }
  return { left, rows, duration, timeStep, chosen, panel };
}

export function computeSpatialWellDynamics(request: SpatialWellDynamicsRequest, source: SpatialWellBarrierResult):
  Pick<SpatialWellDynamicsResult, "source" | "model" | "grid" | "initialAmplitude" | "postQuenchPotential" | "frames" | "diagnostics"> {
  assertSpatialWellDynamicsRequest(request);
  if (request.barrierIndex >= source.barriers.length ||
      request.detuningIndex >= source.barriers[request.barrierIndex].samples.length)
    throw new Error("Dynamics selection is outside the saved barrier study");
  const solved = propagate(source, request.barrierIndex, request.detuningIndex, false);
  const refined = propagate(source, request.barrierIndex, request.detuningIndex, true);
  const maxNormError = Math.max(...solved.rows.map(row => Math.abs(row.norm - 1)));
  const maxEnergyDrift = Math.max(...solved.rows.map(row => Math.abs(row.energy - solved.rows[0].energy)));
  const maxTimeStepLeftDifference = Math.max(...solved.rows.map((row, i) =>
    Math.abs(row.leftProbability - refined.rows[i].leftProbability)));
  const maxModelLeftDifference = Math.max(...solved.rows.map(row =>
    Math.abs(row.leftProbability - row.modelLeftProbability)));
  if (maxNormError > 1e-8 || maxEnergyDrift > 1e-7 || maxTimeStepLeftDifference > .01)
    throw new Error("Spatial dynamics failed conservation or timestep checks");
  return { source: { runId: request.sourceRunId, resultSha256: request.sourceResultSha256,
      theoryRevision: source.source.revision },
    model: { stiffness: solved.panel.stiffness, initialDetuning: 0, finalDetuning: solved.chosen.detuning,
      duration: solved.duration, samples: FRAMES, substepsPerSample: SUBSTEPS,
      timeStep: solved.timeStep, boundary: "dirichlet", gridPoints: 241, halfWidth: 5, mass: 1, hbar: 1 },
    grid: { x: source.grid.x, dx: source.grid.dx }, initialAmplitude: solved.left,
    postQuenchPotential: solved.chosen.potential, frames: solved.rows,
    diagnostics: { maxNormError, maxEnergyDrift, maxTimeStepLeftDifference, maxModelLeftDifference } };
}

export function consistentSpatialWellDynamics(request: SpatialWellDynamicsRequest,
  source: SpatialWellBarrierResult, result: SpatialWellDynamicsResult) {
  try {
    assertSpatialWellDynamicsRequest(request);
    if (result.schema !== "quantum-spatial-well-dynamics-result/v1" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "crank-nicolson-complex-tridiagonal/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellDynamics(request, source);
    return JSON.stringify({ source: result.source, model: result.model, grid: result.grid,
      initialAmplitude: result.initialAmplitude, postQuenchPotential: result.postQuenchPotential,
      frames: result.frames, diagnostics: result.diagnostics }) === JSON.stringify(expected);
  } catch { return false; }
}
