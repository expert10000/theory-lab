import { assertSpatialWellTimingSensitivityRequest, type SpatialWellTimingSensitivityRequest,
  type SpatialWellTimingSensitivityResult, type SpatialWellTimingSensitivitySummary } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import { computeSpatialWellTimingSensitivity,
  consistentSpatialWellTimingSensitivity } from "../../../packages/models/spatial-well-timing-sensitivity";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellShortlistRobustnessRunStore } from "./spatial-well-shortlist-robustness-runs";
import { SpatialWellControlAtlasRunStore } from "./spatial-well-control-atlas-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellTimingSensitivityRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellTimingSensitivityRequest,
    Awaited<ReturnType<SpatialWellTimingSensitivityRunStore["sourceFor"]>>,
    SpatialWellTimingSensitivityResult, SpatialWellTimingSensitivitySummary>;
  constructor(root: string, private readonly shortlists: SpatialWellShortlistRobustnessRunStore,
    private readonly atlases: SpatialWellControlAtlasRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-timing-sensitivity-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellTimingSensitivityRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-timing-sensitivity-result/v1", runId, request,
        ...computeSpatialWellTimingSensitivity(request, source.shortlist, source.atlas,
          source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-timing-sensitivity/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellTimingSensitivity(request,
        source.shortlist, source.atlas, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.shortlistRunId,
        sourceResultSha256: result.source.shortlistResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellTimingSensitivityRequest) {
    const shortlist = await this.shortlists.get(request.sourceRunId);
    if (shortlist.resultSha256 !== request.sourceResultSha256) throw new Error("Shortlist source hash changed");
    const atlas = await this.atlases.get(shortlist.result.source.atlasRunId);
    if (atlas.resultSha256 !== shortlist.result.source.atlasResultSha256) throw new Error("Atlas source hash changed");
    const shaped = await this.shapes.get(atlas.result.source.shapedRunId);
    if (shaped.resultSha256 !== atlas.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== atlas.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== atlas.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { shortlist: shortlist.result, atlas: atlas.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellTimingSensitivityRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
}
