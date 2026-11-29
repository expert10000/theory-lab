import type { BoseChainQuenchResult } from "../contracts/bose-chain-quench";
import { SceneBuilder, type SceneDigest } from "./builder";
import type { QuantumScene } from "./index";

/** One exact recorded time sample; no interpolation or solver in the viewer. */
export async function boseChainQuenchScene(result: BoseChainQuenchResult, resultSha256: string,
  sampleIndex: number, digest: SceneDigest) {
  if (!Number.isInteger(sampleIndex) || sampleIndex < 0 || sampleIndex >= result.rows.length)
    throw new Error("Invalid recorded quench sample index");
  const row = result.rows[sampleIndex], { sites, initialRatio, targetRatio } = result.model.parameters;
  const scene: QuantumScene = {
    schema: "quantum-scene/v1", id: `${result.runId}-sample-${sampleIndex}`,
    title: `Bose–Hubbard quench · t=${row.time.toFixed(3)} ℏ/J`,
    provenance: { kind: "numerical-result", runId: result.runId, jobId: result.jobId,
      model: "bose_hubbard_chain_quench", engine: "native", engineVersion: result.provenance.workerVersion,
      computedAt: result.provenance.computedAt, resultSha256, adapter: "qvis/1",
      parameters: { sites, particles: 2, initialRatio, targetRatio, sampleIndex,
        time: row.time, sourceRunId: result.source.runId,
        sourceResultSha256: result.source.resultSha256 } },
    coordinates: { handedness: "right", axes: ["schematic site", "display y", "occupation height"],
      units: ["site index", "dimensionless", "bosons per site"] },
    camera: { position: [(sites - 1) / 2, -sites * 1.7, 3.5],
      target: [(sites - 1) / 2, 0, .8], up: [0, 0, 1] },
    datasets: [], objects: [], annotations: [
      { id: "scope", text: `Recorded frame ${sampleIndex + 1}/${result.rows.length}, t=${row.time.toPrecision(6)} ℏ/J. Sudden U/J ${initialRatio} → ${targetRatio}, fixed N=2, open ${sites}-site toy. Positions and heights are schematic; no Rb87 fit or continuum motion.`, position: [(sites - 1) / 2, 0, 2.8] },
      { id: "conservation", text: `Post-quench E=${row.energyJ.toPrecision(7)} J, norm=${row.norm.toPrecision(7)}. Saved source ${result.source.runId}, SHA-256 ${result.source.resultSha256.slice(0, 16)}…`, position: [(sites - 1) / 2, 0, 3.2] },
    ]
  };
  const builder = new SceneBuilder(scene, digest);
  const positions = await builder.data("sites", Array.from({length:sites},(_,i)=>[i,0,0]).flat(), 3, "schematic site position");
  const occupation = await builder.data("occupation", row.occupation, 1, "bosons per site");
  await builder.data("coherence-re", row.coherenceRe, 1, "bosons");
  await builder.data("coherence-im", row.coherenceIm, 1, "bosons");
  await builder.data("connected-density", row.connectedDensity, 1, "bosons^2");
  builder.object("occupations", "Recorded site occupations", "point-cloud", positions, "#79d9c1",
    { scalars: occupation, style: { color: "#79d9c1", opacity: 1, size: .33 } });
  builder.object("occupation-height", "Expected bosons per site", "vectors", positions, "#f2b36f",
    { values: await builder.data("occupation-vectors", row.occupation.flatMap(value=>[0,0,value]), 3, "bosons per site"),
      scalars: occupation });
  for (let i = 0; i < sites - 1; i++) {
    const bond = await builder.data(`bond-${i}`, [i,0,0,i+1,0,0], 3, "schematic bond");
    builder.object(`bond-${i}`, `Bond ${i+1}–${i+2} coherence`, "polyline", bond,
      row.coherenceRe[i] >= 0 ? "#69c8e8" : "#f2b36f");
    scene.annotations.push({ id: `bond-label-${i}`, text: `bond ${i+1}–${i+2}: <b†i b(i+1)> = ${row.coherenceRe[i].toPrecision(5)} ${row.coherenceIm[i] < 0 ? "−" : "+"} ${Math.abs(row.coherenceIm[i]).toPrecision(5)}i bosons; connected number = ${row.connectedDensity[i].toPrecision(5)} bosons²`, position: [i+.5,0,-.45] });
  }
  row.occupation.forEach((value,i)=>scene.annotations.push({ id: `site-${i+1}`,
    text: `site ${i+1}: ${value.toPrecision(6)} bosons`, position: [i,0,-.25] }));
  return builder.finish();
}
