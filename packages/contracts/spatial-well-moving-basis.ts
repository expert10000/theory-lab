export interface SpatialWellMovingBasisRequest {
  schema: "quantum-spatial-well-moving-basis-request/v1";
  sourceRunId: string;
  sourceResultSha256: string;
}
export interface MovingBasisFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  leftProbability: number; norm: number; groundWeight: number; excitedWeight: number;
  movingDensity: number[]; groundModeDensity: number[]; excitedModeDensity: number[];
}
export interface MovingBasisPoint {
  holdPhaseGuide: number;
  fullGridLeftProbability: number; legacyTwoStateLeftProbability: number;
  fixedLeftProbability: { 2: number; 4: number; 6: number };
  movingLeftProbability: number; movingAbsoluteError: number;
  fullGridPhaseAdvance: number; movingPhaseAdvance: number; wrappedPhaseDifference: number;
  finalOutsideInstantaneousPair: number;
}
export interface MovingBasisPath {
  holdIndex: 4; frames: MovingBasisFrame[];
  maxNormError: number; maxHalvedStepLeftDifference: number;
  maxGridLeftDifference: number; maxGaugeLeftDifference: number;
  maxConnectionMagnitude: number;
}
export interface SpatialWellMovingBasisResult {
  schema: "quantum-spatial-well-moving-basis-result/v1";
  runId: string; request: SpatialWellMovingBasisRequest;
  source: { fixedRunId: string; fixedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { stiffness: .3; gridPoints: 241; reference: "instantaneous-low-pair";
    coupling: "hellmann-feynman-connection"; retainedLevels: 2;
    passageIntervals: 8; holdIntervals: 4; recordedFrames: 21 };
  rows: { factor: 1 | 4 | 12; points: MovingBasisPoint[]; path: MovingBasisPath }[];
  provenance: { computedAt: string; solver: "instantaneous-pair-connection/v1" };
}
export interface SpatialWellMovingBasisSummary {
  runId: string; computedAt: string; sourceRunId: string;
  sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellMovingBasisBridge {
  runSpatialWellMovingBasis(request: SpatialWellMovingBasisRequest): Promise<SpatialWellMovingBasisResult>;
  listSpatialWellMovingBasisRuns(): Promise<SpatialWellMovingBasisSummary[]>;
  getSpatialWellMovingBasisRun(runId: string): Promise<SpatialWellMovingBasisResult>;
  openSpatialWellMovingBasisInMath3D(runId: string, rateIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellMovingBasisRequest(value: unknown): asserts value is SpatialWellMovingBasisRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid moving-basis request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-moving-basis-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded moving-basis request");
}
export function spatialWellMovingBasisRequest(sourceRunId: string,
  sourceResultSha256: string): SpatialWellMovingBasisRequest {
  const request: SpatialWellMovingBasisRequest = {
    schema: "quantum-spatial-well-moving-basis-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellMovingBasisRequest(request);
  return request;
}
