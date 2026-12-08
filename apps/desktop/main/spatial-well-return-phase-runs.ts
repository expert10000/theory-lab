import { assertSpatialWellReturnPhaseRequest, type SpatialWellReturnPhaseRequest,
  type SpatialWellReturnPhaseResult, type SpatialWellReturnPhaseSummary } from "../../../packages/contracts/spatial-well-return-phase";
import { computeSpatialWellReturnPhase, consistentSpatialWellReturnPhase } from "../../../packages/models/spatial-well-return-phase";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellReturnFidelityRunStore } from "./spatial-well-return-fidelity-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellReturnPhaseRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellReturnPhaseRequest,
    Awaited<ReturnType<SpatialWellReturnPhaseRunStore["sourceFor"]>>,
    SpatialWellReturnPhaseResult, SpatialWellReturnPhaseSummary>;
  constructor(root: string, private readonly fidelity: SpatialWellReturnFidelityRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-return-phase-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellReturnPhaseRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-return-phase-result/v1", runId, request,
        ...computeSpatialWellReturnPhase(request, source.fidelity, source.pulse,
          source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-spatial-return-phase/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellReturnPhase(request,
        source.fidelity, source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.fidelityRunId,
        sourceResultSha256: result.source.fidelityResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellReturnPhaseRequest) {
    const fidelity = await this.fidelity.get(request.sourceRunId);
    if (fidelity.resultSha256 !== request.sourceResultSha256) throw new Error("Fidelity source hash changed");
    const pulse = await this.pulses.get(fidelity.result.source.pulseRunId);
    if (pulse.resultSha256 !== fidelity.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== fidelity.result.source.shapedResultSha256)
      throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== fidelity.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== fidelity.result.source.barrierResultSha256)
      throw new Error("Barrier source hash changed");
    return { fidelity: fidelity.result, pulse: pulse.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellReturnPhaseRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
}
