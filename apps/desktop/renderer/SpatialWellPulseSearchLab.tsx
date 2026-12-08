import { useEffect, useState } from "react";
import { spatialWellPulseSearchRequest, type SpatialWellPulseSearchBridge,
  type SpatialWellPulseSearchResult, type SpatialWellPulseSearchSummary } from "../../../packages/contracts/spatial-well-pulse-search";
import type { SpatialWellShapedCrossingsResult,
  SpatialWellShapedCrossingsSummary } from "../../../packages/contracts/spatial-well-shaped-crossings";
import type { SpatialWellPulseRobustnessBridge } from "../../../packages/contracts/spatial-well-pulse-robustness";
import type { SpatialWellReturnFidelityBridge } from "../../../packages/contracts/spatial-well-return-fidelity";
import type { SpatialWellReturnPhaseBridge } from "../../../packages/contracts/spatial-well-return-phase";
import type { SpatialWellAsymmetricReturnBridge } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellHoldDetuningBridge } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellPulseRobustnessLab } from "./SpatialWellPulseRobustnessLab";

const fmt = (value: number) => value.toFixed(3);
const colors = ["#79d9c1", "#efb578", "#b29cf2"];
export function SpatialWellPulseSearchLab({ bridge, shaped, shapedSummary }: {
  bridge: SpatialWellPulseSearchBridge & SpatialWellPulseRobustnessBridge & SpatialWellReturnFidelityBridge & SpatialWellReturnPhaseBridge & SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; shaped: SpatialWellShapedCrossingsResult;
  shapedSummary?: SpatialWellShapedCrossingsSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellPulseSearchSummary[]>([]);
  const [result, setResult] = useState<SpatialWellPulseSearchResult | null>(null);
  const [frameIndex, setFrameIndex] = useState(20);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellPulseSearchRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === shaped.runId &&
        row.sourceResultSha256 === shapedSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellPulseSearchRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, shaped.runId, shapedSummary?.resultSha256]);
  async function run() {
    if (!shapedSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellPulseSearch(spatialWellPulseSearchRequest(
        shaped.runId, shapedSummary.resultSha256));
      setResult(saved); setFrameIndex(20);
      setRuns((await bridge.listSpatialWellPulseSearchRuns()).filter(row =>
        row.sourceRunId === shaped.runId && row.sourceResultSha256 === shapedSummary.resultSha256));
      setMessage("Saved 81 ranked candidates and a refined winning path.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellPulseSearchInMath3D(summary.runId, summary.resultSha256);
      setMessage(location ? "Opened the verified winning pulse in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const winner = result?.winner, verification = result?.verification,
    frame = verification?.frames[frameIndex];
  const maxLeakage = result ? Math.max(.05, ...result.candidates.map(item => item.finalOutsideLowPair)) : 1;
  const maxDensity = verification ? Math.max(...verification.frames.flatMap(item => item.density)) : 1;
  const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
    `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
  return <section className="swpulse-lab" data-testid="spatial-well-pulse-search-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · BOUNDED DISCRETE PULSE SEARCH · FINITE 1D CALCULATION</p>
      <h3>Choose a return pulse from the saved grid</h3>
      <p>Rank 81 declared shape–rate–hold schedules by full-grid return minus a quarter of final low-pair leakage, then verify the winner again.</p></div>
      <strong>Best of 81 candidates</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-pulse-search-run"
      disabled={busy || !shapedSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Search and save pulse"}</button>
      <label>Saved search <select aria-label="Saved pulse search" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellPulseSearchRun(event.target.value)
          .then(setResult).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && winner && verification && frame ? <><div className="swpulse-winner">
      <div><small>WINNING SCHEDULE</small><strong>{winner.shape} · TΔ₀ = {winner.factor} · hold {(winner.holdPhaseGuide / Math.PI).toFixed(2)}π</strong>
        <span>Finite grid search; total time {fmt(winner.totalDuration)}</span></div>
      <div><small>FULL-GRID RETURN</small><strong>{fmt(winner.leftProbability)}</strong><span>2×2 predicts {fmt(winner.twoStateLeftProbability)}</span></div>
      <div><small>OUTSIDE LOW PAIR</small><strong>{fmt(winner.finalOutsideLowPair)}</strong><span>weight penalty 0.25</span></div>
      <div><small>OBJECTIVE SCORE</small><strong>{fmt(winner.score)}</strong><span>P(L) − 0.25 leakage</span></div></div>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Play winning pulse in Math3D ↗</button>
        <span>21 exact frames · replay and refinement checked</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>All 81 candidates</strong><span>horizontal: outside low pair · vertical: P(L)</span></div>
        <div className="swml-legend">{shaped.rows.map((row, i) => <span key={row.shape} style={{ color: colors[i] }}>● {row.shape}</span>)}</div>
        <svg viewBox="0 0 620 230" role="img" aria-label="Full-grid return versus low-pair leakage for 81 pulse candidates">
          <line x1="38" x2="573" y1="194" y2="194" stroke="#58707a"/>
          <line x1="38" x2="38" y1="24" y2="194" stroke="#58707a"/>
          {result.candidates.map((item, i) => <circle key={i}
            cx={38 + item.finalOutsideLowPair / maxLeakage * 535}
            cy={194 - item.leftProbability * 170} r={i === 0 ? 6 : 2.8}
            fill={colors[item.shapeIndex]} stroke={i === 0 ? "#fff" : "none"} strokeWidth="2" opacity={i === 0 ? 1 : .65}/>)}
          <text x="38" y="219">0 leakage</text><text x="500" y="219">{fmt(maxLeakage)}</text>
          <text x="3" y="29">1</text><text x="3" y="194">0</text>
        </svg><div className="swpulse-rank">{result.candidates.slice(0, 5).map((item, i) =>
          <div key={i}><b>{i + 1}</b><span>{item.shape} · {item.factor} · {(item.holdPhaseGuide / Math.PI).toFixed(2)}π</span>
            <strong>{fmt(item.score)}</strong></div>)}</div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Winning spatial playback</strong><span>{frame.stage} · δ = {fmt(frame.detuning)}</span></div>
          <div className="swml-legend"><span style={{color:"#79d9c1"}}>● full-grid density</span><span style={{color:"#a4b9c9"}}>● detuning</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Winning pulse spatial probability density">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={line(frame.density, value => 160 - value / maxDensity * 125)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Frame P(L) · grid / 2×2</span><strong>{fmt(frame.leftProbability)} / {fmt(frame.twoStateLeftProbability)}</strong></div>
            <div><span>Norm / energy–work residual</span><strong>{fmt(frame.norm)} / {(frame.energy - verification.frames[0].energy - frame.accumulatedWork).toExponential(2)}</strong></div></div></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous pulse frame</button>
        <input aria-label="Winning pulse time frame" type="range" min="0" max="20" value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === 20} onClick={() => setFrameIndex(frameIndex + 1)}>Next pulse frame →</button>
        <strong>{frameIndex + 1}/21</strong></div>
      <div className="swd-checks"><span>Source replay ≤ {verification.maxSavedReplayDifference.toExponential(2)}</span>
        <span>Norm ≤ {verification.maxNormError.toExponential(2)}</span>
        <span>Energy–work ≤ {verification.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {verification.halvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {verification.fineGridLeftDifference.toExponential(2)}</span>
        <span>Low-pair leakage grid difference ≤ {verification.fineGridOutsideLowPairDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The winner is optimal only within the 81 saved schedules and this declared score. It is an open-loop finite 1D calculation, not calibrated pulse control or a measured-device result.</p>
      <SpatialWellPulseRobustnessLab bridge={bridge} pulse={result}
        pulseSummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the shaped-crossing grid above, then rank its candidate pulses.</p>}
  </section>;
}
