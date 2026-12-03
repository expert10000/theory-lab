import React, { useEffect, useState } from "react";
import {canonicalAtlasOrigin} from "../../../packages/atlas/deep-link";
import type { QuantumBridge, RunComparisonPins, RunExportFormat, RunSummary, SavedRunInspection, VerifiedSavedRun } from "../../../packages/contracts";
import type { BoseHubbardBridge, BoseHubbardResult, BoseHubbardRunSummary } from "../../../packages/contracts/bose-hubbard";
import type { BoseChainBridge, BoseChainResult, BoseChainRunSummary } from "../../../packages/contracts/bose-chain";
import type { BoseChainQuenchBridge, BoseChainQuenchResult, BoseChainQuenchSummary } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainMeasurementBridge, BoseChainMeasurementResult, BoseChainMeasurementSummary } from "../../../packages/contracts/bose-chain-measurement";
import { BoseChainMeasurementVisual } from "./BoseChainMeasurementVisual";
import type { BoseChainOpenBridge, BoseChainOpenResult, BoseChainOpenSummary } from "../../../packages/contracts/bose-chain-open";
import { BoseChainOpenVisual } from "./BoseChainOpenVisual";
import type { BoseChainTrajectoryBridge, BoseChainTrajectoryResult, BoseChainTrajectorySummary } from "../../../packages/contracts/bose-chain-trajectory";
import { BoseChainTrajectoryVisual } from "./BoseChainTrajectoryLab";
import type { BoseChainObservationBridge, BoseChainObservationResult, BoseChainObservationSummary } from "../../../packages/contracts/bose-chain-observation";
import { BoseChainObservationVisual } from "./BoseChainObservationLab";
import type { BoseChainPhotonProxyBridge, BoseChainPhotonProxyResult, BoseChainPhotonProxySummary } from "../../../packages/contracts/bose-chain-photon-proxy";
import { BoseChainPhotonProxyVisual } from "./BoseChainPhotonProxyLab";
import type { BoseChainImageBridge, BoseChainImageResult, BoseChainImageSummary } from "../../../packages/contracts/bose-chain-image";
import { BoseChainImageVisual } from "./BoseChainImageLab";
import type { BoseChainEntanglementBridge } from "../../../packages/contracts/bose-chain-entanglement";
import { BoseChainEntanglementRuns } from "./BoseChainEntanglementRuns";
import type { BoseChainBackactionBridge } from "../../../packages/contracts/bose-chain-backaction";
import { BoseChainBackactionRuns } from "./BoseChainBackactionRuns";
import type { MonitoredDimerBridge } from "../../../packages/contracts/rb87-monitored-dimer";
import { MonitoredDimerRuns } from "./MonitoredDimerRuns";
import type { PreparationBridge } from "../../../packages/contracts/rb87-preparation";
import { PreparationRuns } from "./PreparationRuns";
import { MODEL_REGISTRY, type EvolutionModelId } from "../../../packages/models";
import { CAVITY_REGISTRY, type CavityModelId } from "../../../packages/models/cavity";
import {supportsScene} from "../../../packages/quantum-scene/from-result";
import {availableSceneViews,type SceneView} from "./scene-bridge";
import { savedRunValidation } from "./run-validation";
import { runSupportBundle } from "./run-support";

const evolutionModels:readonly EvolutionModelId[]=["driven_two_level","landau_zener","stuckelberg","strong_drive"];
function evolutionLabel(model:string){return evolutionModels.includes(model as EvolutionModelId)?MODEL_REGISTRY[model as EvolutionModelId].label:null;}
const cavityModels:readonly CavityModelId[]=["jaynes_cummings","quantum_rabi"];
function cavityLabel(model:string){return cavityModels.includes(model as CavityModelId)?CAVITY_REGISTRY[model as CavityModelId].label:null;}

export function RunHistory({ bridge,onOpenSpectrum,onOpenRabi,onOpenEvolution,onOpenCavity,onOpenLindblad,onOpenCircuit,onOpenManyBody,onOpenSweep,onOpenTopology,onOpenOrbital,onOpenOscillator,onAnalyze,onViewScene,onFigure,onOpenAtlas,onOpenDimer,onOpenDimerTheory,onViewDimerScene,onViewChainScene,onViewChainQuenchScene }: { bridge: QuantumBridge & BoseHubbardBridge & BoseChainBridge & BoseChainQuenchBridge & BoseChainMeasurementBridge & BoseChainOpenBridge & BoseChainTrajectoryBridge & BoseChainObservationBridge & BoseChainPhotonProxyBridge & BoseChainImageBridge & BoseChainEntanglementBridge & BoseChainBackactionBridge & MonitoredDimerBridge & PreparationBridge;onOpenSpectrum?:(runId:string)=>Promise<void>;onOpenRabi?:(runId:string)=>Promise<void>;onOpenEvolution?:(runId:string)=>Promise<void>;onOpenCavity?:(runId:string)=>Promise<void>;onOpenLindblad?:(runId:string)=>Promise<void>;onOpenCircuit?:(runId:string)=>Promise<void>;onOpenManyBody?:(runId:string)=>Promise<void>;onOpenSweep?:(runId:string)=>Promise<void>;onOpenTopology?:(runId:string)=>Promise<void>;onOpenOrbital?:(runId:string)=>Promise<void>;onOpenOscillator?:(runId:string)=>Promise<void>;onAnalyze?:()=>void;onViewScene?:(runId:string,view:SceneView)=>void;onFigure?:(runId:string)=>void;onOpenAtlas?:(id:string)=>void;onOpenDimer?:(runId:string)=>void;onOpenDimerTheory?:(runId:string)=>void;onViewDimerScene?:(runId:string,stateIndex:number)=>void;onViewChainScene?:(runId:string,stateIndex:number)=>void;onViewChainQuenchScene?:(runId:string,sampleIndex:number)=>void }) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [dimerRuns,setDimerRuns]=useState<BoseHubbardRunSummary[]>([]);
  const [chainRuns,setChainRuns]=useState<BoseChainRunSummary[]>([]);
  const [quenchRuns,setQuenchRuns]=useState<BoseChainQuenchSummary[]>([]);
  const [measurementRuns,setMeasurementRuns]=useState<BoseChainMeasurementSummary[]>([]);
  const [measurementSelection,setMeasurementSelection]=useState<{summary:BoseChainMeasurementSummary;result:BoseChainMeasurementResult}|null>(null);
  const [openRuns,setOpenRuns]=useState<BoseChainOpenSummary[]>([]);
  const [openSelection,setOpenSelection]=useState<{summary:BoseChainOpenSummary;result:BoseChainOpenResult}|null>(null);
  const [trajectoryRuns,setTrajectoryRuns]=useState<BoseChainTrajectorySummary[]>([]);
  const [trajectorySelection,setTrajectorySelection]=useState<{summary:BoseChainTrajectorySummary;result:BoseChainTrajectoryResult;baseline:BoseChainOpenResult}|null>(null);
  const [observationRuns,setObservationRuns]=useState<BoseChainObservationSummary[]>([]);
  const [observationSelection,setObservationSelection]=useState<{summary:BoseChainObservationSummary;result:BoseChainObservationResult;trajectory:BoseChainTrajectoryResult}|null>(null);
  const [photonRuns,setPhotonRuns]=useState<BoseChainPhotonProxySummary[]>([]);
  const [photonSelection,setPhotonSelection]=useState<{summary:BoseChainPhotonProxySummary;result:BoseChainPhotonProxyResult;trajectory:BoseChainTrajectoryResult}|null>(null);
  const [imageRuns,setImageRuns]=useState<BoseChainImageSummary[]>([]);
  const [imageSelection,setImageSelection]=useState<{summary:BoseChainImageSummary;result:BoseChainImageResult;trajectory:BoseChainTrajectoryResult}|null>(null);
  const [quenchSelection,setQuenchSelection]=useState<{summary:BoseChainQuenchSummary;result:BoseChainQuenchResult;sampleIndex:number}|null>(null);
  const [chainSelection,setChainSelection]=useState<{summary:BoseChainRunSummary;result:BoseChainResult;stateIndex:number}|null>(null);
  const [dimerSelection,setDimerSelection]=useState<{summary:BoseHubbardRunSummary;result:BoseHubbardResult;stateIndex:number}|null>(null);
  const [dimerOpening,setDimerOpening]=useState<string|null>(null);
  const [busy, setBusy] = useState(false);
  const [opening,setOpening]=useState<string|null>(null);
  const [message, setMessage] = useState("");
  const [pins,setPins]=useState<RunComparisonPins>({a:null,b:null});
  const [pinning,setPinning]=useState(false);
  const [inspection,setInspection]=useState<SavedRunInspection|null>(null);
  const [validatedRun,setValidatedRun]=useState<VerifiedSavedRun|null>(null);
  const [inspecting,setInspecting]=useState<string|null>(null);
  const [rerunning,setRerunning]=useState(false);
  const [topologyScenes,setTopologyScenes]=useState<Record<string,{standard:boolean;bands:boolean;invariant:boolean;strip?:boolean}>>({});
  async function refresh() {
    setBusy(true);
    setDimerSelection(null);
    setChainSelection(null);
    setQuenchSelection(null);
    setMeasurementSelection(null);
    setOpenSelection(null);
    setTrajectorySelection(null);
    setObservationSelection(null);
    setPhotonSelection(null);
    setImageSelection(null);
    try { const [saved,selected,dimers,chains,quenches,measurements,open,trajectories,observations,photons,images]=await Promise.all([bridge.listRuns(),bridge.getRunComparisonPins(),bridge.listBoseHubbardRuns(),bridge.listBoseChainRuns(),bridge.listBoseChainQuenches(),bridge.listBoseChainMeasurements(),bridge.listBoseChainOpenRuns(),bridge.listBoseChainTrajectories(),bridge.listBoseChainObservations(),bridge.listBoseChainPhotonProxies(),bridge.listBoseChainImages()]);setRuns(saved);setPins(selected);setDimerRuns(dimers);setChainRuns(chains);setQuenchRuns(quenches);setMeasurementRuns(measurements);setOpenRuns(open);setTrajectoryRuns(trajectories);setObservationRuns(observations);setPhotonRuns(photons);setImageRuns(images);setMessage(""); }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, [bridge]);
  useEffect(()=>{
    let active=true;
    void Promise.all(runs.filter(run=>run.operation==="topology").map(async run=>{
      try{const saved=await bridge.getVerifiedRun(run.runId);return [run.runId,availableSceneViews(saved.result)] as const;}
      catch{return [run.runId,{standard:false,bands:false,invariant:false}] as const;}
    })).then(entries=>{if(active)setTopologyScenes(Object.fromEntries(entries));});
    return ()=>{active=false;};
  },[runs,bridge]);
  async function pin(side:"a"|"b",runId:string|null){
    if(pinning)return;
    setPinning(true);setMessage("");
    try{
      if(runId)await bridge.getVerifiedRun(runId);
      const next={...pins,[side]:runId};
      if(next.a&&next.a===next.b)throw new Error("Pin A and B must be different saved runs");
      setPins(await bridge.setRunComparisonPins(next));
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setPinning(false);}
  }
  async function exportOne(runId: string, format: RunExportFormat) {
    try {
      const path = await bridge.exportRun(runId, format);
      setMessage(path ? `Exported ${format.toUpperCase()}: ${path}` : "Export cancelled");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
  }
  async function exportBundle(runId:string){
    try{const path=await bridge.exportRunBundle(runId);setMessage(path?`Exported portable run: ${path}`:"Export cancelled");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  }
  async function exportReport(runId:string){
    try{const path=await bridge.exportReport(runId);setMessage(path?`Exported verified study report: ${path}`:"Report export cancelled");}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
  }
  async function exportSupport(runId:string){
    try {
      const verified=await bridge.inspectSavedRun(runId);
      const payload=JSON.stringify(runSupportBundle(verified),null,2)+"\n";
      const url=URL.createObjectURL(new Blob([payload],{type:"application/json"}));
      const link=document.createElement("a");link.href=url;link.download=`quantum-run-support-${runId}.json`;
      document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage(`Redacted support bundle ready for ${runId}.`);
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
  }
  async function importBundle(){
    setBusy(true);setMessage("");
    try{
      const imported=await bridge.importRunBundle();
      if(imported){setRuns(await bridge.listRuns());setMessage(`Imported verified run ${imported.runId}${imported.parentRunId?` (parent ${imported.parentRunId})`:""}.`);}
      else setMessage("Import cancelled");
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setBusy(false);}
  }
  async function inspectOne(runId:string){
    if(inspecting||rerunning)return;
    if(inspection?.summary.runId===runId){setInspection(null);setValidatedRun(null);return;}
    setInspecting(runId);setMessage("");
    try{const [details,verified]=await Promise.all([bridge.inspectSavedRun(runId),bridge.getVerifiedRun(runId)]);
      setInspection(details);setValidatedRun(verified);}
    catch(error){setInspection(null);setValidatedRun(null);setMessage(error instanceof Error?error.message:String(error));}
    finally{setInspecting(null);}
  }
  async function rerunOne(){
    if(!inspection?.preflight.fingerprint||rerunning)return;
    setRerunning(true);setMessage("");
    try{
      const created=await bridge.rerunSaved(inspection.summary.runId,inspection.preflight.fingerprint);
      setMessage(`New saved run ${created.runId} created from ${inspection.summary.runId}. The original was not changed.`);
      setInspection(null);
      setValidatedRun(null);
      setRuns(await bridge.listRuns());
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setRerunning(false);}
  }
  async function openOne(runId:string,kind:"spectrum"|"rabi"|"evolution"|"cavity"|"lindblad"|"circuit"|"many_body"|"sweep"|"topology"|"orbital"|"oscillator"){
    const open=kind==="spectrum"?onOpenSpectrum:kind==="rabi"?onOpenRabi:kind==="cavity"?onOpenCavity:kind==="lindblad"?onOpenLindblad:kind==="circuit"?onOpenCircuit:kind==="many_body"?onOpenManyBody:kind==="sweep"?onOpenSweep:kind==="topology"?onOpenTopology:kind==="orbital"?onOpenOrbital:kind==="oscillator"?onOpenOscillator:onOpenEvolution;
    if(!open||opening)return;
    setOpening(runId);setMessage("");
    try{await open(runId);}
    catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setOpening(null);}
  }
  async function inspectDimer(summary:BoseHubbardRunSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setDimerSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseHubbardRun(summary.runId);
      const current=(await bridge.listBoseHubbardRuns()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved dimer source changed; refresh runs before inspecting it");
      setDimerSelection({summary,result,stateIndex:0});
    }catch(error){setMessage(`Dimer ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectChain(summary:BoseChainRunSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setChainSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseChainRun(summary.runId);
      const current=(await bridge.listBoseChainRuns()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved chain source changed; refresh runs before inspecting it");
      setChainSelection({summary,result,stateIndex:0});
    }catch(error){setMessage(`Chain ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectQuench(summary:BoseChainQuenchSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setQuenchSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseChainQuench(summary.runId);
      const current=(await bridge.listBoseChainQuenches()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved quench or parent source changed; refresh runs");
      setQuenchSelection({summary,result,sampleIndex:0});
    }catch(error){setMessage(`Quench ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectMeasurement(summary:BoseChainMeasurementSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setMeasurementSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseChainMeasurement(summary.runId);
      const current=(await bridge.listBoseChainMeasurements()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved measurement or parent source changed; refresh runs");
      setMeasurementSelection({summary,result});
    }catch(error){setMessage(`Measurement ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectOpen(summary:BoseChainOpenSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setOpenSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseChainOpenRun(summary.runId);
      const current=(await bridge.listBoseChainOpenRuns()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved open-chain run or parent source changed; refresh runs");
      setOpenSelection({summary,result});
    }catch(error){setMessage(`Open chain ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectTrajectory(summary:BoseChainTrajectorySummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setTrajectorySelection(null);setMessage("");
    try {
      const result=await bridge.getBoseChainTrajectories(summary.runId);
      const current=(await bridge.listBoseChainTrajectories()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved trajectory or parent changed; refresh runs");
      const baseline=await bridge.getBoseChainOpenRun(result.baseline.runId);
      setTrajectorySelection({summary,result,baseline});
    }catch(error){setMessage(`Trajectory ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectObservation(summary:BoseChainObservationSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setObservationSelection(null);setMessage("");
    try {
      const result=await bridge.getBoseChainObservations(summary.runId);
      const current=(await bridge.listBoseChainObservations()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)throw new Error("Saved observation or parent changed; refresh runs");
      const trajectory=await bridge.getBoseChainTrajectories(result.source.trajectoryRunId);
      setObservationSelection({summary,result,trajectory});
    }catch(error){setMessage(`Observation ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectPhoton(summary:BoseChainPhotonProxySummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setPhotonSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseChainPhotonProxy(summary.runId);
      const current=(await bridge.listBoseChainPhotonProxies()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)
        throw new Error("Saved photon proxy or parent changed; refresh runs");
      const trajectory=await bridge.getBoseChainTrajectories(result.source.trajectoryRunId);
      setPhotonSelection({summary,result,trajectory});
    }catch(error){setMessage(`Photon proxy ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  async function inspectImage(summary:BoseChainImageSummary){
    if(dimerOpening)return;
    setDimerOpening(summary.runId);setImageSelection(null);setMessage("");
    try{
      const result=await bridge.getBoseChainImage(summary.runId);
      const current=(await bridge.listBoseChainImages()).find(item=>item.runId===summary.runId);
      if(!current||current.resultSha256!==summary.resultSha256)
        throw new Error("Saved image or parent changed; refresh runs");
      const trajectory=await bridge.getBoseChainTrajectories(result.source.trajectoryRunId);
      setImageSelection({summary,result,trajectory});
    }catch(error){setMessage(`Chain image ${summary.runId}: ${error instanceof Error?error.message:String(error)}`);}
    finally{setDimerOpening(null);}
  }
  return <section className="runs-page" data-testid="runs-page">
    <div className="panel runs-intro"><div><p className="eyebrow">DURABLE RUNS / QLAB-016</p><h2>Every completed calculation, accounted for.</h2>
      <p>Jobs, results, engine versions and SHA-256-verified numerical artifacts survive an app restart. Reopen, inspect provenance, or rerun a verified job as a new saved run. Portable .qrun bundles preserve exact source identities and parent hashes.</p></div>
      <div className="runs-intro-actions"><button type="button" onClick={() => void importBundle()} disabled={busy} data-testid="import-run-bundle">Import .qrun</button>
        <button type="button" className="text-button" onClick={() => void refresh()} disabled={busy}>Refresh runs ↻</button></div></div>
    <div className="panel runs-pins" data-testid="runs-pins"><div><p className="eyebrow">QLAB-UI-6 / SAVED RUN COMPARISON</p>
      <strong>A: {pins.a??"not pinned"}</strong><strong>B: {pins.b??"not pinned"}</strong>
      <small>Pins store run IDs only. A/B values are loaded and verified when Analysis opens.</small></div>
      <div><button type="button" onClick={()=>void pin("a",null)} disabled={!pins.a||pinning}>Clear A</button>
        <button type="button" onClick={()=>void pin("b",null)} disabled={!pins.b||pinning}>Clear B</button>
        <button type="button" className="run-open" onClick={onAnalyze} disabled={!pins.a||!pins.b||!onAnalyze} data-testid="open-comparison">Open A/B Analysis</button></div></div>
    {message && <p className="runs-message" role="status">{message}</p>}
    <section className="panel" data-testid="chain-image-runs"><p className="eyebrow">RBC-4F / VERIFIED SYNTHETIC IMAGE</p><h3>Saved chain pixel strips</h3>
      <p>Number- and parity-sensitive nine-pixel count records from verified conditional loss states, with exact finite-Fock posteriors.</p>
      {imageRuns.length===0?<p>No verified image records yet. Create one from a saved trajectory in the Atlas.</p>:
        <div className="runs-list">{imageRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-image-run">
          <div><strong>{item.shotCountPerSample} paths · samples {item.sampleIndices.map(i=>i+1).join(", ")} · s={item.signal}, β={item.background}, σ={item.sigma}</strong>
            <small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code>
            <code>Trajectory {item.trajectoryRunId} · SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectImage(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved pixel strips"}</button></div>
        </article>)}</div>}
      {imageSelection&&<BoseChainImageVisual key={imageSelection.result.runId} result={imageSelection.result} trajectory={imageSelection.trajectory}/>}
    </section>
    <section className="panel" data-testid="chain-photon-proxy-runs"><p className="eyebrow">RBC-4E / VERIFIED COUNT PROXY</p><h3>Saved photon-count proxies</h3>
      <p>Separate synthetic number-sensitive and parity-sensitive count windows from verified conditional loss states. No loss jump is treated as a detected photon.</p>
      {photonRuns.length===0?<p>No verified count proxies yet. Create one from a saved trajectory in the Atlas.</p>:
        <div className="runs-list">{photonRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-photon-proxy-run">
          <div><strong>{item.shotCountPerSample} paths · samples {item.sampleIndices.map(i=>i+1).join(", ")} · s={item.signal}, β={item.background}</strong>
            <small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code>
            <code>Trajectory {item.trajectoryRunId} · SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectPhoton(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved photon proxy"}</button></div>
        </article>)}</div>}
      {photonSelection&&<BoseChainPhotonProxyVisual key={photonSelection.result.runId} result={photonSelection.result} trajectory={photonSelection.trajectory}/>}
    </section>
    <section className="panel" data-testid="chain-observation-runs"><p className="eyebrow">RBC-4D / VERIFIED BOUNDED READOUT</p><h3>Saved trajectory observation records</h3>
      <p>Seeded number and parity alternatives with an explicit site response, tied to a verified quantum-jump trajectory run.</p>
      {observationRuns.length===0?<p>No verified observation records yet. Create one from a saved trajectory in the Atlas.</p>:
        <div className="runs-list">{observationRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-observation-run">
          <div><strong>{item.shotCountPerSample} paths · samples {item.sampleIndices.map(i=>i+1).join(", ")} · η={item.efficiency}, f={item.falsePositive}</strong>
            <small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code>
            <code>Trajectory {item.trajectoryRunId} · SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectObservation(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved observations"}</button></div>
        </article>)}</div>}
      {observationSelection&&<BoseChainObservationVisual key={observationSelection.result.runId} result={observationSelection.result} trajectory={observationSelection.trajectory}/>}
    </section>
    <section className="panel" data-testid="chain-trajectory-runs"><p className="eyebrow">RBC-4C / VERIFIED CONDITIONAL LOSS</p><h3>Saved quantum-jump trajectories</h3>
      <p>Seeded one-body loss histories from three-site N=2 quench frames. Each saved path replays against its verified Lindblad parent before it opens.</p>
      {trajectoryRuns.length===0?<p>No verified trajectory runs yet. Create one from a saved loss continuation in the Atlas.</p>:
        <div className="runs-list">{trajectoryRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-trajectory-run">
          <div><strong>{item.trajectoryCount} paths · seed {item.seed} · g={item.rate} · frame {item.sampleIndex+1}</strong>
            <small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code>
            <code>Quench {item.sourceRunId} · Lindblad {item.baselineRunId} · SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectTrajectory(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved trajectories"}</button>
            {onViewChainQuenchScene&&<button type="button" onClick={()=>onViewChainQuenchScene(item.sourceRunId,item.sampleIndex)}>View source frame in Scenes ↗</button>}</div>
        </article>)}</div>}
      {trajectorySelection&&<BoseChainTrajectoryVisual key={trajectorySelection.result.runId} result={trajectorySelection.result} baseline={trajectorySelection.baseline}/>}
    </section>
    <section className="panel" data-testid="chain-open-runs"><p className="eyebrow">RBC-4B / VERIFIED OPEN CHAIN</p><h3>Saved Bose–Hubbard Lindblad runs</h3>
      <p>Local dephasing or one-body loss, each continuing one exact verified quench frame. Stored density matrices and observables are rechecked on reopen.</p>
      {openRuns.length===0?<p>No verified open-chain runs yet. Open a saved quench frame in the Atlas to create one.</p>:
        <div className="runs-list">{openRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-open-run">
          <div><strong>L={item.sites}, {item.channel}, g={item.rate}, frame {item.sampleIndex+1}</strong>
            <small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code>
            <code>Parent {item.sourceRunId} · result SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectOpen(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved open chain"}</button>
            {onViewChainQuenchScene&&<button type="button" onClick={()=>onViewChainQuenchScene(item.sourceRunId,item.sampleIndex)}>View source frame in Scenes ↗</button>}</div>
        </article>)}</div>}
      {openSelection&&<div data-testid="chain-open-run-inspection"><p>Verified source SHA-256 <code>{openSelection.summary.sourceResultSha256}</code></p>
        <BoseChainOpenVisual key={openSelection.result.runId} result={openSelection.result}/></div>}
    </section>
    <section className="panel" data-testid="chain-measurement-runs"><p className="eyebrow">RBC-4A / IDEAL READOUT</p><h3>Saved Bose–Hubbard measurements</h3>
      <p>Exact number and parity probabilities plus reproducible synthetic shots, bound to one verified quench frame.</p>
      {measurementRuns.length===0?<p>No verified measurement runs yet. Create one from a saved quench frame in the Atlas.</p>:
        <div className="runs-list">{measurementRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-measurement-run">
          <div><strong>L={item.sites}, frame {item.sampleIndex+1}, t={item.time.toFixed(3)} ℏ/J · {item.shotCount} shots</strong>
            <small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code>
            <code>Parent {item.sourceRunId} · result SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectMeasurement(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved measurement"}</button>
            {onViewChainQuenchScene&&<button type="button" onClick={()=>onViewChainQuenchScene(item.sourceRunId,item.sampleIndex)}>View source frame in Scenes ↗</button>}</div>
        </article>)}</div>}
      {measurementSelection&&<div data-testid="chain-measurement-run-inspection"><p>Verified source SHA-256 <code>{measurementSelection.summary.sourceResultSha256}</code></p>
        <BoseChainMeasurementVisual key={measurementSelection.result.runId} result={measurementSelection.result}/></div>}
    </section>
    <section className="panel" data-testid="chain-quench-runs"><p className="eyebrow">RBC-3B / SOURCE-BOUND TIME SAMPLES</p><h3>Saved Bose–Hubbard chain quenches</h3>
      <p>Each recorded frame is tied to a verified initial ground-state run. Changed parent or quench bytes withhold the values and scenes.</p>
      {quenchRuns.length===0?<p>No verified chain quenches yet. Open Bose–Hubbard in the Atlas to create one.</p>:
        <div className="runs-list">{quenchRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-quench-run">
          <div><strong>L={item.sites}, U/J {item.initialRatio}→{item.targetRatio}, {item.samples} frames</strong><small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code><code>Parent {item.sourceRunId} · result SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectQuench(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved quench"}</button>
            {onViewChainQuenchScene&&<button type="button" onClick={()=>onViewChainQuenchScene(item.runId,0)}>View first frame in Scenes ↗</button>}</div>
        </article>)}</div>}
      {quenchSelection&&<div className="run-provenance" data-testid="chain-quench-run-inspection"><h4>Verified saved quench · {quenchSelection.result.runId}</h4>
        <p>Source SHA-256 <code>{quenchSelection.summary.sourceResultSha256}</code> · result SHA-256 <code>{quenchSelection.summary.resultSha256}</code></p>
        <label>Recorded frame <input aria-label="Saved quench frame" type="range" min="0" max={quenchSelection.result.rows.length-1} value={quenchSelection.sampleIndex} onChange={event=>setQuenchSelection(current=>current?{...current,sampleIndex:Number(event.target.value)}:null)}/></label>
        <p>t={quenchSelection.result.rows[quenchSelection.sampleIndex].time.toFixed(3)} ℏ/J · occupations {quenchSelection.result.rows[quenchSelection.sampleIndex].occupation.map(v=>v.toFixed(4)).join(" / ")} bosons per site.</p>
        <p>Max norm drift {quenchSelection.result.diagnostics.maximumNormDrift.toExponential(2)} · max energy drift {quenchSelection.result.diagnostics.maximumEnergyDriftJ.toExponential(2)} J.</p>
        {onViewChainQuenchScene&&<button type="button" onClick={()=>onViewChainQuenchScene(quenchSelection.result.runId,quenchSelection.sampleIndex)}>View this recorded frame in Scenes ↗</button>}
      </div>}
    </section>
    <BoseChainEntanglementRuns bridge={bridge} onViewScene={onViewChainQuenchScene}/>
    <BoseChainBackactionRuns bridge={bridge} onViewScene={onViewChainQuenchScene}/>
    <MonitoredDimerRuns bridge={bridge}/>
    <PreparationRuns bridge={bridge}/>
    <section className="panel" data-testid="chain-runs"><p className="eyebrow">RBC-3 / SEPARATE VERIFIED RUN CONTRACT</p><h3>Saved Bose–Hubbard chain runs</h3>
      <p>Three to five open sites, fixed N. Open a run to recheck its saved eigenvectors and correlations before showing values.</p>
      {chainRuns.length===0?<p>No verified chain runs yet. Open Bose–Hubbard in the Atlas to create one.</p>:
        <div className="runs-list">{chainRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-chain-run">
          <div><strong>L={item.sites}, N={item.particles}, U/J={item.interactionRatio}</strong><small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code><code>Result SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectChain(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved chain"}</button>
            {onViewChainScene&&<button type="button" onClick={()=>onViewChainScene(item.runId,0)}>View ground state in Scenes ↗</button>}</div>
        </article>)}</div>}
      {chainSelection&&<div className="run-provenance" data-testid="chain-run-inspection"><h4>Verified saved chain · {chainSelection.result.runId}</h4>
        <p>Result SHA-256 <code>{chainSelection.summary.resultSha256}</code></p>
        <label>Eigenstate <select aria-label="Saved chain eigenstate" value={chainSelection.stateIndex} onChange={event=>setChainSelection(current=>current?{...current,stateIndex:Number(event.target.value)}:null)}>
          {chainSelection.result.states.map(state=><option key={state.index} value={state.index}>{state.index}</option>)}</select></label>
        <p>Energy: {chainSelection.result.spectrum.energies[chainSelection.stateIndex].toFixed(6)} J; gap: {chainSelection.result.spectrum.gap.toFixed(6)} J.</p>
        <p>Occupations: {chainSelection.result.states[chainSelection.stateIndex].occupation.map(value=>value.toFixed(6)).join(" / ")} bosons per site.</p>
        <p>Nearest-neighbor one-body coherence: {chainSelection.result.states[chainSelection.stateIndex].oneBody.slice(0,-1).map((row,i)=>row[i+1].toFixed(6)).join(" / ")} bosons.</p>
        <p>Nearest-neighbor connected number correlation: {chainSelection.result.states[chainSelection.stateIndex].connectedDensity.slice(0,-1).map((row,i)=>row[i+1].toFixed(6)).join(" / ")} bosons².</p>
        {onViewChainScene&&<button type="button" onClick={()=>onViewChainScene(chainSelection.result.runId,chainSelection.stateIndex)}>View selected state in Scenes ↗</button>}
      </div>}
    </section>
    <section className="panel" data-testid="dimer-runs"><p className="eyebrow">EXPERIMENTAL / SEPARATE VERIFIED RUN CONTRACT</p><h3>Saved Bose–Hubbard dimer runs</h3>
      <p>Fixed-N, two-site results. Open a saved run to recheck its exact source before showing numerical values. These runs do not enter the standard A/B comparison.</p>
      {dimerRuns.length===0?<p>{busy?"Loading saved dimer runs…":"No verified dimer runs yet. Open Bose–Hubbard in the Hamiltonian Atlas to create one."}</p>:
        <div className="runs-list">{dimerRuns.map(item=><article className="run-row" key={item.runId} data-testid="saved-dimer-run">
          <div><strong>N={item.particles}, U/J={item.interactionRatio}</strong><small>{new Date(item.computedAt).toLocaleString()}</small><code>{item.runId}</code><code>Result SHA-256 {item.resultSha256}</code></div>
          <div className="run-exports"><button type="button" disabled={!!dimerOpening} onClick={()=>void inspectDimer(item)}>{dimerOpening===item.runId?"Verifying…":"Inspect saved dimer"}</button>
            {onOpenDimer&&<button type="button" onClick={()=>onOpenDimer(item.runId)}>Open in Atlas ↗</button>}
            {onOpenDimerTheory&&<button type="button" onClick={()=>onOpenDimerTheory(item.runId)}>Open in Theory ↗</button>}</div>
        </article>)}</div>}
      {dimerSelection&&<div className="run-provenance" data-testid="dimer-run-inspection"><h4>Verified saved dimer · {dimerSelection.result.runId}</h4>
        <p>Result SHA-256 <code>{dimerSelection.summary.resultSha256}</code></p>
        <label>Eigenstate <select aria-label="Saved dimer eigenstate" value={dimerSelection.stateIndex} onChange={event=>setDimerSelection(current=>current?{...current,stateIndex:Number(event.target.value)}:null)}>
          {dimerSelection.result.states.map(state=><option key={state.index} value={state.index}>{state.index}</option>)}</select></label>
        <p>Energy: {dimerSelection.result.spectrum.energies[dimerSelection.stateIndex].toFixed(6)} {dimerSelection.result.spectrum.energyUnits}; gap: {dimerSelection.result.spectrum.gap.toFixed(6)} {dimerSelection.result.spectrum.energyUnits}.</p>
        <p>Occupations: {dimerSelection.result.states[dimerSelection.stateIndex].occupation.map(value=>value.toFixed(6)).join(" / ")} {dimerSelection.result.units.occupation}. Number variance: {dimerSelection.result.states[dimerSelection.stateIndex].numberVariance.map(value=>value.toFixed(6)).join(" / ")} {dimerSelection.result.units.numberVariance}.</p>
        <p>One-body coherence: {dimerSelection.result.states[dimerSelection.stateIndex].oneBodyCoherence.toFixed(6)} {dimerSelection.result.units.oneBodyCoherence}.</p>
        {onViewDimerScene&&<button type="button" onClick={()=>onViewDimerScene(dimerSelection.result.runId,dimerSelection.stateIndex)}>View selected state in Scenes ↗</button>}
      </div>}
    </section>
    {runs.length === 0 ? <div className="panel runs-empty">{busy ? "Loading saved runs…" : "No saved runs yet. Run any laboratory to create one."}</div> :
      <div className="runs-list">{runs.map(run => <article className="panel run-row" key={run.runId} data-testid="saved-run">
        <div><p className="eyebrow">{run.operation.toUpperCase()} / {run.model}</p><h3>{run.model.replaceAll("_", " ")}</h3>
          <small>{new Date(run.computedAt).toLocaleString()} · {run.engine} {run.engineVersion} · {run.durationMs.toFixed(1)} ms</small>
          <code>{run.runId} · {run.artifactSha256 ? `${run.artifactSha256.slice(0, 16)}…` : "inline result"}</code>
          {run.parentRunId&&<small>Re-run of {run.parentRunId}</small>}</div>
        <div className="run-exports"><button type="button" aria-label={`Pin A ${run.runId}`} aria-pressed={pins.a===run.runId} disabled={pinning||pins.b===run.runId} onClick={()=>void pin("a",run.runId)}>{pins.a===run.runId?"A pinned":"Pin A"}</button>
          <button type="button" aria-label={`Pin B ${run.runId}`} aria-pressed={pins.b===run.runId} disabled={pinning||pins.a===run.runId} onClick={()=>void pin("b",run.runId)}>{pins.b===run.runId?"B pinned":"Pin B"}</button>
          <button type="button" aria-label={`Inspect provenance ${run.runId}`} aria-expanded={inspection?.summary.runId===run.runId}
            disabled={!!inspecting||rerunning} onClick={()=>void inspectOne(run.runId)}>{inspecting===run.runId?"Verifying…":inspection?.summary.runId===run.runId?"Close provenance":"Provenance / rerun"}</button>
          {onViewScene&&(run.operation==="topology"?topologyScenes[run.runId]?.standard:supportsScene(run.operation,run.model))&&
            <button type="button" aria-label={`View scene ${run.runId}`} onClick={()=>onViewScene(run.runId,"standard")}>View in Scenes</button>}
          {onViewScene&&run.operation==="topology"&&topologyScenes[run.runId]?.bands&&
            <button type="button" aria-label={`View bands scene ${run.runId}`} onClick={()=>onViewScene(run.runId,"bands")}>View bands</button>}
          {onViewScene&&run.operation==="topology"&&topologyScenes[run.runId]?.invariant&&
            <button type="button" aria-label={`View Kitaev bulk invariant ${run.runId}`} onClick={()=>onViewScene(run.runId,"invariant")}>View bulk invariant</button>}
          {onViewScene&&run.operation==="topology"&&topologyScenes[run.runId]?.strip&&
            <button type="button" aria-label={`View Hofstadter finite strip ${run.runId}`} onClick={()=>onViewScene(run.runId,"strip")}>View finite strip</button>}
          {run.operation==="diagonalize"&&onOpenSpectrum&&
          <button type="button" className="run-open" aria-label={`Open spectrum ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"spectrum")}>{opening===run.runId?"Opening…":"Open spectrum"}</button>}
          {run.operation==="evolve"&&evolutionLabel(run.model)&&(onOpenEvolution||(run.model==="driven_two_level"&&onOpenRabi))&&
          <button type="button" className="run-open" aria-label={`Open ${run.model==="driven_two_level"?"Rabi":evolutionLabel(run.model)} evolution ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,onOpenEvolution?"evolution":"rabi")}>{opening===run.runId?"Opening…":`Open ${run.model==="driven_two_level"?"Rabi":evolutionLabel(run.model)} evolution`}</button>}
          {run.operation==="cavity"&&cavityLabel(run.model)&&onOpenCavity&&
          <button type="button" className="run-open" aria-label={`Open ${cavityLabel(run.model)} cavity ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"cavity")}>{opening===run.runId?"Opening…":`Open ${cavityLabel(run.model)} cavity`}</button>}
          {run.operation==="lindblad"&&run.model==="open_jaynes_cummings"&&onOpenLindblad&&
          <button type="button" className="run-open" aria-label={`Open Lindblad dynamics ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"lindblad")}>{opening===run.runId?"Opening…":"Open Lindblad dynamics"}</button>}
          {run.operation==="circuit"&&run.model==="transmon"&&onOpenCircuit&&
          <button type="button" className="run-open" aria-label={`Open Transmon circuit ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"circuit")}>{opening===run.runId?"Opening…":"Open Transmon circuit"}</button>}
          {run.operation==="many_body"&&run.model==="ising_chain"&&onOpenManyBody&&
          <button type="button" className="run-open" aria-label={`Open Ising chain ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"many_body")}>{opening===run.runId?"Opening…":"Open Ising chain"}</button>}
          {run.operation==="sweep"&&evolutionLabel(run.model)&&onOpenSweep&&
          <button type="button" className="run-open" aria-label={`Open ${evolutionLabel(run.model)} final-population sweep ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"sweep")}>{opening===run.runId?"Opening…":`Open ${evolutionLabel(run.model)} final-population sweep`}</button>}
          {run.operation==="topology"&&(run.model==="ssh"||run.model==="qwz")&&onOpenTopology&&
          <button type="button" className="run-open" aria-label={`Open ${run.model.toUpperCase()} topology ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"topology")}>{opening===run.runId?"Opening…":`Open ${run.model.toUpperCase()} topology`}</button>}
          {run.operation==="orbital"&&run.model==="hydrogenic"&&onOpenOrbital&&
          <button type="button" className="run-open" aria-label={`Open hydrogenic orbital ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"orbital")}>{opening===run.runId?"Opening…":"Open hydrogenic orbital"}</button>}
          {(["oscillator","oscillator_evolve","oscillator_drive","oscillator_pulse","oscillator_damped","oscillator_parametric","oscillator_anharmonic"] as string[]).includes(run.operation)&&onOpenOscillator&&
          <button type="button" className="run-open" aria-label={`Open ${run.operation} ${run.runId}`} disabled={!!opening}
            onClick={()=>void openOne(run.runId,"oscillator")}>{opening===run.runId?"Opening…":`Open ${run.operation.replaceAll("_"," ")}`}</button>}
          {(["csv", "svg", "manifest", "html"] as const).map(format =>
          <button type="button" key={format} aria-label={`Export ${format.toUpperCase()} ${run.runId}`} onClick={() => void exportOne(run.runId, format)}>{format.toUpperCase()}</button>)}
          {onFigure&&<button type="button" aria-label={`Figure ${run.runId}`} onClick={()=>onFigure(run.runId)}>Figure</button>}
          <button type="button" aria-label={`Export study report ${run.runId}`} data-testid={`export-study-report-${run.runId}`}
            onClick={()=>void exportReport(run.runId)}>Study report</button>
          <button type="button" aria-label={`Export portable run ${run.runId}`} onClick={()=>void exportBundle(run.runId)}>.qrun</button>
          <button type="button" aria-label={`Export redacted support bundle ${run.runId}`} data-testid={`export-run-support-${run.runId}`}
            onClick={()=>void exportSupport(run.runId)}>Support JSON</button></div>
        {inspection?.summary.runId===run.runId&&<div className="run-provenance" data-testid="run-provenance">
          <p className="eyebrow">QLAB-UI-7 / HASH-VERIFIED SOURCE RUN</p>
          <div className="run-provenance-grid">
            <div><strong>Stored input</strong><code>Job {inspection.job.jobId}</code><code>{inspection.job.schema} · {inspection.job.operation} · {inspection.job.engine}</code>
              <code>Model {inspection.job.model.type}</code><code>Job SHA-256 {inspection.hashes.job}</code></div>
            <div><strong>Stored environment</strong><code>Worker {inspection.provenance.workerVersion} · Python {inspection.provenance.pythonVersion}</code>
              <code>Engine {inspection.summary.engine} {inspection.summary.engineVersion}{"device" in inspection.engine&&inspection.engine.device?` · ${inspection.engine.device}`:""}</code>
              <code>Computed {inspection.provenance.computedAt} · {inspection.provenance.durationMs.toFixed(1)} ms</code></div>
            <div><strong>Result and lineage</strong><code>Result SHA-256 {inspection.hashes.result}</code>
              <code>Artifact SHA-256 {inspection.hashes.artifact??"inline result (no binary artifact)"}</code>
              <code>Parent {inspection.lineage?.parentRunId??"none"}{inspection.lineageStatus?` · ${inspection.lineageStatus==="verified-parent"?"verified locally":"not present locally"}`:""}</code>
              {inspection.lineage&&<><code>Parent job SHA-256 {inspection.lineage.parentJobSha256}</code>
                <code>Parent result SHA-256 {inspection.lineage.parentResultSha256}</code></>}</div>
          </div>
          {validatedRun?.result.runId===run.runId&&<section data-testid="run-validation-dashboard">
            <h4>Numerical validation dashboard</h4>
            <p>Saved evidence and independently derived diagnostics are listed by scope. Unavailable means the source did not record enough data for that check.</p>
            {savedRunValidation(validatedRun).map(check=><div key={check.name} className="key-value">
              <span>{check.name}</span><strong>{check.status}</strong><small>{check.detail}</small></div>)}
          </section>}
          {(()=>{const origin=canonicalAtlasOrigin(inspection.job);return origin&&<div className="atlas-binding" data-testid="run-atlas-origin">
            <strong>Exact canonical Atlas binding</strong><p>{origin.entry.name} · {origin.section} · pinned revision <code>{origin.revision}</code></p>
            <p>The verified stored job matches this entry's source and canonical parameters exactly.</p>
            {onOpenAtlas&&<button type="button" onClick={()=>onOpenAtlas(origin.id)}>Open Atlas entry ↗</button>}
          </div>})()}
          <details><summary>Exact stored job JSON (model, solver and source)</summary><pre>{JSON.stringify(inspection.job,null,2)}</pre></details>
          <p>Source preset or Atlas revision is shown only if it was recorded in the job; older jobs may not contain one. Rerun changes only the job ID. Numerical results may differ across worker, engine, device or hardware versions.</p>
          {inspection.preflight.differences.length>0&&<div role="status"><strong>Environment differences</strong><ul>{inspection.preflight.differences.map(value=><li key={value}>{value}</li>)}</ul></div>}
          {inspection.preflight.reason&&<p role="status">Rerun unavailable: {inspection.preflight.reason}</p>}
          <button type="button" className="run-open" data-testid="rerun-saved" disabled={!inspection.preflight.ready||rerunning}
            onClick={()=>void rerunOne()}>{rerunning?"Running stored inputs…":"Re-run stored inputs as new run"}</button>
        </div>}
      </article>)}</div>}
  </section>;
}
