import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { spatialWellBarrierJob, type SpatialWellBarrierResult } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest, type SpatialWellInterferenceMapResult } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellShapedCrossingsRequest, type SpatialWellShapedCrossingsResult } from "../packages/contracts/spatial-well-shaped-crossings";
import { spatialWellPulseSearchRequest } from "../packages/contracts/spatial-well-pulse-search";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { computeSpatialWellInterferenceMap } from "../packages/models/spatial-well-interference-map";
import { computeSpatialWellShapedCrossings } from "../packages/models/spatial-well-shaped-crossings";
import { computeSpatialWellPulseSearch } from "../packages/models/spatial-well-pulse-search";

const barrier = { schema: "quantum-spatial-well-barriers-result/v1", runId: "independent-barrier",
  ...computeSpatialWellBarriers(spatialWellBarrierJob("independent-pulse-source", 2, 5)) } as SpatialWellBarrierResult;
const mapRequest = spatialWellInterferenceMapRequest(barrier.runId, "a".repeat(64));
const map = { schema: "quantum-spatial-well-interference-map-result/v1", runId: "independent-map",
  ...computeSpatialWellInterferenceMap(mapRequest, barrier) } as SpatialWellInterferenceMapResult;
const shapedRequest = spatialWellShapedCrossingsRequest(map.runId, "b".repeat(64));
const shaped = { schema: "quantum-spatial-well-shaped-crossings-result/v1", runId: "independent-shapes",
  ...computeSpatialWellShapedCrossings(shapedRequest, map, barrier) } as SpatialWellShapedCrossingsResult;
const pulse = computeSpatialWellPulseSearch(spatialWellPulseSearchRequest(shaped.runId, "c".repeat(64)),
  shaped, map, barrier);
const python = spawnSync(process.execPath,
  [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-pulse-search.py")],
  { input: JSON.stringify({ barrier, map, shaped, pulse }), encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
if (python.stdout) process.stdout.write(python.stdout);
if (python.stderr) process.stderr.write(python.stderr);
if (python.error) throw python.error;
if (python.status !== 0) process.exit(python.status ?? 1);
