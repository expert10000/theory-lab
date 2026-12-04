import type { SpatialWellBarrierResult } from "../contracts/spatial-well-barriers";
import type { SpatialWellDynamicsResult } from "../contracts/spatial-well-dynamics";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

function baseScene(id: string, title: string, runId: string, resultSha256: string,
  computedAt: string, solver: string, model: string): QuantumScene {
  return {
    schema: "quantum-scene/v2", id, title,
    provenance: { kind: "numerical-result", runId, jobId: runId, model,
      engine: "native", engineVersion: solver, computedAt, resultSha256, adapter: "qvis/1" },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled display height"],
      units: ["dimensionless", "schematic", "scaled potential / density"] },
    camera: { position: [6, -8, 5], target: [0, -1, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: "Finite 1D calculation, m=ℏ=1, Dirichlet x=±5. One fixed density-height scale for all frames; no measured-device claim.", position: [0, 0, 3.8] },
      { id: "source", text: `Verified saved result SHA-256 ${resultSha256.slice(0, 20)}…`, position: [0, -2, -.5] },
    ],
  };
}

export async function spatialWellBarrierPlaybackScene(result: SpatialWellBarrierResult,
  resultSha256: string, barrierIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(barrierIndex) || barrierIndex < 0 || barrierIndex >= result.barriers.length)
    throw new Error("Invalid saved barrier selection");
  const row = result.barriers[barrierIndex], x = result.grid.x;
  const scene = baseScene(`${result.runId}-barrier-${barrierIndex}-playback`,
    `Chapter 51 barrier a=${row.stiffness.toFixed(2)} · detuning playback`, result.runId,
    resultSha256, result.provenance.computedAt, result.provenance.solver, "spatial_well_barriers");
  scene.provenance.parameters = { stiffness: row.stiffness, barrierIndex, points: x.length, halfWidth: 5 };
  const builder = new SceneBuilder(scene, digest), frameIds: string[] = [],
    frameObjects: { frameId: string; objects: string[] }[] = [];
  const densityHeight = 3 / Math.max(...row.samples.flatMap(sample => sample.states.flatMap(state => state.density)));
  for (const [i, sample] of row.samples.entries()) {
    const frameId = `detuning-${i}`, objects: string[] = [];
    frameIds.push(frameId);
    const potential = `potential-${i}`;
    builder.object(potential, `V(x), δ=${sample.detuning.toFixed(3)}`, "polyline",
      await builder.data(`${potential}-curve`, x.flatMap((position, j) =>
        [position, 0, Math.min(3, sample.potential[j])]), 3, "position / display row / clipped energy"),
      "#a4b9c9", { scalars: await builder.data(`${potential}-raw`, sample.potential, 1, "dimensionless energy") });
    objects.push(potential);
    for (const [level, state] of sample.states.entries()) {
      const id = `density-${i}-${level}`;
      builder.object(id, `|ψ${level}|², δ=${sample.detuning.toFixed(3)}`, "polyline",
        await builder.data(`${id}-curve`, x.flatMap((position, j) =>
          [position, -level - 1, state.density[j] * densityHeight]), 3, "position / display row / scaled density"),
        level === 0 ? "#79d9c1" : "#f2b36f",
        { scalars: await builder.data(`${id}-raw`, state.density, 1, "inverse dimensionless length") });
      objects.push(id);
    }
    frameObjects.push({ frameId, objects });
  }
  const axis = await builder.data("detuning-axis", row.samples.map(sample => sample.detuning), 1, "dimensionless detuning");
  const gap = await builder.data("gap-track", row.samples.flatMap(sample =>
    [sample.detuning, 0, sample.gap]), 3, "detuning / display row / dimensionless energy");
  const left = await builder.data("left-track", row.samples.flatMap(sample =>
    [sample.detuning, 1, sample.states[0].leftProbability]), 3, "detuning / display row / probability");
  scene.time = { axis, unit: "dimensionless detuning", frameIds, frameObjects,
    tracks: [{ id: "spatial-gap", positions: gap }, { id: "ground-left-probability", positions: left }],
    playback: { startFrame: 0, endFrame: frameIds.length - 1, loop: false } };
  return builder.finish();
}

export async function spatialWellDynamicsPlaybackScene(result: SpatialWellDynamicsResult,
  resultSha256: string, digest: SceneDigest) {
  const { x } = result.grid, frames = result.frames;
  const scene = baseScene(`${result.runId}-playback`, "Chapter 51 spatial double-well tunneling · 49 saved frames",
    result.runId, resultSha256, result.provenance.computedAt, result.provenance.solver,
    "spatial_well_dynamics");
  scene.provenance.parameters = { stiffness: result.model.stiffness,
    finalDetuning: result.model.finalDetuning, points: x.length, sourceRunId: result.source.runId,
    sourceHash: result.source.resultSha256 };
  const builder = new SceneBuilder(scene, digest);
  const densityHeight = 3 / Math.max(...frames.flatMap(frame => frame.density));
  builder.object("post-quench-potential", "Post-quench V(x), clipped at 3", "polyline",
    await builder.data("potential-curve", x.flatMap((position, i) =>
      [position, 0, Math.min(3, result.postQuenchPotential[i])]), 3, "position / display row / clipped energy"),
    "#a4b9c9", { scalars: await builder.data("potential-raw", result.postQuenchPotential,
      1, "dimensionless energy") });
  const frameIds: string[] = [], frameObjects: { frameId: string; objects: string[] }[] = [];
  for (const [i, frame] of frames.entries()) {
    const frameId = `time-${i}`, id = `density-${i}`;
    frameIds.push(frameId);
    builder.object(id, `|ψ(x,t)|², t=${frame.time.toPrecision(5)}`, "polyline",
      await builder.data(`${id}-curve`, x.flatMap((position, j) =>
        [position, -1, frame.density[j] * densityHeight]), 3, "position / display row / scaled density"),
      "#79d9c1");
    frameObjects.push({ frameId, objects: [id] });
  }
  await builder.data("all-raw-densities", frames.flatMap(frame => frame.density), 1,
    "inverse dimensionless length, frame-major");
  const axis = await builder.data("time-axis", frames.map(frame => frame.time), 1, "dimensionless time");
  const full = await builder.data("spatial-left-track", frames.flatMap(frame =>
    [frame.time, 0, frame.leftProbability]), 3, "time / display row / probability");
  const projected = await builder.data("two-state-left-track", frames.flatMap(frame =>
    [frame.time, 1, frame.modelLeftProbability]), 3, "time / display row / probability");
  scene.time = { axis, unit: "dimensionless time", frameIds, frameObjects,
    tracks: [{ id: "spatial-left-probability", positions: full },
      { id: "two-state-left-probability", positions: projected }],
    playback: { startFrame: 0, endFrame: frames.length - 1, loop: false } };
  return builder.finish();
}
