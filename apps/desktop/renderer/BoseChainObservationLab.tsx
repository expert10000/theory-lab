import React, { useEffect, useState } from "react";
import type { BoseChainTrajectoryResult } from "../../../packages/contracts/bose-chain-trajectory";
import type { BoseChainObservationResult, BoseChainObservationSummary } from "../../../packages/contracts/bose-chain-observation";

const siteColors=["#84dbcc","#f5c183","#c8a5ec"];
function lattice(values:number[]) {
  return <div className="bho2-lattice">{values.map((value,site)=><div key={site}><i style={{borderColor:siteColors[site],background:`color-mix(in srgb, ${siteColors[site]} ${20+Math.min(value,2)*28}%, #172434)`}}>{value}</i><span>SITE {site+1}</span></div>)}</div>;
}
export function BoseChainObservationVisual({result,trajectory}: {result:BoseChainObservationResult;trajectory:BoseChainTrajectoryResult}) {
  const [frameIndex,setFrameIndex]=useState(0),[trajectoryIndex,setTrajectoryIndex]=useState(0);
  const frame=result.samples[frameIndex],shot=frame.shots[trajectoryIndex];
  const conditional=trajectory.trajectories[trajectoryIndex].samples[frame.sampleIndex];
  return <div className="bho2-visual" data-testid="bose-chain-observation-visual">
    <div className="bho2-head"><div><span>PAIRED COUNTERFACTUAL READOUTS</span><h5>From hidden state to reported sites</h5></div><strong>t={frame.time.toFixed(3)} ℏ/J</strong></div>
    <div className="bho2-selectors"><label>Saved time <select aria-label="Observation saved time" value={frameIndex} onChange={event=>setFrameIndex(Number(event.target.value))}>{result.samples.map((row,i)=><option key={i} value={i}>Sample {row.sampleIndex+1} · t={row.time.toFixed(3)} ℏ/J</option>)}</select></label>
      <label>Conditional path <input aria-label="Observation path" type="range" min="0" max={frame.shots.length-1} value={trajectoryIndex} onChange={event=>setTrajectoryIndex(Number(event.target.value))}/><b>{trajectoryIndex+1} / {frame.shots.length}</b></label></div>
    <div className="bho2-stages"><article><span className="bho2-kicker">01 / HIDDEN CONDITIONAL STATE</span><h6>Latent Fock occupation</h6>
      {lattice(shot.idealNumber)}<p>Sampled from the verified conditional state with N={shot.particles}. Conditional means: {conditional.occupation.map(n=>n.toFixed(2)).join(" · ")}.</p></article>
      <article><span className="bho2-kicker">02 / IDEAL READOUT</span><h6>Number and parity</h6>
        {lattice(shot.idealNumber)}<div className="bho2-bits">{shot.idealParity.map((bit,site)=><span key={site}>Site {site+1}: <b>{bit?"odd":"even"}</b></span>)}</div>
        <p>Parity maps both 0 and 2 to even. These are paired alternatives derived from one latent Fock draw.</p></article>
      <article><span className="bho2-kicker">03 / BOUNDED RESPONSE</span><h6>Reported number and parity</h6>
        {lattice(shot.observedNumber)}<div className="bho2-bits">{shot.observedParity.map((bit,site)=><span key={site}>Site {site+1}: <b>{bit?"odd":"even"}</b></span>)}</div>
        <p>η={result.response.efficiency.toFixed(2)} · false positive f={result.response.falsePositive.toFixed(2)}. Number and parity responses are sampled separately.</p></article></div>
    <div className="bho2-distributions"><div><span className="bho2-kicker">OBSERVED NUMBER / PREDICTION VS FREQUENCY</span>
      {[0,1,2].map(site=><div className="bho2-dist-row" key={site}><strong>Site {site+1}</strong>{[0,1,2].map(n=><div key={n}><small>{n}</small><i style={{width:`${100*frame.predicted.observedNumber[site][n]}%`,background:siteColors[site]}}/><em style={{left:`${100*frame.frequencies.observedNumber[site][n]}%`}}/></div>)}</div>)}</div>
      <div><span className="bho2-kicker">OBSERVED PARITY / PREDICTION VS FREQUENCY</span>
        {[0,1,2].map(site=><div className="bho2-dist-row" key={site}><strong>Site {site+1}</strong>{[0,1].map(bit=><div key={bit}><small>{bit?"odd":"even"}</small><i style={{width:`${100*frame.predicted.observedParity[site][bit]}%`,background:siteColors[site]}}/><em style={{left:`${100*frame.frequencies.observedParity[site][bit]}%`}}/></div>)}</div>)}</div></div>
    <p className="bho2-key">Color bar: exact predicted probability from all saved conditional states · white tick: seeded outcome frequency over {frame.shots.length} paths. Across {result.uncertainty.comparisons} ideal and observed comparisons, 99.9% simultaneous bound ±{result.uncertainty.probabilityBound.toFixed(3)}; largest deviation uses {(100*result.uncertainty.largestNormalizedDeviation).toFixed(1)}% of the bound.</p>
    <p className="bho2-boundary">Loss jump times and sites remain in the source trajectory. Reported site outcomes are synthetic observations from this explicit toy response; they are not detected loss events, fluorescence photons, or a calibrated microscope.</p>
  </div>;
}
export function BoseChainObservationLab({trajectory,trajectoryHash}: {trajectory:BoseChainTrajectoryResult;trajectoryHash:string}) {
  const [indices,setIndices]=useState<number[]>([0,10,20]);
  const [seed,setSeed]=useState("2087"),[efficiency,setEfficiency]=useState("0.85"),[falsePositive,setFalsePositive]=useState("0.02");
  const [saved,setSaved]=useState<BoseChainObservationSummary[]>([]),[result,setResult]=useState<BoseChainObservationResult|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function refresh(){const rows=await window.quantum.listBoseChainObservations();
    setSaved(rows.filter(row=>row.trajectoryRunId===trajectory.runId&&row.trajectoryResultSha256===trajectoryHash));}
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[trajectory.runId,trajectoryHash]);
  function toggle(index:number){setIndices(current=>current.includes(index)?current.filter(value=>value!==index):
    current.length<5?[...current,index].sort((a,b)=>a-b):current);}
  const valid=indices.length>0&&/^\d+$/.test(seed)&&Number(seed)<=0xffffffff&&
    efficiency.trim()!==""&&falsePositive.trim()!==""&&Number.isFinite(Number(efficiency))&&
    Number(efficiency)>=0&&Number(efficiency)<=1&&Number.isFinite(Number(falsePositive))&&
    Number(falsePositive)>=0&&Number(falsePositive)<=.2;
  async function open(runId:string){setBusy(true);setError("");setResult(null);try{
    const checked=await window.quantum.getBoseChainObservations(runId);
    if(checked.source.trajectoryRunId!==trajectory.runId||checked.source.trajectoryResultSha256!==trajectoryHash)
      throw new Error("Observation source changed");
    setResult(checked);setIndices(checked.samples.map(frame=>frame.sampleIndex));
    setSeed(String(checked.seed));setEfficiency(String(checked.response.efficiency));
    setFalsePositive(String(checked.response.falsePositive));
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}}
  async function run(){if(!valid||busy)return;setBusy(true);setError("");setResult(null);try{
    const created=await window.quantum.runBoseChainObservations({trajectoryRunId:trajectory.runId,
      trajectoryResultSha256:trajectoryHash,sampleIndices:indices,seed:Number(seed),
      efficiency:Number(efficiency),falsePositive:Number(falsePositive)});
    await refresh();await open(created.runId);
  }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}}
  const receipt=saved.find(row=>row.runId===result?.runId);
  return <section className="bho2-lab" data-testid="bose-chain-observation-lab"><div className="bho2-hero"><p className="eyebrow">RBC-4D / BOUNDED OBSERVATION RECORDS</p><h4>Read the chain after conditional loss.</h4>
    <p>Select up to five saved times. Every path contributes one seeded latent Fock draw, ideal number/parity outcomes, and separate imperfect reports. The response is explicit and bounded.</p></div>
    <div className="bho2-times" role="group" aria-label="Observation sample times">{Array.from({length:21},(_,index)=><button type="button" key={index} aria-pressed={indices.includes(index)} disabled={indices.length>=5&&!indices.includes(index)} onClick={()=>toggle(index)} title={`t=${(trajectory.grid.duration*index/20).toFixed(3)} ℏ/J`}>{index+1}</button>)}</div>
    <div className="bho2-controls"><label>Seed <input aria-label="Observation seed" type="number" min="0" max="4294967295" value={seed} onChange={event=>setSeed(event.target.value)}/></label>
      <label>Detection efficiency η <input aria-label="Observation efficiency" type="number" min="0" max="1" step="0.01" value={efficiency} onChange={event=>setEfficiency(event.target.value)}/></label>
      <label>False positive f <input aria-label="Observation false positive" type="number" min="0" max="0.2" step="0.01" value={falsePositive} onChange={event=>setFalsePositive(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-observations" disabled={!valid||busy} onClick={()=>void run()}>{busy?"Sampling…":"Run and save observations"}</button></div>
    <p className="bho2-rule">Number response: independent detection of each atom, plus at most one false count, capped at two. Parity response: a single bit with odd-state efficiency η and even-state false-positive rate f. 0≤η≤1, 0≤f≤0.2.</p>
    {error&&<p role="alert">{error}</p>}
    {result&&<div data-testid="bose-chain-observation-result"><p className="bho2-receipt">Verified replay <code>{result.runId}</code> · source trajectory SHA-256 <code>{trajectoryHash}</code> · result SHA-256 <code>{receipt?.resultSha256}</code></p>
      <BoseChainObservationVisual key={result.runId} result={result} trajectory={trajectory}/></div>}
    <div className="bho2-saved"><h5>Saved observation records from this trajectory run</h5>{saved.length?<div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>Open seed {row.seed} · samples {row.sampleIndices.map(i=>i+1).join(", ")} · η={row.efficiency}, f={row.falsePositive}</button>)}</div>:<p>None yet.</p>}</div>
  </section>;
}
