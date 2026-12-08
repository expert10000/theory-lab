import { useEffect, useState } from "react";
import { spatialWellRobustSelectionRequest, type SpatialWellRobustSelectionBridge,
  type SpatialWellRobustSelectionResult, type SpatialWellRobustSelectionSummary } from "../../../packages/contracts/spatial-well-robust-selection";
import type { SpatialWellTimingSensitivityResult,
  SpatialWellTimingSensitivitySummary } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import { SpatialWellRobustComparison } from "./SpatialWellRobustComparison";
import { SpatialWellFinalistFringesLab } from "./SpatialWellFinalistFringesLab";

const fmt = (value: number) => value.toFixed(3);
export function SpatialWellRobustSelectionLab({ bridge, timing, timingSummary }: {
  bridge: SpatialWellRobustSelectionBridge; timing: SpatialWellTimingSensitivityResult;
  timingSummary?: SpatialWellTimingSensitivitySummary;
}) {
  const [runs, setRuns] = useState<SpatialWellRobustSelectionSummary[]>([]);
  const [result, setResult] = useState<SpatialWellRobustSelectionResult | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellRobustSelectionRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === timing.runId &&
        row.sourceResultSha256 === timingSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellRobustSelectionRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, timing.runId, timingSummary?.resultSha256]);
  async function run() {
    if (!timingSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellRobustSelection(spatialWellRobustSelectionRequest(
        timing.runId, timingSummary.resultSha256));
      setResult(saved);
      setRuns((await bridge.listSpatialWellRobustSelectionRuns()).filter(row =>
        row.sourceRunId === timing.runId && row.sourceResultSha256 === timingSummary.resultSha256));
      setMessage(saved.selectedAtlasIndex === null ?
        "Saved held-out baseline; no candidate met the declared constraints." :
        "Saved constrained selection and held-out comparisons.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.evaluations.find(item => item.label === "selected"),
    original = result?.evaluations.find(item => item.label === "previous-winner");
  return <section className="swselect-lab" data-testid="spatial-well-robust-selection-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · HELD-OUT CHALLENGE · FINITE 1D CALCULATION</p>
      <h3>Choose once, then challenge the choice</h3>
      <p>Apply a declared worst-cell rule to the nine training offsets. Only then evaluate four untouched midpoint offsets.</p></div>
      <strong>6 candidates · 4 held-out cells</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-robust-selection-run"
      disabled={busy || !timingSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Select and test held-out controls"}</button>
      <label>Saved challenge <select aria-label="Saved robust selection" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellRobustSelectionRun(event.target.value)
          .then(saved => setResult(saved)).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && original ? <>
      <div className="swrobust-summary"><div><small>QUALIFYING CONTROLS</small><strong>{result.summary.qualifyingCount} / 6</strong></div>
        <div><small>SELECTED HELD-OUT WORST F</small><strong>{result.summary.selectedWorstHeldoutFidelity === null ? "none" : fmt(result.summary.selectedWorstHeldoutFidelity)}</strong></div>
        <div><small>OLD WINNER HELD-OUT WORST F</small><strong>{fmt(result.summary.previousWinnerWorstHeldoutFidelity)}</strong></div>
        <div><small>MAX REFINEMENT</small><strong>{result.summary.maxRefinementDifference.toExponential(2)}</strong></div></div>
      <div className="swselect-rule"><strong>Selection rule, fixed before held-out evaluation</strong>
        <p>Worst re-prepared fidelity ≥ {fmt(result.rule.minimumWorstRepreparedFidelity)};
          worst leakage ≤ {fmt(result.rule.maximumWorstRepreparedLeakage)};
          nominal duration ≤ {fmt(result.rule.maximumNominalDuration)}. Among qualifiers, maximize worst fidelity,
          then prefer shorter duration and lower atlas index.</p></div>
      <div className="swselect-ranking">{result.ranking.map(item => <div key={item.atlasIndex}
        data-qualified={item.qualifies}><small>#{item.atlasIndex}</small><strong>{fmt(item.worstFidelity)}</strong>
        <span>leak {fmt(item.worstLeakage)}</span><span>t {fmt(item.nominalDuration)}</span>
        <b>{item.qualifies ? "qualifies" : "outside limits"}</b></div>)}</div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Four held-out midpoint offsets</strong><span>re-prepared return fidelity</span></div>
        <div className="swselect-heldout">{original.cells.map((cell, index) => <div key={index}>
          <small>Δa {cell.barrierOffset >= 0 ? "+" : ""}{cell.barrierOffset.toFixed(3)} · Δδ {cell.detuningOffset >= 0 ? "+" : ""}{cell.detuningOffset.toFixed(3)}</small>
          <div><span>Selected</span><strong>{selected ? fmt(selected.cells[index].reprepared.fidelity) : "no qualifying candidate"}</strong></div>
          <div><span>Previous winner</span><strong>{fmt(cell.reprepared.fidelity)}</strong></div>
        </div>)}</div></div>
        <div className="swd-chart"><div className="swd-title"><strong>What the comparison says</strong><span>same held-out cells</span></div>
          <div className="swd-readouts"><div><span>Selected atlas index</span><strong>{result.selectedAtlasIndex ?? "none"}</strong></div>
            <div><span>Previous winner atlas index</span><strong>{result.previousWinnerAtlasIndex}</strong></div>
            <div><span>Selected mean held-out F</span><strong>{selected ? fmt(selected.meanRepreparedFidelity) : "—"}</strong></div>
            <div><span>Previous mean held-out F</span><strong>{fmt(original.meanRepreparedFidelity)}</strong></div></div>
          <p>Held-out results are reported after selection; they do not change the selected pulse. Both preparation conventions and leakage are saved per cell.</p></div></div>
      <p className="swd-foot">Each held-out path checks norm, energy–work balance, and endpoint convergence. The two density records use the same declared midpoint cell for a fair playback comparison. This finite set does not establish a general noise model or a globally optimal pulse.</p>
      <SpatialWellRobustComparison bridge={bridge} result={result} summary={runs.find(item => item.runId === result.runId)}/>
      <SpatialWellFinalistFringesLab selection={result} selectionSummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save timing sensitivity above, then apply the declared selection rule.</p>}
  </section>;
}
