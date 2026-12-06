import { useEffect, useState } from "react";
import type { SpatialWellInterferenceMapResult, SpatialWellInterferenceMapSummary } from "../../../packages/contracts/spatial-well-interference-map";
import { spatialWellMultilevelRequest, type MultilevelSize, type SpatialWellMultilevelBridge,
  type SpatialWellMultilevelResult, type SpatialWellMultilevelSummary } from "../../../packages/contracts/spatial-well-multilevel";
import type { SpatialWellMovingBasisBridge } from "../../../packages/contracts/spatial-well-moving-basis";
import type { SpatialWellPathwaysBridge } from "../../../packages/contracts/spatial-well-pathways";
import { SpatialWellMovingBasisLab } from "./SpatialWellMovingBasisLab";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const line = (values: number[], x: (i: number) => number, y: (v: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
const colors = { 2: "#efb578", 4: "#b29cf2", 6: "#81c9fa" } as const;

export function SpatialWellMultilevelLab({ bridge, map, mapSummary, rateIndex, frameIndex }: {
  bridge: SpatialWellMultilevelBridge & SpatialWellMovingBasisBridge & SpatialWellPathwaysBridge; map: SpatialWellInterferenceMapResult;
  mapSummary?: SpatialWellInterferenceMapSummary; rateIndex: number; frameIndex: number }) {
  const [runs, setRuns] = useState<SpatialWellMultilevelSummary[]>([]);
  const [result, setResult] = useState<SpatialWellMultilevelResult | null>(null);
  const [size, setSize] = useState<MultilevelSize>(6);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellMultilevelRuns().then(async rows => {
      if (!active) return;
      const matching = rows.filter(row => row.sourceRunId === map.runId &&
        row.sourceResultSha256 === mapSummary?.resultSha256);
      setRuns(matching);
      if (matching[0]) { const saved = await bridge.getSpatialWellMultilevelRun(matching[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, map.runId, mapSummary?.resultSha256]);
  async function run() {
    if (!mapSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellMultilevel(spatialWellMultilevelRequest(
        map.runId, mapSummary.resultSha256));
      setResult(saved);
      setRuns((await bridge.listSpatialWellMultilevelRuns()).filter(row =>
        row.sourceRunId === map.runId && row.sourceResultSha256 === mapSummary.resultSha256));
      setMessage("Saved 2/4/6-level fringe comparisons and three checked complex paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { setResult(await bridge.getSpatialWellMultilevelRun(runId)); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const directory = await bridge.openSpatialWellMultilevelInMath3D(summary.runId, rateIndex, summary.resultSha256);
      setMessage(directory ? "Opened the selected rate’s verified multilevel scene in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const row = result?.rows[rateIndex], path = row?.path, model = path?.models[size];
  const x9 = (i: number) => 38 + i * 535 / 8, x21 = (i: number) => 38 + i * 535 / 20;
  const y = (value: number) => 147 - value * 119;
  const frame = Math.min(frameIndex, 20);
  return <section className="swml-lab" data-testid="spatial-well-multilevel-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · §58.24 · FINITE 1D CALCULATION</p>
      <h3>Where does the two-state picture fail?</h3>
      <p>One zero-detuning eigenbasis, truncated to 2, 4, or 6 levels. The same saved sweep schedule drives each model.</p></div>
      <strong>27 return points · 3 complex paths</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-multilevel-run" disabled={busy || !mapSummary}
      onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save multilevel check"}</button>
      <label>Saved benchmark <select aria-label="Saved multilevel benchmark" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved benchmark"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label>
      <label>Inspect fixed basis <select aria-label="Multilevel basis size" value={size}
        onChange={event => setSize(Number(event.target.value) as MultilevelSize)}>
        {[2, 4, 6].map(value => <option key={value} value={value}>{value} levels</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {row && path && model ? <>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Open π-hold path in Math3D ↗</button>
        <span>TΔ₀ = {row.factor} · potential/density playback with fixed-basis probability curves</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Final return fringe · nine holds</strong><span>P(x &lt; 0)</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● full grid</span>
          <span style={{color:"#a4b9c9"}}>● legacy 2×2</span>
          {([2,4,6] as const).map(value => <span key={value} style={{color:colors[value]}}>● fixed {value}</span>)}</div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Full-grid and fixed-basis return probabilities across nine hold times">
          <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/>
          <path d={line(row.points.map(point => point.fullGridLeftProbability), x9, y)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={line(row.points.map(point => point.legacyTwoStateLeftProbability), x9, y)} fill="none" stroke="#a4b9c9" strokeWidth="1.5" strokeDasharray="4 3"/>
          {([2,4,6] as const).map(value => <path key={value} d={line(row.points.map(point => point.finalLeftProbability[value]), x9, y)}
            fill="none" stroke={colors[value]} strokeWidth={value === size ? 3 : 1.5} opacity={value === size ? 1 : .65}/>)}
          <text x="38" y="174">0</text><text x="288" y="174">π</text><text x="552" y="174">2π</text>
        </svg><div className="swd-readouts"><div><span>π hold: grid / fixed {size}</span>
          <strong>{fmt(row.points[4].fullGridLeftProbability)} / {fmt(row.points[4].finalLeftProbability[size])}</strong></div>
          <div><span>π hold absolute error · legacy / fixed {size}</span>
            <strong>{fmt(Math.abs(row.points[4].legacyTwoStateLeftProbability-row.points[4].fullGridLeftProbability))} / {fmt(row.points[4].absoluteError[size])}</strong></div>
          <div><span>π hold phase advance · grid / fixed {size}</span>
            <strong>{fmt(path.fullGridPhaseAdvance)} / {fmt(model.phaseAdvance)} rad</strong></div>
          <div><span>Wrapped phase difference</span><strong>{fmt(Math.atan2(
            Math.sin(path.fullGridPhaseAdvance-model.phaseAdvance),
            Math.cos(path.fullGridPhaseAdvance-model.phaseAdvance)))} rad</strong></div>
          <div><span>Initial state retained · fixed {size}</span><strong>{fmt(model.initialProjectionWeight)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>π-hold path · fixed level populations</strong><span>frame {frame+1}/21</span></div>
          <div className="swml-legend"><span style={{color:"#79d9c1"}}>● full-grid levels 0–5</span>
            <span style={{color:colors[size]}}>● {size}-level model</span></div>
          <svg viewBox="0 0 620 180" role="img" aria-label="Fixed eigenlevel populations over the selected return path">
            <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/>
            {[0,1,2,3,4,5].map(level => <path key={level}
              d={line(path.fullGridFrames.map(item => item.fixedLevelWeights[level]), x21, y)}
              fill="none" stroke={level < 2 ? "#79d9c1" : "#efb578"} opacity={level < 2 ? .9-level*.25 : .45} strokeWidth={level < 2 ? 2 : 1.2}/>)}
            {Array.from({length:size}, (_,level) => <path key={`model-${level}`}
              d={line(model.frames.map(item => item.fixedLevelWeights[level]), x21, y)}
              fill="none" stroke={colors[size]} opacity={level < 2 ? .9-level*.25 : .4} strokeWidth={level < 2 ? 2 : 1.2} strokeDasharray="4 3"/>)}
            <line x1={x21(frame)} x2={x21(frame)} y1="26" y2="149" stroke="#e9f2ee" strokeDasharray="3 4"/>
            <text x="38" y="174">forward</text><text x="288" y="174">hold</text><text x="525" y="174">return</text>
          </svg><div className="swd-readouts"><div><span>Full-grid level 0 / 1</span>
            <strong>{fmt(path.fullGridFrames[frame].fixedLevelWeights[0])} / {fmt(path.fullGridFrames[frame].fixedLevelWeights[1])}</strong></div>
            <div><span>Full-grid levels 2–5 / outside 6</span><strong>{fmt(path.fullGridFrames[frame].fixedLevelWeights.slice(2).reduce((a,b)=>a+b,0))} / {fmt(Math.max(0,path.fullGridFrames[frame].norm-path.fullGridFrames[frame].fixedLevelWeights.reduce((a,b)=>a+b,0)))}</strong></div></div></div></div>
      <div className="swd-checks"><span>Basis orthogonality ≤ {result!.basis.maxOrthogonalityError.toExponential(2)}</span>
        <span>Eigen residual ≤ {result!.basis.maxEigenResidual.toExponential(2)}</span>
        <span>Model norm ≤ {model.maxNormError.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {model.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {model.maxGridLeftDifference.toExponential(2)}</span>
        <span>Full-grid replay density ≤ {path.maxDensityReplayDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The basis is fixed at zero detuning. Its higher-level weights are projections onto that basis, not instantaneous excitation probabilities. The full-grid path is recomputed and matched to the saved map; the 2/4/6-level paths use the same drive. This comparison can identify discrepancies but does not assign a unique physical cause. Finite 1D calculation; no measured-device claim.</p>
      <SpatialWellMovingBasisLab bridge={bridge} fixed={result!} map={map}
        fixedSummary={runs.find(item => item.runId === result!.runId)} rateIndex={rateIndex} frameIndex={frameIndex}/>
    </> : <p className="swd-empty">Save a rate–hold map, then calculate its bounded multilevel comparison.</p>}
  </section>;
}
