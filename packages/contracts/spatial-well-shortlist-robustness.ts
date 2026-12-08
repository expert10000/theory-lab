import type { AtlasFamily } from "./spatial-well-control-atlas";
export const SHORTLIST_BARRIER_OFFSETS = [-.03, 0, .03] as const;
export const SHORTLIST_DETUNING_OFFSETS = [-.15, 0, .15] as const;
export interface SpatialWellShortlistRobustnessRequest {
  schema: "quantum-spatial-well-shortlist-robustness-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface ShortlistOutcome {
  fidelity: number; leftProbability: number; outsideLowPair: number;
}
export interface ShortlistOffsetCell {
  barrierOffset: -.03 | 0 | .03; detuningOffset: -.15 | 0 | .15;
  fixed: ShortlistOutcome; reprepared: ShortlistOutcome;
  diagnostics: { maxNormError: number; maxWorkResidual: number };
}
export interface ShortlistRobustnessFrame {
  time: number; detuning: number; stage: "forward" | "hold" | "return";
  density: number[]; leftProbability: number; norm: number;
  energy: number; accumulatedWork: number;
}
export interface SpatialWellShortlistRobustnessResult {
  schema: "quantum-spatial-well-shortlist-robustness-result/v1";
  runId: string; request: SpatialWellShortlistRobustnessRequest;
  source: { atlasRunId: string; atlasResultSha256: string;
    pulseRunId: string; pulseResultSha256: string; shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  model: { candidateCount: 6; cellsPerCandidate: 9;
    barrierOffsets: typeof SHORTLIST_BARRIER_OFFSETS;
    detuningOffsets: typeof SHORTLIST_DETUNING_OFFSETS;
    preparationConventions: ["fixed-nominal-ground", "reprepared-perturbed-ground"];
    gridPoints: 241; stiffness: .3 };
  candidates: { atlasIndex: number; family: AtlasFamily; cells: ShortlistOffsetCell[];
    summary: { worstFixedFidelity: number; meanFixedFidelity: number;
      worstRepreparedFidelity: number; meanRepreparedFidelity: number;
      worstFixedCellIndex: number; worstRepreparedCellIndex: number };
    detailed: { cellIndex: number; frames: ShortlistRobustnessFrame[];
      diagnostics: { maxHalvedStepLeftDifference: number; maxGridLeftDifference: number;
        maxHalvedStepFidelityDifference: number; maxGridFidelityDifference: number } } }[];
  summary: { maxCenterReplayDifference: number; maxNormError: number; maxWorkResidual: number;
    bestWorstRepreparedFidelity: number; bestCandidateIndex: number };
  provenance: { computedAt: string; solver: "bounded-six-pulse-offset-test/v1" };
}
export interface SpatialWellShortlistRobustnessSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellShortlistRobustnessBridge {
  runSpatialWellShortlistRobustness(request: SpatialWellShortlistRobustnessRequest): Promise<SpatialWellShortlistRobustnessResult>;
  listSpatialWellShortlistRobustnessRuns(): Promise<SpatialWellShortlistRobustnessSummary[]>;
  getSpatialWellShortlistRobustnessRun(runId: string): Promise<SpatialWellShortlistRobustnessResult>;
  openSpatialWellShortlistRobustnessInMath3D(runId: string, shortlistIndex: number,
    expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellShortlistRobustnessRequest(value: unknown): asserts value is SpatialWellShortlistRobustnessRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid shortlist robustness request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-shortlist-robustness-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded shortlist robustness request");
}
export function spatialWellShortlistRobustnessRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellShortlistRobustnessRequest {
  const request: SpatialWellShortlistRobustnessRequest = {
    schema: "quantum-spatial-well-shortlist-robustness-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellShortlistRobustnessRequest(request);
  return request;
}
