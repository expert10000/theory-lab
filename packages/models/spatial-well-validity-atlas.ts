import { assertSpatialWellValidityAtlasRequest, type SpatialWellValidityAtlasRequest,
  type SpatialWellValidityAtlasResult, type ValidityAtlasFrame } from "../contracts/spatial-well-validity-atlas";
import { SPATIAL_INTERFERENCE_HOLD_PHASES } from "../contracts/spatial-well-interference";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, localizedBasis } from "./spatial-well-sweep";

const SUBSTEPS = [32, 64, 192] as const;
const range = (values: number[]) => Math.max(...values) - Math.min(...values);

export function computeSpatialWellValidityAtlas(request: SpatialWellValidityAtlasRequest,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult):
  Pick<SpatialWellValidityAtlasResult, "source" | "model" | "rows"> {
  assertSpatialWellValidityAtlasRequest(request);
  if (request.sourceRunId !== map.runId || map.source.runId !== barrier.runId ||
      barrier.barriers.length !== 4 || map.grid.points !== 241)
    throw new Error("Invalid validity atlas source chain");
  const { x, dx } = barrier.grid;
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const boxX = Array.from({ length: 289 }, (_, i) => -6 + i * 12 / 288), boxDx = 12 / 288;
  const rows = barrier.barriers.map((row, barrierIndex) => {
    const { left, right } = localizedBasis(barrier, barrierIndex);
    const first = row.samples[0], last = row.samples.at(-1)!;
    const start = first.detuning, end = last.detuning,
      endpointGap = last.states[1].energy - last.states[0].energy;
    const model = { left, right, leftStart: first.model.leftEnergy,
      leftEnd: last.model.leftEnergy, rightStart: first.model.rightEnergy,
      rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel };
    const fineInitial = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
    const boxInitial = spatialWellEigensystem(boxX, boxDx, start, row.stiffness).vectors[0];
    const rates = ([1, 4, 12] as const).map((factor, rateIndex) => {
      const passageDuration = factor / row.tunnelGap,
        substepsPerInterval = SUBSTEPS[rateIndex] * (barrierIndex === 3 ? (rateIndex === 2 && Math.abs(end) >= 2.5 ? 8 : rateIndex === 2 ? 4 : 2) :
          barrierIndex === 2 && rateIndex === 2 && Math.abs(end) >= 2.5 ? 2 : 1);
      let piHoldFrames: ValidityAtlasFrame[] = [];
      const points = SPATIAL_INTERFERENCE_HOLD_PHASES.map((holdPhaseGuide, holdIndex) => {
        const holdDuration = holdPhaseGuide / endpointGap;
        const base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
          first.states[0].amplitude, passageDuration, holdDuration, substepsPerInterval,
          [last.states[0].amplitude, last.states[1].amplitude], model);
        const halfStep = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end,
          first.states[0].amplitude, passageDuration, holdDuration, 2 * substepsPerInterval);
        const fine = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, start, end,
          fineInitial, passageDuration, holdDuration, substepsPerInterval);
        const wider = simulateSpatialWellRoundtrip(boxX, boxDx, row.stiffness, start, end,
          boxInitial, passageDuration, holdDuration, substepsPerInterval);
        const frames = base.frames, final = frames.at(-1)!;
        const maxNormError = Math.max(...frames.map(frame => Math.abs(frame.norm - 1)));
        const maxWorkResidual = Math.max(...frames.map(frame =>
          Math.abs(frame.energy - frames[0].energy - frame.accumulatedWork)));
        const maxHalvedStepLeftDifference = Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - halfStep.frames[i].leftProbability)));
        const maxGridLeftDifference = Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - fine.frames[i].leftProbability)));
        const maxBoxLeftDifference = Math.max(...frames.map((frame, i) =>
          Math.abs(frame.leftProbability - wider.frames[i].leftProbability)));
        if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
            maxHalvedStepLeftDifference > .025 || maxGridLeftDifference > .04 ||
            maxBoxLeftDifference > .04)
          throw new Error(`Validity atlas failed convergence at barrier ${row.stiffness}, rate ${factor}, hold ${holdIndex}: ${JSON.stringify({maxNormError,maxWorkResidual,maxHalvedStepLeftDifference,maxGridLeftDifference,maxBoxLeftDifference})}`);
        const lowWeight = first.states.slice(0, 2).reduce((sum, state) =>
          sum + dot(state.amplitude, final.real, dx) ** 2 +
            dot(state.amplitude, final.imaginary, dx) ** 2, 0);
        if (barrierIndex === 1 &&
            (Math.abs(final.leftProbability - map.rows[rateIndex].cells[holdIndex].finalLeftProbability) > 1e-10 ||
             Math.abs(final.modelLeftProbability - map.rows[rateIndex].cells[holdIndex].finalModelLeftProbability) > 1e-10))
          throw new Error("Reference barrier changed from saved rate–hold map");
        if (holdIndex === 4) piHoldFrames = frames.map(frame => ({
          time: frame.time, detuning: frame.detuning, stage: frame.stage,
          density: frame.density, leftProbability: frame.leftProbability,
          twoStateLeftProbability: frame.modelLeftProbability,
          norm: frame.norm, energy: frame.energy, accumulatedWork: frame.accumulatedWork }));
        return { holdPhaseGuide, holdDuration,
          fullGridLeftProbability: final.leftProbability,
          twoStateLeftProbability: final.modelLeftProbability,
          twoStateAbsoluteError: Math.abs(final.leftProbability - final.modelLeftProbability),
          finalOutsideLowPair: Math.max(0, final.norm - lowWeight),
          diagnostics: { maxNormError, maxWorkResidual,
            maxHalvedStepLeftDifference, maxGridLeftDifference, maxBoxLeftDifference } };
      });
      return { factor, passageDuration, substepsPerInterval,
        fringeRange: range(points.map(point => point.fullGridLeftProbability)),
        twoStateFringeRange: range(points.map(point => point.twoStateLeftProbability)),
        points, piHoldFrames };
    });
    return { barrierIndex, stiffness: row.stiffness, zeroGap: row.tunnelGap,
      thirdLevelSeparation: row.thirdLevelSeparationAtZero, rates };
  });
  return { source: { mapRunId: map.runId, mapResultSha256: request.sourceResultSha256,
      barrierRunId: barrier.runId, barrierResultSha256: map.source.resultSha256 },
    model: { barrierStrengths: rows.map(row => row.stiffness), rateFactors: [1, 4, 12], holdCount: 9,
      gridPoints: 241, boxHalfWidth: 5, boundary: "dirichlet" }, rows };
}
export function consistentSpatialWellValidityAtlas(request: SpatialWellValidityAtlasRequest,
  map: SpatialWellInterferenceMapResult, barrier: SpatialWellBarrierResult,
  result: SpatialWellValidityAtlasResult) {
  try {
    if (result.schema !== "quantum-spatial-well-validity-atlas-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "midpoint-cn-barrier-rate-atlas/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellValidityAtlas(request, map, barrier);
    return JSON.stringify({ source: result.source, model: result.model, rows: result.rows }) === JSON.stringify(expected);
  } catch { return false; }
}
