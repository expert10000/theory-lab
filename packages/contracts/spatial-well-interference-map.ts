export const SPATIAL_INTERFERENCE_RATE_FACTORS = [1, 4, 12] as const;
export interface SpatialWellInterferenceMapRequest {
  schema: "quantum-spatial-well-interference-map-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface SpatialWellInterferenceMapFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  density: number[]; leftProbability: number; modelLeftProbability: number;
  outsideInstantaneousTwoLevels: number;
  norm: number; energy: number; accumulatedWork: number; meanPosition: number;
}
export interface SpatialWellInterferenceMapCell {
  holdPhaseGuide: number; holdDuration: number; frames: SpatialWellInterferenceMapFrame[];
  finalLeftProbability: number; finalModelLeftProbability: number; modelAbsoluteError: number;
  spatialRelativePhaseAdvance: number; modelRelativePhaseAdvance: number;
  finalOutsideTwoLevels: number; maxOutsideInstantaneousTwoLevels: number;
  diagnostics: { maxNormError: number; maxWorkResidual: number;
    maxTimeStepLeftDifference: number; maxGridLeftDifference: number };
}
export interface SpatialWellInterferenceMapRow {
  factor: typeof SPATIAL_INTERFERENCE_RATE_FACTORS[number];
  passageDuration: number; substepsPerInterval: 32 | 64 | 192;
  fringeVisibility: number; modelFringeVisibility: number;
  fringeRange: number; modelFringeRange: number;
  cells: SpatialWellInterferenceMapCell[];
}
export interface SpatialWellInterferenceMapResult {
  schema: "quantum-spatial-well-interference-map-result/v1";
  runId: string; request: SpatialWellInterferenceMapRequest;
  source: { runId: string; resultSha256: string; theoryRevision: string };
  model: { stiffness: 0.3; barrierIndex: 1; startDetuning: number; endDetuning: number;
    zeroGap: number; endpointGap: number; modelEndpointGap: number;
    framesPerCell: 21; boundary: "dirichlet"; mass: 1; hbar: 1 };
  grid: { x: number[]; dx: number; points: 241; halfWidth: 5 };
  initialAmplitude: number[]; initialTwoStateWeight: number;
  rows: SpatialWellInterferenceMapRow[];
  provenance: { computedAt: string; solver: "midpoint-cn-rate-hold-map/v1" };
}
export interface SpatialWellInterferenceMapSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string;
  detuningSpan: number; resultSha256: string;
}
export interface SpatialWellInterferenceMapBridge {
  runSpatialWellInterferenceMap(request: SpatialWellInterferenceMapRequest): Promise<SpatialWellInterferenceMapResult>;
  listSpatialWellInterferenceMapRuns(): Promise<SpatialWellInterferenceMapSummary[]>;
  getSpatialWellInterferenceMapRun(runId: string): Promise<SpatialWellInterferenceMapResult>;
  openSpatialWellInterferenceMapCellInMath3D(runId: string, rateIndex: number,
    holdIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellInterferenceMapRequest(value: unknown): asserts value is SpatialWellInterferenceMapRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid rate–hold map request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-interference-map-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded rate–hold map request");
}
export function spatialWellInterferenceMapRequest(sourceRunId: string,
  sourceResultSha256: string): SpatialWellInterferenceMapRequest {
  const request: SpatialWellInterferenceMapRequest = {
    schema: "quantum-spatial-well-interference-map-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellInterferenceMapRequest(request);
  return request;
}
