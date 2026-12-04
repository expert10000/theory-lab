export interface SpatialWellDynamicsRequest {
  schema: "quantum-spatial-well-dynamics-request/v1";
  sourceRunId: string;
  sourceResultSha256: string;
  barrierIndex: number;
  detuningIndex: number;
}
export interface SpatialWellDynamicsFrame {
  time: number;
  density: number[];
  leftProbability: number;
  rightProbability: number;
  modelLeftProbability: number;
  norm: number;
  energy: number;
}
export interface SpatialWellDynamicsResult {
  schema: "quantum-spatial-well-dynamics-result/v1";
  runId: string;
  request: SpatialWellDynamicsRequest;
  source: { runId: string; resultSha256: string; theoryRevision: string };
  model: { stiffness: number; initialDetuning: 0; finalDetuning: number; duration: number;
    samples: 49; substepsPerSample: 32; timeStep: number; boundary: "dirichlet";
    gridPoints: 241; halfWidth: 5; mass: 1; hbar: 1 };
  grid: { x: number[]; dx: number };
  initialAmplitude: number[];
  postQuenchPotential: number[];
  frames: SpatialWellDynamicsFrame[];
  diagnostics: { maxNormError: number; maxEnergyDrift: number;
    maxTimeStepLeftDifference: number; maxModelLeftDifference: number };
  provenance: { computedAt: string; solver: "crank-nicolson-complex-tridiagonal/v1" };
}
export interface SpatialWellDynamicsSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string;
  stiffness: number; finalDetuning: number; resultSha256: string;
}
export interface SpatialWellDynamicsBridge {
  runSpatialWellDynamics(request: SpatialWellDynamicsRequest): Promise<SpatialWellDynamicsResult>;
  listSpatialWellDynamicsRuns(): Promise<SpatialWellDynamicsSummary[]>;
  getSpatialWellDynamicsRun(runId: string): Promise<SpatialWellDynamicsResult>;
  openSpatialWellDynamicsPlaybackInMath3D(runId: string, expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellDynamicsRequest(value: unknown): asserts value is SpatialWellDynamicsRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid spatial dynamics request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "barrierIndex,detuningIndex,schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-dynamics-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256) ||
      !Number.isInteger(request.barrierIndex) || (request.barrierIndex as number) < 0 || (request.barrierIndex as number) > 3 ||
      !Number.isInteger(request.detuningIndex) || (request.detuningIndex as number) < 0 || (request.detuningIndex as number) > 8)
    throw new Error("Invalid or unbounded spatial dynamics request");
}
export function spatialWellDynamicsRequest(sourceRunId: string, sourceResultSha256: string,
  barrierIndex: number, detuningIndex: number): SpatialWellDynamicsRequest {
  const request: SpatialWellDynamicsRequest = { schema: "quantum-spatial-well-dynamics-request/v1",
    sourceRunId, sourceResultSha256, barrierIndex, detuningIndex };
  assertSpatialWellDynamicsRequest(request);
  return request;
}
