export interface PreparationRequest {seed:number; trajectories:number}
export interface PreparationSource {pdfSha256:string; csvSha256:string}
export interface PreparationArchiveRow {kappaTime:number; exactFidelity:number; trajectoryFidelity:number}
export interface PreparationFrame {kappaTime:number; state:"G"|"E"; amplitudes:number[]; norm:number; targetFidelity:0|1}
export interface PreparationPath {index:number; initialState:"G"|"E"; resetTime:number|null; frames:PreparationFrame[]}
export interface PreparationSample {
  kappaTime:number;
  master:{density:number[];trace:number;purity:number;targetFidelity:number;smallestPrincipalMinor:number;equationResidual:number};
  ensemble:{density:number[];targetFidelity:number;frobeniusError:number};
  archive:PreparationArchiveRow;
}
export interface PreparationResult {
  schema:"quantum-rb87-preparation-result/v1";runId:string;computedAt:string;source:PreparationSource;
  model:{sites:2;particles:2;hoppingJ:1;interactionJ:4;kappaJ:1;
    basis:["|20>","|11>","|02>"];groundEnergyJ:number;excitedEnergyJ:4;
    groundAmplitudes:number[];excitedAmplitudes:number[];initialTargetFidelity:.25;
    initialDensity:"0.25 |G><G| + 0.75 |E><E|";jumpOperator:"sqrt(kappa) |G><E|";
    phaseConvention:"global eigenstate phases removed"};
  seed:number;trajectories:number;paths:PreparationPath[];samples:PreparationSample[];
  uncertainty:{confidence:.999;simultaneousComparisons:21;fidelityBound:number;largestNormalizedDeviation:number};
}
export interface PreparationSummary {runId:string;resultSha256:string;source:PreparationSource;seed:number;trajectories:number;computedAt:string}
export interface PreparationBridge {
  runPreparation(request:PreparationRequest):Promise<PreparationResult>;
  listPreparations():Promise<PreparationSummary[]>;
  getPreparation(runId:string):Promise<PreparationResult>;
}
export function isPreparationRequest(value:unknown):value is PreparationRequest{
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const row=value as Record<string,unknown>;
  return Object.keys(row).length===2&&Number.isInteger(row.seed)&&
    (row.seed as number)>=0&&(row.seed as number)<=0xffffffff&&
    Number.isInteger(row.trajectories)&&(row.trajectories as number)>=128&&
    (row.trajectories as number)<=3000;
}
