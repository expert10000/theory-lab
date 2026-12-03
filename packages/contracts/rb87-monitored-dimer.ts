export interface MonitoredDimerRequest { seed: number; trajectoriesPerStrength: number }
export interface MonitoredDimerSource { pdfSha256: string; csvSha256: string }
export interface MonitoredDimerArchiveRow {
  gamma: number; time: number; p11Exact: number; p11Mc: number;
  masterPurity: number; meanTrajectoryEntropy: number;
}
export interface MonitoredDimerFrame {
  time: number; amplitudesRe: number[]; amplitudesIm: number[];
  norm: number; p11: number; modeEntropy: number;
}
export interface MonitoredDimerPath {
  index: number; jumps: { time: number; site: 0 | 1 }[]; frames: MonitoredDimerFrame[];
}
export interface MonitoredDimerSample {
  time: number;
  master: { densityRe: number[]; densityIm: number[]; trace: number; p11: number;
    purity: number; smallestPrincipalMinor: number };
  ensemble: { densityRe: number[]; densityIm: number[]; p11: number;
    meanModeEntropy: number; frobeniusError: number };
  archive: MonitoredDimerArchiveRow;
}
export interface MonitoredDimerStrength {
  gamma: 0 | 0.5 | 2; samples: MonitoredDimerSample[]; paths: MonitoredDimerPath[];
}
export interface MonitoredDimerResult {
  schema: "quantum-rb87-monitored-dimer-result/v1"; runId: string;
  source: MonitoredDimerSource;
  model: { sites: 2; particles: 2; hoppingJ: 1; interactionJ: 4;
    initialAmplitudes: number[]; jumpOperators: "sqrt(gamma) n_i";
    timeUnits: "hbar/J"; trajectoryStep: 0.005 };
  seed: number; trajectoriesPerStrength: number;
  strengths: [MonitoredDimerStrength, MonitoredDimerStrength, MonitoredDimerStrength];
  uncertainty: { confidence: 0.999; simultaneousComparisons: number;
    p11Bound: number; densityElementBound: number; entropyBound: number;
    largestNormalizedDeviation: number };
  computedAt: string;
}
export interface MonitoredDimerSummary {
  runId: string; resultSha256: string; source: MonitoredDimerSource;
  seed: number; trajectoriesPerStrength: number; computedAt: string;
}
export interface MonitoredDimerBridge {
  runMonitoredDimer(request: MonitoredDimerRequest): Promise<MonitoredDimerResult>;
  listMonitoredDimers(): Promise<MonitoredDimerSummary[]>;
  getMonitoredDimer(runId: string): Promise<MonitoredDimerResult>;
}
export function isMonitoredDimerRequest(value: unknown): value is MonitoredDimerRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === 2 && Number.isInteger(row.seed) &&
    (row.seed as number) >= 0 && (row.seed as number) <= 0xffffffff &&
    Number.isInteger(row.trajectoriesPerStrength) &&
    (row.trajectoriesPerStrength as number) >= 128 && (row.trajectoriesPerStrength as number) <= 1200;
}
