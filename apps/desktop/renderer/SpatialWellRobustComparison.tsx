import { useState } from "react";
import type { SpatialWellRobustSelectionBridge, SpatialWellRobustSelectionResult,
  SpatialWellRobustSelectionSummary } from "../../../packages/contracts/spatial-well-robust-selection";

const fmt = (value: number) => value.toFixed(3);
export function SpatialWellRobustComparison({ bridge, result, summary }: {
  bridge: SpatialWellRobustSelectionBridge; result: SpatialWellRobustSelectionResult;
  summary?: SpatialWellRobustSelectionSummary;
}) {
  const [sample, setSample] = useState(0), [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const paths = result.evaluations.filter(item => item.label === "selected" || item.label === "previous-winner"),
    maxDensity = Math.max(...paths.flatMap(path => path.frames.flatMap(frame => frame.density))),
    frameAt = (frames: typeof paths[number]["frames"], position: number) =>
      frames[Math.round(position * (frames.length - 1) / 10)],
    line = (values: number[], max: number) => values.map((value, i) =>
      `${i ? "L" : "M"}${35 + 550 * i / (values.length - 1)},${150 - 118 * value / max}`).join(" ");
  async function transfer(kind: "open" | "export") {
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = kind === "open" ?
        await bridge.openSpatialWellRobustComparisonInMath3D(result.runId, summary.resultSha256) :
        await bridge.exportSpatialWellRobustComparison(result.runId, summary.resultSha256);
      setMessage(location ? `${kind === "open" ? "Opened" : "Exported"} verified comparison: ${location}` : "Canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  return <section className="swcompare" data-testid="spatial-well-robust-comparison">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · SYNCHRONIZED COMPARISON · FINITE 1D CALCULATION</p>
      <h3>Watch the two pulse paths together</h3>
      <p>Same held-out midpoint offset and one density scale. Frames align by protocol progress; physical times are shown separately.</p></div>
      <strong>11 shared progress samples</strong></header>
    <div className="swd-controls"><button type="button" disabled={busy || !summary}
      onClick={() => void transfer("open")}>Play comparison in Math3D ↗</button>
      <button type="button" disabled={busy || !summary}
        onClick={() => void transfer("export")}>Export verified study record</button></div>
    <div className="swcompare-paths">{paths.map(path => {
      const frame = frameAt(path.frames, sample), shade = path.label === "selected" ? "#79d9c1" : "#e9b86c";
      return <div key={path.label} className="swd-chart"><div className="swd-title"><strong>{path.label === "selected" ? "Selected control" : "Previous pulse winner"} · #{path.atlasIndex}</strong>
        <span>t={fmt(frame.time)} · δ={fmt(frame.detuning)}</span></div>
        <svg viewBox="0 0 620 180" role="img" aria-label={`${path.label} recorded density`}>
          <line x1="310" x2="310" y1="20" y2="153" stroke="#6b7c87" strokeDasharray="4 5"/>
          <path d={line(frame.density, maxDensity)} fill="none" stroke={shade} strokeWidth="3"/>
          <text x="35" y="173">−5</text><text x="300" y="173">0</text><text x="560" y="173">+5</text>
        </svg><div className="swd-readouts"><div><span>Target fidelity</span><strong>{fmt(frame.targetFidelity)}</strong></div>
          <div><span>Overlap phase</span><strong>{frame.overlapPhase === null ? "undefined" : fmt(frame.overlapPhase)}</strong></div>
          <div><span>P(L)</span><strong>{fmt(frame.leftProbability)}</strong></div></div></div>;
    })}</div>
    <label className="swcompare-scrub">Protocol progress {sample}/10
      <input type="range" aria-label="Comparison protocol progress" min="0" max="10" value={sample}
        onChange={event => setSample(Number(event.target.value))}/></label>
    <div className="swcompare-tracks">{(["targetFidelity", "overlapPhase"] as const).map(metric =>
      <div key={metric} className="swd-chart"><div className="swd-title"><strong>{metric === "targetFidelity" ? "Target fidelity" : "Overlap phase"}</strong>
        <span>{result.selectedAtlasIndex === null ? "previous winner only" : "selected · previous winner"}</span></div>
        <svg viewBox="0 0 620 175" role="img" aria-label={`${metric} tracks`}>
          {paths.map(path => <path key={path.label} d={line(Array.from({ length: 11 }, (_, i) => {
            const value = frameAt(path.frames, i)[metric];
            return metric === "overlapPhase" ? ((value ?? 0) + Math.PI) / (2 * Math.PI) : value ?? 0;
          }), 1)} fill="none" stroke={path.label === "selected" ? "#79d9c1" : "#e9b86c"} strokeWidth="2.5"/>)}
          <line x1={35 + sample * 55} x2={35 + sample * 55} y1="28" y2="150" stroke="#d5e0e6" strokeDasharray="3 4"/>
        </svg></div>)}</div>
    {message && <p className="swd-message" role="status">{message}</p>}
    <p className="swd-foot">Saved samples are read-only and source linked{summary ?
      ` · result ${summary.resultSha256.slice(0, 12)}… · timing ${result.source.timingResultSha256.slice(0, 12)}…` : ""}.
      A phase is undefined where the target overlap vanishes. No measured-device claim.</p>
  </section>;
}
