import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellMultilevelRequest } from "../packages/contracts/spatial-well-multilevel";
import { spatialWellMovingBasisRequest } from "../packages/contracts/spatial-well-moving-basis";
import { spatialWellPathwaysRequest } from "../packages/contracts/spatial-well-pathways";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellMultilevelRunStore } from "../apps/desktop/main/spatial-well-multilevel-runs";
import { SpatialWellMovingBasisRunStore } from "../apps/desktop/main/spatial-well-moving-basis-runs";
import { SpatialWellPathwaysRunStore } from "../apps/desktop/main/spatial-well-pathways-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("six-mode pathways reconstruct full-grid return and reopen with source hashes", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-pathways-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("pathway-source", 2, 5));
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId,
      (await barriers.get(barrier.runId)).resultSha256));
    const fixedRuns = new SpatialWellMultilevelRunStore(join(root, "fixed"), maps, barriers);
    const fixed = await fixedRuns.run(spatialWellMultilevelRequest(map.runId,
      (await maps.get(map.runId)).resultSha256));
    const movingRuns = new SpatialWellMovingBasisRunStore(join(root, "moving"), fixedRuns, maps);
    const moving = await movingRuns.run(spatialWellMovingBasisRequest(fixed.runId,
      (await fixedRuns.get(fixed.runId)).resultSha256));
    const runs = new SpatialWellPathwaysRunStore(join(root, "pathways"), movingRuns, fixedRuns, maps);
    await assert.rejects(runs.run(spatialWellPathwaysRequest(moving.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellPathwaysRequest(moving.runId,
      (await movingRuns.get(moving.runId)).resultSha256));
    assert.deepEqual(saved.rows.map(row => row.factor), [1, 4, 12]);
    for (const [rateIndex, row] of saved.rows.entries()) {
      assert.equal(row.points.length, 9);
      assert.equal(row.path.frames.length, 21);
      assert.ok(row.path.maxReplayDifference < 1e-9);
      assert.ok(row.path.maxReconstructionError < 1e-10);
      assert.ok(row.path.maxGaugeDifference < 1e-10);
      for (const [holdIndex, point] of row.points.entries()) {
        assert.ok(Math.abs(point.leftProbability - map.rows[rateIndex].cells[holdIndex].finalLeftProbability) < 1e-9);
        assert.ok(point.sixModeWeight <= 1 + 1e-7);
        assert.equal(point.weights.length, 6);
      }
    }
    const fresh = new SpatialWellPathwaysRunStore(join(root, "pathways"), movingRuns, fixedRuns, maps);
    assert.deepEqual((await fresh.get(saved.runId)).result, saved);
    const payload = await runs.playback(saved.runId, 2);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 11);
    assert.equal(payload.scene.time?.tracks?.length, 5);
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "pathways", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(resultFile, "utf8"));
    changed.rows[2].path.frames[12].lowPairInterference += .01;
    await writeFile(resultFile, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "pathways", saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(await readFile(resultFile)).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(fresh.get(saved.runId), /scientific/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
