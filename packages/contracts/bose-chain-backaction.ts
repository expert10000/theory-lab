import type { BoseChainEntanglementCut } from "./bose-chain-entanglement";

export interface BoseChainBackactionRequest {
  sourceRunId: string;
  sourceResultSha256: string;
  entanglementRunId: string;
  entanglementResultSha256: string;
  sampleIndex: number;
  siteIndex: number;
}
export interface BoseChainBackactionState {
  amplitudesRe: number[];
  amplitudesIm: number[];
  occupation: number[];
  cuts: BoseChainEntanglementCut[];
}
export interface BoseChainBackactionOutcome {
  outcome: "0" | "1" | "2" | "even" | "odd";
  probability: number;
  state: BoseChainBackactionState | null;
}
export interface BoseChainBackactionChannel {
  channel: "number" | "parity";
  outcomes: BoseChainBackactionOutcome[];
  diagnostics: { probabilitySum: number; maximumConditionalNormError: number; maximumEnsembleError: number };
}
export interface BoseChainBackactionResult {
  schema: "quantum-bose-chain-backaction-result/v1";
  runId: string;
  source: BoseChainBackactionRequest;
  model: { sites: 4; particles: 2; boundary: "open"; measurement: "ideal single-site projective" };
  time: number;
  basis: number[][];
  before: BoseChainBackactionState;
  channels: [BoseChainBackactionChannel, BoseChainBackactionChannel];
  computedAt: string;
}
export interface BoseChainBackactionSummary {
  runId: string;
  resultSha256: string;
  sourceRunId: string;
  sourceResultSha256: string;
  entanglementRunId: string;
  entanglementResultSha256: string;
  sampleIndex: number;
  siteIndex: number;
  computedAt: string;
}
export interface BoseChainBackactionBridge {
  runBoseChainBackaction(request: BoseChainBackactionRequest): Promise<BoseChainBackactionResult>;
  listBoseChainBackactions(): Promise<BoseChainBackactionSummary[]>;
  getBoseChainBackaction(runId: string): Promise<BoseChainBackactionResult>;
}
export function isBoseChainBackactionRequest(value: unknown): value is BoseChainBackactionRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const id = (v: unknown) => typeof v === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(v);
  const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  return Object.keys(row).length === 6 && id(row.sourceRunId) && hash(row.sourceResultSha256) &&
    id(row.entanglementRunId) && hash(row.entanglementResultSha256) &&
    Number.isInteger(row.sampleIndex) && (row.sampleIndex as number) >= 0 && (row.sampleIndex as number) <= 60 &&
    Number.isInteger(row.siteIndex) && (row.siteIndex as number) >= 0 && (row.siteIndex as number) < 4;
}
