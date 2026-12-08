import { useEffect, useState } from "react";
import { spatialWellHoldDetuningRequest, type SpatialWellHoldDetuningBridge,
  type SpatialWellHoldDetuningResult, type SpatialWellHoldDetuningSummary } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellAsymmetricReturnResult,
  SpatialWellAsymmetricReturnSummary } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellControlAtlasLab } from "./SpatialWellControlAtlasLab";

const fmt = (value: number) => value.toFixed(3);
const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
  `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
export function SpatialWellHoldDetuningLab({ bridge, asymmetric, asymmetricSummary }: {
  bridge: SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; asymmetric: SpatialWellAsymmetricReturnResult;
  asymmetricSummary?: SpatialWellAsymmetricReturnSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellHoldDetuningSummary[]>([]);
  const [result, setResult] = useState<SpatialWellHoldDetuningResult | null>(null);
  const [detuningIndex, setDetuningIndex] = useState(1), [rateIndex, setRateIndex] = useState(1),
    [holdIndex, setHoldIndex] = useState(4), [frameIndex, setFrameIndex] = useState(14);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellHoldDetuningRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === asymmetric.runId &&
        row.sourceResultSha256 === asymmetricSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellHoldDetuningRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, asymmetric.runId, asymmetricSummary?.resultSha256]);
  async function run() {
    if (!asymmetricSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellHoldDetuning(spatialWellHoldDetuningRequest(
        asymmetric.runId, asymmetricSummary.resultSha256));
      setResult(saved); setDetuningIndex(1); setRateIndex(1); setHoldIndex(4); setFrameIndex(14);
      setRuns((await bridge.listSpatialWellHoldDetuningRuns()).filter(row =>
        row.sourceRunId === asymmetric.runId && row.sourceResultSha256 === asymmetricSummary.resultSha256));
      setMessage("Saved 81 hold-detuning controls and three connector-ramp paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellHoldDetuningInMath3D(summary.runId,
        detuningIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified hold-detuning path in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const row = result?.rows[detuningIndex], rate = row?.rates[rateIndex], point = rate?.points[holdIndex],
    detailed = result?.detailed[detuningIndex], frame = detailed?.frames[frameIndex],
    maxDensity = detailed ? Math.max(...detailed.frames.flatMap(item => item.density)) : 1;
  const stage = frameIndex <= 8 ? "forward" : frameIndex <= 10 ? "connector in" :
    frameIndex <= 14 ? "hold" : frameIndex <= 16 ? "connector out" : "return";
  return <section className="swhold-lab" data-testid="spatial-well-hold-detuning-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · HOLD DETUNING · FINITE 1D CALCULATION</p>
      <h3>Move the hold away from the passage endpoint</h3>
      <p>Two explicit connector ramps reach the hold detuning and return before the reverse crossing.</p></div>
      <strong>3 detunings · 3 rates · 9 holds</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-hold-detuning-run"
      disabled={busy || !asymmetricSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save hold detunings"}</button>
      <label>Saved hold study <select aria-label="Saved hold detuning" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellHoldDetuningRun(event.target.value)
          .then(saved => setResult(saved)).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && row && rate && point && detailed && frame ? <>
      <div className="swrobust-summary"><div><small>BEST RETURN F</small><strong>{fmt(result.summary.bestFidelity)}</strong></div>
        <div><small>CENTER REPLAY</small><strong>{result.summary.maxCenterReplayDifference.toExponential(2)}</strong></div>
        <div><small>MAX NORM ERROR</small><strong>{result.summary.maxNormError.toExponential(2)}</strong></div>
        <div><small>MAX ENERGY–WORK</small><strong>{result.summary.maxWorkResidual.toExponential(2)}</strong></div></div>
      <div className="swhold-choices" role="group" aria-label="Hold detuning choices">{result.rows.map((item, index) =>
        <button key={index} type="button" aria-pressed={detuningIndex === index}
          onClick={() => { setDetuningIndex(index); setFrameIndex(14); }}>
          <small>δ<sub>hold</sub> / δ<sub>end</sub> = {item.holdDetuningFactor}</small>
          <b>{fmt(item.holdDetuning)}</b><span>best F {fmt(Math.max(...item.rates.flatMap(r => r.points.map(p => p.returnFidelity))))}</span>
        </button>)}</div>
      <div className="swhold-rates" role="group" aria-label="Passage rate">{result.model.rateFactors.map((factor, index) =>
        <button key={factor} type="button" aria-pressed={rateIndex === index}
          onClick={() => setRateIndex(index)}>TΔ₀ = {factor}</button>)}</div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Return fringes</strong><span>δh {fmt(row.holdDetuning)} · rate {rate.rateFactor}</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● return fidelity</span><span style={{color:"#efb578"}}>● left probability</span><span style={{color:"#b29cf2"}}>● 2×2 left</span></div>
        <svg viewBox="0 0 620 215" role="img" aria-label="Hold-detuning return fringes">
          <line x1="38" x2="573" y1="175" y2="175" stroke="#58707a"/>
          <path d={line(rate.points.map(item => item.returnFidelity), value => 175 - 140 * value)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={line(rate.points.map(item => item.fullGridLeftProbability), value => 175 - 140 * value)} fill="none" stroke="#efb578" strokeWidth="2.5"/>
          <path d={line(rate.points.map(item => item.twoStateLeftProbability), value => 175 - 140 * value)} fill="none" stroke="#b29cf2" strokeWidth="2"/>
          {rate.points.map((item, index) => <circle key={index} cx={38 + index * 535 / 8}
            cy={175 - 140 * item.returnFidelity} r={index === holdIndex ? 7 : 4} fill="#79d9c1"
            stroke={index === holdIndex ? "#fff" : "none"} strokeWidth="2" onClick={() => setHoldIndex(index)}
            style={{cursor:"pointer"}}><title>{`Hold ${index + 1}, F=${fmt(item.returnFidelity)}`}</title></circle>)}
          <text x="38" y="203">0</text><text x="285" y="203">π</text><text x="544" y="203">2π</text>
        </svg><div className="swd-readouts"><div><span>Selected F / P(L) / 2×2</span><strong>{fmt(point.returnFidelity)} / {fmt(point.fullGridLeftProbability)} / {fmt(point.twoStateLeftProbability)}</strong></div>
          <div><span>Outside low pair / duration</span><strong>{fmt(point.finalOutsideLowPair)} / {fmt(point.totalDuration)}</strong></div>
          <div><span>Hold phase, grid / 2×2</span><strong>{fmt(point.spatialHoldPhaseAdvance)} / {fmt(point.twoStateHoldPhaseAdvance)} rad</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Recorded π-hold density</strong><span>rate 4 · {frameIndex + 1}/25</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Hold-detuning spatial density">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={line(frame.density, value => 160 - value / maxDensity * 125)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Stage / detuning</span><strong>{stage} · {fmt(frame.detuning)}</strong></div>
            <div><span>Full-grid / 2×2 P(L)</span><strong>{fmt(frame.leftProbability)} / {fmt(frame.twoStateLeftProbability)}</strong></div></div></div></div>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Play this detuning’s π-hold path in Math3D ↗</button>
        <button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous frame</button>
        <input aria-label="Hold detuning time frame" type="range" min="0" max="24" value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === 24} onClick={() => setFrameIndex(frameIndex + 1)}>Next frame →</button></div>
      <div className="swd-checks"><span>Δt vs Δt/2 P(L) ≤ {detailed.diagnostics.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {detailed.diagnostics.maxGridLeftDifference.toExponential(2)}</span>
        <span>Δt vs Δt/2 F ≤ {detailed.diagnostics.maxHalvedStepFidelityDifference.toExponential(2)}</span>
        <span>241 vs 481 grid F ≤ {detailed.diagnostics.maxGridFidelityDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The center detuning replays the saved shaped controls. The other holds use two linear connector ramps of duration T/4 each. All 81 endpoints check norm and energy–work balance. The three recorded paths check grid and timestep refinement. Finite 1D calculation.</p>
      <SpatialWellControlAtlasLab bridge={bridge} hold={result}
        holdSummary={runs.find(row => row.runId === result.runId)}/>
    </> : <p className="swd-empty">Save asymmetric returns above, then calculate the hold-detuning study.</p>}
  </section>;
}
