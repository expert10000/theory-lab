import type { ShapedCrossingFrame, SpatialWellCrossingShape } from "./spatial-well-shaped-crossings";
export interface SpatialWellPulseSearchRequest {
  schema: "quantum-spatial-well-pulse-search-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface PulseCandidate {
  shape: SpatialWellCrossingShape; shapeIndex: number; rateIndex: number; holdIndex: number;
  factor: 1 | 4 | 12; holdPhaseGuide: number; totalDuration: number;
  leftProbability: number; twoStateLeftProbability: number;
  finalOutsideLowPair: number; score: number;
}
export interface SpatialWellPulseSearchResult {
  schema: "quantum-spatial-well-pulse-search-result/v1";
  runId: string; request: SpatialWellPulseSearchRequest;
  source: { shapedRunId: string; shapedResultSha256: string; mapRunId: string;
    mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  objective: { description: "maximize-left-minus-quarter-leakage";
    leakagePenalty: .25; candidateCount: 81; tieBreak: "shorter-then-index" };
  candidates: PulseCandidate[]; winner: PulseCandidate;
  verification: { frames: ShapedCrossingFrame[]; maxSavedReplayDifference: number;
    maxNormError: number; maxWorkResidual: number; halvedStepLeftDifference: number;
    fineGridLeftDifference: number; fineGridOutsideLowPairDifference: number };
  provenance: { computedAt: string; solver: "bounded-discrete-pulse-search/v1" };
}
export interface SpatialWellPulseSearchSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellPulseSearchBridge {
  runSpatialWellPulseSearch(request: SpatialWellPulseSearchRequest): Promise<SpatialWellPulseSearchResult>;
  listSpatialWellPulseSearchRuns(): Promise<SpatialWellPulseSearchSummary[]>;
  getSpatialWellPulseSearchRun(runId: string): Promise<SpatialWellPulseSearchResult>;
  openSpatialWellPulseSearchInMath3D(runId: string, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellPulseSearchRequest(value: unknown): asserts value is SpatialWellPulseSearchRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid pulse search request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-pulse-search-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded pulse search request");
}
export function spatialWellPulseSearchRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellPulseSearchRequest {
  const request: SpatialWellPulseSearchRequest = { schema: "quantum-spatial-well-pulse-search-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellPulseSearchRequest(request);
  return request;
}
