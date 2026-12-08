import { assertSpatialWellAsymmetricReturnRequest, ASYMMETRIC_RATE_FACTORS,
  type SpatialWellAsymmetricReturnRequest, type SpatialWellAsymmetricReturnResult } from "../contracts/spatial-well-asymmetric-return";
import type { SpatialWellReturnPhaseResult } from "../contracts/spatial-well-return-phase";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";
import { localizedBasis } from "./spatial-well-sweep";

const detailedPairs = [[0, 2], [1, 1], [2, 0]] as const;
export function computeSpatialWellAsymmetricReturn(request: SpatialWellAsymmetricReturnRequest,
  phase: SpatialWellReturnPhaseResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellAsymmetricReturnResult,
    "source" | "model" | "rows" | "detailed" | "summary"> {
  assertSpatialWellAsymmetricReturnRequest(request);
  if (request.sourceRunId !== phase.runId || phase.source.pulseRunId !== pulse.runId ||
      pulse.source.shapedRunId !== shaped.runId || pulse.source.mapRunId !== map.runId ||
      pulse.source.barrierRunId !== barrier.runId || map.grid.points !== 241)
    throw new Error("Invalid asymmetric return source chain");
  const shape = pulse.winner.shape, shapeIndex = shaped.rows.findIndex(row => row.shape === shape);
  if (shapeIndex < 0) throw new Error("Selected pulse shape is unavailable");
  const { row, left, right } = localizedBasis(barrier, 1),
    first = row.samples[0], last = row.samples.at(-1)!, ground = first.states[0].amplitude,
    pair = first.states.slice(0, 2).map(state => state.amplitude),
    model = { left, right, leftStart: first.model.leftEnergy, leftEnd: last.model.leftEnergy,
      rightStart: first.model.rightEnergy, rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel },
    { x, dx } = map.grid, start = map.model.startDetuning, end = map.model.endDetuning,
    fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480,
    fineGround = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
  let maxDiagonalReplayDifference = 0, maxNormError = 0, maxWorkResidual = 0;
  const detailed: SpatialWellAsymmetricReturnResult["detailed"] = [];
  const rows = ASYMMETRIC_RATE_FACTORS.map((forwardFactor, forwardIndex) => {
    const forward = shaped.rows[shapeIndex].rates[forwardIndex];
    return { forwardFactor, returnRates: ASYMMETRIC_RATE_FACTORS.map((returnFactor, returnIndex) => {
      const reverse = shaped.rows[shapeIndex].rates[returnIndex],
        substeps = Math.max(forward.substepsPerInterval, reverse.substepsPerInterval);
      const points = forward.points.map((holdPoint, holdIndex) => {
        const base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
          ground, forward.passageDuration, holdPoint.holdDuration, substeps,
          [last.states[0].amplitude, last.states[1].amplitude], model, shape,
          reverse.passageDuration);
        const frames = base.frames, final = frames[20],
          returnFidelity = spatialReturnFidelity(ground, final.real, final.imaginary, dx),
          lowWeight = pair.reduce((sum, state) => sum +
            spatialReturnFidelity(state, final.real, final.imaginary, dx), 0),
          finalOutsideLowPair = Math.max(0, final.norm - lowWeight),
          maxCellNormError = Math.max(...frames.map(frame => Math.abs(frame.norm - 1))),
          maxCellWorkResidual = Math.max(...frames.map(frame =>
            Math.abs(frame.energy - frames[0].energy - frame.accumulatedWork)));
        maxNormError = Math.max(maxNormError, maxCellNormError);
        maxWorkResidual = Math.max(maxWorkResidual, maxCellWorkResidual);
        if (forwardIndex === returnIndex) {
          const sourcePoint = forward.points[holdIndex],
            fidelityPoint = pulse.candidates.findIndex(item => item.shape === shape &&
              item.rateIndex === forwardIndex && item.holdIndex === holdIndex);
          if (fidelityPoint < 0) throw new Error("Missing symmetric candidate");
          const phasePath = phase.paths.find(path => path.candidateIndex === fidelityPoint);
          maxDiagonalReplayDifference = Math.max(maxDiagonalReplayDifference,
            Math.abs(final.leftProbability - sourcePoint.fullGridLeftProbability),
            Math.abs(final.modelLeftProbability - sourcePoint.twoStateLeftProbability),
            phasePath ? Math.abs(returnFidelity - phasePath.finalFidelity) : 0);
        }
        if (holdIndex === 4 && detailedPairs.some(([f, r]) => f === forwardIndex && r === returnIndex)) {
          const halfStep = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
            ground, forward.passageDuration, holdPoint.holdDuration, 2 * substeps,
            undefined, undefined, shape, reverse.passageDuration);
          const fine = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, start, end,
            fineGround, forward.passageDuration, holdPoint.holdDuration, substeps,
            undefined, undefined, shape, reverse.passageDuration);
          const diagnostics = { maxHalvedStepLeftDifference: Math.max(...frames.map((frame, i) =>
              Math.abs(frame.leftProbability - halfStep.frames[i].leftProbability))),
            maxGridLeftDifference: Math.max(...frames.map((frame, i) =>
              Math.abs(frame.leftProbability - fine.frames[i].leftProbability))),
            maxHalvedStepFidelityDifference: Math.abs(returnFidelity - spatialReturnFidelity(ground,
              halfStep.frames[20].real, halfStep.frames[20].imaginary, dx)),
            maxGridFidelityDifference: Math.abs(returnFidelity - spatialReturnFidelity(fineGround,
              fine.frames[20].real, fine.frames[20].imaginary, fineDx)) };
          if (diagnostics.maxHalvedStepLeftDifference > .02 || diagnostics.maxGridLeftDifference > .03 ||
              diagnostics.maxHalvedStepFidelityDifference > .02 || diagnostics.maxGridFidelityDifference > .03)
            throw new Error("Asymmetric detailed path failed grid or timestep refinement");
          detailed.push({ forwardFactor, returnFactor, holdIndex: 4,
            frames: frames.map(frame => ({ time: frame.time, detuning: frame.detuning,
              stage: frame.stage, density: frame.density, leftProbability: frame.leftProbability,
              twoStateLeftProbability: frame.modelLeftProbability, norm: frame.norm,
              energy: frame.energy, accumulatedWork: frame.accumulatedWork })), diagnostics });
        }
        return { holdIndex, holdPhaseGuide: holdPoint.holdPhaseGuide,
          holdDuration: holdPoint.holdDuration,
          fullGridLeftProbability: final.leftProbability,
          twoStateLeftProbability: final.modelLeftProbability,
          returnFidelity, finalOutsideLowPair,
          diagnostics: { maxNormError: maxCellNormError, maxWorkResidual: maxCellWorkResidual } };
      });
      return { returnFactor, points };
    }) };
  });
  if (detailed.length !== 3 || maxDiagonalReplayDifference > 1e-9 ||
      maxNormError > 1e-7 || maxWorkResidual > 1e-6)
    throw new Error("Asymmetric return failed count, symmetric replay, norm, or work checks");
  const all = rows.flatMap((row, forwardIndex) => row.returnRates.flatMap((rate, returnIndex) =>
    rate.points.map((point, holdIndex) => ({ forwardIndex, returnIndex, holdIndex, fidelity: point.returnFidelity }))));
  const best = all.reduce((winner, point) => point.fidelity > winner.fidelity ? point : winner);
  return { source: { phaseRunId: phase.runId, phaseResultSha256: request.sourceResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: phase.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: phase.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: phase.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: phase.source.barrierResultSha256 },
    model: { shape, rateFactors: ASYMMETRIC_RATE_FACTORS, holdCount: 9,
      gridPoints: 241, recordedFrames: 21, stiffness: .3 },
    rows, detailed,
    summary: { maxDiagonalReplayDifference, maxNormError, maxWorkResidual,
      bestFidelity: best.fidelity, bestForwardIndex: best.forwardIndex,
      bestReturnIndex: best.returnIndex, bestHoldIndex: best.holdIndex } };
}
export function consistentSpatialWellAsymmetricReturn(request: SpatialWellAsymmetricReturnRequest,
  phase: SpatialWellReturnPhaseResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellAsymmetricReturnResult) {
  try {
    if (result.schema !== "quantum-spatial-well-asymmetric-return-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-asymmetric-roundtrip/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellAsymmetricReturn(request, phase, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, rows: result.rows,
      detailed: result.detailed, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
