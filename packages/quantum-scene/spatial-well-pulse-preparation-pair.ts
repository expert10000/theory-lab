import type { SpatialWellPulseRobustnessResult } from "../contracts/spatial-well-pulse-robustness";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellPulsePreparationPairScene(result: SpatialWellPulseRobustnessResult,
  resultSha256: string, cellIndex: number, nominalDensities: number[][], digest: SceneDigest) {
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex >= 9)
    throw new Error("Invalid pulse preparation scene cell");
  const cell = result.cells[cellIndex], frames = cell.frames;
  if (frames.length !== 21 || nominalDensities.length !== 21 ||
      nominalDensities.some(values => values.length !== 241))
    throw new Error("Missing paired pulse playback");
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240);
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-preparation-pair-${cellIndex}`,
    title: `Chapter 51 two preparations · Δa=${cell.barrierOffset}, Δδ=${cell.detuningOffset}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_pulse_preparation_pair", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { cellIndex, barrierOffset: cell.barrierOffset, detuningOffset: cell.detuningOffset,
        pulseHash: result.source.pulseResultSha256, shapedHash: result.source.shapedResultSha256,
        mapHash: result.source.mapResultSha256, barrierHash: result.source.barrierResultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "preparation row", "scaled density"],
      units: ["dimensionless", "schematic", "scaled"] },
    camera: { position: [8, -9, 7], target: [0, 0, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D sensitivity, not a measured-device or noise model.", position: [0, 0, 4] },
      { id: "rows", text: "Teal: ground state re-prepared at the perturbed start. Amber: fixed nominal ground state.", position: [0, 1, 4] },
      { id: "drive", text: `Both rows use a=${cell.stiffness.toFixed(3)} and the saved ${result.model.shape} detuning schedule.`, position: [0, 2, 4] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const maxDensity = Math.max(...frames.flatMap(frame => frame.density),
    ...nominalDensities.flat());
  for (const [i, frame] of frames.entries()) {
    const frameId = `preparation-${i}`, preparedId = `prepared-${i}`, nominalId = `nominal-${i}`;
    frameIds.push(frameId);
    builder.object(preparedId, `Re-prepared density, frame ${i + 1}`, "polyline",
      await builder.data(`${preparedId}-points`, x.flatMap((position, p) =>
        [position, -1, 3 * frame.density[p] / maxDensity]), 3,
      "position / preparation row / scaled probability density"), "#79d9c1");
    builder.object(nominalId, `Fixed nominal density, frame ${i + 1}`, "polyline",
      await builder.data(`${nominalId}-points`, x.flatMap((position, p) =>
        [position, 1, 3 * nominalDensities[i][p] / maxDensity]), 3,
      "position / preparation row / scaled probability density"), "#efb578");
    frameObjects.push({ frameId, objects: [preparedId, nominalId] });
  }
  const axis = await builder.data("recorded-axis", frames.map((_, i) => i), 1, "recorded sample");
  const preparedTrack = await builder.data("prepared-left-track", frames.flatMap((frame, i) =>
    [i, -1, frame.leftProbability]), 3, "sample / preparation row / left probability");
  const nominalTrack = await builder.data("nominal-left-track", cell.nominalPreparedTrack.flatMap((value, i) =>
    [i, 1, value]), 3, "sample / preparation row / left probability");
  const detuningTrack = await builder.data("detuning-track", frames.flatMap((frame, i) =>
    [i, 0, frame.detuning]), 3, "sample / drive row / detuning");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "reprepared-left", positions: preparedTrack },
      { id: "fixed-nominal-left", positions: nominalTrack },
      { id: "detuning", positions: detuningTrack }],
    playback: { startFrame: 0, endFrame: 20, loop: false } };
  return builder.finish();
}
