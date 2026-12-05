import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob, type SpatialWellBarrierResult } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceRequest } from "../packages/contracts/spatial-well-interference";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceRunStore } from "../apps/desktop/main/spatial-well-interference-runs";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { computeSpatialWellInterference } from "../packages/models/spatial-well-interference";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("every exposed barrier at the widest detuning span meets round-trip convergence", () => {
  const source = computeSpatialWellBarriers(spatialWellBarrierJob("wide-return-source", 3, 5)) as SpatialWellBarrierResult;
  for (let barrierIndex = 0; barrierIndex < 4; barrierIndex++) {
    const result = computeSpatialWellInterference(spatialWellInterferenceRequest(
      "verified-source", "a".repeat(64), barrierIndex), source);
    assert.deepEqual(result.holds.length, 9);
    assert.equal(result.model.substepsPerInterval, [64, 64, 128, 256][barrierIndex]);
    assert.ok(result.holds.every(hold => hold.diagnostics.maxTimeStepLeftDifference < .02 &&
      hold.diagnostics.maxGridLeftDifference < .03 && hold.diagnostics.maxWorkResidual < 1e-6));
  }
});

test("nine saved round trips reveal an interference fringe with verified spatial playback", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-return-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("return-source", 2, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellInterferenceRunStore(join(root, "returns"), parents);
    const saved = await runs.run(spatialWellInterferenceRequest(parent.runId, sourceHash, 1));
    assert.equal(saved.holds.length, 9);
    assert.equal(saved.model.framesPerHold, 21);
    assert.equal(saved.model.startDetuning, -2);
    assert.equal(saved.model.endDetuning, 2);
    assert.deepEqual(saved.initialAmplitude, parent.barriers[1].samples[0].states[0].amplitude);
    assert.ok(saved.initialTwoStateWeight > .9 && saved.initialTwoStateWeight < 1);
    const fringe = saved.holds.map(row => row.finalLeftProbability);
    assert.ok(Math.max(...fringe) - Math.min(...fringe) > .3);
    assert.ok(Math.max(...saved.holds.map(row => Math.abs(row.finalLeftProbability -
      row.finalModelLeftProbability))) > .1);
    for (const hold of saved.holds) {
      assert.equal(hold.frames.length, 21);
      assert.equal(hold.frames[0].detuning, -2);
      assert.equal(hold.frames[8].detuning, 2);
      assert.equal(hold.frames[12].detuning, 2);
      assert.equal(hold.frames[20].detuning, -2);
      assert.ok(hold.frames.every(frame => frame.real.length === 241 &&
        frame.imaginary.length === 241 && frame.density.length === 241));
      assert.ok(hold.diagnostics.maxNormError < 1e-8);
      assert.ok(hold.diagnostics.maxWorkResidual < 1e-8);
      assert.ok(hold.diagnostics.maxTimeStepLeftDifference < .01);
      assert.ok(hold.diagnostics.maxGridLeftDifference < .01);
      assert.ok(hold.finalOutsideTwoLevels >= 0 && hold.finalOutsideTwoLevels < 1);
      assert.ok(Math.abs(hold.frames.at(-1)!.leftProbability - hold.finalLeftProbability) < 1e-12);
    }
    assert.ok(Math.abs(saved.holds[4].spatialRelativePhaseAdvance + Math.PI) < .02);
    assert.ok(Math.abs(saved.holds[4].modelRelativePhaseAdvance) <= Math.PI);
    assert.deepEqual((await new SpatialWellInterferenceRunStore(join(root, "returns"), parents)
      .get(saved.runId)).result.holds, saved.holds);
    const payload = await runs.playback(saved.runId, 4);
    await verifyScenePayload(payload, digest);
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    assert.deepEqual(payload.scene.time?.frameObjects?.map(frame => frame.objects.length), Array(21).fill(2));
    assert.equal(payload.scene.objects.length, 42);
    assert.equal(payload.scene.datasets.length, 48);
    const zeroHoldScene = await runs.playback(saved.runId, 0);
    await verifyScenePayload(zeroHoldScene, digest);
    assert.equal(payload.scene.provenance.resultSha256, (await runs.get(saved.runId)).resultSha256);
    const folder = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(folder)).scene.time?.frameObjects,
      payload.scene.time?.frameObjects);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("round-trip replay rejects rehashed alteration and changed barrier ancestry", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-return-lineage-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("return-lineage", 1, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellInterferenceRunStore(join(root, "returns"), parents);
    await assert.rejects(runs.run(spatialWellInterferenceRequest(parent.runId, "a".repeat(64), 1)), /hash changed/);
    const saved = await runs.run(spatialWellInterferenceRequest(parent.runId, sourceHash, 1));
    const resultFile = join(root, "returns", saved.runId, "result.json");
    const original = await readFile(resultFile, "utf8"), altered = JSON.parse(original);
    altered.holds[4].frames[11].density[120] += .01;
    const changed = JSON.stringify(altered, null, 2) + "\n";
    await writeFile(resultFile, changed);
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "returns", saved.runId, "manifest.json");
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
