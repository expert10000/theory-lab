import { useEffect, useState } from "react";
import { spatialWellPathwaysRequest, type SpatialWellPathwaysBridge,
  type SpatialWellPathwaysResult, type SpatialWellPathwaysSummary } from "../../../packages/contracts/spatial-well-pathways";
import type { SpatialWellMovingBasisResult, SpatialWellMovingBasisSummary } from "../../../packages/contracts/spatial-well-moving-basis";
import type { SpatialWellInterferenceMapResult } from "../../../packages/contracts/spatial-well-interference-map";

const fmt = (value: number) => value.toFixed(3);
export function SpatialWellPathwaysLab({ bridge, moving, movingSummary, map, rateIndex, frameIndex }: {
  bridge: SpatialWellPathwaysBridge; moving: SpatialWellMovingBasisResult;
  movingSummary?: SpatialWellMovingBasisSummary; map: SpatialWellInterferenceMapResult;
  rateIndex: number; frameIndex: number;
}) {
  const [runs, setRuns] = useState<SpatialWellPathwaysSummary[]>([]);
  const [result, setResult] = useState<SpatialWellPathwaysResult | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellPathwaysRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === moving.runId &&
        row.sourceResultSha256 === movingSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellPathwaysRun(matches[0].runId);
        if (active) setResult(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, moving.runId, movingSummary?.resultSha256]);
  async function run() {
    if (!movingSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellPathways(spatialWellPathwaysRequest(moving.runId,
        movingSummary.resultSha256));
      setResult(saved);
      setRuns((await bridge.listSpatialWellPathwaysRuns()).filter(row =>
        row.sourceRunId === moving.runId && row.sourceResultSha256 === movingSummary.resultSha256));
      setMessage("Saved 27 coherent return decompositions and three 21-frame paths.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(item => item.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellPathwaysInMath3D(summary.runId, rateIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified pathway scene in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const row = result?.rows[rateIndex], path = row?.path,
    frame = path?.frames[Math.min(frameIndex, 20)];
  const series = row ? [
    { key: "leftProbability" as const, label: "Full grid", color: "#79d9c1" },
    { key: "diagonalLow" as const, label: "Low diagonal", color: "#f2d578" },
    { key: "lowPairInterference" as const, label: "Low-pair coherence", color: "#b29cf2" },
    { key: "lowHigherInterference" as const, label: "Low–higher coherence", color: "#efb578" },
    { key: "sixModeResidual" as const, label: "Six-mode residual", color: "#81c9fa" },
  ] : [];
  const scale = path ? Math.max(1, ...path.frames.flatMap(item =>
    series.map(entry => Math.abs(item[entry.key])))) : 1;
  const line = (values: number[]) => values.map((value, i) =>
    `${i ? "L" : "M"}${38 + i * 535 / 20},${88 - value * 66 / scale}`).join(" ");
  return <section className="swpath-lab" data-testid="spatial-well-pathways-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · COHERENT PATH ACCOUNTING · FINITE 1D CALCULATION</p>
      <h3>Which amplitudes make the return fringe?</h3>
      <p>Project the full-grid wavefunction onto six fixed modes and reconstruct left probability from populations and coherent cross terms.</p></div>
      <strong>27 outcomes · 3 recorded paths</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-pathways-run" disabled={busy || !movingSummary}
      onClick={() => void run()}>{busy ? "Calculating…" : "Calculate and save pathways"}</button>
      <label>Saved pathway run <select aria-label="Saved pathway run" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellPathwaysRun(event.target.value)
          .then(setResult).catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {row && path && frame ? <><div className="swd-frame"><button type="button" disabled={busy}
      onClick={() => void openMath3D()}>Play pathways in Math3D ↗</button>
      <span>TΔ₀ = {row.factor} · π hold · frame {Math.min(frameIndex, 20) + 1}/21</span></div>
      <div className="swd-chart"><div className="swd-title"><strong>Signed contributions through the return path</strong>
        <span>Full-grid P(L) and fixed-basis projector terms</span></div>
        <div className="swml-legend">{series.map(item => <span key={item.key} style={{ color: item.color }}>● {item.label}</span>)}</div>
        <svg viewBox="0 0 620 180" role="img" aria-label="Signed coherent pathways through the π-hold return">
          <line x1="38" x2="573" y1="88" y2="88" stroke="#58707a" strokeDasharray="4 4"/>
          {series.map(item => <path key={item.key} d={line(path.frames.map(point => point[item.key]))}
            fill="none" stroke={item.color} strokeWidth={item.key === "leftProbability" ? 3 : 2}/>)}
          <text x="38" y="170">start</text><text x="235" y="170">hold</text><text x="518" y="170">return</text>
        </svg><div className="swd-readouts">
          <div><span>Full-grid left / six-mode weight</span><strong>{fmt(frame.leftProbability)} / {fmt(frame.sixModeWeight)}</strong></div>
          <div><span>Low diagonal / low-pair interference</span><strong>{fmt(frame.diagonalLow)} / {fmt(frame.lowPairInterference)}</strong></div>
          <div><span>Low–higher / higher-pair interference</span><strong>{fmt(frame.lowHigherInterference)} / {fmt(frame.higherPairInterference)}</strong></div>
          <div><span>Higher diagonal / six-mode residual</span><strong>{fmt(frame.diagonalHigher)} / {fmt(frame.sixModeResidual)}</strong></div>
        </div></div>
      <div className="swd-checks"><span>Density replay ≤ {path.maxReplayDifference.toExponential(2)}</span>
        <span>Projector reconstruction ≤ {path.maxReconstructionError.toExponential(2)}</span>
        <span>Basis-sign invariance ≤ {path.maxGaugeDifference.toExponential(2)}</span></div>
      <p className="swd-foot">The signed interference terms can be negative. The residual is the difference between the full-grid left probability and the six-mode projection; it includes omitted amplitudes and cross terms. Relative phases use the signed fixed basis and are undefined for negligible weights. Finite 1D calculation; no measured-device claim.</p>
    </> : <p className="swd-empty">Save the moving-basis benchmark above, then calculate its full-grid pathway accounting.</p>}
  </section>;
}
