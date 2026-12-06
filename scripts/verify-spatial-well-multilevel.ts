import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { spatialWellBarrierJob, type SpatialWellBarrierResult } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest, type SpatialWellInterferenceMapResult } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellMultilevelRequest } from "../packages/contracts/spatial-well-multilevel";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { computeSpatialWellInterferenceMap } from "../packages/models/spatial-well-interference-map";
import { computeSpatialWellMultilevel } from "../packages/models/spatial-well-multilevel";

const barrier = { schema: "quantum-spatial-well-barrier-result/v1", runId: "independent-barrier",
  ...computeSpatialWellBarriers(spatialWellBarrierJob("independent-multilevel", 2, 5)) } as SpatialWellBarrierResult;
const map = { schema: "quantum-spatial-well-interference-map-result/v1", runId: "independent-map",
  ...computeSpatialWellInterferenceMap(spatialWellInterferenceMapRequest(barrier.runId, "a".repeat(64)), barrier),
  provenance: { computedAt: new Date().toISOString(), solver: "midpoint-cn-rate-hold-map/v1" } } as SpatialWellInterferenceMapResult;
const run = computeSpatialWellMultilevel(spatialWellMultilevelRequest(map.runId, "b".repeat(64)), map, barrier);
const python = spawnSync(process.execPath,
  [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-multilevel.py")],
  { input: JSON.stringify({ map, run }), encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
if (python.stdout) process.stdout.write(python.stdout);
if (python.stderr) process.stderr.write(python.stderr);
if (python.error) throw python.error;
if (python.status !== 0) process.exit(python.status ?? 1);
