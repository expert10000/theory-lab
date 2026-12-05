import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellSweepRequest } from "../packages/contracts/spatial-well-sweep";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellSweepRunStore } from "../apps/desktop/main/spatial-well-sweep-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("three finite-rate spatial passages save full states, work balance, low-pair leakage and one verified playback", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-sweep-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("sweep-source", 2, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellSweepRunStore(join(root, "sweeps"), parents);
    const saved = await runs.run(spatialWellSweepRequest(parent.runId, sourceHash, 1));
    assert.deepEqual(saved.rates.map(rate => rate.factor), [1, 4, 12]);
    assert.equal(saved.model.startDetuning, -2);
    assert.equal(saved.model.endDetuning, 2);
    assert.deepEqual(saved.initialAmplitude, parent.barriers[1].samples[0].states[0].amplitude);
    assert.ok(saved.initialTwoStateWeight > .5 && saved.initialTwoStateWeight <= 1 + 1e-10);
    for (const rate of saved.rates) {
      assert.equal(rate.frames.length, 25);
      assert.ok(rate.frames.every(frame => frame.real.length === 241 && frame.imaginary.length === 241 &&
        frame.density.length === 241 && Math.abs(frame.leftProbability + frame.rightProbability - frame.norm) < 1e-10 &&
        Math.abs(frame.instantaneousGroundWeight + frame.instantaneousExcitedWeight + frame.outsideTwoLevels - frame.norm) < 1e-8));
      assert.ok(rate.diagnostics.maxNormError < 1e-8);
      assert.ok(rate.diagnostics.maxWorkResidual < 1e-8);
      assert.ok(rate.diagnostics.maxTimeStepLeftDifference < .01);
      assert.ok(rate.diagnostics.maxGridLeftDifference < .01);
      assert.ok(rate.asymptoticDiabaticGuide > 0 && rate.asymptoticDiabaticGuide < 1);
    }
    assert.ok(saved.rates[0].frames.at(-1)!.leftProbability > saved.rates[2].frames.at(-1)!.leftProbability);
    assert.ok(saved.rates[0].frames.at(-1)!.outsideTwoLevels > saved.rates[2].frames.at(-1)!.outsideTwoLevels);
    assert.deepEqual((await new SpatialWellSweepRunStore(join(root, "sweeps"), parents).get(saved.runId)).result.rates,
      saved.rates);
    const payload = await runs.playback(saved.runId, 1);
    await verifyScenePayload(payload, digest);
    assert.equal(payload.scene.time?.frameObjects?.length, 25);
    assert.deepEqual(payload.scene.time?.frameObjects?.map(frame => frame.objects.length), Array(25).fill(2));
    assert.equal(payload.scene.objects.length, 50);
    assert.equal(payload.scene.datasets.length, 55);
    assert.equal(payload.scene.provenance.resultSha256, (await runs.get(saved.runId)).resultSha256);
    const folder = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(folder)).scene.time?.frameObjects,
      payload.scene.time?.frameObjects);
    if (process.env.SPATIAL_SWEEP_EXPORT_DIR) await writeSceneBundle(payload, process.env.SPATIAL_SWEEP_EXPORT_DIR);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("rehashed sweep alteration and changed barrier ancestor are refused", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-sweep-lineage-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("sweep-lineage", 1, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellSweepRunStore(join(root, "sweeps"), parents);
    await assert.rejects(runs.run(spatialWellSweepRequest(parent.runId, "a".repeat(64), 1)), /hash changed/);
    const saved = await runs.run(spatialWellSweepRequest(parent.runId, sourceHash, 1));
    const resultFile = join(root, "sweeps", saved.runId, "result.json");
    const original = await readFile(resultFile, "utf8"), altered = JSON.parse(original);
    altered.rates[1].frames[10].outsideTwoLevels += .01;
    const changed = JSON.stringify(altered, null, 2) + "\n";
    await writeFile(resultFile, changed);
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "sweeps", saved.runId, "manifest.json");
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
