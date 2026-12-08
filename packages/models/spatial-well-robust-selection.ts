import { assertSpatialWellRobustSelectionRequest, HELDOUT_BARRIER_OFFSETS,
  HELDOUT_DETUNING_OFFSETS, type RobustSelectionEvaluation,
  type SpatialWellRobustSelectionRequest, type SpatialWellRobustSelectionResult } from "../contracts/spatial-well-robust-selection";
import type { SpatialWellTimingSensitivityResult } from "../contracts/spatial-well-timing-sensitivity";
import type { SpatialWellShortlistRobustnessResult } from "../contracts/spatial-well-shortlist-robustness";
import type { AtlasCandidate, SpatialWellControlAtlasResult } from "../contracts/spatial-well-control-atlas";
import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";
import { dot } from "./spatial-well-sweep";

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
export function computeSpatialWellRobustSelection(request: SpatialWellRobustSelectionRequest,
  timing: SpatialWellTimingSensitivityResult, shortlist: SpatialWellShortlistRobustnessResult,
  atlas: SpatialWellControlAtlasResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellRobustSelectionResult,
    "source" | "rule" | "ranking" | "selectedAtlasIndex" | "previousWinnerAtlasIndex" |
    "evaluations" | "summary"> {
  assertSpatialWellRobustSelectionRequest(request);
  if (request.sourceRunId !== timing.runId || timing.source.shortlistRunId !== shortlist.runId ||
      shortlist.source.atlasRunId !== atlas.runId || atlas.source.pulseRunId !== pulse.runId ||
      atlas.source.shapedRunId !== shaped.runId || atlas.source.mapRunId !== map.runId ||
      atlas.source.barrierRunId !== barrier.runId || shortlist.candidates.length !== 6)
    throw new Error("Invalid robust-selection source chain");
  const ranking = shortlist.candidates.map(item => {
    const control = atlas.candidates[item.atlasIndex],
      worstLeakage = Math.max(...item.cells.map(cell => cell.reprepared.outsideLowPair));
    return { atlasIndex: item.atlasIndex, worstFidelity: item.summary.worstRepreparedFidelity,
      worstLeakage, nominalDuration: control.duration,
      qualifies: item.summary.worstRepreparedFidelity >= .8 && worstLeakage <= .3 &&
        control.duration <= 120 };
  });
  const qualifying = ranking.filter(item => item.qualifies).sort((a, b) =>
    b.worstFidelity - a.worstFidelity || a.nominalDuration - b.nominalDuration ||
    a.atlasIndex - b.atlasIndex),
    selectedAtlasIndex = qualifying[0]?.atlasIndex ?? null,
    previousWinner = atlas.candidates.find(item => item.family === "shaped" &&
      item.shapeIndex === pulse.winner.shapeIndex && item.rateIndex === pulse.winner.rateIndex &&
      item.holdIndex === pulse.winner.holdIndex);
  if (!previousWinner) throw new Error("Previous pulse winner is missing from atlas");
  const previousWinnerAtlasIndex = previousWinner.index,
    { x, dx } = map.grid, first = barrier.barriers[1].samples[0],
    nominalGround = first.states[0].amplitude,
    start0 = map.model.startDetuning, end0 = map.model.endDetuning,
    fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  let maxNormError = 0, maxWorkResidual = 0, maxRefinementDifference = 0;
  const evaluate = (label: "selected" | "previous-winner", control: AtlasCandidate): RobustSelectionEvaluation => {
    const forward = shaped.rows[control.shapeIndex].rates[control.rateIndex],
      reverse = shaped.rows[control.shapeIndex].rates[control.returnRateIndex],
      substeps = Math.max(forward.substepsPerInterval, reverse.substepsPerInterval),
      connector = control.family === "hold-detuning" && control.holdDetuning !== end0 ?
        forward.passageDuration / 4 : 0;
    let representativeFrames: RobustSelectionEvaluation["frames"] = [];
    const cells = HELDOUT_BARRIER_OFFSETS.flatMap(barrierOffset =>
      HELDOUT_DETUNING_OFFSETS.map(detuningOffset => {
        const stiffness = .3 + barrierOffset, start = start0 + detuningOffset,
          end = end0 + detuningOffset, holdDetuning = control.holdDetuning + detuningOffset,
          actual = spatialWellEigensystem(x, dx, start, stiffness),
          pair = actual.vectors.slice(0, 2), target = actual.vectors[0],
          fineActual = spatialWellEigensystem(fineX, fineDx, start, stiffness),
          run = (gridX: number[], gridDx: number, initial: number[], steps: number) =>
            simulateSpatialWellRoundtrip(gridX, gridDx, stiffness, start, end, initial,
              forward.passageDuration, control.holdDuration, steps, undefined, undefined,
              control.shape, reverse.passageDuration,
              control.family === "hold-detuning" ? holdDetuning : undefined, connector),
          fixedRun = run(x, dx, nominalGround, substeps),
          preparedRun = run(x, dx, target, substeps),
          half = run(x, dx, target, 2 * substeps),
          fine = run(fineX, fineDx, fineActual.vectors[0], substeps),
          outcome = (frames: typeof preparedRun.frames, fidelityTarget: number[]) => {
            const final = frames.at(-1)!;
            return { fidelity: spatialReturnFidelity(fidelityTarget, final.real, final.imaginary, dx),
              leftProbability: final.leftProbability,
              leakage: Math.max(0, final.norm - pair.reduce((sum, state) =>
                sum + spatialReturnFidelity(state, final.real, final.imaginary, dx), 0)) };
          },
          fixed = outcome(fixedRun.frames, nominalGround), reprepared = outcome(preparedRun.frames, target),
          maxCellNorm = Math.max(...[fixedRun, preparedRun].flatMap(item =>
            item.frames.map(frame => Math.abs(frame.norm - 1)))),
          maxCellWork = Math.max(...[fixedRun, preparedRun].flatMap(item =>
            item.frames.map(frame => Math.abs(frame.energy - item.frames[0].energy - frame.accumulatedWork)))),
          halvedStepFidelityDifference = Math.abs(reprepared.fidelity - spatialReturnFidelity(target,
            half.frames.at(-1)!.real, half.frames.at(-1)!.imaginary, dx)),
          gridFidelityDifference = Math.abs(reprepared.fidelity - spatialReturnFidelity(fineActual.vectors[0],
            fine.frames.at(-1)!.real, fine.frames.at(-1)!.imaginary, fineDx));
        maxNormError = Math.max(maxNormError, maxCellNorm);
        maxWorkResidual = Math.max(maxWorkResidual, maxCellWork);
        maxRefinementDifference = Math.max(maxRefinementDifference,
          halvedStepFidelityDifference, gridFidelityDifference);
        if (halvedStepFidelityDifference > .02 || gridFidelityDifference > .03)
          throw new Error("Held-out finalist failed endpoint convergence");
        if (barrierOffset === HELDOUT_BARRIER_OFFSETS[0] &&
            detuningOffset === HELDOUT_DETUNING_OFFSETS[0])
          representativeFrames = preparedRun.frames.map(frame => {
            const real = dot(target, frame.real, dx), imaginary = dot(target, frame.imaginary, dx),
              targetFidelity = real * real + imaginary * imaginary;
            return { time: frame.time, detuning: frame.detuning, density: frame.density,
              leftProbability: frame.leftProbability, targetFidelity,
              overlapPhase: targetFidelity > 1e-12 ? Math.atan2(imaginary, real) : null,
              norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork };
          });
        return { barrierOffset, detuningOffset, fixed, reprepared,
          diagnostics: { maxNormError: maxCellNorm, maxWorkResidual: maxCellWork,
            halvedStepFidelityDifference, gridFidelityDifference } };
      }));
    const fidelities = cells.map(cell => cell.reprepared.fidelity);
    return { label, atlasIndex: control.index, family: control.family, cells,
      worstRepreparedFidelity: Math.min(...fidelities), meanRepreparedFidelity: mean(fidelities),
      representativeCellIndex: 0, frames: representativeFrames };
  };
  const evaluations = [
    ...(selectedAtlasIndex === null ? [] : [evaluate("selected", atlas.candidates[selectedAtlasIndex])]),
    evaluate("previous-winner", previousWinner)
  ];
  if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 || evaluations.some(item => item.frames.length < 21))
    throw new Error("Held-out norm, work, or playback check failed");
  const selected = evaluations.find(item => item.label === "selected") ?? null,
    original = evaluations.find(item => item.label === "previous-winner")!;
  return { source: { timingRunId: timing.runId, timingResultSha256: request.sourceResultSha256,
      shortlistRunId: shortlist.runId, shortlistResultSha256: timing.source.shortlistResultSha256,
      atlasRunId: atlas.runId, atlasResultSha256: timing.source.atlasResultSha256,
      pulseRunId: pulse.runId, pulseResultSha256: atlas.source.pulseResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: atlas.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: atlas.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: atlas.source.barrierResultSha256 },
    rule: { minimumWorstRepreparedFidelity: .8, maximumWorstRepreparedLeakage: .3,
      maximumNominalDuration: 120, objective: "maximize-worst-reprepared-fidelity",
      tieBreak: "shorter-then-atlas-index", trainingCells: 9, heldoutCells: 4 },
    ranking, selectedAtlasIndex, previousWinnerAtlasIndex, evaluations,
    summary: { qualifyingCount: qualifying.length, maxNormError, maxWorkResidual,
      maxRefinementDifference, selectedWorstHeldoutFidelity: selected?.worstRepreparedFidelity ?? null,
      previousWinnerWorstHeldoutFidelity: original.worstRepreparedFidelity } };
}
export function consistentSpatialWellRobustSelection(request: SpatialWellRobustSelectionRequest,
  timing: SpatialWellTimingSensitivityResult, shortlist: SpatialWellShortlistRobustnessResult,
  atlas: SpatialWellControlAtlasResult, pulse: SpatialWellPulseSearchResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellRobustSelectionResult) {
  try {
    if (result.schema !== "quantum-spatial-well-robust-selection-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-heldout-minimax/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellRobustSelection(request, timing, shortlist, atlas,
      pulse, shaped, map, barrier);
    return JSON.stringify({ source: result.source, rule: result.rule, ranking: result.ranking,
      selectedAtlasIndex: result.selectedAtlasIndex, previousWinnerAtlasIndex: result.previousWinnerAtlasIndex,
      evaluations: result.evaluations, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
