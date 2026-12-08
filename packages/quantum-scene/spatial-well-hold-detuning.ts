import type { SpatialWellHoldDetuningResult } from "../contracts/spatial-well-hold-detuning";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellHoldDetuningScene(result: SpatialWellHoldDetuningResult,
  resultSha256: string, detailedIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(detailedIndex) || detailedIndex < 0 || detailedIndex >= 3)
    throw new Error("Invalid hold-detuning scene path");
  const path = result.detailed[detailedIndex], frames = path.frames;
  if (frames.length !== 25) throw new Error("Missing hold-detuning playback");
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240);
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-hold-detuning-${detailedIndex}`,
    title: `Chapter 51 hold detuning · δh=${result.rows[detailedIndex].holdDetuning.toFixed(3)}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_hold_detuning", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { detailedIndex, holdDetuningFactor: path.holdDetuningFactor,
        asymmetricHash: result.source.asymmetricResultSha256, shapedHash: result.source.shapedResultSha256 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled potential / density"],
      units: ["dimensionless", "schematic", "scaled"] },
    camera: { position: [8, -9, 7], target: [0, 0, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D forward-connector-hold-connector-return calculation.", position: [0, 0, 4] },
      { id: "schedule", text: `Hold δ=${result.rows[detailedIndex].holdDetuning.toFixed(3)}; TΔ0=4; ${result.model.shape} passages.`, position: [0, 1, 4] },
      { id: "source", text: `Verified result ${resultSha256.slice(0, 16)}...`, position: [0, 2, 4] },
    ]
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [],
    maxDensity = Math.max(...frames.flatMap(frame => frame.density));
  for (const [i, frame] of frames.entries()) {
    const frameId = `detuning-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
    frameIds.push(frameId);
    builder.object(potentialId, `V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-points`, x.flatMap(position =>
        [position, 0, Math.min(3, spatialWellPotential(position, frame.detuning, .3))]),
      3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(densityId, `Full-grid density, frame ${i + 1}`, "polyline",
      await builder.data(`${densityId}-points`, x.flatMap((position, p) =>
        [position, -1, 3 * frame.density[p] / maxDensity]), 3,
      "position / display row / scaled probability density"), "#79d9c1");
    frameObjects.push({ frameId, objects: [potentialId, densityId] });
  }
  await builder.data("physical-times", frames.map(frame => frame.time), 1, "dimensionless time");
  const axis = await builder.data("recorded-axis", frames.map((_, i) => i), 1, "recorded sample");
  const grid = await builder.data("grid-left-track", frames.flatMap((frame, i) =>
    [i, 0, frame.leftProbability]), 3, "sample / row / probability");
  const model = await builder.data("model-left-track", frames.flatMap((frame, i) =>
    [i, 1, frame.twoStateLeftProbability]), 3, "sample / row / probability");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "full-grid-left", positions: grid }, { id: "two-state-left", positions: model }],
    playback: { startFrame: 0, endFrame: 24, loop: false } };
  return builder.finish();
}
