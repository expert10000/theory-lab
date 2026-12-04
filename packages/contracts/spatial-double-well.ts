export interface SpatialDoubleWellJob {
  schema: "quantum-spatial-double-well-job/v1";
  jobId: string;
  operation: "spatial_double_well";
  model: { type: "spatial_double_well"; parameters: { maxDetuning: number; samples: 5 | 9 } };
}

export interface SpatialWellState {
  energy: number;
  amplitude: number[];
  density: number[];
  norm: number;
  residual: number;
  leftProbability: number;
  rightProbability: number;
  projectedLeft: number;
  projectedRight: number;
  subspaceWeight: number;
}

export interface SpatialWellSample {
  detuning: number;
  potential: number[];
  states: [SpatialWellState, SpatialWellState];
  thirdEnergy: number;
  overlap: number;
  gap: number;
  model: { leftEnergy: number; rightEnergy: number; tunnel: number;
    effectiveDetuning: number; energies: [number, number]; gap: number;
    leftProbabilities: [number, number] };
  gapRelativeError: number;
  leftProbabilityError: number;
  leakage: number;
  withinGuideTolerance: boolean;
}

export interface SpatialDoubleWellResult {
  schema: "quantum-spatial-double-well-result/v1";
  jobId: string;
  runId: string;
  operation: "spatial_double_well";
  model: SpatialDoubleWellJob["model"];
  source: { repository: "https://github.com/expert10000/theory"; revision: string;
    sections: ["51.5", "51.13", "51.26"] };
  grid: { x: number[]; dx: number; halfWidth: 5; points: 241; boundary: "dirichlet" };
  units: { length: "dimensionless"; energy: "dimensionless"; mass: 1; hbar: 1 };
  reference: { zeroDetuningEnergies: [number, number]; tunnel: number;
    gridRefinedEnergies: [number, number]; boxEnlargedEnergies: [number, number];
    maxGridEnergyDifference: number; maxBoxEnergyDifference: number };
  samples: SpatialWellSample[];
  provenance: { computedAt: string; solver: "tridiagonal-sturm-inverse-iteration/v1" };
}

export interface SpatialDoubleWellSummary {
  runId: string; computedAt: string; maxDetuning: number; samples: number;
  resultSha256: string;
}

export interface SpatialDoubleWellBridge {
  runSpatialDoubleWell(job: SpatialDoubleWellJob): Promise<SpatialDoubleWellResult>;
  listSpatialDoubleWellRuns(): Promise<SpatialDoubleWellSummary[]>;
  getSpatialDoubleWellRun(runId: string): Promise<SpatialDoubleWellResult>;
  getSpatialDoubleWellScene(runId: string, sampleIndex: number): Promise<import("../quantum-scene").ScenePayload>;
  exportSpatialDoubleWellScene(runId: string, sampleIndex: number, expectedResultHash: string): Promise<string | null>;
  openSpatialDoubleWellInMath3D(runId: string, sampleIndex: number, expectedResultHash: string): Promise<string | null>;
}

export function assertSpatialDoubleWellJob(value: unknown): asserts value is SpatialDoubleWellJob {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid spatial double-well job");
  const job = value as Record<string, unknown>;
  const model = job.model as Record<string, unknown> | undefined;
  const parameters = model?.parameters as Record<string, unknown> | undefined;
  if (Object.keys(job).sort().join() !== "jobId,model,operation,schema" ||
      job.schema !== "quantum-spatial-double-well-job/v1" || job.operation !== "spatial_double_well" ||
      typeof job.jobId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(job.jobId) ||
      !model || Object.keys(model).sort().join() !== "parameters,type" || model.type !== "spatial_double_well" ||
      !parameters || Object.keys(parameters).sort().join() !== "maxDetuning,samples" ||
      typeof parameters.maxDetuning !== "number" || !Number.isFinite(parameters.maxDetuning) ||
      parameters.maxDetuning < .4 || parameters.maxDetuning > 4 ||
      (parameters.samples !== 5 && parameters.samples !== 9))
    throw new Error("Invalid or unbounded spatial double-well job");
}

export function spatialDoubleWellJob(jobId: string, maxDetuning = 2, samples: 5 | 9 = 9): SpatialDoubleWellJob {
  const job: SpatialDoubleWellJob = { schema: "quantum-spatial-double-well-job/v1", jobId,
    operation: "spatial_double_well", model: { type: "spatial_double_well", parameters: { maxDetuning, samples } } };
  assertSpatialDoubleWellJob(job);
  return job;
}
