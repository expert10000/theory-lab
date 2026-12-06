import type { PathwayTerms, SpatialWellPathwaysRequest, SpatialWellPathwaysResult } from "../contracts/spatial-well-pathways";
import { assertSpatialWellPathwaysRequest } from "../contracts/spatial-well-pathways";
import type { SpatialWellMovingBasisResult } from "../contracts/spatial-well-moving-basis";
import type { SpatialWellMultilevelResult } from "../contracts/spatial-well-multilevel";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import { simulateSpatialWellRoundtrip } from "./spatial-well-interference";
import { dot, halfLine } from "./spatial-well-sweep";

export function projectReturnPath(basis: number[][], x: number[], dx: number,
  re: number[], im: number[]): PathwayTerms {
  if (basis.length !== 6 || basis.some(vector => vector.length !== x.length) ||
      re.length !== x.length || im.length !== x.length) throw new Error("Invalid pathway basis or state");
  const cr = basis.map(vector => dot(vector, re, dx));
  const ci = basis.map(vector => dot(vector, im, dx));
  const weights = cr.map((value, i) => value * value + ci[i] * ci[i]);
  const norm = re.reduce((sum, value, i) => sum + (value * value + im[i] * im[i]) * dx, 0);
  const sixModeWeight = weights.reduce((sum, value) => sum + value, 0);
  if (norm < .999999 || norm > 1.000001 || sixModeWeight > norm + 1e-7)
    throw new Error("Pathway projection lost norm");
  const leftMatrix = basis.map(a => basis.map(b => halfLine(x,
    a.map((value, i) => value * b[i]), dx)));
  let diagonalLow = 0, diagonalHigher = 0, lowPairInterference = 0,
    lowHigherInterference = 0, higherPairInterference = 0;
  for (let i = 0; i < 6; i++) {
    if (i < 2) diagonalLow += weights[i] * leftMatrix[i][i];
    else diagonalHigher += weights[i] * leftMatrix[i][i];
    for (let j = i + 1; j < 6; j++) {
      const term = 2 * leftMatrix[i][j] * (cr[i] * cr[j] + ci[i] * ci[j]);
      if (j < 2) lowPairInterference += term;
      else if (i < 2) lowHigherInterference += term;
      else higherPairInterference += term;
    }
  }
  const projectedRe = x.map((_, p) => basis.reduce((sum, vector, i) => sum + cr[i] * vector[p], 0));
  const projectedIm = x.map((_, p) => basis.reduce((sum, vector, i) => sum + ci[i] * vector[p], 0));
  const projectedLeft = halfLine(x, projectedRe.map((value, i) =>
    value * value + projectedIm[i] * projectedIm[i]), dx);
  const decomposed = diagonalLow + diagonalHigher + lowPairInterference +
    lowHigherInterference + higherPairInterference;
  if (Math.abs(projectedLeft - decomposed) > 1e-10) throw new Error("Pathway projector identity failed");
  const leftProbability = halfLine(x, re.map((value, i) => value * value + im[i] * im[i]), dx);
  const sixModeResidual = leftProbability - projectedLeft;
  const reference = Math.atan2(ci[0], cr[0]);
  const wrap = (value: number) => Math.atan2(Math.sin(value), Math.cos(value));
  return { leftProbability, diagonalLow, diagonalHigher, lowPairInterference,
    lowHigherInterference, higherPairInterference, sixModeResidual, sixModeWeight,
    weights, relativePhases: weights.map((weight, i) => weight < 1e-12 || weights[0] < 1e-12 ?
      null : wrap(Math.atan2(ci[i], cr[i]) - reference)) };
}

export function computeSpatialWellPathways(request: SpatialWellPathwaysRequest,
  moving: SpatialWellMovingBasisResult, fixed: SpatialWellMultilevelResult,
  map: SpatialWellInterferenceMapResult): Pick<SpatialWellPathwaysResult, "source" | "rows"> {
  assertSpatialWellPathwaysRequest(request);
  if (request.sourceRunId !== moving.runId || moving.source.fixedRunId !== fixed.runId ||
      fixed.source.mapRunId !== map.runId || moving.source.mapRunId !== map.runId)
    throw new Error("Invalid pathway source chain");
  const { x, dx } = map.grid, basis = fixed.basis.amplitudes;
  const rows = map.rows.map((row, rateIndex) => {
    const points: PathwayTerms[] = [];
    let path: SpatialWellPathwaysResult["rows"][number]["path"] | undefined;
    for (const [holdIndex, cell] of row.cells.entries()) {
      const run = simulateSpatialWellRoundtrip(x, dx, map.model.stiffness,
        map.model.startDetuning, map.model.endDetuning, map.initialAmplitude,
        row.passageDuration, cell.holdDuration, row.substepsPerInterval);
      const last = run.frames.at(-1)!;
      const point = projectReturnPath(basis, x, dx, last.real, last.imaginary);
      if (Math.abs(point.leftProbability - cell.finalLeftProbability) > 1e-9)
        throw new Error("Saved rate–hold endpoint did not replay");
      points.push(point);
      if (holdIndex !== 4) continue;
      const frames = run.frames.map(frame => projectReturnPath(basis, x, dx, frame.real, frame.imaginary));
      const maxReplayDifference = Math.max(...run.frames.map((frame, i) =>
        Math.max(Math.abs(frame.leftProbability - cell.frames[i].leftProbability),
          ...frame.density.map((value, j) => Math.abs(value - cell.frames[i].density[j])))));
      const reconstruction = (item: PathwayTerms) => item.diagonalLow + item.diagonalHigher +
        item.lowPairInterference + item.lowHigherInterference + item.higherPairInterference + item.sixModeResidual;
      const maxReconstructionError = Math.max(...frames.map(item =>
        Math.abs(item.leftProbability - reconstruction(item))));
      const flipped = basis.map((vector, i) => i % 2 ? vector.map(value => -value) : vector);
      const maxGaugeDifference = Math.max(...run.frames.map((frame, i) => {
        const other = projectReturnPath(flipped, x, dx, frame.real, frame.imaginary);
        const a = frames[i];
        return Math.max(...(["diagonalLow", "diagonalHigher", "lowPairInterference",
          "lowHigherInterference", "higherPairInterference", "sixModeResidual"] as const)
          .map(key => Math.abs(a[key] - other[key])));
      }));
      if (maxReplayDifference > 1e-9 || maxReconstructionError > 1e-10 || maxGaugeDifference > 1e-10)
        throw new Error("Pathway replay, reconstruction, or basis-sign check failed");
      path = { holdIndex: 4, frames, maxReplayDifference, maxReconstructionError, maxGaugeDifference };
    }
    if (!path) throw new Error("Pathway π-hold path missing");
    return { factor: row.factor, points, path };
  });
  return { source: { movingRunId: moving.runId, movingResultSha256: request.sourceResultSha256,
      fixedRunId: fixed.runId, fixedResultSha256: moving.source.fixedResultSha256,
      mapRunId: map.runId, mapResultSha256: moving.source.mapResultSha256 }, rows };
}
export function consistentSpatialWellPathways(request: SpatialWellPathwaysRequest,
  moving: SpatialWellMovingBasisResult, fixed: SpatialWellMultilevelResult,
  map: SpatialWellInterferenceMapResult, result: SpatialWellPathwaysResult) {
  try {
    if (result.schema !== "quantum-spatial-well-pathways-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "six-mode-left-projector/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellPathways(request, moving, fixed, map);
    return JSON.stringify({ source: result.source, rows: result.rows }) === JSON.stringify(expected);
  } catch { return false; }
}
