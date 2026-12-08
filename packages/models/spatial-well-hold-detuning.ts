import { assertSpatialWellHoldDetuningRequest, HOLD_DETUNING_FACTORS, HOLD_RATE_FACTORS,
  type SpatialWellHoldDetuningRequest, type SpatialWellHoldDetuningResult } from "../contracts/spatial-well-hold-detuning";
import { SPATIAL_INTERFERENCE_HOLD_PHASES } from "../contracts/spatial-well-interference";
import type { SpatialWellAsymmetricReturnResult } from "../contracts/spatial-well-asymmetric-return";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";
import { localizedBasis } from "./spatial-well-sweep";

export function computeSpatialWellHoldDetuning(request: SpatialWellHoldDetuningRequest,
  asymmetric: SpatialWellAsymmetricReturnResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellHoldDetuningResult,
    "source" | "model" | "rows" | "detailed" | "summary"> {
  assertSpatialWellHoldDetuningRequest(request);
  if (request.sourceRunId !== asymmetric.runId || asymmetric.source.pulseRunId !== pulse.runId ||
      pulse.source.shapedRunId !== shaped.runId || pulse.source.mapRunId !== map.runId ||
      pulse.source.barrierRunId !== barrier.runId || map.grid.points !== 241)
    throw new Error("Invalid hold-detuning source chain");
  const shape = pulse.winner.shape, shapeIndex = shaped.rows.findIndex(row => row.shape === shape);
  if (shapeIndex < 0 || asymmetric.model.shape !== shape) throw new Error("Hold-detuning shape changed");
  const { row, left, right } = localizedBasis(barrier, 1), { x, dx } = map.grid,
    start = map.model.startDetuning, end = map.model.endDetuning,
    ground = row.samples[0].states[0].amplitude,
    returnedPair = row.samples[0].states.slice(0, 2).map(state => state.amplitude),
    first = row.samples[0], last = row.samples.at(-1)!,
    model = { left, right, leftStart: first.model.leftEnergy, leftEnd: last.model.leftEnergy,
      rightStart: first.model.rightEnergy, rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel },
    fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480,
    fineGround = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
  const detailed: SpatialWellHoldDetuningResult["detailed"] = [];
  let maxCenterReplayDifference = 0, maxNormError = 0, maxWorkResidual = 0;
  const rows = HOLD_DETUNING_FACTORS.map((holdDetuningFactor, detuningIndex) => {
    const holdDetuning = end * holdDetuningFactor,
      eig = spatialWellEigensystem(x, dx, holdDetuning, row.stiffness),
      holdGap = eig.energies[1] - eig.energies[0];
    return { holdDetuningFactor, holdDetuning, holdGap,
      rates: HOLD_RATE_FACTORS.map((rateFactor, rateIndex) => {
        const sourceRate = shaped.rows[shapeIndex].rates[rateIndex],
          passageDuration = sourceRate.passageDuration,
          connectorDuration = detuningIndex === 1 ? 0 : passageDuration / 4;
        return { rateFactor, passageDuration,
          points: SPATIAL_INTERFERENCE_HOLD_PHASES.map((holdPhaseGuide, holdIndex) => {
            const holdDuration = holdPhaseGuide / holdGap,
              substeps = sourceRate.substepsPerInterval,
              base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
                ground, passageDuration, holdDuration, substeps,
                [eig.vectors[0], eig.vectors[1]], model, shape, passageDuration,
                holdDetuning, connectorDuration),
              frames = base.frames, final = frames[24],
              fidelity = spatialReturnFidelity(ground, final.real, final.imaginary, dx),
              lowWeight = returnedPair.reduce((sum, state) => sum +
                spatialReturnFidelity(state, final.real, final.imaginary, dx), 0),
              finalOutsideLowPair = Math.max(0, final.norm - lowWeight),
              cellNorm = Math.max(...frames.map(frame => Math.abs(frame.norm - 1))),
              cellWork = Math.max(...frames.map(frame =>
                Math.abs(frame.energy - frames[0].energy - frame.accumulatedWork)));
            maxNormError = Math.max(maxNormError, cellNorm);
            maxWorkResidual = Math.max(maxWorkResidual, cellWork);
            if (detuningIndex === 1) {
              const sourcePoint = sourceRate.points[holdIndex];
              maxCenterReplayDifference = Math.max(maxCenterReplayDifference,
                Math.abs(final.leftProbability - sourcePoint.fullGridLeftProbability),
                Math.abs(final.modelLeftProbability - sourcePoint.twoStateLeftProbability),
                Math.abs(holdDuration - sourcePoint.holdDuration));
            }
            if (rateIndex === 1 && holdIndex === 4) {
              const half = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
                ground, passageDuration, holdDuration, substeps * 2,
                undefined, undefined, shape, passageDuration, holdDetuning, connectorDuration),
                fine = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, start, end,
                  fineGround, passageDuration, holdDuration, substeps,
                  undefined, undefined, shape, passageDuration, holdDetuning, connectorDuration),
                diagnostics = {
                  maxHalvedStepLeftDifference: Math.max(...frames.map((frame, i) =>
                    Math.abs(frame.leftProbability - half.frames[i].leftProbability))),
                  maxGridLeftDifference: Math.max(...frames.map((frame, i) =>
                    Math.abs(frame.leftProbability - fine.frames[i].leftProbability))),
                  maxHalvedStepFidelityDifference: Math.abs(fidelity - spatialReturnFidelity(ground,
                    half.frames[24].real, half.frames[24].imaginary, dx)),
                  maxGridFidelityDifference: Math.abs(fidelity - spatialReturnFidelity(fineGround,
                    fine.frames[24].real, fine.frames[24].imaginary, fineDx)),
                };
              if (diagnostics.maxHalvedStepLeftDifference > .02 ||
                  diagnostics.maxGridLeftDifference > .03 ||
                  diagnostics.maxHalvedStepFidelityDifference > .02 ||
                  diagnostics.maxGridFidelityDifference > .03)
                throw new Error("Hold-detuning detailed path failed grid or timestep refinement");
              detailed.push({ holdDetuningFactor, rateFactor: 4, holdIndex: 4,
                frames: frames.map(frame => ({ time: frame.time, detuning: frame.detuning,
                  stage: frame.stage, density: frame.density, leftProbability: frame.leftProbability,
                  twoStateLeftProbability: frame.modelLeftProbability, norm: frame.norm,
                  energy: frame.energy, accumulatedWork: frame.accumulatedWork })), diagnostics });
            }
            return { holdIndex, holdPhaseGuide, holdDuration, connectorDuration,
              totalDuration: final.time, fullGridLeftProbability: final.leftProbability,
              twoStateLeftProbability: final.modelLeftProbability, returnFidelity: fidelity,
              finalOutsideLowPair, spatialHoldPhaseAdvance: base.spatialPhaseAdvance,
              twoStateHoldPhaseAdvance: base.modelPhaseAdvance,
              diagnostics: { maxNormError: cellNorm, maxWorkResidual: cellWork } };
          }) };
      }) };
  });
  if (detailed.length !== 3 || maxCenterReplayDifference > 1e-9 ||
      maxNormError > 1e-7 || maxWorkResidual > 1e-6)
    throw new Error("Hold-detuning replay, norm, or energy-work check failed");
  const all = rows.flatMap((row, detuningIndex) => row.rates.flatMap((rate, rateIndex) =>
    rate.points.map((point, holdIndex) => ({ detuningIndex, rateIndex, holdIndex,
      fidelity: point.returnFidelity }))));
  const best = all.reduce((winner, point) => point.fidelity > winner.fidelity ? point : winner);
  return { source: { asymmetricRunId: asymmetric.runId, asymmetricResultSha256: request.sourceResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: asymmetric.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: asymmetric.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: asymmetric.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: asymmetric.source.barrierResultSha256 },
    model: { shape, holdDetuningFactors: HOLD_DETUNING_FACTORS, rateFactors: HOLD_RATE_FACTORS,
      holdCount: 9, gridPoints: 241, recordedFrames: 25,
      connectorFractionOfPassage: .25, stiffness: .3 },
    rows, detailed,
    summary: { maxCenterReplayDifference, maxNormError, maxWorkResidual,
      bestFidelity: best.fidelity, bestDetuningIndex: best.detuningIndex,
      bestRateIndex: best.rateIndex, bestHoldIndex: best.holdIndex } };
}
export function consistentSpatialWellHoldDetuning(request: SpatialWellHoldDetuningRequest,
  asymmetric: SpatialWellAsymmetricReturnResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellHoldDetuningResult) {
  try {
    if (result.schema !== "quantum-spatial-well-hold-detuning-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-hold-detuning-roundtrip/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellHoldDetuning(request, asymmetric, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, rows: result.rows,
      detailed: result.detailed, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
