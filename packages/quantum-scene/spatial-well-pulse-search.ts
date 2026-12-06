import type { SpatialWellPulseSearchResult } from "../contracts/spatial-well-pulse-search";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellPulseSearchScene(result: SpatialWellPulseSearchResult,
  resultSha256: string, digest: SceneDigest) {
  const { winner, verification } = result, frames = verification.frames,
    x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240);
  if (frames.length !== 21) throw new Error("Missing winning pulse playback");
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-winning-pulse`,
    title: `Chapter 51 bounded pulse · ${winner.shape}, TΔ₀=${winner.factor}, hold ${winner.holdIndex + 1}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_pulse_search", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { shape: winner.shape, rateIndex: winner.rateIndex, holdIndex: winner.holdIndex,
        objective: result.objective.description, shapedHash: result.source.shapedResultSha256,
        mapHash: result.source.mapResultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled potential / density"],
      units: ["dimensionless", "schematic", "scaled"] },
    camera: { position: [8, -9, 7], target: [0, 0, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Best of 81 declared candidate pulses only. Finite 1D calculation; no measured-device claim.", position: [0, 0, 4] },
      { id: "objective", text: `Score = P(L) − 0.25 × outside-low-pair; winner ${winner.score.toFixed(5)}.`, position: [0, 1, 4] },
      { id: "source", text: `Verified search ${resultSha256.slice(0, 16)}…; shaped ${result.source.shapedResultSha256.slice(0, 16)}…`, position: [0, 2, 4] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const maxDensity = Math.max(...frames.flatMap(frame => frame.density));
  for (const [i, frame] of frames.entries()) {
    const frameId = `pulse-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
    frameIds.push(frameId);
    builder.object(potentialId, `V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-points`, x.flatMap(position =>
        [position, 0, Math.min(3, spatialWellPotential(position, frame.detuning, .3))]),
      3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(densityId, `Winning full-grid density, frame ${i + 1}`, "polyline",
      await builder.data(`${densityId}-points`, x.flatMap((position, p) =>
        [position, -1, 3 * frame.density[p] / maxDensity]), 3,
      "position / display row / scaled probability density"), "#79d9c1");
    frameObjects.push({ frameId, objects: [potentialId, densityId] });
  }
  await builder.data("physical-times", frames.map(frame => frame.time), 1, "dimensionless time");
  const axis = await builder.data("recorded-axis", frames.map((_, i) => i), 1, "recorded sample");
  const full = await builder.data("full-left-track", frames.flatMap((frame, i) =>
    [i, 0, frame.leftProbability]), 3, "recorded sample / row / probability");
  const model = await builder.data("two-state-left-track", frames.flatMap((frame, i) =>
    [i, 1, frame.twoStateLeftProbability]), 3, "recorded sample / row / probability");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "full-grid-left", positions: full }, { id: "two-state-left", positions: model }],
    playback: { startFrame: 0, endFrame: 20, loop: false } };
  return builder.finish();
}
