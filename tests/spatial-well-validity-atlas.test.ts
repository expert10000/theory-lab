import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellValidityAtlasRequest } from "../packages/contracts/spatial-well-validity-atlas";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellValidityAtlasRunStore } from "../apps/desktop/main/spatial-well-validity-atlas-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("barrier–rate atlas saves 108 converged cells, replays reference, and opens verified scene", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-validity-atlas-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("atlas-source", 3, 5));
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId,
      (await barriers.get(barrier.runId)).resultSha256));
    const runs = new SpatialWellValidityAtlasRunStore(join(root, "atlas"), maps, barriers);
    await assert.rejects(runs.run(spatialWellValidityAtlasRequest(map.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellValidityAtlasRequest(map.runId,
      (await maps.get(map.runId)).resultSha256));
    assert.deepEqual(saved.rows.map(row => row.stiffness), [.2, .3, .45, .65]);
    for (const [barrierIndex, row] of saved.rows.entries()) {
      assert.deepEqual(row.rates.map(rate => rate.factor), [1, 4, 12]);
      for (const [rateIndex, rate] of row.rates.entries()) {
        assert.equal(rate.points.length, 9);
        assert.equal(rate.piHoldFrames.length, 21);
        for (const [holdIndex, point] of rate.points.entries()) {
          assert.ok(point.diagnostics.maxNormError < 1e-7);
          assert.ok(point.diagnostics.maxWorkResidual < 1e-6);
          assert.ok(point.diagnostics.maxHalvedStepLeftDifference < .025);
          assert.ok(point.diagnostics.maxGridLeftDifference < .04);
          assert.ok(point.diagnostics.maxBoxLeftDifference < .04);
          if (barrierIndex === 1)
            assert.ok(Math.abs(point.fullGridLeftProbability -
              map.rows[rateIndex].cells[holdIndex].finalLeftProbability) < 1e-10);
        }
      }
    }
    assert.deepEqual((await new SpatialWellValidityAtlasRunStore(join(root, "atlas"), maps, barriers)
      .get(saved.runId)).result, saved);
    const payload = await runs.playback(saved.runId, 3, 2);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "atlas", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(resultFile, "utf8"));
    changed.rows[3].rates[2].points[4].twoStateAbsoluteError += .01;
    await writeFile(resultFile, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
