import React, { useEffect, useState } from "react";
import type { BoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainMeasurementResult, BoseChainMeasurementSummary } from "../../../packages/contracts/bose-chain-measurement";
import { BoseChainMeasurementVisual } from "./BoseChainMeasurementVisual";

export function BoseChainMeasurementLab({ source, sourceHash, sampleIndex }: {
  source: BoseChainQuenchResult; sourceHash: string; sampleIndex: number;
}) {
  const [seed, setSeed] = useState("87"), [shotCount, setShotCount] = useState("64");
  const [saved, setSaved] = useState<BoseChainMeasurementSummary[]>([]);
  const [result, setResult] = useState<BoseChainMeasurementResult|null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function refresh() {
    const rows = await window.quantum.listBoseChainMeasurements();
    setSaved(rows.filter(row => row.sourceRunId === source.runId &&
      row.sourceResultSha256 === sourceHash && row.sampleIndex === sampleIndex));
  }
  useEffect(() => { setResult(null); setError(""); void refresh().catch(cause => setError(String(cause)));
  }, [source.runId, sourceHash, sampleIndex]);
  const numericSeed = Number(seed), count = Number(shotCount);
  const valid = seed.trim() !== "" && shotCount.trim() !== "" && Number.isInteger(numericSeed) &&
    numericSeed >= 0 && numericSeed <= 4294967295 && Number.isInteger(count) && count >= 16 && count <= 256;
  async function run() {
    if (!valid || busy) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const created = await window.quantum.runBoseChainMeasurement({ sourceRunId: source.runId,
        sourceResultSha256: sourceHash, sampleIndex, seed: numericSeed, shotCount: count });
      setResult(await window.quantum.getBoseChainMeasurement(created.runId));
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setError(""); setResult(null);
    try {
      const checked = await window.quantum.getBoseChainMeasurement(runId);
      if (checked.source.runId !== source.runId || checked.source.resultSha256 !== sourceHash ||
          checked.source.sampleIndex !== sampleIndex) throw new Error("Measurement source changed");
      setResult(checked); setSeed(String(checked.seed)); setShotCount(String(checked.shotCount));
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  const summary = saved.find(row => row.runId === result?.runId);
  return <section className="bhm-lab" data-testid="bose-chain-measurement-lab">
    <div className="bhm-hero"><p className="eyebrow">RBC-4A / IDEAL MEASUREMENT</p>
      <h4>One quantum state, two ways to read it.</h4>
      <p>Project the exact saved quench frame onto its fixed-N Fock basis. Compare number-resolved and sitewise parity outcomes; draw reproducible synthetic shots from the exact probabilities.</p></div>
    <p className="bhm-source">Bound to {source.runId} · frame {sampleIndex + 1}/{source.rows.length} · t={source.rows[sampleIndex].time.toFixed(3)} ℏ/J</p>
    <div className="bhm-controls"><label>Seed <input aria-label="Measurement seed" type="number" min="0" max="4294967295" step="1" value={seed} onChange={event => setSeed(event.target.value)}/></label>
      <label>Saved shots <input aria-label="Measurement shot count" type="number" min="16" max="256" step="1" value={shotCount} onChange={event => setShotCount(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain-measurement" disabled={!valid || busy} onClick={() => void run()}>{busy ? "Saving…" : "Compute and save readout"}</button></div>
    {error && <p role="alert">{error}</p>}
    {result && summary && <div data-testid="bose-chain-measurement-result"><p className="bhm-receipt">Verified readout <code>{result.runId}</code> · SHA-256 <code>{summary.resultSha256}</code></p>
      <BoseChainMeasurementVisual key={result.runId} result={result}/></div>}
    <div className="bhm-saved"><h5>Saved readouts for this frame</h5>{saved.length === 0 ? <p>None yet.</p> :
      <div className="dynamics-actions">{saved.map(row => <button type="button" key={row.runId} disabled={busy} onClick={() => void open(row.runId)}>
        Open seed run · {row.shotCount} shots · {new Date(row.computedAt).toLocaleString()}</button>)}</div>}</div>
  </section>;
}
