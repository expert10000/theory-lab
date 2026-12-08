import { assertSpatialWellFringeFeaturesRequest, type SpatialWellFringeFeaturesRequest,
  type SpatialWellFringeFeaturesResult, type SpatialWellFringeFeaturesSummary } from "../../../packages/contracts/spatial-well-fringe-features";
import { computeSpatialWellFringeFeatures,
  consistentSpatialWellFringeFeatures } from "../../../packages/models/spatial-well-fringe-features";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellFinalistFringesRunStore } from "./spatial-well-finalist-fringes-runs";

export class SpatialWellFringeFeaturesRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellFringeFeaturesRequest,
    Awaited<ReturnType<SpatialWellFringeFeaturesRunStore["sourceFor"]>>,
    SpatialWellFringeFeaturesResult, SpatialWellFringeFeaturesSummary>;
  constructor(root: string, private readonly fringes: SpatialWellFinalistFringesRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-fringe-features-run/v1", maxFileBytes: 256 * 1024,
      assertRequest: assertSpatialWellFringeFeaturesRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-fringe-features-result/v1", runId, request,
        ...computeSpatialWellFringeFeatures(request, source),
        provenance: { computedAt, solver: "bounded-fringe-feature-extraction/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellFringeFeatures(request, source, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.fringesRunId,
        sourceResultSha256: result.source.fringesResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellFringeFeaturesRequest) {
    const source = await this.fringes.get(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256)
      throw new Error("Finalist fringe source hash changed");
    return source.result;
  }
  run(request: SpatialWellFringeFeaturesRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
}
