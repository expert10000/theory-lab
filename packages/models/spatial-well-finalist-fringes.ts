import { assertSpatialWellFinalistFringesRequest, FINALIST_FRINGE_OFFSETS,
  FINALIST_HOLD_FACTORS, type FinalistFringeEndpoint, type FinalistFringePath,
  type SpatialWellFinalistFringesRequest, type SpatialWellFinalistFringesResult } from "../contracts/spatial-well-finalist-fringes";
import type { SpatialWellRobustSelectionResult } from "../contracts/spatial-well-robust-selection";
import type { SpatialWellControlAtlasResult } from "../contracts/spatial-well-control-atlas";
import type { SpatialWellShapedCrossingsResult } from "../contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { spatialWellEigensystem } from "./spatial-double-well";
import { spatialReturnFidelity } from "./spatial-well-return-fidelity";
import { dot, halfLine } from "./spatial-well-sweep";

export function computeSpatialWellFinalistFringes(request: SpatialWellFinalistFringesRequest,
  selection: SpatialWellRobustSelectionResult, atlas: SpatialWellControlAtlasResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult): Pick<SpatialWellFinalistFringesResult,
    "source" | "model" | "finalists" | "summary"> {
  assertSpatialWellFinalistFringesRequest(request);
  if (selection.runId !== request.sourceRunId || selection.source.atlasRunId !== atlas.runId ||
      selection.source.shapedRunId !== shaped.runId || selection.source.mapRunId !== map.runId ||
      selection.source.barrierRunId !== barrier.runId || map.grid.points !== 241)
    throw new Error("Invalid finalist-fringe source chain");
  const { x, dx } = map.grid, start0 = map.model.startDetuning,
    end0 = map.model.endDetuning,
    fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480),
    fineDx = 10 / 480;
  let maxSourceReplayDifference = 0, maxNormError = 0, maxWorkResidual = 0,
    maxRefinementDifference = 0, endpointCount = 0;
  const finalists = selection.evaluations.map(evaluation => {
    const control = atlas.candidates[evaluation.atlasIndex],
      forward = shaped.rows[control.shapeIndex].rates[control.rateIndex],
      reverse = shaped.rows[control.shapeIndex].rates[control.returnRateIndex],
      substeps = Math.max(forward.substepsPerInterval, reverse.substepsPerInterval),
      connector = control.family === "hold-detuning" && control.holdDetuning !== end0 ?
        forward.passageDuration / 4 : 0;
    const solve = (gridX: number[], gridDx: number, stiffness: number, start: number,
      end: number, target: number[], hold: number, holdDetuning: number, steps: number) =>
      simulateSpatialWellRoundtrip(gridX, gridDx, stiffness, start, end, target,
        forward.passageDuration, hold, steps, undefined, undefined,
        control.shape, reverse.passageDuration,
        control.family === "hold-detuning" ? holdDetuning : undefined, connector);
    const cells = FINALIST_FRINGE_OFFSETS.map((offset, cellIndex) => {
      const { barrierOffset, detuningOffset } = offset,
        stiffness = .3 + barrierOffset, start = start0 + detuningOffset,
        end = end0 + detuningOffset, holdDetuning = control.holdDetuning + detuningOffset,
        pair = spatialWellEigensystem(x, dx, start, stiffness).vectors,
        target = pair[0],
        projectorDiagonal = pair.slice(0, 2).map(state => halfLine(x,
          state.map(value => value * value), dx)) as [number, number],
        projectorCross = halfLine(x, pair[0].map((value, i) => value * pair[1][i]), dx),
        endpoints: FinalistFringeEndpoint[] = FINALIST_HOLD_FACTORS.map((holdFactor, holdIndex) => {
          const holdDuration = control.holdDuration * holdFactor,
            run = solve(x, dx, stiffness, start, end, target, holdDuration, holdDetuning, substeps),
            final = run.frames.at(-1)!,
            coefficients = pair.slice(0, 2).map(state => ({
              real: dot(state, final.real, dx), imaginary: dot(state, final.imaginary, dx) })) as
              FinalistFringeEndpoint["coefficients"],
            weights = coefficients.map(value => value.real ** 2 + value.imaginary ** 2),
            lowPairLeftProbability = projectorDiagonal[0] * weights[0] + projectorDiagonal[1] * weights[1] +
              2 * projectorCross * (coefficients[0].real * coefficients[1].real +
                coefficients[0].imaginary * coefficients[1].imaginary),
            fidelity = spatialReturnFidelity(target, final.real, final.imaginary, dx),
            outsideLowPair = Math.max(0, final.norm - weights[0] - weights[1]),
            normError = Math.max(...run.frames.map(frame => Math.abs(frame.norm - 1))),
            workResidual = Math.max(...run.frames.map(frame =>
              Math.abs(frame.energy - run.frames[0].energy - frame.accumulatedWork)));
          maxNormError = Math.max(maxNormError, normError);
          maxWorkResidual = Math.max(maxWorkResidual, workResidual);
          endpointCount++;
          if (holdIndex === 4) {
            const reference = cellIndex === 0 ? control : evaluation.cells[cellIndex - 1].reprepared;
            maxSourceReplayDifference = Math.max(maxSourceReplayDifference,
              Math.abs(fidelity - reference.fidelity),
              Math.abs(final.leftProbability - reference.leftProbability));
          }
          if (normError > 1e-7 || workResidual > 1e-6 ||
              Math.abs(fidelity - weights[0]) > 1e-9 ||
              outsideLowPair < -1e-10 || lowPairLeftProbability < -1e-8 ||
              lowPairLeftProbability > 1 + 1e-8)
            throw new Error("Finalist fringe failed norm, work, or projection identity");
          return { holdFactor, holdDuration, duration: final.time, fidelity,
            leftProbability: final.leftProbability, outsideLowPair,
            lowPairLeftProbability, coefficients, projectorCross, projectorDiagonal,
            maxNormError: normError, maxWorkResidual: workResidual };
        });
      return { barrierOffset, detuningOffset, endpoints };
    });
    const worstCellIndex = 1 + cells.slice(1).reduce((best, cell, i, rows) =>
      cell.endpoints[4].fidelity < rows[best].endpoints[4].fidelity ? i : best, 0),
      pathChoices = [[0, 4], [worstCellIndex, 4], [0, 8]] as const;
    const paths: FinalistFringePath[] = pathChoices.map(([cellIndex, holdIndex]) => {
      const offset = FINALIST_FRINGE_OFFSETS[cellIndex],
        stiffness = .3 + offset.barrierOffset,
        start = start0 + offset.detuningOffset, end = end0 + offset.detuningOffset,
        holdDetuning = control.holdDetuning + offset.detuningOffset,
        hold = control.holdDuration * FINALIST_HOLD_FACTORS[holdIndex],
        target = spatialWellEigensystem(x, dx, start, stiffness).vectors[0],
        fineTarget = spatialWellEigensystem(fineX, fineDx, start, stiffness).vectors[0],
        base = solve(x, dx, stiffness, start, end, target, hold, holdDetuning, substeps),
        half = solve(x, dx, stiffness, start, end, target, hold, holdDetuning, 2 * substeps),
        fine = solve(fineX, fineDx, stiffness, start, end, fineTarget, hold, holdDetuning, substeps),
        endpoint = cells[cellIndex].endpoints[holdIndex],
        diagnostics = {
          maxHalvedStepFidelityDifference: Math.abs(endpoint.fidelity - spatialReturnFidelity(target,
            half.frames.at(-1)!.real, half.frames.at(-1)!.imaginary, dx)),
          maxGridFidelityDifference: Math.abs(endpoint.fidelity - spatialReturnFidelity(fineTarget,
            fine.frames.at(-1)!.real, fine.frames.at(-1)!.imaginary, fineDx)),
          maxHalvedStepLeftDifference: Math.max(...base.frames.map((frame, i) =>
            Math.abs(frame.leftProbability - half.frames[i].leftProbability))),
          maxGridLeftDifference: Math.max(...base.frames.map((frame, i) =>
            Math.abs(frame.leftProbability - fine.frames[i].leftProbability))),
        };
      maxRefinementDifference = Math.max(maxRefinementDifference, ...Object.values(diagnostics));
      if (Math.abs(endpoint.fidelity - spatialReturnFidelity(target, base.frames.at(-1)!.real,
          base.frames.at(-1)!.imaginary, dx)) > 1e-10 ||
          diagnostics.maxHalvedStepFidelityDifference > .02 ||
          diagnostics.maxGridFidelityDifference > .03 ||
          diagnostics.maxHalvedStepLeftDifference > .02 || diagnostics.maxGridLeftDifference > .03)
        throw new Error("Finalist fringe detailed path failed replay or convergence");
      return { cellIndex, holdIndex, frames: base.frames.map(frame => ({
        time: frame.time, detuning: frame.detuning, density: frame.density,
        leftProbability: frame.leftProbability,
        targetFidelity: spatialReturnFidelity(target, frame.real, frame.imaginary, dx),
        norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork })), diagnostics };
    });
    return { label: evaluation.label, atlasIndex: evaluation.atlasIndex, cells, paths };
  });
  if (maxSourceReplayDifference > 1e-8 || finalists.length < 1 || finalists.length > 2)
    throw new Error("Finalist fringe does not replay the selected source controls");
  return { source: { selectionRunId: selection.runId, selectionResultSha256: request.sourceResultSha256,
      atlasRunId: atlas.runId, atlasResultSha256: selection.source.atlasResultSha256,
      shapedRunId: shaped.runId, shapedResultSha256: selection.source.shapedResultSha256,
      mapRunId: map.runId, mapResultSha256: selection.source.mapResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: selection.source.barrierResultSha256 },
    model: { preparation: "reprepared-ground", gridPoints: 241, refinedGridPoints: 481,
      holdFactors: [...FINALIST_HOLD_FACTORS], offsets: FINALIST_FRINGE_OFFSETS.map(item => ({ ...item })),
      holdIsScaled: true },
    finalists, summary: { endpointCount, maxSourceReplayDifference, maxNormError,
      maxWorkResidual, maxRefinementDifference } };
}
export function consistentSpatialWellFinalistFringes(request: SpatialWellFinalistFringesRequest,
  selection: SpatialWellRobustSelectionResult, atlas: SpatialWellControlAtlasResult,
  shaped: SpatialWellShapedCrossingsResult, map: SpatialWellInterferenceMapResult,
  barrier: SpatialWellBarrierResult, result: SpatialWellFinalistFringesResult) {
  try {
    if (result.schema !== "quantum-spatial-well-finalist-fringes-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-finalist-hold-fringes/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellFinalistFringes(request, selection, atlas, shaped, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, finalists: result.finalists,
      summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
