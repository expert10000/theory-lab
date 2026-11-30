import Ajv from "ajv";
import jobSchema from "./schemas/quantum-bose-chain-open-job.v1.json";
import resultSchema from "./schemas/quantum-bose-chain-open-result.v1.json";
import type { BoseChainQuenchResult } from "./bose-chain-quench";

export interface BoseChainOpenRequest {
  sourceRunId: string; sourceResultSha256: string; sampleIndex: number;
  channel: "dephasing" | "loss"; rate: number; duration: number;
}
export interface BoseChainOpenJob {
  schema: "quantum-bose-chain-open-job/v1"; jobId: string; engine: "native";
  source: { runId: string; resultSha256: string; sampleIndex: number; time: number };
  model: { type: "bose_hubbard_chain_open"; parameters: {
    sites: number; initialParticles: 2; interactionRatio: number; hopping: 1;
    boundary: "open"; channel: "dephasing" | "loss"; rate: number } };
  grid: { duration: number; samples: 21; timeUnits: "hbar/J" };
  initial: { amplitudesRe: number[]; amplitudesIm: number[] };
}
export interface BoseChainOpenRow {
  index: number; time: number; densityRe: number[]; densityIm: number[];
  occupation: number[]; coherenceRe: number[]; coherenceIm: number[];
  connectedDensity: number[]; sectorWeights: number[]; parityProbabilities: number[];
  trace: number; purity: number;
}
export interface BoseChainOpenResult {
  schema: "quantum-bose-chain-open-result/v1"; jobId: string; runId: string;
  status: "completed"; source: BoseChainOpenJob["source"];
  model: BoseChainOpenJob["model"]; grid: BoseChainOpenJob["grid"];
  basis: { occupations: number[][]; ordering: "particle number ascending, then lexicographic occupations ascending" };
  parityPatterns: number[][]; rows: BoseChainOpenRow[];
  diagnostics: { maximumTraceError: number; maximumHermiticityError: number; minimumEigenvalue: number };
  provenance: { pythonVersion: string; workerVersion: string; computedAt: string; durationMs: number };
}
export interface BoseChainOpenSummary {
  runId: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
  sampleIndex: number; sites: number; channel: "dephasing" | "loss"; rate: number;
  duration: number; computedAt: string;
}
export interface BoseChainOpenBridge {
  runBoseChainOpen(request: BoseChainOpenRequest): Promise<BoseChainOpenResult>;
  listBoseChainOpenRuns(): Promise<BoseChainOpenSummary[]>;
  getBoseChainOpenRun(runId: string): Promise<BoseChainOpenResult>;
}
const ajv = new Ajv({ strict: true, allErrors: true });
export const isBoseChainOpenJob = ajv.compile<BoseChainOpenJob>(jobSchema);
export const isBoseChainOpenResult = ajv.compile<BoseChainOpenResult>(resultSchema);
export function assertBoseChainOpenJob(value: unknown): asserts value is BoseChainOpenJob {
  if (!isBoseChainOpenJob(value)) throw new Error(`Invalid bounded open-chain job: ${ajv.errorsText(isBoseChainOpenJob.errors)}`);
}
export function isBoseChainOpenRequest(value: unknown): value is BoseChainOpenRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 6 &&
    typeof row.sourceRunId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.sourceRunId) &&
    typeof row.sourceResultSha256 === "string" && /^[a-f0-9]{64}$/.test(row.sourceResultSha256) &&
    Number.isInteger(row.sampleIndex) && (row.sampleIndex as number) >= 0 && (row.sampleIndex as number) <= 60 &&
    (row.channel === "dephasing" || row.channel === "loss") &&
    typeof row.rate === "number" && Number.isFinite(row.rate) && row.rate >= 0 && row.rate <= 1 &&
    typeof row.duration === "number" && Number.isFinite(row.duration) && row.duration > 0 && row.duration <= 5;
}
export function boseChainOpenJob(source: BoseChainQuenchResult, resultSha256: string,
  request: BoseChainOpenRequest, jobId: string): BoseChainOpenJob {
  if (source.runId !== request.sourceRunId || resultSha256 !== request.sourceResultSha256 ||
      request.sampleIndex >= source.rows.length) throw new Error("Open-chain source changed or frame is absent");
  const frame = source.rows[request.sampleIndex];
  return { schema: "quantum-bose-chain-open-job/v1", jobId, engine: "native",
    source: { runId: source.runId, resultSha256, sampleIndex: request.sampleIndex, time: frame.time },
    model: { type: "bose_hubbard_chain_open", parameters: {
      sites: source.model.parameters.sites, initialParticles: 2,
      interactionRatio: source.model.parameters.targetRatio, hopping: 1,
      boundary: "open", channel: request.channel, rate: request.rate } },
    grid: { duration: request.duration, samples: 21, timeUnits: "hbar/J" },
    initial: { amplitudesRe: [...frame.amplitudesRe], amplitudesIm: [...frame.amplitudesIm] } };
}
