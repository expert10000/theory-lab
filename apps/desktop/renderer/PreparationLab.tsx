import React,{useEffect,useState} from "react";
import type {PreparationResult,PreparationSummary} from "../../../packages/contracts/rb87-preparation";

const colors={exact:"#79d9c1",fresh:"#f2b36f",archive:"#b6a5ea"};
const x=(time:number)=>48+time/5*690,y=(value:number)=>210-value*175;
function Trace({result,index}:{result:PreparationResult;index:number}){
  const samples=result.samples;
  const line=(values:number[])=>values.map((value,i)=>`${i?"L":"M"}${x(samples[i].kappaTime).toFixed(2)} ${y(value).toFixed(2)}`).join(" ");
  return <figure className="rbp-chart"><svg viewBox="0 0 770 250" role="img" aria-label="Preparation target fidelity at 21 recorded times">
    <path d="M48 30 V210 H738" fill="none" stroke="currentColor" opacity=".55"/>
    {[0,1,2,3,4,5].map(time=><g key={time}><text x={x(time)} y="231" textAnchor="middle">{time}</text></g>)}
    <text x="390" y="248" textAnchor="middle">κt</text>
    <path d={line(samples.map(row=>row.master.targetFidelity))} fill="none" stroke={colors.exact} strokeWidth="3"/>
    <path d={line(samples.map(row=>row.ensemble.targetFidelity))} fill="none" stroke={colors.fresh} strokeWidth="2"/>
    {samples.map((row,i)=><circle key={i} cx={x(row.kappaTime)} cy={y(row.archive.trajectoryFidelity)} r="3.5" fill="#132735" stroke={colors.archive} strokeWidth="2"/>)}
    <path d={`M${x(samples[index].kappaTime)} 31 V210`} stroke="#e9f4ed" strokeDasharray="4 5" opacity=".5"/>
    <circle cx={x(samples[index].kappaTime)} cy={y(samples[index].ensemble.targetFidelity)} r="6" fill={colors.fresh}/>
  </svg><figcaption>Exact master fidelity, fresh seeded trajectory mean, and archived 3000-path points. Segments connect the 21 saved times.</figcaption></figure>;
}
function Eigenstate({label,energy,amplitudes}:{label:string;energy:number;amplitudes:number[]}){
  return <div className="rbp-eigen"><header><strong>{label}</strong><span>E = {energy.toFixed(6)} J</span></header>
    {amplitudes.map((value,i)=><div className="rbp-basis" key={i}><span>{["|20⟩","|11⟩","|02⟩"][i]}</span><i><b style={{width:`${100*value*value}%`}}/></i><span>{(value*value).toFixed(3)}</span></div>)}
  </div>;
}
export function PreparationVisual({result}:{result:PreparationResult}){
  const [sampleIndex,setSampleIndex]=useState(8),[pathIndex,setPathIndex]=useState(0);
  const row=result.samples[sampleIndex],path=result.paths[pathIndex],frame=path.frames[sampleIndex];
  const resets=result.paths.filter(item=>item.resetTime!==null&&item.resetTime<=row.kappaTime).length;
  return <div className="rbp-visual" data-testid="preparation-visual-run">
    <div className="rbp-topline"><strong>IDEAL PREPARATION OF A KNOWN STATE</strong><span>J=1 · U/J=4 · κ/J=1 · N=2</span></div>
    <div className="rbp-eigen-pair"><Eigenstate label="Target |G⟩ · ground state" energy={result.model.groundEnergyJ} amplitudes={result.model.groundAmplitudes}/>
      <Eigenstate label="Source |E⟩ · first excited" energy={result.model.excitedEnergyJ} amplitudes={result.model.excitedAmplitudes}/></div>
    <p className="scope-note">Initial density: 0.25 |G⟩⟨G| + 0.75 |E⟩⟨E|. The ideal reset L=√κ |G⟩⟨E| moves an excited path to the target once; the fixed dimer Hamiltonian preserves both eigenstates. Saved conditional amplitudes omit global eigenstate phases.</p>
    <Trace result={result} index={sampleIndex}/>
    <div className="rbp-legend"><span><i style={{background:colors.exact}}/> exact master</span><span><i style={{background:colors.fresh}}/> fresh {result.trajectories}-path mean</span><span><i className="rbp-archive"/> pinned 3000-path points</span></div>
    <label className="rbp-time">Recorded time κt = {row.kappaTime.toFixed(2)}<input aria-label="Preparation recorded time" type="range" min="0" max="20" step="1" value={sampleIndex} onChange={event=>setSampleIndex(Number(event.target.value))}/></label>
    <div className="rbp-readouts"><div><small>EXACT MASTER F<sub>G</sub></small><strong>{row.master.targetFidelity.toFixed(6)}</strong><span>1 − 0.75e<sup>−κt</sup></span></div>
      <div><small>FRESH PATH MEAN</small><strong>{row.ensemble.targetFidelity.toFixed(6)}</strong><span>{resets} reset paths so far</span></div>
      <div><small>ARCHIVED 3000 PATHS</small><strong>{row.archive.trajectoryFidelity.toFixed(6)}</strong><span>independent archived draws</span></div>
      <div><small>MASTER PURITY</small><strong>{row.master.purity.toFixed(6)}</strong><span>trace {row.master.trace.toFixed(9)}</span></div></div>
    <div className="rbp-path"><div><label>Seeded conditional path <input aria-label="Preparation path" type="number" min="1" max={result.paths.length} value={pathIndex+1} onChange={event=>{
      const next=Math.max(1,Math.min(result.paths.length,Math.round(Number(event.target.value)||1)));setPathIndex(next-1);}}/></label>
      <p className="rbp-state">{path.initialState==="G"?"Started in target |G⟩":"Started in source |E⟩"} → <strong>{frame.state==="G"?"target |G⟩":"source |E⟩"}</strong></p>
      <p>Conditional target fidelity {frame.targetFidelity} · norm {frame.norm.toFixed(9)}</p></div>
      <div><strong>{path.resetTime===null?(path.initialState==="G"?"No reset needed":"No reset in the saved window"):`Reset jump at κt = ${path.resetTime.toFixed(4)}`}</strong>
        <div className="rbp-timeline"><span>0</span>{path.resetTime!==null&&<i style={{left:`${100*path.resetTime/5}%`}} title={`Reset at κt=${path.resetTime.toFixed(4)}`}/>}<span>5</span></div>
        <p>{path.resetTime!==null&&path.resetTime<=row.kappaTime?"Jump has occurred by this frame.":"No jump by this frame."}</p></div></div>
    <p className="rbp-band">99.9% simultaneous Hoeffding band across 21 fidelity samples: |fresh − exact| ≤ {result.uncertainty.fidelityBound.toFixed(4)}. Largest normalized deviation {result.uncertainty.largestNormalizedDeviation.toFixed(3)}. Master equation residual ≤ {Math.max(...result.samples.map(item=>item.master.equationResidual)).toExponential(2)}.</p>
    <p className="scope-note">The reset is an ideal mathematical preparation channel. It is not local Rb87 optical pumping, a detected photon, feedback, or correction of an unknown encoded qubit.</p>
  </div>;
}
export function PreparationLab(){
  const [seed,setSeed]=useState("180826"),[count,setCount]=useState("3000");
  const [runs,setRuns]=useState<PreparationSummary[]>([]),[result,setResult]=useState<PreparationResult|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{void window.quantum.listPreparations().then(setRuns).catch(cause=>setError(String(cause)));},[]);
  const parsedSeed=Number(seed),parsedCount=Number(count);
  const valid=seed.trim()!==""&&count.trim()!==""&&Number.isInteger(parsedSeed)&&parsedSeed>=0&&
    parsedSeed<=0xffffffff&&Number.isInteger(parsedCount)&&parsedCount>=128&&parsedCount<=3000;
  async function create(){
    if(!valid||busy)return;
    setBusy(true);setError("");setResult(null);
    try{
      const made=await window.quantum.runPreparation({seed:parsedSeed,trajectories:parsedCount});
      setResult(await window.quantum.getPreparation(made.runId));
      setRuns(await window.quantum.listPreparations());
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  async function open(runId:string){
    setBusy(true);setError("");setResult(null);
    try{setResult(await window.quantum.getPreparation(runId));}
    catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  const summary=runs.find(row=>row.runId===result?.runId);
  return <section className="rbp-lab" data-testid="preparation-lab" id="preparation-lab">
    <p className="eyebrow">RbC-6 / CHAPTER VIII RUNNABLE PREPARATION</p><h4>Prepare a known dimer ground state</h4>
    <p>Choose a seed and path count. The fixed two-eigenstate model saves its exact master fidelity and every conditional reset path at the chapter’s 21 recorded times.</p>
    <div className="rbp-controls"><label>Seed <input aria-label="Preparation seed" type="number" min="0" max="4294967295" step="1" value={seed} onChange={event=>setSeed(event.target.value)}/></label>
      <label>Paths <input aria-label="Preparation path count" type="number" min="128" max="3000" step="1" value={count} onChange={event=>setCount(event.target.value)}/></label>
      <button type="button" data-testid="run-preparation" disabled={!valid||busy} onClick={()=>void create()}>{busy?"Computing and verifying…":"Run and save preparation"}</button></div>
    {error&&<p role="alert">{error}</p>}
    {result&&summary&&<div data-testid="preparation-result"><p className="rbp-receipt">Run <code>{result.runId}</code> · SHA-256 <code>{summary.resultSha256}</code><br/>
      Chapter VIII PDF <code>{result.source.pdfSha256}</code> · preparation table <code>{result.source.csvSha256}</code></p>
      <PreparationVisual key={result.runId} result={result}/></div>}
    <div className="dynamics-actions">{runs.map(row=><button type="button" key={row.runId} disabled={busy} onClick={()=>void open(row.runId)}>
      Open seed {row.seed}, {row.trajectories} paths · {row.runId.slice(-8)}</button>)}</div>
  </section>;
}
