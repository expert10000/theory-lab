import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorkerSupervisor } from "../apps/desktop/main/worker";
import { BoseChainRunStore } from "../apps/desktop/main/bose-chain-runs";
import { BoseChainQuenchRunStore } from "../apps/desktop/main/bose-chain-quench-runs";
import { BoseChainOpenRunStore } from "../apps/desktop/main/bose-chain-open-runs";
import { boseChainJob } from "../packages/models/bose-chain";
import { boseChainQuenchJob } from "../packages/models/bose-chain-quench";
import { isBoseChainResult } from "../packages/contracts/bose-chain";
import { isBoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";
import { boseChainOpenJob, isBoseChainOpenRequest, isBoseChainOpenResult } from "../packages/contracts/bose-chain-open";
import { consistentBoseChainOpenResult } from "../packages/models/bose-chain-open";

test("open-chain request is bounded", () => {
  const request = { sourceRunId:"run-test",sourceResultSha256:"a".repeat(64),sampleIndex:10,
    channel:"loss",rate:.3,duration:2 };
  assert.ok(isBoseChainOpenRequest(request));
  assert.equal(isBoseChainOpenRequest({...request,rate:1.1}),false);
  assert.equal(isBoseChainOpenRequest({...request,channel:"both"}),false);
  assert.equal(isBoseChainOpenRequest({...request,duration:6}),false);
});

test("verified quench frame yields restartable Lindblad sectors and rejects forged evidence", async () => {
  const temp = await mkdtemp(join(tmpdir(),"qlab-bho-"));
  const worker = new WorkerSupervisor(process.cwd());
  try {
    await worker.start();
    const chains = new BoseChainRunStore(join(temp,"chains"));
    const sourceJob = boseChainJob(3,2,2,"open-source");
    const source = await worker.request("quantum.boseChain",sourceJob);
    assert.ok(isBoseChainResult(source));
    const sourceSummary = await chains.record(sourceJob,source);
    const quenchRequest = {sourceRunId:source.runId,sourceResultSha256:sourceSummary.resultSha256,
      targetRatio:6,duration:4,samples:21};
    const quenchJob = boseChainQuenchJob(source,sourceSummary.resultSha256,quenchRequest,"open-parent");
    const quench = await worker.request("quantum.boseChainQuench",quenchJob);
    assert.ok(isBoseChainQuenchResult(quench));
    const quenches = new BoseChainQuenchRunStore(join(temp,"quenches"),chains);
    const quenchSummary = await quenches.record(quenchJob,quench);
    const openRuns = new BoseChainOpenRunStore(join(temp,"open"),quenches);
    for (const channel of ["dephasing","loss"] as const) {
      const request = {sourceRunId:quench.runId,sourceResultSha256:quenchSummary.resultSha256,
        sampleIndex:10,channel,rate:.3,duration:2};
      const job = boseChainOpenJob(quench,quenchSummary.resultSha256,request,`open-${channel}`);
      const result = await worker.request("quantum.boseChainOpen",job,60000);
      assert.ok(isBoseChainOpenResult(result));
      assert.ok(consistentBoseChainOpenResult(job,result));
      assert.ok(Buffer.byteLength(JSON.stringify(result))<262144);
      assert.equal(result.rows.length,21);
      assert.ok(result.diagnostics.maximumTraceError<1e-7);
      assert.ok(result.diagnostics.minimumEigenvalue>-1e-7);
      if (channel === "dephasing") assert.ok(result.rows[20].sectorWeights[2]>.999999);
      else assert.ok(result.rows[20].sectorWeights[0]>.1);
      await openRuns.record(job,result);
      const reopened = new BoseChainOpenRunStore(join(temp,"open"),
        new BoseChainQuenchRunStore(join(temp,"quenches"),new BoseChainRunStore(join(temp,"chains"))));
      assert.deepEqual((await reopened.get(result.runId)).rows,result.rows);
      const resultFile = join(temp,"open",result.runId,"result.json");
      const manifestFile = join(temp,"open",result.runId,"manifest.json");
      const originalResult = await readFile(resultFile), originalManifest = await readFile(manifestFile);
      const forged = JSON.parse(originalResult.toString("utf8"));
      forged.rows[10].occupation[0] += .1;
      const forgedText = JSON.stringify(forged,null,2)+"\n";
      await writeFile(resultFile,forgedText);
      const manifest = JSON.parse(originalManifest.toString("utf8"));
      manifest.resultSha256 = createHash("sha256").update(forgedText).digest("hex");
      await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
      await assert.rejects(reopened.get(result.runId),/scientific consistency/);
      await writeFile(resultFile,originalResult); await writeFile(manifestFile,originalManifest);
    }
    assert.equal((await openRuns.list()).length,2);
    const parentFile = join(temp,"quenches",quench.runId,"result.json");
    const parentChanged = JSON.parse(await readFile(parentFile,"utf8"));
    parentChanged.rows[10].occupation[0] += .1;
    await writeFile(parentFile,JSON.stringify(parentChanged,null,2)+"\n");
    assert.deepEqual(await openRuns.list(),[]);
  } finally { await worker.stop(); await rm(temp,{recursive:true,force:true}); }
});

test("four-site loss stays inside the worker wire budget and passes host reintegration", async () => {
  const worker = new WorkerSupervisor(process.cwd());
  try {
    await worker.start();
    const staticJob = boseChainJob(4,2,2,"open-four-static");
    const source = await worker.request("quantum.boseChain",staticJob);
    assert.ok(isBoseChainResult(source));
    for (const [ratio,rate,duration] of [[6,.3,2],[20,1,5]]) {
      const quenchRequest = {sourceRunId:source.runId,sourceResultSha256:"a".repeat(64),
        targetRatio:ratio,duration:4,samples:21};
      const quenchJob = boseChainQuenchJob(source,quenchRequest.sourceResultSha256,quenchRequest,`open-four-quench-${ratio}`);
      const quench = await worker.request("quantum.boseChainQuench",quenchJob);
      assert.ok(isBoseChainQuenchResult(quench));
      const request = {sourceRunId:quench.runId,sourceResultSha256:"b".repeat(64),
        sampleIndex:10,channel:"loss" as const,rate,duration};
      const job = boseChainOpenJob(quench,request.sourceResultSha256,request,`open-four-loss-${ratio}`);
      const result = await worker.request("quantum.boseChainOpen",job,60000);
      assert.ok(isBoseChainOpenResult(result));
      assert.ok(Buffer.byteLength(JSON.stringify(result))<262144);
      assert.ok(Buffer.byteLength(JSON.stringify(result,null,2))<512*1024);
      assert.ok(consistentBoseChainOpenResult(job,result));
    }
  } finally { await worker.stop(); }
});
