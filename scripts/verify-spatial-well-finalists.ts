import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spatialWellRobustSelectionRequest } from "../packages/contracts/spatial-well-robust-selection";
import { SpatialWellRobustSelectionRunStore } from "../apps/desktop/main/spatial-well-robust-selection-runs";
import { makeSpatialWellTimingFixture } from "../tests/helpers/spatial-well-timing-fixture";

const root = await mkdtemp(join(tmpdir(), "qlab-independent-finalists-"));
try {
  // The desktop Chapter 51 controls use the full ±3 detuning span; this domain
  // contains both a qualifying selected pulse and the previous pulse winner.
  const source = await makeSpatialWellTimingFixture(root, 3);
  const store = new SpatialWellRobustSelectionRunStore(join(root, "selection"),
    source.timings, source.shortlists, source.atlases, source.pulses, source.shapes,
    source.maps, source.barriers);
  const saved = await store.run(spatialWellRobustSelectionRequest(source.timing.runId,
    (await source.timings.get(source.timing.runId)).resultSha256));
  const verified = await new SpatialWellRobustSelectionRunStore(join(root, "selection"),
    source.timings, source.shortlists, source.atlases, source.pulses, source.shapes,
    source.maps, source.barriers).get(saved.runId);
  const python = spawnSync(process.execPath,
    [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-finalists.py")],
    { input: JSON.stringify({ result: verified.result, resultSha256: verified.resultSha256,
      map: source.map, shaped: source.shaped, atlas: source.atlas,
      barrier: source.barrier }), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (python.stdout) process.stdout.write(python.stdout);
  if (python.stderr) process.stderr.write(python.stderr);
  if (python.error) throw python.error;
  if (python.status !== 0) process.exitCode = python.status ?? 1;
} finally { await rm(root, { recursive: true, force: true }); }
