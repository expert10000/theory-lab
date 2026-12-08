import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpatialWellFinalistFringesResult } from "../packages/contracts/spatial-well-finalist-fringes";
import { spatialWellFringePlaybackScene } from "../packages/quantum-scene/spatial-well-fringe-playback";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("three saved fringe paths keep one scale and verified bundle contents", async () => {
  const density = Array.from({ length: 241 }, (_, i) => Math.exp(-(((i - 90) / 30) ** 2)));
  const finalist = (label: "selected" | "previous-winner", count: number) => ({
    label, atlasIndex: label === "selected" ? 170 : 0,
    cells: [{ barrierOffset: 0, detuningOffset: 0, endpoints: [{ holdFactor: 1 }] }],
    paths: Array.from({ length: 3 }, (_, pathIndex) => ({ cellIndex: 0, holdIndex: 0,
      frames: Array.from({ length: count }, (_, i) => ({ time: i / 2,
        detuning: i / count, density: density.map(v => v * (pathIndex === 2 ? 1.5 : 1)),
        targetFidelity: 1 - i / (2 * count), leftProbability: .7 - i / (4 * count) })) }))
  });
  const result = { runId: "fringe-playback", finalists: [finalist("selected", 25),
    finalist("previous-winner", 21)], source: { selectionResultSha256: "a".repeat(64),
      atlasResultSha256: "b".repeat(64) }, provenance: { computedAt: "2026-12-08T00:00:00.000Z",
      solver: "bounded-finalist-hold-fringes/v1" } } as SpatialWellFinalistFringesResult;
  const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  for (let pathIndex = 0; pathIndex < 3; pathIndex++) {
    const payload = await spatialWellFringePlaybackScene(result, "c".repeat(64), pathIndex, digest);
    assert.equal(payload.scene.time?.frameIds.length, 11);
    assert.equal(payload.scene.time?.tracks.length, 4);
    assert.equal(payload.scene.objects.length, 44);
    assert.equal(payload.scene.provenance.parameters?.densityScale, 1.5);
    const root = await mkdtemp(join(tmpdir(), "qlab-fringe-scene-"));
    try {
      const directory = await writeSceneBundle(payload, root);
      assert.deepEqual((await readSceneBundle(directory)).scene, payload.scene);
      await writeFile(join(directory, payload.scene.datasets[0].path), "tampered");
      await assert.rejects(readSceneBundle(directory), /integrity|size/i);
    } finally { await rm(root, { recursive: true, force: true }); }
  }
  await assert.rejects(spatialWellFringePlaybackScene(result, "c".repeat(64), 3, digest), /selection/);
});
