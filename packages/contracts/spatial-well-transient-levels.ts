export interface SpatialWellTransientLevelsRequest {
  schema: "quantum-spatial-well-transient-levels-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface SpatialWellTransientLevelFrame {
  time: number; detuning: number; p0: number; p1: number; pHigher: number;
}
export interface SpatialWellTransientLevelsResult {
  schema: "quantum-spatial-well-transient-levels-result/v1";
  runId: string; request: SpatialWellTransientLevelsRequest;
  source: { fringesRunId: string; fringesResultSha256: string;
    selectionRunId: string; selectionResultSha256: string;
    atlasRunId: string; atlasResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string };
  model: { basis: "instantaneous-lowest-pair"; gridPoints: 241;
    maximum: "recorded-frame-maximum" };
  finalists: { label: "selected" | "previous-winner"; atlasIndex: number;
    paths: { cellIndex: number; holdIndex: number; frames: SpatialWellTransientLevelFrame[];
      maxRecordedPHigher: number; maxRecordedPHigherFrame: number;
      finalPHigher: number }[] }[];
  summary: { pathCount: number; maxProjectionIdentityError: number;
    maxDensityReplayDifference: number; maxNormError: number;
    maxWorkResidual: number; maxRecordedPHigher: number };
  provenance: { computedAt: string; solver: "bounded-transient-level-projection/v1" };
}
export interface SpatialWellTransientLevelsSummary {
  runId: string; computedAt: string; sourceRunId: string;
  sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellTransientLevelsBridge {
  runSpatialWellTransientLevels(request: SpatialWellTransientLevelsRequest): Promise<SpatialWellTransientLevelsResult>;
  listSpatialWellTransientLevelsRuns(): Promise<SpatialWellTransientLevelsSummary[]>;
  getSpatialWellTransientLevelsRun(runId: string): Promise<SpatialWellTransientLevelsResult>;
}
export function assertSpatialWellTransientLevelsRequest(value: unknown): asserts value is SpatialWellTransientLevelsRequest {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid transient-level request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-transient-levels-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded transient-level request");
}
export function spatialWellTransientLevelsRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellTransientLevelsRequest {
  const request: SpatialWellTransientLevelsRequest = {
    schema: "quantum-spatial-well-transient-levels-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellTransientLevelsRequest(request);
  return request;
}
