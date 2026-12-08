import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellFinalistFringesRequest } from "../packages/contracts/spatial-well-finalist-fringes";
import { computeSpatialWellFinalistFringes } from "../packages/models/spatial-well-finalist-fringes";
import { SpatialWellFinalistFringesRunStore } from "../apps/desktop/main/spatial-well-finalist-fringes-runs";
import { makeSpatialWellSelectionFixture } from "./helpers/spatial-well-selection-fixture";

test("finalist hold fringes replay both controls at 90 saved endpoints", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-finalist-fringes-"));
  try {
    const source = await makeSpatialWellSelectionFixture(root);
    const createStore = () => new SpatialWellFinalistFringesRunStore(join(root, "fringes"),
      source.selections, source.atlases, source.shapes, source.maps, source.barriers);
    const request = spatialWellFinalistFringesRequest(source.selection.runId,
      (await source.selections.get(source.selection.runId)).resultSha256);
    const saved = await createStore().run(request);
    assert.equal(source.selection.selectedAtlasIndex, 170);
    assert.equal(saved.summary.endpointCount, 90);
    assert.equal(saved.finalists.length, 2);
    assert.ok(saved.summary.maxSourceReplayDifference < 1e-8);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    assert.ok(saved.summary.maxRefinementDifference < .03);
    for (const finalist of saved.finalists) {
      assert.equal(finalist.cells.length, 5);
      assert.ok(finalist.cells.every(cell => cell.endpoints.length === 9));
      assert.equal(finalist.paths.length, 3);
      for (const path of finalist.paths) assert.ok([21, 25].includes(path.frames.length));
    }
    const baselineOnly = computeSpatialWellFinalistFringes(request,
      { ...source.selection, selectedAtlasIndex: null,
        evaluations: source.selection.evaluations.filter(item => item.label === "previous-winner") },
      source.atlas, source.shaped, source.map, source.barrier);
    assert.equal(baselineOnly.summary.endpointCount, 45);
    await assert.rejects(createStore().run(spatialWellFinalistFringesRequest(source.selection.runId,
      "0".repeat(64))), /hash changed/);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const file = join(root, "fringes", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.finalists[0].cells[0].endpoints[0].fidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
