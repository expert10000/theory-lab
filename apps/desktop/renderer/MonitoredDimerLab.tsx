import React,{useEffect,useState} from "react";
import type {MonitoredDimerResult,MonitoredDimerSummary} from "../../../packages/contracts/rb87-monitored-dimer";

const COLORS={master:"#79d9c1",ensemble:"#f2b36f",archive:"#b6a5ea"};
function Chart({title,limit,rows,master,ensemble,archive}:{title:string;limit:number;
  rows:MonitoredDimerResult["strengths"][number]["samples"];
  master?:number[];ensemble?:number[];archive?:number[]}){
  const width=460,height=150,left=31,right=12,top=13,bottom=23;
  const xy=(value:number,index:number)=>[
    left+(width-left-right)*rows[index].time/3,
    top+(height-top-bottom)*(1-value/limit)];
  const line=(values:number[])=>values.map((value,index)=>xy(value,index).join(",")).join(" ");
  return <article className="rbm-chart"><h6>{title}</h6><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} at five recorded times`}>
    <line x1={left} y1={height-bottom} x2={width-right} y2={height-bottom} stroke="currentColor" opacity=".4"/>
    {master&&<polyline points={line(master)} stroke={COLORS.master} strokeWidth="2.5" fill="none"/>}
    {ensemble&&<polyline points={line(ensemble)} stroke={COLORS.ensemble} strokeWidth="2" fill="none"/>}
    {archive?.map((value,index)=>{const [cx,cy]=xy(value,index);return <circle key={index} cx={cx} cy={cy} r="4" stroke={COLORS.archive} strokeWidth="1.7" fill="none"/>;})}
    <text x={left} y={height-4} fill="currentColor" fontSize="10">0</text>
    <text x={width-right} y={height-4} textAnchor="end" fill="currentColor" fontSize="10">3 ℏ/J</text>
  </svg></article>;
}
export function MonitoredDimerVisual({result}:{result:MonitoredDimerResult}){
  const [strengthIndex,setStrengthIndex]=useState(1),[sampleIndex,setSampleIndex]=useState(2);
  const [pathIndex,setPathIndex]=useState(0);
  const strength=result.strengths[strengthIndex],row=strength.samples[sampleIndex];
  const path=strength.paths[pathIndex],frame=path.frames[sampleIndex];
  const selectedTime=row.time;
  const jumps=path.jumps.filter(event=>event.time<=selectedTime+1e-10);
  return <div className="rbm-visual" data-testid="monitored-dimer-visual">
    <div className="rbm-strengths" role="group" aria-label="Chapter VIII monitoring strength">
      {result.strengths.map((item,index)=><button type="button" key={item.gamma} aria-pressed={strengthIndex===index}
        onClick={()=>{setStrengthIndex(index);setPathIndex(0);}}>γ/J = {item.gamma}</button>)}</div>
    <div className="rbm-charts">
      <Chart title="P₁₁ · master and trajectory mean" limit={1} rows={strength.samples}
        master={strength.samples.map(item=>item.master.p11)} ensemble={strength.samples.map(item=>item.ensemble.p11)}
        archive={strength.samples.map(item=>item.archive.p11Mc)}/>
      <Chart title="Master purity · Tr(ρ²)" limit={1} rows={strength.samples}
        master={strength.samples.map(item=>item.master.purity)} archive={strength.samples.map(item=>item.archive.masterPurity)}/>
      <Chart title="Mean conditional mode entropy" limit={Math.log(3)} rows={strength.samples}
        ensemble={strength.samples.map(item=>item.ensemble.meanModeEntropy)}
        archive={strength.samples.map(item=>item.archive.meanTrajectoryEntropy)}/>
    </div>
    <div className="rbm-legend"><span><i style={{background:COLORS.master}}/> fresh master</span>
      <span><i style={{background:COLORS.ensemble}}/> fresh {result.trajectoriesPerStrength}-path ensemble</span>
      <span><i className="rbm-archive-dot"/> pinned archive points</span></div>
    <p className="scope-note">Line segments connect only the five recorded times. Master purity belongs to the unconditional density matrix; mean mode entropy averages conditioned pure paths.</p>
    <label>Recorded time {selectedTime.toFixed(1)} ℏ/J
      <input aria-label="Monitored dimer recorded time" type="range" min="0" max="4" step="1" value={sampleIndex}
        onChange={event=>setSampleIndex(Number(event.target.value))}/></label>
    <div className="rbm-readouts">
      <div><small>MASTER P₁₁</small><strong>{row.master.p11.toFixed(6)}</strong><span>archive exact {row.archive.p11Exact.toFixed(6)}</span></div>
      <div><small>TRAJECTORY P₁₁</small><strong>{row.ensemble.p11.toFixed(6)}</strong><span>archive 1200 paths {row.archive.p11Mc.toFixed(6)}</span></div>
      <div><small>MASTER PURITY</small><strong>{row.master.purity.toFixed(6)}</strong><span>archive exact {row.archive.masterPurity.toFixed(6)}</span></div>
      <div><small>MEAN PATH ENTROPY</small><strong>{row.ensemble.meanModeEntropy.toFixed(6)}</strong><span>archive 1200 paths {row.archive.meanTrajectoryEntropy.toFixed(6)}</span></div>
    </div>
    <div className="rbm-path-panel"><div><label>Seeded path <input aria-label="Monitored dimer path" type="number" min="1"
        max={strength.paths.length} value={pathIndex+1} onChange={event=>{
          const next=Math.max(1,Math.min(strength.paths.length,Math.round(Number(event.target.value)||1)));
          setPathIndex(next-1);}}/></label>
      <p>Conditional |20⟩ / |11⟩ / |02⟩ probabilities</p>
      <div className="rbm-occupation">{frame.amplitudesRe.map((value,index)=>{
        const probability=value*value+frame.amplitudesIm[index]**2;
        return <div key={index}><span>{["|20⟩","|11⟩","|02⟩"][index]}</span>
          <i><b style={{width:`${100*probability}%`}}/></i><strong>{probability.toFixed(4)}</strong></div>;})}</div>
      <p>P₁₁={frame.p11.toFixed(5)} · mode entropy={frame.modeEntropy.toFixed(5)} nats · norm={frame.norm.toFixed(9)}</p></div>
      <div><h6>Mathematical jump events</h6><p>{jumps.length} up to this recorded time · {path.jumps.length} over the full run</p>
        <div className="rbm-event-strip" aria-label="Conditional jump times">{path.jumps.map((event,index)=><i key={index}
          style={{left:`${100*event.time/3}%`,background:event.site===0?COLORS.master:COLORS.ensemble}}
          title={`t=${event.time.toFixed(3)} ℏ/J · site ${event.site+1}`}/>)}</div>
        <div className="rbm-event-list">{jumps.length?jumps.map((event,index)=><span key={index}>t={event.time.toFixed(3)} · site {event.site+1}</span>):<span>No jumps yet</span>}</div>
      </div></div>
    <p className="rbm-band">99.9% simultaneous Hoeffding band over {result.uncertainty.simultaneousComparisons} master/ensemble comparisons: |ΔP₁₁| ≤ {result.uncertainty.p11Bound.toFixed(4)} + 0.01 step allowance; density elements ≤ {result.uncertainty.densityElementBound.toFixed(4)} + 0.01. Largest normalized deviation {result.uncertainty.largestNormalizedDeviation.toFixed(3)}.</p>
    <p className="scope-note">Finite N=2 dimer, J=1, U/J=4, Lᵢ=√γ nᵢ. Conditional paths use a declared 0.005 ℏ/J jump step. Jumps are a mathematical unraveling of number dephasing, not detected photons or a calibrated monitor. No feedback or phase-transition claim.</p>
  </div>;
}

export function MonitoredDimerLab(){
  const [seed,setSeed]=useState("20261118"),[count,setCount]=useState("256");
  const [runs,setRuns]=useState<MonitoredDimerSummary[]>([]);
  const [result,setResult]=useState<MonitoredDimerResult|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{void window.quantum.listMonitoredDimers().then(setRuns).catch(cause=>setError(String(cause)));},[]);
  const parsedSeed=Number(seed),parsedCount=Number(count);
  const valid=seed.trim()!==""&&count.trim()!==""&&Number.isInteger(parsedSeed)&&
    parsedSeed>=0&&parsedSeed<=0xffffffff&&Number.isInteger(parsedCount)&&parsedCount>=128&&parsedCount<=1200;
  async function create(){
    if(!valid||busy)return;
    setBusy(true);setError("");setResult(null);
    try{
      const made=await window.quantum.runMonitoredDimer({seed:parsedSeed,trajectoriesPerStrength:parsedCount});
      setResult(await window.quantum.getMonitoredDimer(made.runId));
      setRuns(await window.quantum.listMonitoredDimers());
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  async function open(runId:string){
    setBusy(true);setError("");setResult(null);
    try{setResult(await window.quantum.getMonitoredDimer(runId));}
    catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  const summary=runs.find(row=>row.runId===result?.runId);
  return <section className="rbm-lab" data-testid="monitored-dimer-lab" id="monitored-dimer-lab">
    <p className="eyebrow">RbC-5 / CHAPTER VIII RUNNABLE FINITE DIMER</p><h4>Monitor the dimer’s local particle numbers</h4>
    <p>Run the reviewed two-boson example at γ/J=0, 0.5 and 2. A deterministic master equation and independently seeded conditional paths share five recorded times; the archived Chapter VIII points stay visible as reference evidence.</p>
    <div className="rbm-controls"><label>Seed <input aria-label="Monitored dimer seed" type="number" min="0" max="4294967295" step="1" value={seed} onChange={event=>setSeed(event.target.value)}/></label>
      <label>Paths per strength <input aria-label="Monitored dimer path count" type="number" min="128" max="1200" step="1" value={count} onChange={event=>setCount(event.target.value)}/></label>
      <button type="button" data-testid="run-monitored-dimer" disabled={!valid||busy} onClick={()=>void create()}>{busy?"Computing and verifying…":"Run and save monitored dimer"}</button></div>
    {error&&<p role="alert">{error}</p>}
    {result&&summary&&<div data-testid="monitored-dimer-result"><p className="rbm-receipt">Run <code>{result.runId}</code> · SHA-256 <code>{summary.resultSha256}</code><br/>
      Chapter VIII PDF <code>{result.source.pdfSha256}</code> · table <code>{result.source.csvSha256}</code></p>
      <MonitoredDimerVisual key={result.runId} result={result}/></div>}
    <div className="dynamics-actions">{runs.map(row=><button type="button" key={row.runId} disabled={busy}
      onClick={()=>void open(row.runId)}>Open seed {row.seed}, {row.trajectoriesPerStrength} paths · {row.runId.slice(-8)}</button>)}</div>
  </section>;
}
