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
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellMultilevelRunStore } from "../apps/desktop/main/spatial-well-multilevel-runs";
import { SpatialWellMovingBasisRunStore } from "../apps/desktop/main/spatial-well-moving-basis-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("moving low pair saves 27 comparisons, three checked paths, and mode playback", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-moving-basis-"));
  try {
    const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
    const barrier = await barriers.run(spatialWellBarrierJob("moving-source", 2, 5));
    const barrierHash = (await barriers.get(barrier.runId)).resultSha256;
    const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
    const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId, barrierHash));
    const mapHash = (await maps.get(map.runId)).resultSha256;
    const fixedRuns = new SpatialWellMultilevelRunStore(join(root, "fixed"), maps, barriers);
    const fixed = await fixedRuns.run(spatialWellMultilevelRequest(map.runId, mapHash));
    const fixedHash = (await fixedRuns.get(fixed.runId)).resultSha256;
    const runs = new SpatialWellMovingBasisRunStore(join(root, "moving"), fixedRuns, maps);
    await assert.rejects(runs.run(spatialWellMovingBasisRequest(fixed.runId, "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellMovingBasisRequest(fixed.runId, fixedHash));
    assert.deepEqual(saved.rows.map(row => row.factor), [1, 4, 12]);
    assert.equal(saved.source.fixedResultSha256, fixedHash);
    assert.equal(saved.source.mapResultSha256, mapHash);
    assert.equal(saved.source.barrierResultSha256, barrierHash);
    for (const [rate, row] of saved.rows.entries()) {
      assert.equal(row.points.length, 9);
      assert.equal(row.path.frames.length, 21);
      assert.ok(row.path.maxNormError < 1e-8);
      assert.ok(row.path.maxHalvedStepLeftDifference < .02);
      assert.ok(row.path.maxGridLeftDifference < .03);
      assert.ok(row.path.maxGaugeLeftDifference < 1e-10);
      assert.ok(row.path.maxConnectionMagnitude > 0);
      for (const [hold, point] of row.points.entries()) {
        assert.equal(point.fullGridLeftProbability, map.rows[rate].cells[hold].finalLeftProbability);
        assert.equal(point.fixedLeftProbability[6], fixed.rows[rate].points[hold].finalLeftProbability[6]);
        assert.ok(point.movingLeftProbability >= 0 && point.movingLeftProbability <= 1 + 1e-8);
        assert.ok(Math.abs(point.wrappedPhaseDifference) <= Math.PI);
      }
      for (const frame of row.path.frames) {
        assert.ok(Math.abs(frame.norm - 1) < 1e-8);
        assert.ok(Math.abs(frame.groundWeight + frame.excitedWeight - 1) < 1e-8);
        assert.equal(frame.movingDensity.length, 241);
        assert.equal(frame.groundModeDensity.length, 241);
        assert.equal(frame.excitedModeDensity.length, 241);
        assert.ok(Math.abs(frame.movingDensity.reduce((sum, value) => sum + value * map.grid.dx, 0) - 1) < 1e-7);
      }
      assert.ok(Math.abs(row.path.frames[20].leftProbability - row.points[4].movingLeftProbability) < 1e-10);
    }
    assert.ok(saved.rows[2].points[4].movingAbsoluteError <
      Math.abs(saved.rows[2].points[4].legacyTwoStateLeftProbability -
        saved.rows[2].points[4].fullGridLeftProbability));
    const fresh = new SpatialWellMovingBasisRunStore(join(root, "moving"), fixedRuns, maps);
    assert.deepEqual((await fresh.get(saved.runId)).result, saved);
    assert.equal((await runs.list()).length, 1);
    const payload = await runs.playback(saved.runId, 2);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.provenance.resultSha256, (await runs.get(saved.runId)).resultSha256);
    assert.equal(payload.scene.time?.frameObjects?.length, 11);
    assert.equal(payload.scene.time?.frameObjects?.[0].objects.length, 4);
    assert.ok(payload.scene.objects.some(object => object.id === "instantaneous-modes-10"));
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const resultFile = join(root, "moving", saved.runId, "result.json");
    const altered = JSON.parse(await readFile(resultFile, "utf8"));
    altered.rows[2].path.frames[11].groundModeDensity[50] += .01;
    await writeFile(resultFile, JSON.stringify(altered, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "moving", saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(await readFile(resultFile)).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(new SpatialWellMovingBasisRunStore(join(root, "moving"), fixedRuns, maps)
      .get(saved.runId), /scientific/);
    assert.equal((await runs.list()).length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
