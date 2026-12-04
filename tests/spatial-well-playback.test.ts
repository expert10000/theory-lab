import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellDynamicsRequest } from "../packages/contracts/spatial-well-dynamics";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellDynamicsRunStore } from "../apps/desktop/main/spatial-well-dynamics-runs";
import { assertScene, verifyScenePayload } from "../packages/quantum-scene";
import { writeSceneBundle, readSceneBundle } from "../packages/quantum-scene/bundle";
import { createHash } from "node:crypto";

const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("barrier and motion playback bind every visible curve to exactly one saved frame", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-playback-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const study = await barriers.run(spatialWellBarrierJob("playback-source", 3, 9));
    const sourceHash = (await barriers.get(study.runId)).resultSha256;
    const barrierScene = await barriers.playback(study.runId, 1);
    await verifyScenePayload(barrierScene, digest);
    assert.equal(barrierScene.scene.time?.frameIds.length, 9);
    assert.deepEqual(barrierScene.scene.time?.frameObjects?.map(row => row.objects.length), Array(9).fill(3));
    assert.equal(barrierScene.scene.provenance.resultSha256, sourceHash);
    assert.equal(barrierScene.scene.datasets.length, 57);
    const motion = new SpatialWellDynamicsRunStore(join(root, "dynamics"), barriers);
    const run = await motion.run(spatialWellDynamicsRequest(study.runId, sourceHash, 1, 8));
    const scene = await motion.playback(run.runId);
    await verifyScenePayload(scene, digest);
    if (process.env.SPATIAL_PLAYBACK_EXPORT_DIR) {
      await writeSceneBundle(barrierScene, process.env.SPATIAL_PLAYBACK_EXPORT_DIR);
      await writeSceneBundle(scene, process.env.SPATIAL_PLAYBACK_EXPORT_DIR);
    }
    assert.equal(scene.scene.time?.frameIds.length, 49);
    assert.deepEqual(scene.scene.time?.frameObjects?.map(row => row.objects.length), Array(49).fill(1));
    assert.equal(scene.scene.objects.length, 50);
    assert.equal(scene.scene.time?.frameObjects?.[24].objects[0], "density-24");
    const folder = await writeSceneBundle(scene, root);
    const reopened = await readSceneBundle(folder);
    assert.deepEqual(reopened.scene.time?.frameObjects, scene.scene.time?.frameObjects);
    const altered = structuredClone(scene.scene);
    altered.time!.frameObjects![1].objects = ["density-0"];
    assert.throws(() => assertScene(altered), /reused/);
    altered.time!.frameObjects![1].objects = ["density-1"];
    altered.time!.frameObjects![1].frameId = "time-17";
    assert.throws(() => assertScene(altered), /identity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
