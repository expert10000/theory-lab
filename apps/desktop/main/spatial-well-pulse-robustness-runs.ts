import { createHash } from "node:crypto";
import { assertSpatialWellPulseRobustnessRequest, type SpatialWellPulseRobustnessRequest,
  type SpatialWellPulseRobustnessResult, type SpatialWellPulseRobustnessSummary } from "../../../packages/contracts/spatial-well-pulse-robustness";
import { computeSpatialWellPulseRobustness, consistentSpatialWellPulseRobustness } from "../../../packages/models/spatial-well-pulse-robustness";
import { spatialWellPulseRobustnessScene } from "../../../packages/quantum-scene/spatial-well-pulse-robustness";
import { spatialWellPulsePreparationPairScene } from "../../../packages/quantum-scene/spatial-well-pulse-preparation-pair";
import { simulateSpatialWellRoundtrip } from "../../../packages/models/spatial-well-interference";
import { BoundedStudyRunStore } from "./bounded-study-runs";
import { SpatialWellPulseSearchRunStore } from "./spatial-well-pulse-search-runs";
import { SpatialWellShapedCrossingsRunStore } from "./spatial-well-shaped-crossings-runs";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

export class SpatialWellPulseRobustnessRunStore {
  private readonly store: BoundedStudyRunStore<SpatialWellPulseRobustnessRequest,
    Awaited<ReturnType<SpatialWellPulseRobustnessRunStore["sourceFor"]>>,
    SpatialWellPulseRobustnessResult, SpatialWellPulseRobustnessSummary>;
  constructor(root: string, private readonly pulses: SpatialWellPulseSearchRunStore,
    private readonly shapes: SpatialWellShapedCrossingsRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {
    this.store = new BoundedStudyRunStore(root, {
      manifestSchema: "quantum-spatial-well-pulse-robustness-run/v1", maxFileBytes: 4 * 1024 * 1024,
      assertRequest: assertSpatialWellPulseRobustnessRequest,
      sourceFor: request => this.sourceFor(request),
      compute: (request, source, runId, computedAt) => ({
        schema: "quantum-spatial-well-pulse-robustness-result/v1", runId, request,
        ...computeSpatialWellPulseRobustness(request, source.pulse, source.shaped, source.map, source.barrier),
        provenance: { computedAt, solver: "bounded-pulse-offset-grid/v1" } }),
      consistent: (request, source, result) => consistentSpatialWellPulseRobustness(request,
        source.pulse, source.shaped, source.map, source.barrier, result),
      summary: (result, resultSha256) => ({ runId: result.runId,
        computedAt: result.provenance.computedAt, sourceRunId: result.source.pulseRunId,
        sourceResultSha256: result.source.pulseResultSha256, resultSha256 }),
    });
  }
  private async sourceFor(request: SpatialWellPulseRobustnessRequest) {
    const pulse = await this.pulses.get(request.sourceRunId);
    if (pulse.resultSha256 !== request.sourceResultSha256) throw new Error("Pulse source hash changed");
    const shaped = await this.shapes.get(pulse.result.source.shapedRunId);
    if (shaped.resultSha256 !== pulse.result.source.shapedResultSha256) throw new Error("Shaped source hash changed");
    const map = await this.maps.get(shaped.result.source.mapRunId);
    if (map.resultSha256 !== pulse.result.source.mapResultSha256 ||
        map.resultSha256 !== shaped.result.source.mapResultSha256) throw new Error("Map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== pulse.result.source.barrierResultSha256 ||
        barrier.resultSha256 !== shaped.result.source.barrierResultSha256)
      throw new Error("Barrier source hash changed");
    return { pulse: pulse.result, shaped: shaped.result, map: map.result, barrier: barrier.result };
  }
  run(request: SpatialWellPulseRobustnessRequest) { return this.store.run(request); }
  get(runId: string) { return this.store.get(runId); }
  list() { return this.store.list(); }
  async playback(runId: string, cellIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellPulseRobustnessScene(result, resultSha256, cellIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
  async pairedPlayback(runId: string, cellIndex: number) {
    if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex > 8)
      throw new Error("Invalid paired pulse scene cell");
    const { result, resultSha256 } = await this.get(runId);
    const { pulse, shaped, map, barrier } = await this.sourceFor(result.request);
    const cell = result.cells[cellIndex], winner = pulse.winner,
      rate = shaped.rows[winner.shapeIndex].rates[winner.rateIndex];
    const nominal = simulateSpatialWellRoundtrip(map.grid.x, map.grid.dx, cell.stiffness,
      map.model.startDetuning + cell.detuningOffset, map.model.endDetuning + cell.detuningOffset,
      barrier.barriers[1].samples[0].states[0].amplitude,
      rate.passageDuration, rate.points[winner.holdIndex].holdDuration,
      rate.substepsPerInterval, undefined, undefined, winner.shape);
    const replayError = Math.max(...nominal.frames.map((frame, i) =>
      Math.abs(frame.leftProbability - cell.nominalPreparedTrack[i])));
    if (nominal.frames.length !== 21 || replayError > 1e-9 ||
        Math.abs(nominal.frames[20].leftProbability - cell.nominalPreparedLeftProbability) > 1e-9)
      throw new Error("Fixed preparation did not replay the saved sensitivity track");
    return spatialWellPulsePreparationPairScene(result, resultSha256, cellIndex,
      nominal.frames.map(frame => frame.density),
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
