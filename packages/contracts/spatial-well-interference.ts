export const SPATIAL_INTERFERENCE_HOLD_PHASES = [0, Math.PI / 4, Math.PI / 2,
  3 * Math.PI / 4, Math.PI, 5 * Math.PI / 4, 3 * Math.PI / 2,
  7 * Math.PI / 4, 2 * Math.PI] as const;

export interface SpatialWellInterferenceRequest {
  schema: "quantum-spatial-well-interference-request/v1";
  sourceRunId: string; sourceResultSha256: string; barrierIndex: number;
}
export interface SpatialWellInterferenceFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  real: number[]; imaginary: number[]; density: number[];
  leftProbability: number; modelLeftProbability: number;
  norm: number; energy: number; accumulatedWork: number; meanPosition: number;
}
export interface SpatialWellInterferenceHold {
  holdPhaseGuide: number; holdDuration: number; frames: SpatialWellInterferenceFrame[];
  finalLeftProbability: number; finalModelLeftProbability: number;
  spatialRelativePhaseAdvance: number; modelRelativePhaseAdvance: number;
  finalOutsideTwoLevels: number;
  diagnostics: { maxNormError: number; maxWorkResidual: number;
    maxTimeStepLeftDifference: number; maxGridLeftDifference: number };
}
export interface SpatialWellInterferenceResult {
  schema: "quantum-spatial-well-interference-result/v1";
  runId: string; request: SpatialWellInterferenceRequest;
  source: { runId: string; resultSha256: string; theoryRevision: string };
  model: { stiffness: number; startDetuning: number; endDetuning: number;
    zeroGap: number; endpointGap: number; modelEndpointGap: number;
    passageDuration: number; framesPerHold: 21; substepsPerInterval: 64 | 128 | 256;
    boundary: "dirichlet"; mass: 1; hbar: 1 };
  grid: { x: number[]; dx: number; points: 241; halfWidth: 5 };
  initialAmplitude: number[]; initialTwoStateWeight: number;
  holds: SpatialWellInterferenceHold[];
  provenance: { computedAt: string; solver: "midpoint-cn-roundtrip/v1" };
}
export interface SpatialWellInterferenceSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string;
  stiffness: number; detuningSpan: number; resultSha256: string;
}
export interface SpatialWellInterferenceBridge {
  runSpatialWellInterference(request: SpatialWellInterferenceRequest): Promise<SpatialWellInterferenceResult>;
  listSpatialWellInterferenceRuns(): Promise<SpatialWellInterferenceSummary[]>;
  getSpatialWellInterferenceRun(runId: string): Promise<SpatialWellInterferenceResult>;
  openSpatialWellInterferencePlaybackInMath3D(runId: string, holdIndex: number,
    expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellInterferenceRequest(value: unknown): asserts value is SpatialWellInterferenceRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid round-trip request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "barrierIndex,schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-interference-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256) ||
      !Number.isInteger(request.barrierIndex) || (request.barrierIndex as number) < 0 ||
      (request.barrierIndex as number) > 3) throw new Error("Invalid or unbounded round-trip request");
}
export function spatialWellInterferenceRequest(sourceRunId: string, sourceResultSha256: string,
  barrierIndex: number): SpatialWellInterferenceRequest {
  const request: SpatialWellInterferenceRequest = {
    schema: "quantum-spatial-well-interference-request/v1", sourceRunId, sourceResultSha256, barrierIndex };
  assertSpatialWellInterferenceRequest(request);
  return request;
}
