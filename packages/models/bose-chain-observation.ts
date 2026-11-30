import { boseChainBasis } from "./bose-chain";
import type { BoseChainTrajectoryResult } from "../contracts/bose-chain-trajectory";
import { isBoseChainObservationRequest,
  type BoseChainObservationRequest, type BoseChainObservationResult,
  type ObservationFrame, type OutcomeDistribution } from "../contracts/bose-chain-observation";

const basis = [0,1,2].map(n=>boseChainBasis(3,n));
const empty = (): OutcomeDistribution => ({ idealNumber: Array.from({length:3},()=>[0,0,0]),
  idealParity: Array.from({length:3},()=>[0,0]), observedNumber: Array.from({length:3},()=>[0,0,0]),
  observedParity: Array.from({length:3},()=>[0,0]) });
const keys = ["idealNumber","idealParity","observedNumber","observedParity"] as const;
function random(seed: number) {
  let value = seed >>> 0;
  return () => { value = (Math.imul(1664525,value)+1013904223)>>>0;
    return (value+.5)/4294967296; };
}
function choose(probabilities: number[], uniform: number) {
  let cumulative = 0;
  for (let k=0;k<probabilities.length;k++) { cumulative += probabilities[k]; if (uniform<cumulative) return k; }
  return probabilities.length-1;
}
/** Explicit toy response: each atom is detected independently, then at most one false count is added. */
export function numberResponse(n: number, efficiency: number, falsePositive: number): number[] {
  const counts = [0,0,0];
  for (let detected=0;detected<=n;detected++) {
    const combination = n===2 && detected===1 ? 2 : 1;
    const probability = combination * efficiency**detected * (1-efficiency)**(n-detected);
    counts[detected] += probability*(1-falsePositive);
    counts[Math.min(2,detected+1)] += probability*falsePositive;
  }
  return counts;
}
/** Binary parity response is a separate counterfactual readout of the same latent occupation. */
export function parityResponse(n: number, efficiency: number, falsePositive: number): number[] {
  const one = n%2 ? efficiency : falsePositive;
  return [1-one,one];
}
function expectedDistribution(trajectory: BoseChainTrajectoryResult, sampleIndex: number): OutcomeDistribution {
  const result = empty(), count = trajectory.trajectoryCount;
  for (const path of trajectory.trajectories) {
    const state = path.samples[sampleIndex];
    for (const [k,occupation] of basis[state.particles].entries()) {
      const probability = (state.amplitudesRe[k]**2+state.amplitudesIm[k]**2)/count;
      for (let site=0;site<3;site++) {
        const n = occupation[site];
        result.idealNumber[site][n] += probability;
        result.idealParity[site][n%2] += probability;
      }
    }
  }
  return result;
}
function completeResponse(distribution: OutcomeDistribution, efficiency: number, falsePositive: number) {
  for (let site=0;site<3;site++) for (let n=0;n<=2;n++) {
    const weight=distribution.idealNumber[site][n], number=numberResponse(n,efficiency,falsePositive);
    const parity=parityResponse(n,efficiency,falsePositive);
    for(let k=0;k<3;k++) distribution.observedNumber[site][k] += weight*number[k];
    for(let k=0;k<2;k++) distribution.observedParity[site][k] += weight*parity[k];
  }
}
/** Seeded paired counterfactual readouts: one latent Fock draw per conditional state. */
export function boseChainObservations(trajectory: BoseChainTrajectoryResult, trajectoryHash: string,
  request: BoseChainObservationRequest, runId: string, computedAt: string): BoseChainObservationResult {
  if (!isBoseChainObservationRequest(request) || trajectory.runId!==request.trajectoryRunId ||
      trajectoryHash!==request.trajectoryResultSha256 || trajectory.model.sites!==3 ||
      trajectory.model.initialParticles!==2 || trajectory.grid.samples!==21 ||
      trajectory.trajectories.length!==trajectory.trajectoryCount)
    throw new Error("Observation source trajectory changed");
  const draw = random(request.seed), samples: ObservationFrame[] = [];
  for (const sampleIndex of request.sampleIndices) {
    const predicted = expectedDistribution(trajectory,sampleIndex);
    completeResponse(predicted,request.efficiency,request.falsePositive);
    const frequencies = empty();
    const shots = trajectory.trajectories.map((path,trajectoryIndex)=>{
      const state = path.samples[sampleIndex];
      const weights = state.amplitudesRe.map((re,k)=>re*re+state.amplitudesIm[k]**2);
      const total = weights.reduce((sum,value)=>sum+value,0);
      if (!(Math.abs(total-1)<1e-9)) throw new Error("Conditional source state is not normalized");
      const fockIndex = choose(weights.map(value=>value/total),draw());
      const idealNumber = [...basis[state.particles][fockIndex]], idealParity = idealNumber.map(n=>n%2);
      const observedNumber = idealNumber.map(n=>choose(numberResponse(n,request.efficiency,request.falsePositive),draw()));
      const observedParity = idealNumber.map(n=>choose(parityResponse(n,request.efficiency,request.falsePositive),draw()));
      for(let site=0;site<3;site++) {
        frequencies.idealNumber[site][idealNumber[site]]++;
        frequencies.idealParity[site][idealParity[site]]++;
        frequencies.observedNumber[site][observedNumber[site]]++;
        frequencies.observedParity[site][observedParity[site]]++;
      }
      return {trajectoryIndex,particles:state.particles,fockIndex,idealNumber,idealParity,observedNumber,observedParity};
    });
    for(const key of keys) for(const row of frequencies[key]) for(let k=0;k<row.length;k++) row[k]/=trajectory.trajectoryCount;
    samples.push({sampleIndex,time:trajectory.grid.duration*sampleIndex/20,shots,predicted,frequencies});
  }
  const comparisons = request.sampleIndices.length*3*(3+2+3+2);
  const probabilityBound = Math.sqrt(Math.log(2*comparisons/.001)/(2*trajectory.trajectoryCount));
  let largestNormalizedDeviation = 0;
  for(const frame of samples) for(const key of keys) for(let site=0;site<3;site++)
    for(let k=0;k<frame.predicted[key][site].length;k++)
      largestNormalizedDeviation = Math.max(largestNormalizedDeviation,
        Math.abs(frame.predicted[key][site][k]-frame.frequencies[key][site][k])/probabilityBound);
  if(largestNormalizedDeviation>1+1e-8)
    throw new Error("Observed frequencies exceeded the stated simultaneous sampling bound");
  return {schema:"quantum-bose-chain-observation-result/v1",runId,
    source:{trajectoryRunId:trajectory.runId,trajectoryResultSha256:trajectoryHash,
      quenchRunId:trajectory.source.runId,quenchResultSha256:trajectory.source.resultSha256},
    response:{type:"bounded-site-response/v1",efficiency:request.efficiency,falsePositive:request.falsePositive,
      numberRule:"independent atom detection plus one false count, saturated at two",
      parityRule:"one bit reported with efficiency for odd and false-positive rate for even"},
    seed:request.seed,samples,
    uncertainty:{confidence:.999,comparisons,probabilityBound,largestNormalizedDeviation},computedAt};
}
export function consistentBoseChainObservations(trajectory: BoseChainTrajectoryResult, trajectoryHash: string,
  result: BoseChainObservationResult): boolean {
  try {
    const request = {trajectoryRunId:result.source.trajectoryRunId,
      trajectoryResultSha256:result.source.trajectoryResultSha256,
      sampleIndices:result.samples.map(frame=>frame.sampleIndex),seed:result.seed,
      efficiency:result.response.efficiency,falsePositive:result.response.falsePositive};
    const expected = boseChainObservations(trajectory,trajectoryHash,request,result.runId,result.computedAt);
    return JSON.stringify(expected)===JSON.stringify(result);
  } catch { return false; }
}
