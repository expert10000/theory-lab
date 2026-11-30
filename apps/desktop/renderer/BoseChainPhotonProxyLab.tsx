import React, { useEffect, useState } from "react";
import type { BoseChainTrajectoryResult } from "../../../packages/contracts/bose-chain-trajectory";
import type { BoseChainPhotonProxyResult, BoseChainPhotonProxySummary } from "../../../packages/contracts/bose-chain-photon-proxy";
import { boseChainBasis } from "../../../packages/models/bose-chain";

const colors=["#87d7cd","#f2bf81","#c4a5e8"];
function sites(values:number[],unit:string){
  return <div className="bhp-sites">{values.map((value,i)=><div key={i}><span style={{borderColor:colors[i]}}>{value}</span><small>SITE {i+1}{unit}</small></div>)}</div>;
}
function photons(counts:number[]){
  return <div className="bhp-photons">{counts.map((count,site)=><div key={site}>
    <div className="bhp-count" style={{color:colors[site]}}>{count===48?"48+":count}</div>
    <div className="bhp-light" style={{height:`${8+Math.min(count,20)*3}px`,background:colors[site]}}/>
    <small>SITE {site+1}</small></div>)}</div>;
}
export function BoseChainPhotonProxyVisual({result,trajectory}:{result:BoseChainPhotonProxyResult;trajectory:BoseChainTrajectoryResult}){
  const [frameIndex,setFrameIndex]=useState(0),[siteIndex,setSiteIndex]=useState(0);
  const firstFrame=result.samples[0];
  const [trajectoryIndex,setTrajectoryIndex]=useState(()=>Math.max(0,firstFrame.shots.findIndex(shot=>shot.latentOccupation.includes(2))));
  const frame=result.samples[frameIndex],shot=frame.shots[trajectoryIndex];
  const state=trajectory.trajectories[trajectoryIndex].samples[frame.sampleIndex];
  const prior=state.amplitudesRe.map((re,k)=>re*re+state.amplitudesIm[k]**2);
  const basis=boseChainBasis(3,shot.particles);
  return <div className="bhp-visual" data-testid="bose-chain-photon-proxy-visual">
    <div className="bhp-heading"><div><span>FROZEN-OCCUPATION COUNT WINDOW</span><h5>One state, two photon-count proxies</h5></div><strong>t={frame.time.toFixed(3)} ℏ/J</strong></div>
    <div className="bhp-selectors"><label>Saved time <select aria-label="Photon proxy saved time" value={frameIndex} onChange={event=>setFrameIndex(Number(event.target.value))}>{result.samples.map((row,i)=><option key={i} value={i}>Sample {row.sampleIndex+1} · t={row.time.toFixed(3)} ℏ/J</option>)}</select></label>
      <label>Conditional path <input aria-label="Photon proxy path" type="range" min="0" max={frame.shots.length-1} value={trajectoryIndex} onChange={event=>setTrajectoryIndex(Number(event.target.value))}/><b>{trajectoryIndex+1} / {frame.shots.length}</b></label></div>
    <div className="bhp-stages"><article><span className="bhp-kicker">01 / SOURCE STATE</span><h6>Sampled Fock outcome</h6>
      {sites(shot.latentOccupation,"")}<p>N={shot.particles} · conditional mean occupations {state.occupation.map(n=>n.toFixed(2)).join(" / ")}.</p>
      <p>One latent draw is shared by both count alternatives.</p></article>
      <article><span className="bhp-kicker">02 / NUMBER-SENSITIVE</span><h6>Counts scale with n</h6>
        {photons(shot.numberCounts)}<p>Posterior site means: {shot.numberSiteMeans.map(n=>n.toFixed(2)).join(" / ")}.</p>
        <p>Mean count/site = β + s·n.</p></article>
      <article><span className="bhp-kicker">03 / PARITY-SENSITIVE</span><h6>Counts scale with n mod 2</h6>
        {photons(shot.parityCounts)}<p>Posterior site means: {shot.paritySiteMeans.map(n=>n.toFixed(2)).join(" / ")}.</p>
        <p>Mean count/site = β + s·(n mod 2). Zero and two have identical count likelihoods.</p></article></div>
    <div className="bhp-comparison"><div className="bhp-card"><span className="bhp-kicker">FOCK CONFIGURATION / PRIOR → POSTERIOR</span><h6>What these counts support</h6>
      <div className="bhp-legend"><span><i style={{background:"#9fb4c5"}}/>Conditional prior</span><span><i style={{background:"#f3c183"}}/>Number counts</span><span><i style={{background:"#b99ce5"}}/>Parity counts</span></div>
      {basis.map((row,k)=><div className="bhp-fock-row" key={k}><code>|{row.join(",")}⟩</code><div>
        <i style={{width:`${100*prior[k]}%`,background:"#9fb4c5"}}/><i style={{width:`${100*shot.numberPosterior[k]}%`,background:"#f3c183"}}/><i style={{width:`${100*shot.parityPosterior[k]}%`,background:"#b99ce5"}}/></div></div>)}
      <p>Inference uses the verified conditional Fock probabilities and this run’s explicit Poisson likelihoods. It does not update later trajectory states.</p>
    </div><div className="bhp-card"><span className="bhp-kicker">COUNT DISTRIBUTIONS / ALL SAVED PATHS</span><h6>Predicted versus sampled photons</h6>
      <div className="bhp-site-tabs">{[0,1,2].map(site=><button type="button" key={site} aria-pressed={site===siteIndex} onClick={()=>setSiteIndex(site)}>Site {site+1}</button>)}</div>
      {(["number","parity"] as const).map(mode=><div className="bhp-hist" key={mode}><strong>{mode==="number"?"Number-sensitive":"Parity-sensitive"}</strong>
        {result.response.countBins.map((label,k)=><div key={label}><span>{label}</span><div><i style={{width:`${100*frame.predicted[mode][siteIndex][k]}%`,background:mode==="number"?"#f3c183":"#b99ce5"}}/><em style={{left:`${100*frame.frequencies[mode][siteIndex][k]}%`}}/></div></div>)}</div>)}
      <p>Color: predicted probability · white marker: frequency over {frame.shots.length} paths. The final bin includes 12 or more counts; each raw count is saved through the 48+ overflow bucket.</p>
    </div></div>
    <p className="bhp-bound">Across {result.uncertainty.comparisons} site/bin comparisons at the selected times, the 99.9% simultaneous Hoeffding bound is ±{result.uncertainty.probabilityBound.toFixed(3)}. The largest observed difference uses {(100*result.uncertainty.largestNormalizedDeviation).toFixed(1)}% of that bound.</p>
    <p className="bhp-boundary">These are synthetic, independent frozen-occupation count windows. They do not simulate photon scattering backaction, optical pixels, a calibrated Rb87 microscope, or detection of the source loss jumps.</p>
  </div>;
}
export function BoseChainPhotonProxyLab({trajectory,trajectoryHash}:{trajectory:BoseChainTrajectoryResult;trajectoryHash:string}){
  const [indices,setIndices]=useState<number[]>([0,10,20]);
  const [seed,setSeed]=useState("3001"),[signal,setSignal]=useState("4"),[background,setBackground]=useState("0.2");
  const [saved,setSaved]=useState<BoseChainPhotonProxySummary[]>([]),[result,setResult]=useState<BoseChainPhotonProxyResult|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function refresh(){const rows=await window.quantum.listBoseChainPhotonProxies();
    setSaved(rows.filter(row=>row.trajectoryRunId===trajectory.runId&&row.trajectoryResultSha256===trajectoryHash));}
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[trajectory.runId,trajectoryHash]);
  function toggle(index:number){setIndices(current=>current.includes(index)?current.filter(value=>value!==index):
    current.length<5?[...current,index].sort((a,b)=>a-b):current);}
  const valid=indices.length>0&&/^\d+$/.test(seed)&&Number(seed)<=0xffffffff&&signal.trim()!==""&&
    background.trim()!==""&&Number.isFinite(Number(signal))&&Number(signal)>=0&&Number(signal)<=8&&
    Number.isFinite(Number(background))&&Number(background)>=0&&Number(background)<=2;
  async function open(runId:string){setBusy(true);setError("");setResult(null);try{
    const checked=await window.quantum.getBoseChainPhotonProxy(runId);
    if(checked.source.trajectoryRunId!==trajectory.runId||checked.source.trajectoryResultSha256!==trajectoryHash)
      throw new Error("Photon proxy source changed");
    setResult(checked);setIndices(checked.samples.map(frame=>frame.sampleIndex));
    setSeed(String(checked.seed));setSignal(String(checked.response.signal));
    setBackground(String(checked.response.background));
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}}
  async function run(){if(!valid||busy)return;setBusy(true);setError("");setResult(null);try{
    const created=await window.quantum.runBoseChainPhotonProxy({trajectoryRunId:trajectory.runId,
      trajectoryResultSha256:trajectoryHash,sampleIndices:indices,seed:Number(seed),
      signal:Number(signal),background:Number(background)});
    await refresh();await open(created.runId);
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}}
  const receipt=saved.find(row=>row.runId===result?.runId);
  return <section className="bhp-lab" data-testid="bose-chain-photon-proxy-lab"><div className="bhp-hero"><p className="eyebrow">RBC-4E / PHOTON-COUNT PROXY</p><h4>Count light without inventing a microscope.</h4>
    <p>Choose up to five saved times. For each conditional path, one sampled Fock outcome feeds two separate Poisson count windows: number-sensitive and parity-sensitive. Compare the counts and posterior Fock weights.</p></div>
    <div className="bhp-times" role="group" aria-label="Photon proxy sample times">{Array.from({length:21},(_,index)=><button type="button" key={index} aria-pressed={indices.includes(index)} disabled={indices.length>=5&&!indices.includes(index)} onClick={()=>toggle(index)} title={`t=${(trajectory.grid.duration*index/20).toFixed(3)} ℏ/J`}>{index+1}</button>)}</div>
    <div className="bhp-controls"><label>Seed <input aria-label="Photon proxy seed" type="number" min="0" max="4294967295" value={seed} onChange={event=>setSeed(event.target.value)}/></label>
      <label>Signal s · counts/atom <input aria-label="Photon proxy signal" type="number" min="0" max="8" step="0.25" value={signal} onChange={event=>setSignal(event.target.value)}/></label>
      <label>Background β · counts/site <input aria-label="Photon proxy background" type="number" min="0" max="2" step="0.05" value={background} onChange={event=>setBackground(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-photon-proxy" disabled={!valid||busy} onClick={()=>void run()}>{busy?"Counting…":"Run and save photon proxy"}</button></div>
    <p className="bhp-rule">Number-sensitive mean β+s·n; parity-sensitive mean β+s·(n mod 2). Counts are Poisson with 48+ overflow. 0≤s≤8, 0≤β≤2. Every time is a separate hypothetical exposure.</p>
    {error&&<p role="alert">{error}</p>}
    {result&&<div data-testid="bose-chain-photon-proxy-result"><p className="bhp-receipt">Verified replay <code>{result.runId}</code> · trajectory SHA-256 <code>{trajectoryHash}</code> · result SHA-256 <code>{receipt?.resultSha256}</code></p>
      <BoseChainPhotonProxyVisual key={result.runId} result={result} trajectory={trajectory}/></div>}
    <div className="bhp-saved"><h5>Saved photon-count proxies from this trajectory run</h5>{saved.length?<div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>Open seed {row.seed} · samples {row.sampleIndices.map(i=>i+1).join(", ")} · s={row.signal}, β={row.background}</button>)}</div>:<p>None yet.</p>}</div>
  </section>;
}
