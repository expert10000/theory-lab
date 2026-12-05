import React, { useEffect, useState } from "react";
import { spatialWellInterferenceRequest, type SpatialWellInterferenceBridge,
  type SpatialWellInterferenceResult, type SpatialWellInterferenceSummary } from "../../../packages/contracts/spatial-well-interference";
import type { SpatialWellBarrierBridge, SpatialWellBarrierResult,
  SpatialWellBarrierSummary } from "../../../packages/contracts/spatial-well-barriers";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const line = (values: number[], x: (index: number) => number, y: (value: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialWellInterferenceLab({ bridge, sourceEpoch = 0 }: {
  bridge: SpatialWellInterferenceBridge & SpatialWellBarrierBridge; sourceEpoch?: number }) {
  const [sources, setSources] = useState<SpatialWellBarrierSummary[]>([]);
  const [sourceRun, setSourceRun] = useState<SpatialWellBarrierResult | null>(null);
  const [runs, setRuns] = useState<SpatialWellInterferenceSummary[]>([]);
  const [result, setResult] = useState<SpatialWellInterferenceResult | null>(null);
  const [barrierIndex, setBarrierIndex] = useState(1);
  const [holdIndex, setHoldIndex] = useState(0);
  const [frameIndex, setFrameIndex] = useState(0);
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
      const savedRows = await bridge.listSpatialWellInterferenceRuns();
      if (!active) return;
      setRuns(savedRows);
      if (sourceEpoch > 0) setResult(null);
      else if (savedRows[0]) { const saved = await bridge.getSpatialWellInterferenceRun(savedRows[0].runId);
        if (active) { setResult(saved); setBarrierIndex(saved.request.barrierIndex);
          setSourceRun(await bridge.getSpatialWellBarrierRun(saved.source.runId)); } }
    })().catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, sourceEpoch]);
  async function chooseSource(runId: string) {
    setBusy(true); setMessage("");
    try { setSourceRun(await bridge.getSpatialWellBarrierRun(runId)); setResult(null); setBarrierIndex(1); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function run() {
    const source = sources.find(row => row.runId === sourceRun?.runId);
    if (!source) return;
    setBusy(true); setMessage("");
    try { const saved = await bridge.runSpatialWellInterference(spatialWellInterferenceRequest(
        source.runId, source.resultSha256, barrierIndex));
      setResult(saved); setHoldIndex(0); setFrameIndex(0);
      setRuns(await bridge.listSpatialWellInterferenceRuns());
      setMessage("Saved nine verified round trips with 21 spatial frames per hold."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { const saved = await bridge.getSpatialWellInterferenceRun(runId);
      setResult(saved); setBarrierIndex(saved.request.barrierIndex); setHoldIndex(0); setFrameIndex(0);
      setSourceRun(await bridge.getSpatialWellBarrierRun(saved.source.runId)); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openPlayback() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try { const directory = await bridge.openSpatialWellInterferencePlaybackInMath3D(
        summary.runId, holdIndex, summary.resultSha256);
      setMessage(directory ? "Opened all 21 saved round-trip frames in Math3D." : "Math3D launch canceled."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const hold = result?.holds[holdIndex], frame = hold?.frames[frameIndex];
  const fringeX = (i: number) => 38 + i * 535 / 8, chartY = (value: number) => 147 - value * 119;
  const spatialX = (i: number) => 38 + i * 535 / 240;
  const potential = frame && result ? result.grid.x.map(x =>
    result.model.stiffness * (x * x - 1.5 * 1.5) ** 2 - frame.detuning * x / 3) : [];
  const potentialY = (value: number) => 107 - (Math.min(4, Math.max(-2.5, value)) + 2.5) / 6.5 * 78;
  const densityMax = hold ? Math.max(...hold.frames.flatMap(row => row.density)) : 1;
  const densityY = (value: number) => 251 - value / densityMax * 92;
  return <section className="swd-lab panel" data-testid="spatial-well-interference-lab">
    <header className="swd-head"><div><p className="eyebrow">VOLUME VIII · CHAPTERS 51 &amp; 58 · FINITE 1D CALCULATION</p>
      <h2>Return through the crossing</h2>
      <p>Drive from negative to positive detuning, hold to accumulate phase, then return at the same rate.</p></div>
      <strong>Forward → hold → return<br/>9 fixed hold phases</strong></header>
    <div className="swd-controls"><label>Verified barrier study <select aria-label="Round-trip source barrier study" value={sourceRun?.runId ?? ""} disabled={busy}
      onChange={event => void chooseSource(event.target.value)}><option value="">{sources.length ? "Choose study" : "Run barrier study above"}</option>
      {sources.map(row => <option key={row.runId} value={row.runId}>±{row.maxDetuning} · {row.samples} detunings · {row.runId.slice(-8)}</option>)}</select></label>
      <label>Barrier strength <select aria-label="Round-trip barrier strength" value={barrierIndex} disabled={busy}
        onChange={event => setBarrierIndex(Number(event.target.value))}>{sourceRun?.barriers.map((row, i) =>
          <option key={i} value={i}>a = {fmt(row.stiffness, 2)} · Δ₀ = {fmt(row.tunnelGap, 4)}</option>)}</select></label>
      <button type="button" data-testid="spatial-interference-run" disabled={busy || !sourceRun} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save return fringes"}</button>
      <label>Saved round trip <select aria-label="Saved spatial round trip" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved round trips"}</option>
        {runs.map(row => <option key={row.runId} value={row.runId}>a={fmt(row.stiffness, 2)} · ±{fmt(row.detuningSpan, 1)} · {row.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && hold && frame ? <>
      <div className="swd-frame"><button type="button" data-testid="spatial-interference-playback" disabled={busy}
        onClick={() => void openPlayback()}>Open selected hold’s 21 frames in Math3D ↗</button>
        <span>Verified potential and density playback · one scene per selected hold</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Return probability fringe</strong><span>final P(L) · full grid vs 2×2</span></div>
        <div className="swd-legend"><span><i className="exact"/>Full grid</span><span><i className="model"/>Two state</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Spatial and two-state return fringe over hold phase">
          <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/><line x1="38" x2="573" y1="28" y2="28" stroke="#344e59"/>
          <path d={line(result.holds.map(row => row.finalLeftProbability), fringeX, chartY)} className="swd-exact"/>
          <path d={line(result.holds.map(row => row.finalModelLeftProbability), fringeX, chartY)} className="swd-model"/>
          <line x1={fringeX(holdIndex)} x2={fringeX(holdIndex)} y1="22" y2="150" stroke="#e9f2ee" strokeDasharray="3 4"/>
          <circle cx={fringeX(holdIndex)} cy={chartY(hold.finalLeftProbability)} r="5" fill="#79d9c1"/>
          <text x="14" y="31">1</text><text x="14" y="150">0</text><text x="38" y="174">0</text><text x="539" y="174">2π</text>
        </svg><div className="swd-readouts"><div><span>Final P(L) · grid / 2 state</span><strong>{fmt(hold.finalLeftProbability)} / {fmt(hold.finalModelLeftProbability)}</strong></div>
          <div><span>Hold phase · grid / 2 state</span><strong>{fmt(hold.spatialRelativePhaseAdvance)} / {fmt(hold.modelRelativePhaseAdvance)} rad</strong></div>
          <div><span>Final outside lowest pair</span><strong>{fmt(hold.finalOutsideTwoLevels)}</strong></div>
          <div><span>Hold duration</span><strong>{fmt(hold.holdDuration)} · phase guide {fmt(hold.holdPhaseGuide)} rad</strong></div></div></div>
      <div className="swd-chart"><div className="swd-title"><strong>Recorded well and density</strong><span>{frame.stage} · δ = {fmt(frame.detuning, 2)} · t = {fmt(frame.time, 2)}</span></div>
        <div className="swd-legend"><span><i className="potential"/>V(x,t)</span><span><i className="density"/>|ψ(x,t)|²</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Recorded round-trip tilted potential and full-grid density">
          <rect x="38" y="18" width="267.5" height="245" fill="#18313c" opacity=".4"/>
          <line x1="305.5" x2="305.5" y1="18" y2="263" stroke="#6b7c87" strokeDasharray="4 5"/>
          <path d={line(potential, spatialX, potentialY)} fill="none" stroke="#a8b8c2" strokeWidth="2"/>
          <path d={line(frame.density, spatialX, densityY)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <text x="38" y="277">−5</text><text x="300" y="277">0</text><text x="552" y="277">+5</text>
        </svg><p>Shaded half: x &lt; 0. Potential clipped at +4; density height uses one scale across this hold’s frames.</p></div></div>
      <div className="swd-frame"><button type="button" disabled={holdIndex === 0} onClick={() => { setHoldIndex(holdIndex - 1); setFrameIndex(0); }}>← Shorter hold</button>
        <input aria-label="Round-trip hold phase" type="range" min="0" max={result.holds.length - 1} value={holdIndex}
          onChange={event => { setHoldIndex(Number(event.target.value)); setFrameIndex(0); }}/>
        <button type="button" disabled={holdIndex === result.holds.length - 1} onClick={() => { setHoldIndex(holdIndex + 1); setFrameIndex(0); }}>Longer hold →</button>
        <strong>{holdIndex + 1}/{result.holds.length}</strong></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous frame</button>
        <input aria-label="Round-trip time frame" type="range" min="0" max={hold.frames.length - 1} value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === hold.frames.length - 1} onClick={() => setFrameIndex(frameIndex + 1)}>Next frame →</button>
        <strong>{frameIndex + 1}/{hold.frames.length}</strong></div>
      <div className="swd-checks"><span>Norm ≤ {hold.diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy − E₀ − work ≤ {hold.diagnostics.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {hold.diagnostics.maxTimeStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {hold.diagnostics.maxGridLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">Each passage lasts 4/Δ₀. The hold phase guide is the endpoint spatial gap times the hold duration; the displayed phases are measured from the propagated amplitudes and wrapped to ±π. The 2×2 path starts from the normalized projection of the saved ground state (weight {fmt(result.initialTwoStateWeight)}). A driven potential exchanges energy with the state; the saved work accounts for it. Finite 1D calculation; no measured-device claim.</p>
    </> : <p className="swd-empty">Save a barrier study above to run a verified forward–hold–return sequence.</p>}
  </section>;
}
