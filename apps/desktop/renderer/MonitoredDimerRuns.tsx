import React,{useEffect,useState} from "react";
import type {MonitoredDimerBridge,MonitoredDimerResult,MonitoredDimerSummary} from "../../../packages/contracts/rb87-monitored-dimer";
import {MonitoredDimerVisual} from "./MonitoredDimerLab";

export function MonitoredDimerRuns({bridge}:{bridge:MonitoredDimerBridge}){
  const [runs,setRuns]=useState<MonitoredDimerSummary[]>([]);
  const [selected,setSelected]=useState<{summary:MonitoredDimerSummary;result:MonitoredDimerResult}|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{void bridge.listMonitoredDimers().then(setRuns).catch(cause=>setError(String(cause)));},[bridge]);
  async function inspect(summary:MonitoredDimerSummary){
    setBusy(true);setError("");setSelected(null);
    try{
      const result=await bridge.getMonitoredDimer(summary.runId);
      const current=(await bridge.listMonitoredDimers()).find(row=>row.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)
        throw new Error("Saved monitored dimer or pinned source changed; refresh runs");
      setSelected({summary:current,result});
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  return <section className="panel" data-testid="monitored-dimer-runs">
    <p className="eyebrow">CHAPTER VIII / VERIFIED CONDITIONAL PATHS</p><h3>Saved monitored dimer runs</h3>
    <p>Each exact master curve, conditional path, and archive comparison reopens only after source-hash and deterministic replay checks.</p>
    {!runs.length?<p>No verified monitored dimer runs yet. Open the Bose–Hubbard Atlas pane to create one.</p>:
      <div className="runs-list">{runs.map(row=><article className="run-row" key={row.runId} data-testid="saved-monitored-dimer-run">
        <div><strong>{row.trajectoriesPerStrength} paths per strength · seed {row.seed}</strong><small> · {new Date(row.computedAt).toLocaleString()}</small><code>{row.runId}</code></div>
        <button type="button" disabled={busy} onClick={()=>void inspect(row)}>Inspect monitored dimer</button>
      </article>)}</div>}
    {error&&<p role="alert">{error}</p>}
    {selected&&<div data-testid="monitored-dimer-run-inspection">
      <p>Result SHA-256 <code>{selected.summary.resultSha256}</code> · PDF SHA-256 <code>{selected.summary.source.pdfSha256}</code> · table SHA-256 <code>{selected.summary.source.csvSha256}</code></p>
      <MonitoredDimerVisual key={selected.result.runId} result={selected.result}/>
    </div>}
  </section>;
}
