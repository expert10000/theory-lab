import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { SpectrumResult } from "../packages/contracts";
import { coupledWellEnergy, coupledWellFromRun, coupledWellPolarization } from "../packages/models/chapter51-coupled-well";
import { sceneFromResult } from "../packages/quantum-scene/from-result";
import { verifyScenePayload } from "../packages/quantum-scene";

const digest = async (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const result: SpectrumResult = {
  schema: "quantum-result/v1", jobId: "chapter51-job", runId: "chapter51-run", status: "completed", operation: "diagonalize",
  engine: { name: "native", version: "test" }, model: { type: "two_level", parameters: { delta: 0, omega: .36 } },
  spectrum: { eigenvalues: [-.18, .18], units: "normalized", hbar: 1 },
  stateAnalysis: { status: "resolved", gap: .36, threshold: 1e-8, states: [
    { amplitudes: [1 / Math.SQRT2, -1 / Math.SQRT2], populations: [.5, .5], bloch: { x: -1, y: 0, z: 0 }, residualNorm: 0 },
    { amplitudes: [1 / Math.SQRT2, 1 / Math.SQRT2], populations: [.5, .5], bloch: { x: 1, y: 0, z: 0 }, residualNorm: 0 },
  ] }, provenance: { pythonVersion: "test", workerVersion: "test", computedAt: "2026-01-01T00:00:00Z", durationMs: 1 },
};

test("Chapter 51 mapping has the exact minimum gap and opposite far-detuned polarizations", () => {
  assert.equal(coupledWellEnergy(0, .18), .18);
  assert.equal(coupledWellFromRun(result).minimumGap, .36);
  assert.equal(coupledWellPolarization(0, .18), 0);
  assert.ok(coupledWellPolarization(-2, .18)! > .9);
  assert.ok(coupledWellPolarization(2, .18)! < -.9);
  assert.equal(coupledWellPolarization(0, 0), null);
});

test("Chapter 51 scene exports saved levels and eigenstate populations, with an energy-only fallback", async () => {
  const payload = await sceneFromResult(result, null, "a".repeat(64), digest);
  const arrays = await verifyScenePayload(payload, digest);
  assert.deepEqual([...arrays.get("saved-levels")!], [0, 0, -.18, 0, 0, .18]);
  const bars = [...arrays.get("level-0-bar-values")!];
  assert.equal(bars[2], bars[5]);
  assert.ok(bars[2] > 0);
  assert.ok(payload.scene.objects.some(o => o.id === "lower-branch"));
  assert.match(payload.scene.annotations.find(a => a.id === "local-basis")!.text, /not spatial wavefunctions/);
  const old = { ...result, stateAnalysis: undefined };
  const oldPayload = await sceneFromResult(old, null, "a".repeat(64), digest);
  assert.ok(oldPayload.scene.objects.every(o => !o.id.endsWith("populations")));
  assert.ok(oldPayload.scene.annotations.some(a => a.id === "state-unavailable"));
  await assert.rejects(sceneFromResult({ ...result, spectrum: { ...result.spectrum, eigenvalues: [-1, 1] } }, null, "a".repeat(64), digest), /does not match/);
  const wrongState = structuredClone(result);
  if (wrongState.stateAnalysis?.status === "resolved") wrongState.stateAnalysis.states[0].populations = [.6, .4];
  await assert.rejects(sceneFromResult(wrongState, null, "a".repeat(64), digest), /populations are inconsistent/);
});
