import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellInterferenceRequest } from "../packages/contracts/spatial-well-interference";
import { computeSpatialWellInterference } from "../packages/models/spatial-well-interference";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../apps/desktop/main/spatial-well-interference-map-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("three rates and nine holds save converged return fringes and exact cell playback", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-rate-hold-map-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("map-source", 2, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellInterferenceMapRunStore(join(root, "maps"), parents);
    const request = spatialWellInterferenceMapRequest(parent.runId, sourceHash);
    const saved = await runs.run(request);
    assert.deepEqual(saved.rows.map(row => row.factor), [1, 4, 12]);
    assert.deepEqual(saved.rows.map(row => row.substepsPerInterval), [32, 64, 192]);
    assert.equal(saved.model.stiffness, .3);
    assert.deepEqual(saved.initialAmplitude, parent.barriers[1].samples[0].states[0].amplitude);
    for (const row of saved.rows) {
      assert.equal(row.cells.length, 9);
      const spatial = row.cells.map(cell => cell.finalLeftProbability),
        reduced = row.cells.map(cell => cell.finalModelLeftProbability);
      assert.ok(Math.abs(row.fringeRange - (Math.max(...spatial) - Math.min(...spatial))) < 1e-12);
      assert.ok(Math.abs(row.fringeVisibility - row.fringeRange /
        (Math.max(...spatial) + Math.min(...spatial))) < 1e-12);
      assert.ok(Math.abs(row.modelFringeRange - (Math.max(...reduced) - Math.min(...reduced))) < 1e-12);
      for (const cell of row.cells) {
        assert.equal(cell.frames.length, 21);
        assert.equal(cell.frames[0].detuning, -2);
        assert.equal(cell.frames[8].detuning, 2);
        assert.equal(cell.frames[12].detuning, 2);
        assert.equal(cell.frames[20].detuning, -2);
        assert.ok(cell.frames.every(frame => frame.density.length === 241));
        assert.ok(cell.diagnostics.maxNormError < 1e-8);
        assert.ok(cell.diagnostics.maxWorkResidual < 1e-8);
        assert.ok(cell.diagnostics.maxTimeStepLeftDifference < .02);
        assert.ok(cell.diagnostics.maxGridLeftDifference < .03);
        assert.ok(cell.finalOutsideTwoLevels >= 0 && cell.finalOutsideTwoLevels < 1);
        assert.ok(cell.maxOutsideInstantaneousTwoLevels >= 0 && cell.maxOutsideInstantaneousTwoLevels < 1);
        assert.ok(Math.abs(cell.maxOutsideInstantaneousTwoLevels -
          Math.max(...cell.frames.map(frame => frame.outsideInstantaneousTwoLevels))) < 1e-12);
        assert.ok(Math.abs(cell.modelAbsoluteError -
          Math.abs(cell.finalLeftProbability - cell.finalModelLeftProbability)) < 1e-12);
      }
    }
    assert.ok(saved.rows[0].fringeVisibility < saved.rows[1].fringeVisibility);
    assert.ok(saved.rows[2].cells[8].maxOutsideInstantaneousTwoLevels + 1e-9 >=
      saved.rows[2].cells[8].finalOutsideTwoLevels);
    const single = computeSpatialWellInterference(spatialWellInterferenceRequest(
      parent.runId, sourceHash, 1), parent);
    assert.deepEqual(saved.rows[1].cells[4].frames.map(frame => frame.density),
      single.holds[4].frames.map(frame => frame.density));
    assert.equal((await runs.list()).length, 1);
    assert.deepEqual((await new SpatialWellInterferenceMapRunStore(join(root, "maps"), parents)
      .get(saved.runId)).result.rows, saved.rows);
    for (const [rateIndex, holdIndex] of [[0, 0], [2, 8]]) {
      const payload = await runs.playback(saved.runId, rateIndex, holdIndex);
      await verifyScenePayload(payload, digest);
      assert.equal(payload.scene.time?.frameObjects?.length, 21);
      assert.equal(payload.scene.objects.length, 42);
      assert.equal(payload.scene.datasets.length, 48);
      assert.equal(payload.scene.provenance.resultSha256, (await runs.get(saved.runId)).resultSha256);
      const folder = await writeSceneBundle(payload, root);
      assert.deepEqual((await readSceneBundle(folder)).scene.time?.frameObjects,
        payload.scene.time?.frameObjects);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rehashed cell forgery and changed barrier source are withheld", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-rate-hold-forgery-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("map-lineage", 1, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellInterferenceMapRunStore(join(root, "maps"), parents);
    await assert.rejects(runs.run(spatialWellInterferenceMapRequest(parent.runId,
      "a".repeat(64))), /hash changed/);
    const saved = await runs.run(spatialWellInterferenceMapRequest(parent.runId, sourceHash));
    const resultFile = join(root, "maps", saved.runId, "result.json");
    const original = await readFile(resultFile, "utf8"), altered = JSON.parse(original);
    altered.rows[2].cells[5].frames[14].density[120] += .01;
    const changed = JSON.stringify(altered, null, 2) + "\n";
    await writeFile(resultFile, changed);
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "maps", saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(changed).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /scientific or source/);
    await writeFile(resultFile, original);
    manifest.resultSha256 = createHash("sha256").update(original).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    const sourceFile = join(root, "parents", parent.runId, "result.json");
    const changedSource = JSON.parse(await readFile(sourceFile, "utf8"));
    changedSource.barriers[0].tunnelGap += .1;
    await writeFile(sourceFile, JSON.stringify(changedSource, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
    assert.equal((await runs.list()).length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
