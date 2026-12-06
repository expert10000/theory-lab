import { createHash } from "node:crypto";
import { assertSpatialWellShapedCrossingsRequest, type SpatialWellShapedCrossingsRequest,
  type SpatialWellShapedCrossingsResult, type SpatialWellShapedCrossingsSummary } from "../../../packages/contracts/spatial-well-shaped-crossings";
import { computeSpatialWellShapedCrossings, consistentSpatialWellShapedCrossings } from "../../../packages/models/spatial-well-shaped-crossings";
import { spatialWellShapedCrossingsScene } from "../../../packages/quantum-scene/spatial-well-shaped-crossings";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellShapedCrossingsRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellShapedCrossingsRequest,
    Awaited<ReturnType<SpatialWellShapedCrossingsRunStore["sourceFor"]>>,
    SpatialWellShapedCrossingsResult, SpatialWellShapedCrossingsSummary>;
  constructor(root: string, private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-shaped-crossings-run/v1", maxFileBytes: 4 * 1024 * 1024,
      assertRequest: assertSpatialWellShapedCrossingsRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-shaped-crossings-result/v1", runId, request,
        ...computeSpatialWellShapedCrossings(request, source.map, source.barrier),
        provenance: { computedAt, solver: "midpoint-cn-shaped-roundtrip/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellShapedCrossings(request,
        source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.mapRunId,
        sourceResultSha256: result.source.mapResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellShapedCrossingsRequest) {
    const map = await this.maps.get(request.sourceRunId);
    if (map.resultSha256 !== request.sourceResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== map.result.source.resultSha256) throw new Error("Barrier source hash changed");
    return { map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellShapedCrossingsRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, shapeIndex: number, rateIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellShapedCrossingsScene(result, resultSha256, shapeIndex, rateIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
