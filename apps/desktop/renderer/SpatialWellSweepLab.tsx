import React, { useEffect, useState } from "react";
import { spatialWellSweepRequest, type SpatialWellSweepBridge,
  type SpatialWellSweepResult, type SpatialWellSweepSummary } from "../../../packages/contracts/spatial-well-sweep";
import type { SpatialWellBarrierBridge, SpatialWellBarrierResult,
  SpatialWellBarrierSummary } from "../../../packages/contracts/spatial-well-barriers";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const line = (values: number[], x: (index: number) => number, y: (value: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialWellSweepLab({ bridge, sourceEpoch = 0 }: {
  bridge: SpatialWellSweepBridge & SpatialWellBarrierBridge; sourceEpoch?: number }) {
  const [sources, setSources] = useState<SpatialWellBarrierSummary[]>([]);
  const [sourceRun, setSourceRun] = useState<SpatialWellBarrierResult | null>(null);
  const [runs, setRuns] = useState<SpatialWellSweepSummary[]>([]);
  const [result, setResult] = useState<SpatialWellSweepResult | null>(null);
  const [barrierIndex, setBarrierIndex] = useState(1);
  const [rateIndex, setRateIndex] = useState(1);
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
      const savedRows = await bridge.listSpatialWellSweepRuns();
      if (!active) return;
      setRuns(savedRows);
      if (sourceEpoch > 0) setResult(null);
      else if (savedRows[0]) { const saved = await bridge.getSpatialWellSweepRun(savedRows[0].runId);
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
    try { const saved = await bridge.runSpatialWellSweep(spatialWellSweepRequest(source.runId,
        source.resultSha256, barrierIndex));
      setResult(saved); setRateIndex(1); setFrameIndex(0);
      setRuns(await bridge.listSpatialWellSweepRuns());
      setMessage("Saved three source-bound finite-rate passages and 25 full-grid frames per rate."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { const saved = await bridge.getSpatialWellSweepRun(runId);
      setResult(saved); setBarrierIndex(saved.request.barrierIndex); setRateIndex(1); setFrameIndex(0);
      setSourceRun(await bridge.getSpatialWellBarrierRun(saved.source.runId)); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openPlayback() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try { const directory = await bridge.openSpatialWellSweepPlaybackInMath3D(summary.runId,
        rateIndex, summary.resultSha256);
      setMessage(directory ? "Opened all 25 saved potential and density frames in Math3D." : "Math3D launch canceled."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const rate = result?.rates[rateIndex], frame = rate?.frames[frameIndex];
  const chartX = (i: number) => 38 + i * 535 / 24, chartY = (value: number) => 147 - value * 119;
  const spatialX = (i: number) => 38 + i * 535 / 240;
  const potential = frame && result ? result.grid.x.map(x =>
    result.model.stiffness * (x * x - 1.5 * 1.5) ** 2 - frame.detuning * x / 3) : [];
  const potentialY = (value: number) => 107 - (Math.min(4, Math.max(-2.5, value)) + 2.5) / 6.5 * 78;
  const densityMax = rate ? Math.max(...rate.frames.flatMap(row => row.density)) : 1;
  const densityY = (value: number) => 251 - value / densityMax * 92;
  return <section className="swd-lab panel" data-testid="spatial-well-sweep-lab">
    <header className="swd-head"><div><p className="eyebrow">VOLUME VIII · CHAPTERS 51 &amp; 58 · FINITE 1D CALCULATION</p>
      <h2>Drive through the avoided crossing</h2>
      <p>Prepare the saved ground state at negative detuning and tilt the same spatial well through resonance at three fixed rates.</p></div>
      <strong>δ(t): −δₘₐₓ → +δₘₐₓ<br/>TΔ₀ ∈ {`{1, 4, 12}`}</strong></header>
    <div className="swd-controls"><label>Verified barrier study <select aria-label="Sweep source barrier study" value={sourceRun?.runId ?? ""} disabled={busy}
      onChange={event => void chooseSource(event.target.value)}><option value="">{sources.length ? "Choose study" : "Run barrier study above"}</option>
      {sources.map(row => <option key={row.runId} value={row.runId}>±{row.maxDetuning} · {row.samples} detunings · {row.runId.slice(-8)}</option>)}</select></label>
      <label>Barrier strength <select aria-label="Sweep barrier strength" value={barrierIndex} disabled={busy}
        onChange={event => setBarrierIndex(Number(event.target.value))}>{sourceRun?.barriers.map((row, i) =>
          <option key={i} value={i}>a = {fmt(row.stiffness, 2)} · Δ₀ = {fmt(row.tunnelGap, 4)}</option>)}</select></label>
      <button type="button" data-testid="spatial-sweep-run" disabled={busy || !sourceRun} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save three rates"}</button>
      <label>Saved sweep <select aria-label="Saved spatial sweep" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved sweeps"}</option>
        {runs.map(row => <option key={row.runId} value={row.runId}>a={fmt(row.stiffness, 2)} · ±{fmt(row.detuningSpan, 1)} · {row.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && rate && frame ? <>
      <div className="sb-barriers">{result.rates.map((item, i) => <button key={item.factor} type="button"
        aria-pressed={i === rateIndex} onClick={() => { setRateIndex(i); setFrameIndex(0); }}>
        <span>SWEEP TΔ₀ = {item.factor}</span><strong>P(R) = {fmt(item.frames.at(-1)!.rightProbability)}</strong>
        <small>2×2: {fmt(1 - item.frames.at(-1)!.modelLeftProbability)} · outside low pair: {fmt(item.frames.at(-1)!.outsideTwoLevels)}</small>
      </button>)}</div>
      <div className="swd-frame"><button type="button" data-testid="spatial-sweep-playback" disabled={busy}
        onClick={() => void openPlayback()}>Open all 25 sweep frames in Math3D ↗</button>
        <span>Verified potential and density playback · one scene per selected rate</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Left-half probability during passage</strong><span>full grid vs 2×2</span></div>
        <div className="swd-legend"><span><i className="exact"/>Full grid</span><span><i className="model"/>Two state</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Finite-rate spatial and two-state left probabilities">
          <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/><line x1="38" x2="573" y1="28" y2="28" stroke="#344e59"/>
          <path d={line(rate.frames.map(row => row.leftProbability), chartX, chartY)} className="swd-exact"/>
          <path d={line(rate.frames.map(row => row.modelLeftProbability), chartX, chartY)} className="swd-model"/>
          <line x1={chartX(frameIndex)} x2={chartX(frameIndex)} y1="22" y2="150" stroke="#e9f2ee" strokeDasharray="3 4"/>
          <circle cx={chartX(frameIndex)} cy={chartY(frame.leftProbability)} r="5" fill="#79d9c1"/>
          <text x="14" y="31">1</text><text x="14" y="150">0</text><text x="38" y="174">0</text><text x="536" y="174">T = {fmt(rate.duration, 1)}</text>
        </svg><div className="swd-readouts"><div><span>P(L) · grid / 2 state</span><strong>{fmt(frame.leftProbability)} / {fmt(frame.modelLeftProbability)}</strong></div>
          <div><span>Outside instantaneous low pair</span><strong>{fmt(frame.outsideTwoLevels)}</strong></div>
          <div><span>Instantaneous ground / excited</span><strong>{fmt(frame.instantaneousGroundWeight)} / {fmt(frame.instantaneousExcitedWeight)}</strong></div>
          <div><span>Asymptotic LZ diabatic guide</span><strong>{fmt(rate.asymptoticDiabaticGuide)}</strong></div></div></div>
      <div className="swd-chart"><div className="swd-title"><strong>Tilting well and saved density</strong><span>δ = {fmt(frame.detuning, 2)} · t = {fmt(frame.time, 2)}</span></div>
        <div className="swd-legend"><span><i className="potential"/>V(x,t)</span><span><i className="density"/>|ψ(x,t)|²</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Recorded tilted potential and full-grid spatial probability density">
          <rect x="38" y="18" width="267.5" height="245" fill="#18313c" opacity=".4"/>
          <line x1="305.5" x2="305.5" y1="18" y2="263" stroke="#6b7c87" strokeDasharray="4 5"/>
          <path d={line(potential, spatialX, potentialY)} fill="none" stroke="#a8b8c2" strokeWidth="2"/>
          <path d={line(frame.density, spatialX, densityY)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <text x="38" y="277">−5</text><text x="300" y="277">0</text><text x="552" y="277">+5</text>
        </svg><p>Shaded half: x &lt; 0. Potential clipped at +4; density height uses one scale across all 25 frames.</p></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous frame</button>
        <input aria-label="Spatial sweep time frame" type="range" min="0" max={rate.frames.length - 1} value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === rate.frames.length - 1} onClick={() => setFrameIndex(frameIndex + 1)}>Next frame →</button>
        <strong>{frameIndex + 1}/{rate.frames.length}</strong></div>
      <div className="swd-checks"><span>Norm ≤ {rate.diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy − E₀ − work ≤ {rate.diagnostics.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {rate.diagnostics.maxTimeStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {rate.diagnostics.maxGridLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">Energy changes because the potential is driven; accumulated work integrates −⟨x⟩ dδ/3. The exponential Landau–Zener value is an asymptotic two-state guide, not this finite-window result. The 2×2 path starts from the normalized projection of the saved spatial ground state (weight {fmt(result.initialTwoStateWeight)}). Saved run <code>{result.runId}</code>; barrier source <code>{result.source.runId}</code>. Finite 1D calculation; no measured-device claim.</p>
    </> : <p className="swd-empty">Save a barrier study above to sweep its verified negative-detuning ground state across the anticrossing.</p>}
  </section>;
}
