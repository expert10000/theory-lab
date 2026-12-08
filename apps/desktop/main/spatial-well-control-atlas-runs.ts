import { createHash } from "node:crypto";
import { assertSpatialWellControlAtlasRequest, type SpatialWellControlAtlasRequest,
  type SpatialWellControlAtlasResult, type SpatialWellControlAtlasSummary } from "../../../packages/contracts/spatial-well-control-atlas";
import { computeSpatialWellControlAtlas, consistentSpatialWellControlAtlas,
  replaySpatialWellAtlasCandidate } from "../../../packages/models/spatial-well-control-atlas";
import { spatialWellControlAtlasScene } from "../../../packages/quantum-scene/spatial-well-control-atlas";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellHoldDetuningRunStore } from "./spatial-well-hold-detuning-runs";
import { SpatialWellAsymmetricReturnRunStore } from "./spatial-well-asymmetric-return-runs";
import { SpatialWellReturnPhaseRunStore } from "./spatial-well-return-phase-runs";
import { SpatialWellReturnFidelityRunStore } from "./spatial-well-return-fidelity-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellControlAtlasRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellControlAtlasRequest,
    Awaited<ReturnType<SpatialWellControlAtlasRunStore["sourceFor"]>>,
    SpatialWellControlAtlasResult, SpatialWellControlAtlasSummary>;
  constructor(root: string, private readonly holds: SpatialWellHoldDetuningRunStore,
    private readonly asymmetrics: SpatialWellAsymmetricReturnRunStore,
    private readonly phases: SpatialWellReturnPhaseRunStore,
    private readonly fidelities: SpatialWellReturnFidelityRunStore,
    private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-control-atlas-run/v1", maxFileBytes: 1024 * 1024,
      assertRequest: assertSpatialWellControlAtlasRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-control-atlas-result/v1", runId, request,
        ...computeSpatialWellControlAtlas(request, source.hold, source.asymmetric,
          source.phase, source.fidelity, source.pulse, source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-control-tradeoff-atlas/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellControlAtlas(request,
        source.hold, source.asymmetric, source.phase, source.fidelity,
        source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.holdRunId,
        sourceResultSha256: result.source.holdResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellControlAtlasRequest) {
    const hold = await this.holds.get(request.sourceRunId);
    if (hold.resultSha256 !== request.sourceResultSha256) throw new Error("Hold-detuning source hash changed");
    const asymmetric = await this.asymmetrics.get(hold.result.source.asymmetricRunId);
    if (asymmetric.resultSha256 !== hold.result.source.asymmetricResultSha256)
      throw new Error("Asymmetric source hash changed");
    const phase = await this.phases.get(asymmetric.result.source.phaseRunId);
    if (phase.resultSha256 !== asymmetric.result.source.phaseResultSha256)
      throw new Error("Phase source hash changed");
    const fidelity = await this.fidelities.get(phase.result.source.fidelityRunId);
    if (fidelity.resultSha256 !== phase.result.source.fidelityResultSha256)
      throw new Error("Fidelity source hash changed");
    const pulse = await this.pulses.get(hold.result.source.pulseRunId);
    if (pulse.resultSha256 !== hold.result.source.pulseResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== hold.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== hold.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== hold.result.source.barrierResultSha256) throw new Error("Barrier source hash changed");
    return { hold: hold.result, asymmetric: asymmetric.result, phase: phase.result,
      fidelity: fidelity.result, pulse: pulse.result, shaped: shaped.result,
      map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellControlAtlasRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, candidateIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    if (!Number.isInteger(candidateIndex) || candidateIndex < 0 || candidateIndex >= 243)
      throw new Error("Invalid atlas candidate index");
    const source = await this.sourceFor(result.request), candidate = result.candidates[candidateIndex],
      frames = replaySpatialWellAtlasCandidate(candidate, source.pulse, source.shaped,
        source.map, source.barrier);
    return spatialWellControlAtlasScene(result, resultSha256, candidate, frames,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
