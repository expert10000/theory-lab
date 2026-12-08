export interface SpatialWellFringeFeaturesRequest {
  schema: "quantum-spatial-well-fringe-features-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface FringeFeaturePoint {
  holdFactor: number; fidelity: number; interferenceMagnitude: number;
  signedInterference: number; interferencePhase: number | null;
  unwrappedPhase: number | null;
}
export interface FringeFeatureCell {
  barrierOffset: number; detuningOffset: number;
  contrast: number; minimumFidelity: number; maximumFidelity: number;
  peakHoldIndex: number; peakHoldFactor: number; peakAtBoundary: boolean;
  halfHeightWidth: number | null; halfHeightCensored: boolean;
  phaseSegmentCount: number; points: FringeFeaturePoint[];
}
export interface SpatialWellFringeFeaturesResult {
  schema: "quantum-spatial-well-fringe-features-result/v1";
  runId: string; request: SpatialWellFringeFeaturesRequest;
  source: { fringesRunId: string; fringesResultSha256: string;
    selectionRunId: string; selectionResultSha256: string };
  definition: { contrast: "max-minus-min"; peakTieBreak: "earliest-sample";
    width: "contiguous-half-height-linear-interpolation";
    phase: "arg-conj-c0-c1-projector-cross"; phaseThreshold: 1e-8;
    phaseUnwrap: "within-nonzero-segments-only" };
  finalists: { label: "selected" | "previous-winner"; atlasIndex: number;
    cells: FringeFeatureCell[] }[];
  summary: { maxProjectorIdentityError: number; censoredWidthCount: number;
    undefinedPhaseCount: number; maxContrast: number };
  provenance: { computedAt: string; solver: "bounded-fringe-feature-extraction/v1" };
}
export interface SpatialWellFringeFeaturesSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellFringeFeaturesBridge {
  runSpatialWellFringeFeatures(request: SpatialWellFringeFeaturesRequest): Promise<SpatialWellFringeFeaturesResult>;
  listSpatialWellFringeFeaturesRuns(): Promise<SpatialWellFringeFeaturesSummary[]>;
  getSpatialWellFringeFeaturesRun(runId: string): Promise<SpatialWellFringeFeaturesResult>;
}
export function assertSpatialWellFringeFeaturesRequest(value: unknown): asserts value is SpatialWellFringeFeaturesRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid fringe features request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-fringe-features-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded fringe features request");
}
export function spatialWellFringeFeaturesRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellFringeFeaturesRequest {
  const request: SpatialWellFringeFeaturesRequest = {
    schema: "quantum-spatial-well-fringe-features-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellFringeFeaturesRequest(request);
  return request;
}
