export interface SpatialWellReturnFidelityRequest {
  schema: "quantum-spatial-well-return-fidelity-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface SpatialWellReturnFidelityResult {
  schema: "quantum-spatial-well-return-fidelity-result/v1";
  runId: string; request: SpatialWellReturnFidelityRequest;
  source: { robustnessRunId: string; robustnessResultSha256: string;
    pulseRunId: string; pulseResultSha256: string; shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  model: { candidateCount: 81; offsetCells: 9; gridPoints: 241;
    target: "returned-initial-state"; fixedTarget: "nominal-ground";
    repreparedTarget: "perturbed-ground" };
  candidates: { shapeIndex: number; rateIndex: number; holdIndex: number;
    leftProbability: number; returnFidelity: number; outsideLowPair: number;
    duration: number }[];
  offsets: { barrierOffset: number; detuningOffset: number;
    fixedReturnFidelity: number; repreparedReturnFidelity: number;
    fixedLeftProbability: number; repreparedLeftProbability: number }[];
  summary: { winnerReturnFidelity: number; bestFidelityIndex: number;
    bestReturnFidelity: number; worstFixedFidelity: number;
    worstRepreparedFidelity: number; maxSourceReplayDifference: number;
    maxNormError: number; maxWorkResidual: number };
  provenance: { computedAt: string; solver: "bounded-spatial-return-fidelity/v1" };
}
export interface SpatialWellReturnFidelitySummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellReturnFidelityBridge {
  runSpatialWellReturnFidelity(request: SpatialWellReturnFidelityRequest): Promise<SpatialWellReturnFidelityResult>;
  listSpatialWellReturnFidelityRuns(): Promise<SpatialWellReturnFidelitySummary[]>;
  getSpatialWellReturnFidelityRun(runId: string): Promise<SpatialWellReturnFidelityResult>;
}
export function assertSpatialWellReturnFidelityRequest(value: unknown): asserts value is SpatialWellReturnFidelityRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid return fidelity request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-return-fidelity-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded return fidelity request");
}
export function spatialWellReturnFidelityRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellReturnFidelityRequest {
  const request: SpatialWellReturnFidelityRequest = { schema: "quantum-spatial-well-return-fidelity-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellReturnFidelityRequest(request);
  return request;
}
