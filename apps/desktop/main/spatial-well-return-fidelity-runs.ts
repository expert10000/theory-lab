import { assertSpatialWellReturnFidelityRequest, type SpatialWellReturnFidelityRequest,
  type SpatialWellReturnFidelityResult, type SpatialWellReturnFidelitySummary } from "../../../packages/contracts/spatial-well-return-fidelity";
import { computeSpatialWellReturnFidelity, consistentSpatialWellReturnFidelity } from "../../../packages/models/spatial-well-return-fidelity";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellPulseRobustnessRunStore } from "./spatial-well-pulse-robustness-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellReturnFidelityRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellReturnFidelityRequest,
    Awaited<ReturnType<SpatialWellReturnFidelityRunStore["sourceFor"]>>,
    SpatialWellReturnFidelityResult, SpatialWellReturnFidelitySummary>;
  constructor(root: string, private readonly robustness: SpatialWellPulseRobustnessRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-return-fidelity-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellReturnFidelityRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-return-fidelity-result/v1", runId, request,
        ...computeSpatialWellReturnFidelity(request, source.robustness, source.pulse,
          source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-spatial-return-fidelity/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellReturnFidelity(request,
        source.robustness, source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.robustnessRunId,
        sourceResultSha256: result.source.robustnessResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellReturnFidelityRequest) {
    const robustness = await this.robustness.get(request.sourceRunId);
    if (robustness.resultSha256 !== request.sourceResultSha256) throw new Error("Sensitivity source hash changed");
    const pulse = await this.pulses.get(robustness.result.source.pulseRunId);
    if (pulse.resultSha256 !== robustness.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== robustness.result.source.shapedResultSha256 ||
        shaped.resultSha256 !== pulse.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== robustness.result.source.mapResultSha256 ||
        map.resultSha256 !== pulse.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== robustness.result.source.barrierResultSha256 ||
        barrier.resultSha256 !== pulse.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { robustness: robustness.result, pulse: pulse.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellReturnFidelityRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
}
