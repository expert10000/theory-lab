import React, { useEffect, useState } from "react";
import type { BoseChainTrajectoryResult } from "../../../packages/contracts/bose-chain-trajectory";
import type { BoseChainImageResult, BoseChainImageSummary } from "../../../packages/contracts/bose-chain-image";
import { boseChainBasis } from "../../../packages/models/bose-chain";

const sourceColors=["#84d9cc","#f3c081","#c8a4e8"];
function strip(counts:number[],mode:"number"|"parity"){
  const max=Math.max(1,...counts);
  return <div className={`bhi-strip bhi-strip-${mode}`} role="img" aria-label={`${mode}-sensitive nine-pixel count strip`}>
    {counts.map((count,pixel)=><div key={pixel} title={`Pixel ${pixel+1}: ${count===48?"48 or more":count} counts`}>
      <i style={{opacity:.14+.86*Math.sqrt(count/max)}}/>
      <strong>{count===48?"48+":count}</strong><small>{pixel+1}</small>
      {[2,4,6].includes(pixel)&&<em style={{background:sourceColors[[2,4,6].indexOf(pixel)]}}/>}
    </div>)}</div>;
}
function trace(values:number[]){return values.map((value,i)=>`${i?"L":"M"}${39+i*68},${170-112*value}`).join(" ");}
export function BoseChainImageVisual({result,trajectory}:{result:BoseChainImageResult;trajectory:BoseChainTrajectoryResult}){
  const [frameIndex,setFrameIndex]=useState(0),[mode,setMode]=useState<"number"|"parity">("number");
  const [trajectoryIndex,setTrajectoryIndex]=useState(()=>Math.max(0,result.samples[0].shots.findIndex(shot=>shot.latentOccupation.includes(2))));
  const frame=result.samples[frameIndex],shot=frame.shots[trajectoryIndex];
  const state=trajectory.trajectories[trajectoryIndex].samples[frame.sampleIndex];
  const prior=state.amplitudesRe.map((re,k)=>re*re+state.amplitudesIm[k]**2);
  const basis=boseChainBasis(3,shot.particles),predicted=mode==="number"?frame.predicted.numberEmpty:frame.predicted.parityEmpty;
  const observed=mode==="number"?frame.observed.numberEmpty:frame.observed.parityEmpty;
  return <div className="bhi-visual" data-testid="bose-chain-image-visual">
    <div className="bhi-head"><div><span>SYNTHETIC NINE-PIXEL STRIP</span><h5>How three lattice sites overlap in one image</h5></div><strong>t={frame.time.toFixed(3)} ℏ/J</strong></div>
    <div className="bhi-selectors"><label>Saved time <select aria-label="Chain image saved time" value={frameIndex} onChange={event=>setFrameIndex(Number(event.target.value))}>{result.samples.map((row,i)=><option key={i} value={i}>Sample {row.sampleIndex+1} · t={row.time.toFixed(3)} ℏ/J</option>)}</select></label>
      <label>Conditional path <input aria-label="Chain image path" type="range" min="0" max={frame.shots.length-1} value={trajectoryIndex} onChange={event=>setTrajectoryIndex(Number(event.target.value))}/><b>{trajectoryIndex+1} / {frame.shots.length}</b></label></div>
    <div className="bhi-source"><div><span className="bhi-kicker">LATENT FOCK DRAW</span><div className="bhi-sites">{shot.latentOccupation.map((n,site)=><div key={site} style={{borderColor:sourceColors[site]}}><strong>{n}</strong><small>SITE {site+1}</small></div>)}</div></div>
      <p>N={shot.particles} · conditional means {state.occupation.map(n=>n.toFixed(2)).join(" / ")} · Gaussian width σ={result.response.sigma.toFixed(2)} pixels. Colored ticks under each strip mark the three site centers.</p></div>
    <div className="bhi-image-grid"><article><span className="bhi-kicker">A / NUMBER-SENSITIVE IMAGE</span><h6>Signal follows occupation n</h6>{strip(shot.numberPixels,"number")}
      <p>Posterior site means {shot.numberSiteMeans.map(n=>n.toFixed(2)).join(" / ")}.</p></article>
      <article><span className="bhi-kicker">B / PARITY-SENSITIVE IMAGE</span><h6>Signal follows n mod 2</h6>{strip(shot.parityPixels,"parity")}
        <p>Posterior site means {shot.paritySiteMeans.map(n=>n.toFixed(2)).join(" / ")}. Empty and doubly occupied sites produce the same parity signal.</p></article></div>
    <div className="bhi-analysis"><article><span className="bhi-kicker">EXACT INFERENCE / FINITE FOCK SECTOR</span><h6>Prior and image posteriors</h6>
      <div className="bhi-legend"><span><i style={{background:"#9fb3c4"}}/>Prior</span><span><i style={{background:"#f2c184"}}/>Number image</span><span><i style={{background:"#bda0e1"}}/>Parity image</span></div>
      {basis.map((row,k)=><div className="bhi-fock" key={k}><code>|{row.join(",")}⟩</code><div>
        <i style={{width:`${100*prior[k]}%`,background:"#9fb3c4"}}/><i style={{width:`${100*shot.numberPosterior[k]}%`,background:"#f2c184"}}/><i style={{width:`${100*shot.parityPosterior[k]}%`,background:"#bda0e1"}}/></div></div>)}
      <p>The posterior uses the saved conditional Fock weights and all nine pixel likelihoods. It does not update a later trajectory sample.</p></article>
      <article><span className="bhi-kicker">ZERO-COUNT PIXELS / ALL SAVED PATHS</span><h6>Prediction against seeded frequency</h6>
        <div className="bhi-mode"><button type="button" aria-pressed={mode==="number"} onClick={()=>setMode("number")}>Number image</button><button type="button" aria-pressed={mode==="parity"} onClick={()=>setMode("parity")}>Parity image</button></div>
        <svg viewBox="0 0 630 205" role="img" aria-label={`${mode}-sensitive zero-count pixel probabilities`}>
          {[0,.5,1].map(value=><g key={value}><line x1="39" x2="583" y1={170-112*value} y2={170-112*value} stroke="#405468"/><text x="34" y={174-112*value} textAnchor="end">{value.toFixed(1)}</text></g>)}
          <path d={trace(predicted)} fill="none" stroke="#83d8cd" strokeWidth="4"/>
          <path d={trace(observed)} fill="none" stroke="#f5c383" strokeWidth="3" strokeDasharray="5 4"/>
          {observed.map((value,pixel)=><circle key={pixel} cx={39+pixel*68} cy={170-112*value} r="4" fill="#f5c383"/>)}
          {[0,1,2,3,4,5,6,7,8].map(pixel=><text key={pixel} x={39+pixel*68} y="195" textAnchor="middle">{pixel+1}</text>)}
        </svg>
        <p>Mint: exact zero-count probability · amber: observed zero fraction over {frame.shots.length} paths. Predicted capped mean counts/pixel: {(mode==="number"?frame.predicted.numberMean:frame.predicted.parityMean).map(n=>n.toFixed(1)).join(" · ")}.</p></article></div>
    <p className="bhi-uncertainty">Across {result.uncertainty.comparisons} zero-count pixel comparisons at all selected times, the 99.9% simultaneous Hoeffding bound is ±{result.uncertainty.zeroFractionBound.toFixed(3)}. Largest observed difference uses {(100*result.uncertainty.largestNormalizedDeviation).toFixed(1)}% of that bound.</p>
    <p className="bhi-boundary">These are independent frozen-occupation, Poisson pixel strips. The nine pixels are schematic; no optical point-spread calibration, scattering backaction, physical fluorescence image, or loss-jump detection is inferred.</p>
  </div>;
}
export function BoseChainImageLab({trajectory,trajectoryHash}:{trajectory:BoseChainTrajectoryResult;trajectoryHash:string}){
  const [indices,setIndices]=useState<number[]>([0,10,20]);
  const [seed,setSeed]=useState("7001"),[signal,setSignal]=useState("4"),[background,setBackground]=useState("0.2"),[sigma,setSigma]=useState("0.75");
  const [saved,setSaved]=useState<BoseChainImageSummary[]>([]),[result,setResult]=useState<BoseChainImageResult|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function refresh(){const rows=await window.quantum.listBoseChainImages();
    setSaved(rows.filter(row=>row.trajectoryRunId===trajectory.runId&&row.trajectoryResultSha256===trajectoryHash));}
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[trajectory.runId,trajectoryHash]);
  function toggle(index:number){setIndices(current=>current.includes(index)?current.filter(value=>value!==index):
    current.length<5?[...current,index].sort((a,b)=>a-b):current);}
  const valid=indices.length>0&&/^\d+$/.test(seed)&&Number(seed)<=0xffffffff&&
    [signal,background,sigma].every(value=>value.trim()!==""&&Number.isFinite(Number(value)))&&
    Number(signal)>=0&&Number(signal)<=8&&Number(background)>=0&&Number(background)<=1&&
    Number(sigma)>=.35&&Number(sigma)<=1.5;
  async function open(runId:string){setBusy(true);setError("");setResult(null);try{
    const checked=await window.quantum.getBoseChainImage(runId);
    if(checked.source.trajectoryRunId!==trajectory.runId||checked.source.trajectoryResultSha256!==trajectoryHash)
      throw new Error("Image source changed");
    setResult(checked);setIndices(checked.samples.map(frame=>frame.sampleIndex));
    setSeed(String(checked.seed));setSignal(String(checked.response.signal));
    setBackground(String(checked.response.background));setSigma(String(checked.response.sigma));
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}}
  async function run(){if(!valid||busy)return;setBusy(true);setError("");setResult(null);try{
    const created=await window.quantum.runBoseChainImage({trajectoryRunId:trajectory.runId,
      trajectoryResultSha256:trajectoryHash,sampleIndices:indices,seed:Number(seed),
      signal:Number(signal),background:Number(background),sigma:Number(sigma)});
    await refresh();await open(created.runId);
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}}
  const receipt=saved.find(row=>row.runId===result?.runId);
  return <section className="bhi-lab" data-testid="bose-chain-image-lab"><div className="bhi-hero"><p className="eyebrow">RBC-4F / SYNTHETIC PIXEL STRIP</p><h4>Let three lattice sites share nine pixels.</h4>
    <p>A normalized Gaussian kernel spreads each site’s count signal across a bounded strip. Select up to five saved times; each path supplies paired number and parity images plus exact finite-Fock posteriors.</p></div>
    <div className="bhi-times" role="group" aria-label="Chain image sample times">{Array.from({length:21},(_,index)=><button type="button" key={index} aria-pressed={indices.includes(index)} disabled={indices.length>=5&&!indices.includes(index)} onClick={()=>toggle(index)} title={`t=${(trajectory.grid.duration*index/20).toFixed(3)} ℏ/J`}>{index+1}</button>)}</div>
    <div className="bhi-controls"><label>Seed <input aria-label="Chain image seed" type="number" min="0" max="4294967295" value={seed} onChange={event=>setSeed(event.target.value)}/></label>
      <label>Signal s · counts/atom <input aria-label="Chain image signal" type="number" min="0" max="8" step="0.25" value={signal} onChange={event=>setSignal(event.target.value)}/></label>
      <label>Background β · counts/pixel <input aria-label="Chain image background" type="number" min="0" max="1" step="0.05" value={background} onChange={event=>setBackground(event.target.value)}/></label>
      <label>Width σ · pixels <input aria-label="Chain image width" type="number" min="0.35" max="1.5" step="0.05" value={sigma} onChange={event=>setSigma(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-image" disabled={!valid||busy} onClick={()=>void run()}>{busy?"Rendering…":"Run and save pixel strips"}</button></div>
    <p className="bhi-rule">Nine pixels, site centers 3/5/7, 0.35≤σ≤1.5, 0≤s≤8, 0≤β≤1, Poisson counts with a 48+ overflow. Each time is a separate hypothetical exposure.</p>
    {error&&<p role="alert">{error}</p>}
    {result&&<div data-testid="bose-chain-image-result"><p className="bhi-receipt">Verified replay <code>{result.runId}</code> · trajectory SHA-256 <code>{trajectoryHash}</code> · result SHA-256 <code>{receipt?.resultSha256}</code></p>
      <BoseChainImageVisual key={result.runId} result={result} trajectory={trajectory}/></div>}
    <div className="bhi-saved"><h5>Saved synthetic pixel strips from this trajectory run</h5>{saved.length?<div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>Open seed {row.seed} · samples {row.sampleIndices.map(i=>i+1).join(", ")} · s={row.signal}, β={row.background}, σ={row.sigma}</button>)}</div>:<p>None yet.</p>}</div>
  </section>;
}
