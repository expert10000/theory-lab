import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpatialWellRobustSelectionResult } from "../packages/contracts/spatial-well-robust-selection";
import { spatialWellRobustComparisonScene } from "../packages/quantum-scene/spatial-well-robust-comparison";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("paired finalist scene aligns progress, shares scale, and rejects altered exports", async () => {
  const density = Array.from({ length: 241 }, (_, i) => Math.exp(-(((i - 90) / 30) ** 2)));
  const frames = Array.from({ length: 21 }, (_, i) => ({ time: i / 2, detuning: i / 20,
    density, leftProbability: .6, targetFidelity: 1 - i / 100, overlapPhase: i / 20,
    norm: 1, energy: 1, accumulatedWork: 0 }));
  const selected = { label: "selected", atlasIndex: 2, family: "shaped", cells: [
    { barrierOffset: -.015, detuningOffset: -.075 }], frames };
  const original = { ...selected, label: "previous-winner", atlasIndex: 0,
    frames: frames.map(item => ({ ...item, density: item.density.map(v => v * .8) })) };
  const result = { runId: "scene-finalists", selectedAtlasIndex: 2, previousWinnerAtlasIndex: 0,
    evaluations: [selected, original], provenance: { computedAt: "2026-12-08T00:00:00.000Z",
      solver: "bounded-heldout-minimax/v1" }, source: { timingResultSha256: "a".repeat(64),
      atlasResultSha256: "b".repeat(64) } } as unknown as SpatialWellRobustSelectionResult;
  const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
  const payload = await spatialWellRobustComparisonScene(result, "c".repeat(64), digest);
  assert.equal(payload.scene.time?.frameIds.length, 11);
  assert.equal(payload.scene.time?.frameObjects?.length, 11);
  assert.equal(payload.scene.time?.tracks.length, 4);
  assert.equal(payload.scene.objects.length, 44);
  const noQualifier = { ...result, selectedAtlasIndex: null,
    evaluations: [result.evaluations[1]] } as SpatialWellRobustSelectionResult;
  const baseline = await spatialWellRobustComparisonScene(noQualifier, "d".repeat(64), digest);
  assert.equal(baseline.scene.objects.length, 22);
  assert.equal(baseline.scene.time?.tracks.length, 2);
  const root = await mkdtemp(join(tmpdir(), "qlab-comparison-scene-"));
  try {
    const directory = await writeSceneBundle(payload, root);
    assert.deepEqual((await readSceneBundle(directory)).scene, payload.scene);
    await writeFile(join(directory, payload.scene.datasets[0].path), "tampered");
    await assert.rejects(readSceneBundle(directory), /integrity|size/i);
  } finally { await rm(root, { recursive: true, force: true }); }
});
