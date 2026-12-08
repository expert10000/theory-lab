import { assertSpatialWellTimingSensitivityRequest, TIMING_FACTORS,
  type SpatialWellTimingSensitivityRequest, type SpatialWellTimingSensitivityResult } from "../contracts/spatial-well-timing-sensitivity";
import type { SpatialWellShortlistRobustnessResult } from "../contracts/spatial-well-shortlist-robustness";
import type { SpatialWellControlAtlasResult } from "../contracts/spatial-well-control-atlas";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";

export function computeSpatialWellTimingSensitivity(request: SpatialWellTimingSensitivityRequest,
  shortlist: SpatialWellShortlistRobustnessResult, atlas: SpatialWellControlAtlasResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellTimingSensitivityResult,
    "source" | "model" | "candidates" | "summary"> {
  assertSpatialWellTimingSensitivityRequest(request);
  if (request.sourceRunId !== shortlist.runId || shortlist.source.atlasRunId !== atlas.runId ||
      atlas.source.shapedRunId !== shaped.runId || atlas.source.mapRunId !== map.runId ||
      atlas.source.barrierRunId !== barrier.runId || shortlist.candidates.length !== 6)
    throw new Error("Invalid timing source chain");
  const chosen = Array.from(new Set([0, 3, shortlist.summary.bestCandidateIndex, 1, 2, 4, 5])).slice(0, 3),
    { x, dx } = map.grid, first = barrier.barriers[1].samples[0],
    ground = first.states[0].amplitude, lowPair = first.states.slice(0, 2).map(state => state.amplitude),
    start = map.model.startDetuning, end = map.model.endDetuning,
    fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480,
    fineGround = spatialWellEigensystem(fineX, fineDx, start, .3).vectors[0];
  let maxCenterReplayDifference = 0, maxNormError = 0, maxWorkResidual = 0,
    maxRefinementDifference = 0;
  const candidates = chosen.map(shortlistIndex => {
    const sourceCandidate = shortlist.candidates[shortlistIndex],
      control = atlas.candidates[sourceCandidate.atlasIndex],
      forward = shaped.rows[control.shapeIndex].rates[control.rateIndex],
      reverse = shaped.rows[control.shapeIndex].rates[control.returnRateIndex],
      substeps = Math.max(forward.substepsPerInterval, reverse.substepsPerInterval),
      hasExcursion = control.family === "hold-detuning",
      connectorBase = hasExcursion && control.holdDetuning !== end ? forward.passageDuration / 4 : 0;
    let centerFrames: SpatialWellTimingSensitivityResult["candidates"][number]["centerFrames"] = [];
    const cells = TIMING_FACTORS.flatMap(passageFactor => TIMING_FACTORS.map(holdFactor => {
      const passage = forward.passageDuration * passageFactor,
        returnPassage = reverse.passageDuration * passageFactor,
        hold = control.holdDuration * holdFactor,
        connector = connectorBase * passageFactor,
        run = (gridX: number[], gridDx: number, initial: number[], steps: number) =>
          simulateSpatialWellRoundtrip(gridX, gridDx, .3, start, end, initial, passage,
            hold, steps, undefined, undefined, control.shape, returnPassage,
            hasExcursion ? control.holdDetuning : undefined, connector),
        base = run(x, dx, ground, substeps), half = run(x, dx, ground, 2 * substeps),
        fine = run(fineX, fineDx, fineGround, substeps),
        frames = base.frames, final = frames.at(-1)!,
        fidelity = spatialReturnFidelity(ground, final.real, final.imaginary, dx),
        outsideLowPair = Math.max(0, final.norm - lowPair.reduce((sum, state) =>
          sum + spatialReturnFidelity(state, final.real, final.imaginary, dx), 0)),
        diagnostics = {
          maxNormError: Math.max(...frames.map(frame => Math.abs(frame.norm - 1))),
          maxWorkResidual: Math.max(...frames.map(frame =>
            Math.abs(frame.energy - frames[0].energy - frame.accumulatedWork))),
          halvedStepLeftDifference: Math.max(...frames.map((frame, i) =>
            Math.abs(frame.leftProbability - half.frames[i].leftProbability))),
          gridLeftDifference: Math.max(...frames.map((frame, i) =>
            Math.abs(frame.leftProbability - fine.frames[i].leftProbability))),
          halvedStepFidelityDifference: Math.abs(fidelity - spatialReturnFidelity(ground,
            half.frames.at(-1)!.real, half.frames.at(-1)!.imaginary, dx)),
          gridFidelityDifference: Math.abs(fidelity - spatialReturnFidelity(fineGround,
            fine.frames.at(-1)!.real, fine.frames.at(-1)!.imaginary, fineDx)),
        };
      maxNormError = Math.max(maxNormError, diagnostics.maxNormError);
      maxWorkResidual = Math.max(maxWorkResidual, diagnostics.maxWorkResidual);
      maxRefinementDifference = Math.max(maxRefinementDifference,
        diagnostics.halvedStepLeftDifference, diagnostics.gridLeftDifference,
        diagnostics.halvedStepFidelityDifference, diagnostics.gridFidelityDifference);
      if (passageFactor === 1 && holdFactor === 1) {
        centerFrames = frames.map(frame => ({ time: frame.time, detuning: frame.detuning,
          stage: frame.stage, density: frame.density, leftProbability: frame.leftProbability,
          norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork }));
        maxCenterReplayDifference = Math.max(maxCenterReplayDifference,
          Math.abs(fidelity - control.fidelity),
          Math.abs(final.leftProbability - control.leftProbability),
          Math.abs(outsideLowPair - control.outsideLowPair),
          Math.abs(fidelity - sourceCandidate.cells[4].reprepared.fidelity));
      }
      if (diagnostics.maxNormError > 1e-7 || diagnostics.maxWorkResidual > 1e-6 ||
          diagnostics.halvedStepLeftDifference > .02 || diagnostics.gridLeftDifference > .03 ||
          diagnostics.halvedStepFidelityDifference > .02 || diagnostics.gridFidelityDifference > .03)
        throw new Error(`Timing control ${control.index} failed norm, work, or refinement`);
      return { passageFactor, holdFactor, fidelity, leftProbability: final.leftProbability,
        outsideLowPair, duration: final.time, diagnostics };
    }));
    const values = cells.map(cell => cell.fidelity);
    return { atlasIndex: control.index, family: control.family, cells, centerFrames,
      summary: { minimumFidelity: Math.min(...values), maximumFidelity: Math.max(...values),
        fringeShiftFromHoldTiming: cells[5].fidelity - cells[3].fidelity,
        centerReplayDifference: Math.max(Math.abs(cells[4].fidelity - control.fidelity),
          Math.abs(cells[4].leftProbability - control.leftProbability)) } };
  });
  if (candidates.length !== 3 || maxCenterReplayDifference > 1e-8)
    throw new Error("Timing center did not replay its saved controls");
  return { source: { shortlistRunId: shortlist.runId, shortlistResultSha256: request.sourceResultSha256,
      atlasRunId: atlas.runId, atlasResultSha256: shortlist.source.atlasResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: atlas.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: atlas.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: atlas.source.barrierResultSha256 },
    model: { candidateCount: 3, timingFactors: TIMING_FACTORS, cellsPerCandidate: 9,
      gridPoints: 241, refinedGridPoints: 481, preparation: "nominal-ground" },
    candidates, summary: { maxCenterReplayDifference, maxNormError, maxWorkResidual,
      maxRefinementDifference } };
}
export function consistentSpatialWellTimingSensitivity(request: SpatialWellTimingSensitivityRequest,
  shortlist: SpatialWellShortlistRobustnessResult, atlas: SpatialWellControlAtlasResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellTimingSensitivityResult) {
  try {
    if (result.schema !== "quantum-spatial-well-timing-sensitivity-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-timing-sensitivity/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellTimingSensitivity(request, shortlist, atlas, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, candidates: result.candidates,
      summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
