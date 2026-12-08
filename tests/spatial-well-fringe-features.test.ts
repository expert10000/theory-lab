import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FINALIST_HOLD_FACTORS,
  type FinalistFringeEndpoint, type SpatialWellFinalistFringesResult } from "../packages/contracts/spatial-well-finalist-fringes";
import { spatialWellFringeFeaturesRequest,
  type SpatialWellFringeFeaturesResult } from "../packages/contracts/spatial-well-fringe-features";
import { computeSpatialWellFringeFeatures, consistentSpatialWellFringeFeatures,
  interferenceForEndpoint } from "../packages/models/spatial-well-fringe-features";
import { SpatialWellFringeFeaturesRunStore } from "../apps/desktop/main/spatial-well-fringe-features-runs";
import type { SpatialWellFinalistFringesRunStore } from "../apps/desktop/main/spatial-well-finalist-fringes-runs";

test("fringe features preserve projector identity, phase, and saved-source integrity", async () => {
  const fidelities = [.2, .3, .5, .8, 1, .8, .5, .3, .2],
    phases = [2.8, 3, -3, -2.8, 0, 2.8, 3, -3, -2.8],
    endpoints = fidelities.map((fidelity, i) => {
      const a = Math.sqrt(fidelity), b = Math.sqrt(1 - fidelity),
        coefficients: FinalistFringeEndpoint["coefficients"] = [
          { real: a, imaginary: 0 },
          { real: b * Math.cos(phases[i]), imaginary: b * Math.sin(phases[i]) }],
        projectorCross = .25,
        interference = interferenceForEndpoint({ coefficients, projectorCross });
      return { holdFactor: FINALIST_HOLD_FACTORS[i], fidelity, coefficients,
        projectorCross, projectorDiagonal: [.5, .5] as [number, number],
        lowPairLeftProbability: .5 + 2 * interference.real };
    }) as FinalistFringeEndpoint[];
  const source = { runId: "fringe-test", source: { selectionRunId: "selection-test",
    selectionResultSha256: "b".repeat(64) }, model: { holdFactors: [...FINALIST_HOLD_FACTORS],
      offsets: Array.from({ length: 5 }, () => ({ barrierOffset: 0, detuningOffset: 0 })) },
    finalists: [{ label: "selected", atlasIndex: 170, cells: Array.from({ length: 5 }, () => ({
      barrierOffset: 0, detuningOffset: 0, endpoints })) }] } as unknown as SpatialWellFinalistFringesResult;
  const request = spatialWellFringeFeaturesRequest(source.runId, "a".repeat(64));
  const values = computeSpatialWellFringeFeatures(request, source), cell = values.finalists[0].cells[0];
  assert.ok(Math.abs(cell.contrast - .8) < 1e-12);
  assert.equal(cell.peakHoldIndex, 4);
  assert.ok(cell.halfHeightWidth !== null && cell.halfHeightWidth > .16 && cell.halfHeightWidth < .17);
  assert.equal(cell.phaseSegmentCount, 2);
  assert.equal(cell.points[4].interferencePhase, null);
  assert.equal(cell.points[4].unwrappedPhase, null);
  assert.ok(Math.abs(cell.points[2].unwrappedPhase! - cell.points[1].unwrappedPhase!) < .5);
  assert.ok(values.summary.maxProjectorIdentityError < 1e-12);
  const original = interferenceForEndpoint(endpoints[1]);
  const flipped = interferenceForEndpoint({ coefficients: [endpoints[1].coefficients[0], {
    real: -endpoints[1].coefficients[1].real,
    imaginary: -endpoints[1].coefficients[1].imaginary }],
    projectorCross: -endpoints[1].projectorCross });
  assert.ok(Math.abs(original.phase! - flipped.phase!) < 1e-12);
  const result = { schema: "quantum-spatial-well-fringe-features-result/v1", runId: "feature-test",
    request, ...values, provenance: { computedAt: new Date().toISOString(),
      solver: "bounded-fringe-feature-extraction/v1" } } as SpatialWellFringeFeaturesResult;
  assert.equal(consistentSpatialWellFringeFeatures(request, source, result), true);
  result.finalists[0].cells[0].contrast += .01;
  assert.equal(consistentSpatialWellFringeFeatures(request, source, result), false);
  const root = await mkdtemp(join(tmpdir(), "qlab-fringe-features-"));
  try {
    let parentHash = request.sourceResultSha256;
    const parent = { get: async (runId: string) => {
      assert.equal(runId, source.runId);
      return { result: source, resultSha256: parentHash };
    } } as SpatialWellFinalistFringesRunStore;
    const createStore = () => new SpatialWellFringeFeaturesRunStore(root, parent),
      saved = await createStore().run(request);
    assert.equal(saved.finalists[0].cells[0].peakHoldIndex, 4);
    assert.deepEqual((await createStore().get(saved.runId)).result, saved);
    parentHash = "b".repeat(64);
    await assert.rejects(createStore().get(saved.runId), /hash changed/);
    parentHash = request.sourceResultSha256;
    const file = join(root, saved.runId, "result.json"), altered = JSON.parse(await readFile(file, "utf8"));
    altered.finalists[0].cells[0].contrast += .01;
    await writeFile(file, JSON.stringify(altered, null, 2) + "\n");
    await assert.rejects(createStore().get(saved.runId), /integrity/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
