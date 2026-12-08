export const FINALIST_HOLD_FACTORS = [.8, .85, .9, .95, 1, 1.05, 1.1, 1.15, 1.2] as const;
export const FINALIST_FRINGE_OFFSETS = [
  { barrierOffset: 0, detuningOffset: 0 },
  { barrierOffset: -.015, detuningOffset: -.075 },
  { barrierOffset: -.015, detuningOffset: .075 },
  { barrierOffset: .015, detuningOffset: -.075 },
  { barrierOffset: .015, detuningOffset: .075 },
] as const;
export interface SpatialWellFinalistFringesRequest {
  schema: "quantum-spatial-well-finalist-fringes-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface FinalistFringeEndpoint {
  holdFactor: number; holdDuration: number; duration: number;
  fidelity: number; leftProbability: number; outsideLowPair: number;
  lowPairLeftProbability: number;
  coefficients: [{ real: number; imaginary: number }, { real: number; imaginary: number }];
  projectorCross: number; projectorDiagonal: [number, number];
  maxNormError: number; maxWorkResidual: number;
}
export interface FinalistFringePath {
  cellIndex: number; holdIndex: number;
  frames: { time: number; detuning: number; density: number[];
    leftProbability: number; targetFidelity: number;
    norm: number; energy: number; accumulatedWork: number }[];
  diagnostics: { maxHalvedStepFidelityDifference: number; maxGridFidelityDifference: number;
    maxHalvedStepLeftDifference: number; maxGridLeftDifference: number };
}
export interface SpatialWellFinalistFringesResult {
  schema: "quantum-spatial-well-finalist-fringes-result/v1";
  runId: string; request: SpatialWellFinalistFringesRequest;
  source: { selectionRunId: string; selectionResultSha256: string;
    atlasRunId: string; atlasResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  model: { preparation: "reprepared-ground"; gridPoints: 241; refinedGridPoints: 481;
    holdFactors: number[]; offsets: { barrierOffset: number; detuningOffset: number }[];
    holdIsScaled: true };
  finalists: { label: "selected" | "previous-winner"; atlasIndex: number;
    cells: { barrierOffset: number; detuningOffset: number; endpoints: FinalistFringeEndpoint[] }[];
    paths: FinalistFringePath[] }[];
  summary: { endpointCount: number; maxSourceReplayDifference: number;
    maxNormError: number; maxWorkResidual: number; maxRefinementDifference: number };
  provenance: { computedAt: string; solver: "bounded-finalist-hold-fringes/v1" };
}
export interface SpatialWellFinalistFringesSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellFinalistFringesBridge {
  runSpatialWellFinalistFringes(request: SpatialWellFinalistFringesRequest): Promise<SpatialWellFinalistFringesResult>;
  listSpatialWellFinalistFringesRuns(): Promise<SpatialWellFinalistFringesSummary[]>;
  getSpatialWellFinalistFringesRun(runId: string): Promise<SpatialWellFinalistFringesResult>;
  openSpatialWellFringePlaybackInMath3D(runId: string, expectedResultHash: string, pathIndex: number): Promise<string | null>;
  exportSpatialWellFringePlayback(runId: string, expectedResultHash: string, pathIndex: number): Promise<string | null>;
}
export function assertSpatialWellFinalistFringesRequest(value: unknown): asserts value is SpatialWellFinalistFringesRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid finalist fringe request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-finalist-fringes-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded finalist fringe request");
}
export function spatialWellFinalistFringesRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellFinalistFringesRequest {
  const request: SpatialWellFinalistFringesRequest = {
    schema: "quantum-spatial-well-finalist-fringes-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellFinalistFringesRequest(request);
  return request;
}
