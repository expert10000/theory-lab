import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellTimingSensitivityRequest } from "../packages/contracts/spatial-well-timing-sensitivity";
import { SpatialWellTimingSensitivityRunStore } from "../apps/desktop/main/spatial-well-timing-sensitivity-runs";
import { makeSpatialWellTimingFixture } from "./helpers/spatial-well-timing-fixture";

test("three shortlist controls save 27 converged timing endpoints with center replay", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-timing-sensitivity-"));
  try {
    const source = await makeSpatialWellTimingFixture(root), saved = source.timing;
    assert.equal(saved.candidates.length, 3);
    assert.deepEqual(saved.candidates.map(item => item.cells.length), [9, 9, 9]);
    assert.ok(saved.summary.maxCenterReplayDifference < 1e-8);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    assert.ok(saved.summary.maxRefinementDifference < .03);
    for (const candidate of saved.candidates) {
      assert.equal(candidate.centerFrames.length, candidate.family === "hold-detuning" ? 25 : 21);
      assert.ok(candidate.cells[4].diagnostics.gridFidelityDifference < .03);
      assert.ok(candidate.summary.maximumFidelity >= candidate.summary.minimumFidelity);
    }
    const createStore = () => new SpatialWellTimingSensitivityRunStore(join(root, "timing"),
      source.shortlists, source.atlases, source.shapes, source.maps, source.barriers);
    await assert.rejects(createStore().run(spatialWellTimingSensitivityRequest(source.shortlist.runId,
      "0".repeat(64))), /hash changed/);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const file = join(root, "timing", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.candidates[0].cells[0].fidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
