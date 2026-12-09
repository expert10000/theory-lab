import { assertSpatialWellTransientLevelsRequest, type SpatialWellTransientLevelsRequest,
  type SpatialWellTransientLevelsResult } from "../contracts/spatial-well-transient-levels";
import type { SpatialWellFinalistFringesResult } from "../contracts/spatial-well-finalist-fringes";
import type { SpatialWellControlAtlasResult } from "../contracts/spatial-well-control-atlas";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot } from "./spatial-well-sweep";

export function computeSpatialWellTransientLevels(request: SpatialWellTransientLevelsRequest,
  fringes: SpatialWellFinalistFringesResult, atlas: SpatialWellControlAtlasResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult):
  Pick<SpatialWellTransientLevelsResult, "source" | "model" | "finalists" | "summary"> {
  assertSpatialWellTransientLevelsRequest(request);
  if (fringes.runId !== request.sourceRunId || fringes.source.atlasRunId !== atlas.runId ||
      fringes.source.shapedRunId !== shaped.runId || fringes.source.mapRunId !== map.runId ||
      map.grid.points !== 241)
    throw new Error("Invalid transient-level source chain");
  const { x, dx } = map.grid, start0 = map.model.startDetuning,
    end0 = map.model.endDetuning;
  let pathCount = 0, maxProjectionIdentityError = 0,
    maxDensityReplayDifference = 0, maxNormError = 0,
    maxWorkResidual = 0, maxRecordedPHigher = 0;
  const finalists = fringes.finalists.map(finalist => {
    const control = atlas.candidates[finalist.atlasIndex],
      forward = shaped.rows[control.shapeIndex].rates[control.rateIndex],
      reverse = shaped.rows[control.shapeIndex].rates[control.returnRateIndex],
      substeps = Math.max(forward.substepsPerInterval, reverse.substepsPerInterval),
      connector = control.family === "hold-detuning" && control.holdDetuning !== end0 ?
        forward.passageDuration / 4 : 0;
    const paths = finalist.paths.map(path => {
      const cell = finalist.cells[path.cellIndex],
        endpoint = cell?.endpoints[path.holdIndex];
      if (!cell || !endpoint || ![0, 4, 8].includes(path.holdIndex) || path.frames.length < 21)
        throw new Error("Invalid saved transient-level path");
      const stiffness = .3 + cell.barrierOffset,
        start = start0 + cell.detuningOffset, end = end0 + cell.detuningOffset,
        target = spatialWellEigensystem(x, dx, start, stiffness).vectors[0],
        run = simulateSpatialWellRoundtrip(x, dx, stiffness, start, end, target,
          forward.passageDuration, endpoint.holdDuration, substeps, undefined, undefined,
          control.shape, reverse.passageDuration,
          control.family === "hold-detuning" ? control.holdDetuning + cell.detuningOffset : undefined,
          connector);
      if (run.frames.length !== path.frames.length)
        throw new Error("Transient-level frame count changed");
      const frames = run.frames.map((frame, i) => {
        const saved = path.frames[i],
          modes = spatialWellEigensystem(x, dx, frame.detuning, stiffness).vectors,
          weights = modes.map(mode => dot(mode, frame.real, dx) ** 2 +
            dot(mode, frame.imaginary, dx) ** 2),
          rawHigher = frame.norm - weights[0] - weights[1],
          pHigher = Math.max(0, rawHigher),
          densityDifference = frame.density.reduce((sum, value, j) =>
            sum + Math.abs(value - saved.density[j]) * dx, 0),
          identityError = Math.abs(weights[0] + weights[1] + pHigher - frame.norm);
        maxProjectionIdentityError = Math.max(maxProjectionIdentityError, identityError);
        maxDensityReplayDifference = Math.max(maxDensityReplayDifference, densityDifference);
        maxNormError = Math.max(maxNormError, Math.abs(frame.norm - 1));
        maxWorkResidual = Math.max(maxWorkResidual,
          Math.abs(frame.energy - run.frames[0].energy - frame.accumulatedWork));
        if (Math.abs(frame.time - saved.time) > 1e-10 ||
            Math.abs(frame.detuning - saved.detuning) > 1e-10 ||
            Math.abs(frame.leftProbability - saved.leftProbability) > 1e-9 ||
            Math.abs(frame.norm - saved.norm) > 1e-9 ||
            rawHigher < -1e-9 || weights.some(weight => weight < -1e-10 || weight > 1 + 1e-8))
          throw new Error("Transient-level path failed saved-frame replay or projection");
        return { time: frame.time, detuning: frame.detuning,
          p0: weights[0], p1: weights[1], pHigher };
      });
      const max = Math.max(...frames.map(frame => frame.pHigher)),
        maxFrame = frames.findIndex(frame => frame.pHigher === max),
        finalPHigher = frames.at(-1)!.pHigher;
      if (Math.abs(finalPHigher - endpoint.outsideLowPair) > 1e-8)
        throw new Error("Transient-level endpoint does not match saved fringe");
      maxRecordedPHigher = Math.max(maxRecordedPHigher, max);
      pathCount++;
      return { cellIndex: path.cellIndex, holdIndex: path.holdIndex, frames,
        maxRecordedPHigher: max, maxRecordedPHigherFrame: maxFrame, finalPHigher };
    });
    return { label: finalist.label, atlasIndex: finalist.atlasIndex, paths };
  });
  if (pathCount !== fringes.finalists.length * 3 || maxProjectionIdentityError > 1e-8 ||
      maxDensityReplayDifference > 1e-8 || maxNormError > 1e-7 || maxWorkResidual > 1e-6)
    throw new Error("Transient-level result failed replay, normalization, or work check");
  return { source: { fringesRunId: fringes.runId, fringesResultSha256: request.sourceResultSha256,
      selectionRunId: fringes.source.selectionRunId,
      selectionResultSha256: fringes.source.selectionResultSha256,
      atlasRunId: atlas.runId, atlasResultSha256: fringes.source.atlasResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: fringes.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: fringes.source.mapResultSha256 },
    model: { basis: "instantaneous-lowest-pair", gridPoints: 241,
      maximum: "recorded-frame-maximum" },
    finalists, summary: { pathCount, maxProjectionIdentityError,
      maxDensityReplayDifference, maxNormError, maxWorkResidual, maxRecordedPHigher } };
}

export function consistentSpatialWellTransientLevels(request: SpatialWellTransientLevelsRequest,
  fringes: SpatialWellFinalistFringesResult, atlas: SpatialWellControlAtlasResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  result: SpatialWellTransientLevelsResult) {
  try {
    if (result.schema !== "quantum-spatial-well-transient-levels-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-transient-level-projection/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellTransientLevels(request, fringes, atlas, shaped, map);
    return JSON.stringify({ source: result.source, model: result.model,
      finalists: result.finalists, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
