import type { SpatialWellCrossingShape } from "./spatial-well-shaped-crossings";

export type AtlasFamily = "shaped" | "asymmetric" | "hold-detuning";
export interface SpatialWellControlAtlasRequest {
  schema: "quantum-spatial-well-control-atlas-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface AtlasCandidate {
  index: number; family: AtlasFamily; shape: SpatialWellCrossingShape;
  shapeIndex: number; rateIndex: number; returnRateIndex: number;
  holdDetuningIndex: number; holdIndex: number;
  forwardFactor: 1 | 4 | 12; returnFactor: 1 | 4 | 12;
  holdDetuning: number; holdDuration: number;
  fidelity: number; leftProbability: number; outsideLowPair: number; duration: number;
  nondominated: boolean;
}
export interface SpatialWellControlAtlasResult {
  schema: "quantum-spatial-well-control-atlas-result/v1";
  runId: string; request: SpatialWellControlAtlasRequest;
  source: { holdRunId: string; holdResultSha256: string;
    asymmetricRunId: string; asymmetricResultSha256: string;
    fidelityRunId: string; fidelityResultSha256: string;
    pulseRunId: string; pulseResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { candidateCount: 243; objectives: ["maximize-fidelity", "maximize-left-probability",
    "minimize-low-pair-leakage", "minimize-duration"];
    families: ["shaped", "asymmetric", "hold-detuning"];
    tieBreak: "earlier-index"; gridPoints: 241 };
  candidates: AtlasCandidate[];
  nondominatedIndices: number[];
  shortlistIndices: number[];
  summary: { nondominatedCount: number; shortlistCount: 6;
    maxFidelity: number; maxLeftProbability: number; minDuration: number };
  provenance: { computedAt: string; solver: "bounded-control-tradeoff-atlas/v1" };
}
export interface SpatialWellControlAtlasSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellControlAtlasBridge {
  runSpatialWellControlAtlas(request: SpatialWellControlAtlasRequest): Promise<SpatialWellControlAtlasResult>;
  listSpatialWellControlAtlasRuns(): Promise<SpatialWellControlAtlasSummary[]>;
  getSpatialWellControlAtlasRun(runId: string): Promise<SpatialWellControlAtlasResult>;
  openSpatialWellControlAtlasInMath3D(runId: string, candidateIndex: number,
    expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellControlAtlasRequest(value: unknown): asserts value is SpatialWellControlAtlasRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid control-atlas request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-control-atlas-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded control-atlas request");
}
export function spatialWellControlAtlasRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellControlAtlasRequest {
  const request: SpatialWellControlAtlasRequest = { schema: "quantum-spatial-well-control-atlas-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellControlAtlasRequest(request);
  return request;
}
