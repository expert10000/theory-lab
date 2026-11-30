import React, { useEffect, useState } from "react";
import type { BoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainOpenSummary } from "../../../packages/contracts/bose-chain-open";
import type { BoseChainTrajectoryResult, BoseChainTrajectorySummary } from "../../../packages/contracts/bose-chain-trajectory";
import { boseChainBasis } from "../../../packages/models/bose-chain";
import { BoseChainObservationLab } from "./BoseChainObservationLab";
import { BoseChainPhotonProxyLab } from "./BoseChainPhotonProxyLab";
import { BoseChainImageLab } from "./BoseChainImageLab";

function path(values: number[], max: number) {
  return values.map((value, i) => `${i ? "L" : "M"}${36 + i * 540 / 20},${177 - 126 * value / max}`).join(" ");
}
const colors = ["#83d8c3", "#f4bd76", "#bd9bec"];
export function BoseChainTrajectoryVisual({ result, baseline }: { result: BoseChainTrajectoryResult; baseline: Awaited<ReturnType<typeof window.quantum.getBoseChainOpenRun>> }) {
  const initialTrajectoryIndex = Math.max(0,result.trajectories.findIndex(row=>row.jumps.length>0));
  const [trajectoryIndex, setTrajectoryIndex] = useState(initialTrajectoryIndex);
  const [sampleIndex, setSampleIndex] = useState(()=>result.trajectories[initialTrajectoryIndex].jumps.length ?
    Math.min(20,Math.ceil(20*result.trajectories[initialTrajectoryIndex].jumps[0].time/result.grid.duration)) : 0);
  const trajectory = result.trajectories[trajectoryIndex], sample = trajectory.samples[sampleIndex];
  const ensemble = result.ensemble[sampleIndex], reference = baseline.rows[sampleIndex];
  const fockBasis = boseChainBasis(3,sample.particles);
  const trajectoryScale = Math.max(1,...trajectory.samples.flatMap(frame=>frame.occupation));
  const ensembleScale = Math.max(.8,...baseline.rows.flatMap(frame=>frame.occupation),...result.ensemble.flatMap(frame=>frame.occupation));
  return <div className="bht-visual" data-testid="bose-chain-trajectory-visual">
    <div className="bht-heading"><div><span>CONDITIONAL LOSS / EXACT SAVED SAMPLES</span><h5>One quantum path, alongside its ensemble</h5></div>
      <strong>N={sample.particles} <small>at t={sample.time.toFixed(3)} ℏ/J</small></strong></div>
    <div className="bht-selectors"><label>Trajectory <input aria-label="Trajectory index" type="range" min="0" max={result.trajectoryCount-1} value={trajectoryIndex} onChange={event=>setTrajectoryIndex(Number(event.target.value))}/><b>{trajectoryIndex+1} / {result.trajectoryCount}</b></label>
      <label>Recorded time <input aria-label="Trajectory recorded sample" type="range" min="0" max="20" value={sampleIndex} onChange={event=>setSampleIndex(Number(event.target.value))}/><b>{sampleIndex+1} / 21</b></label></div>
    <div className="bht-columns"><div className="bht-card"><span className="bht-kicker">A / ONE CONDITIONAL TRAJECTORY</span><h6>Particles on three open sites</h6>
      <div className="bht-sites">{sample.occupation.map((value, site)=><div key={site}><div className="bht-site-orb" style={{opacity:.28+.72*value/2, transform:`scale(${.7+.3*value/2})`}}>{value.toFixed(2)}</div><span>SITE {site+1}</span></div>)}</div>
      <svg viewBox="0 0 610 205" role="img" aria-label="Individual trajectory site occupations and jump markers">
        {[51,114,177].map(y=><line key={y} x1="36" x2="576" y1={y} y2={y} stroke="#385062" strokeWidth="1"/>)}
        <text x="30" y="55" textAnchor="end">{trajectoryScale.toFixed(1)}</text><text x="30" y="181" textAnchor="end">0</text>
        {[0,1,2].map(site=><path key={site} d={path(trajectory.samples.map(row=>row.occupation[site]),trajectoryScale)} fill="none" stroke={colors[site]} strokeWidth="3"/>)}
        {trajectory.jumps.map((jump, index)=><g key={index}><line x1={36+540*jump.time/result.grid.duration} x2={36+540*jump.time/result.grid.duration} y1="44" y2="177" stroke="#f87883" strokeWidth="2" strokeDasharray="4 3"/><circle cx={36+540*jump.time/result.grid.duration} cy="38" r="5" fill="#f87883"/></g>)}
        <line x1={36+540*sampleIndex/20} x2={36+540*sampleIndex/20} y1="47" y2="177" stroke="#fff" opacity=".65"/>
        <text x="36" y="198">0</text><text x="576" y="198" textAnchor="end">{result.grid.duration.toFixed(2)} ℏ/J</text></svg>
      <div className="bht-legend">{colors.map((color,i)=><span key={i}><i style={{background:color}}/>Site {i+1}</span>)}<span><i style={{background:"#f87883"}}/>Jump</span></div>
      <div className="bht-number"><strong>N(t)</strong>{trajectory.samples.map((frame,i)=><i key={i} title={`t=${frame.time.toFixed(3)}: N=${frame.particles}`} className={i===sampleIndex?"selected":""} style={{height:`${7+11*frame.particles}px`}}/>)}<b>{sample.particles}</b></div>
      <h6>Model jump events</h6>{trajectory.jumps.length ? <div className="bht-events">{trajectory.jumps.map((jump, i)=><span key={i}>#{i+1} · t={jump.time.toFixed(4)} · site {jump.site+1} · N {jump.particlesBefore}→{jump.particles}</span>)}</div>:<p>No jump in this recorded interval.</p>}
      <details><summary>Conditional Fock amplitudes at this sample</summary><pre>{sample.amplitudesRe.map((re,k)=>`|${fockBasis[k].join(",")}⟩  ${re.toFixed(6)} ${sample.amplitudesIm[k]<0?"−":"+"} ${Math.abs(sample.amplitudesIm[k]).toFixed(6)}i`).join("\n")}</pre><small>Lexicographic occupation basis in N={sample.particles}; state norm 1.</small></details>
    </div><div className="bht-card"><span className="bht-kicker">B / SAVED LINDBLAD REFERENCE</span><h6>Mean site occupation</h6>
      <svg viewBox="0 0 610 205" role="img" aria-label="Trajectory ensemble and Lindblad site occupation comparison">
        {[51,114,177].map(y=><line key={y} x1="36" x2="576" y1={y} y2={y} stroke="#385062" strokeWidth="1"/>)}
        <text x="30" y="55" textAnchor="end">{ensembleScale.toFixed(1)}</text><text x="30" y="181" textAnchor="end">0</text>
        {[0,1,2].map(site=><g key={site}><path d={path(baseline.rows.map(row=>row.occupation[site]),ensembleScale)} fill="none" stroke={colors[site]} strokeWidth="5" opacity=".38"/>
          <path d={path(result.ensemble.map(row=>row.occupation[site]),ensembleScale)} fill="none" stroke={colors[site]} strokeWidth="2.5" strokeDasharray="5 4"/></g>)}
        <line x1={36+540*sampleIndex/20} x2={36+540*sampleIndex/20} y1="47" y2="177" stroke="#fff" opacity=".65"/>
        <text x="36" y="198">0</text><text x="576" y="198" textAnchor="end">{result.grid.duration.toFixed(2)} ℏ/J</text></svg>
      <p className="bht-chart-key">Solid translucent: exact Lindblad · dashed: trajectory mean</p>
      <div className="bht-values">{ensemble.occupation.map((value,site)=><div key={site}><span>Site {site+1}</span><strong>{value.toFixed(3)}</strong><small>reference {reference.occupation[site].toFixed(3)}</small></div>)}</div>
      <h6>No-jump survival from N=2</h6><svg viewBox="0 0 610 205" role="img" aria-label="Empirical no-jump survival and exponential law">
        <path d={path(result.ensemble.map(row=>row.noJumpTheory),1)} fill="none" stroke="#89dcca" strokeWidth="4"/>
        <path d={path(result.ensemble.map(row=>row.noJumpFraction),1)} fill="none" stroke="#ffc780" strokeWidth="3" strokeDasharray="5 4"/>
        <text x="36" y="198">0</text><text x="576" y="198" textAnchor="end">{result.grid.duration.toFixed(2)} ℏ/J</text></svg>
      <p className="bht-chart-key">Theory e⁻²ᵍᵗ {ensemble.noJumpTheory.toFixed(3)} · seeded sample {ensemble.noJumpFraction.toFixed(3)}</p>
      <p className="bht-uncertainty">Across all 147 plotted occupation, sector and survival comparisons: 99.9% simultaneous Hoeffding bounds ±{result.uncertainty.occupationBound.toFixed(3)} particles/site and ±{result.uncertainty.probabilityBound.toFixed(3)} probability. Largest observed deviation uses {(100*result.uncertainty.largestNormalizedDeviation).toFixed(1)}% of its bound.</p>
    </div></div>
    <p className="bht-note">Red markers are simulated one-body loss jumps under Lᵢ=√g bᵢ. They are conditional model events, not detected fluorescence or a microscope record. The separate observation response below does not detect these jumps.</p>
  </div>;
}

export function BoseChainTrajectoryLab({ source, sourceHash, sampleIndex, openRuns }: {
  source: BoseChainQuenchResult; sourceHash: string; sampleIndex: number; openRuns: BoseChainOpenSummary[];
}) {
  const baselines = openRuns.filter(row=>row.channel==="loss" && row.sites===3);
  const [baselineId, setBaselineId] = useState("");
  const [seed, setSeed] = useState("87"), [count, setCount] = useState("256");
  const [saved, setSaved] = useState<BoseChainTrajectorySummary[]>([]);
  const [result, setResult] = useState<BoseChainTrajectoryResult|null>(null);
  const [baseline, setBaseline] = useState<Awaited<ReturnType<typeof window.quantum.getBoseChainOpenRun>>|null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(()=>{ if (!baselines.some(row=>row.runId===baselineId)) setBaselineId(baselines[0]?.runId??""); },[openRuns,baselineId]);
  async function refresh() { const rows = await window.quantum.listBoseChainTrajectories();
    setSaved(rows.filter(row=>row.sourceRunId===source.runId && row.sourceResultSha256===sourceHash && row.sampleIndex===sampleIndex)); }
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[source.runId,sourceHash,sampleIndex]);
  const selected = baselines.find(row=>row.runId===baselineId);
  const selectedResult = saved.find(row=>row.runId===result?.runId);
  const valid = /^\d+$/.test(seed) && Number(seed)<=0xffffffff && /^\d+$/.test(count) && Number(count)>=128 && Number(count)<=512;
  async function open(runId: string) { setBusy(true);setError("");setResult(null);try {
    const checked = await window.quantum.getBoseChainTrajectories(runId);
    if (checked.source.runId!==source.runId || checked.source.resultSha256!==sourceHash || checked.source.sampleIndex!==sampleIndex)
      throw new Error("Trajectory source changed");
    const reference = await window.quantum.getBoseChainOpenRun(checked.baseline.runId);
    setBaseline(reference);setResult(checked);setBaselineId(checked.baseline.runId);
  } catch(cause){setError(cause instanceof Error?cause.message:String(cause));} finally {setBusy(false);} }
  async function run() {if(!selected||!valid||busy)return;setBusy(true);setError("");setResult(null);try {
    const created = await window.quantum.runBoseChainTrajectories({sourceRunId:source.runId,sourceResultSha256:sourceHash,sampleIndex,
      baselineRunId:selected.runId,baselineResultSha256:selected.resultSha256,seed:Number(seed),trajectoryCount:Number(count)});
    await refresh();await open(created.runId);
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);} }
  return <section className="bht-lab" data-testid="bose-chain-trajectory-lab"><div className="bht-hero"><p className="eyebrow">RBC-4C / QUANTUM JUMP TRAJECTORIES</p><h4>Follow one possible loss history.</h4>
      <p>Unravel a verified three-site Lindblad loss run into seeded conditional paths from the same saved N=2 quench frame. Every jump time, jump site and normalized post-jump state is saved.</p></div>
    {baselines.length?<div className="bht-controls"><label>Verified loss baseline <select aria-label="Trajectory Lindblad baseline" value={baselineId} onChange={event=>setBaselineId(event.target.value)}>{baselines.map(row=><option key={row.runId} value={row.runId}>g={row.rate} · {row.duration} ℏ/J · {row.runId}</option>)}</select></label>
      <label>Seed <input aria-label="Trajectory seed" type="number" min="0" max="4294967295" value={seed} onChange={event=>setSeed(event.target.value)}/></label>
      <label>Paths <input aria-label="Trajectory count" type="number" min="128" max="512" step="128" value={count} onChange={event=>setCount(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-trajectories" disabled={!valid||busy} onClick={()=>void run()}>{busy?"Recording…":"Run and save trajectories"}</button></div>:
      <p className="bht-empty">First save a three-site local one-body loss continuation of this frame above. Its verified Lindblad curves become the ensemble reference.</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&baseline&&<div data-testid="bose-chain-trajectory-result"><p className="bht-receipt">Verified replay <code>{result.runId}</code> · seed {result.seed} · {result.trajectoryCount} paths · Lindblad parent <code>{result.baseline.runId}</code> · result SHA-256 <code>{selectedResult?.resultSha256}</code></p><BoseChainTrajectoryVisual key={result.runId} result={result} baseline={baseline}/>
      {selectedResult&&<BoseChainObservationLab key={result.runId} trajectory={result} trajectoryHash={selectedResult.resultSha256}/>}
      {selectedResult&&<BoseChainPhotonProxyLab key={`photon:${result.runId}`} trajectory={result} trajectoryHash={selectedResult.resultSha256}/>}
      {selectedResult&&<BoseChainImageLab key={`image:${result.runId}`} trajectory={result} trajectoryHash={selectedResult.resultSha256}/>}</div>}
    <div className="bht-saved"><h5>Saved trajectories of this frame</h5>{saved.length?<div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>Open seed {row.seed}, {row.trajectoryCount} paths, g={row.rate} · {new Date(row.computedAt).toLocaleString()}</button>)}</div>:<p>None yet.</p>}</div>
  </section>;
}
