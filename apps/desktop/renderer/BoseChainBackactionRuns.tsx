import React, { useEffect, useState } from "react";
import type { BoseChainBackactionBridge, BoseChainBackactionResult,
  BoseChainBackactionSummary } from "../../../packages/contracts/bose-chain-backaction";
import { BoseChainBackactionVisual } from "./BoseChainBackactionLab";

export function BoseChainBackactionRuns({bridge,onViewScene}:{
  bridge:BoseChainBackactionBridge;onViewScene?:(runId:string,sampleIndex:number)=>void;
}){
  const [runs,setRuns]=useState<BoseChainBackactionSummary[]>([]);
  const [selected,setSelected]=useState<{summary:BoseChainBackactionSummary;result:BoseChainBackactionResult}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{void bridge.listBoseChainBackactions().then(setRuns).catch(cause=>setError(String(cause)));},[bridge]);
  async function inspect(summary:BoseChainBackactionSummary){
    setBusy(true);setError("");setSelected(null);
    try{
      const result=await bridge.getBoseChainBackaction(summary.runId);
      const current=(await bridge.listBoseChainBackactions()).find(row=>row.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)
        throw new Error("Saved backaction or parent changed; refresh runs");
      setSelected({summary:current,result});
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  return <section className="panel" data-testid="chain-backaction-runs">
    <p className="eyebrow">RbC-4G / IDEAL CONDITIONAL STATES</p><h3>Saved single-site backaction</h3>
    <p>Number and parity branches reopen only after both source hashes and every conditional state pass replay checks.</p>
    {!runs.length?<p>No verified backaction runs yet. Save a four-site analysis in Atlas.</p>:
      <div className="runs-list">{runs.map(row=><article className="run-row" key={row.runId} data-testid="saved-chain-backaction-run">
        <div><strong>Frame {row.sampleIndex+1} · site {row.siteIndex+1}</strong><small> · {row.sourceRunId}</small><code>{row.runId}</code></div>
        <button type="button" disabled={busy} onClick={()=>void inspect(row)}>Inspect saved backaction</button>
      </article>)}</div>}
    {error&&<p role="alert">{error}</p>}
    {selected&&<div data-testid="chain-backaction-run-inspection">
      <p>Quench SHA-256 <code>{selected.summary.sourceResultSha256}</code> · entropy SHA-256 <code>{selected.summary.entanglementResultSha256}</code> · branch SHA-256 <code>{selected.summary.resultSha256}</code></p>
      <BoseChainBackactionVisual key={selected.result.runId} result={selected.result}/>
      {onViewScene&&<button type="button" onClick={()=>onViewScene(selected.result.source.sourceRunId,
        selected.result.source.sampleIndex)}>Open saved branches in Scenes ↗</button>}
    </div>}
  </section>;
}
