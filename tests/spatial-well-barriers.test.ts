import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SPATIAL_WELL_BARRIERS, spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { SpatialWellBarrierRunStore } from "../apps/desktop/main/spatial-well-barrier-runs";

test("barrier study is bounded and resolves decreasing tunnel splitting with separate level isolation", () => {
  assert.throws(() => spatialWellBarrierJob("wide", 3.1, 5), /unbounded/);
  const study = computeSpatialWellBarriers(spatialWellBarrierJob("barrier-science", 3, 9));
  assert.deepEqual(study.barriers.map(row => row.stiffness), [...SPATIAL_WELL_BARRIERS]);
  assert.ok(study.barriers.every((row, i) => i === 0 || row.tunnelGap < study.barriers[i - 1].tunnelGap));
  for (const row of study.barriers) {
    assert.equal(row.samples.length, 9);
    assert.ok(Math.abs(row.samples[4].gap - row.tunnelGap) < 1e-12);
    for (const sample of row.samples) {
      assert.ok(sample.thirdLevelSeparation > .4);
      assert.ok(sample.convergence.gridEnergyDifference < .001);
      assert.ok(sample.convergence.boxEnergyDifference < 1e-6);
      assert.ok(Math.abs(sample.overlap) < 1e-9);
      assert.ok(sample.states.every(state => Math.abs(state.norm - 1) < 1e-9 && state.residual < 1e-8));
      assert.ok(Math.abs(sample.states[0].leftProbability + sample.states[0].rightProbability - 1) < 1e-10);
    }
  }
  assert.ok(study.barriers[3].samples[8].gapRelativeError > study.barriers[3].samples[4].gapRelativeError);
});

test("barrier study persists and rejects altered scientific arrays even after rehash", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-barrier-test-"));
  try {
    const store = new SpatialWellBarrierRunStore(root);
    const saved = await store.run(spatialWellBarrierJob("barrier-save", 2, 5));
    assert.equal((await new SpatialWellBarrierRunStore(root).get(saved.runId)).result.barriers.length, 4);
    assert.equal((await store.list()).length, 1);
    const file = join(root, saved.runId, "result.json");
    const result = JSON.parse(await readFile(file, "utf8"));
    result.barriers[2].samples[3].thirdLevelSeparation += .05;
    const text = JSON.stringify(result, null, 2) + "\n";
    await writeFile(file, text);
    await assert.rejects(store.get(saved.runId), /integrity/);
    const manifestFile = join(root, saved.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestFile, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(text).digest("hex");
    await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(store.get(saved.runId), /scientific consistency/);
    assert.equal((await store.list()).length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});
