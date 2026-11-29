import React, { useEffect, useState } from "react";
import type { BoseChainResult, BoseChainRunSummary } from "../../../packages/contracts/bose-chain";
import type { BoseHubbardResult, BoseHubbardRunSummary } from "../../../packages/contracts/bose-hubbard";
import { boseChainJob } from "../../../packages/models/bose-chain";

/** A separate fixed-N chain study. Saved values are reopened through the host verifier. */
export function BoseChainLab({ ready, onViewScene, onSaved }: {
  ready: boolean; onViewScene?: (runId: string, stateIndex: number) => void; onSaved?: () => void;
}) {
  const [sites, setSites] = useState("3"), [particles, setParticles] = useState("2");
  const [interaction, setInteraction] = useState("2");
  const [saved, setSaved] = useState<BoseChainRunSummary[]>([]);
  const [dimers, setDimers] = useState<BoseHubbardRunSummary[]>([]);
  const [result, setResult] = useState<BoseChainResult | null>(null);
  const [stateIndex, setStateIndex] = useState(0);
  const [dimerId, setDimerId] = useState("");
  const [dimer, setDimer] = useState<BoseHubbardResult | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function refresh() {
    const [chains, dimerRows] = await Promise.all([
      window.quantum.listBoseChainRuns(), window.quantum.listBoseHubbardRuns()]);
    setSaved(chains); setDimers(dimerRows);
  }
  useEffect(() => { void refresh().catch(cause => setError(String(cause))); }, []);
  const l = Number(sites), n = Number(particles), ratio = Number(interaction);
  const valid = sites.trim() !== "" && particles.trim() !== "" && interaction.trim() !== "" &&
    Number.isInteger(l) && l >= 3 && l <= 5 && Number.isInteger(n) && n >= 2 && n <= 3 &&
    Number.isFinite(ratio) && ratio >= 0 && ratio <= 20;
  async function run() {
    if (!ready || !valid || busy) return;
    setBusy(true); setError(""); setResult(null); setDimer(null);
    try {
      const output = await window.quantum.runBoseChain(boseChainJob(l, n, ratio, `bhc-${crypto.randomUUID()}`));
      const verified = await window.quantum.getBoseChainRun(output.runId);
      setResult(verified); setStateIndex(0);
      await refresh();
      onSaved?.();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  async function open(runId: string) {
    setBusy(true); setError(""); setResult(null); setDimer(null); setDimerId("");
    try {
      const verified = await window.quantum.getBoseChainRun(runId);
      setSites(String(verified.model.parameters.sites)); setParticles(String(verified.model.parameters.particles));
      setInteraction(String(verified.model.parameters.interactionRatio));
      setResult(verified); setStateIndex(0);
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  async function compare(id: string) {
    setDimerId(id); setDimer(null); setError("");
    if (!id) return;
    try {
      if (!result || !saved.some(row => row.runId === result.runId)) throw new Error("Chain source is unavailable");
      await window.quantum.getBoseChainRun(result.runId);
      const chainRow = (await window.quantum.listBoseChainRuns()).find(row => row.runId === result.runId);
      if (!chainRow || chainRow.resultSha256 !== saved.find(row => row.runId === result.runId)?.resultSha256)
        throw new Error("Chain source changed; reopen the saved run");
      const verified = await window.quantum.getBoseHubbardRun(id);
      const row = (await window.quantum.listBoseHubbardRuns()).find(item => item.runId === id);
      if (!row || row.resultSha256 !== dimers.find(item => item.runId === id)?.resultSha256)
        throw new Error("Dimer source changed; refresh the saved runs");
      if (verified.model.parameters.particles !== result.model.parameters.particles ||
          verified.model.parameters.interactionRatio !== result.model.parameters.interactionRatio)
        throw new Error("Choose a dimer with the same N and U/J");
      setDimer(verified);
    } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  }
  const state = result?.states[stateIndex], source = saved.find(row => row.runId === result?.runId);
  const matches = result ? dimers.filter(row => row.particles === result.model.parameters.particles &&
    row.interactionRatio === result.model.parameters.interactionRatio) : [];
  const neighbor = state ? Array.from({ length: state.occupation.length - 1 }, (_, i) => state.oneBody[i][i + 1]) : [];
  const covariance = state ? Array.from({ length: state.occupation.length - 1 }, (_, i) => state.connectedDensity[i][i + 1]) : [];
  return <section className="atlas-binding" data-testid="bose-chain-lab">
    <p className="eyebrow">RBC-3 / STATIC OPEN CHAIN</p><h4>Extend the dimer to a few sites</h4>
    <p>H/J = −Σᵢ(b†ᵢbᵢ₊₁ + h.c.) + (U/2J)Σᵢnᵢ(nᵢ−1). Fixed N, open ends, J=1.
      The Fock basis is lexicographically ordered. This finite toy has no thermodynamic phase boundary or Rb87 material fit.</p>
    <div className="dynamics-actions">
      <label>Sites L <input aria-label="Chain sites L" type="number" min="3" max="5" step="1" value={sites} onChange={event=>setSites(event.target.value)}/></label>
      <label>Particles N <input aria-label="Chain particles N" type="number" min="2" max="3" step="1" value={particles} onChange={event=>setParticles(event.target.value)}/></label>
      <label>U/J <input aria-label="Chain interaction U over J" type="number" min="0" max="20" step="0.1" value={interaction} onChange={event=>setInteraction(event.target.value)}/></label>
      <button type="button" className="run-button" data-testid="run-bose-chain" disabled={!ready||!valid||busy} onClick={()=>void run()}>{busy?"Working…":"Run and save chain"}</button>
    </div>
    {!ready&&<p className="scope-note">Native worker unavailable. Verified saved chain runs can still be reopened.</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&state&&<div data-testid="bose-chain-result">
      <p><strong>Verified run:</strong> {result.runId} · result SHA-256 <code>{source?.resultSha256??"source unavailable"}</code></p>
      <p><strong>Hilbert sector:</strong> L={result.model.parameters.sites}, N={result.model.parameters.particles},
        {" "}{result.basis.occupations.length} Fock states. E₀={result.spectrum.energies[0].toFixed(6)} J;
        gap E₁−E₀={result.spectrum.gap.toFixed(6)} J.</p>
      <p>Retained eigenstates: {result.states.map(item=><button type="button" key={item.index} aria-pressed={item.index===stateIndex}
        onClick={()=>setStateIndex(item.index)}>{item.index}: {result.spectrum.energies[item.index].toFixed(5)} J</button>)}</p>
      <p><strong>State {stateIndex} occupations:</strong> {state.occupation.map(v=>v.toFixed(5)).join(" / ")} bosons per site.</p>
      <p>Nearest-neighbor ⟨b†ᵢbᵢ₊₁⟩: {neighbor.map(v=>v.toFixed(5)).join(" / ")} bosons.
        Connected ⟨nᵢnᵢ₊₁⟩−⟨nᵢ⟩⟨nᵢ₊₁⟩: {covariance.map(v=>v.toFixed(5)).join(" / ")} bosons².</p>
      <details><summary>All recorded correlations and basis amplitudes</summary>
        <p>One-body ⟨b†ᵢbⱼ⟩: {JSON.stringify(state.oneBody)}</p>
        <p>Connected number correlations: {JSON.stringify(state.connectedDensity)}</p>
        <p>Basis: {result.basis.occupations.map(row=>`|${row.join(",")}⟩`).join(" ")}</p>
        <p>Amplitudes: {state.amplitudes.map(v=>v.toFixed(5)).join(", ")}</p>
      </details>
      <button type="button" data-testid="view-bose-chain-scene" disabled={!source||busy}
        onClick={()=>onViewScene?.(result.runId,stateIndex)}>View selected state in Scenes ↗</button>
      <h5>Compare with a saved two-site dimer</h5>
      <p>Choose the same N and U/J. Different site counts change the spectrum; compare the ground energy, gap,
        nearest-neighbor coherence and connected density correlation as finite-system values.</p>
      <select aria-label="Matching saved dimer" value={dimerId} onChange={event=>void compare(event.target.value)}>
        <option value="">Select a matching dimer</option>
        {matches.map(row=><option key={row.runId} value={row.runId}>{row.runId} · N={row.particles}, U/J={row.interactionRatio}</option>)}
      </select>
      <button type="button" disabled={busy} onClick={()=>void refresh().catch(cause=>setError(String(cause)))}>Refresh matching runs</button>
      {matches.length===0&&<p>No matching saved dimer yet. Run the two-site panel above with N={result.model.parameters.particles} and U/J={result.model.parameters.interactionRatio}.</p>}
      {dimer&&<table data-testid="bose-chain-comparison"><caption>Finite-system comparison; correlations use ground states</caption><thead><tr><th>Observable</th><th>Dimer, 2 sites</th><th>Chain, {result.model.parameters.sites} sites</th></tr></thead><tbody>
        <tr><th>Lowest three energies (J)</th><td>{dimer.spectrum.energies.slice(0,3).map(v=>v.toFixed(6)).join(" / ")}</td><td>{result.spectrum.energies.slice(0,3).map(v=>v.toFixed(6)).join(" / ")}</td></tr>
        <tr><th>Ground energy (J)</th><td>{dimer.spectrum.energies[0].toFixed(6)}</td><td>{result.spectrum.energies[0].toFixed(6)}</td></tr>
        <tr><th>Gap E₁−E₀ (J)</th><td>{dimer.spectrum.gap.toFixed(6)}</td><td>{result.spectrum.gap.toFixed(6)}</td></tr>
        <tr><th>Mean nearest-neighbor one-body coherence (bosons)</th><td>{dimer.states[0].oneBodyCoherence.toFixed(6)}</td><td>{(result.states[0].oneBody.slice(0,-1).reduce((sum,row,i)=>sum+row[i+1],0)/(result.model.parameters.sites-1)).toFixed(6)}</td></tr>
        <tr><th>Mean nearest-neighbor connected number correlation (bosons²)</th><td>{(-dimer.states[0].numberVariance[0]).toFixed(6)}</td><td>{(result.states[0].connectedDensity.slice(0,-1).reduce((sum,row,i)=>sum+row[i+1],0)/(result.model.parameters.sites-1)).toFixed(6)}</td></tr>
      </tbody></table>}
    </div>}
    <h5>Saved chain runs</h5>
    {saved.length===0?<p>No verified chain runs yet.</p>:<div className="dynamics-actions">{saved.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>
      Open L={row.sites}, N={row.particles}, U/J={row.interactionRatio} · {row.computedAt}</button>)}</div>}
  </section>;
}
