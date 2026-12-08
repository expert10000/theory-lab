import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellReturnFidelityRequest } from "../packages/contracts/spatial-well-return-fidelity";
import { spatialWellReturnPhaseRequest } from "../packages/contracts/spatial-well-return-phase";
import { spatialWellAsymmetricReturnRequest } from "../packages/contracts/spatial-well-asymmetric-return";
import { spatialWellHoldDetuningRequest } from "../packages/contracts/spatial-well-hold-detuning";
import { spatialWellEigensystem } from "../packages/models/spatial-double-well";
import { simulateSpatialWellRoundtrip } from "../packages/models/spatial-well-interference";
import { SpatialWellReturnFidelityRunStore } from "../apps/desktop/main/spatial-well-return-fidelity-runs";
import { SpatialWellReturnPhaseRunStore } from "../apps/desktop/main/spatial-well-return-phase-runs";
import { SpatialWellAsymmetricReturnRunStore } from "../apps/desktop/main/spatial-well-asymmetric-return-runs";
import { SpatialWellHoldDetuningRunStore } from "../apps/desktop/main/spatial-well-hold-detuning-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { makeSpatialWellControlFixture } from "./helpers/spatial-well-control-fixture";

test("the hold excursion has explicit connecting ramps and conserves norm and work", () => {
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240), dx = 10 / 240;
  const initial = spatialWellEigensystem(x, dx, -2, .3).vectors[0];
  const run = simulateSpatialWellRoundtrip(x, dx, .3, -2, 2, initial, .4, .2, 32,
    undefined, undefined, "smoothstep", .4, 2.5, .1);
  assert.equal(run.frames.length, 25);
  assert.deepEqual([run.frames[8].detuning, run.frames[10].detuning,
    run.frames[14].detuning, run.frames[16].detuning], [2, 2.5, 2.5, 2]);
  for (const [i, expected] of [[8, .4], [10, .5], [14, .7], [16, .8]])
    assert.ok(Math.abs(run.frames[i].time - expected) < 1e-12);
  assert.ok(Math.max(...run.frames.map(frame => Math.abs(frame.norm - 1))) < 1e-8);
  assert.ok(Math.max(...run.frames.map(frame =>
    Math.abs(frame.energy - run.frames[0].energy - frame.accumulatedWork))) < 1e-6);
});

test("81 hold-detuning controls replay the center and reopen with source hashes", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-hold-detuning-"));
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
    const asymmetricStore = new SpatialWellAsymmetricReturnRunStore(join(root, "asymmetric"),
      phaseStore, source.pulses, source.shapes, source.maps, source.barriers);
    const asymmetric = await asymmetricStore.run(spatialWellAsymmetricReturnRequest(phase.runId,
      (await phaseStore.get(phase.runId)).resultSha256));
    const createStore = () => new SpatialWellHoldDetuningRunStore(join(root, "hold-detuning"),
      asymmetricStore, source.pulses, source.shapes, source.maps, source.barriers);
    const store = createStore();
    await assert.rejects(store.run(spatialWellHoldDetuningRequest(asymmetric.runId,
      "0".repeat(64))), /hash changed/);
    const saved = await store.run(spatialWellHoldDetuningRequest(asymmetric.runId,
      (await asymmetricStore.get(asymmetric.runId)).resultSha256));
    assert.deepEqual(saved.rows.map(row => row.rates.map(rate => rate.points.length)),
      [[9, 9, 9], [9, 9, 9], [9, 9, 9]]);
    assert.equal(saved.detailed.length, 3);
    assert.ok(saved.summary.maxCenterReplayDifference < 1e-9);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const payload = await store.playback(saved.runId, 0);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.equal(payload.scene.time?.frameObjects?.length, 25);
    assert.equal(payload.scene.objects.length, 50);
    const file = join(root, "hold-detuning", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.rows[0].rates[2].points[3].returnFidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
