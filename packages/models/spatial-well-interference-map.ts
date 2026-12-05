import { assertSpatialWellInterferenceMapRequest, SPATIAL_INTERFERENCE_RATE_FACTORS,
  type SpatialWellInterferenceMapRequest, type SpatialWellInterferenceMapResult,
  type SpatialWellInterferenceMapFrame } from "../contracts/spatial-well-interference-map";
import { SPATIAL_INTERFERENCE_HOLD_PHASES } from "../contracts/spatial-well-interference";
import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import { spatialWellEigensystem } from "./spatial-double-well";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, localizedBasis } from "./spatial-well-sweep";

const SUBSTEPS = [32, 64, 192] as const;
const visibility = (values: number[]) => {
  const maximum = Math.max(...values), minimum = Math.min(...values);
  return maximum + minimum > 0 ? (maximum - minimum) / (maximum + minimum) : 0;
};
const range = (values: number[]) => Math.max(...values) - Math.min(...values);

export function computeSpatialWellInterferenceMap(request: SpatialWellInterferenceMapRequest,
  source: SpatialWellBarrierResult): Pick<SpatialWellInterferenceMapResult,
    "source" | "model" | "grid" | "initialAmplitude" | "initialTwoStateWeight" | "rows"> {
  assertSpatialWellInterferenceMapRequest(request);
  const { row, left, right } = localizedBasis(source, 1);
  if (row.stiffness !== .3) throw new Error("Reference barrier changed");
  const first = row.samples[0], last = row.samples.at(-1)!;
  const start = first.detuning, end = last.detuning, { x, dx } = source.grid;
  const initial = first.states[0].amplitude, endpointGap = last.states[1].energy - last.states[0].energy;
  const modelEndpointGap = Math.hypot(last.model.leftEnergy - last.model.rightEnergy,
    2 * last.model.tunnel);
  const projectedModel = { left, right, leftStart: first.model.leftEnergy,
    leftEnd: last.model.leftEnergy, rightStart: first.model.rightEnergy,
    rightEnd: last.model.rightEnergy, tunnel: last.model.tunnel };
  const fineX = Array.from({ length: 481 }, (_, i) => -5 + i * 10 / 480), fineDx = 10 / 480;
  const fineInitial = spatialWellEigensystem(fineX, fineDx, start, row.stiffness).vectors[0];
  const instantaneous = Array.from({ length: 21 }, (_, frame) => {
    const detuning = frame <= 8 ? start + (end - start) * frame / 8 :
      frame <= 12 ? end : end + (start - end) * (frame - 12) / 8;
    return spatialWellEigensystem(x, dx, detuning, row.stiffness).vectors;
  });
  const rows = SPATIAL_INTERFERENCE_RATE_FACTORS.map((factor, rateIndex) => {
    const passageDuration = factor / row.tunnelGap, substepsPerInterval = SUBSTEPS[rateIndex];
    const cells = SPATIAL_INTERFERENCE_HOLD_PHASES.map(holdPhaseGuide => {
      const holdDuration = holdPhaseGuide / endpointGap;
      const base = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end, initial,
        passageDuration, holdDuration, substepsPerInterval,
        [last.states[0].amplitude, last.states[1].amplitude], projectedModel);
      const refined = simulateSpatialWellRoundtrip(x, dx, row.stiffness, start, end, initial,
        passageDuration, holdDuration, 2 * substepsPerInterval);
      const gridRefined = simulateSpatialWellRoundtrip(fineX, fineDx, row.stiffness, start, end,
        fineInitial, passageDuration, holdDuration, substepsPerInterval);
      const full = base.frames, final = full.at(-1)!, firstEnergy = full[0].energy;
      const maxNormError = Math.max(...full.map(frame => Math.abs(frame.norm - 1)));
      const maxWorkResidual = Math.max(...full.map(frame =>
        Math.abs(frame.energy - firstEnergy - frame.accumulatedWork)));
      const maxTimeStepLeftDifference = Math.max(...full.map((frame, i) =>
        Math.abs(frame.leftProbability - refined.frames[i].leftProbability)));
      const maxGridLeftDifference = Math.max(...full.map((frame, i) =>
        Math.abs(frame.leftProbability - gridRefined.frames[i].leftProbability)));
      if (maxNormError > 1e-7 || maxWorkResidual > 1e-6 ||
          maxTimeStepLeftDifference > .02 || maxGridLeftDifference > .03)
        throw new Error(`Rate–hold cell failed convergence: rate ${factor}, phase ${holdPhaseGuide}`);
      const finalLowWeight = first.states.slice(0, 2).reduce((sum, state) =>
        sum + dot(state.amplitude, final.real, dx) ** 2 +
        dot(state.amplitude, final.imaginary, dx) ** 2, 0);
      const frames: SpatialWellInterferenceMapFrame[] = full.map((frame, i) => ({
        time: frame.time, detuning: frame.detuning, stage: frame.stage,
        density: frame.density, leftProbability: frame.leftProbability,
        modelLeftProbability: frame.modelLeftProbability,
        outsideInstantaneousTwoLevels: Math.max(0, frame.norm -
          instantaneous[i].reduce((sum, vector) => sum +
            dot(vector, frame.real, dx) ** 2 + dot(vector, frame.imaginary, dx) ** 2, 0)),
        norm: frame.norm,
        energy: frame.energy, accumulatedWork: frame.accumulatedWork,
        meanPosition: frame.meanPosition }));
      return { holdPhaseGuide, holdDuration, frames,
        finalLeftProbability: final.leftProbability,
        finalModelLeftProbability: final.modelLeftProbability,
        modelAbsoluteError: Math.abs(final.leftProbability - final.modelLeftProbability),
        spatialRelativePhaseAdvance: base.spatialPhaseAdvance,
        modelRelativePhaseAdvance: base.modelPhaseAdvance,
        finalOutsideTwoLevels: Math.max(0, final.norm - finalLowWeight),
        maxOutsideInstantaneousTwoLevels: Math.max(...frames.map(frame => frame.outsideInstantaneousTwoLevels)),
        diagnostics: { maxNormError, maxWorkResidual,
          maxTimeStepLeftDifference, maxGridLeftDifference } };
    });
    const spatialValues = cells.map(cell => cell.finalLeftProbability),
      modelValues = cells.map(cell => cell.finalModelLeftProbability);
    return { factor, passageDuration, substepsPerInterval, cells,
      fringeVisibility: visibility(spatialValues), modelFringeVisibility: visibility(modelValues),
      fringeRange: range(spatialValues), modelFringeRange: range(modelValues) };
  });
  return { source: { runId: request.sourceRunId, resultSha256: request.sourceResultSha256,
      theoryRevision: source.source.revision },
    model: { stiffness: .3, barrierIndex: 1, startDetuning: start, endDetuning: end,
      zeroGap: row.tunnelGap, endpointGap, modelEndpointGap,
      framesPerCell: 21, boundary: "dirichlet", mass: 1, hbar: 1 },
    grid: { x, dx, points: 241, halfWidth: 5 }, initialAmplitude: initial,
    initialTwoStateWeight: dot(left, initial, dx) ** 2 + dot(right, initial, dx) ** 2,
    rows };
}

export function consistentSpatialWellInterferenceMap(request: SpatialWellInterferenceMapRequest,
  source: SpatialWellBarrierResult, result: SpatialWellInterferenceMapResult) {
  try {
    assertSpatialWellInterferenceMapRequest(request);
    if (result.schema !== "quantum-spatial-well-interference-map-result/v1" ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(result.runId) ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "midpoint-cn-rate-hold-map/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellInterferenceMap(request, source);
    return JSON.stringify({ source: result.source, model: result.model, grid: result.grid,
      initialAmplitude: result.initialAmplitude, initialTwoStateWeight: result.initialTwoStateWeight,
      rows: result.rows }) === JSON.stringify(expected);
  } catch { return false; }
}
