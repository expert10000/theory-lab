export interface BoseChainPhotonProxyRequest {
  trajectoryRunId: string; trajectoryResultSha256: string; sampleIndices: number[];
  seed: number; signal: number; background: number;
}
export interface PhotonProxyShot {
  trajectoryIndex: number; particles: 0 | 1 | 2; fockIndex: number;
  latentOccupation: number[]; numberCounts: number[]; parityCounts: number[];
  numberPosterior: number[]; parityPosterior: number[];
  numberSiteMeans: number[]; paritySiteMeans: number[];
}
export interface PhotonProxyDistribution { number: number[][]; parity: number[][] }
export interface PhotonProxyFrame {
  sampleIndex: number; time: number; shots: PhotonProxyShot[];
  predicted: PhotonProxyDistribution; frequencies: PhotonProxyDistribution;
}
export interface BoseChainPhotonProxyResult {
  schema: "quantum-bose-chain-photon-proxy-result/v1"; runId: string;
  source: { trajectoryRunId: string; trajectoryResultSha256: string;
    quenchRunId: string; quenchResultSha256: string };
  response: { type: "frozen-occupation-photon-proxy/v1"; signal: number; background: number;
    numberMean: "background + signal * n";
    parityMean: "background + signal * (n mod 2)";
    countCap: 48; countBins: string[] };
  seed: number; samples: PhotonProxyFrame[];
  uncertainty: { confidence: 0.999; comparisons: number; probabilityBound: number;
    largestNormalizedDeviation: number };
  computedAt: string;
}
export interface BoseChainPhotonProxySummary {
  runId: string; resultSha256: string; trajectoryRunId: string; trajectoryResultSha256: string;
  sampleIndices: number[]; seed: number; signal: number; background: number;
  shotCountPerSample: number; computedAt: string;
}
export interface BoseChainPhotonProxyBridge {
  runBoseChainPhotonProxy(request: BoseChainPhotonProxyRequest): Promise<BoseChainPhotonProxyResult>;
  listBoseChainPhotonProxies(): Promise<BoseChainPhotonProxySummary[]>;
  getBoseChainPhotonProxy(runId: string): Promise<BoseChainPhotonProxyResult>;
}
export function isBoseChainPhotonProxyRequest(value: unknown): value is BoseChainPhotonProxyRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>, indices = row.sampleIndices;
  return Object.keys(row).length === 6 &&
    typeof row.trajectoryRunId === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.trajectoryRunId) &&
    typeof row.trajectoryResultSha256 === "string" && /^[a-f0-9]{64}$/.test(row.trajectoryResultSha256) &&
    Array.isArray(indices) && indices.length >= 1 && indices.length <= 5 &&
    indices.every((n: unknown, i: number) => Number.isInteger(n) && (n as number) >= 0 &&
      (n as number) <= 20 && (i === 0 || (n as number) > indices[i-1])) &&
    Number.isInteger(row.seed) && (row.seed as number) >= 0 && (row.seed as number) <= 0xffffffff &&
    typeof row.signal === "number" && Number.isFinite(row.signal) && row.signal >= 0 && row.signal <= 8 &&
    typeof row.background === "number" && Number.isFinite(row.background) && row.background >= 0 && row.background <= 2;
}
