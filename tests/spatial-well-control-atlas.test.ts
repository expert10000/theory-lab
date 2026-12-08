import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spatialWellControlAtlasRequest } from "../packages/contracts/spatial-well-control-atlas";
import { SpatialWellControlAtlasRunStore } from "../apps/desktop/main/spatial-well-control-atlas-runs";
import { replaySpatialWellAtlasCandidate } from "../packages/models/spatial-well-control-atlas";
import { verifyScenePayload } from "../packages/quantum-scene";
import { makeSpatialWellAtlasFixture } from "./helpers/spatial-well-atlas-fixture";

test("243 source-bound controls form a nondominated atlas and replay chosen paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-control-atlas-"));
  try {
    const source = await makeSpatialWellAtlasFixture(root), saved = source.atlas;
    assert.equal(saved.candidates.length, 243);
    assert.deepEqual(saved.candidates.filter(item => item.family === "shaped").length, 81);
    assert.deepEqual(saved.candidates.filter(item => item.family === "asymmetric").length, 81);
    assert.deepEqual(saved.candidates.filter(item => item.family === "hold-detuning").length, 81);
    assert.ok(saved.nondominatedIndices.length > 0);
    assert.equal(saved.shortlistIndices.length, 6);
    assert.equal(new Set(saved.shortlistIndices).size, 6);
    for (const index of saved.nondominatedIndices) assert.equal(saved.candidates[index].nondominated, true);
    for (const index of [0, 100, 200]) {
      const candidate = saved.candidates[index];
      const frames = replaySpatialWellAtlasCandidate(candidate, source.pulse,
        source.shaped, source.map, source.barrier);
      assert.equal(frames.length, candidate.family === "hold-detuning" ? 25 : 21);
      assert.ok(Math.max(...frames.map(frame => Math.abs(frame.norm - 1))) < 1e-7);
    }
    const createStore = () => new SpatialWellControlAtlasRunStore(join(root, "atlas"),
      source.holds, source.asymmetrics, source.phases, source.fidelities,
      source.pulses, source.shapes, source.maps, source.barriers);
    await assert.rejects(createStore().run(spatialWellControlAtlasRequest(source.hold.runId,
      "0".repeat(64))), /hash changed/);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    const payload = await source.atlases.playback(saved.runId, saved.shortlistIndices[0]);
    await verifyScenePayload(payload, async bytes => createHash("sha256").update(bytes).digest("hex"));
    assert.ok([21, 25].includes(payload.scene.time?.frameObjects?.length ?? -1));
    const file = join(root, "atlas", saved.runId, "result.json");
    const changed = JSON.parse(await readFile(file, "utf8"));
    changed.candidates[4].fidelity += .01;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
