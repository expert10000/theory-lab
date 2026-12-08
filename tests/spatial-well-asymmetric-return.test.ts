import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellReturnFidelityRequest } from "../packages/contracts/spatial-well-return-fidelity";
import { spatialWellReturnPhaseRequest } from "../packages/contracts/spatial-well-return-phase";
import { spatialWellAsymmetricReturnRequest } from "../packages/contracts/spatial-well-asymmetric-return";
import { spatialWellEigensystem } from "../packages/models/spatial-double-well";
import { simulateSpatialWellRoundtrip } from "../packages/models/spatial-well-interference";
import { SpatialWellReturnFidelityRunStore } from "../apps/desktop/main/spatial-well-return-fidelity-runs";
import { SpatialWellReturnPhaseRunStore } from "../apps/desktop/main/spatial-well-return-phase-runs";
import { SpatialWellAsymmetricReturnRunStore } from "../apps/desktop/main/spatial-well-asymmetric-return-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";
import { makeSpatialWellControlFixture } from "./helpers/spatial-well-control-fixture";

test("forward and return durations are independent while the symmetric default remains identical", () => {
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240), dx = 10 / 240;
  const initial = spatialWellEigensystem(x, dx, -2, .3).vectors[0];
  const baseline = simulateSpatialWellRoundtrip(x, dx, .3, -2, 2, initial, .4, .2, 32,
    undefined, undefined, "smoothstep");
  const explicit = simulateSpatialWellRoundtrip(x, dx, .3, -2, 2, initial, .4, .2, 32,
    undefined, undefined, "smoothstep", .4);
  const asymmetric = simulateSpatialWellRoundtrip(x, dx, .3, -2, 2, initial, .4, .2, 32,
    undefined, undefined, "smoothstep", .7);
  assert.deepEqual(explicit.frames, baseline.frames);
  assert.ok(Math.abs(asymmetric.frames[20].time - 1.3) < 1e-12);
  assert.ok(Math.abs(asymmetric.frames[8].time - .4) < 1e-12);
  assert.ok(Math.abs(asymmetric.frames[12].time - .6) < 1e-12);
  assert.ok(Math.abs(asymmetric.frames[20].norm - 1) < 1e-9);
});

test("81 asymmetric controls replay the symmetric diagonal and save three scene paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-asymmetric-return-"));
  try {
    const source = await makeSpatialWellControlFixture(root);
    const fidelityStore = new SpatialWellReturnFidelityRunStore(join(root, "fidelity"),
      source.robustnessRuns, source.pulses, source.shapes, source.maps, source.barriers);
    const fidelity = await fidelityStore.run(spatialWellReturnFidelityRequest(source.robustness.runId,
      (await source.robustnessRuns.get(source.robustness.runId)).resultSha256));
    const phaseStore = new SpatialWellReturnPhaseRunStore(join(root, "phase"),
      fidelityStore, source.pulses, source.shapes, source.maps, source.barriers);
    const phase = await phaseStore.run(spatialWellReturnPhaseRequest(fidelity.runId,
      (await fidelityStore.get(fidelity.runId)).resultSha256));
    const createStore = () => new SpatialWellAsymmetricReturnRunStore(join(root, "asymmetric"),
      phaseStore, source.pulses, source.shapes, source.maps, source.barriers);
    const store = createStore();
    await assert.rejects(store.run(spatialWellAsymmetricReturnRequest(phase.runId, "0".repeat(64))), /hash changed/);
    const saved = await store.run(spatialWellAsymmetricReturnRequest(phase.runId,
      (await phaseStore.get(phase.runId)).resultSha256));
    assert.equal(saved.rows.length, 3);
    assert.deepEqual(saved.rows.map(row => row.returnRates.map(rate => rate.points.length)),
      [[9, 9, 9], [9, 9, 9], [9, 9, 9]]);
    assert.equal(saved.detailed.length, 3);
    assert.ok(saved.summary.maxDiagonalReplayDifference < 1e-9);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    for (const [i, path] of saved.detailed.entries()) {
      assert.equal(path.frames.length, 21);
      assert.deepEqual([path.forwardFactor, path.returnFactor], [[1, 12], [4, 4], [12, 1]][i]);
      assert.ok(path.diagnostics.maxHalvedStepLeftDifference < .02);
      assert.ok(path.diagnostics.maxGridFidelityDifference < .03);
    }
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const payload = await store.playback(saved.runId, 0);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 21);
    assert.equal(payload.scene.objects.length, 42);
    const bundle = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(bundle)).scene.time?.frameObjects, payload.scene.time?.frameObjects);
    const file = join(root, "asymmetric", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.rows[0].returnRates[2].points[3].returnFidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
