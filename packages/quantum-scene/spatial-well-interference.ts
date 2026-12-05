import type { SpatialWellInterferenceResult } from "../contracts/spatial-well-interference";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellInterferencePlaybackScene(result: SpatialWellInterferenceResult,
  resultSha256: string, holdIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(holdIndex) || holdIndex < 0 || holdIndex >= result.holds.length)
    throw new Error("Invalid saved round-trip hold");
  const hold = result.holds[holdIndex], { x } = result.grid, frames = hold.frames;
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-roundtrip-${holdIndex}-playback`,
    title: `Chapter 51 double-well return · hold ${hold.holdPhaseGuide.toFixed(2)} rad`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_interference", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { stiffness: result.model.stiffness, holdIndex,
        holdDuration: hold.holdDuration, passageDuration: result.model.passageDuration,
        sourceRunId: result.source.runId, sourceHash: result.source.resultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled display height"],
      units: ["dimensionless", "schematic", "scaled potential / density"] },
    camera: { position: [6, -8, 5], target: [0, -.5, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D forward–hold–return calculation, m=ℏ=1, Dirichlet x=±5. No measured-device claim.", position: [0, 0, 3.8] },
      { id: "scale", text: "Playback axis is saved sample order; exact physical times are separate. Potential clipped at 3; one density-height scale.", position: [0, -1, 3.8] },
      { id: "source", text: `Verified round-trip SHA-256 ${resultSha256.slice(0, 20)}…; barrier hash ${result.source.resultSha256.slice(0, 20)}…`, position: [0, -1, -.5] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const height = 3 / Math.max(...frames.flatMap(frame => frame.density));
  const rawPotential: number[] = [];
  for (const [i, frame] of frames.entries()) {
    const frameId = `return-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
    frameIds.push(frameId);
    const potential = x.map(position => spatialWellPotential(position, frame.detuning, result.model.stiffness));
    rawPotential.push(...potential);
    builder.object(potentialId, `V(x), ${frame.stage}, δ=${frame.detuning.toFixed(3)}`, "polyline",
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
  await builder.data("physical-times", frames.map(frame => frame.time), 1, "dimensionless time");
  const axis = await builder.data("sample-axis", frames.map((_, i) => i), 1, "recorded sample");
  const spatial = await builder.data("spatial-left-track", frames.flatMap((frame, i) =>
    [i, 0, frame.leftProbability]), 3, "recorded sample / display row / probability");
  const projected = await builder.data("two-state-left-track", frames.flatMap((frame, i) =>
    [i, 1, frame.modelLeftProbability]), 3, "recorded sample / display row / probability");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "spatial-left-probability", positions: spatial },
      { id: "two-state-left-probability", positions: projected }],
    playback: { startFrame: 0, endFrame: frames.length - 1, loop: false } };
  return builder.finish();
}
