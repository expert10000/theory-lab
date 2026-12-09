import { useEffect, useState } from "react";
import { spatialWellFinalistFringesRequest, type SpatialWellFinalistFringesResult,
  type SpatialWellFinalistFringesSummary } from "../../../packages/contracts/spatial-well-finalist-fringes";
import { spatialWellFringeFeaturesRequest, type SpatialWellFringeFeaturesResult,
  type SpatialWellFringeFeaturesSummary } from "../../../packages/contracts/spatial-well-fringe-features";
import { spatialWellTransientLevelsRequest, type SpatialWellTransientLevelsResult,
  type SpatialWellTransientLevelsSummary } from "../../../packages/contracts/spatial-well-transient-levels";
import type { SpatialWellRobustSelectionResult,
  SpatialWellRobustSelectionSummary } from "../../../packages/contracts/spatial-well-robust-selection";

const fmt = (value: number) => value.toFixed(3);
const colors = { selected: "#79d9c1", "previous-winner": "#e9b86c" } as const;
const curve = (values: (number | null)[], minimum: number, maximum: number) => values.map((value, i) =>
  value === null ? "" : `${i === 0 || values[i - 1] === null ? "M" : "L"}${42 + i * 530 / (values.length - 1)},${190 - 150 * (value - minimum) / (maximum - minimum)}`)
  .filter(Boolean).join(" ");

export function SpatialWellFinalistFringesLab({ selection, selectionSummary }: {
  selection: SpatialWellRobustSelectionResult; selectionSummary?: SpatialWellRobustSelectionSummary;
}) {
  const bridge = window.quantum;
  const [runs, setRuns] = useState<SpatialWellFinalistFringesSummary[]>([]),
    [fringes, setFringes] = useState<SpatialWellFinalistFringesResult | null>(null),
    [featureRuns, setFeatureRuns] = useState<SpatialWellFringeFeaturesSummary[]>([]),
    [features, setFeatures] = useState<SpatialWellFringeFeaturesResult | null>(null),
    [levelRuns, setLevelRuns] = useState<SpatialWellTransientLevelsSummary[]>([]),
    [levels, setLevels] = useState<SpatialWellTransientLevelsResult | null>(null),
    [cellIndex, setCellIndex] = useState(0), [holdIndex, setHoldIndex] = useState(4),
    [pathIndex, setPathIndex] = useState(0), [pathFrame, setPathFrame] = useState(0),
    [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    setFringes(null); setFeatures(null); setLevels(null);
    void bridge.listSpatialWellFinalistFringesRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === selection.runId &&
        row.sourceResultSha256 === selectionSummary?.resultSha256);
      setRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellFinalistFringesRun(matches[0].runId);
        if (active) setFringes(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, selection.runId, selectionSummary?.resultSha256]);
  const fringeSummary = runs.find(row => row.runId === fringes?.runId);
  useEffect(() => {
    let active = true;
    setFeatures(null);
    if (!fringes || !fringeSummary) return () => { active = false; };
    void bridge.listSpatialWellFringeFeaturesRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === fringes.runId &&
        row.sourceResultSha256 === fringeSummary.resultSha256);
      setFeatureRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellFringeFeaturesRun(matches[0].runId);
        if (active) setFeatures(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, fringes?.runId, fringeSummary?.resultSha256]);
  useEffect(() => {
    let active = true;
    setLevels(null);
    if (!fringes || !fringeSummary) return () => { active = false; };
    void bridge.listSpatialWellTransientLevelsRuns().then(async rows => {
      if (!active) return;
      const matches = rows.filter(row => row.sourceRunId === fringes.runId &&
        row.sourceResultSha256 === fringeSummary.resultSha256);
      setLevelRuns(matches);
      if (matches[0]) { const saved = await bridge.getSpatialWellTransientLevelsRun(matches[0].runId);
        if (active) setLevels(saved); }
    }).catch(error => { if (active) setMessage(String(error)); });
    return () => { active = false; };
  }, [bridge, fringes?.runId, fringeSummary?.resultSha256]);
  const phases = features?.finalists.flatMap(finalist => finalist.cells[cellIndex].points
    .map(point => point.unwrappedPhase).filter((value): value is number => value !== null)) ?? [],
    phaseMinimum = Math.min(-Math.PI, ...phases), phaseMaximum = Math.max(Math.PI, ...phases);
  async function calculateFringes() {
    if (!selectionSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellFinalistFringes(spatialWellFinalistFringesRequest(
        selection.runId, selectionSummary.resultSha256));
      setFringes(saved); setCellIndex(0); setHoldIndex(4);
      setRuns((await bridge.listSpatialWellFinalistFringesRuns()).filter(row =>
        row.sourceRunId === selection.runId && row.sourceResultSha256 === selectionSummary.resultSha256));
      setMessage(`Saved ${saved.summary.endpointCount} full-grid hold-fringe endpoints and ${saved.finalists.length * 3} density paths.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function calculateFeatures() {
    if (!fringes || !fringeSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellFringeFeatures(spatialWellFringeFeaturesRequest(
        fringes.runId, fringeSummary.resultSha256));
      setFeatures(saved);
      setFeatureRuns((await bridge.listSpatialWellFringeFeaturesRuns()).filter(row =>
        row.sourceRunId === fringes.runId && row.sourceResultSha256 === fringeSummary.resultSha256));
      setMessage("Saved contrast, sampled peak width, and sign-invariant interference phase.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function transferPath(kind: "open" | "export") {
    if (!fringes || !fringeSummary) return;
    setBusy(true); setMessage("");
    try {
      const location = kind === "open" ?
        await bridge.openSpatialWellFringePlaybackInMath3D(fringes.runId, fringeSummary.resultSha256, pathIndex) :
        await bridge.exportSpatialWellFringePlayback(fringes.runId, fringeSummary.resultSha256, pathIndex);
      setMessage(location ? `${kind === "open" ? "Opened" : "Exported"} verified fringe playback: ${location}` : "Canceled.");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function calculateLevels() {
    if (!fringes || !fringeSummary) return;
    setBusy(true); setMessage("");
    try {
      const saved = await bridge.runSpatialWellTransientLevels(spatialWellTransientLevelsRequest(
        fringes.runId, fringeSummary.resultSha256));
      setLevels(saved);
      setLevelRuns((await bridge.listSpatialWellTransientLevelsRuns()).filter(row =>
        row.sourceRunId === fringes.runId && row.sourceResultSha256 === fringeSummary.resultSha256));
      setMessage(`Saved instantaneous level weights on ${saved.summary.pathCount} recorded paths.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  return <section className="swfringe-lab" data-testid="spatial-well-finalist-fringes-lab">
    <header className="swml-head"><div><p className="eyebrow">VOLUME VIII · FINALIST HOLD FRINGES · FINITE 1D CALCULATION</p>
      <h3>Is the high return a broad fringe or a narrow peak?</h3>
      <p>Nine declared hold factors around each control, at the nominal well and four held-out midpoint offsets.</p></div>
      <strong>{selection.selectedAtlasIndex === null ? "1 finalist · 45 endpoints" : "2 finalists · 90 endpoints"}</strong></header>
    <div className="swd-controls"><button type="button" data-testid="spatial-finalist-fringes-run"
      disabled={busy || !selectionSummary} onClick={() => void calculateFringes()}>
      {busy ? "Calculating…" : "Calculate and save hold fringes"}</button>
      <label>Saved fringe run <select aria-label="Saved finalist fringe" value={fringes?.runId ?? ""} disabled={busy}
        onChange={event => { if (!event.target.value) return; setBusy(true);
          void bridge.getSpatialWellFinalistFringesRun(event.target.value).then(setFringes)
            .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
        <option value="">{runs.length ? "Choose a run" : "No saved run"}</option>
        {runs.map(row => <option key={row.runId} value={row.runId}>{row.runId.slice(-8)}</option>)}</select></label></div>
    {message && <p className="swd-message" role="status">{message}</p>}
    {fringes && <><div className="swrobust-summary"><div><small>SOURCE REPLAY</small><strong>{fringes.summary.maxSourceReplayDifference.toExponential(2)}</strong></div>
      <div><small>MAX NORM ERROR</small><strong>{fringes.summary.maxNormError.toExponential(2)}</strong></div>
      <div><small>ENERGY–WORK</small><strong>{fringes.summary.maxWorkResidual.toExponential(2)}</strong></div>
      <div><small>MAX REFINEMENT</small><strong>{fringes.summary.maxRefinementDifference.toExponential(2)}</strong></div></div>
      <div className="swfringe-cells" role="group" aria-label="Fringe offset cell">{fringes.model.offsets.map((offset, index) =>
        <button key={index} type="button" aria-pressed={cellIndex === index} onClick={() => setCellIndex(index)}>
          {index === 0 ? "Nominal" : `Δa ${offset.barrierOffset >= 0 ? "+" : ""}${offset.barrierOffset.toFixed(3)} · Δδ ${offset.detuningOffset >= 0 ? "+" : ""}${offset.detuningOffset.toFixed(3)}`}</button>)}</div>
      <div className="swd-chart swfringe-plot"><div className="swd-title"><strong>Coherent return fidelity across hold time</strong><span>hold factor 0.80–1.20</span></div>
        <svg viewBox="0 0 620 230" role="img" aria-label="Saved finalist hold fringe curves">
          <line x1="42" x2="572" y1="190" y2="190" stroke="#718891"/><line x1="42" x2="42" y1="40" y2="190" stroke="#718891"/>
          {fringes.finalists.map(finalist => <g key={finalist.label}>
            <path d={curve(finalist.cells[cellIndex].endpoints.map(item => item.fidelity), 0, 1)}
              fill="none" stroke={colors[finalist.label]} strokeWidth="3"/>
            {finalist.cells[cellIndex].endpoints.map((item, index) =>
              <circle key={index} cx={42 + index * 530 / 8} cy={190 - item.fidelity * 150}
                r={holdIndex === index ? 6 : 3.5} fill={colors[finalist.label]}/>)}
          </g>)}<text x="38" y="218">0.80×</text><text x="285" y="218">1.00×</text><text x="529" y="218">1.20×</text>
        </svg><div className="swfringe-legend">{fringes.finalists.some(item => item.label === "selected") &&
          <span><i style={{ background: colors.selected }}/>Selected</span>}
          <span><i style={{ background: colors["previous-winner"] }}/>Previous winner</span></div>
        <label>Recorded hold point {holdIndex + 1}/9
          <input type="range" aria-label="Finalist hold point" min="0" max="8" value={holdIndex}
            onChange={event => setHoldIndex(Number(event.target.value))}/></label>
        <div className="swfringe-readouts">{fringes.finalists.map(finalist => {
          const point = finalist.cells[cellIndex].endpoints[holdIndex];
          return <div key={finalist.label}><strong>{finalist.label === "selected" ? "Selected" : "Previous winner"} #{finalist.atlasIndex}</strong>
            <span>F {fmt(point.fidelity)}</span><span>P(L) {fmt(point.leftProbability)}</span>
            <span>outside low pair {fmt(point.outsideLowPair)}</span><span>t {fmt(point.duration)}</span></div>;
        })}</div></div>
      <section className="swfringe-playback" data-testid="spatial-well-fringe-playback">
        <h4>Recorded density paths · one scale</h4>
        <p>Compare the nominal center, worst held-out center, or nominal long hold. Each path is a saved full-grid evolution.</p>
        <div className="swfringe-cells" role="group" aria-label="Representative fringe path">
          {["Nominal center", "Worst held-out center", "Nominal 1.20× hold"].map((label, index) =>
            <button type="button" key={label} aria-pressed={pathIndex === index}
              onClick={() => { setPathIndex(index); setPathFrame(0); }}>{label}</button>)}
        </div>
        <div className="swd-controls"><button type="button" disabled={busy || !fringeSummary}
          onClick={() => void transferPath("open")}>Play selected path in Math3D ↗</button>
          <button type="button" disabled={busy || !fringeSummary}
            onClick={() => void transferPath("export")}>Export verified path</button></div>
        {(() => {
          const length = 11,
            densityScale = Math.max(...fringes.finalists.flatMap(item =>
              item.paths.flatMap(path => path.frames.flatMap(frame => frame.density))));
          return <><div className="swcompare-paths">{fringes.finalists.map(finalist => {
            const path = finalist.paths[pathIndex], frame = path.frames[Math.round(pathFrame * (path.frames.length - 1) / 10)],
              cell = finalist.cells[path.cellIndex], shade = colors[finalist.label],
              line = frame.density.map((value, i) =>
                `${i ? "L" : "M"}${35 + 550 * i / 240},${150 - 118 * value / densityScale}`).join(" ");
            return <div key={finalist.label} className="swd-chart"><div className="swd-title">
              <strong>{finalist.label === "selected" ? "Selected" : "Previous winner"} · #{finalist.atlasIndex}</strong>
              <span>t={fmt(frame.time)} · δ={fmt(frame.detuning)}</span></div>
              <small>Δa {cell.barrierOffset.toFixed(3)} · Δδ {cell.detuningOffset.toFixed(3)} · hold ×{cell.endpoints[path.holdIndex].holdFactor.toFixed(2)}</small>
              <svg viewBox="0 0 620 180" role="img" aria-label={`${finalist.label} saved fringe density`}>
                <line x1="310" x2="310" y1="20" y2="153" stroke="#6b7c87" strokeDasharray="4 5"/>
                <path d={line} fill="none" stroke={shade} strokeWidth="3"/>
                <text x="35" y="173">−5</text><text x="300" y="173">0</text><text x="560" y="173">+5</text>
              </svg><div className="swd-readouts"><div><span>Return F</span><strong>{fmt(frame.targetFidelity)}</strong></div>
                <div><span>P(L)</span><strong>{fmt(frame.leftProbability)}</strong></div></div></div>;
          })}</div><label className="swcompare-scrub">Recorded progress {pathFrame}/{length - 1}
            <input type="range" aria-label="Fringe path progress" min="0" max={length - 1} value={pathFrame}
              onChange={event => setPathFrame(Number(event.target.value))}/></label></>;
        })()}
      </section>
      <section className="swfringe-levels" data-testid="spatial-well-transient-levels-lab">
        <h4>Where does population go during the pulse?</h4>
        <p>Project each saved path onto the instantaneous lowest two spatial modes. The maximum is over recorded frames.</p>
        <div className="swd-controls"><button type="button" data-testid="spatial-transient-levels-run"
          disabled={busy || !fringeSummary} onClick={() => void calculateLevels()}>
          {busy ? "Calculating…" : "Save transient level weights"}</button>
          <label>Saved level study <select aria-label="Saved transient level weights" value={levels?.runId ?? ""} disabled={busy}
            onChange={event => { if (!event.target.value) return; setBusy(true);
              void bridge.getSpatialWellTransientLevelsRun(event.target.value).then(setLevels)
                .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
            <option value="">{levelRuns.length ? "Choose a run" : "No saved run"}</option>
            {levelRuns.map(row => <option key={row.runId} value={row.runId}>{row.runId.slice(-8)}</option>)}</select></label></div>
        {levels && <div className="swcompare-paths">{levels.finalists.map(finalist => {
          const path = finalist.paths[pathIndex], frame = path.frames[Math.round(pathFrame * (path.frames.length - 1) / 10)];
          return <div key={finalist.label} className="swd-chart"><div className="swd-title">
            <strong>{finalist.label === "selected" ? "Selected" : "Previous winner"} · #{finalist.atlasIndex}</strong>
            <span>max P≥2 {fmt(path.maxRecordedPHigher)} at frame {path.maxRecordedPHigherFrame}</span></div>
            <svg viewBox="0 0 620 230" role="img" aria-label={`${finalist.label} instantaneous level populations`}>
              <line x1="42" x2="572" y1="190" y2="190" stroke="#718891"/>
              <path d={curve(path.frames.map(item => item.p0), 0, 1)} stroke="#79d9c1" strokeWidth="3" fill="none"/>
              <path d={curve(path.frames.map(item => item.p1), 0, 1)} stroke="#e9b86c" strokeWidth="3" fill="none"/>
              <path d={curve(path.frames.map(item => item.pHigher), 0, 1)} stroke="#ee879e" strokeWidth="3" fill="none"/>
              <text x="38" y="218">start</text><text x="510" y="218">return</text>
            </svg><div className="swfringe-legend"><span><i style={{ background: "#79d9c1" }}/>P₀</span>
              <span><i style={{ background: "#e9b86c" }}/>P₁</span>
              <span><i style={{ background: "#ee879e" }}/>P≥₂</span></div>
            <div className="swd-readouts"><div><span>At progress {pathFrame}/10</span><strong>{fmt(frame.pHigher)}</strong></div>
              <div><span>Final P≥2</span><strong>{fmt(path.finalPHigher)}</strong></div></div></div>;
        })}</div>}
      </section>
      <div className="swd-controls"><button type="button" data-testid="spatial-fringe-features-run"
        disabled={busy || !fringeSummary} onClick={() => void calculateFeatures()}>
        {busy ? "Calculating…" : "Extract and save fringe features"}</button>
        <label>Saved features <select aria-label="Saved fringe features" value={features?.runId ?? ""} disabled={busy}
          onChange={event => { if (!event.target.value) return; setBusy(true);
            void bridge.getSpatialWellFringeFeaturesRun(event.target.value).then(setFeatures)
              .catch(error => setMessage(String(error))).finally(() => setBusy(false)); }}>
          <option value="">{featureRuns.length ? "Choose a run" : "No saved run"}</option>
          {featureRuns.map(row => <option key={row.runId} value={row.runId}>{row.runId.slice(-8)}</option>)}</select></label></div>
      {features && <section className="swfringe-features" data-testid="spatial-well-fringe-features-lab">
        <h4>Contrast and phase of the saved fringe</h4>
        <div className="swfringe-feature-cards">{features.finalists.map(finalist => {
          const cell = finalist.cells[cellIndex];
          return <div key={finalist.label}><small>{finalist.label === "selected" ? "SELECTED" : "PREVIOUS WINNER"} · #{finalist.atlasIndex}</small>
            <strong>contrast {fmt(cell.contrast)}</strong><span>peak {fmt(cell.peakHoldFactor)}×{cell.peakAtBoundary ? " · boundary" : ""}</span>
            <span>half-height width {cell.halfHeightWidth === null ? "censored by sampled range" : `${fmt(cell.halfHeightWidth)}×`}</span>
            <span>defined phase segments {cell.phaseSegmentCount}</span></div>;
        })}</div><div className="swd-chart"><div className="swd-title"><strong>Low-pair interference phase</strong><span>unwrapped only within nonzero segments</span></div>
          <svg viewBox="0 0 620 230" role="img" aria-label="Sign-invariant interference phase curves">
            <line x1="42" x2="572" y1="190" y2="190" stroke="#718891"/>
            {features.finalists.map(finalist => {
              const points = finalist.cells[cellIndex].points,
                phases = points.map(item => item.unwrappedPhase),
                phasePath = curve(phases, phaseMinimum, phaseMaximum);
              return <path key={finalist.label} d={phasePath} fill="none" stroke={colors[finalist.label]} strokeWidth="3"/>;
            })}<text x="38" y="218">0.80×</text><text x="285" y="218">1.00×</text><text x="529" y="218">1.20×</text>
          </svg></div><p>Phase is omitted when the projected interference magnitude is below 10⁻⁸. A half-height width is censored if the sampled curve does not cross the threshold on both sides of its peak.</p>
      </section>}
      <p className="swd-foot">Saved full-grid endpoints use a re-prepared ground state at each offset. The nominal center and all four held-out centers replay the selected source runs. These are finite control samples, not jitter statistics or measured fidelity.</p>
    </>}
  </section>;
}
