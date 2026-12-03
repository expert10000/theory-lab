import React,{useEffect,useState} from "react";
import type {PreparationBridge,PreparationResult,PreparationSummary} from "../../../packages/contracts/rb87-preparation";
import {PreparationVisual} from "./PreparationLab";

export function PreparationRuns({bridge}:{bridge:PreparationBridge}){
  const [runs,setRuns]=useState<PreparationSummary[]>([]);
  const [selected,setSelected]=useState<{summary:PreparationSummary;result:PreparationResult}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{void bridge.listPreparations().then(setRuns).catch(cause=>setError(String(cause)));},[bridge]);
  async function inspect(summary:PreparationSummary){
    setBusy(true);setError("");setSelected(null);
    try{
      const result=await bridge.getPreparation(summary.runId);
      const current=(await bridge.listPreparations()).find(row=>row.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)
        throw new Error("Saved preparation or pinned source changed; refresh runs");
      setSelected({summary:current,result});
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  return <section className="panel" data-testid="preparation-runs">
    <p className="eyebrow">CHAPTER VIII / VERIFIED KNOWN-TARGET PREPARATION</p><h3>Saved dimer preparation runs</h3>
    <p>Each exact master curve and seeded reset path reopens only after PDF, table, integrity and scientific replay checks.</p>
    {!runs.length?<p>No verified preparation runs yet. Open the Bose–Hubbard Atlas pane to create one.</p>:
      <div className="runs-list">{runs.map(row=><article className="run-row" key={row.runId} data-testid="saved-preparation-run">
        <div><strong>{row.trajectories} paths · seed {row.seed}</strong><small> · {new Date(row.computedAt).toLocaleString()}</small><code>{row.runId}</code></div>
        <button type="button" disabled={busy} onClick={()=>void inspect(row)}>Inspect preparation</button>
      </article>)}</div>}
    {error&&<p role="alert">{error}</p>}
    {selected&&<div data-testid="preparation-run-inspection">
      <p>Result SHA-256 <code>{selected.summary.resultSha256}</code> · PDF SHA-256 <code>{selected.summary.source.pdfSha256}</code> · table SHA-256 <code>{selected.summary.source.csvSha256}</code></p>
      <PreparationVisual key={selected.result.runId} result={selected.result}/>
    </div>}
  </section>;
}
