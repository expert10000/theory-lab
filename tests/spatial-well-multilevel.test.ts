import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellMultilevelRequest } from "../packages/contracts/spatial-well-multilevel";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellMultilevelRunStore } from "../apps/desktop/main/spatial-well-multilevel-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("bounded 2/4/6-level benchmark replays three full-grid paths and opens a verified scene", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-multilevel-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("multilevel-source", 2, 5));
    const barrierHash = (await barriers.get(barrier.runId)).resultSha256;
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId, barrierHash));
    const mapHash = (await maps.get(map.runId)).resultSha256;
    const runs = new SpatialWellMultilevelRunStore(join(root, "benchmarks"), maps, barriers);
    await assert.rejects(runs.run(spatialWellMultilevelRequest(map.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellMultilevelRequest(map.runId, mapHash));
    assert.deepEqual(saved.rows.map(row => row.factor), [1, 4, 12]);
    assert.equal(saved.source.mapResultSha256, mapHash);
    assert.equal(saved.source.barrierResultSha256, barrierHash);
    assert.ok(saved.basis.maxOrthogonalityError < 1e-6);
    assert.ok(saved.basis.maxEigenResidual < 1e-5);
    for (const [rate, row] of saved.rows.entries()) {
      assert.equal(row.points.length, 9);
      assert.equal(row.path.fullGridFrames.length, 21);
      assert.ok(row.path.maxDensityReplayDifference < 1e-10);
      for (const size of [2, 4, 6] as const) {
        const model = row.path.models[size];
        assert.equal(model.frames.length, 21);
        assert.ok(model.initialProjectionWeight > .1 && model.initialProjectionWeight <= 1 + 1e-8);
        assert.ok(model.maxNormError < 1e-7);
        assert.ok(model.maxHalvedStepLeftDifference < .02);
        assert.ok(model.maxGridLeftDifference < .03);
        for (const frame of model.frames)
          assert.ok(Math.abs(frame.fixedLevelWeights.reduce((a, b) => a + b, 0) - 1) < 1e-7);
        assert.ok(Math.abs(row.points[4].finalLeftProbability[size] - model.frames[20].leftProbability) < 1e-10);
      }
      assert.ok(Math.abs(row.points[4].fullGridLeftProbability - map.rows[rate].cells[4].finalLeftProbability) < 1e-12);
    }
    assert.deepEqual((await new SpatialWellMultilevelRunStore(join(root, "benchmarks"), maps, barriers)
      .get(saved.runId)).result, saved);
    const payload = await runs.playback(saved.runId, 1);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    assert.ok(payload.scene.objects.some(object => object.id === "full-grid-level-5"));
    assert.ok(payload.scene.time?.tracks.some(track => track.id === "full-grid-levels-2-to-5"));
    assert.ok(payload.scene.objects.some(object => object.id === "fixed-6-left"));
    assert.equal(payload.scene.provenance.resultSha256, (await runs.get(saved.runId)).resultSha256);
    const folder = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(folder)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "benchmarks", saved.runId, "result.json");
    const altered = JSON.parse(await readFile(resultFile, "utf8"));
    altered.rows[1].path.models[4].frames[10].fixedLevelWeights[2] += .01;
    await writeFile(resultFile, JSON.stringify(altered, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "benchmarks", saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(await readFile(resultFile)).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(new SpatialWellMultilevelRunStore(join(root, "benchmarks"), maps, barriers)
      .get(saved.runId), /scientific/);
    assert.equal((await runs.list()).length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
