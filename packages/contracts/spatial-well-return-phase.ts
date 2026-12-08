export interface SpatialWellReturnPhaseRequest {
  schema: "quantum-spatial-well-return-phase-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface ReturnPhaseFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  density: number[]; leftProbability: number; norm: number;
  groundWeight: number; excitedWeight: number; outsideLowPair: number;
  lowDiagonalLeft: number; lowInterferenceLeft: number;
  lowProjectedLeft: number; higherModeResidualLeft: number;
  interferencePhase: number | null;
}
export interface SpatialWellReturnPhaseResult {
  schema: "quantum-spatial-well-return-phase-result/v1";
  runId: string; request: SpatialWellReturnPhaseRequest;
  source: { fidelityRunId: string; fidelityResultSha256: string;
    pulseRunId: string; pulseResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { selectedPaths: 3; recordedFrames: 21; gridPoints: 241;
    basis: "returned-hamiltonian-low-pair";
    phase: "arg-conjugate-ground-times-excited-times-left-projector";
    undefinedWeightThreshold: number };
  paths: { candidateIndex: number; selection: "previous-winner" | "best-fidelity" | "largest-position-fidelity-gap";
    shape: string; rateFactor: 1 | 4 | 12; holdIndex: number;
    frames: ReturnPhaseFrame[]; finalFidelity: number;
    finalLeftProbability: number }[];
  diagnostics: { maxSourceReplayDifference: number; maxProjectedIdentityError: number;
    maxSignFlipDifference: number; maxNormError: number; maxWorkResidual: number };
  provenance: { computedAt: string; solver: "bounded-spatial-return-phase/v1" };
}
export interface SpatialWellReturnPhaseSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellReturnPhaseBridge {
  runSpatialWellReturnPhase(request: SpatialWellReturnPhaseRequest): Promise<SpatialWellReturnPhaseResult>;
  listSpatialWellReturnPhaseRuns(): Promise<SpatialWellReturnPhaseSummary[]>;
  getSpatialWellReturnPhaseRun(runId: string): Promise<SpatialWellReturnPhaseResult>;
}
export function assertSpatialWellReturnPhaseRequest(value: unknown): asserts value is SpatialWellReturnPhaseRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid return phase request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-return-phase-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded return phase request");
}
export function spatialWellReturnPhaseRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellReturnPhaseRequest {
  const request: SpatialWellReturnPhaseRequest = { schema: "quantum-spatial-well-return-phase-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellReturnPhaseRequest(request);
  return request;
}
