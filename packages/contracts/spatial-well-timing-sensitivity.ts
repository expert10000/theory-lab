import type { AtlasFamily } from "./spatial-well-control-atlas";
import type { ShortlistRobustnessFrame } from "./spatial-well-shortlist-robustness";
export const TIMING_FACTORS = [0.9, 1, 1.1] as const;
export interface SpatialWellTimingSensitivityRequest {
  schema: "quantum-spatial-well-timing-sensitivity-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface SpatialWellTimingSensitivityResult {
  schema: "quantum-spatial-well-timing-sensitivity-result/v1";
  runId: string; request: SpatialWellTimingSensitivityRequest;
  source: { shortlistRunId: string; shortlistResultSha256: string;
    atlasRunId: string; atlasResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { candidateCount: 3; timingFactors: typeof TIMING_FACTORS;
    cellsPerCandidate: 9; gridPoints: 241; refinedGridPoints: 481;
    preparation: "nominal-ground" };
  candidates: { atlasIndex: number; family: AtlasFamily;
    cells: { passageFactor: .9 | 1 | 1.1; holdFactor: .9 | 1 | 1.1;
      fidelity: number; leftProbability: number; outsideLowPair: number;
      duration: number; diagnostics: { maxNormError: number; maxWorkResidual: number;
        halvedStepLeftDifference: number; gridLeftDifference: number;
        halvedStepFidelityDifference: number; gridFidelityDifference: number } }[];
    centerFrames: ShortlistRobustnessFrame[];
    summary: { minimumFidelity: number; maximumFidelity: number;
      fringeShiftFromHoldTiming: number; centerReplayDifference: number } }[];
  summary: { maxCenterReplayDifference: number; maxNormError: number;
    maxWorkResidual: number; maxRefinementDifference: number };
  provenance: { computedAt: string; solver: "bounded-timing-sensitivity/v1" };
}
export interface SpatialWellTimingSensitivitySummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellTimingSensitivityBridge {
  runSpatialWellTimingSensitivity(request: SpatialWellTimingSensitivityRequest): Promise<SpatialWellTimingSensitivityResult>;
  listSpatialWellTimingSensitivityRuns(): Promise<SpatialWellTimingSensitivitySummary[]>;
  getSpatialWellTimingSensitivityRun(runId: string): Promise<SpatialWellTimingSensitivityResult>;
}
export function assertSpatialWellTimingSensitivityRequest(value: unknown): asserts value is SpatialWellTimingSensitivityRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid timing request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-timing-sensitivity-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded timing request");
}
export function spatialWellTimingSensitivityRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellTimingSensitivityRequest {
  const request: SpatialWellTimingSensitivityRequest = {
    schema: "quantum-spatial-well-timing-sensitivity-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellTimingSensitivityRequest(request);
  return request;
}
