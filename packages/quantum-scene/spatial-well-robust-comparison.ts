import type { SpatialWellRobustSelectionResult } from "../contracts/spatial-well-robust-selection";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** A read-only, source-linked comparison at the same held-out midpoint offset. */
export async function spatialWellRobustComparisonScene(result: SpatialWellRobustSelectionResult,
  resultSha256: string, digest: SceneDigest) {
  const selected = result.evaluations.find(item => item.label === "selected");
  const original = result.evaluations.find(item => item.label === "previous-winner");
  if (!original || original.frames.length < 21 || (selected && selected.frames.length < 21))
    throw new Error("Missing verified finalist paths");
  const paths = [selected, original].filter(item => item !== undefined),
    indices = Array.from({ length: 11 }, (_, i) => i / 10),
    x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240),
    scene: QuantumScene = {
      schema: "quantum-scene/v2", id: `${result.runId}-robust-comparison`,
      title: "Chapter 51 · selected versus previous pulse",
      provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
        model: "spatial_well_robust_comparison", engine: "native", engineVersion: result.provenance.solver,
        computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
        parameters: { selectedAtlasIndex: result.selectedAtlasIndex ?? "none",
          previousWinnerAtlasIndex: result.previousWinnerAtlasIndex,
          barrierOffset: original.cells[0].barrierOffset,
          detuningOffset: original.cells[0].detuningOffset,
          timingResultSha256: result.source.timingResultSha256,
          atlasResultSha256: result.source.atlasResultSha256 } },
      coordinates: { handedness: "right", axes: ["position x", "pulse row", "scaled potential / density"],
        units: ["dimensionless", "schematic", "scaled"] },
      camera: { position: [8, -9, 7], target: [0, -.5, 1], up: [0, 0, 1] },
      datasets: [], objects: [], annotations: [
        { id: "scope", text: "Finite 1D calculation. Same held-out offset; paths align by protocol progress, not physical time.", position: [0, 0, 4] },
        { id: "source", text: `Verified study ${resultSha256.slice(0, 16)}...`, position: [0, 1, 4] },
        { id: "choice", text: selected ? `Selected #${selected.atlasIndex}; prior winner #${original.atlasIndex}` :
          `No control met the declared rule; prior winner #${original.atlasIndex} only`, position: [0, 2, 4] },
      ]
    }, builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [],
    maxDensity = Math.max(...paths.flatMap(item => item.frames.flatMap(frame => frame.density)));
  for (const [i, fraction] of indices.entries()) {
    const frameId = `compare-${i}`, objects: string[] = [];
    frameIds.push(frameId);
    for (const [row, path] of paths.entries()) {
      const frame = path.frames[Math.round(fraction * (path.frames.length - 1))],
        potentialId = `${path.label}-potential-${i}`,
        densityId = `${path.label}-density-${i}`,
        displayRow = row === 0 ? 0 : -2,
        stiffness = .3 + path.cells[0].barrierOffset;
      builder.object(potentialId, `${path.label} V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
        await builder.data(`${potentialId}-points`, x.flatMap(position =>
          [position, displayRow, Math.min(3, spatialWellPotential(position, frame.detuning, stiffness))]),
        3, "position / pulse row / clipped energy"), "#a4b9c9");
      builder.object(densityId, `${path.label} density, progress ${i}/10`, "polyline",
        await builder.data(`${densityId}-points`, x.flatMap((position, p) =>
          [position, displayRow - .6, 3 * frame.density[p] / maxDensity]),
        3, "position / pulse row / common-scaled density"),
        path.label === "selected" ? "#79d9c1" : "#e9b86c");
      objects.push(potentialId, densityId);
    }
    frameObjects.push({ frameId, objects });
  }
  const axis = await builder.data("protocol-progress", indices, 1, "protocol progress");
  const tracks = [];
  for (const [row, path] of paths.entries()) {
    const frames = indices.map(fraction => path.frames[Math.round(fraction * (path.frames.length - 1))]);
    tracks.push({ id: `${path.label}-fidelity`, positions: await builder.data(`${path.label}-fidelity-track`,
      frames.flatMap((frame, i) => [indices[i], row, frame.targetFidelity]), 3,
      "protocol progress / pulse row / target fidelity") });
    tracks.push({ id: `${path.label}-phase`, positions: await builder.data(`${path.label}-phase-track`,
      frames.flatMap((frame, i) => [indices[i], row, frame.overlapPhase ?? 0]), 3,
      "protocol progress / pulse row / overlap phase (zero if undefined)") });
  }
  scene.time = { axis, unit: "protocol progress", frameIds, frameObjects, tracks,
    playback: { startFrame: 0, endFrame: 10, loop: false } };
  return builder.finish();
}
