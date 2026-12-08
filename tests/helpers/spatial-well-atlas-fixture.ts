import { join } from "node:path";
import { spatialWellReturnFidelityRequest } from "../../packages/contracts/spatial-well-return-fidelity";
import { spatialWellReturnPhaseRequest } from "../../packages/contracts/spatial-well-return-phase";
import { spatialWellAsymmetricReturnRequest } from "../../packages/contracts/spatial-well-asymmetric-return";
import { spatialWellHoldDetuningRequest } from "../../packages/contracts/spatial-well-hold-detuning";
import { spatialWellControlAtlasRequest } from "../../packages/contracts/spatial-well-control-atlas";
import { SpatialWellReturnFidelityRunStore } from "../../apps/desktop/main/spatial-well-return-fidelity-runs";
import { SpatialWellReturnPhaseRunStore } from "../../apps/desktop/main/spatial-well-return-phase-runs";
import { SpatialWellAsymmetricReturnRunStore } from "../../apps/desktop/main/spatial-well-asymmetric-return-runs";
import { SpatialWellHoldDetuningRunStore } from "../../apps/desktop/main/spatial-well-hold-detuning-runs";
import { SpatialWellControlAtlasRunStore } from "../../apps/desktop/main/spatial-well-control-atlas-runs";
import { makeSpatialWellControlFixture } from "./spatial-well-control-fixture";

export async function makeSpatialWellAtlasFixture(root: string, maxDetuning = 2) {
  const source = await makeSpatialWellControlFixture(root, maxDetuning);
  const fidelities = new SpatialWellReturnFidelityRunStore(join(root, "fidelity"),
    source.robustnessRuns, source.pulses, source.shapes, source.maps, source.barriers);
  const fidelity = await fidelities.run(spatialWellReturnFidelityRequest(source.robustness.runId,
    (await source.robustnessRuns.get(source.robustness.runId)).resultSha256));
  const phases = new SpatialWellReturnPhaseRunStore(join(root, "phase"),
    fidelities, source.pulses, source.shapes, source.maps, source.barriers);
  const phase = await phases.run(spatialWellReturnPhaseRequest(fidelity.runId,
    (await fidelities.get(fidelity.runId)).resultSha256));
  const asymmetrics = new SpatialWellAsymmetricReturnRunStore(join(root, "asymmetric"),
    phases, source.pulses, source.shapes, source.maps, source.barriers);
  const asymmetric = await asymmetrics.run(spatialWellAsymmetricReturnRequest(phase.runId,
    (await phases.get(phase.runId)).resultSha256));
  const holds = new SpatialWellHoldDetuningRunStore(join(root, "hold-detuning"),
    asymmetrics, source.pulses, source.shapes, source.maps, source.barriers);
  const hold = await holds.run(spatialWellHoldDetuningRequest(asymmetric.runId,
    (await asymmetrics.get(asymmetric.runId)).resultSha256));
  const atlases = new SpatialWellControlAtlasRunStore(join(root, "atlas"), holds,
    asymmetrics, phases, fidelities, source.pulses, source.shapes, source.maps, source.barriers);
  const atlas = await atlases.run(spatialWellControlAtlasRequest(hold.runId,
    (await holds.get(hold.runId)).resultSha256));
  return { ...source, fidelities, fidelity, phases, phase, asymmetrics, asymmetric,
    holds, hold, atlases, atlas };
}
