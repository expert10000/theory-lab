import type { AtlasFamily } from "./spatial-well-control-atlas";
export const HELDOUT_BARRIER_OFFSETS = [-.015, .015] as const;
export const HELDOUT_DETUNING_OFFSETS = [-.075, .075] as const;
export interface SpatialWellRobustSelectionRequest {
  schema: "quantum-spatial-well-robust-selection-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface RobustSelectionFrame {
  time: number; detuning: number; density: number[]; leftProbability: number;
  targetFidelity: number; overlapPhase: number | null;
  norm: number; energy: number; accumulatedWork: number;
}
export interface RobustSelectionEvaluation {
  label: "selected" | "previous-winner"; atlasIndex: number; family: AtlasFamily;
  cells: { barrierOffset: -.015 | .015; detuningOffset: -.075 | .075;
    fixed: { fidelity: number; leftProbability: number; leakage: number };
    reprepared: { fidelity: number; leftProbability: number; leakage: number };
    diagnostics: { maxNormError: number; maxWorkResidual: number;
      halvedStepFidelityDifference: number; gridFidelityDifference: number } }[];
  worstRepreparedFidelity: number; meanRepreparedFidelity: number;
  representativeCellIndex: number; frames: RobustSelectionFrame[];
}
export interface SpatialWellRobustSelectionResult {
  schema: "quantum-spatial-well-robust-selection-result/v1";
  runId: string; request: SpatialWellRobustSelectionRequest;
  source: { timingRunId: string; timingResultSha256: string;
    shortlistRunId: string; shortlistResultSha256: string;
    atlasRunId: string; atlasResultSha256: string;
    pulseRunId: string; pulseResultSha256: string;
    shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string;
    barrierRunId: string; barrierResultSha256: string };
  rule: { minimumWorstRepreparedFidelity: .8; maximumWorstRepreparedLeakage: .3;
    maximumNominalDuration: 120; objective: "maximize-worst-reprepared-fidelity";
    tieBreak: "shorter-then-atlas-index"; trainingCells: 9; heldoutCells: 4 };
  ranking: { atlasIndex: number; worstFidelity: number; worstLeakage: number;
    nominalDuration: number; qualifies: boolean }[];
  selectedAtlasIndex: number | null; previousWinnerAtlasIndex: number;
  evaluations: RobustSelectionEvaluation[];
  summary: { qualifyingCount: number; maxNormError: number; maxWorkResidual: number;
    maxRefinementDifference: number; selectedWorstHeldoutFidelity: number | null;
    previousWinnerWorstHeldoutFidelity: number };
  provenance: { computedAt: string; solver: "bounded-heldout-minimax/v1" };
}
export interface SpatialWellRobustSelectionSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellRobustSelectionBridge {
  runSpatialWellRobustSelection(request: SpatialWellRobustSelectionRequest): Promise<SpatialWellRobustSelectionResult>;
  listSpatialWellRobustSelectionRuns(): Promise<SpatialWellRobustSelectionSummary[]>;
  getSpatialWellRobustSelectionRun(runId: string): Promise<SpatialWellRobustSelectionResult>;
  openSpatialWellRobustComparisonInMath3D(runId: string, expectedResultHash: string): Promise<string | null>;
  exportSpatialWellRobustComparison(runId: string, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellRobustSelectionRequest(value: unknown): asserts value is SpatialWellRobustSelectionRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid robust-selection request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-robust-selection-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded robust-selection request");
}
export function spatialWellRobustSelectionRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellRobustSelectionRequest {
  const request: SpatialWellRobustSelectionRequest = {
    schema: "quantum-spatial-well-robust-selection-request/v1", sourceRunId, sourceResultSha256 };
  assertSpatialWellRobustSelectionRequest(request);
  return request;
}
