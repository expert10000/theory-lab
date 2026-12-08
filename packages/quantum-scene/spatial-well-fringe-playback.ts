import type { SpatialWellFinalistFringesResult } from "../contracts/spatial-well-finalist-fringes";
import { spatialWellPotential } from "../models/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** Three fixed, source-linked path choices; every scene uses the same density scale. */
export async function spatialWellFringePlaybackScene(result: SpatialWellFinalistFringesResult,
  resultSha256: string, pathIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(pathIndex) || pathIndex < 0 || pathIndex > 2 ||
      !result.finalists.length || result.finalists.some(item => item.paths.length !== 3))
    throw new Error("Invalid saved fringe playback selection");
  const paths = result.finalists.map(item => ({ ...item, path: item.paths[pathIndex] }));
  const length = 11;
  if (paths.some(item => item.path.frames.length < 11))
    throw new Error("Fringe path has too few recorded frames");
  const recordedAt = (frames: typeof paths[number]["path"]["frames"], i: number) =>
    frames[Math.round(i * (frames.length - 1) / (length - 1))];
  const x = Array.from({ length: 241 }, (_, i) => -5 + i * 10 / 240);
  const maxDensity = Math.max(...result.finalists.flatMap(item =>
    item.paths.flatMap(path => path.frames.flatMap(frame => frame.density))));
  if (!(maxDensity > 0) || !Number.isFinite(maxDensity)) throw new Error("Invalid fringe density scale");
  const scene: QuantumScene = {
    schema: "quantum-scene/v2", id: `${result.runId}-fringe-path-${pathIndex}`,
    title: `Chapter 51 · finalist hold fringe · path ${pathIndex + 1}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.runId,
      model: "spatial_well_finalist_fringe", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { pathIndex, selectionResultSha256: result.source.selectionResultSha256,
        atlasResultSha256: result.source.atlasResultSha256,
        densityScale: maxDensity } },
    coordinates: { handedness: "right", axes: ["position x", "finalist row", "scaled potential / density"],
      units: ["dimensionless", "schematic", "scaled"] },
    camera: { position: [8, -9, 7], target: [0, -.5, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D calculation. Recorded paths align by protocol progress; physical times may differ.", position: [0, 0, 4] },
      { id: "source", text: `Verified fringe ${resultSha256.slice(0, 16)}...`, position: [0, 1, 4] },
      ...paths.map((item, row) => {
        const cell = item.cells[item.path.cellIndex];
        return { id: `${item.label}-cell`, text: `${item.label} #${item.atlasIndex}: Δa=${cell.barrierOffset}, Δδ=${cell.detuningOffset}, hold ×${item.cells[item.path.cellIndex].endpoints[item.path.holdIndex].holdFactor}`,
          position: [0, row + 2, 4] as [number, number, number] };
      }),
    ],
  };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  for (let i = 0; i < length; i++) {
    const frameId = `fringe-${i}`, objects: string[] = [];
    frameIds.push(frameId);
    for (const [row, item] of paths.entries()) {
      const frame = recordedAt(item.path.frames, i), offset = item.cells[item.path.cellIndex],
        densityId = `${item.label}-density-${i}`, potentialId = `${item.label}-potential-${i}`,
        y = -2 * row;
      if (frame.density.length !== x.length) throw new Error("Invalid saved fringe density grid");
      builder.object(potentialId, `${item.label} V(x), δ=${frame.detuning.toFixed(3)}`, "polyline",
        await builder.data(`${potentialId}-points`, x.flatMap(position =>
          [position, y, Math.min(3, spatialWellPotential(position, frame.detuning, .3 + offset.barrierOffset))]),
        3, "position / finalist row / clipped energy"), "#a4b9c9");
      builder.object(densityId, `${item.label} density, progress ${i}/${length - 1}`, "polyline",
        await builder.data(`${densityId}-points`, x.flatMap((position, p) =>
          [position, y - .6, 3 * frame.density[p] / maxDensity]),
        3, "position / finalist row / common-scaled density"),
        item.label === "selected" ? "#79d9c1" : "#e9b86c");
      objects.push(potentialId, densityId);
    }
    frameObjects.push({ frameId, objects });
  }
  const fractions = Array.from({ length }, (_, i) => i / (length - 1));
  const axis = await builder.data("protocol-progress", fractions, 1, "protocol progress");
  const tracks = [];
  for (const [row, item] of paths.entries()) {
    for (const [metric, key] of [["return-fidelity", "targetFidelity"], ["left-probability", "leftProbability"]] as const) {
      tracks.push({ id: `${item.label}-${metric}`, positions: await builder.data(`${item.label}-${metric}-track`,
        fractions.flatMap((fraction, i) => [fraction, row, recordedAt(item.path.frames, i)[key]]), 3,
        `protocol progress / finalist row / ${metric}`) });
    }
  }
  scene.time = { axis, unit: "protocol progress", frameIds, frameObjects, tracks,
    playback: { startFrame: 0, endFrame: length - 1, loop: false } };
  return builder.finish();
}
