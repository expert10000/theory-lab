import { assertSpatialWellShortlistRobustnessRequest, SHORTLIST_BARRIER_OFFSETS,
  SHORTLIST_DETUNING_OFFSETS, type ShortlistOutcome,
  type SpatialWellShortlistRobustnessRequest, type SpatialWellShortlistRobustnessResult } from "../contracts/spatial-well-shortlist-robustness";
import type { SpatialWellControlAtlasResult } from "../contracts/spatial-well-control-atlas";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
export function computeSpatialWellShortlistRobustness(request: SpatialWellShortlistRobustnessRequest,
  atlas: SpatialWellControlAtlasResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellShortlistRobustnessResult,
    "source" | "model" | "candidates" | "summary"> {
  assertSpatialWellShortlistRobustnessRequest(request);
  if (request.sourceRunId !== atlas.runId || atlas.source.pulseRunId !== pulse.runId ||
      atlas.source.shapedRunId !== shaped.runId || atlas.source.mapRunId !== map.runId ||
      atlas.source.barrierRunId !== barrier.runId || atlas.shortlistIndices.length !== 6 ||
      map.grid.points !== 241) throw new Error("Invalid shortlist robustness source chain");
  const { x, dx } = map.grid,
    nominalGround = barrier.barriers[1].samples[0].states[0].amplitude,
    nominalStart = map.model.startDetuning, nominalEnd = map.model.endDetuning,
    fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  let maxCenterReplayDifference = 0, maxNormError = 0, maxWorkResidual = 0;
  const candidates = atlas.shortlistIndices.map(atlasIndex => {
    const control = atlas.candidates[atlasIndex],
      forward = shaped.rows[control.shapeIndex].rates[control.rateIndex],
      reverse = shaped.rows[control.shapeIndex].rates[control.returnRateIndex],
      substeps = Math.max(forward.substepsPerInterval, reverse.substepsPerInterval),
      connector = control.family === "hold-detuning" &&
        control.holdDetuning !== nominalEnd ? forward.passageDuration / 4 : 0;
    const rawCells = SHORTLIST_BARRIER_OFFSETS.flatMap(barrierOffset =>
      SHORTLIST_DETUNING_OFFSETS.map(detuningOffset => {
        const stiffness = .3 + barrierOffset, start = nominalStart + detuningOffset,
          end = nominalEnd + detuningOffset,
          holdDetuning = control.holdDetuning + detuningOffset,
          actual = spatialWellEigensystem(x, dx, start, stiffness),
          pair = actual.vectors.slice(0, 2),
          params = [x, dx, stiffness, start, end] as const,
          fixedRun = simulateSpatialWellRoundtrip(...params, nominalGround,
            forward.passageDuration, control.holdDuration, substeps,
            undefined, undefined, control.shape, reverse.passageDuration,
            control.family === "hold-detuning" ? holdDetuning : undefined, connector),
          preparedRun = simulateSpatialWellRoundtrip(...params, actual.vectors[0],
            forward.passageDuration, control.holdDuration, substeps,
            undefined, undefined, control.shape, reverse.passageDuration,
            control.family === "hold-detuning" ? holdDetuning : undefined, connector),
          outcome = (frames: typeof fixedRun.frames, target: number[]): ShortlistOutcome => {
            const final = frames.at(-1)!;
            return { fidelity: spatialReturnFidelity(target, final.real, final.imaginary, dx),
              leftProbability: final.leftProbability,
              outsideLowPair: Math.max(0, final.norm - pair.reduce((sum, state) =>
                sum + spatialReturnFidelity(state, final.real, final.imaginary, dx), 0)) };
          },
          fixed = outcome(fixedRun.frames, nominalGround),
          reprepared = outcome(preparedRun.frames, actual.vectors[0]),
          cellNorm = Math.max(...[fixedRun, preparedRun].flatMap(run =>
            run.frames.map(frame => Math.abs(frame.norm - 1)))),
          cellWork = Math.max(...[fixedRun, preparedRun].flatMap(run =>
            run.frames.map(frame =>
              Math.abs(frame.energy - run.frames[0].energy - frame.accumulatedWork))));
        maxNormError = Math.max(maxNormError, cellNorm);
        maxWorkResidual = Math.max(maxWorkResidual, cellWork);
        if (barrierOffset === 0 && detuningOffset === 0)
          maxCenterReplayDifference = Math.max(maxCenterReplayDifference,
            Math.abs(fixed.fidelity - control.fidelity),
            Math.abs(reprepared.fidelity - control.fidelity),
            Math.abs(fixed.leftProbability - control.leftProbability),
            Math.abs(reprepared.leftProbability - control.leftProbability),
            Math.abs(reprepared.outsideLowPair - control.outsideLowPair));
        return { barrierOffset, detuningOffset, fixed, reprepared,
          diagnostics: { maxNormError: cellNorm, maxWorkResidual: cellWork },
          preparedFrames: preparedRun.frames };
      }));
    const cells = rawCells.map(({ preparedFrames: _frames, ...cell }) => cell),
      worstFixedFidelity = Math.min(...cells.map(cell => cell.fixed.fidelity)),
      worstRepreparedFidelity = Math.min(...cells.map(cell => cell.reprepared.fidelity)),
      worstFixedCellIndex = cells.findIndex(cell => cell.fixed.fidelity === worstFixedFidelity),
      worstRepreparedCellIndex = cells.findIndex(cell => cell.reprepared.fidelity === worstRepreparedFidelity),
      worst = rawCells[worstRepreparedCellIndex],
      stiffness = .3 + worst.barrierOffset,
      start = nominalStart + worst.detuningOffset, end = nominalEnd + worst.detuningOffset,
      holdDetuning = control.holdDetuning + worst.detuningOffset,
      target = spatialWellEigensystem(x, dx, start, stiffness).vectors[0],
      fineTarget = spatialWellEigensystem(fineX, fineDx, start, stiffness).vectors[0],
      half = simulateSpatialWellRoundtrip(x, dx, stiffness, start, end, target,
        forward.passageDuration, control.holdDuration, 2 * substeps,
        undefined, undefined, control.shape, reverse.passageDuration,
        control.family === "hold-detuning" ? holdDetuning : undefined, connector),
      fine = simulateSpatialWellRoundtrip(fineX, fineDx, stiffness, start, end, fineTarget,
        forward.passageDuration, control.holdDuration, substeps,
        undefined, undefined, control.shape, reverse.passageDuration,
        control.family === "hold-detuning" ? holdDetuning : undefined, connector),
      frames = worst.preparedFrames,
      diagnostics = {
        maxHalvedStepLeftDifference: Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - half.frames[i].leftProbability))),
        maxGridLeftDifference: Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - fine.frames[i].leftProbability))),
        maxHalvedStepFidelityDifference: Math.abs(worst.reprepared.fidelity -
          spatialReturnFidelity(target, half.frames.at(-1)!.real, half.frames.at(-1)!.imaginary, dx)),
        maxGridFidelityDifference: Math.abs(worst.reprepared.fidelity -
          spatialReturnFidelity(fineTarget, fine.frames.at(-1)!.real, fine.frames.at(-1)!.imaginary, fineDx)),
      };
    if (diagnostics.maxHalvedStepLeftDifference > .02 ||
        diagnostics.maxGridLeftDifference > .03 ||
        diagnostics.maxHalvedStepFidelityDifference > .02 ||
        diagnostics.maxGridFidelityDifference > .03)
      throw new Error(`Shortlist candidate ${atlasIndex} failed grid or timestep refinement`);
    return { atlasIndex, family: control.family, cells,
      summary: { worstFixedFidelity, meanFixedFidelity: mean(cells.map(cell => cell.fixed.fidelity)),
        worstRepreparedFidelity, meanRepreparedFidelity: mean(cells.map(cell => cell.reprepared.fidelity)),
        worstFixedCellIndex, worstRepreparedCellIndex },
      detailed: { cellIndex: worstRepreparedCellIndex,
        frames: frames.map(frame => ({ time: frame.time, detuning: frame.detuning,
          stage: frame.stage, density: frame.density, leftProbability: frame.leftProbability,
          norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork })), diagnostics } };
  });
  if (candidates.length !== 6 || maxCenterReplayDifference > 1e-8 ||
      maxNormError > 1e-7 || maxWorkResidual > 1e-6)
    throw new Error("Shortlist failed source replay, norm, or energy-work checks");
  const bestWorstRepreparedFidelity = Math.max(...candidates.map(item => item.summary.worstRepreparedFidelity)),
    bestCandidateIndex = candidates.findIndex(item => item.summary.worstRepreparedFidelity === bestWorstRepreparedFidelity);
  return { source: { atlasRunId: atlas.runId, atlasResultSha256: request.sourceResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: atlas.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: atlas.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: atlas.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: atlas.source.barrierResultSha256 },
    model: { candidateCount: 6, cellsPerCandidate: 9,
      barrierOffsets: SHORTLIST_BARRIER_OFFSETS, detuningOffsets: SHORTLIST_DETUNING_OFFSETS,
      preparationConventions: ["fixed-nominal-ground", "reprepared-perturbed-ground"],
      gridPoints: 241, stiffness: .3 }, candidates,
    summary: { maxCenterReplayDifference, maxNormError, maxWorkResidual,
      bestWorstRepreparedFidelity, bestCandidateIndex } };
}
export function consistentSpatialWellShortlistRobustness(request: SpatialWellShortlistRobustnessRequest,
  atlas: SpatialWellControlAtlasResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellShortlistRobustnessResult) {
  try {
    if (result.schema !== "quantum-spatial-well-shortlist-robustness-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-six-pulse-offset-test/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellShortlistRobustness(request, atlas, pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, candidates: result.candidates,
      summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
