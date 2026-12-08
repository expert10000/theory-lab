import type { ShapedCrossingFrame, SpatialWellCrossingShape } from "./spatial-well-shaped-crossings";
export const ASYMMETRIC_RATE_FACTORS = [1, 4, 12] as const;
export interface SpatialWellAsymmetricReturnRequest {
  schema: "quantum-spatial-well-asymmetric-return-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface AsymmetricReturnPoint {
  holdIndex: number; holdPhaseGuide: number; holdDuration: number;
  fullGridLeftProbability: number; twoStateLeftProbability: number;
  returnFidelity: number; finalOutsideLowPair: number;
  diagnostics: { maxNormError: number; maxWorkResidual: number };
}
export interface SpatialWellAsymmetricReturnResult {
  schema: "quantum-spatial-well-asymmetric-return-result/v1";
  runId: string; request: SpatialWellAsymmetricReturnRequest;
  source: { phaseRunId: string; phaseResultSha256: string;
    pulseRunId: string; pulseResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { shape: SpatialWellCrossingShape; rateFactors: typeof ASYMMETRIC_RATE_FACTORS;
    holdCount: 9; gridPoints: 241; recordedFrames: 21; stiffness: .3 };
  rows: { forwardFactor: 1 | 4 | 12; returnRates: {
    returnFactor: 1 | 4 | 12; points: AsymmetricReturnPoint[] }[] }[];
  detailed: { forwardFactor: 1 | 4 | 12; returnFactor: 1 | 4 | 12;
    holdIndex: 4; frames: ShapedCrossingFrame[];
    diagnostics: { maxHalvedStepLeftDifference: number; maxGridLeftDifference: number;
      maxHalvedStepFidelityDifference: number; maxGridFidelityDifference: number } }[];
  summary: { maxDiagonalReplayDifference: number; maxNormError: number;
    maxWorkResidual: number; bestFidelity: number;
    bestForwardIndex: number; bestReturnIndex: number; bestHoldIndex: number };
  provenance: { computedAt: string; solver: "bounded-asymmetric-roundtrip/v1" };
}
export interface SpatialWellAsymmetricReturnSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellAsymmetricReturnBridge {
  runSpatialWellAsymmetricReturn(request: SpatialWellAsymmetricReturnRequest): Promise<SpatialWellAsymmetricReturnResult>;
  listSpatialWellAsymmetricReturnRuns(): Promise<SpatialWellAsymmetricReturnSummary[]>;
  getSpatialWellAsymmetricReturnRun(runId: string): Promise<SpatialWellAsymmetricReturnResult>;
  openSpatialWellAsymmetricReturnInMath3D(runId: string, detailedIndex: number,
    expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellAsymmetricReturnRequest(value: unknown): asserts value is SpatialWellAsymmetricReturnRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid asymmetric return request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-asymmetric-return-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded asymmetric return request");
}
export function spatialWellAsymmetricReturnRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellAsymmetricReturnRequest {
  const request: SpatialWellAsymmetricReturnRequest = { schema: "quantum-spatial-well-asymmetric-return-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellAsymmetricReturnRequest(request);
  return request;
}
