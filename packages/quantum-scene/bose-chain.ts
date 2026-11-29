import type { BoseChainResult } from "../contracts/bose-chain";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** Display only recorded observables; site coordinates are schematic. */
export async function boseChainScene(result: BoseChainResult, resultSha256: string,
  stateIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(stateIndex) || stateIndex < 0 || stateIndex >= result.states.length)
    throw new Error("Invalid chain eigenstate index");
  const state = result.states[stateIndex], { sites, particles, interactionRatio } = result.model.parameters;
  const scene: QuantumScene = {
    schema: "quantum-scene/v1", id: `${result.runId}-state-${stateIndex}`,
    title: `Bose–Hubbard open chain · eigenstate ${stateIndex}`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.jobId,
      model: "bose_hubbard_chain", engine: result.engine.name, engineVersion: result.engine.version,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { sites, particles, interactionRatio, hopping: 1, stateIndex,
        energyJ: result.spectrum.energies[stateIndex] } },
    coordinates: { handedness: "right", axes: ["schematic site", "display y", "occupation height"],
      units: ["site index", "dimensionless", result.units.occupation] },
    camera: { position: [(sites - 1) / 2, -sites * 1.5, Math.max(3, particles * 1.5)],
      target: [(sites - 1) / 2, 0, particles / sites], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: `Fixed N=${particles}, ${sites} open sites, J=1. Schematic positions and heights; no Rb87 gas geometry or thermodynamic phase claim. E=${result.spectrum.energies[stateIndex].toPrecision(7)} J.`, position: [(sites - 1) / 2, 0, particles + .6] },
      { id: "correlations", text: `Nearest-neighbor <b†i b(i+1)>: ${Array.from({length:sites-1},(_,i)=>state.oneBody[i][i+1].toPrecision(5)).join(", ")} bosons. Connected <ni nj>−<ni><nj> is retained in the source result.`, position: [(sites - 1) / 2, 0, particles + 1] },
    ]
  };
  const builder = new SceneBuilder(scene, digest);
  const positions = await builder.data("sites", Array.from({ length: sites }, (_, i) => [i, 0, 0]).flat(), 3, "schematic site position");
  const occupations = await builder.data("occupation", state.occupation, 1, result.units.occupation);
  await builder.data("one-body-matrix", state.oneBody.flat(), 1, result.units.oneBody);
  await builder.data("connected-density-matrix", state.connectedDensity.flat(), 1, result.units.connectedDensity);
  builder.object("chain", "Open-chain bonds (schematic)", "polyline", positions, "#617888");
  builder.object("occupations", "Site occupations", "point-cloud", positions, "#79d9c1",
    { scalars: occupations, style: { color: "#79d9c1", opacity: 1, size: .3 } });
  builder.object("occupation-height", "Expected bosons per site (display height)", "vectors", positions, "#f2b36f",
    { values: await builder.data("occupation-vectors", state.occupation.flatMap(v => [0, 0, v]), 3, result.units.occupation),
      scalars: occupations });
  state.occupation.forEach((value, i) => scene.annotations.push({ id: `site-${i+1}`,
    text: `site ${i+1}: ${value.toPrecision(6)} ${result.units.occupation}`,
    position: [i, 0, -.4] }));
  return builder.finish();
}
