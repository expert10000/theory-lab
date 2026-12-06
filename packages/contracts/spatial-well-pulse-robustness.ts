export const PULSE_BARRIER_OFFSETS = [-.03, 0, .03] as const;
export const PULSE_DETUNING_OFFSETS = [-.15, 0, .15] as const;
export interface PulseRobustnessFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  density: number[]; leftProbability: number; norm: number;
  energy: number; accumulatedWork: number;
}
export interface SpatialWellPulseRobustnessRequest {
  schema: "quantum-spatial-well-pulse-robustness-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface PulseRobustnessCell {
  barrierOffset: number; detuningOffset: number; stiffness: number;
  nominalPreparedLeftProbability: number; repreparedLeftProbability: number;
  nominalPreparedOutsideLowPair: number; repreparedOutsideLowPair: number;
  nominalPreparedTrack: number[]; frames: PulseRobustnessFrame[];
  diagnostics: { maxNormError: number; maxWorkResidual: number;
    maxHalvedStepLeftDifference: number; maxGridLeftDifference: number };
}
export interface SpatialWellPulseRobustnessResult {
  schema: "quantum-spatial-well-pulse-robustness-result/v1";
  runId: string; request: SpatialWellPulseRobustnessRequest;
  source: { pulseRunId: string; pulseResultSha256: string; shapedRunId: string;
    shapedResultSha256: string; mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { barrierOffsets: typeof PULSE_BARRIER_OFFSETS; detuningOffsets: typeof PULSE_DETUNING_OFFSETS;
    nominalStiffness: .3; initialConditions: ["nominal-ground", "perturbed-ground"];
    shape: string; passageDuration: number; holdDuration: number; substepsPerInterval: number;
    startDetuning: number; endDetuning: number; gridPoints: 241; recordedFrames: 21 };
  cells: PulseRobustnessCell[];
  summary: { nominalLeftProbability: number; minimumRepreparedLeftProbability: number;
    minimumNominalPreparedLeftProbability: number; worstCellIndex: number;
    maxRepreparedLoss: number; maxNominalPreparedLoss: number; maxCenterReplayDifference: number };
  provenance: { computedAt: string; solver: "bounded-pulse-offset-grid/v1" };
}
export interface SpatialWellPulseRobustnessSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellPulseRobustnessBridge {
  runSpatialWellPulseRobustness(request: SpatialWellPulseRobustnessRequest): Promise<SpatialWellPulseRobustnessResult>;
  listSpatialWellPulseRobustnessRuns(): Promise<SpatialWellPulseRobustnessSummary[]>;
  getSpatialWellPulseRobustnessRun(runId: string): Promise<SpatialWellPulseRobustnessResult>;
  openSpatialWellPulseRobustnessInMath3D(runId: string, cellIndex: number,
    expectedResultHash: string, mode?: "single" | "paired"): Promise<string | null>;
}
export function assertSpatialWellPulseRobustnessRequest(value: unknown): asserts value is SpatialWellPulseRobustnessRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid pulse robustness request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-pulse-robustness-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded pulse robustness request");
}
export function spatialWellPulseRobustnessRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellPulseRobustnessRequest {
  const request: SpatialWellPulseRobustnessRequest = { schema: "quantum-spatial-well-pulse-robustness-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellPulseRobustnessRequest(request);
  return request;
}
