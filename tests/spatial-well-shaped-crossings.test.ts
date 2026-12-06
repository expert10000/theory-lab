import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellShapedCrossingsRequest } from "../packages/contracts/spatial-well-shaped-crossings";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellShapedCrossingsRunStore } from "../apps/desktop/main/spatial-well-shaped-crossings-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("three passage profiles save 81 checked returns and verified π-hold playback", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-shaped-crossings-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("shape-source", 3, 5));
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId,
      (await barriers.get(barrier.runId)).resultSha256));
    const runs = new SpatialWellShapedCrossingsRunStore(join(root, "shapes"), maps, barriers);
    await assert.rejects(runs.run(spatialWellShapedCrossingsRequest(map.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellShapedCrossingsRequest(map.runId,
      (await maps.get(map.runId)).resultSha256));
    assert.deepEqual(saved.rows.map(row => row.shape), ["linear", "cosine", "smoothstep"]);
    for (const [shapeIndex, shape] of saved.rows.entries())
      for (const [rateIndex, rate] of shape.rates.entries()) {
        assert.equal(rate.points.length, 9);
        assert.equal(rate.piHoldFrames.length, 21);
        for (const [holdIndex, point] of rate.points.entries()) {
          assert.ok(point.diagnostics.maxNormError < 1e-7);
          assert.ok(point.diagnostics.maxWorkResidual < 1e-6);
          assert.ok(point.diagnostics.maxHalvedStepLeftDifference < .02);
          assert.ok(point.diagnostics.maxGridLeftDifference < .03);
          if (shapeIndex === 0) {
            assert.ok(Math.abs(point.fullGridLeftProbability -
              map.rows[rateIndex].cells[holdIndex].finalLeftProbability) < 1e-10);
            assert.ok(Math.abs(point.twoStateLeftProbability -
              map.rows[rateIndex].cells[holdIndex].finalModelLeftProbability) < 1e-10);
          }
        }
      }
    const fresh = new SpatialWellShapedCrossingsRunStore(join(root, "shapes"), maps, barriers);
    assert.deepEqual((await fresh.get(saved.runId)).result, saved);
    const payload = await runs.playback(saved.runId, 2, 2);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "shapes", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(resultFile, "utf8"));
    changed.rows[2].rates[2].points[4].twoStateAbsoluteError += .01;
    await writeFile(resultFile, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "shapes", saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(await readFile(resultFile)).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(new SpatialWellShapedCrossingsRunStore(join(root, "shapes"), maps, barriers)
      .get(saved.runId), /scientific/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
