import React, { useEffect, useState } from "react";
import { spatialWellInterferenceMapRequest, type SpatialWellInterferenceMapBridge,
  type SpatialWellInterferenceMapResult, type SpatialWellInterferenceMapSummary } from "../../../packages/contracts/spatial-well-interference-map";
import type { SpatialWellBarrierBridge, SpatialWellBarrierResult,
  SpatialWellBarrierSummary } from "../../../packages/contracts/spatial-well-barriers";
import type { SpatialWellMultilevelBridge } from "../../../packages/contracts/spatial-well-multilevel";
import type { SpatialWellMovingBasisBridge } from "../../../packages/contracts/spatial-well-moving-basis";
import type { SpatialWellPathwaysBridge } from "../../../packages/contracts/spatial-well-pathways";
import type { SpatialWellValidityAtlasBridge } from "../../../packages/contracts/spatial-well-validity-atlas";
import type { SpatialWellShapedCrossingsBridge } from "../../../packages/contracts/spatial-well-shaped-crossings";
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
import { SpatialWellMultilevelLab } from "./SpatialWellMultilevelLab";
import { SpatialWellValidityAtlasLab } from "./SpatialWellValidityAtlasLab";
import { SpatialWellShapedCrossingsLab } from "./SpatialWellShapedCrossingsLab";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const holdLabels = ["0", "π/4", "π/2", "3π/4", "π", "5π/4", "3π/2", "7π/4", "2π"];
const line = (values: number[], x: (index: number) => number, y: (value: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialWellInterferenceMapLab({ bridge, sourceEpoch = 0 }: {
  bridge: SpatialWellInterferenceMapBridge & SpatialWellBarrierBridge & SpatialWellMultilevelBridge &
    SpatialWellMovingBasisBridge & SpatialWellPathwaysBridge & SpatialWellValidityAtlasBridge &
    SpatialWellShapedCrossingsBridge & SpatialWellPulseSearchBridge & SpatialWellPulseRobustnessBridge & SpatialWellReturnFidelityBridge & SpatialWellReturnPhaseBridge & SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; sourceEpoch?: number }) {
  const [sources, setSources] = useState<SpatialWellBarrierSummary[]>([]);
  const [sourceRun, setSourceRun] = useState<SpatialWellBarrierResult | null>(null);
  const [runs, setRuns] = useState<SpatialWellInterferenceMapSummary[]>([]);
  const [result, setResult] = useState<SpatialWellInterferenceMapResult | null>(null);
  const [rateIndex, setRateIndex] = useState(1);
  const [holdIndex, setHoldIndex] = useState(4);
  const [frameIndex, setFrameIndex] = useState(20);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      const sourceRows = await bridge.listSpatialWellBarrierRuns();
      if (!active) return;
      setSources(sourceRows);
      if (sourceRows[0]) { const source = await bridge.getSpatialWellBarrierRun(sourceRows[0].runId);
        if (active) setSourceRun(source); }
      const savedRows = await bridge.listSpatialWellInterferenceMapRuns();
      if (!active) return;
      setRuns(savedRows);
      if (sourceEpoch > 0) setResult(null);
      else if (savedRows[0]) { const saved = await bridge.getSpatialWellInterferenceMapRun(savedRows[0].runId);
        if (active) { setResult(saved);
          setSourceRun(await bridge.getSpatialWellBarrierRun(saved.source.runId)); } }
    })().catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, sourceEpoch]);
  async function chooseSource(runId: string) {
    setBusy(true); setMessage("");
    try { setSourceRun(await bridge.getSpatialWellBarrierRun(runId)); setResult(null); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function run() {
    const source = sources.find(item => item.runId === sourceRun?.runId);
    if (!source) return;
    setBusy(true); setMessage("");
    try { const saved = await bridge.runSpatialWellInterferenceMap(spatialWellInterferenceMapRequest(
        source.runId, source.resultSha256));
      setResult(saved); setRateIndex(1); setHoldIndex(4); setFrameIndex(20);
      setRuns(await bridge.listSpatialWellInterferenceMapRuns());
      setMessage("Saved 27 verified rate–hold cells with 21 density frames each."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { const saved = await bridge.getSpatialWellInterferenceMapRun(runId);
      setResult(saved); setRateIndex(1); setHoldIndex(4); setFrameIndex(20);
      setSourceRun(await bridge.getSpatialWellBarrierRun(saved.source.runId)); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openPlayback() {
    const summary = runs.find(item => item.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try { const directory = await bridge.openSpatialWellInterferenceMapCellInMath3D(
        summary.runId, rateIndex, holdIndex, summary.resultSha256);
      setMessage(directory ? "Opened the selected cell’s 21 saved frames in Math3D." : "Math3D launch canceled."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  function chooseCell(rate: number, hold: number) {
    setRateIndex(rate); setHoldIndex(hold); setFrameIndex(20);
  }
  const row = result?.rows[rateIndex], cell = row?.cells[holdIndex], frame = cell?.frames[frameIndex];
  const chartX = (i: number) => 38 + i * 535 / 20, chartY = (value: number) => 147 - value * 119;
  const spatialX = (i: number) => 38 + i * 535 / 240;
  const potential = frame && result ? result.grid.x.map(x =>
    result.model.stiffness * (x * x - 1.5 * 1.5) ** 2 - frame.detuning * x / 3) : [];
  const potentialY = (value: number) => 107 - (Math.min(4, Math.max(-2.5, value)) + 2.5) / 6.5 * 78;
  const densityMax = cell ? Math.max(...cell.frames.flatMap(item => item.density)) : 1;
  const densityY = (value: number) => 251 - value / densityMax * 92;
  const mapPanel = (kind: "grid" | "model") => <div className="swim-map">
    <h3>{kind === "grid" ? "Full-grid final P(L)" : "2×2 final P(L)"}</h3>
    <p>Click a rate–hold cell to inspect its saved trajectory. Columns use the spatial endpoint-gap phase guide.</p>
    <div className="swim-grid"><span>TΔ₀ ↓</span>{holdLabels.map(label => <span key={label}>{label}</span>)}
      {result?.rows.map((item, rate) => <React.Fragment key={item.factor}><span>{item.factor}</span>
        {item.cells.map((outcome, hold) => {
          const value = kind === "grid" ? outcome.finalLeftProbability : outcome.finalModelLeftProbability;
          const rgb = kind === "grid" ? "121,217,193" : "242,179,111";
          return <button type="button" key={hold} data-testid={kind === "grid" ? `rate-hold-cell-${rate}-${hold}` : undefined}
            aria-label={`Rate ${item.factor}, hold ${holdLabels[hold]}, ${kind === "grid" ? "full grid" : "two state"} P left ${fmt(value)}`}
            aria-pressed={rate === rateIndex && hold === holdIndex}
            style={{ background: `rgba(${rgb},${(0.13 + .62 * value).toFixed(3)})` }}
            onClick={() => chooseCell(rate, hold)}>{fmt(value, 2)}</button>;
        })}</React.Fragment>)}</div></div>;
  return <section className="swd-lab panel" data-testid="spatial-well-interference-map-lab">
    <header className="swd-head"><div><p className="eyebrow">VOLUME VIII · §§58.7 &amp; 58.24 · FINITE 1D CALCULATION</p>
      <h2>Map the return fringes</h2>
      <p>Three passage rates × nine endpoint hold phases, from one verified a = 0.30 double well.</p></div>
      <strong>27 saved cells<br/>21 density frames each</strong></header>
    <div className="swd-controls"><label>Verified barrier study <select aria-label="Rate–hold source barrier study" value={sourceRun?.runId ?? ""} disabled={busy}
      onChange={event => void chooseSource(event.target.value)}><option value="">{sources.length ? "Choose study" : "Run barrier study above"}</option>
      {sources.map(item => <option key={item.runId} value={item.runId}>±{item.maxDetuning} · {item.samples} detunings · {item.runId.slice(-8)}</option>)}</select></label>
      <button type="button" data-testid="spatial-interference-map-run" disabled={busy || !sourceRun} onClick={() => void run()}>{busy ? "Calculating 27 cells…" : "Calculate and save rate–hold map"}</button>
      <label>Saved map <select aria-label="Saved rate–hold map" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved maps"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>a=0.30 · ±{fmt(item.detuningSpan, 1)} · {item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && row && cell && frame ? <>
      <div className="swim-maps">{mapPanel("grid")}{mapPanel("model")}</div>
      <div className="swim-visibility">{result.rows.map(item => <article key={item.factor}>
        <span>Passage TΔ₀ = {item.factor} · nine-point fringe visibility</span>
        <strong>{fmt(item.fringeVisibility)} grid / {fmt(item.modelFringeVisibility)} 2×2</strong>
        <small>Range: {fmt(item.fringeRange)} / {fmt(item.modelFringeRange)} · max transit outside pair {fmt(Math.max(...item.cells.map(outcome => outcome.maxOutsideInstantaneousTwoLevels)))}</small>
      </article>)}</div>
      <div className="swd-frame"><button type="button" data-testid="spatial-interference-map-playback" disabled={busy}
        onClick={() => void openPlayback()}>Open selected cell in Math3D ↗</button>
        <span>Rate {row.factor}, hold {holdLabels[holdIndex]} · one verified 21-frame scene</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Selected cell · P(L) during passage</strong><span>full grid vs 2×2</span></div>
        <div className="swd-legend"><span><i className="exact"/>Full grid</span><span><i className="model"/>Two state</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Selected rate–hold left probability over recorded frames">
          <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/><line x1="38" x2="573" y1="28" y2="28" stroke="#344e59"/>
          <path d={line(cell.frames.map(item => item.leftProbability), chartX, chartY)} className="swd-exact"/>
          <path d={line(cell.frames.map(item => item.modelLeftProbability), chartX, chartY)} className="swd-model"/>
          <line x1={chartX(frameIndex)} x2={chartX(frameIndex)} y1="22" y2="150" stroke="#e9f2ee" strokeDasharray="3 4"/>
          <circle cx={chartX(frameIndex)} cy={chartY(frame.leftProbability)} r="5" fill="#79d9c1"/>
          <text x="14" y="31">1</text><text x="14" y="150">0</text><text x="38" y="174">start</text><text x="540" y="174">return</text>
        </svg><div className="swd-readouts"><div><span>Final P(L) · grid / 2 state</span><strong>{fmt(cell.finalLeftProbability)} / {fmt(cell.finalModelLeftProbability)}</strong></div>
          <div><span>Absolute 2×2 error</span><strong>{fmt(cell.modelAbsoluteError)}</strong></div>
          <div><span>Outside lowest pair · final / peak transit</span><strong>{fmt(cell.finalOutsideTwoLevels)} / {fmt(cell.maxOutsideInstantaneousTwoLevels)}</strong></div>
          <div><span>Hold phase · grid / 2 state</span><strong>{fmt(cell.spatialRelativePhaseAdvance)} / {fmt(cell.modelRelativePhaseAdvance)} rad</strong></div></div></div>
      <div className="swd-chart"><div className="swd-title"><strong>Recorded well and density</strong><span>{frame.stage} · δ = {fmt(frame.detuning, 2)} · t = {fmt(frame.time, 2)}</span></div>
        <div className="swd-legend"><span><i className="potential"/>V(x,t)</span><span><i className="density"/>|ψ(x,t)|²</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Selected rate–hold potential and saved spatial density">
          <rect x="38" y="18" width="267.5" height="245" fill="#18313c" opacity=".4"/>
          <line x1="305.5" x2="305.5" y1="18" y2="263" stroke="#6b7c87" strokeDasharray="4 5"/>
          <path d={line(potential, spatialX, potentialY)} fill="none" stroke="#a8b8c2" strokeWidth="2"/>
          <path d={line(frame.density, spatialX, densityY)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <text x="38" y="277">−5</text><text x="300" y="277">0</text><text x="552" y="277">+5</text>
        </svg><p>Shaded half: x &lt; 0. Potential clipped at +4; density height uses one scale across the selected cell.</p></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous frame</button>
        <input aria-label="Rate–hold cell time frame" type="range" min="0" max={cell.frames.length - 1} value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === cell.frames.length - 1} onClick={() => setFrameIndex(frameIndex + 1)}>Next frame →</button>
        <strong>{frameIndex + 1}/{cell.frames.length}</strong></div>
      <div className="swd-checks"><span>Norm ≤ {cell.diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy − E₀ − work ≤ {cell.diagnostics.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {cell.diagnostics.maxTimeStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {cell.diagnostics.maxGridLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">Visibility is (maximum − minimum)/(maximum + minimum) over the nine recorded hold points; it is a sampled contrast, not a continuous fit. The hold phase guide uses the spatial endpoint gap. Final leakage uses the returned negative-detuning pair; peak transit leakage uses the two instantaneous levels at each recorded frame. The 2×2 state starts from the normalized projection of the saved ground state (weight {fmt(result.initialTwoStateWeight)}). Energy changes under the drive, with work integrated along each path. Finite 1D calculation; no measured-device claim.</p>
      <SpatialWellMultilevelLab bridge={bridge} map={result}
        mapSummary={runs.find(item => item.runId === result.runId)} rateIndex={rateIndex} frameIndex={frameIndex}/>
      <SpatialWellValidityAtlasLab bridge={bridge} map={result}
        mapSummary={runs.find(item => item.runId === result.runId)} rateIndex={rateIndex} frameIndex={frameIndex}/>
      <SpatialWellShapedCrossingsLab bridge={bridge} map={result}
        mapSummary={runs.find(item => item.runId === result.runId)} rateIndex={rateIndex} frameIndex={frameIndex}/>
    </> : <p className="swd-empty">Save a barrier study above to compare three forward–hold–return rates in one verified map.</p>}
  </section>;
}
