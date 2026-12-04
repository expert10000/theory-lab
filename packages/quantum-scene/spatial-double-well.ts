import type { SpatialDoubleWellResult } from "../contracts/spatial-double-well";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** Exact saved detuning sample; geometry height is an explicitly scaled display. */
export async function spatialDoubleWellScene(result: SpatialDoubleWellResult, resultSha256: string,
  sampleIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= result.samples.length)
    throw new Error("Invalid recorded double-well detuning sample");
  const sample = result.samples[sampleIndex], x = result.grid.x;
  const scene: QuantumScene = {
    schema: "quantum-scene/v1", id: `${result.runId}-detuning-${sampleIndex}`,
    title: `Chapter 51 spatial double well · δ=${sample.detuning.toFixed(3)}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.jobId,
      model: "spatial_double_well", engine: "native", engineVersion: result.provenance.solver,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { detuning: sample.detuning, sampleIndex, points: result.grid.points,
        halfWidth: result.grid.halfWidth, mass: 1, hbar: 1 } },
    coordinates: { handedness: "right", axes: ["position x", "display row", "scaled display height"],
      units: ["dimensionless", "schematic", "scaled potential / density"] },
    camera: { position: [6, -8, 5], target: [0, -1, 1], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "model", text: `Finite 1D quartic well, Dirichlet x=±5, m=ℏ=1. Recorded δ=${sample.detuning.toPrecision(4)}; frame ${sampleIndex + 1}/${result.samples.length}. No measured device.`, position: [0, 0, 3.65] },
      { id: "comparison", text: `Spatial gap ${sample.gap.toPrecision(5)}, projected two-state gap ${sample.model.gap.toPrecision(5)}; relative error ${(100 * sample.gapRelativeError).toFixed(2)}%. 5% guide ${sample.withinGuideTolerance ? "met" : "exceeded"}.`, position: [0, -1, 3.65] },
      { id: "scaling", text: "Potential height clipped above V=3; density curves scaled to height 3. Exact saved V(x) and |ψ|² are separate scalar datasets.", position: [0, -2, 3.65] },
    ]
  };
  const builder = new SceneBuilder(scene, digest);
  const potentialValues = await builder.data("potential-values", sample.potential, 1, "dimensionless energy");
  builder.object("potential", "Recorded quartic potential V(x), display clipped at 3", "polyline",
    await builder.data("potential-curve", x.flatMap((position, i) => [position, 0, Math.min(3, sample.potential[i])]),
      3, "position / display row / clipped energy"), "#a4b9c9", { scalars: potentialValues });
  for (const [level, state] of sample.states.entries()) {
    const densityValues = await builder.data(`density-${level}`, state.density, 1, "inverse dimensionless length");
    const heightScale = 3 / Math.max(...state.density);
    builder.object(`state-${level}-density`, `E${level}=${state.energy.toPrecision(5)} · P(L)=${state.leftProbability.toFixed(3)}`,
      "polyline", await builder.data(`state-${level}-curve`, x.flatMap((position, i) =>
        [position, -level - 1, state.density[i] * heightScale]), 3, "position / display row / scaled density"),
      level === 0 ? "#79d9c1" : "#f2b36f", { scalars: densityValues });
    scene.annotations.push({ id: `state-${level}-label`, text: `E${level}=${state.energy.toPrecision(6)} · norm ${state.norm.toPrecision(6)} · P(x<0) ${state.leftProbability.toFixed(4)} · residual ${state.residual.toExponential(2)}`,
      position: [-4.6, -level - 1, 3.3] });
  }
  scene.annotations.push({ id: "provenance", text: `Saved result SHA-256 ${resultSha256.slice(0, 16)}… · Volume VIII §§51.5, 51.13, 51.26 at ${result.source.revision.slice(0, 8)}`, position: [0, -2, -.55] });
  return builder.finish();
}
