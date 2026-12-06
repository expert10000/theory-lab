import type { SpatialWellPulseRobustnessResult } from "../contracts/spatial-well-pulse-robustness";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellPulseRobustnessScene(result: SpatialWellPulseRobustnessResult,
  resultSha256: string, cellIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= 9)
    throw new Error("Invalid pulse robustness scene cell");
  const cell = result.cells[cellIndex], frames = cell.frames,
    x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240);
  if (frames.length !== 21 || cell.nominalPreparedTrack.length !== 21)
    throw new Error("Missing pulse robustness playback");
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-robustness-${cellIndex}`,
    title: `Chapter 51 pulse sensitivity · Δa=${cell.barrierOffset}, Δδ=${cell.detuningOffset}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_pulse_robustness", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { cellIndex, barrierOffset: cell.barrierOffset,
        detuningOffset: cell.detuningOffset, pulseHash: result.source.pulseResultSha256,
        shapedHash: result.source.shapedResultSha256, mapHash: result.source.mapResultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled potential / density"],
      units: ["dimensionless", "schematic", "scaled"] },
    camera: { position: [8, -9, 7], target: [0, 0, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D sensitivity grid, not a calibrated noise or measured-device model.", position: [0, 0, 4] },
      { id: "preparation", text: "Density: perturbed ground prepared anew. Tracks compare that preparation with the fixed nominal ground.", position: [0, 1, 4] },
      { id: "source", text: `Verified robustness ${resultSha256.slice(0, 16)}…; pulse ${result.source.pulseResultSha256.slice(0, 16)}…`, position: [0, 2, 4] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const maxDensity = Math.max(...frames.flatMap(frame => frame.density));
  for (const [i, frame] of frames.entries()) {
    const frameId = `robustness-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
    frameIds.push(frameId);
    builder.object(potentialId, `V(x), δ=${frame.detuning.toFixed(3)}, a=${cell.stiffness.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-points`, x.flatMap(position =>
        [position, 0, Math.min(3, spatialWellPotential(position, frame.detuning, cell.stiffness))]),
      3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(densityId, `Perturbed-ground density, frame ${i + 1}`, "polyline",
      await builder.data(`${densityId}-points`, x.flatMap((position, p) =>
        [position, -1, 3 * frame.density[p] / maxDensity]), 3,
      "position / display row / scaled probability density"), "#79d9c1");
    frameObjects.push({ frameId, objects: [potentialId, densityId] });
  }
  await builder.data("physical-times", frames.map(frame => frame.time), 1, "dimensionless time");
  const axis = await builder.data("recorded-axis", frames.map((_, i) => i), 1, "recorded sample");
  const prepared = await builder.data("reprepared-left-track", frames.flatMap((frame, i) =>
    [i, 0, frame.leftProbability]), 3, "recorded sample / row / probability");
  const nominal = await builder.data("nominal-prepared-left-track", cell.nominalPreparedTrack.flatMap((value, i) =>
    [i, 1, value]), 3, "recorded sample / row / probability");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "perturbed-ground-left", positions: prepared },
      { id: "nominal-ground-left", positions: nominal }],
    playback: { startFrame: 0, endFrame: 20, loop: false } };
  return builder.finish();
}
