import React, { useEffect, useState } from "react";
import type { BoseChainEntanglementBridge, BoseChainEntanglementResult,
  BoseChainEntanglementSummary } from "../../../packages/contracts/bose-chain-entanglement";
import { BoseChainEntanglementVisual } from "./BoseChainEntanglementLab";

export function BoseChainEntanglementRuns({ bridge, onViewScene }: {
  bridge: BoseChainEntanglementBridge; onViewScene?: (runId: string, sampleIndex: number) => void;
}) {
  const [runs, setRuns] = useState<BoseChainEntanglementSummary[]>([]);
  const [selected, setSelected] = useState<{summary:BoseChainEntanglementSummary;result:BoseChainEntanglementResult}|null>(null);
  const [sampleIndex, setSampleIndex] = useState(0), [cutIndex, setCutIndex] = useState(1);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { void bridge.listBoseChainEntanglements().then(setRuns).catch(cause => setError(String(cause))); }, [bridge]);
  async function inspect(summary: BoseChainEntanglementSummary) {
    setBusy(true); setError(""); setSelected(null);
    try {
      const result = await bridge.getBoseChainEntanglement(summary.runId);
      const current = (await bridge.listBoseChainEntanglements()).find(row => row.runId===summary.runId);
      if (!current || current.resultSha256!==summary.resultSha256)
        throw new Error("Saved entanglement or quench parent changed; refresh runs");
      setSelected({summary:current,result}); setSampleIndex(0); setCutIndex(1);
    } catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  return <section className="panel" data-testid="chain-entanglement-runs">
    <p className="eyebrow">RbC-3C / SOURCE-BOUND SPATIAL CUTS</p>
    <h3>Saved finite-chain mode entanglement</h3>
    <p>Every spectrum and entropy component is rechecked against the exact four-site quench amplitudes before opening.</p>
    {runs.length===0?<p>No verified entanglement analyses yet. Analyze a saved four-site quench in Atlas.</p>:
      <div className="runs-list">{runs.map(row=><article className="run-row" key={row.runId}>
        <div><strong>{row.runId}</strong><small> · {row.samples} recorded frames · quench {row.sourceRunId}</small></div>
        <button type="button" disabled={busy} onClick={()=>void inspect(row)}>Inspect saved entanglement</button>
      </article>)}</div>}
    {error&&<p role="alert">{error}</p>}
    {selected&&<div data-testid="chain-entanglement-run-inspection">
      <p>Quench SHA-256 <code>{selected.summary.sourceResultSha256}</code> · analysis SHA-256 <code>{selected.summary.resultSha256}</code></p>
      <label>Recorded frame {sampleIndex+1}/{selected.result.frames.length}
        <input aria-label="Saved entanglement frame" type="range" min="0" max={selected.result.frames.length-1}
          value={sampleIndex} onChange={event=>setSampleIndex(Number(event.target.value))}/></label>
      <BoseChainEntanglementVisual result={selected.result} sampleIndex={sampleIndex} cutIndex={cutIndex} onCut={setCutIndex}/>
      {onViewScene&&<button type="button" onClick={()=>onViewScene(selected.result.source.sourceRunId,sampleIndex)}>
        Step through saved values in Scenes ↗</button>}
    </div>}
  </section>;
}
