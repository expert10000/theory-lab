import { createHash } from "node:crypto";
import { assertSpatialWellPulseSearchRequest, type SpatialWellPulseSearchRequest,
  type SpatialWellPulseSearchResult, type SpatialWellPulseSearchSummary } from "../../../packages/contracts/spatial-well-pulse-search";
import { computeSpatialWellPulseSearch, consistentSpatialWellPulseSearch } from "../../../packages/models/spatial-well-pulse-search";
import { spatialWellPulseSearchScene } from "../../../packages/quantum-scene/spatial-well-pulse-search";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellPulseSearchRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellPulseSearchRequest,
    Awaited<ReturnType<SpatialWellPulseSearchRunStore["sourceFor"]>>,
    SpatialWellPulseSearchResult, SpatialWellPulseSearchSummary>;
  constructor(root: string, private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-pulse-search-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellPulseSearchRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-pulse-search-result/v1", runId, request,
        ...computeSpatialWellPulseSearch(request, source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-discrete-pulse-search/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellPulseSearch(request,
        source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.shapedRunId,
        sourceResultSha256: result.source.shapedResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellPulseSearchRequest) {
    const shaped = await this.shapes.get(request.sourceRunId);
    if (shaped.resultSha256 !== request.sourceResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== shaped.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== shaped.result.source.barrierResultSha256 ||
        barrier.resultSha256 !== map.result.source.resultSha256)
      throw new Error("Barrier source hash changed");
    return { shaped: shaped.result, map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellPulseSearchRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellPulseSearchScene(result, resultSha256,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
