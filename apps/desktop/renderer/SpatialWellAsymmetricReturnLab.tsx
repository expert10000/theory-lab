import { useEffect, useState } from "react";
import { spatialWellAsymmetricReturnRequest, type SpatialWellAsymmetricReturnBridge,
  type SpatialWellAsymmetricReturnResult, type SpatialWellAsymmetricReturnSummary } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellHoldDetuningBridge } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellHoldDetuningLab } from "./SpatialWellHoldDetuningLab";
import type { SpatialWellReturnPhaseResult,
  SpatialWellReturnPhaseSummary } from "../../../packages/contracts/spatial-well-return-phase";

const fmt = (value: number) => value.toFixed(3);
const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
  `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
export function SpatialWellAsymmetricReturnLab({ bridge, phase, phaseSummary }: {
  bridge: SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; phase: SpatialWellReturnPhaseResult;
  phaseSummary?: SpatialWellReturnPhaseSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellAsymmetricReturnSummary[]>([]);
  const [result, setResult] = useState<SpatialWellAsymmetricReturnResult | null>(null);
  const [forwardIndex, setForwardIndex] = useState(1), [returnIndex, setReturnIndex] = useState(1),
    [holdIndex, setHoldIndex] = useState(4), [detailedIndex, setDetailedIndex] = useState(1),
    [frameIndex, setFrameIndex] = useState(20);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellAsymmetricReturnRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === phase.runId &&
        row.sourceResultSha256 === phaseSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellAsymmetricReturnRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, phase.runId, phaseSummary?.resultSha256]);
  async function run() {
    if (!phaseSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellAsymmetricReturn(spatialWellAsymmetricReturnRequest(
        phase.runId, phaseSummary.resultSha256));
      setResult(saved); setForwardIndex(1); setReturnIndex(1); setHoldIndex(4);
      setDetailedIndex(1); setFrameIndex(20);
      setRuns((await bridge.listSpatialWellAsymmetricReturnRuns()).filter(row =>
        row.sourceRunId === phase.runId && row.sourceResultSha256 === phaseSummary.resultSha256));
      setMessage("Saved 81 asymmetric rate–hold controls and three detailed paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellAsymmetricReturnInMath3D(summary.runId,
        detailedIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified asymmetric path in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const point = result?.rows[forwardIndex].returnRates[returnIndex].points[holdIndex],
    detailed = result?.detailed[detailedIndex], frame = detailed?.frames[frameIndex],
    maxDensity = detailed ? Math.max(...detailed.frames.flatMap(item => item.density)) : 1;
  return <section className="swasym-lab" data-testid="spatial-well-asymmetric-return-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · ASYMMETRIC PASSAGES · FINITE 1D CALCULATION</p>
      <h3>What if the return crosses at a different speed?</h3>
      <p>Keep the selected pulse shape and nine hold times; give the forward and return passages independent rates.</p></div>
      <strong>3 × 3 rates · 9 holds</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-asymmetric-return-run" disabled={busy || !phaseSummary}
      onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save asymmetric returns"}</button>
      <label>Saved asymmetric map <select aria-label="Saved asymmetric return" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellAsymmetricReturnRun(event.target.value)
          .then(saved => setResult(saved)).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && point && detailed && frame ? <><div className="swrobust-summary"><div><small>BEST RETURN F</small><strong>{fmt(result.summary.bestFidelity)}</strong></div>
      <div><small>DIAGONAL REPLAY</small><strong>{result.summary.maxDiagonalReplayDifference.toExponential(2)}</strong></div>
      <div><small>MAX NORM ERROR</small><strong>{result.summary.maxNormError.toExponential(2)}</strong></div>
      <div><small>MAX ENERGY–WORK</small><strong>{result.summary.maxWorkResidual.toExponential(2)}</strong></div></div>
      <div className="swasym-grid" role="group" aria-label="Forward and return rate map">
        <div className="swasym-axis">T<sub>f</sub>Δ₀ ↓ · T<sub>r</sub>Δ₀ →</div>
        {result.model.rateFactors.map(factor => <strong key={factor}>{factor}</strong>)}
        {result.rows.map((row, fi) => <div className="swasym-grid-row" key={fi}><strong>{row.forwardFactor}</strong>
          {row.returnRates.map((rate, ri) => <button key={ri} type="button" aria-pressed={fi === forwardIndex && ri === returnIndex}
            onClick={() => { setForwardIndex(fi); setReturnIndex(ri); }}>
            <small>best hold F</small><b>{fmt(Math.max(...rate.points.map(item => item.returnFidelity)))}</b>
            <span>π hold {fmt(rate.points[4].returnFidelity)}</span></button>)}</div>)}</div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Selected rate pair</strong><span>forward {result.model.rateFactors[forwardIndex]} · return {result.model.rateFactors[returnIndex]}</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● return fidelity</span><span style={{color:"#efb578"}}>● left probability</span><span style={{color:"#b29cf2"}}>● 2×2 left</span></div>
        <svg viewBox="0 0 620 215" role="img" aria-label="Asymmetric hold-time fringes">
          <line x1="38" x2="573" y1="175" y2="175" stroke="#58707a"/>
          <path d={line(result.rows[forwardIndex].returnRates[returnIndex].points.map(item => item.returnFidelity), value => 175 - 140 * value)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={line(result.rows[forwardIndex].returnRates[returnIndex].points.map(item => item.fullGridLeftProbability), value => 175 - 140 * value)} fill="none" stroke="#efb578" strokeWidth="2.5"/>
          <path d={line(result.rows[forwardIndex].returnRates[returnIndex].points.map(item => item.twoStateLeftProbability), value => 175 - 140 * value)} fill="none" stroke="#b29cf2" strokeWidth="2"/>
          {result.rows[forwardIndex].returnRates[returnIndex].points.map((item, index) => <circle key={index}
            cx={38 + index * 535 / 8} cy={175 - 140 * item.returnFidelity} r={index === holdIndex ? 7 : 4}
            fill="#79d9c1" stroke={index === holdIndex ? "#fff" : "none"} strokeWidth="2"
            onClick={() => setHoldIndex(index)} style={{cursor:"pointer"}}>
            <title>{`Hold ${index + 1}, F=${fmt(item.returnFidelity)}`}</title></circle>)}
          <text x="38" y="203">0</text><text x="285" y="203">π</text><text x="544" y="203">2π</text>
        </svg><div className="swd-readouts"><div><span>Selected hold · F / P(L) / 2×2</span><strong>{fmt(point.returnFidelity)} / {fmt(point.fullGridLeftProbability)} / {fmt(point.twoStateLeftProbability)}</strong></div>
          <div><span>Outside returned low pair</span><strong>{fmt(point.finalOutsideLowPair)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Recorded π-hold paths</strong><span>choose one playback</span></div>
          <div className="swasym-paths">{result.detailed.map((item, index) => <button type="button" key={index}
            aria-pressed={detailedIndex === index} onClick={() => { setDetailedIndex(index); setFrameIndex(20); }}>
            {item.forwardFactor} → {item.returnFactor}</button>)}</div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Selected asymmetric spatial density">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={line(frame.density, value => 160 - value / maxDensity * 125)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Frame / stage / detuning</span><strong>{frameIndex + 1}/21 · {frame.stage} · {fmt(frame.detuning)}</strong></div>
            <div><span>Full-grid / 2×2 P(L)</span><strong>{fmt(frame.leftProbability)} / {fmt(frame.twoStateLeftProbability)}</strong></div></div></div></div>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Play selected asymmetric path in Math3D ↗</button>
        <button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous asymmetric frame</button>
        <input aria-label="Asymmetric return time frame" type="range" min="0" max="20" value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === 20} onClick={() => setFrameIndex(frameIndex + 1)}>Next asymmetric frame →</button></div>
      <div className="swd-checks"><span>Δt vs Δt/2 P(L) ≤ {detailed.diagnostics.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {detailed.diagnostics.maxGridLeftDifference.toExponential(2)}</span>
        <span>Δt vs Δt/2 F ≤ {detailed.diagnostics.maxHalvedStepFidelityDifference.toExponential(2)}</span>
        <span>241 vs 481 grid F ≤ {detailed.diagnostics.maxGridFidelityDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The symmetric diagonal replays the saved shaped controls. All 81 points check norm and energy–work balance; the three recorded paths also check timestep and grid refinement. This is a finite 1D calculation, not calibrated pulse control.</p>
      <SpatialWellHoldDetuningLab bridge={bridge} asymmetric={result}
        asymmetricSummary={runs.find(row => row.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the phase study above, then calculate asymmetric passages.</p>}
  </section>;
}
