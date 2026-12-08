import { useEffect, useState } from "react";
import { spatialWellShapedCrossingsRequest, type SpatialWellShapedCrossingsBridge,
  type SpatialWellShapedCrossingsResult, type SpatialWellShapedCrossingsSummary } from "../../../packages/contracts/spatial-well-shaped-crossings";
import type { SpatialWellInterferenceMapResult,
  SpatialWellInterferenceMapSummary } from "../../../packages/contracts/spatial-well-interference-map";
import type { SpatialWellPulseSearchBridge } from "../../../packages/contracts/spatial-well-pulse-search";
import type { SpatialWellPulseRobustnessBridge } from "../../../packages/contracts/spatial-well-pulse-robustness";
import type { SpatialWellReturnFidelityBridge } from "../../../packages/contracts/spatial-well-return-fidelity";
import type { SpatialWellReturnPhaseBridge } from "../../../packages/contracts/spatial-well-return-phase";
import type { SpatialWellAsymmetricReturnBridge } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellHoldDetuningBridge } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellPulseSearchLab } from "./SpatialWellPulseSearchLab";

const fmt = (value: number) => value.toFixed(3);
const colors = ["#79d9c1", "#efb578", "#b29cf2"];
export function SpatialWellShapedCrossingsLab({ bridge, map, mapSummary, rateIndex, frameIndex }: {
  bridge: SpatialWellShapedCrossingsBridge & SpatialWellPulseSearchBridge & SpatialWellPulseRobustnessBridge & SpatialWellReturnFidelityBridge & SpatialWellReturnPhaseBridge & SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; map: SpatialWellInterferenceMapResult;
  mapSummary?: SpatialWellInterferenceMapSummary; rateIndex: number; frameIndex: number;
}) {
  const [runs, setRuns] = useState<SpatialWellShapedCrossingsSummary[]>([]);
  const [result, setResult] = useState<SpatialWellShapedCrossingsResult | null>(null);
  const [shapeIndex, setShapeIndex] = useState(0);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellShapedCrossingsRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === map.runId &&
        row.sourceResultSha256 === mapSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellShapedCrossingsRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, map.runId, mapSummary?.resultSha256]);
  async function run() {
    if (!mapSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellShapedCrossings(spatialWellShapedCrossingsRequest(
        map.runId, mapSummary.resultSha256));
      setResult(saved);
      setRuns((await bridge.listSpatialWellShapedCrossingsRuns()).filter(row =>
        row.sourceRunId === map.runId && row.sourceResultSha256 === mapSummary.resultSha256));
      setMessage("Saved 81 shaped return comparisons and nine π-hold paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(item => item.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellShapedCrossingsInMath3D(summary.runId,
        shapeIndex, rateIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified shaped crossing in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.rows[shapeIndex], rate = selected?.rates[rateIndex],
    frame = rate?.piHoldFrames[Math.min(frameIndex, 20)];
  const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
    `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
  const detuningMin = result?.model.startDetuning ?? -2, detuningMax = result?.model.endDetuning ?? 2;
  const detuningY = (value: number) => 144 - (value - detuningMin) / (detuningMax - detuningMin) * 112;
  return <section className="swshape-lab" data-testid="spatial-well-shaped-crossings-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · SHAPED CROSSINGS · FINITE 1D CALCULATION</p>
      <h3>Change the passage profile</h3>
      <p>Linear, cosine, and smoothstep ramps share the same endpoints, passage durations, and holds. Their acceleration near the crossing differs.</p></div>
      <strong>3 profiles · 81 outcomes</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-shaped-crossings-run"
      disabled={busy || !mapSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save shaped crossings"}</button>
      <label>Saved shaped run <select aria-label="Saved shaped crossing run" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellShapedCrossingsRun(event.target.value)
          .then(setResult).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && selected && rate && frame ? <><div className="swshape-pick" role="group" aria-label="Crossing profile">
      {result.rows.map((row, i) => <button key={row.shape} type="button" aria-pressed={i === shapeIndex}
        onClick={() => setShapeIndex(i)}><i style={{ background: colors[i] }}/><strong>{row.shape}</strong>
        <span>π hold · P(L) {fmt(row.rates[rateIndex].points[4].fullGridLeftProbability)}</span></button>)}</div>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Play shaped passage in Math3D ↗</button>
        <span>{selected.shape} · TΔ₀ = {rate.factor} · frame {Math.min(frameIndex, 20) + 1}/21</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Return fringes across nine holds</strong><span>selected rate, all three profiles</span></div>
        <div className="swml-legend">{result.rows.map((row, i) => <span key={row.shape} style={{ color: colors[i] }}>● {row.shape}</span>)}</div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Return fringes for three passage shapes">
          <line x1="38" x2="573" y1="148" y2="148" stroke="#58707a"/>
          {result.rows.map((row, i) => <path key={row.shape} fill="none" stroke={colors[i]}
            strokeWidth={i === shapeIndex ? 3 : 1.8} d={line(row.rates[rateIndex].points.map(point =>
              point.fullGridLeftProbability), value => 148 - 119 * value)}/>)}
          <text x="38" y="174">0</text><text x="288" y="174">π</text><text x="552" y="174">2π</text>
        </svg><div className="swd-readouts"><div><span>Selected π hold · grid / 2×2 / error</span><strong>{fmt(rate.points[4].fullGridLeftProbability)} / {fmt(rate.points[4].twoStateLeftProbability)} / {fmt(rate.points[4].twoStateAbsoluteError)}</strong></div>
          <div><span>Selected fringe range · grid / 2×2</span><strong>{fmt(rate.fringeRange)} / {fmt(rate.twoStateFringeRange)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Detuning schedule</strong><span>selected shape · π hold</span></div>
          <svg viewBox="0 0 620 180" role="img" aria-label="Detuning through forward, hold, and return passages">
            <line x1="38" x2="573" y1="144" y2="144" stroke="#58707a"/>
            <path fill="none" stroke={colors[shapeIndex]} strokeWidth="3" d={line(rate.piHoldFrames.map(item => item.detuning), detuningY)}/>
            <circle cx={38 + Math.min(frameIndex, 20) * 535 / 20} cy={detuningY(frame.detuning)} r="5" fill="#fff"/>
            <text x="38" y="174">start</text><text x="272" y="174">hold</text><text x="520" y="174">return</text>
          </svg><div className="swd-readouts"><div><span>Current detuning / grid P(L)</span><strong>{fmt(frame.detuning)} / {fmt(frame.leftProbability)}</strong></div>
            <div><span>Final outside returned low pair</span><strong>{fmt(rate.points[4].finalOutsideLowPair)}</strong></div></div></div></div>
      <div className="swd-checks"><span>Norm ≤ {rate.points[4].diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy–work ≤ {rate.points[4].diagnostics.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {rate.points[4].diagnostics.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {rate.points[4].diagnostics.maxGridLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">Cosine and smoothstep profiles have zero slope at passage endpoints; all profiles use the same total duration. The finite-time 2×2 model follows each exact schedule. Energy changes by drive work. Finite 1D calculation; no measured-device claim.</p>
      <SpatialWellPulseSearchLab bridge={bridge} shaped={result}
        shapedSummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the rate–hold map above, then calculate its shaped crossings.</p>}
  </section>;
}
