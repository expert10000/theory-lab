import { createHash } from "node:crypto";
import { assertSpatialWellAsymmetricReturnRequest, type SpatialWellAsymmetricReturnRequest,
  type SpatialWellAsymmetricReturnResult, type SpatialWellAsymmetricReturnSummary } from "../../../packages/contracts/spatial-well-asymmetric-return";
import { computeSpatialWellAsymmetricReturn, consistentSpatialWellAsymmetricReturn } from "../../../packages/models/spatial-well-asymmetric-return";
import { spatialWellAsymmetricReturnScene } from "../../../packages/quantum-scene/spatial-well-asymmetric-return";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellReturnPhaseRunStore } from "./spatial-well-return-phase-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellAsymmetricReturnRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellAsymmetricReturnRequest,
    Awaited<ReturnType<SpatialWellAsymmetricReturnRunStore["sourceFor"]>>,
    SpatialWellAsymmetricReturnResult, SpatialWellAsymmetricReturnSummary>;
  constructor(root: string, private readonly phases: SpatialWellReturnPhaseRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-asymmetric-return-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellAsymmetricReturnRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-asymmetric-return-result/v1", runId, request,
        ...computeSpatialWellAsymmetricReturn(request, source.phase, source.pulse,
          source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-asymmetric-roundtrip/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellAsymmetricReturn(request,
        source.phase, source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.phaseRunId,
        sourceResultSha256: result.source.phaseResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellAsymmetricReturnRequest) {
    const phase = await this.phases.get(request.sourceRunId);
    if (phase.resultSha256 !== request.sourceResultSha256) throw new Error("Phase source hash changed");
    const pulse = await this.pulses.get(phase.result.source.pulseRunId);
    if (pulse.resultSha256 !== phase.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== phase.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== phase.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== phase.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { phase: phase.result, pulse: pulse.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellAsymmetricReturnRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, detailedIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellAsymmetricReturnScene(result, resultSha256, detailedIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
