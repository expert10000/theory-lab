import { assertSpatialWellReturnFidelityRequest, type SpatialWellReturnFidelityRequest,
  type SpatialWellReturnFidelityResult } from "../contracts/spatial-well-return-fidelity";
import type { SpatialWellPulseRobustnessResult } from "../contracts/spatial-well-pulse-robustness";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot } from "./spatial-well-sweep";

export function spatialReturnFidelity(target: number[], real: number[], imaginary: number[], dx: number) {
  return dot(target, real, dx) ** 2 + dot(target, imaginary, dx) ** 2;
}
const outsidePair = (pair: number[][], real: number[], imaginary: number[], dx: number, norm: number) =>
  Math.max(0, norm - pair.reduce((sum, state) => sum + spatialReturnFidelity(state, real, imaginary, dx), 0));

export function computeSpatialWellReturnFidelity(request: SpatialWellReturnFidelityRequest,
  robustness: SpatialWellPulseRobustnessResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellReturnFidelityResult,
    "source" | "model" | "candidates" | "offsets" | "summary"> {
  assertSpatialWellReturnFidelityRequest(request);
  if (request.sourceRunId !== robustness.runId || robustness.source.pulseRunId !== pulse.runId ||
      pulse.source.shapedRunId !== shaped.runId || pulse.source.mapRunId !== map.runId ||
      pulse.source.barrierRunId !== barrier.runId || pulse.candidates.length !== 81 ||
      robustness.cells.length !== 9) throw new Error("Invalid return fidelity source chain");
  const { x, dx } = map.grid, first = barrier.barriers[1].samples[0],
    initial = first.states[0].amplitude, pair = first.states.slice(0, 2).map(state => state.amplitude),
    start = map.model.startDetuning, end = map.model.endDetuning;
  let maxSourceReplayDifference = 0, maxNormError = 0, maxWorkResidual = 0;
  const recordChecks = (frames: ReturnType<typeof simulateSpatialWellRoundtrip>["frames"]) => {
    maxNormError = Math.max(maxNormError, ...frames.map(frame => Math.abs(frame.norm - 1)));
    maxWorkResidual = Math.max(maxWorkResidual, ...frames.map(frame =>
      Math.abs(frame.energy - frames[0].energy - frame.accumulatedWork)));
  };
  const candidates = pulse.candidates.map(item => {
    const rate = shaped.rows[item.shapeIndex].rates[item.rateIndex];
    const run = simulateSpatialWellRoundtrip(x, dx, .3, start, end, initial,
      rate.passageDuration, rate.points[item.holdIndex].holdDuration,
      rate.substepsPerInterval, undefined, undefined, item.shape);
    recordChecks(run.frames);
    const final = run.frames[20], returnFidelity = spatialReturnFidelity(initial,
      final.real, final.imaginary, dx);
    const leakage = outsidePair(pair, final.real, final.imaginary, dx, final.norm);
    maxSourceReplayDifference = Math.max(maxSourceReplayDifference,
      Math.abs(final.leftProbability - item.leftProbability),
      Math.abs(leakage - item.finalOutsideLowPair));
    return { shapeIndex: item.shapeIndex, rateIndex: item.rateIndex,
      holdIndex: item.holdIndex, leftProbability: final.leftProbability,
      returnFidelity, outsideLowPair: leakage, duration: item.totalDuration };
  });
  const winner = pulse.winner, rate = shaped.rows[winner.shapeIndex].rates[winner.rateIndex],
    nominalHold = rate.points[winner.holdIndex].holdDuration;
  const offsets = robustness.cells.map(cell => {
    const perturbedStart = start + cell.detuningOffset, perturbedEnd = end + cell.detuningOffset,
      perturbedGround = spatialWellEigensystem(x, dx, perturbedStart, cell.stiffness).vectors[0];
    const fixed = simulateSpatialWellRoundtrip(x, dx, cell.stiffness,
      perturbedStart, perturbedEnd, initial, rate.passageDuration, nominalHold,
      rate.substepsPerInterval, undefined, undefined, winner.shape);
    const reprepared = simulateSpatialWellRoundtrip(x, dx, cell.stiffness,
      perturbedStart, perturbedEnd, perturbedGround, rate.passageDuration, nominalHold,
      rate.substepsPerInterval, undefined, undefined, winner.shape);
    recordChecks(fixed.frames); recordChecks(reprepared.frames);
    const fixedFinal = fixed.frames[20], preparedFinal = reprepared.frames[20];
    maxSourceReplayDifference = Math.max(maxSourceReplayDifference,
      Math.abs(fixedFinal.leftProbability - cell.nominalPreparedLeftProbability),
      Math.abs(preparedFinal.leftProbability - cell.repreparedLeftProbability),
      ...reprepared.frames.map((frame, i) =>
        Math.abs(frame.leftProbability - cell.frames[i].leftProbability)));
    return { barrierOffset: cell.barrierOffset, detuningOffset: cell.detuningOffset,
      fixedReturnFidelity: spatialReturnFidelity(initial, fixedFinal.real, fixedFinal.imaginary, dx),
      repreparedReturnFidelity: spatialReturnFidelity(perturbedGround,
        preparedFinal.real, preparedFinal.imaginary, dx),
      fixedLeftProbability: fixedFinal.leftProbability,
      repreparedLeftProbability: preparedFinal.leftProbability };
  });
  if (candidates.length !== 81 || offsets.length !== 9 || maxSourceReplayDifference > 1e-9 ||
      maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
      [...candidates.map(item => item.returnFidelity), ...offsets.flatMap(item =>
        [item.fixedReturnFidelity, item.repreparedReturnFidelity])].some(value => value < -1e-9 || value > 1 + 1e-7))
    throw new Error("Return fidelity failed source replay, norm, work, or overlap bounds");
  const bestReturnFidelity = Math.max(...candidates.map(item => item.returnFidelity));
  return { source: { robustnessRunId: robustness.runId, robustnessResultSha256: request.sourceResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: robustness.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: robustness.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: robustness.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: robustness.source.barrierResultSha256 },
    model: { candidateCount: 81, offsetCells: 9, gridPoints: 241,
      target: "returned-initial-state", fixedTarget: "nominal-ground",
      repreparedTarget: "perturbed-ground" },
    candidates, offsets,
    summary: { winnerReturnFidelity: candidates[0].returnFidelity,
      bestFidelityIndex: candidates.findIndex(item => item.returnFidelity === bestReturnFidelity),
      bestReturnFidelity,
      worstFixedFidelity: Math.min(...offsets.map(item => item.fixedReturnFidelity)),
      worstRepreparedFidelity: Math.min(...offsets.map(item => item.repreparedReturnFidelity)),
      maxSourceReplayDifference, maxNormError, maxWorkResidual } };
}
export function consistentSpatialWellReturnFidelity(request: SpatialWellReturnFidelityRequest,
  robustness: SpatialWellPulseRobustnessResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellReturnFidelityResult) {
  try {
    if (result.schema !== "quantum-spatial-well-return-fidelity-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-spatial-return-fidelity/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellReturnFidelity(request, robustness, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, candidates: result.candidates,
      offsets: result.offsets, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
