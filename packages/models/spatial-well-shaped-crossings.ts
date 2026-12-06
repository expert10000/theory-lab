import { assertSpatialWellShapedCrossingsRequest, SPATIAL_WELL_CROSSING_SHAPES,
  type SpatialWellShapedCrossingsRequest, type SpatialWellShapedCrossingsResult,
  type ShapedCrossingFrame } from "../contracts/spatial-well-shaped-crossings";
import { SPATIAL_INTERFERENCE_HOLD_PHASES } from "../contracts/spatial-well-interference";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, localizedBasis } from "./spatial-well-sweep";

const SUBSTEPS = [32, 64, 192] as const;
const range = (values: number[]) => Math.max(...values) - Math.min(...values);

export function computeSpatialWellShapedCrossings(request: SpatialWellShapedCrossingsRequest,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult):
  Pick<SpatialWellShapedCrossingsResult, "source" | "model" | "rows"> {
  assertSpatialWellShapedCrossingsRequest(request);
  if (request.sourceRunId !== map.runId || map.source.runId !== barrier.runId ||
      map.model.stiffness !== .3 || map.grid.points !== 241)
    throw new Error("Invalid shaped crossing source chain");
  const { row, left, right } = localizedBasis(barrier, 1);
  const first = row.samples[0], last = row.samples.at(-1)!;
  const start = first.detuning, end = last.detuning,
    endpointGap = last.states[1].energy - last.states[0].energy;
  const model = { left, right, leftStart: first.model.leftEnergy,
    leftEnd: last.model.leftEnergy, rightStart: first.model.rightEnergy,
    rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel };
  const { x, dx } = map.grid;
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const fineInitial = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
  const rows = SPATIAL_WELL_CROSSING_SHAPES.map(shape => {
    const rates = ([1, 4, 12] as const).map((factor, rateIndex) => {
      const passageDuration = factor / row.tunnelGap,
        substepsPerInterval = SUBSTEPS[rateIndex];
      let piHoldFrames: ShapedCrossingFrame[] = [];
      const points = SPATIAL_INTERFERENCE_HOLD_PHASES.map((holdPhaseGuide, holdIndex) => {
        const holdDuration = holdPhaseGuide / endpointGap;
        const base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
          first.states[0].amplitude, passageDuration, holdDuration, substepsPerInterval,
          [last.states[0].amplitude, last.states[1].amplitude], model, shape);
        const halfStep = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
          first.states[0].amplitude, passageDuration, holdDuration,
          2 * substepsPerInterval, undefined, undefined, shape);
        const fine = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, start, end,
          fineInitial, passageDuration, holdDuration, substepsPerInterval,
          undefined, undefined, shape);
        const frames = base.frames, final = frames.at(-1)!;
        const maxNormError = Math.max(...frames.map(frame => Math.abs(frame.norm - 1)));
        const maxWorkResidual = Math.max(...frames.map(frame =>
          Math.abs(frame.energy - frames[0].energy - frame.accumulatedWork)));
        const maxHalvedStepLeftDifference = Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - halfStep.frames[i].leftProbability)));
        const maxGridLeftDifference = Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - fine.frames[i].leftProbability)));
        if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
            maxHalvedStepLeftDifference > .02 || maxGridLeftDifference > .03)
          throw new Error(`Shaped crossing failed convergence: ${shape}, rate ${factor}, hold ${holdIndex}: ${JSON.stringify({maxNormError,maxWorkResidual,maxHalvedStepLeftDifference,maxGridLeftDifference})}`);
        const lowWeight = first.states.slice(0, 2).reduce((sum, state) =>
          sum + dot(state.amplitude, final.real, dx) ** 2 +
            dot(state.amplitude, final.imaginary, dx) ** 2, 0);
        if (shape === "linear" &&
            (Math.abs(final.leftProbability - map.rows[rateIndex].cells[holdIndex].finalLeftProbability) > 1e-10 ||
             Math.abs(final.modelLeftProbability - map.rows[rateIndex].cells[holdIndex].finalModelLeftProbability) > 1e-10))
          throw new Error("Linear crossing did not replay saved map");
        if (holdIndex === 4) piHoldFrames = frames.map(frame => ({
          time: frame.time, detuning: frame.detuning, stage: frame.stage,
          density: frame.density, leftProbability: frame.leftProbability,
          twoStateLeftProbability: frame.modelLeftProbability,
          norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork }));
        return { holdPhaseGuide, holdDuration, fullGridLeftProbability: final.leftProbability,
          twoStateLeftProbability: final.modelLeftProbability,
          twoStateAbsoluteError: Math.abs(final.leftProbability - final.modelLeftProbability),
          finalOutsideLowPair: Math.max(0, final.norm - lowWeight),
          diagnostics: { maxNormError, maxWorkResidual,
            maxHalvedStepLeftDifference, maxGridLeftDifference } };
      });
      return { factor, passageDuration, substepsPerInterval,
        fringeRange: range(points.map(point => point.fullGridLeftProbability)),
        twoStateFringeRange: range(points.map(point => point.twoStateLeftProbability)),
        points, piHoldFrames };
    });
    return { shape, rates };
  });
  return { source: { mapRunId: map.runId, mapResultSha256: request.sourceResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: map.source.resultSha256 },
    model: { stiffness: .3, gridPoints: 241, startDetuning: start, endDetuning: end,
      rateFactors: [1, 4, 12], holdCount: 9, recordedFrames: 21, shapes: SPATIAL_WELL_CROSSING_SHAPES }, rows };
}
export function consistentSpatialWellShapedCrossings(request: SpatialWellShapedCrossingsRequest,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult,
  result: SpatialWellShapedCrossingsResult) {
  try {
    if (result.schema !== "quantum-spatial-well-shaped-crossings-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "midpoint-cn-shaped-roundtrip/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellShapedCrossings(request, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, rows: result.rows }) === JSON.stringify(expected);
  } catch { return false; }
}
