import Ajv from "ajv";
import jobSchema from "./schemas/quantum-bose-chain-quench-job.v1.json";
import resultSchema from "./schemas/quantum-bose-chain-quench-result.v1.json";
import type { ScenePayload } from "../quantum-scene";

export interface BoseChainQuenchRequest {
  sourceRunId: string; sourceResultSha256: string;
  targetRatio: number; duration: number; samples: number;
}
export interface BoseChainQuenchJob {
  schema: "quantum-bose-chain-quench-job/v1"; jobId: string; engine: "native";
  source: { runId: string; resultSha256: string };
  model: { type: "bose_hubbard_chain_quench"; parameters: {
    sites: number; particles: 2; initialRatio: number; targetRatio: number;
    hopping: 1; boundary: "open" } };
  grid: { duration: number; samples: number; timeUnits: "hbar/J" };
  initial: { groundEnergyJ: number; gapJ: number; amplitudes: number[] };
}
export interface BoseChainQuenchRow {
  index: number; time: number; amplitudesRe: number[]; amplitudesIm: number[];
  occupation: number[]; coherenceRe: number[]; coherenceIm: number[];
  connectedDensity: number[]; norm: number; energyJ: number;
}
export interface BoseChainQuenchResult {
  schema: "quantum-bose-chain-quench-result/v1"; jobId: string; runId: string;
  status: "completed"; source: BoseChainQuenchJob["source"];
  model: BoseChainQuenchJob["model"]; grid: BoseChainQuenchJob["grid"];
  basis: { occupations: number[][]; ordering: "lexicographic occupations ascending" };
  rows: BoseChainQuenchRow[];
  diagnostics: { postQuenchEnergyJ: number; maximumNormDrift: number; maximumEnergyDriftJ: number };
  provenance: { pythonVersion: string; workerVersion: string; computedAt: string; durationMs: number };
}
export interface BoseChainQuenchSummary {
  runId: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
  sites: number; initialRatio: number; targetRatio: number; duration: number; samples: number;
  computedAt: string;
}
export interface BoseChainQuenchBridge {
  runBoseChainQuench(request: BoseChainQuenchRequest): Promise<BoseChainQuenchResult>;
  listBoseChainQuenches(): Promise<BoseChainQuenchSummary[]>;
  getBoseChainQuench(runId: string): Promise<BoseChainQuenchResult>;
  getBoseChainQuenchScene(runId: string, sampleIndex: number): Promise<ScenePayload>;
  exportBoseChainQuenchScene(runId: string, sampleIndex: number, expectedResultHash: string): Promise<string | null>;
  openBoseChainQuenchInMath3D(runId: string, sampleIndex: number, expectedResultHash: string): Promise<string | null>;
}
const ajv = new Ajv({ allErrors: true, strict: true });
export const isBoseChainQuenchJob = ajv.compile<BoseChainQuenchJob>(jobSchema);
export const isBoseChainQuenchResult = ajv.compile<BoseChainQuenchResult>(resultSchema);
export function assertBoseChainQuenchJob(value: unknown): asserts value is BoseChainQuenchJob {
  if (!isBoseChainQuenchJob(value))
    throw new Error(`Invalid Bose–Hubbard quench job: ${ajv.errorsText(isBoseChainQuenchJob.errors)}`);
}
export function isBoseChainQuenchRequest(value: unknown): value is BoseChainQuenchRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 5 &&
    typeof row.sourceRunId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.sourceRunId) &&
    typeof row.sourceResultSha256 === "string" && /^[a-f0-9]{64}$/.test(row.sourceResultSha256) &&
    typeof row.targetRatio === "number" && Number.isFinite(row.targetRatio) && row.targetRatio >= 0 && row.targetRatio <= 20 &&
    typeof row.duration === "number" && Number.isFinite(row.duration) && row.duration > 0 && row.duration <= 10 &&
    typeof row.samples === "number" && Number.isInteger(row.samples) && row.samples >= 21 && row.samples <= 61;
}
