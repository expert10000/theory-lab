export interface BoseChainObservationRequest {
  trajectoryRunId: string; trajectoryResultSha256: string; sampleIndices: number[];
  seed: number; efficiency: number; falsePositive: number;
}
export interface ObservationShot {
  trajectoryIndex: number; particles: 0 | 1 | 2; fockIndex: number;
  idealNumber: number[]; idealParity: number[];
  observedNumber: number[]; observedParity: number[];
}
export interface OutcomeDistribution {
  idealNumber: number[][]; idealParity: number[][];
  observedNumber: number[][]; observedParity: number[][];
}
export interface ObservationFrame {
  sampleIndex: number; time: number; shots: ObservationShot[];
  predicted: OutcomeDistribution; frequencies: OutcomeDistribution;
}
export interface BoseChainObservationResult {
  schema: "quantum-bose-chain-observation-result/v1"; runId: string;
  source: { trajectoryRunId: string; trajectoryResultSha256: string;
    quenchRunId: string; quenchResultSha256: string };
  response: { type: "bounded-site-response/v1"; efficiency: number; falsePositive: number;
    numberRule: "independent atom detection plus one false count, saturated at two";
    parityRule: "one bit reported with efficiency for odd and false-positive rate for even" };
  seed: number; samples: ObservationFrame[];
  uncertainty: { confidence: 0.999; comparisons: number; probabilityBound: number;
    largestNormalizedDeviation: number };
  computedAt: string;
}
export interface BoseChainObservationSummary {
  runId: string; resultSha256: string; trajectoryRunId: string; trajectoryResultSha256: string;
  sampleIndices: number[]; seed: number; efficiency: number; falsePositive: number;
  shotCountPerSample: number; computedAt: string;
}
export interface BoseChainObservationBridge {
  runBoseChainObservations(request: BoseChainObservationRequest): Promise<BoseChainObservationResult>;
  listBoseChainObservations(): Promise<BoseChainObservationSummary[]>;
  getBoseChainObservations(runId: string): Promise<BoseChainObservationResult>;
}
export function isBoseChainObservationRequest(value: unknown): value is BoseChainObservationRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const indices = row.sampleIndices;
  return Object.keys(row).length === 6 &&
    typeof row.trajectoryRunId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.trajectoryRunId) &&
    typeof row.trajectoryResultSha256 === "string" && /^[a-f0-9]{64}$/.test(row.trajectoryResultSha256) &&
    Array.isArray(indices) && indices.length >= 1 && indices.length <= 5 &&
    indices.every((n: unknown, i: number) => Number.isInteger(n) && (n as number) >= 0 &&
      (n as number) <= 20 && (i === 0 || (n as number) > indices[i-1])) &&
    Number.isInteger(row.seed) && (row.seed as number) >= 0 && (row.seed as number) <= 0xffffffff &&
    typeof row.efficiency === "number" && Number.isFinite(row.efficiency) && row.efficiency >= 0 && row.efficiency <= 1 &&
    typeof row.falsePositive === "number" && Number.isFinite(row.falsePositive) && row.falsePositive >= 0 && row.falsePositive <= .2;
}
