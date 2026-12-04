import React, { useEffect, useState } from "react";
import { spatialWellDynamicsRequest, type SpatialWellDynamicsBridge, type SpatialWellDynamicsResult,
  type SpatialWellDynamicsSummary } from "../../../packages/contracts/spatial-well-dynamics";
import type { SpatialWellBarrierBridge, SpatialWellBarrierResult, SpatialWellBarrierSummary } from "../../../packages/contracts/spatial-well-barriers";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const line = (values: number[], x: (index: number) => number, y: (value: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialWellDynamicsLab({ bridge, sourceEpoch = 0 }: { bridge: SpatialWellDynamicsBridge & SpatialWellBarrierBridge; sourceEpoch?: number }) {
  const [sources, setSources] = useState<SpatialWellBarrierSummary[]>([]);
  const [sourceRun, setSourceRun] = useState<SpatialWellBarrierResult | null>(null);
  const [runs, setRuns] = useState<SpatialWellDynamicsSummary[]>([]);
  const [result, setResult] = useState<SpatialWellDynamicsResult | null>(null);
  const [barrierIndex, setBarrierIndex] = useState(1);
  const [detuningIndex, setDetuningIndex] = useState(2);
  const [frameIndex, setFrameIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      const sourceRows = await bridge.listSpatialWellBarrierRuns();
      if (!active) return;
      setSources(sourceRows);
      if (sourceRows[0]) {
        const source = await bridge.getSpatialWellBarrierRun(sourceRows[0].runId);
        if (active) { setSourceRun(source); setDetuningIndex((source.model.parameters.samples - 1) / 2); }
      }
      const dynamicsRows = await bridge.listSpatialWellDynamicsRuns();
      if (!active) return;
      setRuns(dynamicsRows);
      if (sourceEpoch > 0) setResult(null);
      else if (dynamicsRows[0]) {
        const saved = await bridge.getSpatialWellDynamicsRun(dynamicsRows[0].runId);
        const source = await bridge.getSpatialWellBarrierRun(saved.source.runId);
        if (active) { setResult(saved); setSourceRun(source); setBarrierIndex(saved.request.barrierIndex);
          setDetuningIndex(saved.request.detuningIndex); setFrameIndex(0); }
      }
    })().catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, sourceEpoch]);
  async function chooseSource(runId: string) {
    setBusy(true); setMessage("");
    try { const source = await bridge.getSpatialWellBarrierRun(runId);
      setSourceRun(source); setResult(null); setBarrierIndex(1);
      setDetuningIndex((source.model.parameters.samples - 1) / 2); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function run() {
    const summary = sources.find(row => row.runId === sourceRun?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellDynamics(spatialWellDynamicsRequest(summary.runId,
        summary.resultSha256, barrierIndex, detuningIndex));
      setResult(saved); setFrameIndex(0); setRuns(await bridge.listSpatialWellDynamicsRuns());
      setMessage(`Saved ${saved.frames.length} verified spatial density frames from a barrier study.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { const saved = await bridge.getSpatialWellDynamicsRun(runId); setResult(saved); setFrameIndex(0);
      const source = await bridge.getSpatialWellBarrierRun(saved.source.runId);
      setSourceRun(source); setBarrierIndex(saved.request.barrierIndex); setDetuningIndex(saved.request.detuningIndex); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openPlayback() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try { const directory = await bridge.openSpatialWellDynamicsPlaybackInMath3D(summary.runId,
      summary.resultSha256);
      setMessage(directory ? `Opened ${result!.frames.length} verified density frames in Math3D.` : "Math3D launch canceled."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const sourcePanel = sourceRun?.barriers[barrierIndex];
  const selected = result?.frames[frameIndex];
  const chartX = (i: number) => 38 + i * 535 / 48, chartY = (value: number) => 147 - value * 119;
  const densityMax = selected ? Math.max(...selected.density) : 1;
  const spatialX = (i: number) => 38 + i * 535 / 240;
  const potentialY = (value: number) => 107 - (Math.min(4, Math.max(-2.5, value)) + 2.5) / 6.5 * 78;
  const densityY = (value: number) => 251 - value / densityMax * 92;
  return <section className="swd-lab panel" data-testid="spatial-well-dynamics-lab">
    <header className="swd-head"><div><p className="eyebrow">VOLUME VIII · CHAPTER 51 · LOCALIZED STATE DYNAMICS</p>
      <h2>Release a particle from the left well</h2>
      <p>Prepare the saved zero-detuning left state, switch to a recorded detuning, and compare the full grid with its two-state projection.</p></div>
      <strong>ψ(0) = |L⟩ · 49 recorded frames<br/>T = π / Δ₀ · m = ℏ = 1</strong></header>
    <div className="swd-controls"><label>Verified barrier study <select aria-label="Dynamics source barrier study" value={sourceRun?.runId ?? ""} disabled={busy}
      onChange={event => void chooseSource(event.target.value)}><option value="">{sources.length ? "Choose study" : "Run barrier study above"}</option>
      {sources.map(row => <option key={row.runId} value={row.runId}>±{row.maxDetuning} · {row.samples} detunings · {row.runId.slice(-8)}</option>)}</select></label>
      <label>Barrier strength <select aria-label="Dynamics barrier strength" value={barrierIndex} disabled={busy || !sourceRun}
        onChange={event => setBarrierIndex(Number(event.target.value))}>{sourceRun?.barriers.map((row, i) =>
          <option key={row.stiffness} value={i}>a = {fmt(row.stiffness, 2)} · Δ₀ = {fmt(row.tunnelGap, 3)}</option>)}</select></label>
      <label>Post-quench detuning <select aria-label="Dynamics final detuning" value={detuningIndex} disabled={busy || !sourcePanel}
        onChange={event => setDetuningIndex(Number(event.target.value))}>{sourcePanel?.samples.map((row, i) =>
          <option key={i} value={i}>δ = {fmt(row.detuning, 2)}</option>)}</select></label>
      <button type="button" data-testid="spatial-dynamics-run" disabled={busy || !sourceRun} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save dynamics"}</button>
      <label>Saved dynamics <select aria-label="Saved spatial dynamics" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved dynamics"}</option>
        {runs.map(row => <option key={row.runId} value={row.runId}>a={fmt(row.stiffness, 2)} · δ={fmt(row.finalDetuning, 2)} · {row.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && selected ? <><div className="swd-frame"><button type="button" data-testid="spatial-dynamics-playback"
      disabled={busy} onClick={() => void openPlayback()}>Open all 49 density frames in Math3D ↗</button>
      <span>One verified scene · time scrubber switches the saved spatial density</span></div><div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Probability in the left half</strong><span>full grid vs 2×2 projection</span></div>
      <div className="swd-legend"><span><i className="exact"/>Full grid</span><span><i className="model"/>Two state</span></div>
      <svg viewBox="0 0 620 180" role="img" aria-label="Saved spatial and two-state left probabilities over time">
        <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/><line x1="38" x2="573" y1="28" y2="28" stroke="#344e59"/>
        <path d={line(result.frames.map(row => row.leftProbability), chartX, chartY)} className="swd-exact"/>
        <path d={line(result.frames.map(row => row.modelLeftProbability), chartX, chartY)} className="swd-model"/>
        <line x1={chartX(frameIndex)} x2={chartX(frameIndex)} y1="22" y2="150" stroke="#e9f2ee" strokeDasharray="3 4"/>
        <circle cx={chartX(frameIndex)} cy={chartY(selected.leftProbability)} r="5" fill="#79d9c1"/>
        <text x="14" y="31">1</text><text x="14" y="150">0</text><text x="38" y="174">0</text><text x="536" y="174">T = {fmt(result.model.duration, 1)}</text>
      </svg><div className="swd-readouts"><div><span>P(L) · grid / 2 state</span><strong>{fmt(selected.leftProbability)} / {fmt(selected.modelLeftProbability)}</strong></div>
        <div><span>Largest model difference</span><strong>{fmt(100 * result.diagnostics.maxModelLeftDifference, 1)}%</strong></div></div></div>
      <div className="swd-chart"><div className="swd-title"><strong>Recorded spatial density</strong><span>t = {fmt(selected.time, 3)}</span></div>
        <div className="swd-legend"><span><i className="potential"/>V after switch</span><span><i className="density"/>|ψ(x,t)|²</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Saved post-quench potential and numerical spatial probability density">
          <rect x="38" y="18" width="267.5" height="245" fill="#18313c" opacity=".4"/>
          <line x1="305.5" x2="305.5" y1="18" y2="263" stroke="#6b7c87" strokeDasharray="4 5"/>
          <path d={line(result.postQuenchPotential, spatialX, potentialY)} fill="none" stroke="#a8b8c2" strokeWidth="2"/>
          <line x1="38" x2="573" y1="145" y2="145" stroke="#455866"/>
          <path d={line(selected.density, spatialX, densityY)} fill="none" stroke="#f2b36f" strokeWidth="3"/>
          <text x="35" y="277">−5</text><text x="303" y="277">0</text><text x="552" y="277">+5</text>
        </svg><p>The potential is clipped at +4 for display. Saved densities use the full 241-point grid.</p></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous frame</button>
        <input aria-label="Spatial dynamics time frame" type="range" min="0" max={result.frames.length - 1} value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === result.frames.length - 1} onClick={() => setFrameIndex(frameIndex + 1)}>Next frame →</button>
        <strong>{frameIndex + 1}/{result.frames.length}</strong></div>
      <div className="swd-checks"><span>Norm drift ≤ {result.diagnostics.maxNormError.toExponential(2)}</span>
        <span>Post-quench energy drift ≤ {result.diagnostics.maxEnergyDrift.toExponential(2)}</span>
        <span>Δt vs Δt/2 left-probability shift ≤ {result.diagnostics.maxTimeStepLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">One resonant transfer time T = π/Δ₀, with 32 Crank–Nicolson substeps between recorded frames. The dashed curve integrates the two-state wavefunction over the same left half-line. This is unitary finite-grid evolution, not a measured particle path. Source barrier run <code>{result.source.runId}</code> · dynamics run <code>{result.runId}</code>.</p>
    </> : <p className="swd-empty">Save a barrier study above, then release its left-localized state into a selected detuning.</p>}
  </section>;
}
