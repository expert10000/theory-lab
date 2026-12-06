import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { spatialWellBarrierJob, type SpatialWellBarrierResult } from "../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest, type SpatialWellInterferenceMapResult } from "../packages/contracts/spatial-well-interference-map";
import { spatialWellShapedCrossingsRequest, type SpatialWellShapedCrossingsResult } from "../packages/contracts/spatial-well-shaped-crossings";
import { spatialWellPulseSearchRequest, type SpatialWellPulseSearchResult } from "../packages/contracts/spatial-well-pulse-search";
import { spatialWellPulseRobustnessRequest } from "../packages/contracts/spatial-well-pulse-robustness";
import { computeSpatialWellBarriers } from "../packages/models/spatial-well-barriers";
import { computeSpatialWellInterferenceMap } from "../packages/models/spatial-well-interference-map";
import { computeSpatialWellShapedCrossings } from "../packages/models/spatial-well-shaped-crossings";
import { computeSpatialWellPulseSearch } from "../packages/models/spatial-well-pulse-search";
import { computeSpatialWellPulseRobustness } from "../packages/models/spatial-well-pulse-robustness";

const barrier = { schema: "quantum-spatial-well-barriers-result/v1", runId: "independent-barrier",
  ...computeSpatialWellBarriers(spatialWellBarrierJob("independent-robustness", 2, 5)) } as SpatialWellBarrierResult;
const map = { schema: "quantum-spatial-well-interference-map-result/v1", runId: "independent-map",
  ...computeSpatialWellInterferenceMap(spatialWellInterferenceMapRequest(barrier.runId, "a".repeat(64)), barrier) } as SpatialWellInterferenceMapResult;
const shaped = { schema: "quantum-spatial-well-shaped-crossings-result/v1", runId: "independent-shapes",
  ...computeSpatialWellShapedCrossings(spatialWellShapedCrossingsRequest(map.runId, "b".repeat(64)), map, barrier) } as SpatialWellShapedCrossingsResult;
const pulse = { schema: "quantum-spatial-well-pulse-search-result/v1", runId: "independent-pulse",
  ...computeSpatialWellPulseSearch(spatialWellPulseSearchRequest(shaped.runId, "c".repeat(64)), shaped, map, barrier) } as SpatialWellPulseSearchResult;
const robustness = computeSpatialWellPulseRobustness(spatialWellPulseRobustnessRequest(pulse.runId, "d".repeat(64)),
  pulse, shaped, map, barrier);
const python = spawnSync(process.execPath,
  [resolve("scripts/python.mjs"), resolve("scripts/verify-spatial-well-pulse-robustness.py")],
  { input: JSON.stringify({ barrier, map, shaped, pulse, robustness }), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
if (python.stdout) process.stdout.write(python.stdout);
if (python.stderr) process.stderr.write(python.stderr);
if (python.error) throw python.error;
if (python.status !== 0) process.exit(python.status ?? 1);
