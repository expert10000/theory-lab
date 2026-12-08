import { createHash } from "node:crypto";
import { assertSpatialWellShortlistRobustnessRequest, type SpatialWellShortlistRobustnessRequest,
  type SpatialWellShortlistRobustnessResult, type SpatialWellShortlistRobustnessSummary } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import { computeSpatialWellShortlistRobustness,
  consistentSpatialWellShortlistRobustness } from "../../../packages/models/spatial-well-shortlist-robustness";
import { spatialWellShortlistRobustnessScene } from "../../../packages/quantum-scene/spatial-well-shortlist-robustness";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellControlAtlasRunStore } from "./spatial-well-control-atlas-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellShortlistRobustnessRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellShortlistRobustnessRequest,
    Awaited<ReturnType<SpatialWellShortlistRobustnessRunStore["sourceFor"]>>,
    SpatialWellShortlistRobustnessResult, SpatialWellShortlistRobustnessSummary>;
  constructor(root: string, private readonly atlases: SpatialWellControlAtlasRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-shortlist-robustness-run/v1", maxFileBytes: 4 * 1024 * 1024,
      assertRequest: assertSpatialWellShortlistRobustnessRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-shortlist-robustness-result/v1", runId, request,
        ...computeSpatialWellShortlistRobustness(request, source.atlas,
          source.pulse, source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-six-pulse-offset-test/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellShortlistRobustness(request,
        source.atlas, source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.atlasRunId,
        sourceResultSha256: result.source.atlasResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellShortlistRobustnessRequest) {
    const atlas = await this.atlases.get(request.sourceRunId);
    if (atlas.resultSha256 !== request.sourceResultSha256) throw new Error("Atlas source hash changed");
    const pulse = await this.pulses.get(atlas.result.source.pulseRunId);
    if (pulse.resultSha256 !== atlas.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== atlas.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== atlas.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== atlas.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { atlas: atlas.result, pulse: pulse.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellShortlistRobustnessRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, shortlistIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellShortlistRobustnessScene(result, resultSha256, shortlistIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
