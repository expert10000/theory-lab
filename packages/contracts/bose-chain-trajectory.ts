import type { BoseChainOpenResult } from "./bose-chain-open";
import type { BoseChainQuenchResult } from "./bose-chain-quench";

export interface BoseChainTrajectoryRequest {
  sourceRunId: string; sourceResultSha256: string; sampleIndex: number;
  baselineRunId: string; baselineResultSha256: string;
  seed: number; trajectoryCount: number;
}
export interface ConditionalState {
  particles: 0 | 1 | 2; amplitudesRe: number[]; amplitudesIm: number[];
}
export interface TrajectorySample extends ConditionalState {
  index: number; time: number; occupation: number[];
}
export interface TrajectoryJump extends ConditionalState {
  time: number; site: number; particlesBefore: 1 | 2;
}
export interface SavedTrajectory {
  index: number; jumps: TrajectoryJump[]; samples: TrajectorySample[];
}
export interface TrajectoryEnsembleRow {
  index: number; time: number; occupation: number[]; sectorWeights: number[];
  noJumpFraction: number; noJumpTheory: number;
}
export interface BoseChainTrajectoryResult {
  schema: "quantum-bose-chain-trajectory-result/v1"; runId: string;
  source: { runId: string; resultSha256: string; sampleIndex: number; time: number };
  baseline: { runId: string; resultSha256: string };
  model: { sites: 3; initialParticles: 2; interactionRatio: number; rate: number;
    channel: "loss"; jumpOperators: "sqrt(g) b_i" };
  grid: { duration: number; samples: 21; timeUnits: "hbar/J" };
  basisOrdering: "lexicographic occupations ascending within each particle sector";
  seed: number; trajectoryCount: number; trajectories: SavedTrajectory[];
  ensemble: TrajectoryEnsembleRow[];
  uncertainty: { confidence: 0.999; simultaneousComparisons: 147;
    probabilityBound: number; occupationBound: number; largestNormalizedDeviation: number };
  computedAt: string;
}
export interface BoseChainTrajectorySummary {
  runId: string; resultSha256: string; sourceRunId: string; sourceResultSha256: string;
  sampleIndex: number; baselineRunId: string; baselineResultSha256: string;
  seed: number; trajectoryCount: number; rate: number; duration: number; computedAt: string;
}
export interface BoseChainTrajectoryBridge {
  runBoseChainTrajectories(request: BoseChainTrajectoryRequest): Promise<BoseChainTrajectoryResult>;
  listBoseChainTrajectories(): Promise<BoseChainTrajectorySummary[]>;
  getBoseChainTrajectories(runId: string): Promise<BoseChainTrajectoryResult>;
}
const id = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const sha = (value: unknown) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function isBoseChainTrajectoryRequest(value: unknown): value is BoseChainTrajectoryRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 7 && id(row.sourceRunId) && sha(row.sourceResultSha256) &&
    Number.isInteger(row.sampleIndex) && (row.sampleIndex as number) >= 0 && (row.sampleIndex as number) <= 60 &&
    id(row.baselineRunId) && sha(row.baselineResultSha256) &&
    Number.isInteger(row.seed) && (row.seed as number) >= 0 && (row.seed as number) <= 0xffffffff &&
    Number.isInteger(row.trajectoryCount) && (row.trajectoryCount as number) >= 128 && (row.trajectoryCount as number) <= 512;
}
export function trajectoryParentsMatch(source: BoseChainQuenchResult, sourceHash: string,
    baseline: BoseChainOpenResult, baselineHash: string, request: BoseChainTrajectoryRequest): boolean {
  const frame = source.rows[request.sampleIndex];
  return !!frame && source.runId === request.sourceRunId && sourceHash === request.sourceResultSha256 &&
    baseline.runId === request.baselineRunId && baselineHash === request.baselineResultSha256 &&
    source.model.parameters.sites === 3 && baseline.model.parameters.sites === 3 &&
    baseline.model.parameters.channel === "loss" && baseline.source.runId === source.runId &&
    baseline.source.resultSha256 === sourceHash && baseline.source.sampleIndex === request.sampleIndex &&
    baseline.source.time === frame.time &&
    baseline.model.parameters.interactionRatio === source.model.parameters.targetRatio &&
    baseline.grid.samples === 21 && baseline.rows.length === 21;
}
