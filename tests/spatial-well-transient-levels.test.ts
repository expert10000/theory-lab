import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellFinalistFringesRequest } from "../packages/contracts/spatial-well-finalist-fringes";
import { spatialWellTransientLevelsRequest } from "../packages/contracts/spatial-well-transient-levels";
import { SpatialWellFinalistFringesRunStore } from "../apps/desktop/main/spatial-well-finalist-fringes-runs";
import { SpatialWellTransientLevelsRunStore } from "../apps/desktop/main/spatial-well-transient-levels-runs";
import { makeSpatialWellSelectionFixture } from "./helpers/spatial-well-selection-fixture";

test("instantaneous finalist weights replay saved density paths and reject changed sources", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-transient-levels-"));
  try {
    const source = await makeSpatialWellSelectionFixture(root);
    const fringes = new SpatialWellFinalistFringesRunStore(join(root, "fringes"),
      source.selections, source.atlases, source.shapes, source.maps, source.barriers);
    const fringe = await fringes.run(spatialWellFinalistFringesRequest(source.selection.runId,
      (await source.selections.get(source.selection.runId)).resultSha256));
    const createStore = () => new SpatialWellTransientLevelsRunStore(join(root, "levels"),
      fringes, source.atlases, source.shapes, source.maps);
    const request = spatialWellTransientLevelsRequest(fringe.runId,
      (await fringes.get(fringe.runId)).resultSha256);
    const saved = await createStore().run(request);
    assert.equal(saved.summary.pathCount, 6);
    assert.ok(saved.summary.maxProjectionIdentityError < 1e-8);
    assert.ok(saved.summary.maxDensityReplayDifference < 1e-8);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    for (const finalist of saved.finalists) for (const path of finalist.paths) {
      assert.equal(path.frames.length, fringe.finalists.find(item => item.label === finalist.label)!
        .paths.find(item => item.cellIndex === path.cellIndex && item.holdIndex === path.holdIndex)!.frames.length);
      assert.ok(Math.abs(path.frames[0].p0 - 1) < 1e-8);
      assert.ok(path.maxRecordedPHigher >= path.finalPHigher);
      for (const frame of path.frames)
        assert.ok(Math.abs(frame.p0 + frame.p1 + frame.pHigher - 1) < 1e-7);
    }
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    await assert.rejects(createStore().run(spatialWellTransientLevelsRequest(fringe.runId,
      "0".repeat(64))), /hash changed/);
    const file = join(root, "levels", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.finalists[0].paths[0].frames[1].pHigher += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
