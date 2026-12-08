import { createHash } from "node:crypto";
import { assertSpatialWellHoldDetuningRequest, type SpatialWellHoldDetuningRequest,
  type SpatialWellHoldDetuningResult, type SpatialWellHoldDetuningSummary } from "../../../packages/contracts/spatial-well-hold-detuning";
import { computeSpatialWellHoldDetuning, consistentSpatialWellHoldDetuning } from "../../../packages/models/spatial-well-hold-detuning";
import { spatialWellHoldDetuningScene } from "../../../packages/quantum-scene/spatial-well-hold-detuning";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellAsymmetricReturnRunStore } from "./spatial-well-asymmetric-return-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellHoldDetuningRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellHoldDetuningRequest,
    Awaited<ReturnType<SpatialWellHoldDetuningRunStore["sourceFor"]>>,
    SpatialWellHoldDetuningResult, SpatialWellHoldDetuningSummary>;
  constructor(root: string, private readonly asymmetrics: SpatialWellAsymmetricReturnRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-hold-detuning-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellHoldDetuningRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-hold-detuning-result/v1", runId, request,
        ...computeSpatialWellHoldDetuning(request, source.asymmetric, source.pulse,
          source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-hold-detuning-roundtrip/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellHoldDetuning(request,
        source.asymmetric, source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.asymmetricRunId,
        sourceResultSha256: result.source.asymmetricResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellHoldDetuningRequest) {
    const asymmetric = await this.asymmetrics.get(request.sourceRunId);
    if (asymmetric.resultSha256 !== request.sourceResultSha256) throw new Error("Asymmetric source hash changed");
    const pulse = await this.pulses.get(asymmetric.result.source.pulseRunId);
    if (pulse.resultSha256 !== asymmetric.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== asymmetric.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== asymmetric.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== asymmetric.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { asymmetric: asymmetric.result, pulse: pulse.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellHoldDetuningRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, detailedIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellHoldDetuningScene(result, resultSha256, detailedIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
