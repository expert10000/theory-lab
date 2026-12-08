import { join } from "node:path";
import { spatialWellBarrierJob } from "../../packages/contracts/spatial-well-barriers";
import { spatialWellInterferenceMapRequest } from "../../packages/contracts/spatial-well-interference-map";
import { spatialWellShapedCrossingsRequest } from "../../packages/contracts/spatial-well-shaped-crossings";
import { spatialWellPulseSearchRequest } from "../../packages/contracts/spatial-well-pulse-search";
import { spatialWellPulseRobustnessRequest } from "../../packages/contracts/spatial-well-pulse-robustness";
import { SpatialWellBarrierRunStore } from "../../apps/desktop/main/spatial-well-barrier-runs";
import { SpatialWellInterferenceMapRunStore } from "../../apps/desktop/main/spatial-well-interference-map-runs";
import { SpatialWellShapedCrossingsRunStore } from "../../apps/desktop/main/spatial-well-shaped-crossings-runs";
import { SpatialWellPulseSearchRunStore } from "../../apps/desktop/main/spatial-well-pulse-search-runs";
import { SpatialWellPulseRobustnessRunStore } from "../../apps/desktop/main/spatial-well-pulse-robustness-runs";

export async function makeSpatialWellControlFixture(root: string, maxDetuning = 2) {
  const barriers = new SpatialWellBarrierRunStore(join(root, "barriers"));
  const barrier = await barriers.run(spatialWellBarrierJob("coherent-control-fixture", maxDetuning, 5));
  const maps = new SpatialWellInterferenceMapRunStore(join(root, "maps"), barriers);
  const map = await maps.run(spatialWellInterferenceMapRequest(barrier.runId,
    (await barriers.get(barrier.runId)).resultSha256));
  const shapes = new SpatialWellShapedCrossingsRunStore(join(root, "shapes"), maps, barriers);
  const shaped = await shapes.run(spatialWellShapedCrossingsRequest(map.runId,
    (await maps.get(map.runId)).resultSha256));
  const pulses = new SpatialWellPulseSearchRunStore(join(root, "pulses"), shapes, maps, barriers);
  const pulse = await pulses.run(spatialWellPulseSearchRequest(shaped.runId,
    (await shapes.get(shaped.runId)).resultSha256));
  const robustnessRuns = new SpatialWellPulseRobustnessRunStore(join(root, "robustness"), pulses, shapes, maps, barriers);
  const robustness = await robustnessRuns.run(spatialWellPulseRobustnessRequest(pulse.runId,
    (await pulses.get(pulse.runId)).resultSha256));
  return { barriers, barrier, maps, map, shapes, shaped, pulses, pulse, robustnessRuns, robustness };
}
