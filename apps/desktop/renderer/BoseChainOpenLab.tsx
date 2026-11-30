import React, { useEffect, useState } from "react";
import type { BoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainOpenResult, BoseChainOpenSummary } from "../../../packages/contracts/bose-chain-open";
import { BoseChainOpenVisual } from "./BoseChainOpenVisual";
import { BoseChainTrajectoryLab } from "./BoseChainTrajectoryLab";

export function BoseChainOpenLab({ ready, source, sourceHash, sampleIndex }: {
  ready: boolean; source: BoseChainQuenchResult; sourceHash: string; sampleIndex: number;
}) {
  const [channel, setChannel] = useState<"dephasing"|"loss">("dephasing");
  const [rate, setRate] = useState("0.3"), [duration, setDuration] = useState("2");
  const [saved, setSaved] = useState<BoseChainOpenSummary[]>([]);
  const [result, setResult] = useState<BoseChainOpenResult|null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function refresh() {
    const rows = await window.quantum.listBoseChainOpenRuns();
    setSaved(rows.filter(row=>row.sourceRunId===source.runId &&
      row.sourceResultSha256===sourceHash && row.sampleIndex===sampleIndex));
  }
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[source.runId,sourceHash,sampleIndex]);
  const numericRate = Number(rate), time = Number(duration);
  const valid = rate.trim()!=="" && duration.trim()!=="" && Number.isFinite(numericRate) &&
    numericRate>=0 && numericRate<=1 && Number.isFinite(time) && time>0 && time<=5;
  async function run() {
    if (!ready || !valid || busy) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const created = await window.quantum.runBoseChainOpen({sourceRunId:source.runId,
        sourceResultSha256:sourceHash,sampleIndex,channel,rate:numericRate,duration:time});
      setResult(await window.quantum.getBoseChainOpenRun(created.runId));
      await refresh();
    } catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setError(""); setResult(null);
    try {
      const checked = await window.quantum.getBoseChainOpenRun(runId);
      if (checked.source.runId!==source.runId || checked.source.resultSha256!==sourceHash ||
          checked.source.sampleIndex!==sampleIndex) throw new Error("Open-chain source changed");
      setResult(checked); setChannel(checked.model.parameters.channel);
      setRate(String(checked.model.parameters.rate)); setDuration(String(checked.grid.duration));
    } catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  const summary = saved.find(row=>row.runId===result?.runId);
  return <section className="bho-lab" data-testid="bose-chain-open-lab">
    <div className="bho-hero"><p className="eyebrow">RBC-4B / OPEN-SYSTEM CHAIN</p>
      <h4>Let the environment act on the chain.</h4>
      <p>Continue one exact saved quench frame under the same Bose–Hubbard Hamiltonian. Choose local number dephasing or local one-body loss, then compare their recorded mixed-state dynamics. The rate g=γℏ/J is dimensionless.</p></div>
    <p className="bho-source">Source {source.runId} · frame {sampleIndex+1}/{source.rows.length} · t={source.rows[sampleIndex].time.toFixed(3)} ℏ/J · SHA-256 {sourceHash}</p>
    <div className="bho-controls"><label>Channel <select aria-label="Open-chain channel" value={channel} onChange={event=>setChannel(event.target.value as "dephasing"|"loss")}>
        <option value="dephasing">Local number dephasing · Lᵢ=√g nᵢ</option>
        <option value="loss">Local one-body loss · Lᵢ=√g bᵢ</option></select></label>
      <label>Rate g=γℏ/J <input aria-label="Open-chain rate" type="number" min="0" max="1" step="0.05" value={rate} onChange={event=>setRate(event.target.value)}/></label>
      <label>Duration ℏ/J <input aria-label="Open-chain duration" type="number" min="0.1" max="5" step="0.1" value={duration} onChange={event=>setDuration(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-open" disabled={!ready||!valid||busy} onClick={()=>void run()}>{busy?"Evolving…":"Run and save open chain"}</button></div>
    <p className="bho-scope">3–4 open sites · initial N=2 · 21 recorded samples · 0≤g≤1. Dephasing remains in N=2; loss retains the N=2,1,0 sectors. Ideal Lindblad channels only.</p>
    {!ready&&<p className="scope-note">Native worker unavailable. Saved open-chain runs remain readable after verification.</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&summary&&<div data-testid="bose-chain-open-result"><p className="bho-receipt">Verified {result.model.parameters.channel} run <code>{result.runId}</code> · result SHA-256 <code>{summary.resultSha256}</code></p>
      <BoseChainOpenVisual key={result.runId} result={result}/></div>}
    <div className="bho-saved"><h5>Saved open-chain continuations of this frame</h5>{!saved.length?<p>None yet.</p>:
      <div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>
        Open {row.channel}, g={row.rate}, {row.duration} ℏ/J · {new Date(row.computedAt).toLocaleString()}</button>)}</div>}</div>
    {source.model.parameters.sites===3&&<BoseChainTrajectoryLab key={`${source.runId}:${sampleIndex}`} source={source} sourceHash={sourceHash} sampleIndex={sampleIndex} openRuns={saved}/>}
  </section>;
}
