import type { SpatialWellPathwaysResult } from "../contracts/spatial-well-pathways";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellPathwaysScene(result: SpatialWellPathwaysResult, resultSha256: string,
  map: SpatialWellInterferenceMapResult, rateIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(rateIndex) || rateIndex < 0 || rateIndex > 2 ||
      result.source.mapRunId !== map.runId) throw new Error("Invalid pathway scene source");
  const row = result.rows[rateIndex], cell = map.rows[rateIndex].cells[4], { x } = map.grid;
  const indices = Array.from({ length: 11 }, (_, i) => 2 * i);
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-pathways-${rateIndex}`,
    title: `Chapter 51 return pathways · TΔ₀=${row.factor}, π hold`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_pathways", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { rateIndex, holdIndex: 4, movingHash: result.source.movingResultSha256,
        fixedHash: result.source.fixedResultSha256, mapHash: result.source.mapResultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled potential / density"],
      units: ["dimensionless", "schematic", "scaled"] },
    camera: { position: [8, -9, 7], target: [0, 0, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D calculation. Six fixed modes decompose left probability; residual includes omitted modes and cross terms.", position: [0, 0, 4] },
      { id: "source", text: `Verified pathway ${resultSha256.slice(0, 16)}…; map ${result.source.mapResultSha256.slice(0, 16)}…`, position: [0, 1, 4] },
      { id: "samples", text: "11 displayed samples from 21 recorded frames; all projector terms are saved for every frame.", position: [0, 2, 4] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const maxDensity = Math.max(...cell.frames.flatMap(frame => frame.density));
  for (const [displayIndex, savedIndex] of indices.entries()) {
    const frame = cell.frames[savedIndex], frameId = `path-${displayIndex}`,
      potentialId = `potential-${displayIndex}`, densityId = `density-${displayIndex}`;
    frameIds.push(frameId);
    builder.object(potentialId, `V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-points`, x.flatMap(position =>
        [position, 0, Math.min(3, spatialWellPotential(position, frame.detuning, map.model.stiffness))]),
      3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(densityId, `Full-grid density, frame ${savedIndex + 1}`, "polyline",
      await builder.data(`${densityId}-points`, x.flatMap((position, i) =>
        [position, -1, 3 * frame.density[i] / maxDensity]), 3,
      "position / display row / scaled probability density"), "#79d9c1");
    frameObjects.push({ frameId, objects: [potentialId, densityId] });
  }
  await builder.data("physical-times", indices.map(i => cell.frames[i].time), 1, "dimensionless time");
  const axis = await builder.data("recorded-axis", indices, 1, "recorded sample");
  const terms = [
    ["full-left", "leftProbability"], ["low-diagonal", "diagonalLow"],
    ["low-pair-coherence", "lowPairInterference"], ["low-higher-coherence", "lowHigherInterference"],
    ["six-mode-residual", "sixModeResidual"],
  ] as const;
  const tracks = [];
  for (const [trackIndex, [id, key]] of terms.entries()) {
    const positions = await builder.data(`${id}-track`, indices.flatMap(i =>
      [i, trackIndex, row.path.frames[i][key]]), 3,
    "recorded sample / pathway row / signed contribution");
    tracks.push({ id, positions });
  }
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects, tracks,
    playback: { startFrame: 0, endFrame: 10, loop: false } };
  return builder.finish();
}
