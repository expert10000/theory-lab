import Ajv from "ajv";
import resultSchema from "./schemas/quantum-bose-chain-measurement-result.v1.json";

export interface BoseChainMeasurementRequest {
  sourceRunId: string; sourceResultSha256: string; sampleIndex: number;
  seed: number; shotCount: number;
}
export interface BoseChainMeasurementResult {
  schema: "quantum-bose-chain-measurement-result/v1"; runId: string;
  source: { runId: string; resultSha256: string; sampleIndex: number; time: number };
  model: { sites: number; particles: 2; readout: "ideal-number-and-parity" };
  seed: number; shotCount: number;
  outcomes: { occupations: number[]; parity: number[]; probability: number }[];
  parityOutcomes: { parity: number[]; probability: number }[];
  expectedOccupation: number[]; expectedParity: number[];
  shots: number[]; computedAt: string;
}
export interface BoseChainMeasurementSummary {
  runId: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
  sampleIndex: number; time: number; sites: number; shotCount: number; computedAt: string;
}
export interface BoseChainMeasurementBridge {
  runBoseChainMeasurement(request: BoseChainMeasurementRequest): Promise<BoseChainMeasurementResult>;
  listBoseChainMeasurements(): Promise<BoseChainMeasurementSummary[]>;
  getBoseChainMeasurement(runId: string): Promise<BoseChainMeasurementResult>;
}
const ajv = new Ajv({ strict: true, allErrors: true });
export const isBoseChainMeasurementResult = ajv.compile<BoseChainMeasurementResult>(resultSchema);
export function isBoseChainMeasurementRequest(value: unknown): value is BoseChainMeasurementRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 5 &&
    typeof row.sourceRunId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.sourceRunId) &&
    typeof row.sourceResultSha256 === "string" && /^[a-f0-9]{64}$/.test(row.sourceResultSha256) &&
    Number.isInteger(row.sampleIndex) && (row.sampleIndex as number) >= 0 && (row.sampleIndex as number) <= 60 &&
    Number.isInteger(row.seed) && (row.seed as number) >= 0 && (row.seed as number) <= 4294967295 &&
    Number.isInteger(row.shotCount) && (row.shotCount as number) >= 16 && (row.shotCount as number) <= 256;
}
