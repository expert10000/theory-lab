export interface SpatialWellPathwaysRequest {
  schema: "quantum-spatial-well-pathways-request/v1";
  sourceRunId: string;
  sourceResultSha256: string;
}
export interface PathwayTerms {
  leftProbability: number;
  diagonalLow: number;
  diagonalHigher: number;
  lowPairInterference: number;
  lowHigherInterference: number;
  higherPairInterference: number;
  sixModeResidual: number;
  sixModeWeight: number;
  weights: number[];
  relativePhases: (number | null)[];
}
export interface SpatialWellPathwaysResult {
  schema: "quantum-spatial-well-pathways-result/v1";
  runId: string;
  request: SpatialWellPathwaysRequest;
  source: { movingRunId: string; movingResultSha256: string; fixedRunId: string;
    fixedResultSha256: string; mapRunId: string; mapResultSha256: string };
  rows: { factor: 1 | 4 | 12; points: PathwayTerms[];
    path: { holdIndex: 4; frames: PathwayTerms[]; maxReplayDifference: number;
      maxReconstructionError: number; maxGaugeDifference: number } }[];
  provenance: { computedAt: string; solver: "six-mode-left-projector/v1" };
}
export interface SpatialWellPathwaysSummary {
  runId: string; computedAt: string; sourceRunId: string;
  sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellPathwaysBridge {
  runSpatialWellPathways(request: SpatialWellPathwaysRequest): Promise<SpatialWellPathwaysResult>;
  listSpatialWellPathwaysRuns(): Promise<SpatialWellPathwaysSummary[]>;
  getSpatialWellPathwaysRun(runId: string): Promise<SpatialWellPathwaysResult>;
  openSpatialWellPathwaysInMath3D(runId: string, rateIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellPathwaysRequest(value: unknown): asserts value is SpatialWellPathwaysRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid pathway request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-pathways-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded pathway request");
}
export function spatialWellPathwaysRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellPathwaysRequest {
  const request: SpatialWellPathwaysRequest = { schema: "quantum-spatial-well-pathways-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellPathwaysRequest(request);
  return request;
}
