import {isPreparationRequest,type PreparationArchiveRow,type PreparationFrame,
  type PreparationPath,type PreparationRequest,type PreparationResult,type PreparationSource} from "../contracts/rb87-preparation";
import {MONITORED_DIMER_PDF_SHA256} from "./rb87-monitored-dimer";

export const PREPARATION_PDF_SHA256=MONITORED_DIMER_PDF_SHA256;
export const PREPARATION_CSV_SHA256="f42b578f78a5a38f36476f8f4e6e3c0d1b003ad6014beb8877ff44d854367cb9";
const root2=Math.SQRT2;
const symmetric=1/Math.sqrt(1+(1+root2)**2);
export const PREPARATION_G=[symmetric/root2,(1+root2)*symmetric,symmetric/root2];
export const PREPARATION_E=[Math.SQRT1_2,0,-Math.SQRT1_2];
export const PREPARATION_ENERGIES=[2-2*root2,4] as const;
const h=[4,-root2,0,-root2,0,-root2,0,-root2,4];
const times=Array.from({length:21},(_,i)=>i/4);
const close=(a:number,b:number,tolerance=1e-10)=>Number.isFinite(a)&&Math.abs(a-b)<=tolerance*(1+Math.abs(b));
const outer=(v:number[])=>v.flatMap(a=>v.map(b=>a*b));
const gg=outer(PREPARATION_G),ee=outer(PREPARATION_E);
const fidelity=(time:number)=>1-.75*Math.exp(-time);
const density=(groundWeight:number)=>gg.map((value,i)=>groundWeight*value+(1-groundWeight)*ee[i]);
const trace=(rho:number[])=>rho[0]+rho[4]+rho[8];
const purity=(rho:number[])=>rho.reduce((sum,value)=>sum+value*value,0);
const norm=(v:number[])=>v.reduce((sum,value)=>sum+value*value,0);
const frobenius=(a:number[],b:number[])=>Math.sqrt(a.reduce((sum,value,i)=>sum+(value-b[i])**2,0));
function principalMinor(rho:number[]):number{
  const d=[rho[0],rho[4],rho[8]];
  return Math.min(...d,d[0]*d[1]-rho[1]**2,d[0]*d[2]-rho[2]**2,
    d[1]*d[2]-rho[5]**2,d[0]*d[1]*d[2]+2*rho[1]*rho[5]*rho[2]-
    d[0]*rho[5]**2-d[1]*rho[2]**2-d[2]*rho[1]**2);
}
/** Direct finite-sector Lindblad derivative in the Fock basis, independent of the fidelity law. */
function masterDerivative(rho:number[]):{re:number[];im:number[]}{
  const re=Array(9).fill(0) as number[],im=Array(9).fill(0) as number[];
  // L=|G><E| at kappa=1; L†L=|E><E|.
  const excitedWeight=PREPARATION_E.reduce((sum,value,a)=>
    sum+value*PREPARATION_E.reduce((inner,other,b)=>inner+other*rho[3*a+b],0),0);
  for(let a=0;a<3;a++)for(let b=0;b<3;b++){
    const ab=3*a+b;
    re[ab]=excitedWeight*gg[ab];
    for(let k=0;k<3;k++){
      re[ab]-=.5*(ee[3*a+k]*rho[3*k+b]+rho[3*a+k]*ee[3*k+b]);
      im[ab]-=h[3*a+k]*rho[3*k+b]-rho[3*a+k]*h[3*k+b];
    }
  }
  return {re,im};
}
function derivativeResidual(time:number,rho:number[]):number{
  const direct=masterDerivative(rho),analytic=gg.map((value,i)=>.75*Math.exp(-time)*(value-ee[i]));
  return Math.max(...direct.re.map((value,i)=>Math.abs(value-analytic[i])),
    ...direct.im.map(value=>Math.abs(value)));
}
function rng(seed:number){let value=seed>>>0;return()=>{
  value=(Math.imul(value,1664525)+1013904223)>>>0;return(value+.5)/4294967296;
};}
function path(index:number,draw:()=>number):PreparationPath{
  const initialState=draw()<.25?"G":"E";
  const waiting=initialState==="E"?-Math.log(draw()):null;
  const resetTime=waiting!==null&&waiting<=5?waiting:null;
  const frames:PreparationFrame[]=times.map(kappaTime=>{
    const state=initialState==="G"||resetTime!==null&&resetTime<=kappaTime?"G":"E";
    const amplitudes=state==="G"?[...PREPARATION_G]:[...PREPARATION_E];
    return {kappaTime,state,amplitudes,norm:norm(amplitudes),targetFidelity:state==="G"?1:0};
  });
  return {index,initialState,resetTime,frames};
}
export function parsePreparationArchive(csv:string):PreparationArchiveRow[]{
  const lines=csv.trim().split(/\r?\n/);
  if(lines.shift()!=="kappa_t,exact_target_fidelity,3000_trajectory_fidelity"||lines.length!==21)
    throw new Error("Invalid Chapter VIII preparation table");
  return lines.map((line,index)=>{
    const cells=line.split(",").map(Number),time=times[index];
    if(cells.length!==3||cells.some(value=>!Number.isFinite(value))||!close(cells[0],time,1e-12)||
      !close(cells[1],fidelity(time),1e-12)||cells[2]<0||cells[2]>1)
      throw new Error("Invalid Chapter VIII preparation row");
    return {kappaTime:time,exactFidelity:cells[1],trajectoryFidelity:cells[2]};
  });
}
export function preparation(request:PreparationRequest,source:PreparationSource,
  archive:PreparationArchiveRow[],runId:string,computedAt:string):PreparationResult{
  if(!isPreparationRequest(request)||source.pdfSha256!==PREPARATION_PDF_SHA256||
    source.csvSha256!==PREPARATION_CSV_SHA256||archive.length!==21||
    !archive.every((row,i)=>row.kappaTime===times[i]&&close(row.exactFidelity,fidelity(times[i]),1e-12)))
    throw new Error("Preparation requires the pinned Chapter VIII source and bounded request");
  for(const [vector,energy] of [[PREPARATION_G,PREPARATION_ENERGIES[0]],
    [PREPARATION_E,PREPARATION_ENERGIES[1]]] as [number[],number][]){
    if(!close(norm(vector),1)||Math.max(...vector.map((value,a)=>Math.abs(
      h.slice(3*a,3*a+3).reduce((sum,entry,b)=>sum+entry*vector[b],0)-energy*value)))>1e-12)
      throw new Error("Preparation eigenstate definition failed");
  }
  if(Math.abs(PREPARATION_G.reduce((sum,value,i)=>sum+value*PREPARATION_E[i],0))>1e-12)
    throw new Error("Preparation eigenstates are not orthogonal");
  // One stream per run makes every initial-state and waiting-time draw replayable.
  const draw=rng(request.seed);
  const paths=Array.from({length:request.trajectories},(_,index)=>path(index,draw));
  const bound=Math.sqrt(Math.log(2*21/.001)/(2*request.trajectories));
  let largest=0;
  const samples=times.map((kappaTime,index)=>{
    const exact=fidelity(kappaTime),rho=density(exact);
    const average=paths.reduce((sum,item)=>sum+item.frames[index].targetFidelity,0)/paths.length;
    const sampled=density(average),residual=derivativeResidual(kappaTime,rho);
    const master={density:rho,trace:trace(rho),purity:purity(rho),targetFidelity:exact,
      smallestPrincipalMinor:principalMinor(rho),equationResidual:residual};
    const ensemble={density:sampled,targetFidelity:average,frobeniusError:frobenius(sampled,rho)};
    if(!close(exact,archive[index].exactFidelity,1e-12)||Math.abs(master.trace-1)>1e-12||
      master.smallestPrincipalMinor< -1e-12||residual>1e-12)
      throw new Error("Preparation master equation failed verification");
    largest=Math.max(largest,Math.abs(average-exact)/bound);
    return {kappaTime,master,ensemble,archive:archive[index]};
  });
  if(largest>1)throw new Error("Preparation paths exceed the simultaneous sampling band");
  return {schema:"quantum-rb87-preparation-result/v1",runId,computedAt,source,
    model:{sites:2,particles:2,hoppingJ:1,interactionJ:4,kappaJ:1,
      basis:["|20>","|11>","|02>"],groundEnergyJ:PREPARATION_ENERGIES[0],
      excitedEnergyJ:4,groundAmplitudes:[...PREPARATION_G],excitedAmplitudes:[...PREPARATION_E],
      initialTargetFidelity:.25,initialDensity:"0.25 |G><G| + 0.75 |E><E|",
      jumpOperator:"sqrt(kappa) |G><E|",phaseConvention:"global eigenstate phases removed"},
    seed:request.seed,trajectories:request.trajectories,
    paths,samples,uncertainty:{confidence:.999,simultaneousComparisons:21,
      fidelityBound:bound,largestNormalizedDeviation:largest}};
}
export function consistentPreparation(result:PreparationResult,request:PreparationRequest,
  source:PreparationSource,archive:PreparationArchiveRow[]):boolean{
  try{
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(result?.runId??"")||
       !Number.isFinite(Date.parse(result?.computedAt??"")))return false;
    if(JSON.stringify(result)!==JSON.stringify(preparation(request,source,archive,result.runId,result.computedAt)))return false;
    for(const row of result.samples)if(Math.abs(row.master.trace-1)>1e-12||
      row.master.smallestPrincipalMinor< -1e-12||row.master.equationResidual>1e-12||
      !close(row.master.targetFidelity,1-.75*Math.exp(-row.kappaTime),1e-12))return false;
    return result.paths.every(item=>item.frames.every(frame=>close(frame.norm,1,1e-12)))&&
      result.uncertainty.largestNormalizedDeviation<=1;
  }catch{return false;}
}
