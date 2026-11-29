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
import { BoseChainQuenchLab } from "../apps/desktop/renderer/BoseChainQuenchLab";
import { boseChainJob } from "../packages/models/bose-chain";
import { isBoseChainResult } from "../packages/contracts/bose-chain";
import { boseChainQuenchJob, consistentBoseChainQuenchResult } from "../packages/models/bose-chain-quench";
import { isBoseChainQuenchJob, isBoseChainQuenchRequest, isBoseChainQuenchResult } from "../packages/contracts/bose-chain-quench";
import { decodeDataset } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("quench request and lab expose bounded recorded dynamics", () => {
  assert.ok(isBoseChainQuenchRequest({sourceRunId:"run-test",sourceResultSha256:"a".repeat(64),
    targetRatio:6,duration:6,samples:41}));
  assert.equal(isBoseChainQuenchRequest({sourceRunId:"run-test",sourceResultSha256:"a".repeat(64),
    targetRatio:6,duration:6,samples:62}),false);
  const markup = renderToStaticMarkup(React.createElement(BoseChainQuenchLab,{ready:false}));
  assert.match(markup,/Quench initial chain/);
  assert.match(markup,/Run and save quench/);
  assert.match(markup,/Native worker unavailable/);
});

test("verified parent produces conserved, restartable samples and exact scene frames", async () => {
  const temp = await mkdtemp(join(tmpdir(),"qlab-bhq-"));
  const worker = new WorkerSupervisor(process.cwd());
  try {
    await worker.start();
    const chains = new BoseChainRunStore(join(temp,"chains"));
    const sourceJob = boseChainJob(3,2,2,"bhq-source-test");
    const source = await worker.request("quantum.boseChain",sourceJob);
    assert.ok(isBoseChainResult(source));
    const sourceSummary = await chains.record(sourceJob,source);
    const request = {sourceRunId:source.runId,sourceResultSha256:sourceSummary.resultSha256,
      targetRatio:6,duration:6,samples:41};
    const job = boseChainQuenchJob(source,sourceSummary.resultSha256,request,"bhq-test");
    assert.ok(isBoseChainQuenchJob(job));
    const result = await worker.request("quantum.boseChainQuench",job);
    assert.ok(isBoseChainQuenchResult(result));
    assert.ok(consistentBoseChainQuenchResult(job,result));
    assert.ok(Buffer.byteLength(JSON.stringify(result))<65536);
    assert.ok(result.diagnostics.maximumNormDrift<1e-8);
    assert.ok(result.diagnostics.maximumEnergyDriftJ<1e-8);
    const quenches = new BoseChainQuenchRunStore(join(temp,"quenches"),chains);
    const saved = await quenches.record(job,result);
    const reopened = new BoseChainQuenchRunStore(join(temp,"quenches"),new BoseChainRunStore(join(temp,"chains")));
    assert.deepEqual((await reopened.get(result.runId)).rows,result.rows);
    assert.equal((await reopened.list())[0].resultSha256,saved.resultSha256);
    const frame = await reopened.scene(result.runId,20);
    assert.equal(frame.scene.provenance.resultSha256,saved.resultSha256);
    assert.equal(frame.scene.provenance.parameters?.sampleIndex,20);
    assert.deepEqual(Array.from(decodeDataset(frame.artifacts["occupation.f64"])),result.rows[20].occupation);
    const folder = await writeSceneBundle(frame,temp);
    assert.equal((await readSceneBundle(folder)).scene.provenance.resultSha256,saved.resultSha256);
    await assert.rejects(reopened.scene(result.runId,41),/sample index/);
    const quenchFile = join(temp,"quenches",result.runId,"result.json");
    const unchanged = await readFile(quenchFile);
    const altered = JSON.parse(unchanged.toString("utf8"));
    altered.rows[20].occupation[0] += .1;
    await writeFile(quenchFile,JSON.stringify(altered,null,2)+"\n");
    await assert.rejects(reopened.scene(result.runId,20),/integrity check/);
    const manifestFile = join(temp,"quenches",result.runId,"manifest.json");
    const originalManifest = await readFile(manifestFile);
    const forgedManifest = JSON.parse(originalManifest.toString("utf8"));
    forgedManifest.resultSha256 = createHash("sha256").update(await readFile(quenchFile)).digest("hex");
    await writeFile(manifestFile,JSON.stringify(forgedManifest,null,2)+"\n");
    await assert.rejects(reopened.scene(result.runId,20),/scientific consistency check/);
    await writeFile(manifestFile,originalManifest);
    await writeFile(quenchFile,unchanged);
    const parentFile = join(temp,"chains",source.runId,"result.json");
    const parentChanged = JSON.parse(await readFile(parentFile,"utf8"));
    parentChanged.states[0].occupation[0] += .1;
    await writeFile(parentFile,JSON.stringify(parentChanged,null,2)+"\n");
    await assert.rejects(reopened.get(result.runId),/integrity check/);
    assert.deepEqual(await reopened.list(),[]);
  } finally { await worker.stop(); await rm(temp,{recursive:true,force:true}); }
});
