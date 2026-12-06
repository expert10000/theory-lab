export interface SpatialWellValidityAtlasRequest {
  schema: "quantum-spatial-well-validity-atlas-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface ValidityAtlasPoint {
  holdPhaseGuide: number; holdDuration: number;
  fullGridLeftProbability: number; twoStateLeftProbability: number; twoStateAbsoluteError: number;
  finalOutsideLowPair: number;
  diagnostics: { maxNormError: number; maxWorkResidual: number;
    maxHalvedStepLeftDifference: number; maxGridLeftDifference: number; maxBoxLeftDifference: number };
}
export interface ValidityAtlasFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  density: number[]; leftProbability: number; twoStateLeftProbability: number;
  norm: number; energy: number; accumulatedWork: number;
}
export interface SpatialWellValidityAtlasResult {
  schema: "quantum-spatial-well-validity-atlas-result/v1";
  runId: string; request: SpatialWellValidityAtlasRequest;
  source: { mapRunId: string; mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  model: { barrierStrengths: number[]; rateFactors: [1, 4, 12]; holdCount: 9;
    gridPoints: 241; boxHalfWidth: 5; boundary: "dirichlet" };
  rows: { barrierIndex: number; stiffness: number; zeroGap: number; thirdLevelSeparation: number;
    rates: { factor: 1 | 4 | 12; passageDuration: number; substepsPerInterval: number;
      fringeRange: number; twoStateFringeRange: number; points: ValidityAtlasPoint[];
      piHoldFrames: ValidityAtlasFrame[] }[] }[];
  provenance: { computedAt: string; solver: "midpoint-cn-barrier-rate-atlas/v1" };
}
export interface SpatialWellValidityAtlasSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellValidityAtlasBridge {
  runSpatialWellValidityAtlas(request: SpatialWellValidityAtlasRequest): Promise<SpatialWellValidityAtlasResult>;
  listSpatialWellValidityAtlasRuns(): Promise<SpatialWellValidityAtlasSummary[]>;
  getSpatialWellValidityAtlasRun(runId: string): Promise<SpatialWellValidityAtlasResult>;
  openSpatialWellValidityAtlasInMath3D(runId: string, barrierIndex: number,
    rateIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellValidityAtlasRequest(value: unknown): asserts value is SpatialWellValidityAtlasRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid validity atlas request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-validity-atlas-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded validity atlas request");
}
export function spatialWellValidityAtlasRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellValidityAtlasRequest {
  const request: SpatialWellValidityAtlasRequest = { schema: "quantum-spatial-well-validity-atlas-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellValidityAtlasRequest(request);
  return request;
}
