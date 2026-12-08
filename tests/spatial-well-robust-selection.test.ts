import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellRobustSelectionRequest } from "../packages/contracts/spatial-well-robust-selection";
import { SpatialWellRobustSelectionRunStore } from "../apps/desktop/main/spatial-well-robust-selection-runs";
import { makeSpatialWellTimingFixture } from "./helpers/spatial-well-timing-fixture";

test("predeclared robust rule saves held-out finalists and rejects changed sources", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-robust-selection-"));
  try {
    const source = await makeSpatialWellTimingFixture(root);
    const createStore = () => new SpatialWellRobustSelectionRunStore(join(root, "selection"),
      source.timings, source.shortlists, source.atlases, source.pulses, source.shapes,
      source.maps, source.barriers);
    const request = spatialWellRobustSelectionRequest(source.timing.runId,
      (await source.timings.get(source.timing.runId)).resultSha256);
    const saved = await createStore().run(request);
    assert.equal(saved.ranking.length, 6);
    assert.equal(saved.rule.trainingCells, 9);
    assert.equal(saved.rule.heldoutCells, 4);
    assert.ok(saved.evaluations.some(item => item.label === "previous-winner"));
    for (const evaluation of saved.evaluations) {
      assert.equal(evaluation.cells.length, 4);
      assert.ok(evaluation.frames.length >= 21);
      assert.ok(evaluation.cells.every(cell => cell.diagnostics.gridFidelityDifference < .03));
    }
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    await assert.rejects(createStore().run(spatialWellRobustSelectionRequest(source.timing.runId,
      "0".repeat(64))), /hash changed/);
    const file = join(root, "selection", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.evaluations[0].cells[0].reprepared.fidelity += .02;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
