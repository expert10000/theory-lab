import { useEffect, useState } from "react";
import { spatialWellControlAtlasRequest, type AtlasFamily, type SpatialWellControlAtlasBridge,
  type SpatialWellControlAtlasResult, type SpatialWellControlAtlasSummary } from "../../../packages/contracts/spatial-well-control-atlas";
import type { SpatialWellHoldDetuningResult,
  SpatialWellHoldDetuningSummary } from "../../../packages/contracts/spatial-well-hold-detuning";
import type { SpatialWellShortlistRobustnessBridge } from "../../../packages/contracts/spatial-well-shortlist-robustness";
import type { SpatialWellTimingSensitivityBridge } from "../../../packages/contracts/spatial-well-timing-sensitivity";
import type { SpatialWellRobustSelectionBridge } from "../../../packages/contracts/spatial-well-robust-selection";
import { SpatialWellShortlistRobustnessLab } from "./SpatialWellShortlistRobustnessLab";

const fmt = (value: number) => value.toFixed(3);
const colors: Record<AtlasFamily, string> = { shaped: "#79d9c1", asymmetric: "#efb578", "hold-detuning": "#b29cf2" };
export function SpatialWellControlAtlasLab({ bridge, hold, holdSummary }: {
  bridge: SpatialWellControlAtlasBridge & SpatialWellShortlistRobustnessBridge & SpatialWellTimingSensitivityBridge & SpatialWellRobustSelectionBridge; hold: SpatialWellHoldDetuningResult;
  holdSummary?: SpatialWellHoldDetuningSummary;
}) {
  const [runs, setRuns] = useState<SpatialWellControlAtlasSummary[]>([]);
  const [result, setResult] = useState<SpatialWellControlAtlasResult | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0), [filter, setFilter] = useState<"all" | "front" | "shortlist">("front");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setResult(null);
    void bridge.listSpatialWellControlAtlasRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === hold.runId &&
        row.sourceResultSha256 === holdSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellControlAtlasRun(matches[0].runId);
        if (active) { setResult(saved); setSelectedIndex(saved.shortlistIndices[0]); } }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, hold.runId, holdSummary?.resultSha256]);
  async function run() {
    if (!holdSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellControlAtlas(spatialWellControlAtlasRequest(
        hold.runId, holdSummary.resultSha256));
      setResult(saved); setSelectedIndex(saved.shortlistIndices[0]);
      setRuns((await bridge.listSpatialWellControlAtlasRuns()).filter(row =>
        row.sourceRunId === hold.runId && row.sourceResultSha256 === holdSummary.resultSha256));
      setMessage(`Saved 243 controls and ${saved.nondominatedIndices.length} nondominated choices.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openMath3D() {
    const summary = runs.find(row => row.runId === result?.runId);
    if (!summary) return;
    setBusy(true); setMessage("");
    try {
      const location = await bridge.openSpatialWellControlAtlasInMath3D(summary.runId,
        selectedIndex, summary.resultSha256);
      setMessage(location ? "Opened the verified control replay in Math3D." : "Math3D launch canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const selected = result?.candidates[selectedIndex],
    shown = result?.candidates.filter(item => filter === "all" ||
      filter === "front" && item.nondominated || filter === "shortlist" &&
      result.shortlistIndices.includes(item.index)) ?? [],
    maxDuration = result ? Math.max(...result.candidates.map(item => item.duration)) : 1;
  return <section className="swatlas-lab" data-testid="spatial-well-control-atlas-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · CONTROL TRADEOFFS · FINITE 1D CALCULATION</p>
      <h3>Which returns trade speed for fidelity?</h3>
      <p>Compare saved shaped, asymmetric, and hold-detuning controls across four objectives. The outlined points are nondominated.</p></div>
      <strong>243 controls · four objectives</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-control-atlas-run"
      disabled={busy || !holdSummary} onClick={() => void run()}>{busy ? "Calculating…" : "Build and save control atlas"}</button>
      <label>Saved atlas <select aria-label="Saved control atlas" value={result?.runId ?? ""} disabled={busy}
        onChange={event => { setBusy(true); void bridge.getSpatialWellControlAtlasRun(event.target.value)
          .then(saved => { setResult(saved); setSelectedIndex(saved.shortlistIndices[0]); })
          .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(item => <option key={item.runId} value={item.runId}>{item.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {result && selected ? <>
      <div className="swrobust-summary"><div><small>CANDIDATES</small><strong>243</strong></div>
        <div><small>NONDOMINATED</small><strong>{result.summary.nondominatedCount}</strong></div>
        <div><small>MAX FIDELITY</small><strong>{fmt(result.summary.maxFidelity)}</strong></div>
        <div><small>SHORTEST DURATION</small><strong>{fmt(result.summary.minDuration)}</strong></div></div>
      <div className="swatlas-filters" role="group" aria-label="Atlas point filter">
        {(["all", "front", "shortlist"] as const).map(item => <button key={item} type="button"
          aria-pressed={filter === item} onClick={() => setFilter(item)}>{item === "front" ? "Nondominated" : item === "shortlist" ? "Six-pulse shortlist" : "All 243"}</button>)}
      </div>
      <div className="swd-visuals"><div className="swd-chart"><div className="swd-title"><strong>Duration versus coherent return</strong><span>circle size = P(L) · outline = nondominated</span></div>
        <div className="swml-legend"><span style={{color:colors.shaped}}>● shaped</span><span style={{color:colors.asymmetric}}>● asymmetric</span><span style={{color:colors["hold-detuning"]}}>● hold detuning</span></div>
        <svg viewBox="0 0 620 280" role="img" aria-label="Control fidelity against total duration">
          <line x1="48" x2="575" y1="235" y2="235" stroke="#58707a"/>
          <line x1="48" x2="48" y1="25" y2="235" stroke="#58707a"/>
          <text x="45" y="260">0</text><text x="513" y="260">duration</text><text x="12" y="35">F</text>
          {shown.map(item => <circle key={item.index} role="button" tabIndex={0}
            aria-label={`Control ${item.index}, ${item.family}, fidelity ${fmt(item.fidelity)}`}
            cx={48 + 527 * item.duration / maxDuration} cy={235 - 205 * item.fidelity}
            r={3 + 4 * item.leftProbability} fill={colors[item.family]}
            fillOpacity={.35 + .6 * (1 - item.outsideLowPair)}
            stroke={item.index === selectedIndex ? "#fff" : item.nondominated ? "#e5f4ed" : "none"}
            strokeWidth={item.index === selectedIndex ? 2.5 : 1}
            onClick={() => setSelectedIndex(item.index)}
            onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedIndex(item.index); } }}
            style={{cursor:"pointer"}}><title>{`#${item.index} ${item.family}: F ${fmt(item.fidelity)}, P(L) ${fmt(item.leftProbability)}, leakage ${fmt(item.outsideLowPair)}, time ${fmt(item.duration)}`}</title></circle>)}
        </svg></div>
        <div className="swd-chart"><div className="swd-title"><strong>Selected control #{selected.index}</strong><span>{selected.family} · {selected.shape}</span></div>
          <div className="swd-readouts"><div><span>Return fidelity</span><strong>{fmt(selected.fidelity)}</strong></div>
            <div><span>Left probability</span><strong>{fmt(selected.leftProbability)}</strong></div>
            <div><span>Outside low pair</span><strong>{fmt(selected.outsideLowPair)}</strong></div>
            <div><span>Total duration</span><strong>{fmt(selected.duration)}</strong></div>
            <div><span>Forward / return TΔ₀</span><strong>{selected.forwardFactor} / {selected.returnFactor}</strong></div>
            <div><span>Hold detuning / phase step</span><strong>{fmt(selected.holdDetuning)} / {selected.holdIndex + 1} of 9</strong></div></div>
          <p className="swatlas-note">{selected.nondominated ? "Nondominated across these 243 saved controls." : "Dominated by at least one saved control."} No single objective declares a universal best pulse.</p>
          <button type="button" disabled={busy} onClick={() => void openMath3D()}>Replay selected control in Math3D ↗</button>
        </div></div>
      <div className="swatlas-shortlist"><strong>Predeclared six-pulse shortlist</strong><div>{result.shortlistIndices.map(index => {
        const item = result.candidates[index];
        return <button key={index} type="button" aria-pressed={selectedIndex === index}
          onClick={() => { setSelectedIndex(index); setFilter("shortlist"); }}>
          <small>#{index} · {item.family}</small><b>F {fmt(item.fidelity)}</b><span>t {fmt(item.duration)} · leak {fmt(item.outsideLowPair)}</span>
        </button>;
      })}</div></div>
      <p className="swd-foot">The atlas reads three verified source runs and replays a chosen schedule before Math3D export. Nondominance uses fidelity and P(L) upward, leakage and duration downward, with earlier-index tie breaking. The six controls are selected from nominal results only, before offset tests. Finite 1D calculation.</p>
      <SpatialWellShortlistRobustnessLab bridge={bridge} atlas={result}
        atlasSummary={runs.find(row => row.runId === result.runId)}/>
    </> : <p className="swd-empty">Save the hold-detuning study above, then build the source-bound atlas.</p>}
  </section>;
}
