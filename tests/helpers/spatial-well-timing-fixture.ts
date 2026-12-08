import { join } from "node:path";
import { spatialWellShortlistRobustnessRequest } from "../../packages/contracts/spatial-well-shortlist-robustness";
import { spatialWellTimingSensitivityRequest } from "../../packages/contracts/spatial-well-timing-sensitivity";
import { SpatialWellShortlistRobustnessRunStore } from "../../apps/desktop/main/spatial-well-shortlist-robustness-runs";
import { SpatialWellTimingSensitivityRunStore } from "../../apps/desktop/main/spatial-well-timing-sensitivity-runs";
import { makeSpatialWellAtlasFixture } from "./spatial-well-atlas-fixture";

export async function makeSpatialWellTimingFixture(root: string, maxDetuning = 2) {
  const source = await makeSpatialWellAtlasFixture(root, maxDetuning);
  const shortlists = new SpatialWellShortlistRobustnessRunStore(join(root, "shortlist"),
    source.atlases, source.pulses, source.shapes, source.maps, source.barriers);
  const shortlist = await shortlists.run(spatialWellShortlistRobustnessRequest(source.atlas.runId,
    (await source.atlases.get(source.atlas.runId)).resultSha256));
  const timings = new SpatialWellTimingSensitivityRunStore(join(root, "timing"),
    shortlists, source.atlases, source.shapes, source.maps, source.barriers);
  const timing = await timings.run(spatialWellTimingSensitivityRequest(shortlist.runId,
    (await shortlists.get(shortlist.runId)).resultSha256));
  return { ...source, shortlists, shortlist, timings, timing };
}
