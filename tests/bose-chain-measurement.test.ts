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
import { BoseChainMeasurementRunStore } from "../apps/desktop/main/bose-chain-measurement-runs";
import { BoseChainMeasurementVisual } from "../apps/desktop/renderer/BoseChainMeasurementVisual";
import { isBoseChainResult } from "../packages/contracts/bose-chain";
import { isBoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";
import { isBoseChainMeasurementRequest, isBoseChainMeasurementResult } from "../packages/contracts/bose-chain-measurement";
import { boseChainJob } from "../packages/models/bose-chain";
import { boseChainQuenchJob } from "../packages/models/bose-chain-quench";
import { boseChainMeasurement } from "../packages/models/bose-chain-measurement";

test("bounded readout validates requests and keeps paired ideal views", () => {
  const request = { sourceRunId:"source", sourceResultSha256:"a".repeat(64), sampleIndex:20, seed:87, shotCount:64 };
  assert.ok(isBoseChainMeasurementRequest(request));
  assert.equal(isBoseChainMeasurementRequest({...request, shotCount:257}),false);
  assert.equal(isBoseChainMeasurementRequest({...request, seed:-1}),false);
  assert.equal(isBoseChainMeasurementRequest({...request, sampleIndex:61}),false);
});

test("exact Fock and parity probabilities, seeded shots and source-bound reopen", async () => {
  const temp = await mkdtemp(join(tmpdir(),"qlab-bhm-"));
  const worker = new WorkerSupervisor(process.cwd());
  try {
    await worker.start();
    const chains = new BoseChainRunStore(join(temp,"chains"));
    const sourceJob = boseChainJob(4,2,2,"measurement-static");
    const source = await worker.request("quantum.boseChain",sourceJob);
    assert.ok(isBoseChainResult(source));
    const sourceSummary = await chains.record(sourceJob,source);
    const quenchRequest = { sourceRunId:source.runId,sourceResultSha256:sourceSummary.resultSha256,
      targetRatio:6,duration:6,samples:41 };
    const quenchJob = boseChainQuenchJob(source,sourceSummary.resultSha256,quenchRequest,"measurement-quench");
    const quench = await worker.request("quantum.boseChainQuench",quenchJob);
    assert.ok(isBoseChainQuenchResult(quench));
    const quenches = new BoseChainQuenchRunStore(join(temp,"quenches"),chains);
    const quenchSummary = await quenches.record(quenchJob,quench);
    const request = { sourceRunId:quench.runId,sourceResultSha256:quenchSummary.resultSha256,
      sampleIndex:20,seed:87,shotCount:64 };
    const result = boseChainMeasurement(quench,quenchSummary.resultSha256,request,"measurement-run","2026-11-30T00:00:00.000Z");
    assert.ok(isBoseChainMeasurementResult(result));
    assert.deepEqual(result.shots,boseChainMeasurement(quench,quenchSummary.resultSha256,request,"other","later").shots);
    assert.equal(result.shots.length,64);
    assert.ok(Math.abs(result.outcomes.reduce((sum,row)=>sum+row.probability,0)-1)<1e-12);
    assert.ok(Math.abs(result.parityOutcomes.reduce((sum,row)=>sum+row.probability,0)-1)<1e-12);
    result.outcomes.forEach((row,index)=>{
      assert.deepEqual(row.parity,row.occupations.map(n=>n%2));
      assert.ok(Math.abs(row.probability-(quench.rows[20].amplitudesRe[index]**2+
        quench.rows[20].amplitudesIm[index]**2))<1e-14);
    });
    const doubled = result.outcomes.filter(row=>row.occupations.includes(2));
    const allEven = result.parityOutcomes.find(row=>row.parity.every(value=>value===0));
    assert.ok(allEven);
    assert.ok(Math.abs(allEven.probability-doubled.reduce((sum,row)=>sum+row.probability,0))<1e-12);
    result.expectedOccupation.forEach((value,site)=>assert.ok(Math.abs(value-quench.rows[20].occupation[site])<1e-12));
    const markup = renderToStaticMarkup(React.createElement(BoseChainMeasurementVisual,{result}));
    assert.match(markup,/NUMBER RESOLVED/); assert.match(markup,/PARITY ONLY/);
    const store = new BoseChainMeasurementRunStore(join(temp,"measurements"),quenches);
    const saved = await store.record(request,result);
    const reopened = new BoseChainMeasurementRunStore(join(temp,"measurements"),
      new BoseChainQuenchRunStore(join(temp,"quenches"),new BoseChainRunStore(join(temp,"chains"))));
    assert.deepEqual(await reopened.get(result.runId),result);
    assert.equal((await reopened.list())[0].resultSha256,saved.resultSha256);
    const resultFile = join(temp,"measurements",result.runId,"result.json");
    const manifestFile = join(temp,"measurements",result.runId,"manifest.json");
    const originalResult = await readFile(resultFile), originalManifest = await readFile(manifestFile);
    const forged = JSON.parse(originalResult.toString("utf8"));
    forged.expectedOccupation[0] += .1;
    const forgedText = JSON.stringify(forged,null,2)+"\n";
    await writeFile(resultFile,forgedText);
    const manifest = JSON.parse(originalManifest.toString("utf8"));
    manifest.resultSha256 = createHash("sha256").update(forgedText).digest("hex");
    await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
    await assert.rejects(reopened.get(result.runId),/scientific consistency/);
    await writeFile(resultFile,originalResult); await writeFile(manifestFile,originalManifest);
    const quenchFile = join(temp,"quenches",quench.runId,"result.json");
    const altered = JSON.parse(await readFile(quenchFile,"utf8"));
    altered.rows[20].occupation[0] += .1;
    await writeFile(quenchFile,JSON.stringify(altered,null,2)+"\n");
    await assert.rejects(reopened.get(result.runId),/integrity check/);
    assert.deepEqual(await reopened.list(),[]);
  } finally { await worker.stop(); await rm(temp,{recursive:true,force:true}); }
});
