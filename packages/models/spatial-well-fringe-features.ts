import { assertSpatialWellFringeFeaturesRequest, type FringeFeatureCell,
  type FringeFeaturePoint, type SpatialWellFringeFeaturesRequest,
  type SpatialWellFringeFeaturesResult } from "../contracts/spatial-well-fringe-features";
import type { FinalistFringeEndpoint,
  SpatialWellFinalistFringesResult } from "../contracts/spatial-well-finalist-fringes";

export function interferenceForEndpoint(endpoint: Pick<FinalistFringeEndpoint,
  "coefficients" | "projectorCross">) {
  const [a, b] = endpoint.coefficients, cross = endpoint.projectorCross,
    real = cross * (a.real * b.real + a.imaginary * b.imaginary),
    imaginary = cross * (a.real * b.imaginary - a.imaginary * b.real),
    magnitude = Math.hypot(real, imaginary);
  return { real, imaginary, magnitude,
    phase: magnitude > 1e-8 ? Math.atan2(imaginary, real) : null };
}
function halfHeightWidth(points: FinalistFringeEndpoint[], peak: number, threshold: number) {
  let left = peak, right = peak;
  while (left > 0 && points[left - 1].fidelity >= threshold) left--;
  while (right < points.length - 1 && points[right + 1].fidelity >= threshold) right++;
  if (left === 0 || right === points.length - 1) return null;
  const interpolate = (a: FinalistFringeEndpoint, b: FinalistFringeEndpoint) =>
    a.holdFactor + (threshold - a.fidelity) * (b.holdFactor - a.holdFactor) /
      (b.fidelity - a.fidelity);
  return interpolate(points[right], points[right + 1]) -
    interpolate(points[left - 1], points[left]);
}
export function computeSpatialWellFringeFeatures(request: SpatialWellFringeFeaturesRequest,
  fringes: SpatialWellFinalistFringesResult): Pick<SpatialWellFringeFeaturesResult,
    "source" | "definition" | "finalists" | "summary"> {
  assertSpatialWellFringeFeaturesRequest(request);
  if (request.sourceRunId !== fringes.runId || fringes.model.holdFactors.length !== 9 ||
      fringes.model.offsets.length !== 5 || fringes.finalists.length < 1 ||
      fringes.finalists.length > 2)
    throw new Error("Invalid saved finalist fringe source");
  let maxProjectorIdentityError = 0, censoredWidthCount = 0,
    undefinedPhaseCount = 0, maxContrast = 0;
  const finalists = fringes.finalists.map(finalist => ({
    label: finalist.label, atlasIndex: finalist.atlasIndex,
    cells: finalist.cells.map(cell => {
      if (cell.endpoints.length !== 9) throw new Error("Incomplete nine-point hold fringe");
      const fidelities = cell.endpoints.map(item => item.fidelity),
        minimumFidelity = Math.min(...fidelities), maximumFidelity = Math.max(...fidelities),
        contrast = maximumFidelity - minimumFidelity,
        peakHoldIndex = fidelities.findIndex(value => value === maximumFidelity),
        peakHoldFactor = cell.endpoints[peakHoldIndex].holdFactor,
        width = contrast <= 1e-10 ? null :
          halfHeightWidth(cell.endpoints, peakHoldIndex, minimumFidelity + contrast / 2);
      if (width === null) censoredWidthCount++;
      maxContrast = Math.max(maxContrast, contrast);
      let phaseSegmentCount = 0, previousWrapped: number | null = null,
        previousUnwrapped: number | null = null;
      const points: FringeFeaturePoint[] = cell.endpoints.map(endpoint => {
        const interference = interferenceForEndpoint(endpoint),
          [a, b] = endpoint.coefficients,
          reconstructedLeft = endpoint.projectorDiagonal[0] * (a.real ** 2 + a.imaginary ** 2) +
            endpoint.projectorDiagonal[1] * (b.real ** 2 + b.imaginary ** 2) +
            2 * interference.real;
        maxProjectorIdentityError = Math.max(maxProjectorIdentityError,
          Math.abs(reconstructedLeft - endpoint.lowPairLeftProbability));
        let unwrappedPhase: number | null = null;
        if (interference.phase === null) {
          undefinedPhaseCount++; previousWrapped = null; previousUnwrapped = null;
        } else {
          if (previousWrapped === null || previousUnwrapped === null) {
            phaseSegmentCount++; unwrappedPhase = interference.phase;
          } else {
            const step = Math.atan2(Math.sin(interference.phase - previousWrapped),
              Math.cos(interference.phase - previousWrapped));
            unwrappedPhase = previousUnwrapped + step;
          }
          previousWrapped = interference.phase; previousUnwrapped = unwrappedPhase;
        }
        return { holdFactor: endpoint.holdFactor, fidelity: endpoint.fidelity,
          interferenceMagnitude: interference.magnitude,
          signedInterference: 2 * interference.real,
          interferencePhase: interference.phase, unwrappedPhase };
      });
      return { barrierOffset: cell.barrierOffset, detuningOffset: cell.detuningOffset,
        contrast, minimumFidelity, maximumFidelity, peakHoldIndex, peakHoldFactor,
        peakAtBoundary: peakHoldIndex === 0 || peakHoldIndex === 8,
        halfHeightWidth: width, halfHeightCensored: width === null,
        phaseSegmentCount, points } satisfies FringeFeatureCell;
    }) }));
  if (maxProjectorIdentityError > 1e-9)
    throw new Error("Fringe low-pair projector identity failed");
  return { source: { fringesRunId: fringes.runId,
      fringesResultSha256: request.sourceResultSha256,
      selectionRunId: fringes.source.selectionRunId,
      selectionResultSha256: fringes.source.selectionResultSha256 },
    definition: { contrast: "max-minus-min", peakTieBreak: "earliest-sample",
      width: "contiguous-half-height-linear-interpolation",
      phase: "arg-conj-c0-c1-projector-cross", phaseThreshold: 1e-8,
      phaseUnwrap: "within-nonzero-segments-only" },
    finalists, summary: { maxProjectorIdentityError, censoredWidthCount,
      undefinedPhaseCount, maxContrast } };
}
export function consistentSpatialWellFringeFeatures(request: SpatialWellFringeFeaturesRequest,
  fringes: SpatialWellFinalistFringesResult, result: SpatialWellFringeFeaturesResult) {
  try {
    if (result.schema !== "quantum-spatial-well-fringe-features-result/v1" ||
        JSON.stringify(result.request) !== JSON.stringify(request) ||
        result.provenance.solver !== "bounded-fringe-feature-extraction/v1" ||
        !Number.isFinite(Date.parse(result.provenance.computedAt))) return false;
    const expected = computeSpatialWellFringeFeatures(request, fringes);
    return JSON.stringify({ source: result.source, definition: result.definition,
      finalists: result.finalists, summary: result.summary }) === JSON.stringify(expected);
  } catch { return false; }
}
