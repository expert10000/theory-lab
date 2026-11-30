import React, { useState } from "react";
import type { BoseChainMeasurementResult } from "../../../packages/contracts/bose-chain-measurement";

function sites(values: number[], kind: "number" | "parity") {
  return <div className="bhm-lattice">{values.map((value, index) => <div className="bhm-site" key={index}>
    <div className={`bhm-orb ${kind === "parity" ? "bhm-parity" : ""} ${value ? "bhm-lit" : ""}`}
      data-value={value}><strong>{value}</strong></div><small>SITE {index + 1}</small>
  </div>)}</div>;
}

function bars(rows: { label: string; exact: number; observed: number }[]) {
  return <div className="bhm-bars">{rows.map(row => <div className="bhm-bar-row" key={row.label}>
    <span>{row.label}</span><div className="bhm-bar-pair">
      <i style={{ width: `${100 * row.exact}%` }} title={`Exact ${(100 * row.exact).toFixed(2)}%`}/>
      <b style={{ width: `${100 * row.observed}%` }} title={`Shots ${(100 * row.observed).toFixed(2)}%`}/>
    </div><em>{(100 * row.exact).toFixed(1)}%</em></div>)}</div>;
}

export function BoseChainMeasurementVisual({ result }: { result: BoseChainMeasurementResult }) {
  const [shotIndex, setShotIndex] = useState(0);
  const chosen = result.outcomes[result.shots[Math.min(shotIndex, result.shots.length - 1)]];
  const count = result.shots.length;
  const numberRows = result.outcomes.map((item, index) => ({
    label: `|${item.occupations.join(",")}⟩`, exact: item.probability,
    observed: result.shots.filter(value => value === index).length / count
  }));
  const parityRows = result.parityOutcomes.map(item => ({
    label: item.parity.join(""), exact: item.probability,
    observed: result.shots.filter(index => result.outcomes[index].parity.join("") === item.parity.join("")).length / count
  }));
  const doublons = result.outcomes.filter(item => item.occupations.includes(2));
  const evenProbability = result.parityOutcomes.find(item => item.parity.every(value => value === 0))?.probability ?? 0;
  const doublonShot = result.shots.findIndex(index => result.outcomes[index].occupations.includes(2));
  return <div className="bhm-visual" data-testid="bose-chain-measurement-visual">
    <div className="bhm-visual-head"><div><span>ONE DRAW / TWO IDEAL READOUTS</span><h5>What the lattice would report</h5></div>
      <strong>Shot {shotIndex + 1} <small>/ {count}</small></strong></div>
    <div className="bhm-paired">
      <div className="bhm-card"><div className="bhm-card-title"><span>01 / NUMBER RESOLVED</span><strong>{chosen.occupations.join(" · ")}</strong></div>
        {sites(chosen.occupations, "number")}
        <p>Each site reports its exact occupation: 0, 1 or 2.</p>
        <div className="bhm-bar-title">Fock outcome distribution <small>exact probability / sampled frequency</small></div>
        {bars(numberRows)}</div>
      <div className="bhm-card"><div className="bhm-card-title"><span>02 / PARITY ONLY</span><strong>{chosen.parity.join(" · ")}</strong></div>
        {sites(chosen.parity, "parity")}
        <p>Each site reports occupation modulo 2. Zero and two both appear as 0.</p>
        <div className="bhm-bar-title">Parity pattern distribution <small>exact probability / sampled frequency</small></div>
        {bars(parityRows)}</div>
    </div>
    <div className="bhm-legend"><span><i/>Exact Born probability</span><span><b/>Frequency in saved seeded shots</span></div>
    <div className="bhm-loss"><div><strong>Where parity loses information</strong>
      <p>{doublons.map(item => `|${item.occupations.join(",")}⟩`).join(" · ")} all become <b>{"0".repeat(result.model.sites)}</b> in the parity view. Their combined exact probability is <b>{(100 * evenProbability).toFixed(1)}%</b>.</p></div>
      {doublonShot >= 0 && <button type="button" onClick={() => setShotIndex(doublonShot)}>Show saved doublon shot ↗</button>}</div>
    <div className="bhm-scrub"><button type="button" disabled={shotIndex === 0} onClick={() => setShotIndex(value => value - 1)}>← Previous shot</button>
      <input type="range" aria-label="Measurement saved shot" min="0" max={count - 1} value={shotIndex}
        onChange={event => setShotIndex(Number(event.target.value))}/>
      <button type="button" disabled={shotIndex === count - 1} onClick={() => setShotIndex(value => value + 1)}>Next shot →</button></div>
    <div className="bhm-means"><span>Exact mean ⟨nᵢ⟩ <strong>{result.expectedOccupation.map(value => value.toFixed(3)).join(" / ")}</strong></span>
      <span>Exact mean parity <strong>{result.expectedParity.map(value => value.toFixed(3)).join(" / ")}</strong></span></div>
    <p className="bhm-scope">The two views come from the same saved Fock draw. Bars use exact probabilities; shot frequencies fluctuate with the seed. These are ideal projective outcomes, not detector pixels.</p>
  </div>;
}
