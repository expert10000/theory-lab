import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { spatialWellBarrierJob, type SpatialWellBarrierResult } from "../packages/contracts/spatial-well-barriers";
import { spatialWellDynamicsRequest } from "../packages/contracts/spatial-well-dynamics";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { computeSpatialWellDynamics } from "../packages/models/spatial-well-dynamics";

const source = computeSpatialWellBarriers(spatialWellBarrierJob("independent-source", 3, 5)) as SpatialWellBarrierResult;
const runs = [[1, 2], [1, 4], [3, 4]].map(([barrierIndex, detuningIndex]) =>
  computeSpatialWellDynamics(spatialWellDynamicsRequest("verified-source", "a".repeat(64),
    barrierIndex, detuningIndex), source));
const python = spawnSync(process.execPath,
  [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-dynamics.py")],
  { input: JSON.stringify(runs), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
if (python.stdout) process.stdout.write(python.stdout);
if (python.stderr) process.stderr.write(python.stderr);
if (python.error) throw python.error;
if (python.status !== 0) process.exit(python.status ?? 1);
