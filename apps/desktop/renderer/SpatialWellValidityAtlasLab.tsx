import { useEffect, useState } from "react";
import { spatialWellValidityAtlasRequest, type SpatialWellValidityAtlasBridge,
  type SpatialWellValidityAtlasResult, type SpatialWellValidityAtlasSummary } from "../../../packages/contracts/spatial-well-validity-atlas";
import type { SpatialWellInterferenceMapResult,
  SpatialWellInterferenceMapSummary } from "../../../packages/contracts/spatial-well-interference-map";

const fmt = (value: number) => value.toFixed(3);
export function SpatialWellValidityAtlasLab({ bridge, map, mapSummary, rateIndex, frameIndex }: {
  bridge: SpatialWellValidityAtlasBridge; map: SpatialWellInterferenceMapResult;
  mapSummary?: SpatialWellInterferenceMapSummary; rateIndex: number; frameIndex: number;
}) {
  const [runs, setRuns] = useState<SpatialWellValidityAtlasSummary[]>([]);
  const [result, setResult] = useState<SpatialWellValidityAtlasResult | null>(null);
  const [barrierIndex, setBarrierIndex] = useState(1);
  const [selectedRateIndex, setSelectedRateIndex] = useState(rateIndex);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => setSelectedRateIndex(rateIndex), [rateIndex]);
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellValidityAtlasRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === map.runId &&
        row.sourceResultSha256 === mapSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellValidityAtlasRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, map.runId, mapSummary?.resultSha256]);
  async function run() {
    if (!mapSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellValidityAtlas(spatialWellValidityAtlasRequest(
        map.runId, mapSummary.resultSha256));
      setResult(saved);
      setRuns((await bridge.listSpatialWellValidityAtlasRuns()).filter(row =>
        row.sourceRunId === map.runId && row.sourceResultSha256 === mapSummary.resultSha256));
      setMessage("Saved 108 barrier–rate–hold comparisons with grid, box, and timestep checks.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(item => item.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellValidityAtlasInMath3D(summary.runId,
        barrierIndex, selectedRateIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified atlas scene in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.rows[barrierIndex], row = selected?.rates[selectedRateIndex];
  const line = (values: number[]) => values.map((value, i) =>
    `${i ? "L" : "M"}${38 + i * 535 / 8},${148 - value * 119}`).join(" ");
  const maxError = result ? Math.max(...result.rows.flatMap(barrier =>
    barrier.rates.flatMap(rate => rate.points.map(point => point.twoStateAbsoluteError))), .001) : 1;
  const frame = row?.piHoldFrames[Math.min(frameIndex, 20)];
  return <section className="swatlas-lab" data-testid="spatial-well-validity-atlas-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · BARRIER–RATE ATLAS · FINITE 1D CALCULATION</p>
      <h3>Where does the two-state return hold?</h3>
      <p>Four barrier strengths × three passage rates × nine hold phases, each compared with the same finite-time two-state schedule.</p></div>
      <strong>108 checked cells</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-validity-atlas-run"
      disabled={busy || !mapSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save validity atlas"}</button>
      <label>Saved atlas <select aria-label="Saved validity atlas" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellValidityAtlasRun(event.target.value)
          .then(setResult).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && selected && row && frame ? <><div className="swatlas-map" role="group" aria-label="Barrier and rate error atlas">
      {result.rows.map((barrier, bi) => <div key={barrier.stiffness} className="swatlas-row">
        <strong>a = {barrier.stiffness.toFixed(2)}</strong>
        {barrier.rates.map((rate, ri) => <button key={rate.factor} type="button"
          className={bi === barrierIndex && ri === selectedRateIndex ? "selected" : ""}
          onClick={() => { setBarrierIndex(bi); setSelectedRateIndex(ri); }} title={`TΔ₀=${rate.factor}; nine hold errors; select cell for details`}>
          <span>TΔ₀ = {rate.factor}</span><span className="swatlas-cells">{rate.points.map((point, hi) =>
            <i key={hi} style={{ background: `rgba(239,181,120,${.15 + .85 * point.twoStateAbsoluteError / maxError})` }}
              title={`hold ${hi + 1}: error ${fmt(point.twoStateAbsoluteError)}`}/>)}</span>
          <small>max error {fmt(Math.max(...rate.points.map(point => point.twoStateAbsoluteError)))}</small>
        </button>)}</div>)}</div>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Play selected π hold in Math3D ↗</button>
        <span>a = {selected.stiffness.toFixed(2)} · TΔ₀ = {row.factor} · frame {Math.min(frameIndex, 20) + 1}/21</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Return fringe at selected barrier</strong><span>final P(x &lt; 0)</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● full grid</span><span style={{color:"#efb578"}}>● finite-time 2×2</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Full-grid and two-state return fringes at selected barrier">
          <line x1="38" x2="573" y1="148" y2="148" stroke="#58707a"/>
          <path d={line(row.points.map(point => point.fullGridLeftProbability))} fill="none" stroke="#79d9c1" strokeWidth="3"/>
          <path d={line(row.points.map(point => point.twoStateLeftProbability))} fill="none" stroke="#efb578" strokeWidth="2.5"/>
          <text x="38" y="174">0</text><text x="288" y="174">π</text><text x="552" y="174">2π</text>
        </svg><div className="swd-readouts"><div><span>π hold · grid / 2×2 / error</span><strong>{fmt(row.points[4].fullGridLeftProbability)} / {fmt(row.points[4].twoStateLeftProbability)} / {fmt(row.points[4].twoStateAbsoluteError)}</strong></div>
          <div><span>Fringe range · grid / 2×2</span><strong>{fmt(row.fringeRange)} / {fmt(row.twoStateFringeRange)}</strong></div>
          <div><span>Zero-detuning gap / third-level separation</span><strong>{fmt(selected.zeroGap)} / {fmt(selected.thirdLevelSeparation)}</strong></div>
          <div><span>Final outside returned low pair</span><strong>{fmt(row.points[4].finalOutsideLowPair)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Recorded π-hold frame</strong><span>{frame.stage} · δ = {fmt(frame.detuning)}</span></div>
          <div className="swd-readouts"><div><span>P(L) · grid / 2×2</span><strong>{fmt(frame.leftProbability)} / {fmt(frame.twoStateLeftProbability)}</strong></div>
            <div><span>Norm / driven energy–work residual</span><strong>{fmt(frame.norm)} / {(frame.energy - row.piHoldFrames[0].energy - frame.accumulatedWork).toExponential(2)}</strong></div></div>
          <p>Use the shared time scrubber above. Math3D plays all 21 saved potential and density frames for this barrier and rate.</p></div></div>
      <div className="swd-checks"><span>π hold norm ≤ {row.points[4].diagnostics.maxNormError.toExponential(2)}</span>
        <span>Energy–work ≤ {row.points[4].diagnostics.maxWorkResidual.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {row.points[4].diagnostics.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {row.points[4].diagnostics.maxGridLeftDifference.toExponential(2)}</span>
        <span>half-box 5 vs 6 P(L) ≤ {row.points[4].diagnostics.maxBoxLeftDifference.toExponential(2)}</span></div>
      <p className="swd-foot">Color shows absolute final 2×2 error for each hold; choose a barrier and rate to inspect its fringe. Every saved point checks norm, energy–work balance, halved timestep, grid refinement, and a wider box. The two-state curve is finite-time, not an asymptotic Landau–Zener fit. Finite 1D calculation; no measured-device claim.</p>
    </> : <p className="swd-empty">Save the rate–hold map above, then calculate its barrier–rate atlas.</p>}
  </section>;
}
