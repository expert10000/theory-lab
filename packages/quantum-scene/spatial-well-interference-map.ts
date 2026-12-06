import type { SpatialWellInterferenceMapResult } from "../contracts/spatial-well-interference-map";
import type { SpatialWellMultilevelResult } from "../contracts/spatial-well-multilevel";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellInterferenceMapScene(result: SpatialWellInterferenceMapResult,
  resultSha256: string, rateIndex: number, holdIndex: number, digest: SceneDigest,
  multilevel?: { result: SpatialWellMultilevelResult; resultSha256: string }) {
  if (!Number.isInteger(rateIndex) || rateIndex < 0 || rateIndex >= result.rows.length ||
      !Number.isInteger(holdIndex) || holdIndex < 0 || holdIndex >= result.rows[rateIndex].cells.length)
    throw new Error("Invalid saved rate–hold cell");
  const row = result.rows[rateIndex], cell = row.cells[holdIndex], { x } = result.grid, frames = cell.frames;
  if (multilevel && (holdIndex !== 4 || multilevel.result.source.mapRunId !== result.runId ||
      multilevel.result.source.mapResultSha256 !== resultSha256))
    throw new Error("Multilevel playback source mismatch");
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${multilevel?.result.runId ?? result.runId}-rate-${rateIndex}-hold-${holdIndex}`,
    title: `Chapter 51 ${multilevel ? "multilevel check" : "return map"} · TΔ₀=${row.factor}, hold ${cell.holdPhaseGuide.toFixed(2)} rad`,
    provenance: { kind: "numerical-result", runId: multilevel?.result.runId ?? result.runId,
      jobId: multilevel?.result.runId ?? result.runId,
      model: multilevel ? "spatial_well_multilevel" : "spatial_well_interference_map", engine: "native",
      engineVersion: multilevel?.result.provenance.solver ?? result.provenance.solver,
      computedAt: multilevel?.result.provenance.computedAt ?? result.provenance.computedAt,
      resultSha256: multilevel?.resultSha256 ?? resultSha256, adapter: "qvis/1",
      parameters: { stiffness: result.model.stiffness, rateIndex, holdIndex,
        passageDuration: row.passageDuration, holdDuration: cell.holdDuration,
        sourceRunId: result.source.runId, sourceHash: result.source.resultSha256 } },
    coordinates: { handedness: "right",
      axes: [multilevel ? "position x / scaled recorded sample" : "position x", "display row", "scaled display height"],
      units: [multilevel ? "dimensionless / sample index" : "dimensionless", "schematic",
        multilevel ? "scaled potential / density / probability" : "scaled potential / density"] },
    camera: multilevel ? { position: [10, -13, 11], target: [0, 4, 1.2], up: [0, 0, 1] } :
      { position: [6, -8, 5], target: [0, -.5, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D forward–hold–return map, m=ℏ=1, Dirichlet x=±5. No measured-device claim.", position: [0, 0, 3.8] },
      { id: "scale", text: "Playback axis is saved sample order; exact physical times are separate. Potential clipped at 3; one density-height scale.", position: [0, -1, 3.8] },
      { id: "source", text: `Verified map SHA-256 ${resultSha256.slice(0, 20)}…; barrier hash ${result.source.resultSha256.slice(0, 20)}…`, position: [0, -1, -.5] },
      ...(multilevel ? [{ id: "multilevel", text: "Fixed zero-detuning 2/4/6-level benchmark; tracks show saved probabilities. Finite 1D calculation.", position: [0, 2, 3.8] as [number, number, number] }] : []),
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const height = 3 / Math.max(...frames.flatMap(frame => frame.density));
  const rawPotential: number[] = [];
  for (const [i, frame] of frames.entries()) {
    const frameId = `map-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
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
  const tracks = [{ id: "spatial-left-probability", positions: spatial },
    { id: "two-state-left-probability", positions: projected }];
  if (multilevel) {
    const path = multilevel.result.rows[rateIndex].path;
    const colors = ["#efb578", "#b29cf2", "#79d9c1"];
    const sampleX = (i: number) => -5 + i * 10 / 20;
    for (const [index, size] of ([2, 4, 6] as const).entries()) {
      const saved = path.models[size].frames, id = `fixed-${size}-left`;
      builder.object(id, `Fixed ${size}-level P(L)`, "polyline",
        await builder.data(`${id}-curve`, saved.flatMap((frame, i) =>
          [sampleX(i), 2 + index, frame.leftProbability * 3]), 3, "scaled sample / model row / 3× probability"), colors[index]);
      tracks.push({ id, positions: await builder.data(`${id}-track`, saved.flatMap((frame, i) =>
        [sampleX(i), 2 + index, frame.leftProbability]), 3, "scaled sample / model row / probability") });
    }
    for (let level = 0; level < 6; level++) {
      const id = `full-grid-level-${level}`;
      builder.object(id, `Full-grid fixed level ${level} population`, "polyline",
        await builder.data(`${id}-curve`, path.fullGridFrames.flatMap((frame, i) =>
          [sampleX(i), 5 + level, frame.fixedLevelWeights[level] * 3]), 3,
          "scaled sample / level row / 3× probability"), level < 2 ? "#79d9c1" : "#efb578");
    }
    for (const [index, label] of ["ground", "first-excited", "levels-2-to-5"].entries()) {
      const id = `full-grid-${label}`;
      tracks.push({ id, positions: await builder.data(`${id}-track`, path.fullGridFrames.flatMap((frame, i) =>
        [sampleX(i), 5 + index, index < 2 ? frame.fixedLevelWeights[index] :
          frame.fixedLevelWeights.slice(2).reduce((sum, value) => sum + value, 0)]),
      3, "scaled sample / group row / probability") });
    }
  }
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects, tracks,
    playback: { startFrame: 0, endFrame: frames.length - 1, loop: false } };
  return builder.finish();
}
