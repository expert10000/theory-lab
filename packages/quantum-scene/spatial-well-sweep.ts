import type { SpatialWellSweepResult } from "../contracts/spatial-well-sweep";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** The two changing curves per frame stay within the bounded QVIS v2 object budget. */
export async function spatialWellSweepPlaybackScene(result: SpatialWellSweepResult, resultSha256: string,
  rateIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(rateIndex) || rateIndex < 0 || rateIndex >= result.rates.length)
    throw new Error("Invalid saved sweep rate");
  const rate = result.rates[rateIndex], { x } = result.grid, frames = rate.frames;
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-sweep-${rateIndex}-playback`,
    title: `Chapter 51 finite-rate double-well passage · TΔ₀=${rate.factor}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_sweep", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { stiffness: result.model.stiffness, duration: rate.duration, rateIndex,
        sourceRunId: result.source.runId, sourceHash: result.source.resultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled display height"],
      units: ["dimensionless", "schematic", "scaled potential / density"] },
    camera: { position: [6, -8, 5], target: [0, -.5, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D time-dependent calculation, m=ℏ=1, Dirichlet x=±5. No measured-device claim.", position: [0, 0, 3.8] },
      { id: "scale", text: "Potential clipped at 3 and one density-height scale for all frames. Exact saved scalars are separate datasets.", position: [0, -1, 3.8] },
      { id: "source", text: `Verified sweep result SHA-256 ${resultSha256.slice(0, 20)}…; source barrier hash ${result.source.resultSha256.slice(0, 20)}…`, position: [0, -1, -.5] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const height = 3 / Math.max(...frames.flatMap(frame => frame.density));
  const rawPotential: number[] = [];
  for (const [i, frame] of frames.entries()) {
    const frameId = `sweep-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
    frameIds.push(frameId);
    const potential = x.map(position => spatialWellPotential(position, frame.detuning, result.model.stiffness));
    rawPotential.push(...potential);
    builder.object(potentialId, `V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-curve`, x.flatMap((position, j) =>
        [position, 0, Math.min(3, potential[j])]), 3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(densityId, `|ψ(x,t)|², t=${frame.time.toPrecision(5)}`, "polyline",
      await builder.data(`${densityId}-curve`, x.flatMap((position, j) =>
        [position, -1, frame.density[j] * height]), 3, "position / display row / scaled density"), "#79d9c1");
    frameObjects.push({ frameId, objects: [potentialId, densityId] });
  }
  await builder.data("raw-potentials", rawPotential, 1, "dimensionless energy, frame-major");
  await builder.data("raw-densities", frames.flatMap(frame => frame.density), 1,
    "inverse dimensionless length, frame-major");
  const axis = await builder.data("time-axis", frames.map(frame => frame.time), 1, "dimensionless time");
  const spatial = await builder.data("spatial-left-track", frames.flatMap(frame =>
    [frame.time, 0, frame.leftProbability]), 3, "time / display row / probability");
  const projected = await builder.data("two-state-left-track", frames.flatMap(frame =>
    [frame.time, 1, frame.modelLeftProbability]), 3, "time / display row / probability");
  scene.time = { axis, unit: "dimensionless time", frameIds, frameObjects,
    tracks: [{ id: "spatial-left-probability", positions: spatial },
      { id: "two-state-left-probability", positions: projected }],
    playback: { startFrame: 0, endFrame: frames.length - 1, loop: false } };
  return builder.finish();
}
