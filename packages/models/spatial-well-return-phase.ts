import { assertSpatialWellReturnPhaseRequest, type SpatialWellReturnPhaseRequest,
  type SpatialWellReturnPhaseResult, type ReturnPhaseFrame } from "../contracts/spatial-well-return-phase";
import type { SpatialWellReturnFidelityResult } from "../contracts/spatial-well-return-fidelity";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, halfLine } from "./spatial-well-sweep";

const PHASE_WEIGHT_THRESHOLD = 1e-10;
export function projectReturnFrame(x: number[], dx: number, ground: number[], excited: number[],
  real: number[], imaginary: number[], norm: number, leftProbability: number): {
    values: Pick<ReturnPhaseFrame, "groundWeight" | "excitedWeight" | "outsideLowPair" |
      "lowDiagonalLeft" | "lowInterferenceLeft" | "lowProjectedLeft" |
      "higherModeResidualLeft" | "interferencePhase">;
    projectedIdentityError: number; signFlipDifference: number } {
  const g = [dot(ground, real, dx), dot(ground, imaginary, dx)],
    e = [dot(excited, real, dx), dot(excited, imaginary, dx)],
    groundWeight = g[0] ** 2 + g[1] ** 2,
    excitedWeight = e[0] ** 2 + e[1] ** 2,
    a00 = halfLine(x, ground.map(value => value * value), dx),
    a11 = halfLine(x, excited.map(value => value * value), dx),
    a01 = halfLine(x, ground.map((value, i) => value * excited[i]), dx),
    productReal = g[0] * e[0] + g[1] * e[1],
    productImaginary = g[0] * e[1] - g[1] * e[0],
    lowDiagonalLeft = a00 * groundWeight + a11 * excitedWeight,
    lowInterferenceLeft = 2 * a01 * productReal,
    lowProjectedLeft = lowDiagonalLeft + lowInterferenceLeft,
    projectedReal = ground.map((value, i) => value * g[0] + excited[i] * e[0]),
    projectedImaginary = ground.map((value, i) => value * g[1] + excited[i] * e[1]),
    directProjectedLeft = halfLine(x, projectedReal.map((value, i) =>
      value * value + projectedImaginary[i] ** 2), dx),
    signFlippedCross = 2 * (-a01) * (-productReal),
    interferencePhase = groundWeight > PHASE_WEIGHT_THRESHOLD &&
      excitedWeight > PHASE_WEIGHT_THRESHOLD && Math.abs(a01) > 1e-12 ?
      Math.atan2(a01 * productImaginary, a01 * productReal) : null;
  return { values: { groundWeight, excitedWeight,
      outsideLowPair: Math.max(0, norm - groundWeight - excitedWeight),
      lowDiagonalLeft, lowInterferenceLeft, lowProjectedLeft,
      higherModeResidualLeft: leftProbability - lowProjectedLeft, interferencePhase },
    projectedIdentityError: Math.abs(directProjectedLeft - lowProjectedLeft),
    signFlipDifference: Math.abs(signFlippedCross - lowInterferenceLeft) };
}

export function computeSpatialWellReturnPhase(request: SpatialWellReturnPhaseRequest,
  fidelity: SpatialWellReturnFidelityResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellReturnPhaseResult,
    "source" | "model" | "paths" | "diagnostics"> {
  assertSpatialWellReturnPhaseRequest(request);
  if (request.sourceRunId !== fidelity.runId || fidelity.source.pulseRunId !== pulse.runId ||
      pulse.source.shapedRunId !== shaped.runId || pulse.source.mapRunId !== map.runId ||
      pulse.source.barrierRunId !== barrier.runId || fidelity.candidates.length !== 81)
    throw new Error("Invalid return phase source chain");
  const rankedGap = fidelity.candidates.map((item, index) => ({ index,
    gap: Math.abs(item.leftProbability - item.returnFidelity) }))
    .sort((a, b) => b.gap - a.gap || a.index - b.index);
  const selected: { index: number; selection: "previous-winner" | "best-fidelity" | "largest-position-fidelity-gap" }[] = [
    { index: 0, selection: "previous-winner" }];
  if (fidelity.summary.bestFidelityIndex !== 0)
    selected.push({ index: fidelity.summary.bestFidelityIndex, selection: "best-fidelity" });
  for (const item of rankedGap) {
    if (selected.length === 3) break;
    if (!selected.some(previous => previous.index === item.index))
      selected.push({ index: item.index, selection: "largest-position-fidelity-gap" });
  }
  if (selected.length !== 3) throw new Error("Return phase paths are not distinct");
  const { x, dx } = map.grid, first = barrier.barriers[1].samples[0],
    ground = first.states[0].amplitude, excited = first.states[1].amplitude;
  let maxSourceReplayDifference = 0, maxProjectedIdentityError = 0,
    maxSignFlipDifference = 0, maxNormError = 0, maxWorkResidual = 0;
  const paths = selected.map(({ index, selection }) => {
    const candidate = pulse.candidates[index], reference = fidelity.candidates[index],
      rate = shaped.rows[candidate.shapeIndex].rates[candidate.rateIndex];
    const run = simulateSpatialWellRoundtrip(x, dx, .3, map.model.startDetuning,
      map.model.endDetuning, ground, rate.passageDuration,
      rate.points[candidate.holdIndex].holdDuration, rate.substepsPerInterval,
      undefined, undefined, candidate.shape);
    const frames: ReturnPhaseFrame[] = run.frames.map(frame => {
      const projection = projectReturnFrame(x, dx, ground, excited, frame.real,
        frame.imaginary, frame.norm, frame.leftProbability);
      maxProjectedIdentityError = Math.max(maxProjectedIdentityError, projection.projectedIdentityError);
      maxSignFlipDifference = Math.max(maxSignFlipDifference, projection.signFlipDifference);
      maxNormError = Math.max(maxNormError, Math.abs(frame.norm - 1));
      maxWorkResidual = Math.max(maxWorkResidual,
        Math.abs(frame.energy - run.frames[0].energy - frame.accumulatedWork));
      return { time: frame.time, detuning: frame.detuning, stage: frame.stage,
        density: frame.density, leftProbability: frame.leftProbability,
        norm: frame.norm, ...projection.values };
    });
    const final = frames[20];
    maxSourceReplayDifference = Math.max(maxSourceReplayDifference,
      Math.abs(final.leftProbability - reference.leftProbability),
      Math.abs(final.groundWeight - reference.returnFidelity),
      Math.abs(final.outsideLowPair - reference.outsideLowPair));
    return { candidateIndex: index, selection, shape: candidate.shape,
      rateFactor: candidate.factor, holdIndex: candidate.holdIndex,
      frames, finalFidelity: final.groundWeight,
      finalLeftProbability: final.leftProbability };
  });
  if (maxSourceReplayDifference > 1e-9 || maxProjectedIdentityError > 1e-9 ||
      maxSignFlipDifference > 1e-12 || maxNormError > 1e-7 || maxWorkResidual > 1e-6)
    throw new Error("Return phase failed source replay, projector, sign, norm, or work checks");
  return { source: { fidelityRunId: fidelity.runId, fidelityResultSha256: request.sourceResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: fidelity.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: fidelity.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: fidelity.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: fidelity.source.barrierResultSha256 },
    model: { selectedPaths: 3, recordedFrames: 21, gridPoints: 241,
      basis: "returned-hamiltonian-low-pair",
      phase: "arg-conjugate-ground-times-excited-times-left-projector",
      undefinedWeightThreshold: PHASE_WEIGHT_THRESHOLD },
    paths, diagnostics: { maxSourceReplayDifference, maxProjectedIdentityError,
      maxSignFlipDifference, maxNormError, maxWorkResidual } };
}
export function consistentSpatialWellReturnPhase(request: SpatialWellReturnPhaseRequest,
  fidelity: SpatialWellReturnFidelityResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellReturnPhaseResult) {
  try {
    if (result.schema !== "quantum-spatial-well-return-phase-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-spatial-return-phase/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellReturnPhase(request, fidelity, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, paths: result.paths,
      diagnostics: result.diagnostics }) === JSON.stringify(expected);
  } catch { return false; }
}
