import { assertSpatialWellControlAtlasRequest, type AtlasCandidate,
  type SpatialWellControlAtlasRequest, type SpatialWellControlAtlasResult } from "../contracts/spatial-well-control-atlas";
import type { SpatialWellHoldDetuningResult } from "../contracts/spatial-well-hold-detuning";
import type { SpatialWellAsymmetricReturnResult } from "../contracts/spatial-well-asymmetric-return";
import type { SpatialWellReturnPhaseResult } from "../contracts/spatial-well-return-phase";
import type { SpatialWellReturnFidelityResult } from "../contracts/spatial-well-return-fidelity";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";
import { localizedBasis } from "./spatial-well-sweep";

const dominates = (a: AtlasCandidate, b: AtlasCandidate) => {
  const noWorse = a.fidelity >= b.fidelity && a.leftProbability >= b.leftProbability &&
    a.outsideLowPair <= b.outsideLowPair && a.duration <= b.duration;
  const better = a.fidelity > b.fidelity || a.leftProbability > b.leftProbability ||
    a.outsideLowPair < b.outsideLowPair || a.duration < b.duration;
  return noWorse && (better || a.index < b.index);
};
export function computeSpatialWellControlAtlas(request: SpatialWellControlAtlasRequest,
  hold: SpatialWellHoldDetuningResult, asymmetric: SpatialWellAsymmetricReturnResult,
  phase: SpatialWellReturnPhaseResult, fidelity: SpatialWellReturnFidelityResult,
  pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellControlAtlasResult,
    "source" | "model" | "candidates" | "nondominatedIndices" | "shortlistIndices" | "summary"> {
  assertSpatialWellControlAtlasRequest(request);
  if (request.sourceRunId !== hold.runId || hold.source.asymmetricRunId !== asymmetric.runId ||
      asymmetric.source.phaseRunId !== phase.runId || phase.source.fidelityRunId !== fidelity.runId ||
      asymmetric.source.pulseRunId !== pulse.runId || fidelity.source.pulseRunId !== pulse.runId ||
      pulse.source.shapedRunId !== shaped.runId || pulse.source.mapRunId !== map.runId ||
      pulse.source.barrierRunId !== barrier.runId || fidelity.candidates.length !== 81 ||
      hold.rows.length !== 3 || asymmetric.rows.length !== 3 || map.grid.points !== 241)
    throw new Error("Invalid control-atlas source chain");
  const end = map.model.endDetuning, shapeIndex = pulse.winner.shapeIndex,
    candidates: AtlasCandidate[] = [];
  for (const item of fidelity.candidates) {
    const source = shaped.rows[item.shapeIndex].rates[item.rateIndex].points[item.holdIndex];
    candidates.push({ index: candidates.length, family: "shaped", shape: shaped.rows[item.shapeIndex].shape,
      shapeIndex: item.shapeIndex, rateIndex: item.rateIndex, returnRateIndex: item.rateIndex,
      holdDetuningIndex: 1, holdIndex: item.holdIndex,
      forwardFactor: shaped.rows[item.shapeIndex].rates[item.rateIndex].factor,
      returnFactor: shaped.rows[item.shapeIndex].rates[item.rateIndex].factor,
      holdDetuning: end, holdDuration: source.holdDuration,
      fidelity: item.returnFidelity, leftProbability: item.leftProbability,
      outsideLowPair: item.outsideLowPair, duration: item.duration, nondominated: false });
  }
  for (const [forwardIndex, forward] of asymmetric.rows.entries())
    for (const [returnIndex, reverse] of forward.returnRates.entries())
      for (const point of reverse.points)
        candidates.push({ index: candidates.length, family: "asymmetric", shape: asymmetric.model.shape,
          shapeIndex, rateIndex: forwardIndex, returnRateIndex: returnIndex,
          holdDetuningIndex: 1, holdIndex: point.holdIndex,
          forwardFactor: forward.forwardFactor, returnFactor: reverse.returnFactor,
          holdDetuning: end, holdDuration: point.holdDuration,
          fidelity: point.returnFidelity, leftProbability: point.fullGridLeftProbability,
          outsideLowPair: point.finalOutsideLowPair,
          duration: shaped.rows[shapeIndex].rates[forwardIndex].passageDuration +
            shaped.rows[shapeIndex].rates[returnIndex].passageDuration + point.holdDuration,
          nondominated: false });
  for (const [detuningIndex, row] of hold.rows.entries())
    for (const [rateIndex, rate] of row.rates.entries())
      for (const point of rate.points)
        candidates.push({ index: candidates.length, family: "hold-detuning", shape: hold.model.shape,
          shapeIndex, rateIndex, returnRateIndex: rateIndex,
          holdDetuningIndex: detuningIndex, holdIndex: point.holdIndex,
          forwardFactor: rate.rateFactor, returnFactor: rate.rateFactor,
          holdDetuning: row.holdDetuning, holdDuration: point.holdDuration,
          fidelity: point.returnFidelity, leftProbability: point.fullGridLeftProbability,
          outsideLowPair: point.finalOutsideLowPair, duration: point.totalDuration,
          nondominated: false });
  if (candidates.length !== 243 || candidates.some(item =>
    !Number.isFinite(item.fidelity) || !Number.isFinite(item.duration) || item.duration <= 0 ||
    item.fidelity < 0 || item.fidelity > 1 + 1e-7)) throw new Error("Invalid atlas candidates");
  const nondominatedIndices: number[] = [];
  for (const item of candidates) {
    item.nondominated = !candidates.some(other => other.index !== item.index && dominates(other, item));
    if (item.nondominated) nondominatedIndices.push(item.index);
  }
  const shortlistIndices: number[] = [];
  const add = (pool: AtlasCandidate[], score: (item: AtlasCandidate) => number) => {
    const ranked = pool.slice().sort((a, b) => score(b) - score(a) || a.index - b.index);
    const choice = ranked.find(item => !shortlistIndices.includes(item.index));
    if (choice && shortlistIndices.length < 6) shortlistIndices.push(choice.index);
  };
  const front = nondominatedIndices.map(index => candidates[index]);
  for (const family of ["shaped", "asymmetric", "hold-detuning"] as const)
    add(front.filter(item => item.family === family), item => item.fidelity);
  add(front.filter(item => item.fidelity >= .95), item => -item.duration);
  add(front, item => item.leftProbability);
  add(front.filter(item => item.fidelity >= .8), item => -item.outsideLowPair);
  while (shortlistIndices.length < 6) {
    const before = shortlistIndices.length;
    add(front, item => item.fidelity);
    if (shortlistIndices.length === before) add(candidates, item => item.fidelity);
    if (shortlistIndices.length === before) throw new Error("Atlas shortlist exhausted");
  }
  return { source: { holdRunId: hold.runId, holdResultSha256: request.sourceResultSha256,
      asymmetricRunId: asymmetric.runId, asymmetricResultSha256: hold.source.asymmetricResultSha256,
      fidelityRunId: fidelity.runId, fidelityResultSha256: phase.source.fidelityResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: hold.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: hold.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: hold.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: hold.source.barrierResultSha256 },
    model: { candidateCount: 243, objectives: ["maximize-fidelity", "maximize-left-probability",
      "minimize-low-pair-leakage", "minimize-duration"],
      families: ["shaped", "asymmetric", "hold-detuning"], tieBreak: "earlier-index", gridPoints: 241 },
    candidates, nondominatedIndices, shortlistIndices,
    summary: { nondominatedCount: nondominatedIndices.length, shortlistCount: 6,
      maxFidelity: Math.max(...candidates.map(item => item.fidelity)),
      maxLeftProbability: Math.max(...candidates.map(item => item.leftProbability)),
      minDuration: Math.min(...candidates.map(item => item.duration)) } };
}
export function replaySpatialWellAtlasCandidate(candidate: AtlasCandidate,
  pulse: SpatialWellPulseSearchResult, shaped: SpatialWellShapedCrossingsResult,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult) {
  const { row, left, right } = localizedBasis(barrier, 1), { x, dx } = map.grid,
    first = row.samples[0], last = row.samples.at(-1)!, ground = first.states[0].amplitude,
    forward = shaped.rows[candidate.shapeIndex].rates[candidate.rateIndex],
    reverse = shaped.rows[candidate.shapeIndex].rates[candidate.returnRateIndex],
    model = { left, right, leftStart: first.model.leftEnergy, leftEnd: last.model.leftEnergy,
      rightStart: first.model.rightEnergy, rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel },
    connector = candidate.family === "hold-detuning" &&
      candidate.holdDetuning !== map.model.endDetuning ? forward.passageDuration / 4 : 0,
    run = simulateSpatialWellRoundtrip(x, dx, row.stiffness, map.model.startDetuning,
      map.model.endDetuning, ground, forward.passageDuration, candidate.holdDuration,
      Math.max(forward.substepsPerInterval, reverse.substepsPerInterval),
      undefined, model, candidate.shape, reverse.passageDuration,
      candidate.family === "hold-detuning" ? candidate.holdDetuning : undefined, connector),
    final = run.frames.at(-1)!, fidelity = spatialReturnFidelity(ground, final.real, final.imaginary, dx),
    lowWeight = first.states.slice(0, 2).reduce((sum, state) =>
      sum + spatialReturnFidelity(state.amplitude, final.real, final.imaginary, dx), 0);
  if (Math.abs(fidelity - candidate.fidelity) > 1e-8 ||
      Math.abs(final.leftProbability - candidate.leftProbability) > 1e-8 ||
      Math.abs(Math.max(0, final.norm - lowWeight) - candidate.outsideLowPair) > 1e-8 ||
      Math.abs(final.time - candidate.duration) > 1e-8)
    throw new Error("Atlas path did not replay its saved endpoint");
  return run.frames;
}
export function consistentSpatialWellControlAtlas(request: SpatialWellControlAtlasRequest,
  hold: SpatialWellHoldDetuningResult, asymmetric: SpatialWellAsymmetricReturnResult,
  phase: SpatialWellReturnPhaseResult, fidelity: SpatialWellReturnFidelityResult,
  pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellControlAtlasResult) {
  try {
    if (result.schema !== "quantum-spatial-well-control-atlas-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-control-tradeoff-atlas/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellControlAtlas(request, hold, asymmetric,
      phase, fidelity, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, candidates: result.candidates,
      nondominatedIndices: result.nondominatedIndices, shortlistIndices: result.shortlistIndices,
      summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
