import { useEffect, useState } from "react";
import type { SpatialWellInterferenceMapResult } from "../../../packages/contracts/spatial-well-interference-map";
import type { SpatialWellMultilevelResult, SpatialWellMultilevelSummary } from "../../../packages/contracts/spatial-well-multilevel";
import { spatialWellMovingBasisRequest, type SpatialWellMovingBasisBridge,
  type SpatialWellMovingBasisResult, type SpatialWellMovingBasisSummary } from "../../../packages/contracts/spatial-well-moving-basis";
import type { SpatialWellPathwaysBridge } from "../../../packages/contracts/spatial-well-pathways";
import { SpatialWellPathwaysLab } from "./SpatialWellPathwaysLab";

const fmt = (value: number, digits = 3) => value.toFixed(digits);
const line = (values: number[], x: (i: number) => number, y: (v: number) => number) =>
  values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(value).toFixed(2)}`).join(" ");

export function SpatialWellMovingBasisLab({ bridge, fixed, fixedSummary, map, rateIndex, frameIndex }: {
  bridge: SpatialWellMovingBasisBridge & SpatialWellPathwaysBridge; fixed: SpatialWellMultilevelResult;
  fixedSummary?: SpatialWellMultilevelSummary; map: SpatialWellInterferenceMapResult;
  rateIndex: number; frameIndex: number }) {
  const [runs, setRuns] = useState<SpatialWellMovingBasisSummary[]>([]);
  const [result, setResult] = useState<SpatialWellMovingBasisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellMovingBasisRuns().then(async rows => {
      if (!active) return;
      const matching = rows.filter(row => row.sourceRunId === fixed.runId &&
        row.sourceResultSha256 === fixedSummary?.resultSha256);
      setRuns(matching);
      if (matching[0]) { const saved = await bridge.getSpatialWellMovingBasisRun(matching[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, fixed.runId, fixedSummary?.resultSha256]);
  async function run() {
    if (!fixedSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellMovingBasis(spatialWellMovingBasisRequest(
        fixed.runId, fixedSummary.resultSha256));
      setResult(saved);
      setRuns((await bridge.listSpatialWellMovingBasisRuns()).filter(row =>
        row.sourceRunId === fixed.runId && row.sourceResultSha256 === fixedSummary.resultSha256));
      setMessage("Saved 27 moving-basis comparisons and three checked mode paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setMessage("");
    try { setResult(await bridge.getSpatialWellMovingBasisRun(runId)); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const directory = await bridge.openSpatialWellMovingBasisInMath3D(summary.runId,
        rateIndex, summary.resultSha256);
      setMessage(directory ? "Opened the verified moving modes in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const row = result?.rows[rateIndex], path = row?.path,
    frame = path?.frames[Math.min(frameIndex, 20)], grid = map.rows[rateIndex]?.cells[4].frames[Math.min(frameIndex, 20)];
  const x9 = (i: number) => 38 + i * 535 / 8, xSpace = (i: number) => 38 + i * 535 / 240;
  const yProbability = (value: number) => 147 - value * 119;
  const densityMax = path ? Math.max(...path.frames.flatMap(item => [
    ...item.movingDensity, ...item.groundModeDensity, ...item.excitedModeDensity]),
    ...map.rows[rateIndex].cells[4].frames.flatMap(item => item.density)) : 1;
  const yDensity = (value: number) => 160 - value / densityMax * 125;
  return <section className="swmb-lab" data-testid="spatial-well-moving-basis-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · §§51.5, 58.5–58.7 · FINITE 1D CALCULATION</p>
      <h3>Follow the changing low pair</h3>
      <p>The lowest two spatial modes move with detuning. Their derivative coupling drives transitions during each passage.</p></div>
      <strong>27 return points · 3 mode paths</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-moving-basis-run" disabled={busy || !fixedSummary}
      onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save moving low pair"}</button>
      <label>Saved moving-basis run <select aria-label="Saved moving-basis benchmark" value={result?.runId ?? ""} disabled={busy}
        onChange={event => void open(event.target.value)}><option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {row && path && frame && grid ? <>
      <div className="swd-frame"><button type="button" disabled={busy} onClick={() => void openMath3D()}>Play changing modes in Math3D ↗</button>
        <span>TΔ₀ = {row.factor} · π hold · 21 saved frames, 11 displayed in Math3D</span></div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Return fringe · nine holds</strong><span>final P(x &lt; 0)</span></div>
        <div className="swml-legend"><span style={{color:"#79d9c1"}}>● full grid</span>
          <span style={{color:"#a4b9c9"}}>● old 2×2</span>
          <span style={{color:"#efb578"}}>● fixed 2</span>
          <span style={{color:"#b29cf2"}}>● fixed 4</span>
          <span style={{color:"#81c9fa"}}>● fixed 6</span>
          <span style={{color:"#f2d578"}}>● moving 2</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Full-grid, fixed-basis, and moving-basis return fringes">
          <line x1="38" x2="573" y1="147" y2="147" stroke="#58707a"/>
          {([
            [row.points.map(point => point.legacyTwoStateLeftProbability), "#a4b9c9", "4 3", 1.5],
            [row.points.map(point => point.fixedLeftProbability[2]), "#efb578", "", 1.3],
            [row.points.map(point => point.fixedLeftProbability[4]), "#b29cf2", "", 1.3],
            [row.points.map(point => point.fixedLeftProbability[6]), "#81c9fa", "", 1.3],
            [row.points.map(point => point.fullGridLeftProbability), "#79d9c1", "", 3],
            [row.points.map(point => point.movingLeftProbability), "#f2d578", "", 3],
          ] as [number[], string, string, number][]).map(([values, color, dash, width], i) =>
            <path key={i} d={line(values, x9, yProbability)} fill="none" stroke={color}
              strokeWidth={width} strokeDasharray={dash || undefined}/>)}
          <text x="38" y="174">0</text><text x="288" y="174">π</text><text x="552" y="174">2π</text>
        </svg><div className="swd-readouts"><div><span>π hold · grid / moving / old 2×2</span>
          <strong>{fmt(row.points[4].fullGridLeftProbability)} / {fmt(row.points[4].movingLeftProbability)} / {fmt(row.points[4].legacyTwoStateLeftProbability)}</strong></div>
          <div><span>π hold · moving error / fixed 6 error</span><strong>{fmt(row.points[4].movingAbsoluteError)} / {fmt(Math.abs(
            row.points[4].fixedLeftProbability[6]-row.points[4].fullGridLeftProbability))}</strong></div>
          <div><span>Hold phase · grid / moving</span><strong>{fmt(row.points[4].fullGridPhaseAdvance)} / {fmt(row.points[4].movingPhaseAdvance)} rad</strong></div>
          <div><span>Wrapped phase difference / final outside pair</span><strong>{fmt(row.points[4].wrappedPhaseDifference)} rad / {fmt(row.points[4].finalOutsideInstantaneousPair)}</strong></div></div></div>
        <div className="swd-chart"><div className="swd-title"><strong>Instantaneous modes and densities</strong><span>{frame.stage} · δ = {fmt(frame.detuning, 2)} · frame {frameIndex+1}/21</span></div>
          <div className="swml-legend"><span style={{color:"#79d9c1"}}>● full grid</span>
            <span style={{color:"#f2d578"}}>● moving pair</span>
            <span style={{color:"#b29cf2"}}>● ground mode</span>
            <span style={{color:"#efb578"}}>● excited mode</span></div>
          <svg viewBox="0 0 620 190" role="img" aria-label="Changing spatial modes and current full-grid and moving-basis densities">
            <line x1="305.5" x2="305.5" y1="22" y2="161" stroke="#6b7c87" strokeDasharray="4 5"/>
            {([
              [grid.density, "#79d9c1", 3], [frame.movingDensity, "#f2d578", 2.5],
              [frame.groundModeDensity, "#b29cf2", 1.5], [frame.excitedModeDensity, "#efb578", 1.5],
            ] as [number[],string,number][]).map(([values,color,width],i) =>
              <path key={i} d={line(values, xSpace, yDensity)} fill="none" stroke={color} strokeWidth={width}/>)}
            <text x="38" y="184">−5</text><text x="300" y="184">0</text><text x="552" y="184">+5</text>
          </svg><div className="swd-readouts"><div><span>Moving ground / excited weight</span><strong>{fmt(frame.groundWeight)} / {fmt(frame.excitedWeight)}</strong></div>
            <div><span>P(L) · full grid / moving</span><strong>{fmt(grid.leftProbability)} / {fmt(frame.leftProbability)}</strong></div></div></div></div>
      <div className="swd-checks"><span>Model norm ≤ {path.maxNormError.toExponential(2)}</span>
        <span>Δt vs Δt/2 P(L) ≤ {path.maxHalvedStepLeftDifference.toExponential(2)}</span>
        <span>241 vs 481 grid P(L) ≤ {path.maxGridLeftDifference.toExponential(2)}</span>
        <span>Basis-sign replay P(L) ≤ {path.maxGaugeLeftDifference.toExponential(2)}</span>
        <span>Maximum |basis coupling| {fmt(path.maxConnectionMagnitude)}</span></div>
      <p className="swd-foot">The moving pair uses instantaneous spatial eigenstates and their derivative coupling; changing basis signs does not change the probabilities. It keeps two modes, so higher-level transitions remain outside this approximation. Math3D plays every other saved frame to stay within the scene dataset bound. Finite 1D calculation; no measured-device claim.</p>
      <SpatialWellPathwaysLab bridge={bridge} moving={result!} movingSummary={runs.find(item => item.runId === result?.runId)}
        map={map} rateIndex={rateIndex} frameIndex={frameIndex}/>
    </> : <p className="swd-empty">Save the fixed-basis benchmark above, then calculate its moving low-pair comparison.</p>}
  </section>;
}
