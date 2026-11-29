import Ajv from "ajv";
import jobSchema from "./schemas/quantum-bose-chain-job.v1.json";
import resultSchema from "./schemas/quantum-bose-chain-result.v1.json";
import type { ScenePayload } from "../quantum-scene";

export interface BoseChainModel {
  type: "bose_hubbard_chain";
  parameters: { sites: number; particles: number; interactionRatio: number; hopping: 1; boundary: "open" };
}
export interface BoseChainJob {
  schema: "quantum-bose-chain-job/v1"; jobId: string; engine: "native"; model: BoseChainModel;
}
export interface BoseChainState {
  index: number; amplitudes: number[]; occupation: number[]; oneBody: number[][];
  connectedDensity: number[][]; residual: number; normalizationError: number;
}
export interface BoseChainResult {
  schema: "quantum-bose-chain-result/v1"; jobId: string; runId: string;
  status: "completed"; model: BoseChainModel;
  engine: { name: "native"; version: string };
  basis: { occupations: number[][]; ordering: "lexicographic occupations ascending" };
  spectrum: { energies: number[]; gap: number; energyUnits: "J" };
  states: BoseChainState[];
  units: { occupation: "bosons per site"; oneBody: "bosons"; connectedDensity: "bosons^2" };
  provenance: { pythonVersion: string; workerVersion: string; computedAt: string; durationMs: number };
}
export interface BoseChainRunSummary {
  runId: string; computedAt: string; sites: number; particles: number;
  interactionRatio: number; resultSha256: string;
}
export interface BoseChainBridge {
  runBoseChain(job: BoseChainJob): Promise<BoseChainResult>;
  listBoseChainRuns(): Promise<BoseChainRunSummary[]>;
  getBoseChainRun(runId: string): Promise<BoseChainResult>;
  getBoseChainScene(runId: string, stateIndex: number): Promise<ScenePayload>;
  exportBoseChainScene(runId: string, stateIndex: number, expectedResultHash: string): Promise<string | null>;
  openBoseChainInMath3D(runId: string, stateIndex: number, expectedResultHash: string): Promise<string | null>;
}
const ajv = new Ajv({ allErrors: true, strict: true });
export const isBoseChainJob = ajv.compile<BoseChainJob>(jobSchema);
export const isBoseChainResult = ajv.compile<BoseChainResult>(resultSchema);
export function assertBoseChainJob(value: unknown): asserts value is BoseChainJob {
  if (!isBoseChainJob(value)) throw new Error(`Invalid Bose–Hubbard chain job: ${ajv.errorsText(isBoseChainJob.errors)}`);
}
