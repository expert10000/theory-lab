import type { SpatialWellMovingBasisResult } from "../contracts/spatial-well-moving-basis";
import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** QVIS bounds the scene to 64 datasets, so every other saved frame is displayed. */
export async function spatialWellMovingBasisScene(result: SpatialWellMovingBasisResult,
  resultSha256: string, map: SpatialWellInterferenceMapResult, rateIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(rateIndex) || rateIndex < 0 || rateIndex >= result.rows.length ||
      result.source.mapRunId !== map.runId)
    throw new Error("Invalid moving-basis scene source");
  const row = result.rows[rateIndex], mapRow = map.rows[rateIndex], { x } = map.grid;
  const indices = Array.from({ length: 11 }, (_, i) => 2 * i);
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-moving-rate-${rateIndex}`,
    title: `Chapter 51 moving low pair · TΔ₀=${row.factor}, π hold`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_moving_basis", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { rateIndex, holdIndex: 4, sourceRunId: result.source.fixedRunId,
        sourceHash: result.source.fixedResultSha256, mapHash: result.source.mapResultSha256,
        barrierHash: result.source.barrierResultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled display height"],
      units: ["dimensionless", "schematic", "scaled potential / density"] },
    camera: { position: [8, -9, 7], target: [0, .3, 1.3], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D moving instantaneous low pair. Connection from changing basis; no measured-device claim.", position: [0, 0, 4] },
      { id: "display", text: "11 displayed samples are every other one of 21 saved frames; physical times are separate.", position: [0, 1, 4] },
      { id: "modes", text: "Mode point rows: ground y=1, first excited y=2. Heights are probability densities on one scale.", position: [0, 2, 4] },
      { id: "source", text: `Verified moving ${resultSha256.slice(0, 16)}…; fixed ${result.source.fixedResultSha256.slice(0, 16)}…; map ${result.source.mapResultSha256.slice(0, 16)}…`, position: [0, 0, -.5] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const maxDensity = Math.max(...row.path.frames.flatMap(frame => [
    ...frame.movingDensity, ...frame.groundModeDensity, ...frame.excitedModeDensity]),
    ...mapRow.cells[4].frames.flatMap(frame => frame.density));
  const densityScale = 3 / maxDensity;
  for (const [displayIndex, savedIndex] of indices.entries()) {
    const frame = row.path.frames[savedIndex], grid = mapRow.cells[4].frames[savedIndex];
    const frameId = `moving-${displayIndex}`, potentialId = `potential-${displayIndex}`,
      gridId = `grid-density-${displayIndex}`, movingId = `moving-density-${displayIndex}`,
      modeId = `instantaneous-modes-${displayIndex}`;
    frameIds.push(frameId);
    const potential = x.map(position => spatialWellPotential(position, frame.detuning, result.model.stiffness));
    builder.object(potentialId, `V(x), ${frame.stage}, δ=${frame.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-points`, x.flatMap((position, i) =>
        [position, 0, Math.min(3, potential[i])]), 3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(gridId, `Full-grid density, t=${frame.time.toPrecision(5)}`, "polyline",
      await builder.data(`${gridId}-points`, x.flatMap((position, i) =>
        [position, -1, grid.density[i] * densityScale]), 3,
      "position / display row / scaled probability density"), "#79d9c1");
    builder.object(movingId, `Moving-pair density, t=${frame.time.toPrecision(5)}`, "polyline",
      await builder.data(`${movingId}-points`, x.flatMap((position, i) =>
        [position, -2, frame.movingDensity[i] * densityScale]), 3,
      "position / display row / scaled probability density"), "#b29cf2");
    builder.object(modeId, `Instantaneous ground and excited mode densities, δ=${frame.detuning.toFixed(3)}`,
      "point-cloud", await builder.data(`${modeId}-points`, [
        ...x.flatMap((position, i) => [position, 1, frame.groundModeDensity[i] * densityScale]),
        ...x.flatMap((position, i) => [position, 2, frame.excitedModeDensity[i] * densityScale])],
      3, "position / mode row / scaled probability density"), "#efb578");
    frameObjects.push({ frameId, objects: [potentialId, gridId, movingId, modeId] });
  }
  await builder.data("physical-times", indices.map(i => row.path.frames[i].time), 1, "dimensionless time");
  const axis = await builder.data("recorded-sample-axis", indices, 1, "recorded sample");
  const gridTrack = await builder.data("grid-left-track", indices.flatMap(i =>
    [i, 0, mapRow.cells[4].frames[i].leftProbability]), 3, "recorded sample / row / probability");
  const movingTrack = await builder.data("moving-left-track", indices.flatMap(i =>
    [i, 1, row.path.frames[i].leftProbability]), 3, "recorded sample / row / probability");
  const groundTrack = await builder.data("moving-ground-track", indices.flatMap(i =>
    [i, 2, row.path.frames[i].groundWeight]), 3, "recorded sample / row / probability");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "full-grid-left", positions: gridTrack },
      { id: "moving-left", positions: movingTrack },
      { id: "moving-ground", positions: groundTrack }],
    playback: { startFrame: 0, endFrame: indices.length - 1, loop: false } };
  return builder.finish();
}
