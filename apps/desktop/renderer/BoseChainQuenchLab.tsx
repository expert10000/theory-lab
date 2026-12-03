import React, { useEffect, useState } from "react";
import type { BoseChainQuenchResult, BoseChainQuenchSummary } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainRunSummary } from "../../../packages/contracts/bose-chain";
import { BoseChainQuenchVisual } from "./BoseChainQuenchVisual";
import { BoseChainMeasurementLab } from "./BoseChainMeasurementLab";
import { BoseChainOpenLab } from "./BoseChainOpenLab";
import { BoseChainEntanglementLab } from "./BoseChainEntanglementLab";
import { BoseChainBackactionLab } from "./BoseChainBackactionLab";

export function BoseChainQuenchLab({ ready, onViewScene, chainRevision = 0 }: {
  ready: boolean; onViewScene?: (runId: string, sampleIndex: number) => void; chainRevision?: number;
}) {
  const [sources, setSources] = useState<BoseChainRunSummary[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [target, setTarget] = useState("6"), [duration, setDuration] = useState("6");
  const [samples, setSamples] = useState("41");
  const [saved, setSaved] = useState<BoseChainQuenchSummary[]>([]);
  const [result, setResult] = useState<BoseChainQuenchResult|null>(null);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function refresh() {
    const [chains, quenches] = await Promise.all([
      window.quantum.listBoseChainRuns(), window.quantum.listBoseChainQuenches()]);
    const eligible = chains.filter(row => (row.sites === 3 || row.sites === 4) && row.particles === 2);
    setSources(eligible); setSaved(quenches);
    setSourceId(current => eligible.some(row=>row.runId===current)?current:eligible[0]?.runId??"");
  }
  useEffect(()=>{void refresh().catch(cause=>setError(String(cause)));},[chainRevision]);
  const source = sources.find(row=>row.runId===sourceId);
  const targetRatio = Number(target), time = Number(duration), count = Number(samples);
  const valid = source && target.trim() !== "" && duration.trim() !== "" && samples.trim() !== "" &&
    Number.isFinite(targetRatio) && targetRatio >= 0 && targetRatio <= 20 &&
    Number.isFinite(time) && time > 0 && time <= 10 && Number.isInteger(count) && count >= 21 && count <= 61;
  async function run() {
    if (!ready || !valid || !source || busy) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const output = await window.quantum.runBoseChainQuench({sourceRunId:source.runId,
        sourceResultSha256:source.resultSha256,targetRatio,duration:time,samples:count});
      setResult(await window.quantum.getBoseChainQuench(output.runId)); setSampleIndex(0);
      await refresh();
    } catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setError(""); setResult(null);
    try {
      const checked = await window.quantum.getBoseChainQuench(runId);
      setResult(checked); setSampleIndex(0);
      setSourceId(checked.source.runId); setTarget(String(checked.model.parameters.targetRatio));
      setDuration(String(checked.grid.duration)); setSamples(String(checked.grid.samples));
      await refresh();
    } catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  const summary = saved.find(row=>row.runId===result?.runId);
  return <section className="bhq-lab" data-testid="bose-chain-quench-lab">
    <div className="bhq-hero"><div><p className="eyebrow">RBC-3B / FINITE CHAIN DYNAMICS</p>
      <h4>Change the interaction. Watch the chain respond.</h4>
      <p>Begin with the verified ground state at Uᵢ/J. At t=0, switch to U𝒇/J and evolve under the new, time-independent Hamiltonian. Every displayed frame is saved from that exact calculation.</p></div>
      <div className="bhq-hero-mark" aria-hidden="true"><span>Uᵢ</span><b>→</b><span>U𝒇</span></div></div>
    <div className="bhq-controls">
      <label>Verified initial chain <select aria-label="Quench initial chain" value={sourceId} onChange={event=>{setSourceId(event.target.value);setResult(null);}}>
        {!sources.length&&<option value="">No eligible saved chain</option>}
        {sources.map(row=><option key={row.runId} value={row.runId}>L={row.sites}, N=2, Uᵢ/J={row.interactionRatio} · {row.runId.slice(-8)}</option>)}
      </select></label>
      <label>Final U/J <input aria-label="Quench final U over J" type="number" min="0" max="20" step="0.1" value={target} onChange={event=>setTarget(event.target.value)}/></label>
      <label>Duration ℏ/J <input aria-label="Quench duration" type="number" min="0.1" max="10" step="0.1" value={duration} onChange={event=>setDuration(event.target.value)}/></label>
      <label>Recorded samples <input aria-label="Quench samples" type="number" min="21" max="61" step="1" value={samples} onChange={event=>setSamples(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-quench" disabled={!ready||!valid||busy} onClick={()=>void run()}>{busy?"Calculating…":"Run and save quench"}</button>
      <button type="button" disabled={busy} onClick={()=>void refresh().catch(cause=>setError(String(cause)))}>Refresh sources</button>
    </div>
    <p className="bhq-scope">3–4 open sites · N=2 · J=1 · ℏ=1 · 0&lt; t ≤10 ℏ/J · 21–61 saved samples. Finite toy dynamics; no Rb87 material fit, detector, or thermodynamic phase transition.</p>
    {!ready&&<p className="scope-note">Native worker unavailable. Saved quench runs remain readable after verification.</p>}
    {!sources.length&&<p>Create a static L=3 or 4, N=2 chain run above to supply the initial ground state.</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&summary&&<div data-testid="bose-chain-quench-result">
      <div className="bhq-receipt"><div><span>SOURCE BOUND</span><strong>{result.source.runId}</strong><small>SHA-256 {result.source.resultSha256}</small></div>
        <div><span>RESULT</span><strong>{result.runId}</strong><small>SHA-256 {summary.resultSha256}</small></div></div>
      <div className="bhq-diagnostics"><div><small>POST-QUENCH ENERGY</small><strong>{result.diagnostics.postQuenchEnergyJ.toFixed(6)} J</strong></div>
        <div><small>MAX NORM DRIFT</small><strong>{result.diagnostics.maximumNormDrift.toExponential(2)}</strong></div>
        <div><small>MAX ENERGY DRIFT</small><strong>{result.diagnostics.maximumEnergyDriftJ.toExponential(2)} J</strong></div></div>
      <BoseChainQuenchVisual result={result} sampleIndex={sampleIndex} onSelect={setSampleIndex}/>
      <BoseChainEntanglementLab source={result} sourceHash={summary.resultSha256} sampleIndex={sampleIndex}/>
      <BoseChainBackactionLab key={`backaction-${result.runId}-${sampleIndex}`} source={result}
        sourceHash={summary.resultSha256} sampleIndex={sampleIndex}/>
      <button type="button" data-testid="view-bose-chain-quench-scene" disabled={busy}
        onClick={()=>onViewScene?.(result.runId,sampleIndex)}>Open this recorded frame in Scenes ↗</button>
      <BoseChainMeasurementLab key={`${result.runId}-${sampleIndex}`} source={result} sourceHash={summary.resultSha256} sampleIndex={sampleIndex}/>
      <BoseChainOpenLab key={`open-${result.runId}-${sampleIndex}`} ready={ready} source={result} sourceHash={summary.resultSha256} sampleIndex={sampleIndex}/>
    </div>}
    <div className="bhq-saved"><h5>Saved quenches</h5>{!saved.length?<p>No verified quench runs yet.</p>:
      <div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>
        Open L={row.sites}, U/J {row.initialRatio}→{row.targetRatio}, {row.samples} frames · {new Date(row.computedAt).toLocaleString()}</button>)}</div>}</div>
  </section>;
}
