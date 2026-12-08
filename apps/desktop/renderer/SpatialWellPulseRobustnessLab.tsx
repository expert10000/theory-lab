import { useEffect, useState } from "react";
import { spatialWellPulseRobustnessRequest, type SpatialWellPulseRobustnessBridge,
  type SpatialWellPulseRobustnessResult, type SpatialWellPulseRobustnessSummary } from "../../../packages/contracts/spatial-well-pulse-robustness";
import type { SpatialWellPulseSearchResult,
  SpatialWellPulseSearchSummary } from "../../../packages/contracts/spatial-well-pulse-search";
import type { SpatialWellReturnFidelityBridge } from "../../../packages/contracts/spatial-well-return-fidelity";
import type { SpatialWellReturnPhaseBridge } from "../../../packages/contracts/spatial-well-return-phase";
import type { SpatialWellAsymmetricReturnBridge } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellHoldDetuningBridge } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellReturnFidelityLab } from "./SpatialWellReturnFidelityLab";

const fmt = (value: number) => value.toFixed(3);
export function SpatialWellPulseRobustnessLab({ bridge, pulse, pulseSummary }: {
  bridge: SpatialWellPulseRobustnessBridge & SpatialWellReturnFidelityBridge & SpatialWellReturnPhaseBridge & SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; pulse: SpatialWellPulseSearchResult;
  pulseSummary?: SpatialWellPulseSearchSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellPulseRobustnessSummary[]>([]);
  const [result, setResult] = useState<SpatialWellPulseRobustnessResult | null>(null);
  const [cellIndex, setCellIndex] = useState(4), [frameIndex, setFrameIndex] = useState(20);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellPulseRobustnessRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === pulse.runId &&
        row.sourceResultSha256 === pulseSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellPulseRobustnessRun(matches[0].runId);
        if (active) { setResult(saved); setCellIndex(saved.summary.worstCellIndex); } }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, pulse.runId, pulseSummary?.resultSha256]);
  async function run() {
    if (!pulseSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellPulseRobustness(spatialWellPulseRobustnessRequest(
        pulse.runId, pulseSummary.resultSha256));
      setResult(saved); setCellIndex(saved.summary.worstCellIndex); setFrameIndex(20);
      setRuns((await bridge.listSpatialWellPulseRobustnessRuns()).filter(row =>
        row.sourceRunId === pulse.runId && row.sourceResultSha256 === pulseSummary.resultSha256));
      setMessage("Saved nine offset cells, both preparation conventions, and checked playback.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D(mode: "single" | "paired") {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellPulseRobustnessInMath3D(summary.runId,
        cellIndex, summary.resultSha256, mode);
      setMessage(location ? mode === "paired" ? "Opened both verified preparation densities in Math3D." :
        "Opened the verified sensitivity cell in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const cell = result?.cells[cellIndex], frame = cell?.frames[frameIndex];
  const maxDensity = cell ? Math.max(...cell.frames.flatMap(item => item.density)) : 1;
  const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
    `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
  const minLeft = result ? Math.min(...result.cells.map(item => item.repreparedLeftProbability)) : 0;
  return <section className="swrobust-lab" data-testid="spatial-well-pulse-robustness-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · BOUNDED PULSE SENSITIVITY · FINITE 1D CALCULATION</p>
      <h3>How sensitive is the chosen pulse?</h3>
      <p>Keep its timing and shape fixed, shift the barrier and detuning on a declared 3×3 grid, and compare the nominal versus re-prepared ground state.</p></div>
      <strong>9 offsets · 2 preparations</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-pulse-robustness-run"
      disabled={busy || !pulseSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save sensitivity"}</button>
      <label>Saved sensitivity <select aria-label="Saved pulse sensitivity" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellPulseRobustnessRun(event.target.value)
          .then(saved => { setResult(saved); setCellIndex(saved.summary.worstCellIndex); })
          .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && cell && frame ? <><div className="swrobust-summary"><div><small>NOMINAL RETURN</small><strong>{fmt(result.summary.nominalLeftProbability)}</strong></div>
      <div><small>WORST RE-PREPARED</small><strong>{fmt(result.summary.minimumRepreparedLeftProbability)}</strong></div>
      <div><small>WORST FIXED PREPARATION</small><strong>{fmt(result.summary.minimumNominalPreparedLeftProbability)}</strong></div>
      <div><small>CENTER REPLAY</small><strong>{result.summary.maxCenterReplayDifference.toExponential(2)}</strong></div></div>
      <div className="swrobust-grid" role="group" aria-label="Barrier and detuning offset sensitivity grid">
        <div className="swrobust-label">Δa ↓ · Δδ →</div>
        {result.model.detuningOffsets.map(offset => <strong key={offset}>{offset >= 0 ? "+" : ""}{offset.toFixed(2)}</strong>)}
        {result.model.barrierOffsets.map((offset, bi) => <div className="swrobust-grid-row" key={offset}>
          <strong>{offset >= 0 ? "+" : ""}{offset.toFixed(2)}</strong>
          {result.cells.slice(3 * bi, 3 * bi + 3).map((item, di) => {
            const index = 3 * bi + di, loss = result.summary.nominalLeftProbability - item.repreparedLeftProbability;
            return <button type="button" key={index} aria-pressed={cellIndex === index}
              onClick={() => { setCellIndex(index); setFrameIndex(20); }}
              style={{ background: `rgba(239,181,120,${.08 + .48 * Math.max(0,loss) / Math.max(.001, result.summary.maxRepreparedLoss)})` }}>
              <span>re-prepared</span><b>{fmt(item.repreparedLeftProbability)}</b>
              <small>fixed {fmt(item.nominalPreparedLeftProbability)}</small></button>;
          })}</div>)}</div>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D("single")}>Play selected sensitivity cell in Math3D ↗</button>
        <button type="button" disabled={busy} onClick={() => void openMath3D("paired")}>Compare both preparation densities in Math3D ↗</button>
        <span>Δa = {cell.barrierOffset.toFixed(2)} · Δδ = {cell.detuningOffset.toFixed(2)} · frame {frameIndex + 1}/21</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Two preparation choices</strong><span>left probability through time</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● re-prepared ground</span><span style={{color:"#efb578"}}>● fixed nominal ground</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Left probability for re-prepared and fixed nominal initial states">
          <line x1="38" x2="573" y1="148" y2="148" stroke="#58707a"/>
          <path d={line(cell.frames.map(item => item.leftProbability), value => 148 - 119 * value)}
            fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={line(cell.nominalPreparedTrack, value => 148 - 119 * value)}
            fill="none" stroke="#efb578" strokeWidth="2.5"/>
          <text x="38" y="174">start</text><text x="272" y="174">hold</text><text x="520" y="174">return</text>
        </svg><div className="swd-readouts"><div><span>Selected final P(L) · re-prepared / fixed</span><strong>{fmt(cell.repreparedLeftProbability)} / {fmt(cell.nominalPreparedLeftProbability)}</strong></div>
          <div><span>Outside perturbed low pair · re-prepared / fixed</span><strong>{fmt(cell.repreparedOutsideLowPair)} / {fmt(cell.nominalPreparedOutsideLowPair)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Re-prepared spatial density</strong><span>{frame.stage} · δ = {fmt(frame.detuning)} · a = {fmt(cell.stiffness)}</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Re-prepared wavefunction density at selected offset and frame">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={line(frame.density, value => 160 - value / maxDensity * 125)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Current P(L) · re-prepared / fixed</span><strong>{fmt(frame.leftProbability)} / {fmt(cell.nominalPreparedTrack[frameIndex])}</strong></div>
            <div><span>Norm / energy–work residual</span><strong>{fmt(frame.norm)} / {(frame.energy - cell.frames[0].energy - frame.accumulatedWork).toExponential(2)}</strong></div></div></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous sensitivity frame</button>
        <input aria-label="Sensitivity time frame" type="range" min="0" max="20" value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === 20} onClick={() => setFrameIndex(frameIndex + 1)}>Next sensitivity frame →</button>
        <strong>{frameIndex + 1}/21</strong></div>
      <div className="swd-checks"><span>Norm ≤ {cell.diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy–work ≤ {cell.diagnostics.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {cell.diagnostics.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {cell.diagnostics.maxGridLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The timing and shape stay fixed. “Fixed” uses the original nominal ground state; “re-prepared” uses the ground state at each perturbed starting Hamiltonian. This is a declared parameter-sensitivity grid, not a stochastic noise or calibrated-device model.</p>
      <SpatialWellReturnFidelityLab bridge={bridge} robustness={result}
        robustnessSummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the bounded pulse search above, then calculate its offset sensitivity.</p>}
  </section>;
}
