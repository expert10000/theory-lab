import { spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spatialWellFinalistFringesRequest } from "../packages/contracts/spatial-well-finalist-fringes";
import { SpatialWellFinalistFringesRunStore } from "../apps/desktop/main/spatial-well-finalist-fringes-runs";
import { makeSpatialWellSelectionFixture } from "../tests/helpers/spatial-well-selection-fixture";

const root = await mkdtemp(join(tmpdir(), "qlab-independent-finalist-fringes-"));
try {
  const source = await makeSpatialWellSelectionFixture(root);
  const createStore = () => new SpatialWellFinalistFringesRunStore(join(root, "fringes"),
    source.selections, source.atlases, source.shapes, source.maps, source.barriers);
  const saved = await createStore().run(spatialWellFinalistFringesRequest(source.selection.runId,
    (await source.selections.get(source.selection.runId)).resultSha256));
  // Cold get verifies the fringe result and the entire saved ancestor hash chain.
  const verified = await createStore().get(saved.runId);
  const python = spawnSync(process.execPath,
    [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-finalist-fringes.py")],
    { input: JSON.stringify({ result: verified.result, resultSha256: verified.resultSha256,
      selection: source.selection, map: source.map, shaped: source.shaped,
      atlas: source.atlas, barrier: source.barrier }), encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024 });
  if (python.stdout) process.stdout.write(python.stdout);
  if (python.stderr) process.stderr.write(python.stderr);
  if (python.error) throw python.error;
  if (python.status !== 0) process.exitCode = python.status ?? 1;
} finally { await rm(root, { recursive: true, force: true }); }
