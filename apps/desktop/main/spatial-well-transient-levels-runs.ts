import { assertSpatialWellTransientLevelsRequest, type SpatialWellTransientLevelsRequest,
  type SpatialWellTransientLevelsResult, type SpatialWellTransientLevelsSummary } from "../../../packages/contracts/spatial-well-transient-levels";
import { computeSpatialWellTransientLevels,
  consistentSpatialWellTransientLevels } from "../../../packages/models/spatial-well-transient-levels";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellFinalistFringesRunStore } from "./spatial-well-finalist-fringes-runs";
import { SpatialWellControlAtlasRunStore } from "./spatial-well-control-atlas-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";

export class SpatialWellTransientLevelsRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellTransientLevelsRequest,
    Awaited<ReturnType<SpatialWellTransientLevelsRunStore["sourceFor"]>>,
    SpatialWellTransientLevelsResult, SpatialWellTransientLevelsSummary>;
  constructor(root: string, private readonly fringes: SpatialWellFinalistFringesRunStore,
    private readonly atlases: SpatialWellControlAtlasRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-transient-levels-run/v1", maxFileBytes: 512 * 1024,
      assertRequest: assertSpatialWellTransientLevelsRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-transient-levels-result/v1", runId, request,
        ...computeSpatialWellTransientLevels(request, source.fringes, source.atlas,
          source.shaped, source.map),
        provenance: { computedAt, solver: "bounded-transient-level-projection/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellTransientLevels(request,
        source.fringes, source.atlas, source.shaped, source.map, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.fringesRunId,
        sourceResultSha256: result.source.fringesResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellTransientLevelsRequest) {
    const fringes = await this.fringes.get(request.sourceRunId);
    if (fringes.resultSha256 !== request.sourceResultSha256)
      throw new Error("Transient-level fringe source hash changed");
    const [atlas, shaped, map] = await Promise.all([
      this.atlases.get(fringes.result.source.atlasRunId),
      this.shapes.get(fringes.result.source.shapedRunId),
      this.maps.get(fringes.result.source.mapRunId),
    ]);
    if (atlas.resultSha256 !== fringes.result.source.atlasResultSha256 ||
        shaped.resultSha256 !== fringes.result.source.shapedResultSha256 ||
        map.resultSha256 !== fringes.result.source.mapResultSha256)
      throw new Error("Transient-level ancestor hash changed");
    return { fringes: fringes.result, atlas: atlas.result,
      shaped: shaped.result, map: map.result };
  }
  run(request: SpatialWellTransientLevelsRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
}
