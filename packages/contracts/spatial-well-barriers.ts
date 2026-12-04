import type { SpatialDoubleWellResult, SpatialWellSample } from "./spatial-double-well";

export const SPATIAL_WELL_BARRIERS = [0.2, 0.3, 0.45, 0.65] as const;
export type SpatialWellBarrier = typeof SPATIAL_WELL_BARRIERS[number];

export interface SpatialWellBarrierJob {
  schema: "quantum-spatial-well-barriers-job/v1";
  jobId: string;
  operation: "spatial_well_barriers";
  model: { type: "spatial_well_barriers"; parameters: { maxDetuning: number; samples: 5 | 9 } };
}
export interface SpatialWellBarrierSample extends SpatialWellSample {
  thirdLevelSeparation: number;
  convergence: { gridEnergyDifference: number; boxEnergyDifference: number };
}
export interface SpatialWellBarrierRow {
  stiffness: SpatialWellBarrier;
  barrierHeightAtZero: number;
  tunnelGap: number;
  thirdLevelSeparationAtZero: number;
  samples: SpatialWellBarrierSample[];
}
export interface SpatialWellBarrierResult {
  schema: "quantum-spatial-well-barriers-result/v1";
  jobId: string; runId: string; operation: "spatial_well_barriers";
  model: SpatialWellBarrierJob["model"];
  source: SpatialDoubleWellResult["source"];
  grid: SpatialDoubleWellResult["grid"];
  units: SpatialDoubleWellResult["units"];
  barriers: SpatialWellBarrierRow[];
  provenance: { computedAt: string; solver: "tridiagonal-sturm-inverse-iteration/v1" };
}
export interface SpatialWellBarrierSummary {
  runId: string; computedAt: string; maxDetuning: number; samples: number;
  resultSha256: string;
}
export interface SpatialWellBarrierBridge {
  runSpatialWellBarriers(job: SpatialWellBarrierJob): Promise<SpatialWellBarrierResult>;
  listSpatialWellBarrierRuns(): Promise<SpatialWellBarrierSummary[]>;
  getSpatialWellBarrierRun(runId: string): Promise<SpatialWellBarrierResult>;
  openSpatialWellBarrierPlaybackInMath3D(runId: string, barrierIndex: number, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellBarrierJob(value: unknown): asserts value is SpatialWellBarrierJob {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid barrier job");
  const job = value as Record<string, unknown>, model = job.model as Record<string, unknown> | undefined;
  const parameters = model?.parameters as Record<string, unknown> | undefined;
  if (Object.keys(job).sort().join() !== "jobId,model,operation,schema" ||
      job.schema !== "quantum-spatial-well-barriers-job/v1" || job.operation !== "spatial_well_barriers" ||
      typeof job.jobId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(job.jobId) ||
      !model || Object.keys(model).sort().join() !== "parameters,type" || model.type !== "spatial_well_barriers" ||
      !parameters || Object.keys(parameters).sort().join() !== "maxDetuning,samples" ||
      typeof parameters.maxDetuning !== "number" || !Number.isFinite(parameters.maxDetuning) ||
      parameters.maxDetuning < .4 || parameters.maxDetuning > 3 ||
      (parameters.samples !== 5 && parameters.samples !== 9))
    throw new Error("Invalid or unbounded barrier job");
}
export function spatialWellBarrierJob(jobId: string, maxDetuning = 2, samples: 5 | 9 = 5): SpatialWellBarrierJob {
  const job: SpatialWellBarrierJob = { schema: "quantum-spatial-well-barriers-job/v1", jobId,
    operation: "spatial_well_barriers", model: { type: "spatial_well_barriers", parameters: { maxDetuning, samples } } };
  assertSpatialWellBarrierJob(job);
  return job;
}
