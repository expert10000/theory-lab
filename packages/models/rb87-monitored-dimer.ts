import { isMonitoredDimerRequest, type MonitoredDimerArchiveRow, type MonitoredDimerFrame,
  type MonitoredDimerPath, type MonitoredDimerRequest, type MonitoredDimerResult,
  type MonitoredDimerSource, type MonitoredDimerStrength } from "../contracts/rb87-monitored-dimer";

type ComplexArray={re:number[];im:number[]};
const H=[4,-Math.SQRT2,0,-Math.SQRT2,0,-Math.SQRT2,0,-Math.SQRT2,4];
const nL=[2,1,0],nR=[0,1,2],squaredNumber=[4,2,4];
const initial=[.5,Math.SQRT1_2,.5];
const sampleSteps=[0,100,200,400,600],times=[0,.5,1,2,3],step=.005;
const zeros=(count:number):ComplexArray=>({re:Array(count).fill(0),im:Array(count).fill(0)});
const close=(a:number,b:number,tolerance=2e-8)=>Number.isFinite(a)&&Math.abs(a-b)<=tolerance*(1+Math.abs(b));
const probability=(psi:ComplexArray,k:number)=>psi.re[k]**2+psi.im[k]**2;
const vectorNorm=(psi:ComplexArray)=>[0,1,2].reduce((sum,k)=>sum+probability(psi,k),0);
const entropy=(psi:ComplexArray)=>-[0,1,2].reduce((sum,k)=>{
  const p=probability(psi,k);return sum+(p>0?p*Math.log(p):0);
},0);
const normalized=(psi:ComplexArray):ComplexArray=>{
  const length=Math.sqrt(vectorNorm(psi));
  if(!(length>0))throw new Error("Zero conditional state in monitored dimer");
  return {re:psi.re.map(value=>value/length),im:psi.im.map(value=>value/length)};
};
const offset=(value:ComplexArray,slope:ComplexArray,factor:number):ComplexArray=>({
  re:value.re.map((entry,i)=>entry+factor*slope.re[i]),
  im:value.im.map((entry,i)=>entry+factor*slope.im[i])});
function rk4(value:ComplexArray,h:number,derivative:(state:ComplexArray)=>ComplexArray):ComplexArray{
  const k1=derivative(value),k2=derivative(offset(value,k1,h/2));
  const k3=derivative(offset(value,k2,h/2)),k4=derivative(offset(value,k3,h));
  return {re:value.re.map((entry,i)=>entry+h*(k1.re[i]+2*k2.re[i]+2*k3.re[i]+k4.re[i])/6),
    im:value.im.map((entry,i)=>entry+h*(k1.im[i]+2*k2.im[i]+2*k3.im[i]+k4.im[i])/6)};
}
function masterDerivative(state:ComplexArray,gamma:number):ComplexArray{
  const result=zeros(9);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){
    const ab=3*a+b;
    let real=0,imaginary=0;
    for(let k=0;k<3;k++){
      real+=H[3*a+k]*state.im[3*k+b]-state.im[3*a+k]*H[3*k+b];
      imaginary-=H[3*a+k]*state.re[3*k+b]-state.re[3*a+k]*H[3*k+b];
    }
    const damping=gamma/2*((nL[a]-nL[b])**2+(nR[a]-nR[b])**2);
    result.re[ab]=real-damping*state.re[ab];
    result.im[ab]=imaginary-damping*state.im[ab];
  }
  return result;
}
export function monitoredDimerMasterAt(gamma:number,dt:number):ComplexArray[]{
  let state=zeros(9);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++)state.re[3*a+b]=initial[a]*initial[b];
  const snapshots:ComplexArray[]=[];
  const interval=Math.round(step/dt);
  if(!close(interval*dt,step,1e-12))throw new Error("Incompatible master time grid");
  for(let tick=0;tick<=600*interval;tick++){
    if(tick%interval===0&&sampleSteps.includes(tick/interval))
      snapshots.push({re:[...state.re],im:[...state.im]});
    if(tick<600*interval)state=rk4(state,dt,value=>masterDerivative(value,gamma));
  }
  return snapshots;
}
function noJumpDerivative(state:ComplexArray,gamma:number):ComplexArray{
  const result=zeros(3);
  for(let a=0;a<3;a++){
    const damping=gamma*squaredNumber[a]/2;
    result.re[a]=-damping*state.re[a];result.im[a]=-damping*state.im[a];
    for(let b=0;b<3;b++){
      result.re[a]+=H[3*a+b]*state.im[b];
      result.im[a]-=H[3*a+b]*state.re[b];
    }
  }
  return result;
}
function noJumpTransfer(gamma:number):ComplexArray{
  const transfer=zeros(9);
  for(let column=0;column<3;column++){
    const basis=zeros(3);basis.re[column]=1;
    const evolved=rk4(basis,step,value=>noJumpDerivative(value,gamma));
    for(let row=0;row<3;row++){
      transfer.re[3*row+column]=evolved.re[row];
      transfer.im[3*row+column]=evolved.im[row];
    }
  }
  return transfer;
}
function applyTransfer(transfer:ComplexArray,psi:ComplexArray):ComplexArray{
  const next=zeros(3);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){
    const position=3*a+b;
    next.re[a]+=transfer.re[position]*psi.re[b]-transfer.im[position]*psi.im[b];
    next.im[a]+=transfer.re[position]*psi.im[b]+transfer.im[position]*psi.re[b];
  }
  return normalized(next);
}
function jump(psi:ComplexArray,site:0|1):ComplexArray{
  const numbers=site===0?nL:nR;
  return normalized({re:psi.re.map((value,k)=>value*numbers[k]),
    im:psi.im.map((value,k)=>value*numbers[k])});
}
function random(seed:number){
  let value=seed>>>0;
  return()=>{value=(Math.imul(1664525,value)+1013904223)>>>0;return(value+.5)/4294967296;};
}
function path(gamma:number,index:number,draw:()=>number,transfer:ComplexArray):MonitoredDimerPath{
  let psi:ComplexArray={re:[...initial],im:[0,0,0]};
  const frames:MonitoredDimerFrame[]=[],jumps:{time:number;site:0|1}[]=[];
  for(let tick=0;tick<=600;tick++){
    if(sampleSteps.includes(tick))frames.push({time:tick*step,
      amplitudesRe:[...psi.re],amplitudesIm:[...psi.im],norm:vectorNorm(psi),
      p11:probability(psi,1),modeEntropy:entropy(psi)});
    if(tick===600)break;
    const left=gamma*step*(4*probability(psi,0)+probability(psi,1));
    const right=gamma*step*(probability(psi,1)+4*probability(psi,2));
    if(left+right>=1)throw new Error("Monitored dimer jump step exceeds unity");
    const choice=gamma?draw():1;
    if(choice<left){psi=jump(psi,0);jumps.push({time:(tick+1)*step,site:0});}
    else if(choice<left+right){psi=jump(psi,1);jumps.push({time:(tick+1)*step,site:1});}
    else psi=applyTransfer(transfer,psi);
  }
  return {index,jumps,frames};
}
function density(paths:MonitoredDimerPath[],sampleIndex:number):ComplexArray{
  const state=zeros(9);
  for(const item of paths){
    const psi=item.frames[sampleIndex];
    for(let a=0;a<3;a++)for(let b=0;b<3;b++){
      const position=3*a+b;
      state.re[position]+=psi.amplitudesRe[a]*psi.amplitudesRe[b]+psi.amplitudesIm[a]*psi.amplitudesIm[b];
      state.im[position]+=psi.amplitudesIm[a]*psi.amplitudesRe[b]-psi.amplitudesRe[a]*psi.amplitudesIm[b];
    }
  }
  state.re=state.re.map(value=>value/paths.length);state.im=state.im.map(value=>value/paths.length);
  return state;
}
function principalMinor(state:ComplexArray):number{
  const d=[state.re[0],state.re[4],state.re[8]],minor=[...d];
  for(let a=0;a<3;a++)for(let b=a+1;b<3;b++){
    const position=3*a+b;
    minor.push(d[a]*d[b]-state.re[position]**2-state.im[position]**2);
  }
  const product01_12={re:state.re[1]*state.re[5]-state.im[1]*state.im[5],
    im:state.re[1]*state.im[5]+state.im[1]*state.re[5]};
  const triple=product01_12.re*state.re[2]+product01_12.im*state.im[2];
  minor.push(d[0]*d[1]*d[2]+2*triple-
    d[0]*(state.re[5]**2+state.im[5]**2)-
    d[1]*(state.re[2]**2+state.im[2]**2)-
    d[2]*(state.re[1]**2+state.im[1]**2));
  return Math.min(...minor);
}
const trace=(state:ComplexArray)=>state.re[0]+state.re[4]+state.re[8];
const purity=(state:ComplexArray)=>state.re.reduce((sum,value,k)=>
  sum+value*value+state.im[k]*state.im[k],0);
const frobenius=(a:ComplexArray,b:ComplexArray)=>Math.sqrt(a.re.reduce((sum,value,k)=>
  sum+(value-b.re[k])**2+(a.im[k]-b.im[k])**2,0));
export const MONITORED_DIMER_PDF_SHA256="376e1adf84021f558a33899f4b37019e088f58ef0ecee2dbc2774fda7d58709c";
export const MONITORED_DIMER_CSV_SHA256="e711c5217e9c89146ce162cff5842e330bb0ae61894d07348e90d86429ac4f4d";

/** Pinned archival table is comparison evidence, never reused as fresh samples. */
export function parseMonitoredDimerArchive(csv:string):MonitoredDimerArchiveRow[]{
  const lines=csv.trim().split(/\r?\n/);
  if(lines.shift()!=="gamma,t,p11_mc,p11_exact,mean_trajectory_entropy,master_purity,frobenius_error,mc_trace"||lines.length!==15)
    throw new Error("Invalid Chapter VIII archive table");
  return lines.map((line,index)=>{
    const cells=line.split(",").map(Number),gamma=[0,.5,2][Math.floor(index/5)],time=times[index%5];
    if(cells.length!==8||cells.some(value=>!Number.isFinite(value))||cells[0]!==gamma||cells[1]!==time||
       cells[2]<0||cells[2]>1||cells[3]<0||cells[3]>1||cells[4]<0||cells[4]>Math.log(3)+1e-8||
       cells[5]<0||cells[5]>1+1e-8||Math.abs(cells[7]-1)>1e-8)
      throw new Error("Invalid Chapter VIII archive row");
    return {gamma,time,p11Mc:cells[2],p11Exact:cells[3],meanTrajectoryEntropy:cells[4],masterPurity:cells[5]};
  });
}

export function monitoredDimer(request:MonitoredDimerRequest,source:MonitoredDimerSource,
  archive:MonitoredDimerArchiveRow[],runId:string,computedAt:string):MonitoredDimerResult{
  if(!isMonitoredDimerRequest(request)||source.pdfSha256!==MONITORED_DIMER_PDF_SHA256||
     source.csvSha256!==MONITORED_DIMER_CSV_SHA256||archive.length!==15)
    throw new Error("Monitored dimer requires the pinned Chapter VIII source and bounded request");
  const comparisons=285;
  const p11Bound=Math.sqrt(Math.log(2*comparisons/.001)/(2*request.trajectoriesPerStrength));
  const densityElementBound=2*p11Bound,entropyBound=Math.log(3)*p11Bound;
  let largestNormalizedDeviation=0;
  const strengths=[0,.5,2].map((gamma,group)=>{
    const masters=monitoredDimerMasterAt(gamma,step/2),transfer=noJumpTransfer(gamma);
    const draw=random((request.seed+Math.imul(group+1,0x9e3779b9))>>>0);
    const paths=Array.from({length:request.trajectoriesPerStrength},(_,index)=>
      path(gamma,index,draw,transfer));
    const samples=times.map((time,index)=>{
      const exact=masters[index],empirical=density(paths,index),reference=archive[group*5+index];
      const master={densityRe:exact.re,densityIm:exact.im,trace:trace(exact),p11:exact.re[4],
        purity:purity(exact),smallestPrincipalMinor:principalMinor(exact)};
      const ensemble={densityRe:empirical.re,densityIm:empirical.im,p11:empirical.re[4],
        meanModeEntropy:paths.reduce((sum,item)=>sum+item.frames[index].modeEntropy,0)/paths.length,
        frobeniusError:frobenius(empirical,exact)};
      if(!close(master.p11,reference.p11Exact,2e-8)||
         !close(master.purity,reference.masterPurity,2e-8)||
         Math.abs(master.trace-1)>2e-8||master.smallestPrincipalMinor< -2e-8)
        throw new Error("Computed master curve disagrees with pinned Chapter VIII values");
      largestNormalizedDeviation=Math.max(largestNormalizedDeviation,
        Math.abs(ensemble.p11-master.p11)/(p11Bound+.01));
      for(let k=0;k<9;k++)largestNormalizedDeviation=Math.max(largestNormalizedDeviation,
        Math.abs(empirical.re[k]-exact.re[k])/(densityElementBound+.01),
        Math.abs(empirical.im[k]-exact.im[k])/(densityElementBound+.01));
      return {time,master,ensemble,archive:reference};
    });
    return {gamma,samples,paths} as MonitoredDimerStrength;
  }) as MonitoredDimerResult["strengths"];
  if(largestNormalizedDeviation>1)
    throw new Error("Trajectory ensemble lies outside the stated simultaneous sampling band");
  return {schema:"quantum-rb87-monitored-dimer-result/v1",runId,source,
    model:{sites:2,particles:2,hoppingJ:1,interactionJ:4,
      initialAmplitudes:initial,jumpOperators:"sqrt(gamma) n_i",timeUnits:"hbar/J",trajectoryStep:0.005},
    seed:request.seed,trajectoriesPerStrength:request.trajectoriesPerStrength,
    strengths,uncertainty:{confidence:.999,simultaneousComparisons:comparisons,
      p11Bound,densityElementBound,entropyBound,largestNormalizedDeviation},computedAt};
}

/** Replay every conditional path and independently refine the deterministic master grid. */
export function consistentMonitoredDimer(result:MonitoredDimerResult,request:MonitoredDimerRequest,
  source:MonitoredDimerSource,archive:MonitoredDimerArchiveRow[]):boolean{
  try{
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(result?.runId??"")||
       !Number.isFinite(Date.parse(result?.computedAt??"")))return false;
    const expected=monitoredDimer(request,source,archive,result.runId,result.computedAt);
    if(JSON.stringify(result)!==JSON.stringify(expected))return false;
    for(const strength of result.strengths){
      const refined=monitoredDimerMasterAt(strength.gamma,step/4);
      for(let index=0;index<5;index++){
        const row=strength.samples[index],density=row.master;
        for(let k=0;k<9;k++)if(!close(density.densityRe[k],refined[index].re[k],1e-8)||
          !close(density.densityIm[k],refined[index].im[k],1e-8))return false;
        if(Math.abs(density.trace-1)>1e-8||density.smallestPrincipalMinor< -1e-8||
           !close(density.purity,purity(refined[index]),1e-8))return false;
      }
      for(const path of strength.paths)for(const frame of path.frames)
        if(!close(frame.norm,1,1e-9)||!close(frame.p11,
          frame.amplitudesRe[1]**2+frame.amplitudesIm[1]**2,1e-9))return false;
    }
    return result.uncertainty.largestNormalizedDeviation<=1;
  }catch{return false;}
}
