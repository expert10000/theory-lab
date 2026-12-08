import { assertSpatialWellRobustSelectionRequest, type SpatialWellRobustSelectionRequest,
  type SpatialWellRobustSelectionResult, type SpatialWellRobustSelectionSummary } from "../../../packages/contracts/spatial-well-robust-selection";
import { computeSpatialWellRobustSelection,
  consistentSpatialWellRobustSelection } from "../../../packages/models/spatial-well-robust-selection";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { spatialWellRobustComparisonScene } from "../../../packages/quantum-scene/spatial-well-robust-comparison";
import { SpatialWellTimingSensitivityRunStore } from "./spatial-well-timing-sensitivity-runs";
import { SpatialWellShortlistRobustnessRunStore } from "./spatial-well-shortlist-robustness-runs";
import { SpatialWellControlAtlasRunStore } from "./spatial-well-control-atlas-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellRobustSelectionRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellRobustSelectionRequest,
    Awaited<ReturnType<SpatialWellRobustSelectionRunStore["sourceFor"]>>,
    SpatialWellRobustSelectionResult, SpatialWellRobustSelectionSummary>;
  constructor(root: string, private readonly timings: SpatialWellTimingSensitivityRunStore,
    private readonly shortlists: SpatialWellShortlistRobustnessRunStore,
    private readonly atlases: SpatialWellControlAtlasRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-robust-selection-run/v1", maxFileBytes: 2 * 1024 * 1024,
      assertRequest: assertSpatialWellRobustSelectionRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-robust-selection-result/v1", runId, request,
        ...computeSpatialWellRobustSelection(request, source.timing, source.shortlist,
          source.atlas, source.pulse, source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-heldout-minimax/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellRobustSelection(request,
        source.timing, source.shortlist, source.atlas, source.pulse, source.shaped,
        source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.timingRunId,
        sourceResultSha256: result.source.timingResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellRobustSelectionRequest) {
    const timing = await this.timings.get(request.sourceRunId);
    if (timing.resultSha256 !== request.sourceResultSha256) throw new Error("Timing source hash changed");
    const shortlist = await this.shortlists.get(timing.result.source.shortlistRunId);
    if (shortlist.resultSha256 !== timing.result.source.shortlistResultSha256)
      throw new Error("Shortlist source hash changed");
    const atlas = await this.atlases.get(shortlist.result.source.atlasRunId);
    if (atlas.resultSha256 !== timing.result.source.atlasResultSha256) throw new Error("Atlas source hash changed");
    const pulse = await this.pulses.get(atlas.result.source.pulseRunId);
    if (pulse.resultSha256 !== atlas.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== atlas.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== atlas.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== atlas.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { timing: timing.result, shortlist: shortlist.result, atlas: atlas.result,
      pulse: pulse.result, shaped: shaped.result, map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellRobustSelectionRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellRobustComparisonScene(result, resultSha256,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
import { createHash } from "node:crypto";
