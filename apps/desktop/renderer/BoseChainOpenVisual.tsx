import React, { useState } from "react";
import type { BoseChainOpenResult } from "../../../packages/contracts/bose-chain-open";

const sectorColors = ["#c19be8", "#efbd79", "#78d8c1"];
function line(values: number[]) {
  return values.map((value, index) => `${index ? "L" : "M"}${45 + 550 * index / (values.length - 1)},${171 - 120 * value}`).join(" ");
}

export function BoseChainOpenVisual({ result }: { result: BoseChainOpenResult }) {
  const [sampleIndex, setSampleIndex] = useState(0);
  const row = result.rows[sampleIndex], sites = result.model.parameters.sites;
  const selectedX = 45 + 550 * sampleIndex / 20;
  const isLoss = result.model.parameters.channel === "loss";
  const maxOccupation = Math.max(1, ...result.rows.flatMap(frame=>frame.occupation));
  return <div className="bho-visual" data-testid="bose-chain-open-visual">
    <div className="bho-visual-head"><div><span>RECORDED LINDBLAD DYNAMICS / ℏ/J</span>
      <h5>{isLoss ? "Particles leave the chain" : "Dephasing reshapes coherence"}</h5></div>
      <strong>t = {row.time.toFixed(3)} <small>ℏ/J</small></strong></div>
    <div className="bho-chart-grid">
      <div className="bho-chart-card"><div className="bho-chart-title"><strong>Site occupation over time</strong><small>⟨nᵢ⟩ · bosons per site</small></div>
        <svg viewBox="0 0 640 205" role="img" aria-label="Recorded site occupation heatmap">
          {Array.from({length:sites},(_,site)=><g key={site}>
            <text x="35" y={65+site*32} textAnchor="end">{site+1}</text>
            {result.rows.map((frame,index)=><rect key={index} x={45+550*index/21} y={47+site*32}
              width={550/21-2} height="25" rx="3"
              fill={`hsl(${175-25*frame.occupation[site]/maxOccupation} 60% ${13+65*frame.occupation[site]/maxOccupation}%)`}/>)}</g>)}
          <rect x={45+550*sampleIndex/21-2} y="42" width={550/21+2} height={sites*32+2} rx="4" fill="none" stroke="#f5ce99" strokeWidth="2"/>
          <text x="45" y="194">0</text><text x="595" y="194" textAnchor="end">{result.grid.duration.toFixed(1)} ℏ/J</text>
        </svg>
        <div className="bho-heat-key"><span>0</span><i/><span>{maxOccupation.toFixed(2)} bosons/site</span></div>
        <div className="bho-current-sites">{row.occupation.map((value,site)=><span key={site}>Site {site+1} <strong>{value.toFixed(3)}</strong></span>)}</div>
      </div>
      <div className="bho-chart-card"><div className="bho-chart-title"><strong>Particle-number sectors</strong><small>P(N=0), P(N=1), P(N=2)</small></div>
        <svg viewBox="0 0 640 205" role="img" aria-label="Recorded particle-number-sector probability traces">
          {[0,.25,.5,.75,1].map(value=><g key={value}><line x1="45" x2="595" y1={171-120*value} y2={171-120*value} stroke="#33495b"/>
            <text x="35" y={175-120*value} textAnchor="end">{value.toFixed(2)}</text></g>)}
          <line x1={selectedX} x2={selectedX} y1="46" y2="171" stroke="#f5ce99" strokeDasharray="4 4"/>
          {[0,1,2].map(sector=><g key={sector}><path d={line(result.rows.map(frame=>frame.sectorWeights[sector]))}
            fill="none" stroke={sectorColors[sector]} strokeWidth="3" strokeLinejoin="round"/>
            <circle cx={selectedX} cy={171-120*row.sectorWeights[sector]} r="5" fill={sectorColors[sector]}/></g>)}
          <text x="45" y="194">0</text><text x="595" y="194" textAnchor="end">{result.grid.duration.toFixed(1)} ℏ/J</text>
        </svg>
        <div className="bho-sector-legend">{row.sectorWeights.map((value,sector)=><span key={sector}><i style={{background:sectorColors[sector]}}/>N={sector} <strong>{(100*value).toFixed(1)}%</strong></span>)}</div>
      </div>
    </div>
    <div className="bho-scrub"><button type="button" disabled={sampleIndex===0} onClick={()=>setSampleIndex(value=>value-1)}>← Previous sample</button>
      <input aria-label="Open-chain recorded sample" type="range" min="0" max="20" value={sampleIndex}
        onChange={event=>setSampleIndex(Number(event.target.value))}/>
      <button type="button" disabled={sampleIndex===20} onClick={()=>setSampleIndex(value=>value+1)}>Next sample →</button>
      <span>{sampleIndex+1} / 21</span></div>
    <div className="bho-stats"><span>TRACE <strong>{row.trace.toFixed(9)}</strong></span>
      <span>PURITY <strong>{row.purity.toFixed(6)}</strong></span>
      <span>MEAN N <strong>{row.occupation.reduce((sum,value)=>sum+value,0).toFixed(6)}</strong></span>
      <span>MIN EIGENVALUE <strong>{result.diagnostics.minimumEigenvalue.toExponential(2)}</strong></span></div>
    <div className="bho-detail-grid"><div><h6>Nearest-neighbor correlations</h6>
      {row.connectedDensity.map((value,bond)=><p key={bond}>Bond {bond+1}–{bond+2}: connected number <strong>{value.toFixed(4)}</strong> bosons² ·
        ⟨b†{bond+1}b{bond+2}⟩ <strong>{row.coherenceRe[bond].toFixed(4)} {row.coherenceIm[bond]<0?"−":"+"} {Math.abs(row.coherenceIm[bond]).toFixed(4)}i</strong></p>)}
    </div><div><h6>Ideal parity pattern probabilities</h6><div className="bho-parity">
      {result.parityPatterns.map((pattern,index)=><div key={index}><code>{pattern.join("")}</code>
        <i style={{width:`${100*row.parityProbabilities[index]}%`}}/><strong>{(100*row.parityProbabilities[index]).toFixed(1)}%</strong></div>)}</div></div></div>
    <p className="bho-note">Each column and marker is a saved density-matrix sample. Local {isLoss?"one-body loss changes particle number; the full N=0,1,2 space is retained":"number dephasing preserves N=2 but changes coherence and purity"}. No detector or quantum-jump record is inferred.</p>
  </div>;
}
