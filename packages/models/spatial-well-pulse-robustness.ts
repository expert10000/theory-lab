import { assertSpatialWellPulseRobustnessRequest, PULSE_BARRIER_OFFSETS, PULSE_DETUNING_OFFSETS,
  type SpatialWellPulseRobustnessRequest, type SpatialWellPulseRobustnessResult } from "../contracts/spatial-well-pulse-robustness";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot } from "./spatial-well-sweep";

const outsidePair = (pair: number[][], re: number[], im: number[], dx: number, norm: number) =>
  Math.max(0, norm - pair.reduce((sum, vector) => sum +
    dot(vector, re, dx) ** 2 + dot(vector, im, dx) ** 2, 0));

export function computeSpatialWellPulseRobustness(request: SpatialWellPulseRobustnessRequest,
  pulse: SpatialWellPulseSearchResult, shaped: SpatialWellShapedCrossingsResult,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult):
  Pick<SpatialWellPulseRobustnessResult, "source" | "model" | "cells" | "summary"> {
  assertSpatialWellPulseRobustnessRequest(request);
  if (request.sourceRunId !== pulse.runId || pulse.source.shapedRunId !== shaped.runId ||
      pulse.source.mapRunId !== map.runId || pulse.source.barrierRunId !== barrier.runId ||
      pulse.winner.shape !== shaped.rows[pulse.winner.shapeIndex]?.shape)
    throw new Error("Invalid pulse robustness source chain");
  const { winner } = pulse, rate = shaped.rows[winner.shapeIndex].rates[winner.rateIndex],
    nominal = barrier.barriers[1].samples[0].states[0].amplitude,
    nominalStart = map.model.startDetuning, nominalEnd = map.model.endDetuning,
    { x, dx } = map.grid;
  const holdDuration = rate.points[winner.holdIndex].holdDuration;
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const cells = PULSE_BARRIER_OFFSETS.flatMap(barrierOffset =>
    PULSE_DETUNING_OFFSETS.map(detuningOffset => {
      const stiffness = .3 + barrierOffset, start = nominalStart + detuningOffset,
        end = nominalEnd + detuningOffset,
        actual = spatialWellEigensystem(x, dx, start, stiffness);
      const nominalRun = simulateSpatialWellRoundtrip(x, dx, stiffness, start, end,
        nominal, rate.passageDuration, holdDuration, rate.substepsPerInterval,
        undefined, undefined, winner.shape);
      const preparedRun = simulateSpatialWellRoundtrip(x, dx, stiffness, start, end,
        actual.vectors[0], rate.passageDuration, holdDuration, rate.substepsPerInterval,
        undefined, undefined, winner.shape);
      const refined = simulateSpatialWellRoundtrip(x, dx, stiffness, start, end,
        actual.vectors[0], rate.passageDuration, holdDuration, 2 * rate.substepsPerInterval,
        undefined, undefined, winner.shape);
      const fineInitial = spatialWellEigensystem(fineX, fineDx, start, stiffness).vectors[0];
      const fine = simulateSpatialWellRoundtrip(fineX, fineDx, stiffness, start, end,
        fineInitial, rate.passageDuration, holdDuration, rate.substepsPerInterval,
        undefined, undefined, winner.shape);
      const maxNormError = Math.max(...[nominalRun, preparedRun].flatMap(run =>
        run.frames.map(frame => Math.abs(frame.norm - 1))));
      const maxWorkResidual = Math.max(...[nominalRun, preparedRun].flatMap(run =>
        run.frames.map(frame => Math.abs(frame.energy - run.frames[0].energy - frame.accumulatedWork))));
      const maxHalvedStepLeftDifference = Math.max(...preparedRun.frames.map((frame, i) =>
        Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
      const maxGridLeftDifference = Math.max(...preparedRun.frames.map((frame, i) =>
        Math.abs(frame.leftProbability - fine.frames[i].leftProbability)));
      if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
          maxHalvedStepLeftDifference > .02 || maxGridLeftDifference > .03)
        throw new Error(`Pulse robustness failed convergence at barrier ${barrierOffset}, detuning ${detuningOffset}`);
      const nominalFinal = nominalRun.frames.at(-1)!, preparedFinal = preparedRun.frames.at(-1)!;
      return { barrierOffset, detuningOffset, stiffness,
        nominalPreparedLeftProbability: nominalFinal.leftProbability,
        repreparedLeftProbability: preparedFinal.leftProbability,
        nominalPreparedOutsideLowPair: outsidePair(actual.vectors.slice(0, 2),
          nominalFinal.real, nominalFinal.imaginary, dx, nominalFinal.norm),
        repreparedOutsideLowPair: outsidePair(actual.vectors.slice(0, 2),
          preparedFinal.real, preparedFinal.imaginary, dx, preparedFinal.norm),
        nominalPreparedTrack: nominalRun.frames.map(frame => frame.leftProbability),
        frames: preparedRun.frames.map(frame => ({ time: frame.time, detuning: frame.detuning,
          stage: frame.stage, density: frame.density, leftProbability: frame.leftProbability,
          norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork })),
        diagnostics: { maxNormError, maxWorkResidual,
          maxHalvedStepLeftDifference, maxGridLeftDifference } };
    }));
  if (cells.length !== 9) throw new Error("Pulse robustness grid changed");
  const center = cells[4], sourceFrames = pulse.verification.frames;
  const maxCenterReplayDifference = Math.max(...center.frames.map((frame, i) =>
    Math.max(Math.abs(frame.leftProbability - sourceFrames[i].leftProbability),
      Math.abs(center.nominalPreparedTrack[i] - sourceFrames[i].leftProbability),
      ...frame.density.map((value, j) => Math.abs(value - sourceFrames[i].density[j])))));
  if (maxCenterReplayDifference > 1e-9) throw new Error("Nominal pulse did not replay at robustness center");
  const minimumRepreparedLeftProbability = Math.min(...cells.map(cell => cell.repreparedLeftProbability)),
    minimumNominalPreparedLeftProbability = Math.min(...cells.map(cell => cell.nominalPreparedLeftProbability));
  const worstCellIndex = cells.findIndex(cell => cell.repreparedLeftProbability === minimumRepreparedLeftProbability);
  return { source: { pulseRunId: pulse.runId, pulseResultSha256: request.sourceResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: pulse.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: pulse.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: pulse.source.barrierResultSha256 },
    model: { barrierOffsets: PULSE_BARRIER_OFFSETS, detuningOffsets: PULSE_DETUNING_OFFSETS,
      nominalStiffness: .3, initialConditions: ["nominal-ground", "perturbed-ground"],
      shape: winner.shape, passageDuration: rate.passageDuration,
      holdDuration, substepsPerInterval: rate.substepsPerInterval,
      startDetuning: nominalStart, endDetuning: nominalEnd,
      gridPoints: 241, recordedFrames: 21 }, cells,
    summary: { nominalLeftProbability: pulse.winner.leftProbability,
      minimumRepreparedLeftProbability, minimumNominalPreparedLeftProbability,
      worstCellIndex, maxRepreparedLoss: pulse.winner.leftProbability - minimumRepreparedLeftProbability,
      maxNominalPreparedLoss: pulse.winner.leftProbability - minimumNominalPreparedLeftProbability,
      maxCenterReplayDifference } };
}
export function consistentSpatialWellPulseRobustness(request: SpatialWellPulseRobustnessRequest,
  pulse: SpatialWellPulseSearchResult, shaped: SpatialWellShapedCrossingsResult,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult,
  result: SpatialWellPulseRobustnessResult) {
  try {
    if (result.schema !== "quantum-spatial-well-pulse-robustness-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-pulse-offset-grid/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellPulseRobustness(request, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model,
      cells: result.cells, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
