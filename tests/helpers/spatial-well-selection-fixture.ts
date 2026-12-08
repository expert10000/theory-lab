import { join } from "node:path";
import { spatialWellRobustSelectionRequest } from "../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellRobustSelectionRunStore } from "../../apps/desktop/main/spatial-well-robust-selection-runs";
import { makeSpatialWellTimingFixture } from "./spatial-well-timing-fixture";

export async function makeSpatialWellSelectionFixture(root: string, maxDetuning = 3) {
  const source = await makeSpatialWellTimingFixture(root, maxDetuning);
  const selections = new SpatialWellRobustSelectionRunStore(join(root, "selection"),
    source.timings, source.shortlists, source.atlases, source.pulses, source.shapes,
    source.maps, source.barriers);
  const selection = await selections.run(spatialWellRobustSelectionRequest(source.timing.runId,
    (await source.timings.get(source.timing.runId)).resultSha256));
  return { ...source, selections, selection };
}
