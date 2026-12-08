import { useEffect, useState } from "react";
import { spatialWellReturnFidelityRequest, type SpatialWellReturnFidelityBridge,
  type SpatialWellReturnFidelityResult, type SpatialWellReturnFidelitySummary } from "../../../packages/contracts/spatial-well-return-fidelity";
import type { SpatialWellPulseRobustnessResult,
  SpatialWellPulseRobustnessSummary } from "../../../packages/contracts/spatial-well-pulse-robustness";
import type { SpatialWellReturnPhaseBridge } from "../../../packages/contracts/spatial-well-return-phase";
import type { SpatialWellAsymmetricReturnBridge } from "../../../packages/contracts/spatial-well-asymmetric-return";
import type { SpatialWellHoldDetuningBridge } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellControlAtlasBridge } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellReturnPhaseLab } from "./SpatialWellReturnPhaseLab";

const fmt = (value: number) => value.toFixed(3);
const colors = ["#79d9c1", "#efb578", "#b29cf2"];
export function SpatialWellReturnFidelityLab({ bridge, robustness, robustnessSummary }: {
  bridge: SpatialWellReturnFidelityBridge & SpatialWellReturnPhaseBridge & SpatialWellAsymmetricReturnBridge & SpatialWellHoldDetuningBridge & SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; robustness: SpatialWellPulseRobustnessResult;
  robustnessSummary?: SpatialWellPulseRobustnessSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellReturnFidelitySummary[]>([]);
  const [result, setResult] = useState<SpatialWellReturnFidelityResult | null>(null);
  const [candidateIndex, setCandidateIndex] = useState(0);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellReturnFidelityRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === robustness.runId &&
        row.sourceResultSha256 === robustnessSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellReturnFidelityRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, robustness.runId, robustnessSummary?.resultSha256]);
  async function run() {
    if (!robustnessSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellReturnFidelity(spatialWellReturnFidelityRequest(
        robustness.runId, robustnessSummary.resultSha256));
      setResult(saved); setCandidateIndex(0);
      setRuns((await bridge.listSpatialWellReturnFidelityRuns()).filter(row =>
        row.sourceRunId === robustness.runId && row.sourceResultSha256 === robustnessSummary.resultSha256));
      setMessage("Saved 81 coherent returns and nine offset cells.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.candidates[candidateIndex];
  const shapeLabels = ["linear", "cosine", "smoothstep"];
  return <section className="swfidelity-lab" data-testid="spatial-well-return-fidelity-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · COHERENT RETURN · FINITE 1D CALCULATION</p>
      <h3>Did the wavefunction return?</h3>
      <p>Left-side probability can be high while the state differs from the initial ground state. Compare both for every saved schedule.</p></div>
      <strong>81 controls · 9 offsets</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-return-fidelity-run" disabled={busy || !robustnessSummary}
      onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save coherent return"}</button>
      <label>Saved fidelity <select aria-label="Saved coherent return" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellReturnFidelityRun(event.target.value)
          .then(saved => { setResult(saved); setCandidateIndex(0); })
          .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && selected ? <><div className="swrobust-summary"><div><small>CURRENT WINNER F</small><strong>{fmt(result.summary.winnerReturnFidelity)}</strong></div>
      <div><small>BEST F IN 81</small><strong>{fmt(result.summary.bestReturnFidelity)}</strong></div>
      <div><small>WORST RE-PREPARED F</small><strong>{fmt(result.summary.worstRepreparedFidelity)}</strong></div>
      <div><small>WORST FIXED F</small><strong>{fmt(result.summary.worstFixedFidelity)}</strong></div></div>
      <div className="swfidelity-layout"><div className="swd-chart"><div className="swd-title"><strong>Position versus coherent return</strong><span>select a control</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Left probability versus returned ground-state fidelity for 81 controls">
          <line x1="48" x2="575" y1="232" y2="232" stroke="#58707a"/><line x1="48" x2="48" y1="22" y2="232" stroke="#58707a"/>
          <line x1="48" x2="575" y1="22" y2="232" stroke="#58707a" strokeDasharray="4 5" opacity=".55"/>
          <text x="38" y="257">0</text><text x="564" y="257">1</text><text x="8" y="27">1</text>
          <text x="228" y="274">P(x&lt;0)</text><text x="55" y="44">F</text>
          {result.candidates.map((item, index) => <circle key={index} cx={48 + 527 * item.leftProbability}
            cy={232 - 210 * item.returnFidelity} r={index === candidateIndex ? 7 : index === 0 ? 5 : 3.2}
            fill={colors[item.shapeIndex]} stroke={index === candidateIndex ? "#fff" : "none"}
            strokeWidth="2" opacity={index === candidateIndex ? 1 : .72}
            onClick={() => setCandidateIndex(index)} onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setCandidateIndex(index); }
            }} tabIndex={0} role="button" aria-label={`Select ${shapeLabels[item.shapeIndex]} rate ${item.rateIndex + 1} hold ${item.holdIndex + 1}`}
            style={{cursor:"pointer"}}>
            <title>{`${shapeLabels[item.shapeIndex]} · rate ${item.rateIndex + 1} · hold ${item.holdIndex + 1}: P(L)=${fmt(item.leftProbability)}, F=${fmt(item.returnFidelity)}`}</title>
          </circle>)}</svg>
        <div className="swml-legend">{shapeLabels.map((label, i) => <span key={label} style={{color:colors[i]}}>● {label}</span>)}</div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Selected schedule</strong><span>{shapeLabels[selected.shapeIndex]} · rate {selected.rateIndex + 1} · hold {selected.holdIndex + 1}</span></div>
          <div className="swd-readouts"><div><span>Physical left probability</span><strong>{fmt(selected.leftProbability)}</strong></div>
            <div><span>Initial-ground return fidelity</span><strong>{fmt(selected.returnFidelity)}</strong></div>
            <div><span>Outside returned low pair</span><strong>{fmt(selected.outsideLowPair)}</strong></div>
            <div><span>Total duration</span><strong>{fmt(selected.duration)}</strong></div></div>
          <p>Choose a point in the scatter plot to inspect a different shaped pulse. The outlined point is selected; the larger point is the earlier left-probability winner.</p>
          <button type="button" onClick={() => setCandidateIndex(result.summary.bestFidelityIndex)}>Select highest-fidelity control</button>
          <button type="button" onClick={() => setCandidateIndex(0)}>Select previous winner</button></div></div>
      <div className="swfidelity-offsets"><strong>Same winning pulse · nine offsets</strong><div>{result.offsets.map((cell, i) => <div key={i}>
        <small>Δa {cell.barrierOffset >= 0 ? "+" : ""}{cell.barrierOffset.toFixed(2)} · Δδ {cell.detuningOffset >= 0 ? "+" : ""}{cell.detuningOffset.toFixed(2)}</small>
        <b>{fmt(cell.repreparedReturnFidelity)}</b><span>re-prepared F · fixed {fmt(cell.fixedReturnFidelity)}</span></div>)}</div></div>
      <div className="swd-checks"><span>Source replay ≤ {result.summary.maxSourceReplayDifference.toExponential(2)}</span>
        <span>Norm ≤ {result.summary.maxNormError.toExponential(2)}</span>
        <span>Energy–work ≤ {result.summary.maxWorkResidual.toExponential(2)}</span></div>
      <p className="swd-foot">F = |〈initial state|final state〉|² is global-phase invariant. The re-prepared target is each perturbed ground state; the fixed target is the original nominal ground state. This is a finite 1D calculation, not measured return fidelity.</p>
      <SpatialWellReturnPhaseLab bridge={bridge} fidelity={result}
        fidelitySummary={runs.find(item => item.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the sensitivity study above, then calculate coherent return.</p>}
  </section>;
}
