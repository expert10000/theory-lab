import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { spatialWellBarrierJob, type SpatialWellBarrierResult } from "../packages/contracts/spatial-well-barriers";
import { spatialWellSweepRequest } from "../packages/contracts/spatial-well-sweep";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { computeSpatialWellSweep } from "../packages/models/spatial-well-sweep";

const source = computeSpatialWellBarriers(spatialWellBarrierJob("independent-sweep-source", 2, 5)) as SpatialWellBarrierResult;
const run = computeSpatialWellSweep(spatialWellSweepRequest("verified-source", "a".repeat(64), 1), source);
const python = spawnSync(process.execPath,
  [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-sweep.py")],
  { input: JSON.stringify({ source, run }), encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
if (python.stdout) process.stdout.write(python.stdout);
if (python.stderr) process.stderr.write(python.stderr);
if (python.error) throw python.error;
if (python.status !== 0) process.exit(python.status ?? 1);
