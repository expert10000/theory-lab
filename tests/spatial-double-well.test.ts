import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialDoubleWellJob } from "../packages/contracts/spatial-double-well";
import { computeSpatialDoubleWell, spatialWellPotential } from "../packages/models/spatial-double-well";
import { SpatialDoubleWellRunStore } from "../apps/desktop/main/spatial-double-well-runs";
import { verifyScenePayload } from "../packages/quantum-scene";

const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

test("spatial well has normalized orthogonal low states, parity symmetry, and converged energies", () => {
  const result = computeSpatialDoubleWell(spatialDoubleWellJob("symmetry", 3, 9));
  const center = result.samples[4];
  assert.equal(result.grid.points, 241);
  assert.equal(result.grid.boundary, "dirichlet");
  assert.ok(result.samples.every(sample => sample.states.every(state =>
    Math.abs(state.norm - 1) < 1e-10 && state.residual < 1e-8 &&
    Math.abs(state.leftProbability + state.rightProbability - 1) < 1e-10)));
  assert.ok(result.samples.every(sample => Math.abs(sample.overlap) < 1e-9));
  assert.ok(Math.abs(center.states[0].leftProbability - .5) < 1e-10);
  assert.ok(Math.abs(center.states[1].leftProbability - .5) < 1e-10);
  assert.ok(Math.abs(center.gap - center.model.gap) < 1e-10);
  assert.ok(result.reference.maxGridEnergyDifference < .001);
  assert.ok(result.reference.maxBoxEnergyDifference < 1e-6);
  for (let i = 0; i < 4; i++) {
    const left = result.samples[i], right = result.samples[8 - i];
    assert.ok(Math.abs(left.gap - right.gap) < 1e-9);
    assert.ok(Math.abs(left.states[0].leftProbability - right.states[0].rightProbability) < 1e-9);
  }
  assert.ok(Math.abs(spatialWellPotential(-1.5, 3) - spatialWellPotential(1.5, 3) - 3) < 1e-12);
});

test("fixed two-state basis identifies departure as detuning pushes low states into higher modes", () => {
  const result = computeSpatialDoubleWell(spatialDoubleWellJob("departure", 3, 9));
  assert.equal(result.samples[4].withinGuideTolerance, true);
  const endpoint = result.samples[8];
  assert.equal(endpoint.withinGuideTolerance, false);
  assert.ok(endpoint.leakage > .5);
  assert.ok(endpoint.gapRelativeError > .1);
  assert.ok(endpoint.thirdEnergy > endpoint.states[1].energy);
});

test("saved run reopens only with valid hashes and recomputed scientific arrays; scene retains exact sample", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-spatial-well-"));
  try {
    const store = new SpatialDoubleWellRunStore(root);
    const saved = await store.run(spatialDoubleWellJob("persistence", 2, 5));
    const reopened = await new SpatialDoubleWellRunStore(root).get(saved.runId);
    assert.deepEqual(reopened.samples, saved.samples);
    assert.equal((await store.list()).length, 1);
    const payload = await store.scene(saved.runId, 4);
    const arrays = await verifyScenePayload(payload, digest);
    assert.deepEqual([...arrays.get("potential-values")!], saved.samples[4].potential);
    assert.deepEqual([...arrays.get("density-0")!], saved.samples[4].states[0].density);
    assert.deepEqual([...arrays.get("density-1")!], saved.samples[4].states[1].density);
    assert.equal(payload.scene.provenance.parameters?.sampleIndex, 4);
    assert.equal(payload.scene.provenance.resultSha256, (await store.verified(saved.runId)).resultSha256);
    await assert.rejects(store.scene(saved.runId, 5), /Invalid recorded/);

    const file = join(root, saved.runId, "result.json");
    const text = await readFile(file, "utf8");
    const altered = JSON.parse(text);
    altered.samples[0].states[0].energy += .01;
    const alteredText = JSON.stringify(altered, null, 2) + "\n";
    await writeFile(file, alteredText);
    await assert.rejects(store.get(saved.runId), /integrity/);
    const manifestFile = join(root, saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(alteredText).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(store.get(saved.runId), /scientific consistency/);
    assert.equal((await store.list()).length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
