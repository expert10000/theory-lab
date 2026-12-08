import { useEffect, useState } from "react";
import { spatialWellReturnPhaseRequest, type SpatialWellReturnPhaseBridge,
  type SpatialWellReturnPhaseResult, type SpatialWellReturnPhaseSummary } from "../../../packages/contracts/spatial-well-return-phase";
import type { SpatialWellReturnFidelityResult,
  SpatialWellReturnFidelitySummary } from "../../../packages/contracts/spatial-well-return-fidelity";
import type { SpatialWellAsymmetricReturnBridge } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellHoldDetuningBridge } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellAsymmetricReturnLab } from "./SpatialWellAsymmetricReturnLab";

const fmt = (value: number) => value.toFixed(3);
const line = (values: number[], y: (value: number) => number) => values.map((value, i) =>
  `${i ? "L" : "M"}${38 + i * 535 / (values.length - 1)},${y(value)}`).join(" ");
export function SpatialWellReturnPhaseLab({ bridge, fidelity, fidelitySummary }: {
  bridge: SpatialWellReturnPhaseBridge & SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; fidelity: SpatialWellReturnFidelityResult;
  fidelitySummary?: SpatialWellReturnFidelitySummary;
}) {
  const [runs, setRuns] = useState<SpatialWellReturnPhaseSummary[]>([]);
  const [result, setResult] = useState<SpatialWellReturnPhaseResult | null>(null);
  const [pathIndex, setPathIndex] = useState(0), [frameIndex, setFrameIndex] = useState(20);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellReturnPhaseRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === fidelity.runId &&
        row.sourceResultSha256 === fidelitySummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellReturnPhaseRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, fidelity.runId, fidelitySummary?.resultSha256]);
  async function run() {
    if (!fidelitySummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellReturnPhase(spatialWellReturnPhaseRequest(
        fidelity.runId, fidelitySummary.resultSha256));
      setResult(saved); setPathIndex(0); setFrameIndex(20);
      setRuns((await bridge.listSpatialWellReturnPhaseRuns()).filter(row =>
        row.sourceRunId === fidelity.runId && row.sourceResultSha256 === fidelitySummary.resultSha256));
      setMessage("Saved three phase-resolved coherent return paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const path = result?.paths[pathIndex], frame = path?.frames[frameIndex];
  const maxDensity = path ? Math.max(...path.frames.flatMap(item => item.density)) : 1;
  return <section className="swphase-lab" data-testid="spatial-well-return-phase-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · COHERENT PATHWAYS · FINITE 1D CALCULATION</p>
      <h3>Which part of the return is interference?</h3>
      <p>Project the moving wavefunction onto the returned Hamiltonian’s low pair, then reconstruct its left probability.</p></div>
      <strong>3 paths · 21 frames</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-return-phase-run" disabled={busy || !fidelitySummary}
      onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save phase paths"}</button>
      <label>Saved phase study <select aria-label="Saved return phase" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellReturnPhaseRun(event.target.value)
          .then(saved => { setResult(saved); setPathIndex(0); setFrameIndex(20); })
          .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && path && frame ? <><div className="swphase-paths">{result.paths.map((item, index) =>
      <button type="button" key={item.candidateIndex} aria-pressed={pathIndex === index}
        onClick={() => { setPathIndex(index); setFrameIndex(20); }}>
        <small>{item.selection.replaceAll("-", " ")}</small><strong>{item.shape} · TΔ₀ {item.rateFactor}</strong>
        <span>F {fmt(item.finalFidelity)} · P(L) {fmt(item.finalLeftProbability)}</span></button>)}</div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Left probability pathways</strong><span>frame {frameIndex + 1}/21</span></div>
        <div className="swml-legend"><span style={{color:"#e8f4f4"}}>● full grid</span><span style={{color:"#79d9c1"}}>● low-pair diagonal</span>
          <span style={{color:"#efb578"}}>● low-pair interference</span></div>
        <svg viewBox="0 0 620 240" role="img" aria-label="Full-grid left probability and low-pair contributions through time">
          <line x1="38" x2="573" y1="204" y2="204" stroke="#58707a"/>
          <path d={line(path.frames.map(item => item.leftProbability), value => 204 - 170 * value)} fill="none" stroke="#e8f4f4" strokeWidth="3"/>
          <path d={line(path.frames.map(item => item.lowDiagonalLeft), value => 204 - 170 * value)} fill="none" stroke="#79d9c1" strokeWidth="2.5"/>
          <path d={line(path.frames.map(item => item.lowInterferenceLeft), value => 204 - 170 * value)} fill="none" stroke="#efb578" strokeWidth="2.5"/>
          <line x1={38 + frameIndex * 535 / 20} x2={38 + frameIndex * 535 / 20} y1="22" y2="214" stroke="#b6c8d2" strokeDasharray="4 5"/>
          <text x="38" y="232">forward</text><text x="275" y="232">hold</text><text x="510" y="232">return</text>
        </svg><div className="swd-readouts"><div><span>Low-pair diagonal / interference</span><strong>{fmt(frame.lowDiagonalLeft)} / {fmt(frame.lowInterferenceLeft)}</strong></div>
          <div><span>Full-grid minus projected low pair</span><strong>{fmt(frame.higherModeResidualLeft)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Spatial density</strong><span>{frame.stage} · δ = {fmt(frame.detuning)}</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Phase-study spatial density at selected frame">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            <path d={line(frame.density, value => 160 - value / maxDensity * 125)} fill="none" stroke="#79d9c1" strokeWidth="3"/>
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Ground / excited / outside weight</span><strong>{fmt(frame.groundWeight)} / {fmt(frame.excitedWeight)} / {fmt(frame.outsideLowPair)}</strong></div>
            <div><span>Sign-invariant interference phase</span><strong>{frame.interferencePhase === null ? "undefined" : `${fmt(frame.interferencePhase)} rad`}</strong></div></div></div></div>
      <div className="swd-frame"><button type="button" disabled={frameIndex === 0} onClick={() => setFrameIndex(frameIndex - 1)}>← Previous phase frame</button>
        <input aria-label="Return phase time frame" type="range" min="0" max="20" value={frameIndex}
          onChange={event => setFrameIndex(Number(event.target.value))}/>
        <button type="button" disabled={frameIndex === 20} onClick={() => setFrameIndex(frameIndex + 1)}>Next phase frame →</button><strong>{frameIndex + 1}/21</strong></div>
      <div className="swd-checks"><span>Source replay ≤ {result.diagnostics.maxSourceReplayDifference.toExponential(2)}</span>
        <span>Projected identity ≤ {result.diagnostics.maxProjectedIdentityError.toExponential(2)}</span>
        <span>Sign flip ≤ {result.diagnostics.maxSignFlipDifference.toExponential(2)}</span>
        <span>Norm ≤ {result.diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy–work ≤ {result.diagnostics.maxWorkResidual.toExponential(2)}</span></div>
      <p className="swd-foot">The phase is the argument of the low-pair interference product and is undefined when either mode has negligible weight. The residual contains omitted-mode populations and their cross terms; it is not itself a population. Finite 1D calculation.</p>
      <SpatialWellAsymmetricReturnLab bridge={bridge} phase={result}
        phaseSummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the coherent return study above, then calculate three phase paths.</p>}
  </section>;
}
