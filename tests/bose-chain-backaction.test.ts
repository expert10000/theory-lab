import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { WorkerSupervisor } from "../apps/desktop/main/worker";
import { BoseChainRunStore } from "../apps/desktop/main/bose-chain-runs";
import { BoseChainQuenchRunStore } from "../apps/desktop/main/bose-chain-quench-runs";
import { BoseChainEntanglementRunStore } from "../apps/desktop/main/bose-chain-entanglement-runs";
import { BoseChainBackactionRunStore } from "../apps/desktop/main/bose-chain-backaction-runs";
import { BoseChainBackactionVisual } from "../apps/desktop/renderer/BoseChainBackactionLab";
import { isBoseChainResult } from "../packages/contracts/bose-chain";
import { isBoseChainQuenchResult, type BoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";
import { isBoseChainBackactionRequest } from "../packages/contracts/bose-chain-backaction";
import { boseChainJob,boseChainBasis } from "../packages/models/bose-chain";
import { boseChainQuenchJob } from "../packages/models/bose-chain-quench";
import { boseChainEntanglement } from "../packages/models/bose-chain-entanglement";
import { boseChainBackaction,consistentBoseChainBackaction } from "../packages/models/bose-chain-backaction";

const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-8,`${a} ≠ ${b}`);
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");

test("parity-even projection retains coherent 0/2 alternatives that number readout separates",()=>{
  const basis=boseChainBasis(4,2),re=Array(basis.length).fill(0) as number[],im=Array(basis.length).fill(0) as number[];
  const a=basis.findIndex(row=>row.join()==="2,0,0,0"),b=basis.findIndex(row=>row.join()==="0,0,0,2");
  re[a]=Math.SQRT1_2;re[b]=Math.SQRT1_2;
  const source={runId:"quench-superposition",model:{parameters:{sites:4,particles:2,boundary:"open"}},
    basis:{occupations:basis},rows:[{time:0,amplitudesRe:re,amplitudesIm:im,occupation:[1,0,0,1]}]} as BoseChainQuenchResult;
  const sourceHash="a".repeat(64),entHash="b".repeat(64);
  const ent=boseChainEntanglement(source,sourceHash,"ent-superposition","2026-12-03T00:00:00.000Z");
  const request={sourceRunId:source.runId,sourceResultSha256:sourceHash,
    entanglementRunId:ent.runId,entanglementResultSha256:entHash,sampleIndex:0,siteIndex:0};
  assert.ok(isBoseChainBackactionRequest(request));
  assert.equal(isBoseChainBackactionRequest({...request,siteIndex:4}),false);
  const result=boseChainBackaction(source,sourceHash,ent,entHash,request,"bhb-superposition","2026-12-03T00:00:00.000Z");
  assert.deepEqual(result.channels.map(channel=>channel.outcomes.map(branch=>branch.outcome)),
    [["0","1","2"],["even","odd"]]);
  const number=result.channels[0].outcomes,parity=result.channels[1].outcomes;
  close(number[0].probability,.5);close(number[1].probability,0);close(number[2].probability,.5);
  assert.equal(number[1].state,null);
  close(parity[0].probability,1);close(parity[1].probability,0);
  close(parity[0].state!.amplitudesRe[a],Math.SQRT1_2);
  close(parity[0].state!.amplitudesRe[b],Math.SQRT1_2);
  close(number[0].state!.amplitudesRe[a],0);
  close(number[2].state!.amplitudesRe[b],0);
  const ensembleCoherence=(outcomes:typeof number)=>outcomes.reduce((sum,branch)=>
    sum+branch.probability*(branch.state?.amplitudesRe[a]??0)*(branch.state?.amplitudesRe[b]??0),0);
  close(ensembleCoherence(number),0); // Full local-number dephasing destroys 0↔2 coherence.
  close(ensembleCoherence(parity),.5); // Parity projection keeps the even-sector coherence.
  close(result.channels[0].diagnostics.maximumEnsembleError,0);
  close(result.channels[1].diagnostics.maximumEnsembleError,0);
  assert.ok(consistentBoseChainBackaction(source,sourceHash,ent,entHash,request,result));
  const markup=renderToStaticMarkup(React.createElement(BoseChainBackactionVisual,{result}));
  assert.match(markup,/Before measurement/);assert.match(markup,/parity-even branch/i);
  result.channels[1].outcomes[0].state!.amplitudesRe[a]=0;
  assert.equal(consistentBoseChainBackaction(source,sourceHash,ent,entHash,request,result),false);
});

test("real saved branches survive restart and reject rehashed forgery or changed entanglement ancestry",async()=>{
  const temp=await mkdtemp(join(tmpdir(),"qlab-bhb-")),worker=new WorkerSupervisor(process.cwd());
  try{
    await worker.start();
    const chains=new BoseChainRunStore(join(temp,"chains"));
    const staticJob=boseChainJob(4,2,2,"bhb-static");
    const staticResult=await worker.request("quantum.boseChain",staticJob);
    assert.ok(isBoseChainResult(staticResult));
    const staticSummary=await chains.record(staticJob,staticResult);
    const quenchRequest={sourceRunId:staticResult.runId,sourceResultSha256:staticSummary.resultSha256,
      targetRatio:6,duration:3,samples:21};
    const quenchJob=boseChainQuenchJob(staticResult,staticSummary.resultSha256,quenchRequest,"bhb-quench-job");
    const quench=await worker.request("quantum.boseChainQuench",quenchJob);
    assert.ok(isBoseChainQuenchResult(quench));
    const quenches=new BoseChainQuenchRunStore(join(temp,"quenches"),chains);
    const quenchSummary=await quenches.record(quenchJob,quench);
    const ent=boseChainEntanglement(quench,quenchSummary.resultSha256,"bhb-ent","2026-12-03T00:00:00.000Z");
    const entStore=new BoseChainEntanglementRunStore(join(temp,"entanglements"),quenches);
    const entSummary=await entStore.record(ent.source,ent);
    const request={sourceRunId:quench.runId,sourceResultSha256:quenchSummary.resultSha256,
      entanglementRunId:ent.runId,entanglementResultSha256:entSummary.resultSha256,sampleIndex:10,siteIndex:1};
    const result=boseChainBackaction(quench,quenchSummary.resultSha256,ent,entSummary.resultSha256,
      request,"bhb-saved","2026-12-03T00:00:00.000Z");
    assert.ok(consistentBoseChainBackaction(quench,quenchSummary.resultSha256,ent,
      entSummary.resultSha256,request,result));
    const store=new BoseChainBackactionRunStore(join(temp,"backactions"),quenches,entStore);
    const summary=await store.record(request,result);
    const restartedChains=new BoseChainRunStore(join(temp,"chains"));
    const restartedQuenches=new BoseChainQuenchRunStore(join(temp,"quenches"),restartedChains);
    const restartedEnt=new BoseChainEntanglementRunStore(join(temp,"entanglements"),restartedQuenches);
    const restarted=new BoseChainBackactionRunStore(join(temp,"backactions"),restartedQuenches,restartedEnt);
    assert.deepEqual((await restarted.get(result.runId)).channels,result.channels);
    assert.equal((await restarted.list())[0].resultSha256,summary.resultSha256);
    const file=join(temp,"backactions",result.runId,"result.json"),original=await readFile(file,"utf8");
    const forged=JSON.parse(original);
    forged.channels[1].outcomes[0].probability+=.1;
    const forgedText=JSON.stringify(forged,null,2)+"\n";await writeFile(file,forgedText);
    const manifestFile=join(temp,"backactions",result.runId,"manifest.json");
    const originalManifest=await readFile(manifestFile,"utf8"),manifest=JSON.parse(originalManifest);
    manifest.resultSha256=sha(forgedText);await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
    await assert.rejects(restarted.get(result.runId),/scientific replay check/);
    await writeFile(file,original);await writeFile(manifestFile,originalManifest);
    const parent=join(temp,"entanglements",ent.runId,"result.json");
    const altered=JSON.parse(await readFile(parent,"utf8"));altered.frames[10].cuts[1].entropy+=.1;
    await writeFile(parent,JSON.stringify(altered,null,2)+"\n");
    await assert.rejects(restarted.get(result.runId),/integrity check/);
    assert.deepEqual(await restarted.list(),[]);
  }finally{await worker.stop();await rm(temp,{recursive:true,force:true});}
});
