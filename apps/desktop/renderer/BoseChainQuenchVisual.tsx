import React from "react";
import type { BoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";

const siteColors = ["#78d6bb", "#f0b974", "#8fb6ee", "#db9de4"];
const bondColors = ["#80cbe1", "#efad76", "#b9a8eb"];

function trace(values: number[], duration: number, yMin: number, yMax: number) {
  const x = (time: number) => 40 + 570 * time / duration;
  const y = (value: number) => 205 - 155 * (value - yMin) / (yMax - yMin || 1);
  return values.map((value, index) => `${index ? "L" : "M"}${x(index * duration / (values.length - 1)).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
}

export function BoseChainQuenchVisual({ result, sampleIndex, onSelect }: {
  result: BoseChainQuenchResult; sampleIndex: number; onSelect: (index: number) => void;
}) {
  const rows = result.rows, current = rows[sampleIndex], sites = current.occupation.length;
  const duration = result.grid.duration, x = 40 + 570 * current.time / duration;
  const maxOccupation = Math.max(1, ...rows.flatMap(row => row.occupation)) * 1.08;
  const correlations = rows.flatMap(row => row.connectedDensity);
  const minCorrelation = Math.min(-.1, ...correlations) * 1.15;
  const maxCorrelation = Math.max(.1, ...correlations) * 1.15;
  return <div className="bhq-visual" data-testid="bose-chain-quench-visual">
    <div className="bhq-visual-heading"><div><span>RECORDED DYNAMICS / ℏ/J</span><h5>Watch particles redistribute</h5></div>
      <strong>t = {current.time.toFixed(3)} <small>ℏ/J</small></strong></div>
    <div className="bhq-plot-grid">
      <div className="bhq-chart-card"><div className="bhq-chart-title"><strong>Site occupation</strong><small>⟨nᵢ⟩ · bosons per site</small></div>
        <svg viewBox="0 0 640 250" role="img" aria-label="Recorded site occupation traces over time with selected sample marker">
          {[0,.25,.5,.75,1].map(frac=><g key={frac}><line x1="40" x2="610" y1={205-155*frac} y2={205-155*frac} stroke="#2e464c"/><text x="34" y={210-155*frac} textAnchor="end">{(maxOccupation*frac).toFixed(1)}</text></g>)}
          <line x1="40" x2="610" y1="205" y2="205" stroke="#75909b"/>
          <line x1={x} x2={x} y1="43" y2="205" stroke="#e8f7f0" strokeDasharray="4 4" opacity=".85"/>
          {Array.from({length:sites},(_,site)=><path key={site} d={trace(rows.map(row=>row.occupation[site]),duration,0,maxOccupation)} fill="none" stroke={siteColors[site]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>)}
          {current.occupation.map((value,site)=><circle key={site} cx={x} cy={205-155*value/maxOccupation} r="5" fill={siteColors[site]} stroke="#0f1d24" strokeWidth="2"/>)}
          <text x="40" y="230">0</text><text x="610" y="230" textAnchor="end">{duration.toFixed(1)} ℏ/J</text>
        </svg>
        <div className="bhq-legend">{current.occupation.map((value,site)=><span key={site}><i style={{background:siteColors[site]}}/>Site {site+1} <strong>{value.toFixed(3)}</strong></span>)}</div>
      </div>
      <div className="bhq-chart-card"><div className="bhq-chart-title"><strong>Connected neighbor correlation</strong><small>⟨nᵢnᵢ₊₁⟩−⟨nᵢ⟩⟨nᵢ₊₁⟩ · bosons²</small></div>
        <svg viewBox="0 0 640 250" role="img" aria-label="Recorded connected nearest-neighbor number correlations over time">
          {[0,.25,.5,.75,1].map(frac=><g key={frac}><line x1="40" x2="610" y1={205-155*frac} y2={205-155*frac} stroke="#2e464c"/><text x="34" y={210-155*frac} textAnchor="end">{(minCorrelation+(maxCorrelation-minCorrelation)*frac).toFixed(2)}</text></g>)}
          <line x1="40" x2="610" y1={205-155*(0-minCorrelation)/(maxCorrelation-minCorrelation)} y2={205-155*(0-minCorrelation)/(maxCorrelation-minCorrelation)} stroke="#77909a" strokeDasharray="3 5"/>
          <line x1={x} x2={x} y1="43" y2="205" stroke="#e8f7f0" strokeDasharray="4 4" opacity=".85"/>
          {current.connectedDensity.map((_,bond)=><path key={bond} d={trace(rows.map(row=>row.connectedDensity[bond]),duration,minCorrelation,maxCorrelation)} fill="none" stroke={bondColors[bond]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>)}
          {current.connectedDensity.map((value,bond)=><circle key={bond} cx={x} cy={205-155*(value-minCorrelation)/(maxCorrelation-minCorrelation)} r="5" fill={bondColors[bond]} stroke="#0f1d24" strokeWidth="2"/>)}
          <text x="40" y="230">0</text><text x="610" y="230" textAnchor="end">{duration.toFixed(1)} ℏ/J</text>
        </svg>
        <div className="bhq-legend">{current.connectedDensity.map((value,bond)=><span key={bond}><i style={{background:bondColors[bond]}}/>Bond {bond+1}–{bond+2} <strong>{value.toFixed(3)}</strong></span>)}</div>
      </div>
    </div>
    <div className="bhq-chain-diagram" role="img" aria-label={`Recorded occupation and coherence at time ${current.time.toFixed(3)} hbar per J`}>
      {current.occupation.map((value,site)=><React.Fragment key={site}>
        {site>0&&<div className="bhq-bond"><span style={{height:`${Math.max(2,Math.abs(current.coherenceRe[site-1])*9)}px`,background:current.coherenceRe[site-1]>=0?"#80cbe1":"#efad76"}}/>
          <small>⟨b†{site}b{site+1}⟩<br/>{current.coherenceRe[site-1].toFixed(2)} {current.coherenceIm[site-1]<0?"−":"+"} {Math.abs(current.coherenceIm[site-1]).toFixed(2)}i</small></div>}
        <div className="bhq-site"><div className="bhq-site-orb" style={{borderColor:siteColors[site],boxShadow:`0 0 ${12+value*10}px ${siteColors[site]}44`}}><strong>{value.toFixed(2)}</strong></div><small>SITE {site+1}</small></div>
      </React.Fragment>)}</div>
    <div className="bhq-scrubber"><button type="button" onClick={()=>onSelect(Math.max(0,sampleIndex-1))} disabled={sampleIndex===0}>← Previous</button>
      <input aria-label="Quench recorded sample" type="range" min="0" max={rows.length-1} step="1" value={sampleIndex} onChange={event=>onSelect(Number(event.target.value))}/>
      <button type="button" onClick={()=>onSelect(Math.min(rows.length-1,sampleIndex+1))} disabled={sampleIndex===rows.length-1}>Next →</button>
      <span>{sampleIndex+1} / {rows.length}</span></div>
    <p className="bhq-frame-note">The marker and scene show an exact saved sample. Moving between samples does not calculate intermediate states.</p>
  </div>;
}
