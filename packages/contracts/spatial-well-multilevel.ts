export const MULTILEVEL_SIZES = [2, 4, 6] as const;
export type MultilevelSize = typeof MULTILEVEL_SIZES[number];

export interface SpatialWellMultilevelRequest {
  schema: "quantum-spatial-well-multilevel-request/v1";
  sourceRunId: string;
  sourceResultSha256: string;
}
export interface MultilevelFrame {
  leftProbability: number;
  norm: number;
  fixedLevelWeights: number[];
}
export interface MultilevelPoint {
  holdPhaseGuide: number;
  fullGridLeftProbability: number;
  legacyTwoStateLeftProbability: number;
  finalLeftProbability: Record<MultilevelSize, number>;
  absoluteError: Record<MultilevelSize, number>;
}
export interface MultilevelPath {
  holdIndex: 4;
  fullGridFrames: MultilevelFrame[];
  models: Record<MultilevelSize, {
    initialProjectionWeight: number;
    frames: MultilevelFrame[];
    phaseAdvance: number;
    maxNormError: number;
    maxHalvedStepLeftDifference: number;
    maxGridLeftDifference: number;
  }>;
  fullGridPhaseAdvance: number;
  maxDensityReplayDifference: number;
}
export interface SpatialWellMultilevelResult {
  schema: "quantum-spatial-well-multilevel-result/v1";
  runId: string;
  request: SpatialWellMultilevelRequest;
  source: { mapRunId: string; mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  basis: { referenceDetuning: 0; levels: 6; gridPoints: 241; stiffness: .3;
    energies: number[]; amplitudes: number[][]; maxOrthogonalityError: number; maxEigenResidual: number };
  rows: { factor: 1 | 4 | 12; points: MultilevelPoint[]; path: MultilevelPath }[];
  provenance: { computedAt: string; solver: "fixed-basis-cn-multilevel/v1" };
}
export interface SpatialWellMultilevelSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellMultilevelBridge {
  runSpatialWellMultilevel(request: SpatialWellMultilevelRequest): Promise<SpatialWellMultilevelResult>;
  listSpatialWellMultilevelRuns(): Promise<SpatialWellMultilevelSummary[]>;
  getSpatialWellMultilevelRun(runId: string): Promise<SpatialWellMultilevelResult>;
  openSpatialWellMultilevelInMath3D(runId: string, rateIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellMultilevelRequest(value: unknown): asserts value is SpatialWellMultilevelRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid multilevel request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-multilevel-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded multilevel request");
}
export function spatialWellMultilevelRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellMultilevelRequest {
  const request: SpatialWellMultilevelRequest = {
    schema: "quantum-spatial-well-multilevel-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellMultilevelRequest(request);
  return request;
}
