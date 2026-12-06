export const SPATIAL_WELL_CROSSING_SHAPES = ["linear", "cosine", "smoothstep"] as const;
export type SpatialWellCrossingShape = typeof SPATIAL_WELL_CROSSING_SHAPES[number];
export interface SpatialWellShapedCrossingsRequest {
  schema: "quantum-spatial-well-shaped-crossings-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface ShapedCrossingFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  density: number[]; leftProbability: number; twoStateLeftProbability: number;
  norm: number; energy: number; accumulatedWork: number;
}
export interface ShapedCrossingPoint {
  holdPhaseGuide: number; holdDuration: number;
  fullGridLeftProbability: number; twoStateLeftProbability: number;
  twoStateAbsoluteError: number; finalOutsideLowPair: number;
  diagnostics: { maxNormError: number; maxWorkResidual: number;
    maxHalvedStepLeftDifference: number; maxGridLeftDifference: number };
}
export interface SpatialWellShapedCrossingsResult {
  schema: "quantum-spatial-well-shaped-crossings-result/v1";
  runId: string; request: SpatialWellShapedCrossingsRequest;
  source: { mapRunId: string; mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  model: { stiffness: .3; gridPoints: 241; startDetuning: number; endDetuning: number;
    rateFactors: [1, 4, 12]; holdCount: 9; recordedFrames: 21; shapes: typeof SPATIAL_WELL_CROSSING_SHAPES };
  rows: { shape: SpatialWellCrossingShape; rates: { factor: 1 | 4 | 12;
    passageDuration: number; substepsPerInterval: number; fringeRange: number;
    twoStateFringeRange: number; points: ShapedCrossingPoint[];
    piHoldFrames: ShapedCrossingFrame[] }[] }[];
  provenance: { computedAt: string; solver: "midpoint-cn-shaped-roundtrip/v1" };
}
export interface SpatialWellShapedCrossingsSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellShapedCrossingsBridge {
  runSpatialWellShapedCrossings(request: SpatialWellShapedCrossingsRequest): Promise<SpatialWellShapedCrossingsResult>;
  listSpatialWellShapedCrossingsRuns(): Promise<SpatialWellShapedCrossingsSummary[]>;
  getSpatialWellShapedCrossingsRun(runId: string): Promise<SpatialWellShapedCrossingsResult>;
  openSpatialWellShapedCrossingsInMath3D(runId: string, shapeIndex: number,
    rateIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellShapedCrossingsRequest(value: unknown): asserts value is SpatialWellShapedCrossingsRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid shaped crossing request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-shaped-crossings-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded shaped crossing request");
}
export function spatialWellShapedCrossingsRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellShapedCrossingsRequest {
  const request: SpatialWellShapedCrossingsRequest = { schema: "quantum-spatial-well-shaped-crossings-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellShapedCrossingsRequest(request);
  return request;
}
