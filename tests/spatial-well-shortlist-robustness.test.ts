import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellShortlistRobustnessRequest } from "../packages/contracts/spatial-well-shortlist-robustness";
import { SpatialWellShortlistRobustnessRunStore } from "../apps/desktop/main/spatial-well-shortlist-robustness-runs";
import { verifyScenePayload } from "../packages/quantum-scene";
import { makeSpatialWellAtlasFixture } from "./helpers/spatial-well-atlas-fixture";

test("six predeclared atlas controls survive a source-bound nine-offset challenge", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-shortlist-robustness-"));
  try {
    const source = await makeSpatialWellAtlasFixture(root);
    const createStore = () => new SpatialWellShortlistRobustnessRunStore(join(root, "shortlist"),
      source.atlases, source.pulses, source.shapes, source.maps, source.barriers);
    const store = createStore();
    await assert.rejects(store.run(spatialWellShortlistRobustnessRequest(source.atlas.runId,
      "0".repeat(64))), /hash changed/);
    const saved = await store.run(spatialWellShortlistRobustnessRequest(source.atlas.runId,
      (await source.atlases.get(source.atlas.runId)).resultSha256));
    assert.equal(saved.candidates.length, 6);
    assert.deepEqual(saved.candidates.map(item => item.atlasIndex), source.atlas.shortlistIndices);
    assert.deepEqual(saved.candidates.map(item => item.cells.length), [9, 9, 9, 9, 9, 9]);
    assert.ok(saved.summary.maxCenterReplayDifference < 1e-8);
    assert.ok(saved.summary.maxNormError < 1e-7);
    assert.ok(saved.summary.maxWorkResidual < 1e-6);
    for (const item of saved.candidates) {
      assert.equal(item.cells[4].barrierOffset, 0);
      assert.equal(item.cells[4].detuningOffset, 0);
      assert.equal(item.detailed.cellIndex, item.summary.worstRepreparedCellIndex);
      assert.equal(item.detailed.frames.length,
        item.family === "hold-detuning" ? 25 : 21);
      assert.ok(item.detailed.diagnostics.maxGridFidelityDifference < .03);
      assert.ok(item.summary.worstRepreparedFidelity <= item.summary.meanRepreparedFidelity);
    }
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const payload = await store.playback(saved.runId, 0);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.ok([21, 25].includes(payload.scene.time?.frameObjects?.length ?? -1));
    const file = join(root, "shortlist", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.candidates[0].cells[0].reprepared.fidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
