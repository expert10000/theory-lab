import React, { useEffect, useState } from "react";
import type { BoseChainEntanglementResult, BoseChainEntanglementSummary } from "../../../packages/contracts/bose-chain-entanglement";
import type { BoseChainQuenchResult } from "../../../packages/contracts/bose-chain-quench";

export function BoseChainEntanglementVisual({ result, sampleIndex, cutIndex, onCut }: {
  result: BoseChainEntanglementResult; sampleIndex: number; cutIndex: number;
  onCut?: (index: number) => void;
}) {
  const frame = result.frames[sampleIndex], cut = frame.cuts[cutIndex];
  const max = Math.max(.01, ...result.frames.flatMap(row => row.cuts.map(item => item.entropy)));
  const width = 480, height = 142, left = 28, right = 8, top = 12, bottom = 22;
  const duration = result.frames.at(-1)?.time || 1;
  const points = (index: number) => result.frames.map((row, i) =>
    `${left + (width-left-right)*row.time/duration},${top + (height-top-bottom)*(1-row.cuts[index].entropy/max)}`).join(" ");
  return <div className="bhe-visual" data-testid="bose-chain-entanglement-visual">
    <div className="bhe-cut-picker" role="group" aria-label="Entanglement spatial cut">
      {[0,1,2].map(index => <button key={index} type="button" aria-pressed={cutIndex===index}
        onClick={() => onCut?.(index)}>Cut {index+1}|{3-index}</button>)}
    </div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Entanglement entropy over recorded quench times">
      <line x1={left} y1={height-bottom} x2={width-right} y2={height-bottom} stroke="currentColor" opacity=".4"/>
      {[0,1,2].map(index => <polyline key={index} fill="none" stroke={["#70d6d0","#e9ae77","#a9a9ee"][index]}
        strokeWidth={index===cutIndex?3:1.5} opacity={index===cutIndex?1:.55} points={points(index)}/>)}
      <line x1={left+(width-left-right)*frame.time/duration} y1={top} x2={left+(width-left-right)*frame.time/duration}
        y2={height-bottom} stroke="#fff" strokeDasharray="3 4" opacity=".8"/>
      <text x={left} y={height-4} fill="currentColor" fontSize="10">0</text>
      <text x={width-right} y={height-4} textAnchor="end" fill="currentColor" fontSize="10">{duration.toFixed(2)} ℏ/J</text>
      <text x={left+4} y={top+9} fill="currentColor" fontSize="10">S (nats)</text>
    </svg>
    <div className="bhe-metrics"><div><small>MODE ENTROPY</small><strong>{cut.entropy.toFixed(5)}</strong></div>
      <div><small>NUMBER</small><strong>{cut.numberEntropy.toFixed(5)}</strong></div>
      <div><small>CONFIGURATION</small><strong>{cut.configurationEntropy.toFixed(5)}</strong></div></div>
    <div className="bhe-decomposition" aria-label="Entropy decomposition">
      <span style={{width:`${100*cut.numberEntropy/Math.max(cut.entropy,1e-12)}%`}} title="Particle-number entropy"/>
      <span style={{width:`${100*cut.configurationEntropy/Math.max(cut.entropy,1e-12)}%`}} title="Configurational entropy"/>
    </div>
    <div className="bhe-spectrum"><h5>Entanglement spectrum · cut after site {cut.afterSite}</h5>
      {cut.sectors.map(sector => <div className="bhe-sector" key={sector.particlesLeft}>
        <span>n<sub>left</sub>={sector.particlesLeft} · p={sector.probability.toFixed(4)}</span>
        <div>{sector.spectrum.length ? sector.spectrum.map((value, index) =>
          <div className="bhe-eigen" key={index}><i style={{width:`${Math.max(1,100*value)}%`}}/>
            <span>λ{index+1}={value.toFixed(5)}</span></div>) : <small>zero weight</small>}</div>
      </div>)}</div>
    <p className="scope-note">Finite-chain mode entanglement of the saved pure state. S = S<sub>number</sub> + S<sub>configuration</sub>; natural logarithm, nats. No thermodynamic or measured Rb87 claim.</p>
  </div>;
}

export function BoseChainEntanglementLab({ source, sourceHash, sampleIndex }: {
  source: BoseChainQuenchResult; sourceHash: string; sampleIndex: number;
}) {
  const [runs, setRuns] = useState<BoseChainEntanglementSummary[]>([]);
  const [result, setResult] = useState<BoseChainEntanglementResult|null>(null);
  const [cutIndex, setCutIndex] = useState(1);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function refresh() {
    const all = await window.quantum.listBoseChainEntanglements();
    setRuns(all.filter(row => row.sourceRunId===source.runId && row.sourceResultSha256===sourceHash));
  }
  useEffect(() => { void refresh().catch(cause => setError(String(cause))); }, [source.runId, sourceHash]);
  async function create() {
    setBusy(true); setError("");
    try {
      const made = await window.quantum.runBoseChainEntanglement({sourceRunId:source.runId,sourceResultSha256:sourceHash});
      setResult(await window.quantum.getBoseChainEntanglement(made.runId));
      await refresh();
    } catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setError(""); setResult(null);
    try { setResult(await window.quantum.getBoseChainEntanglement(runId)); }
    catch (cause) { setError(cause instanceof Error?cause.message:String(cause)); }
    finally { setBusy(false); }
  }
  if (source.model.parameters.sites !== 4) return null;
  const summary = runs.find(row=>row.runId===result?.runId);
  return <section className="bhe-lab" data-testid="bose-chain-entanglement-lab">
    <p className="eyebrow">RbC-3C / VERIFIED SPATIAL CUTS</p>
    <h5>Where does the quench spread mode entanglement?</h5>
    <p>Analyze every recorded four-site frame across the three spatial cuts. The middle cut separates number fluctuations from correlations within a fixed local particle sector.</p>
    <div className="dynamics-actions"><button type="button" data-testid="run-bose-chain-entanglement" disabled={busy}
      onClick={()=>void create()}>{busy?"Verifying…":"Analyze and save entanglement"}</button>
      {runs.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>
        Open saved analysis · {row.runId.slice(-8)}</button>)}</div>
    {error&&<p role="alert">{error}</p>}
    {result&&summary&&<div data-testid="bose-chain-entanglement-result">
      <p className="bhq-scope">Quench SHA-256 <code>{summary.sourceResultSha256}</code> · analysis SHA-256 <code>{summary.resultSha256}</code> · frame {sampleIndex+1}/{result.frames.length}</p>
      <BoseChainEntanglementVisual result={result} sampleIndex={sampleIndex} cutIndex={cutIndex} onCut={setCutIndex}/>
    </div>}
  </section>;
}
