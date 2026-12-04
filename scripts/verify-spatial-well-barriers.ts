import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { spatialWellBarrierJob } from "../packages/contracts/spatial-well-barriers";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";

const result = computeSpatialWellBarriers(spatialWellBarrierJob("scipy-barriers", 3, 9));
const python = spawnSync(process.execPath,
  [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-barriers.py")],
  { input: JSON.stringify(result), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
if (python.stdout) process.stdout.write(python.stdout);
if (python.stderr) process.stderr.write(python.stderr);
if (python.error) throw python.error;
if (python.status !== 0) process.exit(python.status ?? 1);
