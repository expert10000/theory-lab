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
import { BoseChainTrajectoryRunStore } from "../apps/desktop/main/bose-chain-trajectory-runs";
import { boseChainJob } from "../packages/models/bose-chain";
import { boseChainQuenchJob } from "../packages/models/bose-chain-quench";
import { boseChainOpenJob, isBoseChainOpenResult } from "../packages/contracts/bose-chain-open";
import { isBoseChainResult } from "../packages/contracts/bose-chain";
import { isBoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";
import { isBoseChainTrajectoryRequest } from "../packages/contracts/bose-chain-trajectory";
import { boseChainTrajectories, consistentBoseChainTrajectories } from "../packages/models/bose-chain-trajectory";

test("trajectory request has bounded seed and path count", () => {
  const request = {sourceRunId:"source",sourceResultSha256:"a".repeat(64),sampleIndex:2,
    baselineRunId:"baseline",baselineResultSha256:"b".repeat(64),seed:87,trajectoryCount:256};
  assert.ok(isBoseChainTrajectoryRequest(request));
  assert.equal(isBoseChainTrajectoryRequest({...request,trajectoryCount:64}),false);
  assert.equal(isBoseChainTrajectoryRequest({...request,seed:-1}),false);
  assert.equal(isBoseChainTrajectoryRequest({...request,seed:2**32}),false);
});

test("verified three-site loss paths replay, preserve conditional norms, and agree with Lindblad", async () => {
  const root = await mkdtemp(join(tmpdir(),"qlab-bht-"));
  const worker = new WorkerSupervisor(process.cwd());
  try {
    await worker.start();
    const chains = new BoseChainRunStore(join(root,"chains"));
    const staticJob = boseChainJob(3,2,2,"traj-static");
    const staticResult = await worker.request("quantum.boseChain",staticJob);
    assert.ok(isBoseChainResult(staticResult));
    const staticSummary = await chains.record(staticJob,staticResult);
    const quenches = new BoseChainQuenchRunStore(join(root,"quenches"),chains);
    const quenchRequest = {sourceRunId:staticResult.runId,sourceResultSha256:staticSummary.resultSha256,
      targetRatio:6,duration:4,samples:21};
    const quenchJob = boseChainQuenchJob(staticResult,staticSummary.resultSha256,quenchRequest,"traj-quench");
    const quench = await worker.request("quantum.boseChainQuench",quenchJob);
    assert.ok(isBoseChainQuenchResult(quench));
    const quenchSummary = await quenches.record(quenchJob,quench);
    const opens = new BoseChainOpenRunStore(join(root,"open"),quenches);
    const openRequest = {sourceRunId:quench.runId,sourceResultSha256:quenchSummary.resultSha256,
      sampleIndex:10,channel:"loss" as const,rate:.3,duration:2};
    const openJob = boseChainOpenJob(quench,quenchSummary.resultSha256,openRequest,"traj-loss");
    const baseline = await worker.request("quantum.boseChainOpen",openJob,60000);
    assert.ok(isBoseChainOpenResult(baseline));
    const baselineSummary = await opens.record(openJob,baseline);
    const request = {sourceRunId:quench.runId,sourceResultSha256:quenchSummary.resultSha256,
      sampleIndex:10,baselineRunId:baseline.runId,baselineResultSha256:baselineSummary.resultSha256,
      seed:87,trajectoryCount:256};
    const result = boseChainTrajectories(quench,quenchSummary.resultSha256,baseline,baselineSummary.resultSha256,
      request,"traj-run","2026-11-30T00:00:00.000Z");
    assert.ok(Buffer.byteLength(JSON.stringify(result,null,2)) < 16*1024*1024);
    assert.equal(result.trajectories.length,256);
    assert.equal(result.ensemble.length,21);
    assert.equal(result.uncertainty.simultaneousComparisons,147);
    assert.ok(result.uncertainty.largestNormalizedDeviation<=1);
    assert.ok(result.trajectories.some(row=>row.jumps.length===2));
    for (const row of result.trajectories) {
      for (const state of [...row.samples,...row.jumps])
        assert.ok(Math.abs(state.amplitudesRe.reduce((sum,re,k)=>sum+re*re+state.amplitudesIm[k]**2,0)-1)<1e-9);
      assert.equal(row.samples[0].particles,2);
      for (const jump of row.jumps) assert.equal(jump.particlesBefore,jump.particles+1);
    }
    for (const row of result.ensemble) {
      assert.ok(Math.abs(row.noJumpTheory-Math.exp(-.6*row.time))<1e-14);
      assert.ok(Math.abs(row.sectorWeights[2]-row.noJumpFraction)<1e-14);
    }
    assert.deepEqual(boseChainTrajectories(quench,quenchSummary.resultSha256,baseline,baselineSummary.resultSha256,
      request,"traj-run","2026-11-30T00:00:00.000Z"),result);
    const trajectories = new BoseChainTrajectoryRunStore(join(root,"trajectories"),quenches,opens);
    await trajectories.record(request,result);
    assert.deepEqual((await trajectories.get(result.runId)).ensemble,result.ensemble);
    assert.equal((await trajectories.list()).length,1);
    const file = join(root,"trajectories",result.runId,"result.json");
    const manifestFile = join(root,"trajectories",result.runId,"manifest.json");
    const originalResult = await readFile(file), originalManifest = await readFile(manifestFile);
    const forged = JSON.parse(originalResult.toString("utf8"));
    forged.trajectories[0].samples[1].amplitudesRe[0] += .1;
    const forgedText = JSON.stringify(forged,null,2)+"\n";
    await writeFile(file,forgedText);
    const manifest = JSON.parse(originalManifest.toString("utf8"));
    manifest.resultSha256 = createHash("sha256").update(forgedText).digest("hex");
    await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
    await assert.rejects(trajectories.get(result.runId),/scientific replay/);
    await writeFile(file,originalResult);await writeFile(manifestFile,originalManifest);
    assert.equal(consistentBoseChainTrajectories(quench,quenchSummary.resultSha256,baseline,baselineSummary.resultSha256,result),true);
    const zeroRequest = {...openRequest,rate:0};
    const zeroJob = boseChainOpenJob(quench,quenchSummary.resultSha256,zeroRequest,"traj-zero-loss");
    const zeroBaseline = await worker.request("quantum.boseChainOpen",zeroJob,60000);
    assert.ok(isBoseChainOpenResult(zeroBaseline));
    const zeroSummary = await opens.record(zeroJob,zeroBaseline);
    const zeroPaths = boseChainTrajectories(quench,quenchSummary.resultSha256,zeroBaseline,zeroSummary.resultSha256,
      {...request,baselineRunId:zeroBaseline.runId,baselineResultSha256:zeroSummary.resultSha256,trajectoryCount:128},
      "traj-zero","2026-11-30T00:00:00.000Z");
    assert.ok(zeroPaths.trajectories.every(row=>row.jumps.length===0 && row.samples.every(frame=>frame.particles===2)));
    assert.ok(zeroPaths.ensemble.every(row=>row.noJumpFraction===1 && row.noJumpTheory===1));
    const parentFile = join(root,"open",baseline.runId,"result.json");
    const parentChanged = JSON.parse(await readFile(parentFile,"utf8"));
    parentChanged.rows[1].occupation[0] += .1;
    await writeFile(parentFile,JSON.stringify(parentChanged,null,2)+"\n");
    assert.deepEqual(await trajectories.list(),[]);
  } finally { await worker.stop(); await rm(root,{recursive:true,force:true}); }
});
