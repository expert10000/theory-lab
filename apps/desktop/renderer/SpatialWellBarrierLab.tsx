import React, { useEffect, useState } from "react";
import { spatialWellBarrierJob, type SpatialWellBarrierBridge, type SpatialWellBarrierResult,
  type SpatialWellBarrierSummary } from "../../../packages/contracts/spatial-well-barriers";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const path = (values: number[], x: (index: number) => number, y: (value: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialWellBarrierLab({ bridge, onSaved }: { bridge: SpatialWellBarrierBridge; onSaved?: () => void }) {
  const [maxDetuning, setMaxDetuning] = useState("3");
  const [samples, setSamples] = useState<5 | 9>(5);
  const [runs, setRuns] = useState<SpatialWellBarrierSummary[]>([]);
  const [result, setResult] = useState<SpatialWellBarrierResult | null>(null);
  const [barrierIndex, setBarrierIndex] = useState(1);
  const [frameIndex, setFrameIndex] = useState(2);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void bridge.listSpatialWellBarrierRuns().then(async rows => {
      if (!active) return;
      setRuns(rows);
      if (rows[0]) {
        const saved = await bridge.getSpatialWellBarrierRun(rows[0].runId);
        if (active) { setResult(saved); setFrameIndex((saved.model.parameters.samples - 1) / 2); }
      }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge]);
  async function run() {
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellBarriers(spatialWellBarrierJob(`barrier-${crypto.randomUUID()}`, Number(maxDetuning), samples));
      setResult(saved); setBarrierIndex(1); setFrameIndex((saved.model.parameters.samples - 1) / 2);
      setRuns(await bridge.listSpatialWellBarrierRuns());
      onSaved?.();
      setMessage(`Saved four barrier strengths across ${saved.model.parameters.samples} detunings.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.getSpatialWellBarrierRun(runId);
      setResult(saved); setBarrierIndex(1); setFrameIndex((saved.model.parameters.samples - 1) / 2);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openPlayback() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try { const directory = await bridge.openSpatialWellBarrierPlaybackInMath3D(summary.runId,
      barrierIndex, summary.resultSha256);
      setMessage(directory ? `Opened ${result!.barriers[barrierIndex].samples.length} verified detuning frames in Math3D.` : "Math3D launch canceled."); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const barrier = result?.barriers[barrierIndex], sample = barrier?.samples[frameIndex];
  const densityMax = sample ? Math.max(...sample.states.flatMap(state => state.density)) : 1;
  const x = (index: number) => 34 + index * 550 / 240;
  const potentialY = (value: number) => 112 - (Math.min(4, Math.max(-2.5, value)) + 2.5) / 6.5 * 82;
  const densityY = (value: number) => 250 - value / densityMax * 92;
  return <section className="sb-lab panel" data-testid="spatial-barrier-lab">
    <header className="sb-head"><div><p className="eyebrow">VOLUME VIII · CHAPTER 51 · FINITE 1D CALCULATION</p>
      <h2>Raise the barrier. Watch the tunnel gap close.</h2>
      <p>Four fixed quartic strengths make the spatial origin and the limits of the two-state coupling visible.</p></div>
      <strong>V(x) = a(x² − 1.5²)² − δx/3<br/>a ∈ {`{0.20, 0.30, 0.45, 0.65}`}</strong></header>
    <div className="sb-controls"><label>Detuning span ±{fmt(Number(maxDetuning), 1)}
      <input aria-label="Barrier study detuning span" type="range" min="0.4" max="3" step="0.1" value={maxDetuning} disabled={busy}
        onChange={event => setMaxDetuning(event.target.value)}/></label>
      <label>Samples per barrier <select aria-label="Barrier study samples" value={samples} disabled={busy}
        onChange={event => setSamples(Number(event.target.value) as 5 | 9)}><option value="5">5</option><option value="9">9</option></select></label>
      <button type="button" data-testid="barrier-study-run" disabled={busy} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save study"}</button>
      <label>Saved study <select aria-label="Saved barrier study" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a study" : "No saved studies"}</option>
        {runs.map(row => <option key={row.runId} value={row.runId}>±{row.maxDetuning} · {row.samples} samples · {row.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="sb-message" role="status">{message}</p>}
    {result && barrier && sample ? <>
      <div className="sb-frame"><button type="button" data-testid="spatial-barrier-playback" disabled={busy}
        onClick={() => void openPlayback()}>Open all {barrier.samples.length} detuning frames in Math3D ↗</button>
        <span>One source-bound scene · scrub to switch V(x), |ψ₀|² and |ψ₁|²</span></div>
      <div className="sb-barriers">{result.barriers.map((row, i) =>
        <button key={row.stiffness} type="button" aria-pressed={i === barrierIndex} onClick={() => setBarrierIndex(i)}>
          <span>BARRIER a = {fmt(row.stiffness, 2)}</span><strong>Δ₀ = {fmt(row.tunnelGap, 4)}</strong>
          <small>V(0) = {fmt(row.barrierHeightAtZero, 2)} · E₂ − E₁ = {fmt(row.thirdLevelSeparationAtZero, 3)}</small>
        </button>)}</div>
      <div className="sb-visuals"><div className="sb-chart"><div className="sb-title"><strong>Selected spatial states</strong><span>δ = {fmt(sample.detuning, 2)} · a = {fmt(barrier.stiffness, 2)}</span></div>
        <div className="sdw-legend"><span><i className="potential"/>V(x)</span><span><i className="ground"/>|ψ₀|²</span><span><i className="excited"/>|ψ₁|²</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Selected barrier potential and two saved probability densities">
          <rect x="34" y="18" width="275" height="245" fill="#18313c" opacity=".4"/>
          <line x1="309" x2="309" y1="18" y2="263" stroke="#708797" strokeDasharray="4 5"/>
          <path d={path(sample.potential, x, potentialY)} fill="none" stroke="#a8b8c2" strokeWidth="2"/>
          <line x1="34" x2="584" y1="145" y2="145" stroke="#455866"/>
          <path d={path(sample.states[0].density, x, densityY)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={path(sample.states[1].density, x, densityY)} fill="none" stroke="#f2b36f" strokeWidth="3"/>
          <text x="33" y="277">−5</text><text x="306" y="277">0</text><text x="560" y="277">+5</text>
        </svg><p>Shaded half: x &lt; 0. The potential is clipped at +4 for display; saved values are unscaled.</p>
        <div className="sb-readouts"><div><span>Gap · spatial / 2 state</span><strong>{fmt(sample.gap, 4)} / {fmt(sample.model.gap, 4)}</strong></div>
          <div><span>P(x&lt;0), ground / model</span><strong>{fmt(sample.states[0].leftProbability)} / {fmt(sample.model.leftProbabilities[0])}</strong></div>
          <div><span>E₂ − E₁</span><strong>{fmt(sample.thirdLevelSeparation, 4)}</strong></div>
          <div><span>Gap / P error</span><strong>{fmt(100 * sample.gapRelativeError, 1)}% / {fmt(100 * sample.leftProbabilityError, 1)}%</strong></div></div></div>
        <div className="sb-chart"><div className="sb-title"><strong>Two-state validity map</strong><span>click a saved cell</span></div>
          <p>Each tile shows the largest of gap error, left probability error, and subspace leakage. Amber exceeds the 5% guide.</p>
          <div className="sb-map" style={{ gridTemplateColumns: `74px repeat(${result.model.parameters.samples}, minmax(0,1fr))` }}>
            <span>δ →</span>{barrier.samples.map((row, i) => <span key={i}>{fmt(row.detuning, 1)}</span>)}
            {result.barriers.flatMap((panel, bi) => [<strong key={`label-${bi}`}>a={fmt(panel.stiffness, 2)}</strong>,
              ...panel.samples.map((row, fi) => {
                const error = Math.max(row.gapRelativeError, row.leftProbabilityError, row.leakage);
                return <button key={`${bi}-${fi}`} type="button" aria-label={`Barrier ${panel.stiffness}, detuning ${fmt(row.detuning, 2)}, maximum error ${fmt(100 * error, 1)} percent`}
                  aria-pressed={bi === barrierIndex && fi === frameIndex} className={row.withinGuideTolerance ? "sb-okay" : "sb-exceeded"}
                  onClick={() => { setBarrierIndex(bi); setFrameIndex(fi); }}>{fmt(100 * error, 1)}%</button>;
              })])}</div>
          <div className="sb-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous detuning</button>
            <input aria-label="Barrier detuning sample" type="range" min="0" max={barrier.samples.length - 1} value={frameIndex}
              onChange={event => setFrameIndex(Number(event.target.value))}/>
            <button type="button" disabled={frameIndex === barrier.samples.length - 1} onClick={() => setFrameIndex(frameIndex + 1)}>Next detuning →</button></div>
          <div className="sb-checks"><span>Grid ΔE {sample.convergence.gridEnergyDifference.toExponential(2)}</span>
            <span>Box ΔE {sample.convergence.boxEnergyDifference.toExponential(2)}</span>
            <span>Leakage {fmt(100 * sample.leakage, 1)}%</span>
            <span>Norm / overlap {Math.max(...sample.states.map(s => Math.abs(s.norm - 1))).toExponential(1)} / {Math.abs(sample.overlap).toExponential(1)}</span></div></div></div>
      <p className="sb-foot">Every tile saves its two lowest spatial states, third-level separation, projected 2×2 comparison, and independent grid (241 → 481 points) and box (±5 → ±6 at fixed spacing) energy checks. The 5% guide is a declared display threshold, not a phase boundary. Finite 1D calculation; no measured-device claim. Run <code>{result.runId}</code>.</p>
    </> : <p className="sb-empty">Calculate a bounded study to compare tunnel gaps across four barrier heights.</p>}
  </section>;
}
