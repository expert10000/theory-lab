import type { SpatialWellShortlistRobustnessResult } from "../contracts/spatial-well-shortlist-robustness";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

export async function spatialWellShortlistRobustnessScene(result: SpatialWellShortlistRobustnessResult,
  resultSha256: string, shortlistIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(shortlistIndex) || shortlistIndex < 0 || shortlistIndex >= 6)
    throw new Error("Invalid shortlist scene index");
  const candidate = result.candidates[shortlistIndex], cell = candidate.cells[candidate.detailed.cellIndex],
    frames = candidate.detailed.frames;
  if (frames.length !== 21 && frames.length !== 25) throw new Error("Missing shortlist playback");
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240),
    stiffness = .3 + cell.barrierOffset,
    scene: QuantumScene = {
      schema: "quantum-scene/v2", id: `${result.runId}-shortlist-${shortlistIndex}`,
      title: `Chapter 51 shortlist · #${candidate.atlasIndex}, worst offset`,
      provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
        model: "spatial_well_shortlist_robustness", engine: "native", engineVersion: result.provenance.solver,
        computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
        parameters: { shortlistIndex, atlasIndex: candidate.atlasIndex,
          barrierOffset: cell.barrierOffset, detuningOffset: cell.detuningOffset,
          atlasHash: result.source.atlasResultSha256 } },
      coordinates: { handedness: "right", axes: ["position x", "display row", "scaled potential / density"],
        units: ["dimensionless", "schematic", "scaled"] },
      camera: { position: [8, -9, 7], target: [0, 0, 1], up: [0, 0, 1] },
      datasets: [], objects: [], annotations: [
        { id: "scope", text: "Finite 1D worst-cell re-prepared path; offsets are a finite set, not a noise distribution.", position: [0, 0, 4] },
        { id: "offset", text: `Barrier offset ${cell.barrierOffset}; detuning offset ${cell.detuningOffset}; F=${cell.reprepared.fidelity.toFixed(3)}`, position: [0, 1, 4] },
        { id: "source", text: `Verified result ${resultSha256.slice(0, 16)}...`, position: [0, 2, 4] },
      ]
    };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [],
    maxDensity = Math.max(...frames.flatMap(frame => frame.density));
  for (const [i, frame] of frames.entries()) {
    const frameId = `robustness-${i}`, potentialId = `potential-${i}`, densityId = `density-${i}`;
    frameIds.push(frameId);
    builder.object(potentialId, `V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potentialId}-points`, x.flatMap(position =>
        [position, 0, Math.min(3, spatialWellPotential(position, frame.detuning, stiffness))]),
      3, "position / display row / clipped energy"), "#a4b9c9");
    builder.object(densityId, `Re-prepared density, frame ${i + 1}`, "polyline",
      await builder.data(`${densityId}-points`, x.flatMap((position, p) =>
        [position, -1, 3 * frame.density[p] / maxDensity]), 3,
      "position / display row / scaled probability density"), "#79d9c1");
    frameObjects.push({ frameId, objects: [potentialId, densityId] });
  }
  await builder.data("physical-times", frames.map(frame => frame.time), 1, "dimensionless time");
  const axis = await builder.data("recorded-axis", frames.map((_, i) => i), 1, "recorded sample");
  const grid = await builder.data("grid-left-track", frames.flatMap((frame, i) =>
    [i, 0, frame.leftProbability]), 3, "sample / row / probability");
  const work = await builder.data("energy-minus-work-track", frames.flatMap((frame, i) =>
    [i, 1, frame.energy - frame.accumulatedWork]), 3, "sample / row / energy minus work");
  scene.time = { axis, unit: "recorded sample", frameIds, frameObjects,
    tracks: [{ id: "full-grid-left", positions: grid }, { id: "energy-minus-work", positions: work }],
    playback: { startFrame: 0, endFrame: frames.length - 1, loop: false } };
  return builder.finish();
}
