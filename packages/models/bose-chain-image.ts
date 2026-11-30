import { boseChainBasis } from "./bose-chain";
import { photonCountProbabilities } from "./bose-chain-photon-proxy";
import type { BoseChainTrajectoryResult, TrajectorySample } from "../contracts/bose-chain-trajectory";
import { isBoseChainImageRequest,
  type BoseChainImageRequest, type BoseChainImageResult,
  type ChainImageFrame, type ChainImageProfile } from "../contracts/bose-chain-image";

const pixels=9 as const,centers=[2,4,6] as [2,4,6],cap=48 as const;
const basis=[0,1,2].map(n=>boseChainBasis(3,n));
const empty=():ChainImageProfile=>({numberEmpty:Array(9).fill(0) as number[],
  parityEmpty:Array(9).fill(0) as number[],numberMean:Array(9).fill(0) as number[],
  parityMean:Array(9).fill(0) as number[]});
function random(seed:number){let value=seed>>>0;return()=>{
  value=(Math.imul(1664525,value)+1013904223)>>>0;return(value+.5)/4294967296;};}
function choose(weights:number[],uniform:number){let cumulative=0;
  for(let k=0;k<weights.length;k++){cumulative+=weights[k];if(uniform<cumulative)return k;}
  return weights.length-1;}
/** Each site's sampled point-spread weights sum to one across the nine-pixel strip. */
export function chainImageKernel(sigma:number):number[][]{
  if(!Number.isFinite(sigma)||sigma<.35||sigma>1.5)throw new Error("Image width is out of bounds");
  const matrix=Array.from({length:pixels},()=>Array(3).fill(0) as number[]);
  for(let site=0;site<3;site++){
    const raw=Array.from({length:pixels},(_,pixel)=>Math.exp(-((pixel-centers[site])**2)/(2*sigma*sigma)));
    const total=raw.reduce((a,b)=>a+b,0);
    for(let pixel=0;pixel<pixels;pixel++)matrix[pixel][site]=raw[pixel]/total;
  }
  return matrix;
}
export function chainImagePixelMeans(occupation:number[],kernel:number[][],signal:number,background:number,
  mode:"number"|"parity"):number[]{
  return Array.from({length:pixels},(_,pixel)=>background+signal*occupation.reduce((sum,n,site)=>
    sum+(mode==="number"?n:n%2)*kernel[pixel][site],0));
}
function prior(state:TrajectorySample){
  const weights=state.amplitudesRe.map((re,k)=>re*re+state.amplitudesIm[k]**2);
  const total=weights.reduce((a,b)=>a+b,0);
  if(!(Math.abs(total-1)<1e-9))throw new Error("Image source conditional state is not normalized");
  return weights.map(value=>value/total);
}
type Cache=ReturnType<typeof buildCache>;
function buildCache(kernel:number[][],signal:number,background:number){
  return [0,1,2].map(sector=>basis[sector].map(occupation=>{
    const numberMeans=chainImagePixelMeans(occupation,kernel,signal,background,"number");
    const parityMeans=chainImagePixelMeans(occupation,kernel,signal,background,"parity");
    return {number:numberMeans.map(photonCountProbabilities),
      parity:parityMeans.map(photonCountProbabilities)};
  }));
}
function posterior(weights:number[],sector:0|1|2,counts:number[],cache:Cache,mode:"number"|"parity"){
  const logs=weights.map((weight,k)=>weight>0?Math.log(weight)+counts.reduce((sum,count,pixel)=>{
    const likelihood=cache[sector][k][mode][pixel][count];
    return likelihood>0?sum+Math.log(likelihood):-Infinity;
  },0):-Infinity);
  const maximum=Math.max(...logs);
  if(!Number.isFinite(maximum))throw new Error("Image count record has zero likelihood");
  const raw=logs.map(value=>Math.exp(value-maximum)),total=raw.reduce((a,b)=>a+b,0);
  const normalized=raw.map(value=>value/total);
  const means=[0,1,2].map(site=>basis[sector].reduce((sum,occupation,k)=>
    sum+occupation[site]*normalized[k],0));
  return {normalized,means};
}
function cappedMean(probabilities:number[]){return probabilities.reduce((sum,value,count)=>sum+count*value,0);}
/** Independent counterfactual image windows; no scattering backaction or camera calibration. */
export function boseChainImage(trajectory:BoseChainTrajectoryResult,trajectoryHash:string,
  request:BoseChainImageRequest,runId:string,computedAt:string):BoseChainImageResult{
  if(!isBoseChainImageRequest(request)||trajectory.runId!==request.trajectoryRunId||
     trajectoryHash!==request.trajectoryResultSha256||trajectory.model.sites!==3||
     trajectory.model.initialParticles!==2||trajectory.grid.samples!==21||
     trajectory.trajectories.length!==trajectory.trajectoryCount)
    throw new Error("Image source trajectory changed");
  const kernel=chainImageKernel(request.sigma),cache=buildCache(kernel,request.signal,request.background);
  const draw=random(request.seed),samples:ChainImageFrame[]=[];
  for(const sampleIndex of request.sampleIndices){
    const predicted=empty(),observed=empty();
    const shots=trajectory.trajectories.map((path,trajectoryIndex)=>{
      const state=path.samples[sampleIndex],weights=prior(state),fockIndex=choose(weights,draw());
      const latentOccupation=[...basis[state.particles][fockIndex]];
      const chosen=cache[state.particles][fockIndex];
      const numberPixels=chosen.number.map(distribution=>choose(distribution,draw()));
      const parityPixels=chosen.parity.map(distribution=>choose(distribution,draw()));
      const numberPosterior=posterior(weights,state.particles,numberPixels,cache,"number");
      const parityPosterior=posterior(weights,state.particles,parityPixels,cache,"parity");
      for(let pixel=0;pixel<pixels;pixel++){
        observed.numberEmpty[pixel]+=Number(numberPixels[pixel]===0)/trajectory.trajectoryCount;
        observed.parityEmpty[pixel]+=Number(parityPixels[pixel]===0)/trajectory.trajectoryCount;
        observed.numberMean[pixel]+=numberPixels[pixel]/trajectory.trajectoryCount;
        observed.parityMean[pixel]+=parityPixels[pixel]/trajectory.trajectoryCount;
      }
      for(const [k] of basis[state.particles].entries())for(let pixel=0;pixel<pixels;pixel++){
        const weight=weights[k]/trajectory.trajectoryCount;
        const number=cache[state.particles][k].number[pixel],parity=cache[state.particles][k].parity[pixel];
        predicted.numberEmpty[pixel]+=weight*number[0];
        predicted.parityEmpty[pixel]+=weight*parity[0];
        predicted.numberMean[pixel]+=weight*cappedMean(number);
        predicted.parityMean[pixel]+=weight*cappedMean(parity);
      }
      return {trajectoryIndex,particles:state.particles,fockIndex,latentOccupation,
        numberPixels,parityPixels,numberPosterior:numberPosterior.normalized,
        parityPosterior:parityPosterior.normalized,numberSiteMeans:numberPosterior.means,
        paritySiteMeans:parityPosterior.means};
    });
    samples.push({sampleIndex,time:trajectory.grid.duration*sampleIndex/20,shots,predicted,observed});
  }
  const comparisons=request.sampleIndices.length*2*pixels;
  const zeroFractionBound=Math.sqrt(Math.log(2*comparisons/.001)/(2*trajectory.trajectoryCount));
  let largestNormalizedDeviation=0;
  for(const frame of samples)for(const mode of ["number","parity"] as const)
    for(let pixel=0;pixel<pixels;pixel++){
      const key=mode==="number"?"numberEmpty":"parityEmpty";
      largestNormalizedDeviation=Math.max(largestNormalizedDeviation,
        Math.abs(frame.predicted[key][pixel]-frame.observed[key][pixel])/zeroFractionBound);
    }
  if(largestNormalizedDeviation>1+1e-8)
    throw new Error("Image zero-count frequencies exceeded the simultaneous sampling bound");
  return {schema:"quantum-bose-chain-image-result/v1",runId,
    source:{trajectoryRunId:trajectory.runId,trajectoryResultSha256:trajectoryHash,
      quenchRunId:trajectory.source.runId,quenchResultSha256:trajectory.source.resultSha256},
    response:{type:"frozen-occupation-pixel-strip/v1",pixels,siteCenters:centers,sigma:request.sigma,
      signal:request.signal,background:request.background,
      numberMean:"background + signal * sum_i n_i K(pixel,i)",
      parityMean:"background + signal * sum_i (n_i mod 2) K(pixel,i)",kernel,countCap:cap},
    seed:request.seed,samples,
    uncertainty:{confidence:.999,comparisons,zeroFractionBound,largestNormalizedDeviation},computedAt};
}
export function consistentBoseChainImage(trajectory:BoseChainTrajectoryResult,trajectoryHash:string,
  result:BoseChainImageResult):boolean{
  try{
    const request={trajectoryRunId:result.source.trajectoryRunId,
      trajectoryResultSha256:result.source.trajectoryResultSha256,
      sampleIndices:result.samples.map(frame=>frame.sampleIndex),seed:result.seed,
      signal:result.response.signal,background:result.response.background,sigma:result.response.sigma};
    const expected=boseChainImage(trajectory,trajectoryHash,request,result.runId,result.computedAt);
    return JSON.stringify(expected)===JSON.stringify(result);
  }catch{return false;}
}
