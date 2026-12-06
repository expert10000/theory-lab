import { assertSpatialWellPulseSearchRequest, type SpatialWellPulseSearchRequest,
  type SpatialWellPulseSearchResult, type PulseCandidate } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, localizedBasis } from "./spatial-well-sweep";

const lowWeight = (states: number[][], re: number[], im: number[], dx: number) =>
  states.reduce((sum, state) => sum + dot(state, re, dx) ** 2 + dot(state, im, dx) ** 2, 0);

export function computeSpatialWellPulseSearch(request: SpatialWellPulseSearchRequest,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellPulseSearchResult,
    "source" | "objective" | "candidates" | "winner" | "verification"> {
  assertSpatialWellPulseSearchRequest(request);
  if (request.sourceRunId !== shaped.runId || shaped.source.mapRunId !== map.runId ||
      shaped.source.barrierRunId !== barrier.runId || shaped.rows.length !== 3)
    throw new Error("Invalid pulse search source chain");
  const candidates: PulseCandidate[] = shaped.rows.flatMap((shape, shapeIndex) =>
    shape.rates.flatMap((rate, rateIndex) => rate.points.map((point, holdIndex) => ({
      shape: shape.shape, shapeIndex, rateIndex, holdIndex, factor: rate.factor,
      holdPhaseGuide: point.holdPhaseGuide,
      totalDuration: 2 * rate.passageDuration + point.holdDuration,
      leftProbability: point.fullGridLeftProbability,
      twoStateLeftProbability: point.twoStateLeftProbability,
      finalOutsideLowPair: point.finalOutsideLowPair,
      score: point.fullGridLeftProbability - .25 * point.finalOutsideLowPair,
    }))));
  if (candidates.length !== 81) throw new Error("Pulse search candidate grid changed");
  candidates.sort((a, b) => b.score - a.score || a.totalDuration - b.totalDuration ||
    a.shapeIndex - b.shapeIndex || a.rateIndex - b.rateIndex || a.holdIndex - b.holdIndex);
  const winner = candidates[0], row = barrier.barriers[1],
    first = row.samples[0], last = row.samples.at(-1)!;
  const { left, right } = localizedBasis(barrier, 1);
  const model = { left, right, leftStart: first.model.leftEnergy,
    leftEnd: last.model.leftEnergy, rightStart: first.model.rightEnergy,
    rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel };
  const { x, dx } = map.grid, rate = shaped.rows[winner.shapeIndex].rates[winner.rateIndex],
    holdDuration = rate.points[winner.holdIndex].holdDuration;
  const base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, first.detuning, last.detuning,
    first.states[0].amplitude, rate.passageDuration, holdDuration,
    rate.substepsPerInterval, [last.states[0].amplitude, last.states[1].amplitude], model, winner.shape);
  const refined = simulateSpatialWellRoundtrip(x, dx, row.stiffness, first.detuning, last.detuning,
    first.states[0].amplitude, rate.passageDuration, holdDuration,
    2 * rate.substepsPerInterval, undefined, undefined, winner.shape);
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const finePair = spatialWellEigensystem(fineX, fineDx, first.detuning, row.stiffness);
  const fine = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, first.detuning, last.detuning,
    finePair.vectors[0], rate.passageDuration, holdDuration,
    rate.substepsPerInterval, undefined, undefined, winner.shape);
  const final = base.frames.at(-1)!, fineFinal = fine.frames.at(-1)!;
  const maxNormError = Math.max(...base.frames.map(frame => Math.abs(frame.norm - 1)));
  const maxWorkResidual = Math.max(...base.frames.map(frame =>
    Math.abs(frame.energy - base.frames[0].energy - frame.accumulatedWork)));
  const halvedStepLeftDifference = Math.max(...base.frames.map((frame, i) =>
    Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
  const fineGridLeftDifference = Math.max(...base.frames.map((frame, i) =>
    Math.abs(frame.leftProbability - fine.frames[i].leftProbability)));
  const outsideLowPair = Math.max(0, final.norm - lowWeight(first.states.slice(0, 2).map(state => state.amplitude),
    final.real, final.imaginary, dx));
  const fineOutsideLowPair = Math.max(0, fineFinal.norm - lowWeight(finePair.vectors.slice(0, 2),
    fineFinal.real, fineFinal.imaginary, fineDx));
  const fineGridOutsideLowPairDifference = Math.abs(outsideLowPair - fineOutsideLowPair);
  let maxSavedReplayDifference = Math.max(Math.abs(final.leftProbability - winner.leftProbability),
    Math.abs(final.modelLeftProbability - winner.twoStateLeftProbability),
    Math.abs(outsideLowPair - winner.finalOutsideLowPair));
  if (winner.holdIndex === 4) maxSavedReplayDifference = Math.max(maxSavedReplayDifference,
    ...base.frames.map((frame, i) => Math.max(...frame.density.map((value, j) =>
      Math.abs(value - rate.piHoldFrames[i].density[j])))));
  if (maxSavedReplayDifference > 1e-9 || maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
      halvedStepLeftDifference > .02 || fineGridLeftDifference > .03 || fineGridOutsideLowPairDifference > .03)
    throw new Error("Winning pulse failed replay, norm, work, or refinement checks");
  const frames = base.frames.map(frame => ({ time: frame.time, detuning: frame.detuning,
    stage: frame.stage, density: frame.density, leftProbability: frame.leftProbability,
    twoStateLeftProbability: frame.modelLeftProbability, norm: frame.norm,
    energy: frame.energy, accumulatedWork: frame.accumulatedWork }));
  return { source: { shapedRunId: shaped.runId, shapedResultSha256: request.sourceResultSha256,
      mapRunId: map.runId, mapResultSha256: shaped.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: shaped.source.barrierResultSha256 },
    objective: { description: "maximize-left-minus-quarter-leakage", leakagePenalty: .25,
      candidateCount: 81, tieBreak: "shorter-then-index" },
    candidates, winner, verification: { frames, maxSavedReplayDifference,
      maxNormError, maxWorkResidual, halvedStepLeftDifference,
      fineGridLeftDifference, fineGridOutsideLowPairDifference } };
}
export function consistentSpatialWellPulseSearch(request: SpatialWellPulseSearchRequest,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellPulseSearchResult) {
  try {
    if (result.schema !== "quantum-spatial-well-pulse-search-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-discrete-pulse-search/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellPulseSearch(request, shaped, map, barrier);
    return JSON.stringify({ source: result.source, objective: result.objective,
      candidates: result.candidates, winner: result.winner,
      verification: result.verification }) === JSON.stringify(expected);
  } catch { return false; }
}
