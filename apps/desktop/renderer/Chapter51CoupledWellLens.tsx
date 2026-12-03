import React, { useEffect, useState } from "react";
import type { SpectrumResult } from "../../../packages/contracts";
import { coupledWellEnergy, coupledWellFromRun, coupledWellPolarization } from "../../../packages/models/chapter51-coupled-well";

export function Chapter51CoupledWellLens({ result, selectedLevel, onSelectLevel, onOpenScene }: {
  result: SpectrumResult; selectedLevel: 0 | 1 | null;
  onSelectLevel: (level: 0 | 1) => void; onOpenScene: () => void;
}) {
  const [preview, setPreview] = useState(result.model.parameters.delta);
  useEffect(() => setPreview(result.model.parameters.delta), [result.runId]);
  let well: ReturnType<typeof coupledWellFromRun>;
  try { well = coupledWellFromRun(result); }
  catch { return <section className="ch51-lens panel"><p>Chapter 51 view unavailable: the saved spectrum failed its analytic check.</p></section>; }
  const level = selectedLevel ?? 0;
  const extent = Math.max(1.2, Math.abs(well.detuning) * 1.25, 4 * Math.abs(well.tunnel));
  const energyExtent = coupledWellEnergy(extent, well.tunnel) * 1.18;
  const x = (v: number) => 48 + (v + extent) / (2 * extent) * 528;
  const y = (v: number) => 137 - v / energyExtent * 105;
  const curve = (sign: number) => Array.from({ length: 121 }, (_, i) => {
    const detuning = -extent + i * 2 * extent / 120;
    return `${i ? "L" : "M"}${x(detuning).toFixed(2)},${y(sign * coupledWellEnergy(detuning, well.tunnel)).toFixed(2)}`;
  }).join(" ");
  const previewEnergy = coupledWellEnergy(preview, well.tunnel);
  const polarization = coupledWellPolarization(preview, well.tunnel);
  const lowerLeft = polarization === null ? .5 : (1 + polarization) / 2;
  const left = level === 0 ? lowerLeft : 1 - lowerLeft;
  const right = 1 - left;
  const saved = well.states?.[level].populations;
  return <section className="ch51-lens panel" data-testid="chapter51-coupled-wells">
    <div className="ch51-lens-header">
      <div><p className="eyebrow">VOLUME VIII · CHAPTER 51</p><h2>Engineered wells · anticrossing</h2>
        <p>One saved two level run, interpreted in the localized well basis: <code>δ = Δ</code> and <code>t = Ω/2</code>.</p></div>
      <button type="button" onClick={onOpenScene} data-testid="chapter51-open-scene">Open verified scene → Math3D</button>
    </div>
    <div className="ch51-lens-grid">
      <div className="ch51-plot-wrap">
        <div className="ch51-chart-title"><strong>Energy vs detuning</strong><span>Saved run ◆ &nbsp; Explore ○</span></div>
        <svg viewBox="0 0 624 286" role="img" aria-label="Coupled well avoided crossing with saved and preview detuning markers" className="ch51-plot">
          <line x1="48" y1="137" x2="576" y2="137" className="ch51-axis"/>
          <line x1="312" y1="24" x2="312" y2="250" className="ch51-zero"/>
          <path d={curve(-1)} className="ch51-curve lower"/><path d={curve(1)} className="ch51-curve upper"/>
          <line x1={x(well.detuning)} x2={x(well.detuning)} y1="28" y2="246" className="ch51-saved-line"/>
          <path d={`M${x(well.detuning)},${y(well.lower)-7} l7,7 -7,7 -7,-7 Z`} className="ch51-saved-dot"/>
          <path d={`M${x(well.detuning)},${y(well.upper)-7} l7,7 -7,7 -7,-7 Z`} className="ch51-saved-dot"/>
          <circle cx={x(preview)} cy={y(level === 0 ? -previewEnergy : previewEnergy)} r="7" className="ch51-preview-dot"/>
          <text x="50" y="269">−{extent.toFixed(2)}</text><text x="305" y="269">0</text><text x="531" y="269">+{extent.toFixed(2)}</text>
          <text x="480" y="245">detuning δ</text><text x="52" y="36">normalized E</text>
        </svg>
        <label className="ch51-slider">Explore detuning <strong>δ = {preview.toFixed(3)}</strong>
          <input type="range" min={-extent} max={extent} step={extent / 240} value={preview}
            onChange={event => setPreview(Number(event.target.value))} aria-label="Explore Chapter 51 detuning"/>
        </label>
        <p className="ch51-note">The open circle is an analytic preview. Diamonds and the Math3D scene belong to the immutable saved run.</p>
      </div>
      <div className="ch51-state">
        <div className="ch51-level-toggle" role="group" aria-label="Select eigenstate">
          <button type="button" aria-pressed={level === 0} onClick={() => onSelectLevel(0)}>Lower E−</button>
          <button type="button" aria-pressed={level === 1} onClick={() => onSelectLevel(1)}>Upper E+</button>
        </div>
        <p className="eyebrow">LOCALIZED WELL CHARACTER · ANALYTIC PREVIEW</p>
        <div className="ch51-wells" aria-label={`Preview probabilities: left ${left.toFixed(3)}, right ${right.toFixed(3)}`}>
          <div className="ch51-well"><span>|L⟩</span><div className="ch51-well-track"><i style={{ height: `${100 * left}%` }}/></div><strong>{(left * 100).toFixed(1)}%</strong></div>
          <div className="ch51-well"><span>|R⟩</span><div className="ch51-well-track"><i style={{ height: `${100 * right}%` }}/></div><strong>{(right * 100).toFixed(1)}%</strong></div>
        </div>
        <div className="ch51-facts"><div><span>Saved gap</span><strong>{well.gap.toFixed(4)}</strong></div>
          <div><span>Minimum gap · 2|t|</span><strong>{well.minimumGap.toFixed(4)}</strong></div>
          <div><span>Preview ⟨σz⟩</span><strong>{polarization === null ? "undefined" : ((level === 0 ? 1 : -1) * polarization).toFixed(4)}</strong></div></div>
        <p className="ch51-saved">Saved {level === 0 ? "lower" : "upper"} eigenstate: {saved ? `P(L) ${(100 * saved[0]).toFixed(1)}% · P(R) ${(100 * saved[1]).toFixed(1)}%` : "unique populations unavailable"}</p>
        <p className="ch51-note">Schematic two state reduction; these bars do not show a spatial wavefunction or a measured well.</p>
      </div>
    </div>
    <div className="ch51-source"><button type="button" className="text-button" onClick={() => void window.quantum.openChapter51Source()}>Read Chapter 51 model ↗</button><span>Run {result.runId.slice(0, 12)} · {result.engine.name} · normalized units</span></div>
  </section>;
}
