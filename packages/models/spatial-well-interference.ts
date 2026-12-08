import { assertSpatialWellInterferenceRequest, SPATIAL_INTERFERENCE_HOLD_PHASES,
  type SpatialWellInterferenceFrame, type SpatialWellInterferenceRequest,
  type SpatialWellInterferenceResult } from "../contracts/spatial-well-interference";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { crankNicolsonStep } from "./spatial-well-dynamics";
import { spatialWellEigensystem, spatialWellPotential } from "./spatial-double-well";
import { densityOf, dot, halfLine, localizedBasis, meanX, modelLeft, modelStep,
  spatialEnergy } from "./spatial-well-sweep";
import type { SpatialWellCrossingShape } from "../contracts/spatial-well-shaped-crossings";

const PASSAGE_INTERVALS = 8, HOLD_INTERVALS = 4, FRAMES = 21;
const SUBSTEPS = [64, 64, 128, 256] as const;
type State = [number, number, number, number];
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const complexPhase = (a: [number, number], b: [number, number]) =>
  Math.atan2(b[1], b[0]) - Math.atan2(a[1], a[0]);
function spatialRelativePhase(a: number[], b: number[], re: number[], im: number[], dx: number) {
  return complexPhase([dot(a, re, dx), dot(a, im, dx)],
    [dot(b, re, dx), dot(b, im, dx)]);
}
function modelRelativePhase(state: State, leftEnergy: number, rightEnergy: number, tunnel: number) {
  const theta = Math.atan2(2 * tunnel, leftEnergy - rightEnergy) / 2;
  const [lr, li, rr, ri] = state, s = Math.sin(theta), c = Math.cos(theta);
  return complexPhase([-s * lr + c * rr, -s * li + c * ri],
    [c * lr + s * rr, c * li + s * ri]);
}
function progress(shape: SpatialWellCrossingShape, value: number) {
  if (shape === "cosine") return (1 - Math.cos(Math.PI * value)) / 2;
  if (shape === "smoothstep") return value * value * (3 - 2 * value);
  return value;
}
function schedule(index: number, passage: number, hold: number, start: number, end: number,
  shape: SpatialWellCrossingShape = "linear", returnPassage = passage,
  holdDetuning?: number, connectorDuration = passage / 4) {
  if (holdDetuning !== undefined) {
    if (index <= 8) return { time: index * passage / 8,
      detuning: start + (end - start) * progress(shape, index / 8), stage: "forward" as const };
    if (index <= 10) return { time: passage + (index - 8) * connectorDuration / 2,
      detuning: end + (holdDetuning - end) * (index - 8) / 2, stage: "hold" as const };
    if (index <= 14) return { time: passage + connectorDuration + (index - 10) * hold / 4,
      detuning: holdDetuning, stage: "hold" as const };
    if (index <= 16) return { time: passage + connectorDuration + hold + (index - 14) * connectorDuration / 2,
      detuning: holdDetuning + (end - holdDetuning) * (index - 14) / 2, stage: "hold" as const };
    return { time: passage + 2 * connectorDuration + hold + (index - 16) * returnPassage / 8,
      detuning: end + (start - end) * progress(shape, (index - 16) / 8), stage: "return" as const };
  }
  if (index <= PASSAGE_INTERVALS)
    return { time: index * passage / PASSAGE_INTERVALS,
      detuning: shape === "linear" ? start + (end - start) * index / PASSAGE_INTERVALS :
        start + (end - start) * progress(shape, index / PASSAGE_INTERVALS),
      stage: "forward" as const };
  if (index <= PASSAGE_INTERVALS + HOLD_INTERVALS)
    return { time: passage + (index - PASSAGE_INTERVALS) * hold / HOLD_INTERVALS,
      detuning: end, stage: "hold" as const };
  const k = index - PASSAGE_INTERVALS - HOLD_INTERVALS;
  return { time: passage + hold + k * returnPassage / PASSAGE_INTERVALS,
    detuning: shape === "linear" ? end + (start - end) * k / PASSAGE_INTERVALS :
      end + (start - end) * progress(shape, k / PASSAGE_INTERVALS),
    stage: "return" as const };
}
export function simulateSpatialWellRoundtrip(x: number[], dx: number, stiffness: number, start: number, end: number,
  initial: number[], passage: number, hold: number, substeps: number,
  endpointBasis?: [number[], number[]], model?: { left: number[]; right: number[];
    leftStart: number; leftEnd: number; rightStart: number; rightEnd: number; tunnel: number },
  shape: SpatialWellCrossingShape = "linear", returnPassage = passage,
  holdDetuning?: number, connectorDuration = passage / 4) {
  const hopping = 1 / (2 * dx * dx), frames: SpatialWellInterferenceFrame[] = [];
  const frameCount = holdDetuning === undefined ? FRAMES : 25;
  let re = initial.slice(), im = new Array<number>(x.length).fill(0), work = 0;
  const pL = model ? dot(model.left, initial, dx) : 0,
    pR = model ? dot(model.right, initial, dx) : 0, projection = Math.hypot(pL, pR);
  let reduced: State = projection ? [pL / projection, 0, pR / projection, 0] : [1, 0, 0, 0];
  let spatialPhaseStart = 0, modelPhaseStart = 0, spatialPhaseAdvance = 0, modelPhaseAdvance = 0;
  for (let frame = 0; frame < frameCount; frame++) {
    const point = schedule(frame, passage, hold, start, end, shape, returnPassage,
      holdDetuning, connectorDuration), density = densityOf(re, im);
    const norm = density.reduce((sum, value) => sum + value * dx, 0);
    frames.push({ ...point, real: re, imaginary: im, density,
      leftProbability: halfLine(x, density, dx),
      modelLeftProbability: model ? modelLeft(reduced, model.left, model.right, x, dx) : 0,
      norm, energy: spatialEnergy(x, re, im, dx, point.detuning, stiffness),
      accumulatedWork: work, meanPosition: meanX(x, re, im, dx) });
    if (frame === (holdDetuning === undefined ? 8 : 10) && endpointBasis && model) {
      spatialPhaseStart = spatialRelativePhase(...endpointBasis, re, im, dx);
      const bias = (point.detuning - start) / (end - start);
      modelPhaseStart = modelRelativePhase(reduced,
        model.leftStart + bias * (model.leftEnd - model.leftStart),
        model.rightStart + bias * (model.rightEnd - model.rightStart), model.tunnel);
    }
    if (frame === (holdDetuning === undefined ? 12 : 14) && endpointBasis && model) {
      spatialPhaseAdvance = wrap(spatialRelativePhase(...endpointBasis, re, im, dx) - spatialPhaseStart);
      const bias = (point.detuning - start) / (end - start);
      modelPhaseAdvance = wrap(modelRelativePhase(reduced,
        model.leftStart + bias * (model.leftEnd - model.leftStart),
        model.rightStart + bias * (model.rightEnd - model.rightStart), model.tunnel) - modelPhaseStart);
    }
    if (frame + 1 === frameCount) break;
    const next = schedule(frame + 1, passage, hold, start, end, shape, returnPassage,
      holdDetuning, connectorDuration), dt = (next.time - point.time) / substeps;
    for (let sub = 0; sub < substeps; sub++) {
      if (dt === 0) continue;
      const fraction = (sub + .5) / substeps,
        linearInterval = shape === "linear" || (holdDetuning !== undefined && frame >= 8 && frame < 16),
        deltaBefore = linearInterval ? point.detuning + (next.detuning - point.detuning) * sub / substeps :
          schedule(frame + sub / substeps, passage, hold, start, end, shape, returnPassage,
            holdDetuning, connectorDuration).detuning,
        deltaAfter = linearInterval ? point.detuning + (next.detuning - point.detuning) * (sub + 1) / substeps :
          schedule(frame + (sub + 1) / substeps, passage, hold, start, end, shape, returnPassage,
            holdDetuning, connectorDuration).detuning,
        delta = linearInterval ? point.detuning + (next.detuning - point.detuning) * fraction :
          (deltaBefore + deltaAfter) / 2;
      const before = meanX(x, re, im, dx);
      const diagonal = x.slice(1, -1).map(position =>
        2 * hopping + spatialWellPotential(position, delta, stiffness));
      const advanced = crankNicolsonStep(re.slice(1, -1), im.slice(1, -1), diagonal, hopping, dt);
      re = [0, ...advanced.re, 0]; im = [0, ...advanced.im, 0];
      const deltaStep = linearInterval ? (next.detuning - point.detuning) / substeps :
        deltaAfter - deltaBefore;
      work += -deltaStep / 3 *
        (before + meanX(x, re, im, dx)) / 2;
      if (model) {
        const bias = (delta - start) / (end - start);
        reduced = modelStep(reduced,
          model.leftStart + bias * (model.leftEnd - model.leftStart),
          model.rightStart + bias * (model.rightEnd - model.rightStart), model.tunnel, dt);
      }
    }
  }
  return { frames, spatialPhaseAdvance, modelPhaseAdvance };
}

export function computeSpatialWellInterference(request: SpatialWellInterferenceRequest,
  source: SpatialWellBarrierResult): Pick<SpatialWellInterferenceResult,
    "source" | "model" | "grid" | "initialAmplitude" | "initialTwoStateWeight" | "holds"> {
  assertSpatialWellInterferenceRequest(request);
  const { row, left, right } = localizedBasis(source, request.barrierIndex);
  const first = row.samples[0], last = row.samples.at(-1)!;
  const start = first.detuning, end = last.detuning, { x, dx } = source.grid;
  const substeps = SUBSTEPS[request.barrierIndex];
  const initial = first.states[0].amplitude, endpointGap = last.states[1].energy - last.states[0].energy;
  const modelEndpointGap = Math.hypot(last.model.leftEnergy - last.model.rightEnergy,
    2 * last.model.tunnel);
  const passageDuration = 4 / row.tunnelGap;
  const model = { left, right, leftStart: first.model.leftEnergy,
    leftEnd: last.model.leftEnergy, rightStart: first.model.rightEnergy,
    rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel };
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const fineInitial = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
  const holds = SPATIAL_INTERFERENCE_HOLD_PHASES.map(holdPhaseGuide => {
    const holdDuration = holdPhaseGuide / endpointGap;
    const base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end, initial, passageDuration,
      holdDuration, substeps, [last.states[0].amplitude, last.states[1].amplitude], model);
    const refined = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end, initial, passageDuration,
      holdDuration, 2 * substeps);
    const gridRefined = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, start, end, fineInitial,
      passageDuration, holdDuration, substeps);
    const frames = base.frames, final = frames.at(-1)!, firstEnergy = frames[0].energy;
    const maxNormError = Math.max(...frames.map(frame => Math.abs(frame.norm - 1)));
    const maxWorkResidual = Math.max(...frames.map(frame =>
      Math.abs(frame.energy - firstEnergy - frame.accumulatedWork)));
    const maxTimeStepLeftDifference = Math.max(...frames.map((frame, i) =>
      Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
    const maxGridLeftDifference = Math.max(...frames.map((frame, i) =>
      Math.abs(frame.leftProbability - gridRefined.frames[i].leftProbability)));
    if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
        maxTimeStepLeftDifference > .02 || maxGridLeftDifference > .03)
      throw new Error("Round-trip norm, work, timestep, or grid convergence failed");
    const finalLowWeight = first.states.slice(0, 2).reduce((sum, state) =>
      sum + dot(state.amplitude, final.real, dx) ** 2 +
      dot(state.amplitude, final.imaginary, dx) ** 2, 0);
    return { holdPhaseGuide, holdDuration, frames,
      finalLeftProbability: final.leftProbability,
      finalModelLeftProbability: final.modelLeftProbability,
      spatialRelativePhaseAdvance: base.spatialPhaseAdvance,
      modelRelativePhaseAdvance: base.modelPhaseAdvance,
      finalOutsideTwoLevels: Math.max(0, final.norm - finalLowWeight),
      diagnostics: { maxNormError, maxWorkResidual,
        maxTimeStepLeftDifference, maxGridLeftDifference } };
  });
  return { source: { runId: request.sourceRunId, resultSha256: request.sourceResultSha256,
      theoryRevision: source.source.revision },
    model: { stiffness: row.stiffness, startDetuning: start, endDetuning: end,
      zeroGap: row.tunnelGap, endpointGap, modelEndpointGap, passageDuration,
      framesPerHold: FRAMES, substepsPerInterval: substeps,
      boundary: "dirichlet", mass: 1, hbar: 1 },
    grid: { x, dx, points: 241, halfWidth: 5 }, initialAmplitude: initial,
    initialTwoStateWeight: dot(left, initial, dx) ** 2 + dot(right, initial, dx) ** 2,
    holds };
}
export function consistentSpatialWellInterference(request: SpatialWellInterferenceRequest,
  source: SpatialWellBarrierResult, result: SpatialWellInterferenceResult) {
  try {
    assertSpatialWellInterferenceRequest(request);
    if (result.schema !== "quantum-spatial-well-interference-result/v1" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "midpoint-cn-roundtrip/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellInterference(request, source);
    return JSON.stringify({ source: result.source, model: result.model, grid: result.grid,
      initialAmplitude: result.initialAmplitude, initialTwoStateWeight: result.initialTwoStateWeight,
      holds: result.holds }) === JSON.stringify(expected);
  } catch { return false; }
}
