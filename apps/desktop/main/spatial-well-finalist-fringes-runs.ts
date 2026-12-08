import { assertSpatialWellFinalistFringesRequest, type SpatialWellFinalistFringesRequest,
  type SpatialWellFinalistFringesResult, type SpatialWellFinalistFringesSummary } from "../../../packages/contracts/spatial-well-finalist-fringes";
import { computeSpatialWellFinalistFringes,
  consistentSpatialWellFinalistFringes } from "../../../packages/models/spatial-well-finalist-fringes";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellRobustSelectionRunStore } from "./spatial-well-robust-selection-runs";
import { SpatialWellControlAtlasRunStore } from "./spatial-well-control-atlas-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";
import { spatialWellFringePlaybackScene } from "../../../packages/quantum-scene/spatial-well-fringe-playback";
import { createHash } from "node:crypto";

export class SpatialWellFinalistFringesRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellFinalistFringesRequest,
    Awaited<ReturnType<SpatialWellFinalistFringesRunStore["sourceFor"]>>,
    SpatialWellFinalistFringesResult, SpatialWellFinalistFringesSummary>;
  constructor(root: string, private readonly selections: SpatialWellRobustSelectionRunStore,
    private readonly atlases: SpatialWellControlAtlasRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-finalist-fringes-run/v1", maxFileBytes: 3 * 1024 * 1024,
      assertRequest: assertSpatialWellFinalistFringesRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-finalist-fringes-result/v1", runId, request,
        ...computeSpatialWellFinalistFringes(request, source.selection, source.atlas,
          source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-finalist-hold-fringes/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellFinalistFringes(request,
        source.selection, source.atlas, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.selectionRunId,
        sourceResultSha256: result.source.selectionResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellFinalistFringesRequest) {
    const selection = await this.selections.get(request.sourceRunId);
    if (selection.resultSha256 !== request.sourceResultSha256)
      throw new Error("Finalist selection source hash changed");
    const [atlas, shaped, map, barrier] = await Promise.all([
      this.atlases.get(selection.result.source.atlasRunId),
      this.shapes.get(selection.result.source.shapedRunId),
      this.maps.get(selection.result.source.mapRunId),
      this.barriers.get(selection.result.source.barrierRunId),
    ]);
    if (atlas.resultSha256 !== selection.result.source.atlasResultSha256 ||
        shaped.resultSha256 !== selection.result.source.shapedResultSha256 ||
        map.resultSha256 !== selection.result.source.mapResultSha256 ||
        barrier.resultSha256 !== selection.result.source.barrierResultSha256)
      throw new Error("Finalist fringe ancestor hash changed");
    return { selection: selection.result, atlas: atlas.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellFinalistFringesRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, pathIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellFringePlaybackScene(result, resultSha256, pathIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
