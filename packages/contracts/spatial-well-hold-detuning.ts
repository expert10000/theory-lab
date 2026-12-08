import type { ShapedCrossingFrame, SpatialWellCrossingShape } from "./spatial-well-shaped-crossings";

export const HOLD_DETUNING_FACTORS = [0.75, 1, 1.25] as const;
export const HOLD_RATE_FACTORS = [1, 4, 12] as const;
export interface SpatialWellHoldDetuningRequest {
  schema: "quantum-spatial-well-hold-detuning-request/v1";
  sourceRunId: string; sourceResultSha256: string;
}
export interface HoldDetuningPoint {
  holdIndex: number; holdPhaseGuide: number; holdDuration: number;
  connectorDuration: number; totalDuration: number;
  fullGridLeftProbability: number; twoStateLeftProbability: number;
  returnFidelity: number; finalOutsideLowPair: number;
  spatialHoldPhaseAdvance: number; twoStateHoldPhaseAdvance: number;
  diagnostics: { maxNormError: number; maxWorkResidual: number };
}
export interface SpatialWellHoldDetuningResult {
  schema: "quantum-spatial-well-hold-detuning-result/v1";
  runId: string; request: SpatialWellHoldDetuningRequest;
  source: { asymmetricRunId: string; asymmetricResultSha256: string;
    pulseRunId: string; pulseResultSha256: string; shapedRunId: string; shapedResultSha256: string;
    mapRunId: string; mapResultSha256: string; barrierRunId: string; barrierResultSha256: string };
  model: { shape: SpatialWellCrossingShape; holdDetuningFactors: typeof HOLD_DETUNING_FACTORS;
    rateFactors: typeof HOLD_RATE_FACTORS; holdCount: 9; gridPoints: 241; recordedFrames: 25;
    connectorFractionOfPassage: .25; stiffness: .3 };
  rows: { holdDetuningFactor: .75 | 1 | 1.25; holdDetuning: number; holdGap: number;
    rates: { rateFactor: 1 | 4 | 12; passageDuration: number; points: HoldDetuningPoint[] }[] }[];
  detailed: { holdDetuningFactor: .75 | 1 | 1.25; rateFactor: 4; holdIndex: 4;
    frames: ShapedCrossingFrame[];
    diagnostics: { maxHalvedStepLeftDifference: number; maxGridLeftDifference: number;
      maxHalvedStepFidelityDifference: number; maxGridFidelityDifference: number } }[];
  summary: { maxCenterReplayDifference: number; maxNormError: number; maxWorkResidual: number;
    bestFidelity: number; bestDetuningIndex: number; bestRateIndex: number; bestHoldIndex: number };
  provenance: { computedAt: string; solver: "bounded-hold-detuning-roundtrip/v1" };
}
export interface SpatialWellHoldDetuningSummary {
  runId: string; computedAt: string; sourceRunId: string; sourceResultSha256: string; resultSha256: string;
}
export interface SpatialWellHoldDetuningBridge {
  runSpatialWellHoldDetuning(request: SpatialWellHoldDetuningRequest): Promise<SpatialWellHoldDetuningResult>;
  listSpatialWellHoldDetuningRuns(): Promise<SpatialWellHoldDetuningSummary[]>;
  getSpatialWellHoldDetuningRun(runId: string): Promise<SpatialWellHoldDetuningResult>;
  openSpatialWellHoldDetuningInMath3D(runId: string, detailedIndex: number,
    expectedResultHash: string): Promise<string | null>;
}
export function assertSpatialWellHoldDetuningRequest(value: unknown): asserts value is SpatialWellHoldDetuningRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid hold-detuning request");
  const request = value as Record<string, unknown>;
  if (Object.keys(request).sort().join() !== "schema,sourceResultSha256,sourceRunId" ||
      request.schema !== "quantum-spatial-well-hold-detuning-request/v1" ||
      typeof request.sourceRunId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(request.sourceRunId) ||
      typeof request.sourceResultSha256 !== "string" || !/^[a-f0-9]{64}$/.test(request.sourceResultSha256))
    throw new Error("Invalid or unbounded hold-detuning request");
}
export function spatialWellHoldDetuningRequest(sourceRunId: string, sourceResultSha256: string): SpatialWellHoldDetuningRequest {
  const request: SpatialWellHoldDetuningRequest = { schema: "quantum-spatial-well-hold-detuning-request/v1",
    sourceRunId, sourceResultSha256 };
  assertSpatialWellHoldDetuningRequest(request);
  return request;
}
