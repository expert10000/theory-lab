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
import { BoseChainEntanglementVisual } from "../apps/desktop/renderer/BoseChainEntanglementLab";
import { isBoseChainResult } from "../packages/contracts/bose-chain";
import { isBoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";
import { isBoseChainEntanglementRequest } from "../packages/contracts/bose-chain-entanglement";
import { boseChainJob, boseChainBasis } from "../packages/models/bose-chain";
import { boseChainQuenchJob } from "../packages/models/bose-chain-quench";
import { boseChainEntanglement, consistentBoseChainEntanglement } from "../packages/models/bose-chain-entanglement";
import type { BoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";

const close = (value: number, expected: number) => assert.ok(Math.abs(value-expected)<1e-8, `${value} ≠ ${expected}`);
const sha = (bytes: string) => createHash("sha256").update(bytes).digest("hex");

test("bounded request and exact product/Bell spectra resolve number versus configuration entropy", () => {
  const basis = boseChainBasis(4,2);
  const source = {runId:"quench-bell",model:{parameters:{sites:4,particles:2,boundary:"open"}},
    basis:{occupations:basis}, rows:[{time:0,amplitudesRe:Array(basis.length).fill(0),
      amplitudesIm:Array(basis.length).fill(0)}]} as BoseChainQuenchResult;
  const row=source.rows[0], request={sourceRunId:source.runId,sourceResultSha256:"a".repeat(64)};
  assert.ok(isBoseChainEntanglementRequest(request));
  assert.equal(isBoseChainEntanglementRequest({...request,extra:1}),false);
  row.amplitudesRe[basis.findIndex(item=>item.join() === "1,0,1,0")] = 1;
  let result=boseChainEntanglement(source,request.sourceResultSha256,"ent-product","2026-12-02T00:00:00.000Z");
  close(result.frames[0].cuts[1].entropy,0);
  close(result.frames[0].cuts[1].numberEntropy,0);
  row.amplitudesRe.fill(0);
  row.amplitudesRe[basis.findIndex(item=>item.join() === "1,0,1,0")] = Math.SQRT1_2;
  row.amplitudesRe[basis.findIndex(item=>item.join() === "0,1,0,1")] = Math.SQRT1_2;
  result=boseChainEntanglement(source,request.sourceResultSha256,"ent-bell","2026-12-02T00:00:00.000Z");
  const middle=result.frames[0].cuts[1];
  close(middle.entropy,Math.LN2); close(middle.numberEntropy,0);
  close(middle.configurationEntropy,Math.LN2);
  close(middle.sectors[1].probability,1);
  middle.sectors[1].spectrum.forEach(value=>close(value,.5));
  assert.ok(consistentBoseChainEntanglement(source,request.sourceResultSha256,request,result));
  const markup=renderToStaticMarkup(React.createElement(BoseChainEntanglementVisual,
    {result,sampleIndex:0,cutIndex:1}));
  assert.match(markup,/finite-chain mode entanglement/i);
  assert.match(markup,/λ1=0.50000/);
  result.frames[0].cuts[1].configurationEntropy+=.1;
  assert.equal(consistentBoseChainEntanglement(source,request.sourceResultSha256,request,result),false);
});

test("real four-site quench saves every cut, survives restart, rejects forged evidence and changed ancestry", async () => {
  const temp=await mkdtemp(join(tmpdir(),"qlab-bhe-")), worker=new WorkerSupervisor(process.cwd());
  try {
    await worker.start();
    const chains=new BoseChainRunStore(join(temp,"chains"));
    const staticJob=boseChainJob(4,2,2,"bhe-static");
    const staticResult=await worker.request("quantum.boseChain",staticJob);
    assert.ok(isBoseChainResult(staticResult));
    const staticSummary=await chains.record(staticJob,staticResult);
    const quenchRequest={sourceRunId:staticResult.runId,sourceResultSha256:staticSummary.resultSha256,
      targetRatio:6,duration:3,samples:21};
    const quenchJob=boseChainQuenchJob(staticResult,staticSummary.resultSha256,quenchRequest,"bhe-quench-job");
    const quenchResult=await worker.request("quantum.boseChainQuench",quenchJob);
    assert.ok(isBoseChainQuenchResult(quenchResult));
    const quenches=new BoseChainQuenchRunStore(join(temp,"quenches"),chains);
    const quenchSummary=await quenches.record(quenchJob,quenchResult);
    const request={sourceRunId:quenchResult.runId,sourceResultSha256:quenchSummary.resultSha256};
    const result=boseChainEntanglement(quenchResult,quenchSummary.resultSha256,"bhe-saved","2026-12-02T00:00:00.000Z");
    assert.equal(result.frames.length,21);
    assert.ok(consistentBoseChainEntanglement(quenchResult,quenchSummary.resultSha256,request,result));
    for(const frame of result.frames)for(const cut of frame.cuts){
      close(cut.sectors.flatMap(item=>item.spectrum).reduce((a,b)=>a+b,0),1);
      close(cut.entropy,cut.numberEntropy+cut.configurationEntropy);
    }
    const store=new BoseChainEntanglementRunStore(join(temp,"entanglements"),quenches);
    const summary=await store.record(request,result);
    const restarted=new BoseChainEntanglementRunStore(join(temp,"entanglements"),
      new BoseChainQuenchRunStore(join(temp,"quenches"),new BoseChainRunStore(join(temp,"chains"))));
    assert.deepEqual((await restarted.get(result.runId)).frames,result.frames);
    assert.equal((await restarted.list())[0].resultSha256,summary.resultSha256);
    const file=join(temp,"entanglements",result.runId,"result.json");
    const original=await readFile(file,"utf8"), forged=JSON.parse(original);
    forged.frames[10].cuts[1].sectors[1].spectrum[0]+=.02;
    const forgedText=JSON.stringify(forged,null,2)+"\n";
    await writeFile(file,forgedText);
    const manifestFile=join(temp,"entanglements",result.runId,"manifest.json");
    const originalManifest=await readFile(manifestFile,"utf8"), manifest=JSON.parse(originalManifest);
    manifest.resultSha256=sha(forgedText);await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
    await assert.rejects(restarted.get(result.runId),/independent spectrum check/);
    await writeFile(file,original);await writeFile(manifestFile,originalManifest);
    const parentFile=join(temp,"chains",staticResult.runId,"result.json");
    const parentOriginal=await readFile(parentFile,"utf8"), changed=JSON.parse(parentOriginal);
    changed.states[0].occupation[0]+=.1;
    await writeFile(parentFile,JSON.stringify(changed,null,2)+"\n");
    await assert.rejects(restarted.get(result.runId),/integrity check/);
    assert.deepEqual(await restarted.list(),[]);
  } finally {await worker.stop();await rm(temp,{recursive:true,force:true});}
});
