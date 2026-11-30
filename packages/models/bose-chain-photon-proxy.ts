import { boseChainBasis } from "./bose-chain";
import type { BoseChainTrajectoryResult, TrajectorySample } from "../contracts/bose-chain-trajectory";
import { isBoseChainPhotonProxyRequest,
  type BoseChainPhotonProxyRequest, type BoseChainPhotonProxyResult,
  type PhotonProxyDistribution, type PhotonProxyFrame } from "../contracts/bose-chain-photon-proxy";

export const photonCountBins = ["0", "1", "2", "3–5", "6–11", "12+"] as const;
const countCap = 48 as const;
const basis = [0,1,2].map(n=>boseChainBasis(3,n));
const empty = (): PhotonProxyDistribution => ({number:Array.from({length:3},()=>Array(6).fill(0) as number[]),
  parity:Array.from({length:3},()=>Array(6).fill(0) as number[])});
const bin = (count:number) => count<=2?count:count<=5?3:count<=11?4:5;
function random(seed:number) {
  let value=seed>>>0;
  return () => {value=(Math.imul(1664525,value)+1013904223)>>>0;return (value+.5)/4294967296;};
}
function choose(weights:number[],uniform:number) {
  let cumulative=0;
  for(let k=0;k<weights.length;k++){cumulative+=weights[k];if(uniform<cumulative)return k;}
  return weights.length-1;
}
/** Exact Poisson probabilities for 0..47 with an inclusive 48+ overflow bucket. */
export function photonCountProbabilities(mean:number):number[] {
  if(!Number.isFinite(mean)||mean<0||mean>18)throw new Error("Photon proxy mean is out of bounds");
  const values=Array(countCap+1).fill(0) as number[];
  values[0]=Math.exp(-mean);
  let sum=values[0];
  for(let k=1;k<countCap;k++){values[k]=values[k-1]*mean/k;sum+=values[k];}
  values[countCap]=Math.max(0,1-sum);
  return values;
}
function sixBins(counts:number[]) {
  const values=Array(6).fill(0) as number[];
  counts.forEach((probability,count)=>{values[bin(count)]+=probability;});
  return values;
}
function probabilities(state:TrajectorySample) {
  const weights=state.amplitudesRe.map((re,k)=>re*re+state.amplitudesIm[k]**2);
  const total=weights.reduce((sum,value)=>sum+value,0);
  if(!(Math.abs(total-1)<1e-9))throw new Error("Photon proxy source state is not normalized");
  return weights.map(weight=>weight/total);
}
function posterior(prior:number[],sector:0|1|2,counts:number[],lookup:number[][]) {
  const weights=prior.map((weight,k)=>weight*basis[sector][k].reduce((product,n,site)=>
    product*lookup[n][counts[site]],1));
  const total=weights.reduce((sum,value)=>sum+value,0);
  if(!(total>0))throw new Error("Photon proxy observation has zero likelihood");
  const normalized=weights.map(value=>value/total);
  const means=[0,1,2].map(site=>basis[sector].reduce((sum,occupation,k)=>
    sum+occupation[site]*normalized[k],0));
  return {normalized,means};
}
/** Counterfactual frozen-occupation count windows; no scattering backaction or jump detection. */
export function boseChainPhotonProxy(trajectory:BoseChainTrajectoryResult,trajectoryHash:string,
  request:BoseChainPhotonProxyRequest,runId:string,computedAt:string):BoseChainPhotonProxyResult {
  if(!isBoseChainPhotonProxyRequest(request)||trajectory.runId!==request.trajectoryRunId||
     trajectoryHash!==request.trajectoryResultSha256||trajectory.model.sites!==3||
     trajectory.model.initialParticles!==2||trajectory.grid.samples!==21||
     trajectory.trajectories.length!==trajectory.trajectoryCount)
    throw new Error("Photon proxy source trajectory changed");
  const lookupNumber=[0,1,2].map(n=>photonCountProbabilities(request.background+request.signal*n));
  const lookupParity=[0,1,2].map(n=>photonCountProbabilities(request.background+request.signal*(n%2)));
  const binsNumber=lookupNumber.map(sixBins),binsParity=lookupParity.map(sixBins);
  const draw=random(request.seed),samples:PhotonProxyFrame[]=[];
  for(const sampleIndex of request.sampleIndices){
    const predicted=empty(),frequencies=empty();
    const shots=trajectory.trajectories.map((path,trajectoryIndex)=>{
      const state=path.samples[sampleIndex],prior=probabilities(state);
      const fockIndex=choose(prior,draw());
      const latentOccupation=[...basis[state.particles][fockIndex]];
      const numberCounts=latentOccupation.map(n=>choose(lookupNumber[n],draw()));
      const parityCounts=latentOccupation.map(n=>choose(lookupParity[n],draw()));
      const numberPosterior=posterior(prior,state.particles,numberCounts,lookupNumber);
      const parityPosterior=posterior(prior,state.particles,parityCounts,lookupParity);
      for(let site=0;site<3;site++){
        frequencies.number[site][bin(numberCounts[site])]++;
        frequencies.parity[site][bin(parityCounts[site])]++;
      }
      for(const [k,occupation] of basis[state.particles].entries()){
        const weight=prior[k]/trajectory.trajectoryCount;
        for(let site=0;site<3;site++)for(let group=0;group<6;group++){
          predicted.number[site][group]+=weight*binsNumber[occupation[site]][group];
          predicted.parity[site][group]+=weight*binsParity[occupation[site]][group];
        }
      }
      return {trajectoryIndex,particles:state.particles,fockIndex,latentOccupation,
        numberCounts,parityCounts,numberPosterior:numberPosterior.normalized,
        parityPosterior:parityPosterior.normalized,numberSiteMeans:numberPosterior.means,
        paritySiteMeans:parityPosterior.means};
    });
    for(const mode of ["number","parity"] as const)for(const row of frequencies[mode])
      for(let group=0;group<6;group++)row[group]/=trajectory.trajectoryCount;
    samples.push({sampleIndex,time:trajectory.grid.duration*sampleIndex/20,shots,predicted,frequencies});
  }
  const comparisons=request.sampleIndices.length*2*3*6;
  const probabilityBound=Math.sqrt(Math.log(2*comparisons/.001)/(2*trajectory.trajectoryCount));
  let largestNormalizedDeviation=0;
  for(const frame of samples)for(const mode of ["number","parity"] as const)
    for(let site=0;site<3;site++)for(let group=0;group<6;group++)
      largestNormalizedDeviation=Math.max(largestNormalizedDeviation,
        Math.abs(frame.predicted[mode][site][group]-frame.frequencies[mode][site][group])/probabilityBound);
  if(largestNormalizedDeviation>1+1e-8)
    throw new Error("Photon proxy frequencies exceeded the stated simultaneous sampling bound");
  return {schema:"quantum-bose-chain-photon-proxy-result/v1",runId,
    source:{trajectoryRunId:trajectory.runId,trajectoryResultSha256:trajectoryHash,
      quenchRunId:trajectory.source.runId,quenchResultSha256:trajectory.source.resultSha256},
    response:{type:"frozen-occupation-photon-proxy/v1",signal:request.signal,
      background:request.background,numberMean:"background + signal * n",
      parityMean:"background + signal * (n mod 2)",countCap,
      countBins:[...photonCountBins]},seed:request.seed,samples,
    uncertainty:{confidence:.999,comparisons,probabilityBound,largestNormalizedDeviation},computedAt};
}
export function consistentBoseChainPhotonProxy(trajectory:BoseChainTrajectoryResult,trajectoryHash:string,
  result:BoseChainPhotonProxyResult):boolean {
  try {
    const request={trajectoryRunId:result.source.trajectoryRunId,
      trajectoryResultSha256:result.source.trajectoryResultSha256,
      sampleIndices:result.samples.map(frame=>frame.sampleIndex),seed:result.seed,
      signal:result.response.signal,background:result.response.background};
    const expected=boseChainPhotonProxy(trajectory,trajectoryHash,request,result.runId,result.computedAt);
    return JSON.stringify(expected)===JSON.stringify(result);
  }catch{return false;}
}
