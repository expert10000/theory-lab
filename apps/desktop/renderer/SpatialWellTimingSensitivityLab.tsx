import { useEffect, useState } from "react";
import { spatialWellTimingSensitivityRequest, type SpatialWellTimingSensitivityBridge,
  type SpatialWellTimingSensitivityResult, type SpatialWellTimingSensitivitySummary } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellShortlistRobustnessResult,
  SpatialWellShortlistRobustnessSummary } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellRobustSelectionLab } from "./SpatialWellRobustSelectionLab";

const fmt = (value: number) => value.toFixed(3);
export function SpatialWellTimingSensitivityLab({ bridge, shortlist, shortlistSummary }: {
  bridge: SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; shortlist: SpatialWellShortlistRobustnessResult;
  shortlistSummary?: SpatialWellShortlistRobustnessSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellTimingSensitivitySummary[]>([]);
  const [result, setResult] = useState<SpatialWellTimingSensitivityResult | null>(null);
  const [candidateIndex, setCandidateIndex] = useState(0), [cellIndex, setCellIndex] = useState(4),
    [frameIndex, setFrameIndex] = useState(0), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellTimingSensitivityRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === shortlist.runId &&
        row.sourceResultSha256 === shortlistSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellTimingSensitivityRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, shortlist.runId, shortlistSummary?.resultSha256]);
  async function run() {
    if (!shortlistSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellTimingSensitivity(spatialWellTimingSensitivityRequest(
        shortlist.runId, shortlistSummary.resultSha256));
      setResult(saved); setCandidateIndex(0); setCellIndex(4); setFrameIndex(0);
      setRuns((await bridge.listSpatialWellTimingSensitivityRuns()).filter(row =>
        row.sourceRunId === shortlist.runId && row.sourceResultSha256 === shortlistSummary.resultSha256));
      setMessage("Saved 27 timing-offset endpoints and three center density paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const candidate = result?.candidates[candidateIndex], point = candidate?.cells[cellIndex],
    frame = candidate?.centerFrames[frameIndex],
    maxDensity = candidate ? Math.max(...candidate.centerFrames.flatMap(item => item.density)) : 1;
  return <section className="swtiming-lab" data-testid="spatial-well-timing-sensitivity-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · TIMING SENSITIVITY · FINITE 1D CALCULATION</p>
      <h3>How far does the return fringe move with timing?</h3>
      <p>Three preselected controls; passage and hold durations each shift by −10%, 0, or +10%.</p></div>
      <strong>3 controls · 3 × 3 timing</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-timing-sensitivity-run"
      disabled={busy || !shortlistSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save timing grid"}</button>
      <label>Saved timing run <select aria-label="Saved timing sensitivity" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellTimingSensitivityRun(event.target.value)
          .then(saved => setResult(saved)).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && candidate && point && frame ? <>
      <div className="swrobust-summary"><div><small>CENTER REPLAY</small><strong>{result.summary.maxCenterReplayDifference.toExponential(2)}</strong></div>
        <div><small>MAX NORM ERROR</small><strong>{result.summary.maxNormError.toExponential(2)}</strong></div>
        <div><small>MAX ENERGY–WORK</small><strong>{result.summary.maxWorkResidual.toExponential(2)}</strong></div>
        <div><small>MAX REFINEMENT</small><strong>{result.summary.maxRefinementDifference.toExponential(2)}</strong></div></div>
      <div className="swtiming-choices" role="group" aria-label="Timing candidates">{result.candidates.map((item, index) =>
        <button key={item.atlasIndex} type="button" aria-pressed={candidateIndex === index}
          onClick={() => { setCandidateIndex(index); setCellIndex(4); setFrameIndex(0); }}>
          <small>#{item.atlasIndex} · {item.family}</small><b>{fmt(item.summary.minimumFidelity)}–{fmt(item.summary.maximumFidelity)}</b>
          <span>F across nine timing cells</span></button>)}</div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Passage × hold timing</strong><span>fidelity · selected #{candidate.atlasIndex}</span></div>
        <div className="swtiming-grid"><span>passage ↓ · hold →</span>{result.model.timingFactors.map(f => <strong key={f}>{fmt(f)}×</strong>)}
          {result.model.timingFactors.map((factor, row) => <div key={factor} className="swtiming-row"><strong>{fmt(factor)}×</strong>
            {candidate.cells.slice(row * 3, row * 3 + 3).map((cell, col) => <button key={col} type="button"
              aria-pressed={cellIndex === row * 3 + col} onClick={() => setCellIndex(row * 3 + col)}
              style={{background:`rgba(121,217,193,${.12 + .45 * cell.fidelity})`}}>
              <b>{fmt(cell.fidelity)}</b><small>P(L) {fmt(cell.leftProbability)}</small></button>)}</div>)}</div>
        <div className="swd-readouts"><div><span>Selected F / leakage / duration</span><strong>{fmt(point.fidelity)} / {fmt(point.outsideLowPair)} / {fmt(point.duration)}</strong></div>
          <div><span>Hold timing fringe difference at center passage</span><strong>{fmt(candidate.summary.fringeShiftFromHoldTiming)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Nominal center density</strong><span>{frameIndex + 1}/{candidate.centerFrames.length}</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Center timing spatial density">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={frame.density.map((value, i) => `${i ? "L" : "M"}${38 + i * 535 / (frame.density.length - 1)},${160 - value / maxDensity * 125}`).join(" ")}
              fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Stage / detuning / P(L)</span><strong>{frame.stage} / {fmt(frame.detuning)} / {fmt(frame.leftProbability)}</strong></div></div>
          <input aria-label="Timing center time frame" type="range" min="0" max={candidate.centerFrames.length - 1}
            value={frameIndex} onChange={event => setFrameIndex(Number(event.target.value))}/></div></div>
      <p className="swd-foot">All 27 endpoints replay deterministic controls and check norm, energy–work balance, halved timestep, and 481-point-grid differences. The center timing cell replays the saved atlas and shortlist. Timing factors are a finite declared set, not jitter statistics.</p>
      <SpatialWellRobustSelectionLab bridge={bridge} timing={result} timingSummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the six-pulse challenge above, then calculate timing sensitivity.</p>}
  </section>;
}
