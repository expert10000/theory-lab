import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { spatialWellDynamicsRequest } from "../packages/contracts/spatial-well-dynamics";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellDynamicsRunStore } from "../apps/desktop/main/spatial-well-dynamics-runs";

test("left-localized spatial state tunnels at resonance and conserves norm and post-quench energy", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-motion-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("motion-parent", 3, 5));
    const hash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellDynamicsRunStore(join(root, "motion"), parents);
    const resonance = await runs.run(spatialWellDynamicsRequest(parent.runId, hash, 1, 2));
    assert.equal(resonance.frames.length, 49);
    assert.ok(resonance.frames[0].leftProbability > .95);
    assert.ok(resonance.frames[48].leftProbability < .05);
    assert.ok(resonance.diagnostics.maxModelLeftDifference < .002);
    assert.ok(resonance.diagnostics.maxNormError < 1e-10);
    assert.ok(resonance.diagnostics.maxEnergyDrift < 1e-10);
    assert.ok(resonance.diagnostics.maxTimeStepLeftDifference < .001);
    assert.ok(Math.abs(resonance.model.duration - Math.PI / parent.barriers[1].tunnelGap) < 1e-12);
    const detuned = await runs.run(spatialWellDynamicsRequest(parent.runId, hash, 1, 4));
    assert.ok(detuned.diagnostics.maxModelLeftDifference > .1);
    assert.ok(detuned.diagnostics.maxTimeStepLeftDifference < .01);
    assert.ok(detuned.frames.every(row => Math.abs(row.leftProbability + row.rightProbability - row.norm) < 1e-10));
    assert.deepEqual((await new SpatialWellDynamicsRunStore(join(root, "motion"), parents).get(detuned.runId)).result.frames,
      detuned.frames);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("dynamics refuses changed result and changed barrier ancestor", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-well-lineage-"));
  try {
    const parents = new SpatialWellBarrierRunStore(join(root, "parents"));
    const parent = await parents.run(spatialWellBarrierJob("lineage-parent", 2, 5));
    const sourceHash = (await parents.get(parent.runId)).resultSha256;
    const runs = new SpatialWellDynamicsRunStore(join(root, "motion"), parents);
    await assert.rejects(runs.run(spatialWellDynamicsRequest(parent.runId, "a".repeat(64), 1, 2)), /hash changed/);
    const saved = await runs.run(spatialWellDynamicsRequest(parent.runId, sourceHash, 1, 2));
    const file = join(root, "motion", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.frames[10].leftProbability += .01;
    const resultText = JSON.stringify(changed, null, 2) + "\n";
    await writeFile(file, resultText);
    await assert.rejects(runs.get(saved.runId), /integrity/);
    const manifestFile = join(root, "motion", saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(resultText).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /scientific or source/);
    await writeFile(file, JSON.stringify(saved, null, 2) + "\n");
    manifest.resultSha256 = createHash("sha256").update(await readFile(file, "utf8")).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    const parentFile = join(root, "parents", parent.runId, "result.json");
    const alteredParent = JSON.parse(await readFile(parentFile, "utf8"));
    alteredParent.barriers[0].tunnelGap += .1;
    await writeFile(parentFile, JSON.stringify(alteredParent, null, 2) + "\n");
    await assert.rejects(runs.get(saved.runId), /integrity/);
    assert.equal((await runs.list()).length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
