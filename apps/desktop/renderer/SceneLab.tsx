import React, { useEffect, useRef, useState } from "react";
import type { QuantumBridge, RunSummary } from "../../../packages/contracts";
import type { BoseHubbardBridge, BoseHubbardRunSummary } from "../../../packages/contracts/bose-hubbard";
import type { BoseChainBridge, BoseChainRunSummary } from "../../../packages/contracts/bose-chain";
import type { SpatialDoubleWellBridge, SpatialDoubleWellSummary } from "../../../packages/contracts/spatial-double-well";
import type { BoseChainQuenchBridge, BoseChainQuenchSummary } from "../../../packages/contracts/bose-chain-quench";
import type { BoseChainEntanglementBridge, BoseChainEntanglementResult,
  BoseChainEntanglementSummary } from "../../../packages/contracts/bose-chain-entanglement";
import { BoseChainEntanglementVisual } from "./BoseChainEntanglementLab";
import type { BoseChainBackactionBridge, BoseChainBackactionResult,
  BoseChainBackactionSummary } from "../../../packages/contracts/bose-chain-backaction";
import { BoseChainBackactionVisual } from "./BoseChainBackactionLab";
import type { ScenePayload } from "../../../packages/quantum-scene";
import type { SceneHandoffReceipt } from "../../../packages/quantum-scene/handoff";
import { supportsScene } from "../../../packages/quantum-scene/from-result";
import type {
  LatticeFamily,
  SceneExampleRequest,
} from "../../../packages/quantum-scene/examples";
import { SceneViewer,browserSceneDigest } from "../../../packages/quantum-3d/SceneViewer";
import {SceneChunkLoader} from "../../../packages/quantum-scene/stream";
import { FieldViewer } from "../../../packages/quantum-3d/FieldViewer";
import {StreamViewer,type SceneStreamSource} from "../../../packages/quantum-3d/StreamViewer";
import {sceneFocusForLaunch,type SceneLaunch} from "./scene-bridge";
import "../../../packages/quantum-3d/scene.css";

export function SceneLab({ bridge,launch,onOpenDimer,onOpenSpatialWell }: { bridge: QuantumBridge & BoseHubbardBridge & BoseChainBridge & SpatialDoubleWellBridge & BoseChainQuenchBridge & BoseChainEntanglementBridge & BoseChainBackactionBridge;launch?:SceneLaunch|null;onOpenDimer?:()=>void;onOpenSpatialWell?:()=>void }) {
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [dimerRuns, setDimerRuns] = useState<BoseHubbardRunSummary[]>([]);
  const [chainRuns, setChainRuns] = useState<BoseChainRunSummary[]>([]);
  const [wellRuns, setWellRuns] = useState<SpatialDoubleWellSummary[]>([]);
  const [quenchRuns, setQuenchRuns] = useState<BoseChainQuenchSummary[]>([]);
  const [entanglementRuns, setEntanglementRuns] = useState<BoseChainEntanglementSummary[]>([]);
  const [entanglementResult, setEntanglementResult] = useState<BoseChainEntanglementResult|null>(null);
  const [entanglementCut, setEntanglementCut] = useState(1);
  const [backactionRuns,setBackactionRuns]=useState<BoseChainBackactionSummary[]>([]);
  const [backactionRunId,setBackactionRunId]=useState("");
  const [backactionResult,setBackactionResult]=useState<BoseChainBackactionResult|null>(null);
  const [quenchRunId, setQuenchRunId] = useState(launch?.source==="bose_chain_quench"?launch.runId:"");
  const [quenchSampleIndex, setQuenchSampleIndex] = useState(launch?.source==="bose_chain_quench"?launch.stateIndex??0:0);
  const [chainRunId, setChainRunId] = useState(launch?.source==="bose_chain"?launch.runId:"");
  const [chainStateIndex, setChainStateIndex] = useState(launch?.source==="bose_chain"?launch.stateIndex??0:0);
  const [wellRunId, setWellRunId] = useState(launch?.source==="spatial_double_well"?launch.runId:"");
  const [wellSampleIndex, setWellSampleIndex] = useState(launch?.source==="spatial_double_well"?launch.stateIndex??0:0);
  const [dimerRunId, setDimerRunId] = useState(launch?.source==="bose_hubbard"?launch.runId:"");
  const [dimerStateIndex, setDimerStateIndex] = useState(launch?.stateIndex??0);
  const [runId, setRunId] = useState(launch?.source?"":launch?.runId??"");
  const [savedPayload, setPayload] = useState<ScenePayload | null>(null);
  const [dimerPayload, setDimerPayload] = useState<ScenePayload | null>(null);
  const [chainPayload, setChainPayload] = useState<ScenePayload | null>(null);
  const [wellPayload, setWellPayload] = useState<ScenePayload | null>(null);
  const [quenchPayload, setQuenchPayload] = useState<ScenePayload | null>(null);
  const [imported, setImported] = useState<ScenePayload | null>(null);
  const [source, setSource] = useState<"saved" | "bose_hubbard" | "bose_chain" | "bose_chain_quench" | "spatial_double_well" | "bundle" | "example"|"stream">(launch?.source??"saved");
  const [stream,setStream]=useState<(SceneStreamSource&{id:string})|null>(null);
  const [example, setExample] = useState<{
    request: SceneExampleRequest;
    payload: ScenePayload;
  } | null>(null);
  const [family, setFamily] = useState<LatticeFamily>("square"),
    [repeats, setRepeats] = useState(["3", "3", "1"]);
  const [view,setView]=useState<"real"|"reciprocal">("real");
  const [savedView,setSavedView]=useState<"standard"|"bands"|"wilson"|"invariant"|"strip">(launch?.view??"standard");
  const [intent,setIntent]=useState<SceneLaunch|null>(launch??null);
  const payload =
    source === "stream"?null:source === "example"
      ? (example?.payload ?? null)
      : source === "bundle"
        ? imported
        : source === "bose_hubbard" ? dimerPayload : source === "bose_chain" ? chainPayload
          : source === "bose_chain_quench" ? quenchPayload : source === "spatial_double_well" ? wellPayload : savedPayload;
  const selectedChain = chainRuns.find(row => row.runId === chainRunId);
  const selectedQuench = quenchRuns.find(row => row.runId === quenchRunId);
  const selectedWell = wellRuns.find(row => row.runId === wellRunId);
  const selectedEntanglement = entanglementRuns.find(row => row.sourceRunId===quenchRunId &&
    row.sourceResultSha256===selectedQuench?.resultSha256);
  const matchingBackactions=backactionRuns.filter(row=>row.sourceRunId===quenchRunId&&
    row.sourceResultSha256===selectedQuench?.resultSha256&&row.sampleIndex===quenchSampleIndex);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [handoff,setHandoff]=useState<SceneHandoffReceipt|null>(null);
  const sequence = useRef(0);
  const dimerSequence = useRef(0);
  const chainSequence = useRef(0);
  const quenchSequence = useRef(0);
  const wellSequence = useRef(0);
  async function refresh() {
    try {
      const values = (await bridge.listRuns()).filter((r) =>
        supportsScene(r.operation, r.model),
      );
      setRuns(values);
      const dimers = await bridge.listBoseHubbardRuns();
      setDimerRuns(dimers);
      setDimerRunId(current => dimers.some(row=>row.runId===current)?current:dimers[0]?.runId??"");
      const chains = await bridge.listBoseChainRuns();
      setChainRuns(chains);
      const wells = await bridge.listSpatialDoubleWellRuns();
      setWellRuns(wells);
      setWellRunId(current => wells.some(row => row.runId === current) ? current : wells[0]?.runId ?? "");
      setChainRunId(current => chains.some(row=>row.runId===current)?current:chains[0]?.runId??"");
      const quenches = await bridge.listBoseChainQuenches();
      setQuenchRuns(quenches);
      setEntanglementRuns(await bridge.listBoseChainEntanglements());
      setBackactionRuns(await bridge.listBoseChainBackactions());
      setQuenchRunId(current => quenches.some(row=>row.runId===current)?current:quenches[0]?.runId??"");
      setRunId((current) =>
        values.some((r) => r.runId === current)
          ? current
          : (values[0]?.runId || ""),
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }
  useEffect(() => {
    void refresh();
  }, [bridge]);
  useEffect(()=>{
    if(!launch)return;
    if (launch.source==="bose_hubbard") {
      setDimerRunId(launch.runId);setDimerStateIndex(launch.stateIndex??0);
      setSource("bose_hubbard");setIntent(null);
    } else if (launch.source==="bose_chain") {
      setChainRunId(launch.runId);setChainStateIndex(launch.stateIndex??0);
      setSource("bose_chain");setIntent(null);
    } else if (launch.source==="bose_chain_quench") {
      setQuenchRunId(launch.runId);setQuenchSampleIndex(launch.stateIndex??0);
      setSource("bose_chain_quench");setIntent(null);
    } else if (launch.source==="spatial_double_well") {
      setWellRunId(launch.runId);setWellSampleIndex(launch.stateIndex??0);
      setSource("spatial_double_well");setIntent(null);
    } else {
      setRunId(launch.runId);setSavedView(launch.view);setSource("saved");setIntent(launch);
    }
  },[launch?.nonce]);
  useEffect(() => {
    const request = ++wellSequence.current;
    if (source !== "spatial_double_well") return;
    setWellPayload(null); setHandoff(null); setMessage("");
    if (!wellRunId) { setBusy(false); return; }
    setBusy(true);
    void bridge.getSpatialDoubleWellScene(wellRunId, wellSampleIndex)
      .then(value => { if (request === wellSequence.current) setWellPayload(value); })
      .catch(error => { if (request === wellSequence.current) setMessage(error instanceof Error ? error.message : String(error)); })
      .finally(() => { if (request === wellSequence.current) setBusy(false); });
    return () => { wellSequence.current++; };
  }, [bridge, wellRunId, wellSampleIndex, source]);
  const linked=source==="saved"&&payload?sceneFocusForLaunch(payload,intent):null;
  useEffect(() => {
    const request = ++sequence.current;
    if (source !== "saved") return;
    setPayload(null);
    setHandoff(null);
    setMessage("");
    if (!runId) {
      setBusy(false);
      return;
    }
    setBusy(true);
    void bridge
      .getScene(runId,savedView)
      .then((value) => {
        if (request === sequence.current) setPayload(value);
      })
      .catch((error) => {
        if (request === sequence.current)
          setMessage(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (request === sequence.current) setBusy(false);
      });
    return () => {
      sequence.current++;
    };
  }, [bridge, runId, source,savedView]);
  useEffect(() => {
    const request = ++dimerSequence.current;
    if (source !== "bose_hubbard") return;
    setDimerPayload(null); setHandoff(null); setMessage("");
    if (!dimerRunId) { setBusy(false); return; }
    setBusy(true);
    void bridge.getBoseHubbardScene(dimerRunId,dimerStateIndex)
      .then(value => { if (request===dimerSequence.current) setDimerPayload(value); })
      .catch(error => { if (request===dimerSequence.current) setMessage(error instanceof Error?error.message:String(error)); })
      .finally(() => { if (request===dimerSequence.current) setBusy(false); });
    return () => { dimerSequence.current++; };
  },[bridge,dimerRunId,dimerStateIndex,source]);
  useEffect(() => {
    const request = ++chainSequence.current;
    if (source !== "bose_chain") return;
    setChainPayload(null); setHandoff(null); setMessage("");
    if (!chainRunId) { setBusy(false); return; }
    setBusy(true);
    void bridge.getBoseChainScene(chainRunId,chainStateIndex)
      .then(value => { if (request===chainSequence.current) setChainPayload(value); })
      .catch(error => { if (request===chainSequence.current) setMessage(error instanceof Error?error.message:String(error)); })
      .finally(() => { if (request===chainSequence.current) setBusy(false); });
    return () => { chainSequence.current++; };
  },[bridge,chainRunId,chainStateIndex,source]);
  useEffect(() => {
    const request = ++quenchSequence.current;
    if (source !== "bose_chain_quench") return;
    setQuenchPayload(null); setHandoff(null); setMessage("");
    if (!quenchRunId) { setBusy(false); return; }
    setBusy(true);
    void bridge.getBoseChainQuenchScene(quenchRunId,quenchSampleIndex)
      .then(value => { if (request===quenchSequence.current) setQuenchPayload(value); })
      .catch(error => { if (request===quenchSequence.current) setMessage(error instanceof Error?error.message:String(error)); })
      .finally(() => { if (request===quenchSequence.current) setBusy(false); });
    return () => { quenchSequence.current++; };
  },[bridge,quenchRunId,quenchSampleIndex,source]);
  useEffect(() => {
    let active = true;
    setEntanglementResult(null);
    if (source !== "bose_chain_quench" || !selectedEntanglement) return;
    void bridge.getBoseChainEntanglement(selectedEntanglement.runId)
      .then(value => { if (active) setEntanglementResult(value); })
      .catch(error => { if (active) setMessage(error instanceof Error?error.message:String(error)); });
    return () => { active = false; };
  }, [bridge, source, quenchRunId, quenchSampleIndex, selectedEntanglement?.runId]);
  useEffect(()=>{
    setBackactionRunId(current=>matchingBackactions.some(row=>row.runId===current)?
      current:matchingBackactions[0]?.runId??"");
  },[quenchRunId,quenchSampleIndex,backactionRuns,selectedQuench?.resultSha256]);
  useEffect(()=>{
    let active=true;setBackactionResult(null);
    if(source!=="bose_chain_quench"||!backactionRunId)return;
    void bridge.getBoseChainBackaction(backactionRunId)
      .then(value=>{if(active)setBackactionResult(value);})
      .catch(error=>{if(active)setMessage(error instanceof Error?error.message:String(error));});
    return()=>{active=false;};
  },[bridge,source,backactionRunId,quenchSampleIndex]);
  async function importScene() {
    setBusy(true);
    setMessage("");
    try {
      const value = await bridge.importScene();
      if (value) {
        setImported(value);
        setSource("bundle");setIntent(null);
        setMessage("Opened verified scene bundle · read-only preview");
      } else setMessage("Scene import cancelled");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  async function exportScene(format:"regular"|"stream"="regular") {
    const current = runId;
    setBusy(true);
    try {
      const path = source === "bose_chain_quench" && payload
          ? await bridge.exportBoseChainQuenchScene(quenchRunId,quenchSampleIndex,payload.scene.provenance.resultSha256)
          : source === "spatial_double_well" && payload
          ? await bridge.exportSpatialDoubleWellScene(wellRunId,wellSampleIndex,payload.scene.provenance.resultSha256)
          : source === "bose_chain" && payload
          ? await bridge.exportBoseChainScene(chainRunId,chainStateIndex,payload.scene.provenance.resultSha256)
          : source === "bose_hubbard" && payload
          ? await bridge.exportBoseHubbardScene(dimerRunId,dimerStateIndex,payload.scene.provenance.resultSha256)
          :
        source === "example" && example
          ? await bridge.exportSceneExample(example.request)
          : await bridge.exportScene(current,savedView,format);
      setMessage(
        path
          ? `Exported verified scene bundle: ${path}`
          : "Scene export cancelled",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  async function prepareHandoff(){
    if(source!=="saved"||!payload)return;
    const current=runId,selectedView=savedView,sourceHash=payload.scene.provenance.resultSha256;
    setHandoff(null);setBusy(true);setMessage("");
    try{
      const receipt=await bridge.prepareSceneHandoff(current,selectedView,sourceHash);
      if(receipt){setHandoff(receipt);setMessage("External-viewer bundle re-opened and verified against this saved run");}
      else setMessage("External-viewer handoff cancelled");
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{setBusy(false);}
  }
  async function openInMath3D() {
    if ((source !== "saved" && source !== "bundle" && source !== "bose_hubbard" && source !== "bose_chain" && source !== "bose_chain_quench" && source !== "spatial_double_well") || !payload) return;
    const current = runId, selectedView = savedView, sourceHash = payload.scene.provenance.resultSha256;
    setHandoff(null); setBusy(true); setMessage("");
    try {
      if (source === "bundle") {
        const directory = await bridge.openImportedInMath3D();
        setMessage(directory
          ? "Math3D launched with the verified imported scene; it checks the bundle before displaying it."
          : "Math3D launch cancelled");
        return;
      }
      if (source === "bose_hubbard") {
        const directory = await bridge.openBoseHubbardInMath3D(dimerRunId,dimerStateIndex,sourceHash);
        setMessage(directory ? "Math3D launched with the verified dimer scene." : "Math3D launch cancelled");
        return;
      }
      if (source === "bose_chain") {
        const directory = await bridge.openBoseChainInMath3D(chainRunId,chainStateIndex,sourceHash);
        setMessage(directory ? "Math3D launched with the verified chain scene." : "Math3D launch cancelled");
        return;
      }
      if (source === "bose_chain_quench") {
        const directory = await bridge.openBoseChainQuenchInMath3D(quenchRunId,quenchSampleIndex,sourceHash);
        setMessage(directory ? "Math3D launched with the verified recorded quench frame." : "Math3D launch cancelled");
        return;
      }
      if (source === "spatial_double_well") {
        const directory = await bridge.openSpatialDoubleWellInMath3D(wellRunId,wellSampleIndex,sourceHash);
        setMessage(directory ? "Math3D launched with the verified recorded double-well sample." : "Math3D launch cancelled");
        return;
      }
      const receipt = await bridge.openInMath3D(current, selectedView, sourceHash);
      if (receipt) {
        setHandoff(receipt);
        setMessage("Math3D launched with this verified scene; it checks the bundle before displaying it.");
      } else setMessage("Math3D launch cancelled");
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openQwzStudy(mode: "new" | "attach") {
    if (source !== "saved" || payload?.scene.provenance.model !== "qwz") return;
    setBusy(true); setMessage("");
    try {
      const result = await bridge.openQwzStudyInMath3D(runId, payload.scene.provenance.resultSha256, mode);
      setMessage(result.launched
        ? `Math3D is verifying both QWZ views for the ${mode === "new" ? "new" : "current"} Project.`
        : `Portable QWZ study prepared at ${result.directory}. Open this folder in Math3D when it is available.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openHofstadterStudy(mode: "new" | "attach") {
    if (source !== "saved" || payload?.scene.provenance.model !== "hofstadter") return;
    setBusy(true); setMessage("");
    try {
      const result = await bridge.openHofstadterStudyInMath3D(runId, payload.scene.provenance.resultSha256, mode);
      setMessage(result.launched ? `Math3D is verifying both Hofstadter views for the ${mode === "new" ? "new" : "current"} Project.` :
        `Portable Hofstadter study prepared at ${result.directory}. Open this folder in Math3D when it is available.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  async function openExample() {
    setBusy(true);
    setMessage("");
    try {
      const request: SceneExampleRequest = {
        family,
        repeats: repeats.map(Number) as [number, number, number],
        view,
      };
      if (repeats.some((v) => !v.trim()))
        throw new Error("Every repeat count is required");
      const value = await bridge.getSceneExample(request);
      setExample({ request, payload: value });
      setSource("example");setIntent(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  async function importStream() {
    setBusy(true);
    let opened: string | undefined;
    try {
      const s = await bridge.importSceneStream();
      if (s) {
        opened = s.id;
        const next: SceneStreamSource & { id: string } = {
          ...s,
          read: async (path, signal) => {
            signal.throwIfAborted();
            const bytes = await bridge.readSceneChunk(s.id, path);
            signal.throwIfAborted();
            return bytes;
          },
        };
        next.loader = new SceneChunkLoader(s.manifest, next.read, browserSceneDigest);
        // Keep the old viewer and its handle until the new preview is verified.
        await next.loader.load(0, new AbortController().signal);
        if (stream) void bridge.releaseSceneStream(stream.id);
        setStream(next);
        setSource("stream");setIntent(null);
        setMessage("Opened chunked scene · preview verified, remaining data checked on demand");
        opened = undefined;
      }
    } catch (error) {
      if (opened) void bridge.releaseSceneStream(opened);
      setMessage(`${error instanceof Error ? error.message : String(error)} · previous verified preview retained`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="scene-lab" data-testid="scenes-page">
      <div className="panel scene-intro">
        <p className="eyebrow">QVIS-001–013 · PORTABLE VISUALIZATION</p>
        <h2>One result. A portable scene.</h2>
        <p>
          Preview verified saved Bloch trajectories, SSH sublattices and bonds,
          Ising magnetization, QWZ curvature, supplied SSH/QWZ bands, hydrogenic orbital fields, Chapter 51 spatial double-well samples, and finite Bose–Hubbard dimer, chain and recorded quench frames.
          Export the scene and binary datasets as a new .qscene folder. A
          saved run can open directly in a local Math3D checkout after its bundle
          is written and verified. Choose the Math3D checkout once.
        </p>
        <div className="scene-run-controls" data-testid="spatial-well-scene-controls">
          <label>Saved Chapter 51 spatial well
            <select aria-label="Saved spatial well scene run" value={wellRunId} disabled={busy}
              onChange={event=>{setWellRunId(event.target.value);setWellSampleIndex(0);setSource("spatial_double_well");setIntent(null);}}>
              {!wellRuns.length&&<option value="">No saved spatial well runs</option>}
              {wellRunId&&!selectedWell&&<option value={wellRunId}>Requested run · {wellRunId.slice(-8)}</option>}
              {wellRuns.map(row=><option key={row.runId} value={row.runId}>±{row.maxDetuning} · {row.samples} detuning samples · {row.runId.slice(-8)}</option>)}
            </select>
          </label>
          <label>Recorded detuning sample {wellSampleIndex+1}/{selectedWell?.samples??0}
            <input aria-label="Spatial well scene sample" type="range" min="0" max={Math.max(0,(selectedWell?.samples??1)-1)} step="1"
              value={wellSampleIndex} disabled={busy||!wellRunId}
              onChange={event=>{setWellSampleIndex(Number(event.target.value));setSource("spatial_double_well");setIntent(null);}}/>
          </label>
          <button type="button" disabled={busy||wellSampleIndex===0} onClick={()=>{setWellSampleIndex(value=>value-1);setSource("spatial_double_well");}}>← Previous sample</button>
          <button type="button" disabled={busy||!selectedWell||wellSampleIndex>=selectedWell.samples-1} onClick={()=>{setWellSampleIndex(value=>value+1);setSource("spatial_double_well");}}>Next sample →</button>
          <button type="button" disabled={busy||!wellRunId} onClick={()=>{setSource("spatial_double_well");setIntent(null);}}>View saved sample</button>
          {source==="spatial_double_well"&&<button type="button" onClick={onOpenSpatialWell}>Back to Chapter 51 lab ↗</button>}
        </div>
        <div className="scene-run-controls" data-testid="quench-scene-controls">
          <label>Saved Bose–Hubbard quench
            <select aria-label="Saved chain quench" value={quenchRunId} disabled={busy}
              onChange={event=>{setQuenchRunId(event.target.value);setQuenchSampleIndex(0);setSource("bose_chain_quench");setIntent(null);}}>
              {!quenchRuns.length&&<option value="">No saved quench runs</option>}
              {quenchRunId&&!selectedQuench&&<option value={quenchRunId}>Requested quench · {quenchRunId.slice(-8)}</option>}
              {quenchRuns.map(row=><option key={row.runId} value={row.runId}>L={row.sites}, U/J {row.initialRatio}→{row.targetRatio} · {row.samples} frames</option>)}
            </select>
          </label>
          <label>Recorded frame {quenchSampleIndex+1}/{selectedQuench?.samples??0}
            <input aria-label="Quench scene recorded frame" type="range" min="0" max={Math.max(0,(selectedQuench?.samples??1)-1)} step="1"
              value={quenchSampleIndex} disabled={busy||!quenchRunId}
              onChange={event=>{setQuenchSampleIndex(Number(event.target.value));setSource("bose_chain_quench");setIntent(null);}}/>
          </label>
          <button type="button" disabled={busy||quenchSampleIndex===0} onClick={()=>{setQuenchSampleIndex(value=>value-1);setSource("bose_chain_quench");}}>← Previous frame</button>
          <button type="button" disabled={busy||!selectedQuench||quenchSampleIndex>=selectedQuench.samples-1} onClick={()=>{setQuenchSampleIndex(value=>value+1);setSource("bose_chain_quench");}}>Next frame →</button>
          <button type="button" disabled={busy||!quenchRunId} onClick={()=>{setSource("bose_chain_quench");setIntent(null);}}>View recorded frame</button>
          {source==="bose_chain_quench"&&<button type="button" onClick={onOpenDimer}>Back to Bose–Hubbard lab ↗</button>}
        </div>
        {source==="bose_chain_quench"&&entanglementResult&&selectedEntanglement&&
          entanglementResult.frames[quenchSampleIndex]&&<section className="bhe-scene-panel" data-testid="scene-entanglement-frame">
          <p className="eyebrow">VERIFIED SAVED MODE ENTANGLEMENT · RECORDED FRAME {quenchSampleIndex+1}</p>
          <p>Analysis <code>{selectedEntanglement.runId}</code> · SHA-256 <code>{selectedEntanglement.resultSha256}</code></p>
          <BoseChainEntanglementVisual result={entanglementResult} sampleIndex={quenchSampleIndex}
            cutIndex={entanglementCut} onCut={setEntanglementCut}/>
        </section>}
        {source==="bose_chain_quench"&&matchingBackactions.length>0&&<section className="bhb-scene-panel" data-testid="scene-backaction-frame">
          <p className="eyebrow">VERIFIED IDEAL BACKACTION · RECORDED FRAME {quenchSampleIndex+1}</p>
          <label>Saved site projection <select aria-label="Scene saved backaction" value={backactionRunId}
            onChange={event=>setBackactionRunId(event.target.value)}>
            {matchingBackactions.map(row=><option value={row.runId} key={row.runId}>site {row.siteIndex+1} · {row.runId.slice(-8)}</option>)}
          </select></label>
          {backactionResult&&<><p>Branch SHA-256 <code>{matchingBackactions.find(row=>row.runId===backactionRunId)?.resultSha256}</code></p>
            <BoseChainBackactionVisual key={backactionResult.runId} result={backactionResult}/></>}
        </section>}
        <div className="scene-run-controls">
          <label>Saved Bose–Hubbard chain
            <select aria-label="Saved chain run" value={chainRunId} disabled={busy}
              onChange={event=>{setChainRunId(event.target.value);setChainStateIndex(0);setSource("bose_chain");setIntent(null);}}>
              {!chainRuns.length&&<option value="">No saved chain runs</option>}
              {chainRunId&&!chainRuns.some(row=>row.runId===chainRunId)&&<option value={chainRunId}>Requested chain · {chainRunId.slice(-8)}</option>}
              {chainRuns.map(row=><option key={row.runId} value={row.runId}>L={row.sites}, N={row.particles}, U/J={row.interactionRatio} · {new Date(row.computedAt).toLocaleString()}</option>)}
            </select>
          </label>
          <label>Chain eigenstate
            <select aria-label="Chain eigenstate" value={chainStateIndex} disabled={busy||!chainRunId}
              onChange={event=>{setChainStateIndex(Number(event.target.value));setSource("bose_chain");setIntent(null);}}>
              {Array.from({length:selectedChain?.sites===3&&selectedChain.particles===2?6:8},(_,index)=><option key={index} value={index}>{index}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy||!chainRunId} onClick={()=>{setSource("bose_chain");setIntent(null);}}>View chain scene</button>
          {source==="bose_chain"&&<button type="button" onClick={onOpenDimer}>Back to Bose–Hubbard lab ↗</button>}
        </div>
        <div className="scene-run-controls">
          <label>Saved Bose–Hubbard dimer
            <select aria-label="Saved dimer run" value={dimerRunId} disabled={busy}
              onChange={event=>{setDimerRunId(event.target.value);setDimerStateIndex(0);setSource("bose_hubbard");setIntent(null);}}>
              {!dimerRuns.length&&<option value="">No saved dimer runs</option>}
              {dimerRunId&&!dimerRuns.some(row=>row.runId===dimerRunId)&&<option value={dimerRunId}>Requested dimer · {dimerRunId.slice(-8)}</option>}
              {dimerRuns.map(row=><option key={row.runId} value={row.runId}>N={row.particles}, U/J={row.interactionRatio} · {new Date(row.computedAt).toLocaleString()}</option>)}
            </select>
          </label>
          <label>Dimer eigenstate
            <select aria-label="Dimer eigenstate" value={dimerStateIndex} disabled={busy||!dimerRunId}
              onChange={event=>{setDimerStateIndex(Number(event.target.value));setSource("bose_hubbard");setIntent(null);}}>
              {Array.from({length:(dimerRuns.find(row=>row.runId===dimerRunId)?.particles??0)+1},(_,index)=><option key={index} value={index}>{index}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy||!dimerRunId} onClick={()=>{setSource("bose_hubbard");setIntent(null);}}>View dimer scene</button>
          {source==="bose_hubbard"&&<button type="button" onClick={onOpenDimer}>Back to dimer lab ↗</button>}
        </div>
        <div className="scene-run-controls">
          <label>
            Saved numerical run{" "}
            <select
              aria-label="Scene saved run"
              value={runId}
              onChange={(e) => {
                setRunId(e.target.value);
                setSource("saved");setIntent(null);
              }}
              disabled={busy}
            >
              {!runs.length && <option value="">No compatible runs</option>}
              {runId&&!runs.some(run=>run.runId===runId)&&<option value={runId}>Requested run · {runId.slice(-8)}</option>}
              {runs.map((r) => (
                <option key={r.runId} value={r.runId}>
                  {r.model.replaceAll("_", " ")} · {r.engine} ·{" "}
                  {new Date(r.computedAt).toLocaleString()} ·{" "}
                  {r.runId.slice(-8)}
                </option>
              ))}
            </select>
          </label>
          <label>Saved view<select aria-label="Saved scene view" value={savedView} disabled={busy} onChange={e=>{setSavedView(e.target.value as "standard"|"bands"|"wilson"|"invariant"|"strip");setSource("saved");setIntent(null);}}><option value="standard">Standard result scene</option><option value="bands">Supplied energy bands</option><option value="wilson">BBH Wilson diagnostics</option><option value="invariant">Kitaev bulk invariant</option><option value="strip">Hofstadter finite strip</option></select></label>
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            Refresh runs
          </button>
          <button
            type="button"
            data-testid="export-scene"
            disabled={busy || !payload || source === "bundle"}
            onClick={() => void exportScene()}
          >
            Export scene bundle
          </button>
          <button
            type="button"
            data-testid="import-scene"
            disabled={busy}
            onClick={() => void importScene()}
          >
            Open scene bundle
          </button>
          <button data-testid="export-scene-stream" disabled={busy||source!=="saved"||!payload} onClick={()=>void exportScene("stream")}>Export chunked LOD bundle</button>
          <button data-testid="import-scene-stream" disabled={busy} onClick={()=>void importStream()}>Open chunked scene bundle</button>
          <button data-testid="prepare-scene-handoff" disabled={busy||source!=="saved"||!payload} onClick={()=>void prepareHandoff()}>Prepare verified external-viewer bundle</button>
          <button data-testid="open-in-math3d" disabled={busy||!payload||(source!=="saved"&&source!=="bundle"&&source!=="bose_hubbard"&&source!=="bose_chain"&&source!=="bose_chain_quench"&&source!=="spatial_double_well")} onClick={()=>void openInMath3D()}>Open in Math3D</button>
          {source === "saved" && payload?.scene.provenance.model === "qwz" && <>
            <button data-testid="open-qwz-study-math3d" disabled={busy} onClick={() => void openQwzStudy("new")}>Open both QWZ views in new Math3D Project</button>
            <button data-testid="attach-qwz-study-math3d" disabled={busy} onClick={() => void openQwzStudy("attach")}>Attach both QWZ views to current Math3D Project</button>
          </>}
          {source === "saved" && payload?.scene.provenance.model === "hofstadter" && <>
            <button data-testid="open-hofstadter-study-math3d" disabled={busy} onClick={() => void openHofstadterStudy("new")}>Open bulk and strip in new Math3D Project</button>
            <button data-testid="attach-hofstadter-study-math3d" disabled={busy} onClick={() => void openHofstadterStudy("attach")}>Attach bulk and strip to current Math3D Project</button>
          </>}
          {source !== "saved" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {setSource("saved");setIntent(null);}}
            >
              Return to saved run
            </button>
          )}
        </div>
        <h3>Bounded lattice examples</h3>
        <div className="scene-run-controls">
          <label>Geometry view<select aria-label="Geometry view" value={view} disabled={busy} onChange={e=>setView(e.target.value as "real"|"reciprocal")}><option value="real">Real-space cells</option><option value="reciprocal">Primitive reciprocal zone</option></select></label>
          <label>
            Family
            <select
              aria-label="Geometry family"
              value={family}
              disabled={busy}
              onChange={(e) => {
                setFamily(e.target.value as LatticeFamily);
                setRepeats((r) => [
                  r[0],
                  r[1],
                  e.target.value === "simple_cubic" ? "3" : "1",
                ]);
              }}
            >
              <option value="square">Square</option>
              <option value="honeycomb">Honeycomb</option>
              <option value="simple_cubic">Simple cubic</option>
            </select>
          </label>
          {repeats.map((v, i) => (
            <label key={i}>
              Repeat {"xyz"[i]}
              <input
                type="number"
                min="1"
                max="8"
                aria-label={`Geometry repeat ${"xyz"[i]}`}
                value={v}
                disabled={busy || (i === 2 && family !== "simple_cubic")}
                onChange={(e) =>
                  setRepeats((old) =>
                    old.map((n, j) => (i === j ? e.target.value : n)),
                  )
                }
              />
            </label>
          ))}
          <button
            data-testid="open-geometry-example"
            disabled={busy}
            onClick={() => void openExample()}
          >
            Preview geometry example
          </button>
        </div>
        <p>
          Open boundaries, 1…8 cells per axis. Schematic nearest-neighbor
          spacing, no atom species, Hamiltonian or hopping values. Preview
          applies the controls; export uses the displayed snapshot. Examples
          never enter numerical run history.
        </p>
        <p data-testid="scene-source">
          {source==="stream"?"IMPORTED CHUNKED BUNDLE · READ-ONLY · unread chunks are not verified":source === "example"
            ? "GEOMETRY FIXTURE · NO WORKER RUN"
            : source === "bundle"
              ? "IMPORTED BUNDLE · READ-ONLY · hashes verify integrity, not publisher identity"
              : source === "bose_hubbard" ? "VERIFIED SAVED BOSE–HUBBARD DIMER · SCHEMATIC SITE POSITIONS"
              : source === "bose_chain" ? "VERIFIED SAVED BOSE–HUBBARD CHAIN · SCHEMATIC SITE POSITIONS"
              : source === "bose_chain_quench" ? "VERIFIED SAVED BOSE–HUBBARD QUENCH · EXACT RECORDED FRAME" : "VERIFIED SAVED RUN · FINAL SCENE"}
        </p>
      </div>
      {message && (
        <p className="runs-message" role="status">
          {message}
        </p>
      )}
      {source==="saved"&&handoff&&payload?.scene.provenance.resultSha256===handoff.resultSha256&&runId===handoff.runId&&savedView===handoff.view&&(
        <div className="panel scene-provenance" data-testid="scene-handoff-receipt">
          <p className="eyebrow">QVIS-023 · VERIFIED PORTABLE HANDOFF</p>
          <h3>Ready for an independent verified quantum-scene consumer</h3>
          <p>Re-opened from disk with metadata and every binary dataset hash checked. This verifies integrity against the saved run, not the identity of a future recipient.</p>
          <p><strong>Bundle:</strong> {handoff.directory}</p>
          <p><strong>Source:</strong> {handoff.runId} · {handoff.resultSha256}</p>
          <p><strong>View:</strong> {handoff.view} · {handoff.bundleSchema} · {handoff.sceneSchema}</p>
          <p><strong>Coordinates:</strong> {handoff.coordinates.axes.map((axis,i)=>`${axis} [${handoff.coordinates.units[i]}]`).join(" · ")} · {handoff.coordinates.handedness}-handed</p>
          <p><strong>Datasets:</strong> {handoff.datasets.map(d=>`${d.id}: ${d.count}×${d.components} ${d.unit}`).join(" · ")}</p>
          <p>Full saved-run scene only. The current lab time/site selection is a local viewer focus and was not transferred. Math3D verifies this same portable bundle independently before displaying it.</p>
        </div>
      )}
      {busy && !payload && (
        <p role="status">Checking saved result and numerical artifacts…</p>
      )}
      {!runId && source === "saved" && (
        <div className="panel runs-empty">
          Run Dynamics, Topology, Many-body or Orbitals first, then refresh
          here, or open a scene bundle. Existing saved runs and imported bundles
          work without a live worker.
        </div>
      )}
      {source==="stream"&&stream&&<div className="panel"><StreamViewer source={stream}/></div>}
      {payload && (
        <>
          {source==="saved"&&<p className="scene-bridge-status" data-testid="scene-bridge-status">{linked?.message??"Full saved-run scene; no lab selection attached."}</p>}
          <div className="panel">
            {payload.scene.fields?.length ? (
              <FieldViewer key={payload.scene.id} payload={payload} focusGrid={linked?.focus?.kind==="voxel"?linked.focus.grid:null}/>
            ) : (
              <SceneViewer key={payload.scene.id} payload={payload} focus={linked?.focus?.kind==="object"?linked.focus:null}/>
            )}
          </div>
          <div className="panel scene-provenance">
            <p className="eyebrow">
              {source === "bundle"
                ? "SUPPLIED PROVENANCE / NOT INDEPENDENTLY AUTHENTICATED"
                : source === "example"
                  ? "GEOMETRY DESCRIPTOR / NOT A NUMERICAL RESULT"
                  : "SCIENTIFIC PROVENANCE"}
            </p>
            <h3>{payload.scene.title}</h3>
            <p>
              {payload.scene.provenance.engine}{" "}
              {payload.scene.provenance.engineVersion} ·{" "}
              {payload.scene.provenance.computedAt}
            </p>
            <p>
              {Object.entries(payload.scene.provenance.parameters ?? {})
                .map(([key, value]) => `${key} = ${value}`)
                .join(" · ")}
            </p>
            <code data-testid="scene-run-id">
              {payload.scene.provenance.kind === "geometry-fixture"
                ? "Fixture"
                : "Run"}
              : {payload.scene.provenance.runId}
              <br />
              {payload.scene.provenance.kind === "geometry-fixture"
                ? "Geometry descriptor"
                : "Result"}{" "}
              SHA-256: {payload.scene.provenance.resultSha256}
            </code>
            {payload.scene.provenance.source && (
              <p>
                Atlas: {payload.scene.provenance.source.entryId} · revision{" "}
                {payload.scene.provenance.source.revision}
              </p>
            )}
            <p>
              {payload.scene.schema} · {payload.scene.objects.length} objects ·{" "}
              {payload.scene.datasets
                .reduce((n, d) => n + d.bytes, 0)
                .toLocaleString()}{" "}
              bytes · {payload.scene.coordinates.handedness}-handed coordinates
            </p>
            <details>
              <summary>Scene metadata and artifact references</summary>
              <pre>{JSON.stringify(payload.scene, null, 2)}</pre>
            </details>
          </div>
        </>
      )}
    </section>
  );
}
