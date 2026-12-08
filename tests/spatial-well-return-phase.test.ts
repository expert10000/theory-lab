import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellReturnFidelityRequest } from "../packages/contracts/spatial-well-return-fidelity";
import { spatialWellReturnPhaseRequest } from "../packages/contracts/spatial-well-return-phase";
import { projectReturnFrame } from "../packages/models/spatial-well-return-phase";
import { spatialWellEigensystem } from "../packages/models/spatial-double-well";
import { simulateSpatialWellRoundtrip } from "../packages/models/spatial-well-interference";
import { SpatialWellReturnFidelityRunStore } from "../apps/desktop/main/spatial-well-return-fidelity-runs";
import { SpatialWellReturnPhaseRunStore } from "../apps/desktop/main/spatial-well-return-phase-runs";
import { makeSpatialWellControlFixture } from "./helpers/spatial-well-control-fixture";

test("left projector and interference phase survive an eigenvector sign flip", () => {
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240), dx = 10 / 240;
  const modes = spatialWellEigensystem(x, dx, -2, .3).vectors;
  const initial = modes[0].map((value, i) => (value + modes[1][i]) / Math.SQRT2);
  const run = simulateSpatialWellRoundtrip(x, dx, .3, -2, 2, initial, .4, .2, 32);
  const frame = run.frames[8];
  const first = projectReturnFrame(x, dx, modes[0], modes[1], frame.real,
    frame.imaginary, frame.norm, frame.leftProbability);
  const flipped = projectReturnFrame(x, dx, modes[0], modes[1].map(value => -value), frame.real,
    frame.imaginary, frame.norm, frame.leftProbability);
  assert.ok(Math.abs(first.values.lowProjectedLeft - flipped.values.lowProjectedLeft) < 1e-12);
  assert.ok(Math.abs(first.values.lowInterferenceLeft - flipped.values.lowInterferenceLeft) < 1e-12);
  assert.ok(Math.abs((first.values.interferencePhase ?? 0) - (flipped.values.interferencePhase ?? 0)) < 1e-12);
  assert.ok(first.projectedIdentityError < 1e-10);
});

test("three source-bound phase paths reconstruct their projected left probability", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-return-phase-"));
  try {
    const source = await makeSpatialWellControlFixture(root);
    const fidelityStore = new SpatialWellReturnFidelityRunStore(join(root, "fidelity"),
      source.robustnessRuns, source.pulses, source.shapes, source.maps, source.barriers);
    const fidelity = await fidelityStore.run(spatialWellReturnFidelityRequest(source.robustness.runId,
      (await source.robustnessRuns.get(source.robustness.runId)).resultSha256));
    const createStore = () => new SpatialWellReturnPhaseRunStore(join(root, "phase"),
      fidelityStore, source.pulses, source.shapes, source.maps, source.barriers);
    const store = createStore();
    await assert.rejects(store.run(spatialWellReturnPhaseRequest(fidelity.runId, "0".repeat(64))), /hash changed/);
    const saved = await store.run(spatialWellReturnPhaseRequest(fidelity.runId,
      (await fidelityStore.get(fidelity.runId)).resultSha256));
    assert.equal(saved.paths.length, 3);
    assert.equal(new Set(saved.paths.map(path => path.candidateIndex)).size, 3);
    for (const path of saved.paths) {
      assert.equal(path.frames.length, 21);
      for (const frame of path.frames) {
        assert.ok(Math.abs(frame.leftProbability - frame.lowDiagonalLeft -
          frame.lowInterferenceLeft - frame.higherModeResidualLeft) < 1e-10);
        assert.ok(Math.abs(frame.groundWeight + frame.excitedWeight + frame.outsideLowPair - frame.norm) < 1e-8);
      }
      assert.ok(Math.abs(path.finalFidelity - fidelity.candidates[path.candidateIndex].returnFidelity) < 1e-9);
    }
    assert.ok(saved.diagnostics.maxProjectedIdentityError < 1e-9);
    assert.ok(saved.diagnostics.maxSignFlipDifference < 1e-12);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const file = join(root, "phase", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.paths[0].frames[10].lowInterferenceLeft += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
