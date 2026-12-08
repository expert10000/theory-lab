import { useEffect, useState } from "react";
import { spatialWellShortlistRobustnessRequest, type SpatialWellShortlistRobustnessBridge,
  type SpatialWellShortlistRobustnessResult, type SpatialWellShortlistRobustnessSummary } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellControlAtlasResult,
  SpatialWellControlAtlasSummary } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellTimingSensitivityLab } from "./SpatialWellTimingSensitivityLab";

const fmt = (value: number) => value.toFixed(3);
const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
  `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
export function SpatialWellShortlistRobustnessLab({ bridge, atlas, atlasSummary }: {
  bridge: SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; atlas: SpatialWellControlAtlasResult;
  atlasSummary?: SpatialWellControlAtlasSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellShortlistRobustnessSummary[]>([]);
  const [result, setResult] = useState<SpatialWellShortlistRobustnessResult | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0), [frameIndex, setFrameIndex] = useState(0);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellShortlistRobustnessRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === atlas.runId &&
        row.sourceResultSha256 === atlasSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellShortlistRobustnessRun(matches[0].runId);
        if (active) { setResult(saved); setSelectedIndex(saved.summary.bestCandidateIndex); setFrameIndex(0); } }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, atlas.runId, atlasSummary?.resultSha256]);
  async function run() {
    if (!atlasSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellShortlistRobustness(spatialWellShortlistRobustnessRequest(
        atlas.runId, atlasSummary.resultSha256));
      setResult(saved); setSelectedIndex(saved.summary.bestCandidateIndex); setFrameIndex(0);
      setRuns((await bridge.listSpatialWellShortlistRobustnessRuns()).filter(row =>
        row.sourceRunId === atlas.runId && row.sourceResultSha256 === atlasSummary.resultSha256));
      setMessage("Saved six shortlist controls across nine offsets and both preparations.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellShortlistRobustnessInMath3D(summary.runId,
        selectedIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified worst-offset path in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.candidates[selectedIndex],
    worst = selected?.cells[selected.detailed.cellIndex],
    frames = selected?.detailed.frames, frame = frames?.[frameIndex],
    maxDensity = frames ? Math.max(...frames.flatMap(item => item.density)) : 1;
  return <section className="swshort-lab" data-testid="spatial-well-shortlist-robustness-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · SIX-PULSE CHALLENGE · FINITE 1D CALCULATION</p>
      <h3>Do the nominal front-runners survive offsets?</h3>
      <p>Test the atlas shortlist on the same nine barrier–detuning cells, once from the fixed nominal ground state and once after re-preparation.</p></div>
      <strong>6 controls · 9 offsets · 2 starts</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-shortlist-robustness-run"
      disabled={busy || !atlasSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Test and save six-pulse shortlist"}</button>
      <label>Saved challenge <select aria-label="Saved shortlist robustness" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellShortlistRobustnessRun(event.target.value)
          .then(saved => { setResult(saved); setSelectedIndex(saved.summary.bestCandidateIndex); setFrameIndex(0); })
          .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && selected && worst && frame && frames ? <>
      <div className="swrobust-summary"><div><small>BEST WORST-CELL F · RE-PREPARED</small><strong>{fmt(result.summary.bestWorstRepreparedFidelity)}</strong></div>
        <div><small>CENTER REPLAY</small><strong>{result.summary.maxCenterReplayDifference.toExponential(2)}</strong></div>
        <div><small>MAX NORM ERROR</small><strong>{result.summary.maxNormError.toExponential(2)}</strong></div>
        <div><small>MAX ENERGY–WORK</small><strong>{result.summary.maxWorkResidual.toExponential(2)}</strong></div></div>
      <div className="swshort-cards" role="group" aria-label="Six shortlisted controls">{result.candidates.map((item, index) =>
        <button key={item.atlasIndex} type="button" aria-pressed={selectedIndex === index}
          onClick={() => { setSelectedIndex(index); setFrameIndex(0); }}>
          <small>#{item.atlasIndex} · {item.family}</small>
          <b>{fmt(item.summary.worstRepreparedFidelity)}</b>
          <span>worst re-prepared F</span>
          <span>fixed {fmt(item.summary.worstFixedFidelity)} · mean {fmt(item.summary.meanRepreparedFidelity)}</span>
        </button>)}</div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Selected control #{selected.atlasIndex}</strong><span>fidelity at nine declared offsets</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● re-prepared</span><span style={{color:"#efb578"}}>● fixed nominal</span></div>
        <div className="swshort-grid">{selected.cells.map((cell, index) => <div key={index} aria-label={`Offset ${index + 1}`}>
          <small>Δa {cell.barrierOffset >= 0 ? "+" : ""}{cell.barrierOffset.toFixed(2)}</small>
          <small>Δδ {cell.detuningOffset >= 0 ? "+" : ""}{cell.detuningOffset.toFixed(2)}</small>
          <div className="swshort-bar"><i style={{width:`${Math.max(0,100 * cell.reprepared.fidelity)}%`,background:"#79d9c1"}}/></div>
          <strong className="swshort-reprepared">{fmt(cell.reprepared.fidelity)}</strong>
          <div className="swshort-bar"><i style={{width:`${Math.max(0,100 * cell.fixed.fidelity)}%`,background:"#efb578"}}/></div>
          <strong className="swshort-fixed">{fmt(cell.fixed.fidelity)}</strong>
        </div>)}</div>
        <div className="swd-readouts"><div><span>Worst / mean re-prepared F</span><strong>{fmt(selected.summary.worstRepreparedFidelity)} / {fmt(selected.summary.meanRepreparedFidelity)}</strong></div>
          <div><span>Worst / mean fixed F</span><strong>{fmt(selected.summary.worstFixedFidelity)} / {fmt(selected.summary.meanFixedFidelity)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Worst re-prepared path</strong><span>Δa {worst.barrierOffset} · Δδ {worst.detuningOffset}</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Worst-offset spatial density">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={line(frame.density, value => 160 - value / maxDensity * 125)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Frame / stage / detuning</span><strong>{frameIndex + 1}/{frames.length} · {frame.stage} · {fmt(frame.detuning)}</strong></div>
            <div><span>P(L) / re-prepared F at endpoint</span><strong>{fmt(frame.leftProbability)} / {fmt(worst.reprepared.fidelity)}</strong></div></div>
          <button type="button" disabled={busy} onClick={() => void openMath3D()}>Play worst-offset path in Math3D ↗</button></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous frame</button>
        <input aria-label="Shortlist robustness time frame" type="range" min="0" max={frames.length - 1} value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex + 1 === frames.length} onClick={() => setFrameIndex(frameIndex + 1)}>Next frame →</button></div>
      <div className="swd-checks"><span>Δt vs Δt/2 P(L) ≤ {selected.detailed.diagnostics.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {selected.detailed.diagnostics.maxGridLeftDifference.toExponential(2)}</span>
        <span>Δt vs Δt/2 F ≤ {selected.detailed.diagnostics.maxHalvedStepFidelityDifference.toExponential(2)}</span>
        <span>241 vs 481 grid F ≤ {selected.detailed.diagnostics.maxGridFidelityDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The six controls were selected from nominal atlas values before these offsets were evaluated. Means are unweighted across nine declared cells; the cells are a finite parameter set, not a noise distribution. No universal robust pulse or calibrated device is claimed. Finite 1D calculation.</p>
      <SpatialWellTimingSensitivityLab bridge={bridge} shortlist={result}
        shortlistSummary={runs.find(row => row.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the control atlas above, then test its six-pulse shortlist.</p>}
  </section>;
}
