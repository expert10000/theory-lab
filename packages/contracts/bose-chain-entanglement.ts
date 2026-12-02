import type { BoseChainQuenchResult } from "./bose-chain-quench";

export interface BoseChainEntanglementRequest {
  sourceRunId: string;
  sourceResultSha256: string;
}
export interface BoseChainEntanglementSector {
  particlesLeft: number;
  probability: number;
  spectrum: number[];
}
export interface BoseChainEntanglementCut {
  afterSite: number;
  sectors: BoseChainEntanglementSector[];
  entropy: number;
  numberEntropy: number;
  configurationEntropy: number;
}
export interface BoseChainEntanglementFrame {
  sampleIndex: number;
  time: number;
  cuts: BoseChainEntanglementCut[];
}
export interface BoseChainEntanglementResult {
  schema: "quantum-bose-chain-entanglement-result/v1";
  runId: string;
  source: BoseChainEntanglementRequest;
  model: { sites: 4; particles: 2; boundary: "open"; entropyUnits: "nats"; partition: "spatial modes" };
  frames: BoseChainEntanglementFrame[];
  computedAt: string;
}
export interface BoseChainEntanglementSummary {
  runId: string;
  resultSha256: string;
  sourceRunId: string;
  sourceResultSha256: string;
  samples: number;
  computedAt: string;
}
export interface BoseChainEntanglementBridge {
  runBoseChainEntanglement(request: BoseChainEntanglementRequest): Promise<BoseChainEntanglementResult>;
  listBoseChainEntanglements(): Promise<BoseChainEntanglementSummary[]>;
  getBoseChainEntanglement(runId: string): Promise<BoseChainEntanglementResult>;
}
export function isBoseChainEntanglementRequest(value: unknown): value is BoseChainEntanglementRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 2 &&
    typeof row.sourceRunId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.sourceRunId) &&
    typeof row.sourceResultSha256 === "string" && /^[a-f0-9]{64}$/.test(row.sourceResultSha256);
}
export function isBoseChainEntanglementSource(source: BoseChainQuenchResult): boolean {
  return source.model.parameters.sites === 4 && source.model.parameters.particles === 2 &&
    source.model.parameters.boundary === "open";
}
