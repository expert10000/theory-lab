export const SPATIAL_SWEEP_FACTORS = [1, 4, 12] as const;
export interface SpatialWellSweepRequest {
  schema: "quantum-spatial-well-sweep-request/v1";
  sourceRunId: string; sourceResultSha256: string; barrierIndex: number;
}
export interface SpatialWellSweepFrame {
  time: number; detuning: number; real: number[]; imaginary: number[]; density: number[];
  leftProbability: number; rightProbability: number; modelLeftProbability: number;
  instantaneousGroundWeight: number; instantaneousExcitedWeight: number; outsideTwoLevels: number;
  norm: number; energy: number; accumulatedWork: number; meanPosition: number;
}
export interface SpatialWellSweepRate {
  factor: typeof SPATIAL_SWEEP_FACTORS[number]; duration: number;
  asymptoticDiabaticGuide: number; frames: SpatialWellSweepFrame[];
  diagnostics: { maxNormError: number; maxWorkResidual: number; maxTimeStepLeftDifference: number;
    maxGridLeftDifference: number; maxModelLeftDifference: number };
}
export interface SpatialWellSweepResult {
  schema: "quantum-spatial-well-sweep-result/v1"; runId: string; request: SpatialWellSweepRequest;
  source: { runId: string; resultSha256: string; theoryRevision: string };
  model: { stiffness: number; startDetuning: number; endDetuning: number; zeroGap: number;
    samples: 25; substepsPerSample: 64; boundary: "dirichlet"; mass: 1; hbar: 1 };
  grid: { x: number[]; dx: number; points: 241; halfWidth: 5 };
  initialAmplitude: number[]; initialTwoStateWeight: number;
  rates: SpatialWellSweepRate[];
  provenance: { computedAt: string; solver: "midpoint-crank-nicolson-time-dependent/v1" };
}
export interface SpatialWellSweepSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string;
  stiffness: number; detuningSpan: number; resultSha256: string;
}
export interface SpatialWellSweepBridge {
  runSpatialWellSweep(request: SpatialWellSweepRequest): Promise<SpatialWellSweepResult>;
  listSpatialWellSweepRuns(): Promise<SpatialWellSweepSummary[]>;
  getSpatialWellSweepRun(runId: string): Promise<SpatialWellSweepResult>;
  openSpatialWellSweepPlaybackInMath3D(runId: string, rateIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellSweepRequest(value: unknown): asserts value is SpatialWellSweepRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid spatial sweep request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "barrierIndex,schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-sweep-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256) ||
      !Number.isInteger(request.barrierIndex) || (request.barrierIndex as number) < 0 ||
      (request.barrierIndex as number) > 3) throw new Error("Invalid or unbounded spatial sweep request");
}
export function spatialWellSweepRequest(sourceRunId: string, sourceResultSha256: string,
  barrierIndex: number): SpatialWellSweepRequest {
  const request: SpatialWellSweepRequest = { schema: "quantum-spatial-well-sweep-request/v1",
    sourceRunId, sourceResultSha256, barrierIndex };
  assertSpatialWellSweepRequest(request);
  return request;
}
