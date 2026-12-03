import React, { useEffect, useState } from "react";
import type { BoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainEntanglementSummary } from "../../../packages/contracts/bose-chain-entanglement";
import type { BoseChainBackactionResult, BoseChainBackactionState,
  BoseChainBackactionSummary } from "../../../packages/contracts/bose-chain-backaction";

const basisLabel=(basis:number[])=>`|${basis.join("")}⟩`;
function StateCard({title,state,basis}: {title:string;state:BoseChainBackactionState;basis:number[][]}){
  return <article className="bhb-state"><h6>{title}</h6>
    <div className="bhb-lattice" aria-label={`${title} mean occupations`}>{state.occupation.map((value,i)=><div key={i}>
      <span>site {i+1}</span><b style={{height:`${14+45*value}px`}}/>
      <strong>{value.toFixed(3)}</strong></div>)}</div>
    <div className="bhb-fock" aria-label={`${title} Fock probabilities`}>{basis.map((occupation,i)=>{
      const probability=state.amplitudesRe[i]**2+state.amplitudesIm[i]**2;
      return <div key={i} className="bhb-fock-row"><span>{basisLabel(occupation)}</span>
        <div><i style={{width:`${100*probability}%`}}/></div><span>{probability.toFixed(3)}</span></div>;
    })}</div>
    <div className="bhb-cuts">{state.cuts.map(cut=><div key={cut.afterSite}>
      <small>cut {cut.afterSite}|{4-cut.afterSite}</small><strong>{cut.entropy.toFixed(4)} nats</strong>
      <span>number {cut.numberEntropy.toFixed(4)} · config {cut.configurationEntropy.toFixed(4)}</span>
    </div>)}</div>
  </article>;
}

export function BoseChainBackactionVisual({result}: {result:BoseChainBackactionResult}){
  const [channelIndex,setChannelIndex]=useState(0),[outcomeIndex,setOutcomeIndex]=useState(0);
  const channel=result.channels[channelIndex],branch=channel.outcomes[outcomeIndex];
  return <div className="bhb-visual" data-testid="bose-chain-backaction-visual">
    <div className="bhb-channel-picker" role="group" aria-label="Projective measurement channel">
      {result.channels.map((item,index)=><button type="button" key={item.channel} aria-pressed={channelIndex===index}
        onClick={()=>{setChannelIndex(index);setOutcomeIndex(0);}}>{item.channel==="number"?"Number-resolved":"Parity-only"}</button>)}</div>
    <div className="bhb-outcomes" role="group" aria-label="Saved projective outcomes">
      {channel.outcomes.map((item,index)=><button type="button" key={item.outcome} aria-pressed={outcomeIndex===index}
        onClick={()=>setOutcomeIndex(index)}><span>{item.outcome}</span><strong>p={item.probability.toFixed(5)}</strong></button>)}</div>
    <div className="bhb-pair"><StateCard title="Before measurement" state={result.before} basis={result.basis}/>
      {branch.state?<StateCard title={`${channel.channel} outcome ${branch.outcome} · conditional state`}
        state={branch.state} basis={result.basis}/>:<article className="bhb-state bhb-impossible"><h6>{branch.outcome}</h6><p>Zero probability. No normalized conditional state exists.</p></article>}</div>
    <p className="bhb-diagnostic">Σp={channel.diagnostics.probabilitySum.toFixed(9)} · maximum branch norm error {channel.diagnostics.maximumConditionalNormError.toExponential(2)} · nonselective channel error {channel.diagnostics.maximumEnsembleError.toExponential(2)}</p>
    <p className="scope-note">Ideal, instantaneous single-site projection at t={result.time.toFixed(3)} ℏ/J. The parity-even branch keeps amplitudes with local occupations 0 and 2 in one coherent conditional state. These are finite-chain mode entropies, not a detector response or continuous monitoring.</p>
  </div>;
}

export function BoseChainBackactionLab({source,sourceHash,sampleIndex}: {
  source:BoseChainQuenchResult;sourceHash:string;sampleIndex:number;
}){
  const [analyses,setAnalyses]=useState<BoseChainEntanglementSummary[]>([]);
  const [analysisId,setAnalysisId]=useState("");
  const [siteIndex,setSiteIndex]=useState(1);
  const [runs,setRuns]=useState<BoseChainBackactionSummary[]>([]);
  const [result,setResult]=useState<BoseChainBackactionResult|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function refresh(){
    const [allAnalyses,allRuns]=await Promise.all([
      window.quantum.listBoseChainEntanglements(),window.quantum.listBoseChainBackactions()]);
    const eligible=allAnalyses.filter(row=>row.sourceRunId===source.runId&&row.sourceResultSha256===sourceHash);
    setAnalyses(eligible);setAnalysisId(current=>eligible.some(row=>row.runId===current)?current:eligible[0]?.runId??"");
    setRuns(allRuns.filter(row=>row.sourceRunId===source.runId&&row.sourceResultSha256===sourceHash&&row.sampleIndex===sampleIndex));
  }
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[source.runId,sourceHash,sampleIndex]);
  const analysis=analyses.find(row=>row.runId===analysisId);
  async function create(){
    if(!analysis)return;
    setBusy(true);setError("");setResult(null);
    try{
      const made=await window.quantum.runBoseChainBackaction({sourceRunId:source.runId,
        sourceResultSha256:sourceHash,entanglementRunId:analysis.runId,
        entanglementResultSha256:analysis.resultSha256,sampleIndex,siteIndex});
      setResult(await window.quantum.getBoseChainBackaction(made.runId));await refresh();
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  async function open(runId:string){
    setBusy(true);setError("");setResult(null);
    try{setResult(await window.quantum.getBoseChainBackaction(runId));}
    catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  if(source.model.parameters.sites!==4)return null;
  const summary=runs.find(row=>row.runId===result?.runId);
  return <section className="bhb-lab" data-testid="bose-chain-backaction-lab">
    <p className="eyebrow">RbC-4G / IDEAL PROJECTIVE BACKACTION</p><h5>Observe one site. Compare the conditional states.</h5>
    <p>Every possible number or parity outcome is saved from the same verified quench frame. Select a site, then compare the state and spatial-cut entropies before and after projection.</p>
    {!analyses.length?<p>Save a four-site entanglement analysis above to bind the pre-measurement spectra.</p>:
      <div className="bhb-controls"><label>Verified entanglement run <select aria-label="Backaction entanglement source" value={analysisId} onChange={event=>setAnalysisId(event.target.value)}>
        {analyses.map(row=><option key={row.runId} value={row.runId}>{row.runId.slice(-8)}</option>)}</select></label>
        <label>Measured site <select aria-label="Backaction measured site" value={siteIndex} onChange={event=>{setSiteIndex(Number(event.target.value));setResult(null);}}>
          {[0,1,2,3].map(index=><option key={index} value={index}>site {index+1}</option>)}</select></label>
        <button type="button" data-testid="run-bose-chain-backaction" disabled={busy||!analysis} onClick={()=>void create()}>{busy?"Verifying…":"Project and save both channels"}</button></div>}
    <div className="dynamics-actions">{runs.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>
      Open site {row.siteIndex+1} · {row.runId.slice(-8)}</button>)}</div>
    {error&&<p role="alert">{error}</p>}
    {result&&summary&&<div data-testid="bose-chain-backaction-result">
      <p className="bhq-scope">Quench SHA-256 <code>{summary.sourceResultSha256}</code> · entropy SHA-256 <code>{summary.entanglementResultSha256}</code> · branch SHA-256 <code>{summary.resultSha256}</code></p>
      <BoseChainBackactionVisual key={result.runId} result={result}/></div>}
  </section>;
}
