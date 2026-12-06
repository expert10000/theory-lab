import { createHash, randomUUID } from "node:crypto";
import { assertSpatialWellPathwaysRequest, type SpatialWellPathwaysRequest,
  type SpatialWellPathwaysResult, type SpatialWellPathwaysSummary } from "../../../packages/contracts/spatial-well-pathways";
import { computeSpatialWellPathways, consistentSpatialWellPathways } from "../../../packages/models/spatial-well-pathways";
import { spatialWellPathwaysScene } from "../../../packages/quantum-scene/spatial-well-pathways";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellMovingBasisRunStore } from "./spatial-well-moving-basis-runs";
import { SpatialWellMultilevelRunStore } from "./spatial-well-multilevel-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";

export class SpatialWellPathwaysRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellPathwaysRequest,
    Awaited<ReturnType<SpatialWellPathwaysRunStore["sourceFor"]>>,
    SpatialWellPathwaysResult, SpatialWellPathwaysSummary>;
  constructor(root: string, private readonly movingRuns: SpatialWellMovingBasisRunStore,
    private readonly fixedRuns: SpatialWellMultilevelRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-pathways-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellPathwaysRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-pathways-result/v1", runId, request,
        ...computeSpatialWellPathways(request, source.moving, source.fixed, source.map),
        provenance: { computedAt, solver: "six-mode-left-projector/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellPathways(request,
        source.moving, source.fixed, source.map, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.movingRunId,
        sourceResultSha256: result.source.movingResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellPathwaysRequest) {
    const moving = await this.movingRuns.get(request.sourceRunId);
    if (moving.resultSha256 !== request.sourceResultSha256) throw new Error("Moving source hash changed");
    const fixed = await this.fixedRuns.get(moving.result.source.fixedRunId);
    if (fixed.resultSha256 !== moving.result.source.fixedResultSha256) throw new Error("Fixed source hash changed");
    const map = await this.maps.get(fixed.result.source.mapRunId);
    if (map.resultSha256 !== fixed.result.source.mapResultSha256 ||
        map.resultSha256 !== moving.result.source.mapResultSha256) throw new Error("Map source hash changed");
    return { moving: moving.result, fixed: fixed.result, map: map.result };
  }
  run(request: SpatialWellPathwaysRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, rateIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    const source = await this.sourceFor(result.request);
    return spatialWellPathwaysScene(result, resultSha256, source.map, rateIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
