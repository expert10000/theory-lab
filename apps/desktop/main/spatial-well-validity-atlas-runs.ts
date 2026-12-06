import { createHash } from "node:crypto";
import { assertSpatialWellValidityAtlasRequest, type SpatialWellValidityAtlasRequest,
  type SpatialWellValidityAtlasResult, type SpatialWellValidityAtlasSummary } from "../../../packages/contracts/spatial-well-validity-atlas";
import { computeSpatialWellValidityAtlas, consistentSpatialWellValidityAtlas } from "../../../packages/models/spatial-well-validity-atlas";
import { spatialWellValidityAtlasScene } from "../../../packages/quantum-scene/spatial-well-validity-atlas";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellValidityAtlasRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellValidityAtlasRequest,
    Awaited<ReturnType<SpatialWellValidityAtlasRunStore["sourceFor"]>>,
    SpatialWellValidityAtlasResult, SpatialWellValidityAtlasSummary>;
  constructor(root: string, private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-validity-atlas-run/v1", maxFileBytes: 4 * 1024 * 1024,
      assertRequest: assertSpatialWellValidityAtlasRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-validity-atlas-result/v1", runId, request,
        ...computeSpatialWellValidityAtlas(request, source.map, source.barrier),
        provenance: { computedAt, solver: "midpoint-cn-barrier-rate-atlas/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellValidityAtlas(request,
        source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.mapRunId,
        sourceResultSha256: result.source.mapResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellValidityAtlasRequest) {
    const map = await this.maps.get(request.sourceRunId);
    if (map.resultSha256 !== request.sourceResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== map.result.source.resultSha256) throw new Error("Barrier source hash changed");
    return { map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellValidityAtlasRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, barrierIndex: number, rateIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellValidityAtlasScene(result, resultSha256, barrierIndex, rateIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
