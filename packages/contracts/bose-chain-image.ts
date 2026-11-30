export interface BoseChainImageRequest {
  trajectoryRunId: string; trajectoryResultSha256: string; sampleIndices: number[];
  seed: number; signal: number; background: number; sigma: number;
}
export interface ChainImageShot {
  trajectoryIndex: number; particles: 0 | 1 | 2; fockIndex: number;
  latentOccupation: number[]; numberPixels: number[]; parityPixels: number[];
  numberPosterior: number[]; parityPosterior: number[];
  numberSiteMeans: number[]; paritySiteMeans: number[];
}
export interface ChainImageProfile {
  numberEmpty: number[]; parityEmpty: number[];
  numberMean: number[]; parityMean: number[];
}
export interface ChainImageFrame {
  sampleIndex: number; time: number; shots: ChainImageShot[];
  predicted: ChainImageProfile; observed: ChainImageProfile;
}
export interface BoseChainImageResult {
  schema: "quantum-bose-chain-image-result/v1"; runId: string;
  source: { trajectoryRunId: string; trajectoryResultSha256: string;
    quenchRunId: string; quenchResultSha256: string };
  response: { type: "frozen-occupation-pixel-strip/v1";
    pixels: 9; siteCenters: [2,4,6]; sigma: number; signal: number; background: number;
    numberMean: "background + signal * sum_i n_i K(pixel,i)";
    parityMean: "background + signal * sum_i (n_i mod 2) K(pixel,i)";
    kernel: number[][]; countCap: 48 };
  seed: number; samples: ChainImageFrame[];
  uncertainty: { confidence: 0.999; comparisons: number; zeroFractionBound: number;
    largestNormalizedDeviation: number };
  computedAt: string;
}
export interface BoseChainImageSummary {
  runId: string; resultSha256: string; trajectoryRunId: string; trajectoryResultSha256: string;
  sampleIndices: number[]; seed: number; signal: number; background: number; sigma: number;
  shotCountPerSample: number; computedAt: string;
}
export interface BoseChainImageBridge {
  runBoseChainImage(request: BoseChainImageRequest): Promise<BoseChainImageResult>;
  listBoseChainImages(): Promise<BoseChainImageSummary[]>;
  getBoseChainImage(runId: string): Promise<BoseChainImageResult>;
}
export function isBoseChainImageRequest(value: unknown): value is BoseChainImageRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row=value as Record<string,unknown>,indices=row.sampleIndices;
  return Object.keys(row).length===7 &&
    typeof row.trajectoryRunId==="string" && /^[A-Za-z0-9_-]{1,100}$/.test(row.trajectoryRunId) &&
    typeof row.trajectoryResultSha256==="string" && /^[a-f0-9]{64}$/.test(row.trajectoryResultSha256) &&
    Array.isArray(indices) && indices.length>=1 && indices.length<=5 &&
    indices.every((n:unknown,i:number)=>Number.isInteger(n)&&(n as number)>=0&&(n as number)<=20&&
      (i===0||(n as number)>indices[i-1])) &&
    Number.isInteger(row.seed) && (row.seed as number)>=0 && (row.seed as number)<=0xffffffff &&
    typeof row.signal==="number" && Number.isFinite(row.signal) && row.signal>=0 && row.signal<=8 &&
    typeof row.background==="number" && Number.isFinite(row.background) && row.background>=0 && row.background<=1 &&
    typeof row.sigma==="number" && Number.isFinite(row.sigma) && row.sigma>=.35 && row.sigma<=1.5;
}
