import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellReturnFidelityRequest } from "../packages/contracts/spatial-well-return-fidelity";
import { spatialWellEigensystem } from "../packages/models/spatial-double-well";
import { simulateSpatialWellRoundtrip } from "../packages/models/spatial-well-interference";
import { spatialReturnFidelity } from "../packages/models/spatial-well-return-fidelity";
import { SpatialWellReturnFidelityRunStore } from "../apps/desktop/main/spatial-well-return-fidelity-runs";
import { makeSpatialWellControlFixture } from "./helpers/spatial-well-control-fixture";

test("coherent overlap is one for an idle roundtrip and ignores global phase", () => {
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240), dx = 10 / 240;
  const ground = spatialWellEigensystem(x, dx, -2, .3).vectors[0];
  const run = simulateSpatialWellRoundtrip(x, dx, .3, -2, 2, ground, 0, 0, 32);
  const final = run.frames[20];
  assert.ok(Math.abs(spatialReturnFidelity(ground, final.real, final.imaginary, dx) - 1) < 1e-10);
  const angle = .73, real = final.real.map((value, i) => value * Math.cos(angle) - final.imaginary[i] * Math.sin(angle)),
    imaginary = final.real.map((value, i) => value * Math.sin(angle) + final.imaginary[i] * Math.cos(angle));
  assert.ok(Math.abs(spatialReturnFidelity(ground, real, imaginary, dx) - 1) < 1e-10);
});

test("saved fidelity distinguishes half-line return and survives fresh reopen", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-return-fidelity-"));
  try {
    const source = await makeSpatialWellControlFixture(root);
    const createStore = () => new SpatialWellReturnFidelityRunStore(join(root, "fidelity"),
      source.robustnessRuns, source.pulses, source.shapes, source.maps, source.barriers);
    const store = createStore();
    await assert.rejects(store.run(spatialWellReturnFidelityRequest(source.robustness.runId,
      "0".repeat(64))), /hash changed/);
    const sourceHash = (await source.robustnessRuns.get(source.robustness.runId)).resultSha256;
    const saved = await store.run(spatialWellReturnFidelityRequest(source.robustness.runId, sourceHash));
    assert.equal(saved.candidates.length, 81);
    assert.equal(saved.offsets.length, 9);
    assert.ok(saved.summary.maxSourceReplayDifference < 1e-9);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    assert.ok(Math.abs(saved.candidates[0].leftProbability - source.pulse.winner.leftProbability) < 1e-9);
    assert.ok(Math.abs(saved.offsets[4].fixedReturnFidelity - saved.candidates[0].returnFidelity) < 1e-9);
    assert.ok(Math.abs(saved.offsets[4].repreparedReturnFidelity - saved.candidates[0].returnFidelity) < 1e-9);
    assert.ok(saved.candidates.every(item => item.returnFidelity >= 0 && item.returnFidelity <= 1 + 1e-7));
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const file = join(root, "fidelity", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.candidates[3].returnFidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
