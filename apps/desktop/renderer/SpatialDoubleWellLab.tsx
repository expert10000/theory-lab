import React, { useEffect, useState } from "react";
import { spatialDoubleWellJob, type SpatialDoubleWellBridge, type SpatialDoubleWellResult,
  type SpatialDoubleWellSummary } from "../../../packages/contracts/spatial-double-well";

const n = (value: number, digits = 4) => value.toFixed(digits);
const line = (values: number[], x: (index: number) => number, y: (value: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialDoubleWellLab({ bridge, onOpenScene }: {
  bridge: SpatialDoubleWellBridge; onOpenScene: (runId: string, sampleIndex: number) => void;
}) {
  const [maxDetuning, setMaxDetuning] = useState("3");
  const [samples, setSamples] = useState<5 | 9>(9);
  const [runs, setRuns] = useState<SpatialDoubleWellSummary[]>([]);
  const [result, setResult] = useState<SpatialDoubleWellResult | null>(null);
  const [frame, setFrame] = useState(4);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void bridge.listSpatialDoubleWellRuns().then(async rows => {
      if (!active) return;
      setRuns(rows);
      if (rows[0]) { const saved = await bridge.getSpatialDoubleWellRun(rows[0].runId);
        if (active) { setResult(saved); setFrame((saved.samples.length - 1) / 2); } }
    }).catch(error => { if (active) setMessage(error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  }, [bridge]);
  async function run() {
    setBusy(true); setMessage("");
    try {
      const request = spatialDoubleWellJob(`sdw-${crypto.randomUUID()}`, Number(maxDetuning), samples);
      const next = await bridge.runSpatialDoubleWell(request);
      setResult(next); setFrame((next.samples.length - 1) / 2);
      setRuns(await bridge.listSpatialDoubleWellRuns());
      setMessage(`Saved exact spatial run ${next.runId.slice(0, 12)} · ${next.samples.length} detuning samples`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { const saved = await bridge.getSpatialDoubleWellRun(runId); setResult(saved);
      setFrame((saved.samples.length - 1) / 2); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.samples[frame];
  const x = (position: number) => 38 + (position + 5) * 55;
  const potentialY = (value: number) => 121 - (Math.min(4, Math.max(-2.5, value)) + 2.5) / 6.5 * 90;
  const maxDensity = selected ? Math.max(...selected.states.flatMap(state => state.density)) : 1;
  const densityY = (value: number) => 257 - value / maxDensity * 93;
  const energies = result?.samples.flatMap(row => [...row.states.map(state => state.energy), ...row.model.energies]) ?? [];
  const low = Math.min(...energies, 0), high = Math.max(...energies, 1);
  const sweepX = (index: number) => 42 + index * 530 / Math.max(1, (result?.samples.length ?? 2) - 1);
  const sweepY = (energy: number) => 139 - (energy - low) / (high - low) * 112;
  return <section className="sdw-lab panel" data-testid="spatial-double-well-lab">
    <div className="sdw-head"><div><p className="eyebrow">VOLUME VIII · CHAPTER 51 · FINITE 1D CALCULATION</p>
      <h2>From two wells to a spatial wavefunction</h2>
      <p>Solve a smooth double well on a fixed grid, then project its low states onto the localized two-state basis.</p></div>
      <span className="sdw-model">V(x) = 0.3(x² − 1.5²)² − δx/3<br/>m = ℏ = 1 · ψ(±5) = 0 · 241 points</span></div>
    <div className="sdw-controls">
      <label>Detuning span <strong>±{Number(maxDetuning).toFixed(1)}</strong>
        <input aria-label="Spatial well detuning span" type="range" min="0.4" max="4" step="0.1" value={maxDetuning}
          onChange={event => setMaxDetuning(event.target.value)} disabled={busy}/></label>
      <label>Recorded samples <select aria-label="Spatial well sample count" value={samples} disabled={busy}
        onChange={event => setSamples(Number(event.target.value) as 5 | 9)}><option value="5">5</option><option value="9">9</option></select></label>
      <button type="button" data-testid="spatial-well-run" disabled={busy} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save run"}</button>
      <label>Saved run <select aria-label="Saved spatial well run" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved runs"}</option>
        {runs.map(row => <option key={row.runId} value={row.runId}>±{row.maxDetuning} · {row.samples} samples · {row.runId.slice(-8)}</option>)}</select></label>
    </div>
    {message && <p className="sdw-message" role="status">{message}</p>}
    {selected && result ? <>
      <div className="sdw-frames"><div><p className="eyebrow">RECORDED DETUNING {frame + 1}/{result.samples.length}</p>
        <strong>δ = {n(selected.detuning, 3)}</strong><span className={selected.withinGuideTolerance ? "sdw-pass" : "sdw-depart"}>
          {selected.withinGuideTolerance ? "Within 5% guide" : "Two-state guide exceeded"}</span></div>
        <div className="sdw-frame-buttons"><button type="button" disabled={frame === 0} onClick={() => setFrame(frame - 1)}>← Previous</button>
          <input aria-label="Recorded spatial well detuning sample" type="range" min="0" max={result.samples.length - 1} step="1" value={frame}
            onChange={event => setFrame(Number(event.target.value))}/>
          <button type="button" disabled={frame === result.samples.length - 1} onClick={() => setFrame(frame + 1)}>Next →</button>
          <button type="button" data-testid="spatial-well-scene" onClick={() => onOpenScene(result.runId, frame)}>Open sample in Scenes → Math3D</button></div></div>
      <div className="sdw-visuals"><div className="sdw-chart"><div className="sdw-chart-head"><strong>Potential and spatial densities</strong><span>δ = {n(selected.detuning, 2)}</span></div>
        <div className="sdw-legend"><span><i className="potential"/>V(x)</span><span><i className="ground"/>|ψ₀|²</span><span><i className="excited"/>|ψ₁|²</span></div>
        <svg viewBox="0 0 626 286" role="img" aria-label="Saved double-well potential and two probability densities">
          <rect x="38" y="18" width="275" height="245" fill="#18313c" opacity=".32"/><line x1="313" x2="313" y1="18" y2="263" stroke="#6b7c87" strokeDasharray="4 5"/>
          <path d={line(selected.potential, i => x(result.grid.x[i]), potentialY)} fill="none" stroke="#a8b8c2" strokeWidth="2"/>
          <path d={line(selected.states[0].density, i => x(result.grid.x[i]), densityY)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={line(selected.states[1].density, i => x(result.grid.x[i]), densityY)} fill="none" stroke="#f2b36f" strokeWidth="3"/>
          <line x1="38" x2="588" y1="145" y2="145" stroke="#455866"/>
          <text x="35" y="280">−5</text><text x="309" y="280">0</text><text x="568" y="280">+5</text>
        </svg><p>Position x · shaded half is x &lt; 0. Densities share one scale; V(x) is clipped at +4 for display only.</p></div>
        <div className="sdw-chart"><div className="sdw-chart-head"><strong>Exact vs projected two-state energies</strong><span>all recorded samples</span></div>
          <svg viewBox="0 0 626 180" role="img" aria-label="Recorded spatial and projected two-state energy branches over detuning">
            <path d={line(result.samples.map(row => row.states[0].energy), sweepX, sweepY)} className="sdw-curve exact-low"/>
            <path d={line(result.samples.map(row => row.states[1].energy), sweepX, sweepY)} className="sdw-curve exact-high"/>
            <path d={line(result.samples.map(row => row.model.energies[0]), sweepX, sweepY)} className="sdw-curve model"/>
            <path d={line(result.samples.map(row => row.model.energies[1]), sweepX, sweepY)} className="sdw-curve model"/>
            <line x1={sweepX(frame)} x2={sweepX(frame)} y1="22" y2="143" stroke="#e9f2ee" strokeDasharray="3 4"/>
            <circle cx={sweepX(frame)} cy={sweepY(selected.states[0].energy)} r="5" fill="#79d9c1"/>
            <circle cx={sweepX(frame)} cy={sweepY(selected.states[1].energy)} r="5" fill="#f2b36f"/>
            <text x="39" y="169">−{result.model.parameters.maxDetuning}</text><text x="295" y="169">δ = 0</text><text x="550" y="169">+{result.model.parameters.maxDetuning}</text>
          </svg><p><b>Solid</b> spatial eigenvalues · <b>dashed</b> fixed-basis projected model. Selected frame is marked.</p>
          <div className="sdw-metric-grid"><div><span>Gap · spatial / 2 state</span><strong>{n(selected.gap)} / {n(selected.model.gap)}</strong></div>
            <div><span>P(x&lt;0), ground / model</span><strong>{n(selected.states[0].leftProbability, 3)} / {n(selected.model.leftProbabilities[0], 3)}</strong></div>
            <div><span>Gap error / max P error</span><strong>{n(100 * selected.gapRelativeError, 1)}% / {n(100 * selected.leftProbabilityError, 1)}%</strong></div>
            <div><span>Subspace leakage</span><strong>{n(100 * selected.leakage, 1)}%</strong></div>
            <div><span>Projected δeff / tunneling</span><strong>{n(selected.model.effectiveDetuning, 3)} / {n(Math.abs(selected.model.tunnel), 3)}</strong></div>
            <div><span>First omitted level E₂</span><strong>{n(selected.thirdEnergy, 4)}</strong></div></div></div></div>
      <div className="sdw-evidence"><span>Norm error ≤ {Math.max(...result.samples.flatMap(row => row.states.map(state => Math.abs(state.norm - 1)))).toExponential(1)}</span>
        <span>|⟨ψ₀|ψ₁⟩| ≤ {Math.max(...result.samples.map(row => Math.abs(row.overlap))).toExponential(1)}</span>
        <span>Residual ≤ {Math.max(...result.samples.flatMap(row => row.states.map(state => state.residual))).toExponential(1)}</span>
        <span>Grid ΔE ≤ {result.reference.maxGridEnergyDifference.toExponential(2)}</span>
        <span>Box ΔE ≤ {result.reference.maxBoxEnergyDifference.toExponential(2)}</span></div>
      <p className="sdw-foot">The dashed curves use the same 2×2 form as the Chapter 51 lens, with matrix elements projected from this spatial well at δ = 0. Grid check: 241 → 481 points at fixed x = ±5. Box check: ±5 → ±6 at fixed spacing. Both cover every saved detuning. The 5% tolerance is a display guide for gap error, left probability error, and subspace leakage; it is not a phase boundary. This finite 1D model is not a measured device. Run <code>{result.runId}</code> · Theory revision <code>{result.source.revision.slice(0, 12)}</code>.</p>
    </> : <div className="sdw-empty">Calculate a bounded run to see its spatial states and compare them with the Chapter 51 two-state reduction.</div>}
  </section>;
}
