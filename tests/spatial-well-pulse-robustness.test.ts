import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellShapedCrossingsRequest } from "../packages/contracts/spatial-well-shaped-crossings";
import { spatialWellPulseSearchRequest } from "../packages/contracts/spatial-well-pulse-search";
import { spatialWellPulseRobustnessRequest } from "../packages/contracts/spatial-well-pulse-robustness";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellShapedCrossingsRunStore } from "../apps/desktop/main/spatial-well-shaped-crossings-runs";
import { SpatialWellPulseSearchRunStore } from "../apps/desktop/main/spatial-well-pulse-search-runs";
import { SpatialWellPulseRobustnessRunStore } from "../apps/desktop/main/spatial-well-pulse-robustness-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("selected pulse saves a nine-cell offset study with both initial-state conventions", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-pulse-robustness-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("robustness-source", 3, 5));
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId,
      (await barriers.get(barrier.runId)).resultSha256));
    const shapes = new SpatialWellShapedCrossingsRunStore(join(root, "shapes"), maps, barriers);
    const shaped = await shapes.run(spatialWellShapedCrossingsRequest(map.runId,
      (await maps.get(map.runId)).resultSha256));
    const pulses = new SpatialWellPulseSearchRunStore(join(root, "pulses"), shapes, maps, barriers);
    const pulse = await pulses.run(spatialWellPulseSearchRequest(shaped.runId,
      (await shapes.get(shaped.runId)).resultSha256));
    const runs = new SpatialWellPulseRobustnessRunStore(join(root, "robustness"), pulses, shapes, maps, barriers);
    await assert.rejects(runs.run(spatialWellPulseRobustnessRequest(pulse.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellPulseRobustnessRequest(pulse.runId,
      (await pulses.get(pulse.runId)).resultSha256));
    assert.equal(saved.cells.length, 9);
    assert.deepEqual(saved.model.barrierOffsets, [-.03, 0, .03]);
    assert.deepEqual(saved.model.detuningOffsets, [-.15, 0, .15]);
    assert.ok(saved.summary.maxCenterReplayDifference < 1e-9);
    assert.ok(Math.abs(saved.cells[4].repreparedLeftProbability - pulse.winner.leftProbability) < 1e-9);
    assert.ok(Math.abs(saved.cells[4].nominalPreparedLeftProbability - pulse.winner.leftProbability) < 1e-9);
    for (const cell of saved.cells) {
      assert.equal(cell.frames.length, 21);
      assert.equal(cell.nominalPreparedTrack.length, 21);
      assert.ok(cell.diagnostics.maxNormError < 1e-7);
      assert.ok(cell.diagnostics.maxWorkResidual < 1e-6);
      assert.ok(cell.diagnostics.maxHalvedStepLeftDifference < .02);
      assert.ok(cell.diagnostics.maxGridLeftDifference < .03);
    }
    assert.deepEqual((await new SpatialWellPulseRobustnessRunStore(join(root, "robustness"), pulses, shapes, maps, barriers)
      .get(saved.runId)).result, saved);
    const payload = await runs.playback(saved.runId, saved.summary.worstCellIndex);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    assert.equal(payload.scene.time?.tracks?.length, 2);
    const paired = await runs.pairedPlayback(saved.runId, saved.summary.worstCellIndex);
    await verifyScenePayload(paired, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(paired.scene.provenance.model, "spatial_well_pulse_preparation_pair");
    assert.equal(paired.scene.time?.frameObjects?.length, 21);
    assert.equal(paired.scene.time?.frameObjects?.[10].objects.length, 2);
    assert.equal(paired.scene.time?.tracks?.length, 3);
    assert.equal(paired.scene.objects.length, 42);
    await assert.rejects(runs.pairedPlayback(saved.runId, 9), /Invalid paired pulse scene cell/);
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "robustness", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(resultFile, "utf8"));
    changed.cells[8].repreparedLeftProbability += .01;
    await writeFile(resultFile, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
