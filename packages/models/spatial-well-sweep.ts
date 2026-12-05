import { assertSpatialWellSweepRequest, SPATIAL_SWEEP_FACTORS,
  type SpatialWellSweepFrame, type SpatialWellSweepRequest, type SpatialWellSweepResult } from "../contracts/spatial-well-sweep";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { crankNicolsonStep } from "./spatial-well-dynamics";
import { spatialWellEigensystem, spatialWellPotential } from "./spatial-double-well";

const FRAMES = 25, SUBSTEPS = 64;
export const halfLine = (x: number[], density: number[], dx: number) => density.reduce((sum, value, i) =>
  sum + value * dx * (x[i] < 0 ? 1 : x[i] === 0 ? .5 : 0), 0);
export const dot = (a: number[], b: number[], dx: number) => a.reduce((sum, value, i) => sum + value * b[i] * dx, 0);
export const meanX = (x: number[], re: number[], im: number[], dx: number) => x.reduce((sum, value, i) =>
  sum + value * (re[i] * re[i] + im[i] * im[i]) * dx, 0);
export const densityOf = (re: number[], im: number[]) => re.map((v, i) => v * v + im[i] * im[i]);
const amplitudeWeight = (basis: number[], re: number[], im: number[], dx: number) =>
  dot(basis, re, dx) ** 2 + dot(basis, im, dx) ** 2;

export function localizedBasis(source: SpatialWellBarrierResult, barrierIndex: number) {
  const row = source.barriers[barrierIndex], zero = row.samples[(row.samples.length - 1) / 2];
  const { x, dx } = source.grid, even = zero.states[0].amplitude, odd = zero.states[1].amplitude;
  let left = even.map((v, i) => (v + odd[i]) / Math.SQRT2);
  let right = even.map((v, i) => (v - odd[i]) / Math.SQRT2);
  if (halfLine(x, left.map(v => v * v), dx) < halfLine(x, right.map(v => v * v), dx))
    [left, right] = [right, left];
  return { left, right, row };
}

export function spatialEnergy(x: number[], re: number[], im: number[], dx: number, detuning: number, stiffness: number) {
  const hopping = 1 / (2 * dx * dx);
  let total = 0;
  for (let i = 1; i < x.length - 1; i++) {
    const diagonal = 2 * hopping + spatialWellPotential(x[i], detuning, stiffness);
    total += (re[i] * (diagonal * re[i] - hopping * (re[i - 1] + re[i + 1])) +
      im[i] * (diagonal * im[i] - hopping * (im[i - 1] + im[i + 1]))) * dx;
  }
  return total;
}

export function modelStep(state: [number, number, number, number], leftEnergy: number,
  rightEnergy: number, tunnel: number, dt: number): [number, number, number, number] {
  const [lr, li, rr, ri] = state, half = (leftEnergy - rightEnergy) / 2;
  const radius = Math.hypot(half, tunnel), c = Math.cos(radius * dt), s = radius ? Math.sin(radius * dt) / radius : dt;
  return [c * lr + s * (half * li + tunnel * ri),
    c * li - s * (half * lr + tunnel * rr),
    c * rr + s * (tunnel * li - half * ri),
    c * ri - s * (tunnel * lr - half * rr)];
}

export function modelLeft(state: [number, number, number, number], left: number[], right: number[],
  x: number[], dx: number) {
  const [lr, li, rr, ri] = state;
  const density = x.map((_, i) => (lr * left[i] + rr * right[i]) ** 2 +
    (li * left[i] + ri * right[i]) ** 2);
  return halfLine(x, density, dx);
}

function simulate(x: number[], dx: number, stiffness: number, start: number, end: number,
  initial: number[], duration: number, substeps: number,
  instantaneous?: { vectors: number[][] }[], model?: { left: number[]; right: number[];
    leftStart: number; leftEnd: number; rightStart: number; rightEnd: number; tunnelStart: number; tunnelEnd: number }) {
  const dt = duration / ((FRAMES - 1) * substeps), hopping = 1 / (2 * dx * dx);
  const delta = (time: number) => start + (end - start) * time / duration;
  let re = initial.slice(), im = new Array<number>(x.length).fill(0), work = 0;
  const projectedLeft = model ? dot(model.left, initial, dx) : 0;
  const projectedRight = model ? dot(model.right, initial, dx) : 0;
  const projectedNorm = Math.hypot(projectedLeft, projectedRight);
  let reduced: [number, number, number, number] = projectedNorm ?
    [projectedLeft / projectedNorm, 0, projectedRight / projectedNorm, 0] : [1, 0, 0, 0];
  const frames: SpatialWellSweepFrame[] = [];
  for (let frame = 0; frame < FRAMES; frame++) {
    const time = frame * substeps * dt, detuning = delta(time), density = densityOf(re, im);
    const norm = density.reduce((sum, value) => sum + value * dx, 0);
    const leftProbability = halfLine(x, density, dx);
    const ground = instantaneous ? amplitudeWeight(instantaneous[frame].vectors[0], re, im, dx) : 0;
    const excited = instantaneous ? amplitudeWeight(instantaneous[frame].vectors[1], re, im, dx) : 0;
    frames.push({ time, detuning, real: re, imaginary: im, density,
      leftProbability, rightProbability: norm - leftProbability,
      modelLeftProbability: model ? modelLeft(reduced, model.left, model.right, x, dx) : 0,
      instantaneousGroundWeight: ground, instantaneousExcitedWeight: excited,
      outsideTwoLevels: instantaneous ? Math.max(0, norm - ground - excited) : 0,
      norm, energy: spatialEnergy(x, re, im, dx, detuning, stiffness), accumulatedWork: work,
      meanPosition: meanX(x, re, im, dx) });
    if (frame + 1 === FRAMES) break;
    for (let step = 0; step < substeps; step++) {
      const t0 = time + step * dt, t1 = t0 + dt, mid = delta((t0 + t1) / 2);
      const before = meanX(x, re, im, dx);
      const diagonal = x.slice(1, -1).map(position => 2 * hopping + spatialWellPotential(position, mid, stiffness));
      const advanced = crankNicolsonStep(re.slice(1, -1), im.slice(1, -1), diagonal, hopping, dt);
      re = [0, ...advanced.re, 0]; im = [0, ...advanced.im, 0];
      work += -(delta(t1) - delta(t0)) / 3 * (before + meanX(x, re, im, dx)) / 2;
      if (model) {
        const fraction = (mid - start) / (end - start);
        reduced = modelStep(reduced,
          model.leftStart + fraction * (model.leftEnd - model.leftStart),
          model.rightStart + fraction * (model.rightEnd - model.rightStart),
          model.tunnelStart + fraction * (model.tunnelEnd - model.tunnelStart), dt);
      }
    }
  }
  return { frames, initialTwoStateWeight: projectedNorm ** 2 };
}

export function computeSpatialWellSweep(request: SpatialWellSweepRequest, source: SpatialWellBarrierResult):
  Pick<SpatialWellSweepResult, "source" | "model" | "grid" | "initialAmplitude" | "initialTwoStateWeight" | "rates"> {
  assertSpatialWellSweepRequest(request);
  const row = source.barriers[request.barrierIndex];
  if (!row) throw new Error("Sweep barrier is outside the saved study");
  const { x, dx } = source.grid, start = row.samples[0].detuning,
    end = row.samples[row.samples.length - 1].detuning;
  const initial = row.samples[0].states[0].amplitude, { left, right } = localizedBasis(source, request.barrierIndex);
  const zero = row.samples[(row.samples.length - 1) / 2];
  const instants = Array.from({ length: FRAMES }, (_, i) =>
    spatialWellEigensystem(x, dx, start + (end - start) * i / (FRAMES - 1), row.stiffness));
  const model = { left, right, leftStart: row.samples[0].model.leftEnergy,
    leftEnd: row.samples.at(-1)!.model.leftEnergy, rightStart: row.samples[0].model.rightEnergy,
    rightEnd: row.samples.at(-1)!.model.rightEnergy, tunnelStart: row.samples[0].model.tunnel,
    tunnelEnd: row.samples.at(-1)!.model.tunnel };
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const fineInitial = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
  const rates = SPATIAL_SWEEP_FACTORS.map(factor => {
    const duration = factor / row.tunnelGap;
    const base = simulate(x, dx, row.stiffness, start, end, initial, duration, SUBSTEPS, instants, model);
    const refined = simulate(x, dx, row.stiffness, start, end, initial, duration, 2 * SUBSTEPS);
    const gridRefined = simulate(fineX, fineDx, row.stiffness, start, end, fineInitial, duration, SUBSTEPS);
    const frames = base.frames, initialEnergy = frames[0].energy;
    const maxNormError = Math.max(...frames.map(frame => Math.abs(frame.norm - 1)));
    const maxWorkResidual = Math.max(...frames.map(frame =>
      Math.abs(frame.energy - initialEnergy - frame.accumulatedWork)));
    const maxTimeStepLeftDifference = Math.max(...frames.map((frame, i) =>
      Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
    const maxGridLeftDifference = Math.max(...frames.map((frame, i) =>
      Math.abs(frame.leftProbability - gridRefined.frames[i].leftProbability)));
    const maxModelLeftDifference = Math.max(...frames.map(frame =>
      Math.abs(frame.leftProbability - frame.modelLeftProbability)));
    if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
        maxTimeStepLeftDifference > .02 || maxGridLeftDifference > .03)
      throw new Error("Spatial sweep failed norm, work, timestep, or grid convergence");
    const tunnel = Math.abs(zero.model.tunnel), slope =
      Math.abs(row.samples.at(-1)!.model.effectiveDetuning - row.samples[0].model.effectiveDetuning) / duration;
    return { factor, duration, asymptoticDiabaticGuide: Math.exp(-2 * Math.PI * tunnel * tunnel / slope),
      frames, diagnostics: { maxNormError, maxWorkResidual,
        maxTimeStepLeftDifference, maxGridLeftDifference, maxModelLeftDifference } };
  });
  return { source: { runId: request.sourceRunId, resultSha256: request.sourceResultSha256,
      theoryRevision: source.source.revision },
    model: { stiffness: row.stiffness, startDetuning: start, endDetuning: end, zeroGap: row.tunnelGap,
      samples: FRAMES, substepsPerSample: SUBSTEPS, boundary: "dirichlet", mass: 1, hbar: 1 },
    grid: { x, dx, points: 241, halfWidth: 5 }, initialAmplitude: initial,
    initialTwoStateWeight: dot(left, initial, dx) ** 2 + dot(right, initial, dx) ** 2,
    rates };
}

export function consistentSpatialWellSweep(request: SpatialWellSweepRequest,
  source: SpatialWellBarrierResult, result: SpatialWellSweepResult) {
  try {
    assertSpatialWellSweepRequest(request);
    if (result.schema !== "quantum-spatial-well-sweep-result/v1" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "midpoint-crank-nicolson-time-dependent/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellSweep(request, source);
    return JSON.stringify({ source: result.source, model: result.model, grid: result.grid,
      initialAmplitude: result.initialAmplitude, initialTwoStateWeight: result.initialTwoStateWeight,
      rates: result.rates }) === JSON.stringify(expected);
  } catch { return false; }
}
