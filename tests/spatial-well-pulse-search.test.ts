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
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellShapedCrossingsRunStore } from "../apps/desktop/main/spatial-well-shaped-crossings-runs";
import { SpatialWellPulseSearchRunStore } from "../apps/desktop/main/spatial-well-pulse-search-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("bounded pulse search ranks 81 controls and replays its refined winning path", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-pulse-search-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("pulse-source", 3, 5));
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId,
      (await barriers.get(barrier.runId)).resultSha256));
    const shapes = new SpatialWellShapedCrossingsRunStore(join(root, "shapes"), maps, barriers);
    const shaped = await shapes.run(spatialWellShapedCrossingsRequest(map.runId,
      (await maps.get(map.runId)).resultSha256));
    const runs = new SpatialWellPulseSearchRunStore(join(root, "pulses"), shapes, maps, barriers);
    await assert.rejects(runs.run(spatialWellPulseSearchRequest(shaped.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellPulseSearchRequest(shaped.runId,
      (await shapes.get(shaped.runId)).resultSha256));
    assert.equal(saved.candidates.length, 81);
    assert.deepEqual(saved.winner, saved.candidates[0]);
    assert.equal(saved.verification.frames.length, 21);
    assert.ok(saved.verification.maxSavedReplayDifference < 1e-9);
    assert.ok(saved.verification.maxNormError < 1e-7);
    assert.ok(saved.verification.maxWorkResidual < 1e-6);
    assert.ok(saved.verification.halvedStepLeftDifference < .02);
    assert.ok(saved.verification.fineGridLeftDifference < .03);
    assert.ok(saved.verification.fineGridOutsideLowPairDifference < .03);
    for (let i = 1; i < saved.candidates.length; i++)
      assert.ok(saved.candidates[i - 1].score >= saved.candidates[i].score - 1e-15);
    const fresh = new SpatialWellPulseSearchRunStore(join(root, "pulses"), shapes, maps, barriers);
    assert.deepEqual((await fresh.get(saved.runId)).result, saved);
    const payload = await runs.playback(saved.runId);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "pulses", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(resultFile, "utf8"));
    changed.candidates[0].score += .01;
    await writeFile(resultFile, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
