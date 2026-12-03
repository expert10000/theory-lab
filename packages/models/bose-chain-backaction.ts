import type { BoseChainQuenchResult, BoseChainQuenchRow } from "../contracts/bose-chain-quench";
import type { BoseChainEntanglementResult } from "../contracts/bose-chain-entanglement";
import { boseChainEntanglement, consistentBoseChainEntanglement } from "./bose-chain-entanglement";
import { isBoseChainBackactionRequest, type BoseChainBackactionChannel,
  type BoseChainBackactionOutcome, type BoseChainBackactionRequest,
  type BoseChainBackactionResult, type BoseChainBackactionState } from "../contracts/bose-chain-backaction";

const close = (a: number, b: number, tolerance = 2e-8) =>
  Number.isFinite(a) && Math.abs(a-b) <= tolerance * (1+Math.abs(b));
const labels = { number: ["0","1","2"], parity: ["even","odd"] } as const;
const outcomeFor = (occupation: number, channel: "number"|"parity") =>
  channel === "number" ? String(occupation) : occupation % 2 ? "odd" : "even";
const norm = (re: number[], im: number[]) => re.reduce((sum,value,k)=>sum+value*value+im[k]*im[k],0);

function state(source: BoseChainQuenchResult, row: BoseChainQuenchRow,
  amplitudesRe: number[], amplitudesIm: number[]): BoseChainBackactionState {
  const occupation = Array(4).fill(0) as number[];
  for (let k=0;k<source.basis.occupations.length;k++) {
    const probability = amplitudesRe[k]**2+amplitudesIm[k]**2;
    for (let site=0;site<4;site++) occupation[site]+=probability*source.basis.occupations[k][site];
  }
  const synthetic = {...source,rows:[{...row,amplitudesRe,amplitudesIm}]} as BoseChainQuenchResult;
  const cuts = boseChainEntanglement(synthetic,"0".repeat(64),"backaction-state","2026-01-01T00:00:00.000Z")
    .frames[0].cuts;
  return {amplitudesRe,amplitudesIm,occupation,cuts};
}

function diagnostics(source: BoseChainQuenchResult, row: BoseChainQuenchRow,
  siteIndex: number, channel: BoseChainBackactionChannel) {
  const probabilitySum=channel.outcomes.reduce((sum,branch)=>sum+branch.probability,0);
  const maximumConditionalNormError=Math.max(0,...channel.outcomes.map(branch=>branch.state ?
    Math.abs(norm(branch.state.amplitudesRe,branch.state.amplitudesIm)-1) : 0));
  let maximumEnsembleError=0;
  for(let a=0;a<source.basis.occupations.length;a++)for(let b=0;b<source.basis.occupations.length;b++){
    const same=outcomeFor(source.basis.occupations[a][siteIndex],channel.channel)===
      outcomeFor(source.basis.occupations[b][siteIndex],channel.channel);
    const targetRe=same ? row.amplitudesRe[a]*row.amplitudesRe[b]+row.amplitudesIm[a]*row.amplitudesIm[b] : 0;
    const targetIm=same ? row.amplitudesIm[a]*row.amplitudesRe[b]-row.amplitudesRe[a]*row.amplitudesIm[b] : 0;
    let reconstructedRe=0,reconstructedIm=0;
    for(const branch of channel.outcomes)if(branch.state){
      const {amplitudesRe:re,amplitudesIm:im}=branch.state;
      reconstructedRe+=branch.probability*(re[a]*re[b]+im[a]*im[b]);
      reconstructedIm+=branch.probability*(im[a]*re[b]-re[a]*im[b]);
    }
    maximumEnsembleError=Math.max(maximumEnsembleError,
      Math.abs(targetRe-reconstructedRe),Math.abs(targetIm-reconstructedIm));
  }
  return {probabilitySum,maximumConditionalNormError,maximumEnsembleError};
}

function channel(source: BoseChainQuenchResult, row: BoseChainQuenchRow,
  siteIndex: number, kind: "number"|"parity"): BoseChainBackactionChannel {
  const outcomes: BoseChainBackactionOutcome[] = labels[kind].map(label=>{
    const projectedRe=row.amplitudesRe.map((value,k)=>
      outcomeFor(source.basis.occupations[k][siteIndex],kind)===label ? value : 0);
    const projectedIm=row.amplitudesIm.map((value,k)=>
      outcomeFor(source.basis.occupations[k][siteIndex],kind)===label ? value : 0);
    const probability=norm(projectedRe,projectedIm);
    const conditional=probability===0 ? null : state(source,row,
      projectedRe.map(value=>value/Math.sqrt(probability)),
      projectedIm.map(value=>value/Math.sqrt(probability)));
    return {outcome:label,probability,state:conditional};
  });
  const shell={channel:kind,outcomes,diagnostics:{probabilitySum:0,maximumConditionalNormError:0,
    maximumEnsembleError:0}} as BoseChainBackactionChannel;
  shell.diagnostics=diagnostics(source,row,siteIndex,shell);
  return shell;
}

/** Both complete ideal projective instruments from one exact recorded state. */
export function boseChainBackaction(source:BoseChainQuenchResult,sourceHash:string,
  entanglement:BoseChainEntanglementResult,entanglementHash:string,
  request:BoseChainBackactionRequest,runId:string,computedAt:string):BoseChainBackactionResult{
  if(!isBoseChainBackactionRequest(request)||source.runId!==request.sourceRunId||
     sourceHash!==request.sourceResultSha256||entanglement.runId!==request.entanglementRunId||
     entanglementHash!==request.entanglementResultSha256||
     entanglement.source.sourceRunId!==source.runId||
     entanglement.source.sourceResultSha256!==sourceHash||
     source.model.parameters.sites!==4||source.model.parameters.particles!==2||
     source.model.parameters.boundary!=="open"||!source.rows[request.sampleIndex]||
     !entanglement.frames[request.sampleIndex])
    throw new Error("Backaction requires matching verified four-site quench and entanglement parents");
  const row=source.rows[request.sampleIndex];
  return {schema:"quantum-bose-chain-backaction-result/v1",runId,source:request,
    model:{sites:4,particles:2,boundary:"open",measurement:"ideal single-site projective"},
    time:row.time,basis:source.basis.occupations.map(item=>[...item]),
    before:{amplitudesRe:[...row.amplitudesRe],amplitudesIm:[...row.amplitudesIm],
      occupation:[...row.occupation],cuts:entanglement.frames[request.sampleIndex].cuts},
    channels:[channel(source,row,request.siteIndex,"number"),channel(source,row,request.siteIndex,"parity")],
    computedAt};
}

/** Regenerates the whole branch tree, then checks each branch spectrum and channel identity. */
export function consistentBoseChainBackaction(source:BoseChainQuenchResult,sourceHash:string,
  entanglement:BoseChainEntanglementResult,entanglementHash:string,
  request:BoseChainBackactionRequest,result:BoseChainBackactionResult):boolean{
  try{
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(result?.runId??"")||
      !Number.isFinite(Date.parse(result?.computedAt??"")))return false;
    const expected=boseChainBackaction(source,sourceHash,entanglement,entanglementHash,
      request,result.runId,result.computedAt);
    if(JSON.stringify(result)!==JSON.stringify(expected))return false;
    const row=source.rows[request.sampleIndex];
    for(const savedChannel of result.channels){
      const checked=diagnostics(source,row,request.siteIndex,savedChannel);
      if(!close(checked.probabilitySum,1)||checked.maximumConditionalNormError>2e-8||
         checked.maximumEnsembleError>2e-8||
         !close(savedChannel.diagnostics.probabilitySum,checked.probabilitySum)||
         !close(savedChannel.diagnostics.maximumConditionalNormError,checked.maximumConditionalNormError)||
         !close(savedChannel.diagnostics.maximumEnsembleError,checked.maximumEnsembleError))return false;
      for(const branch of savedChannel.outcomes)if(branch.state){
        const synthetic={...source,rows:[{...row,amplitudesRe:branch.state.amplitudesRe,
          amplitudesIm:branch.state.amplitudesIm}]} as BoseChainQuenchResult;
        const analysis=boseChainEntanglement(synthetic,sourceHash,"backaction-check",result.computedAt);
        analysis.frames[0].cuts=branch.state.cuts;
        if(!consistentBoseChainEntanglement(synthetic,sourceHash,analysis.source,analysis))return false;
      }
    }
    // Number outcomes refine parity outcomes: p(even)=p(0)+p(2), p(odd)=p(1).
    const number=result.channels[0].outcomes,parity=result.channels[1].outcomes;
    return close(parity[0].probability,number[0].probability+number[2].probability)&&
      close(parity[1].probability,number[1].probability);
  }catch{return false;}
}
