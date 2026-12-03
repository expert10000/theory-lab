import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {MonitoredDimerRunStore} from "../apps/desktop/main/rb87-monitored-dimer-runs";
import {MonitoredDimerVisual} from "../apps/desktop/renderer/MonitoredDimerLab";
import {MONITORED_DIMER_CSV_SHA256,MONITORED_DIMER_PDF_SHA256,
  consistentMonitoredDimer,monitoredDimer,parseMonitoredDimerArchive} from "../packages/models/rb87-monitored-dimer";

const sourceRoot=join(process.cwd(),"docs","source-material","rb87-companion","Chapter_VIII");
const digest=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");
const request={seed:20261118,trajectoriesPerStrength:128};
const timestamp="2026-12-03T00:00:00.000Z";

test("bounded monitored dimer reproduces pinned master values and replays normalized paths",async()=>{
  const [pdf,csv]=await Promise.all([
    readFile(join(sourceRoot,"Chapter_8_Measurement_Feedback_QEC.pdf")),
    readFile(join(sourceRoot,"trajectory_results.csv"),"utf8")]);
  assert.equal(digest(pdf),MONITORED_DIMER_PDF_SHA256);
  assert.equal(digest(csv),MONITORED_DIMER_CSV_SHA256);
  const source={pdfSha256:digest(pdf),csvSha256:digest(csv)},archive=parseMonitoredDimerArchive(csv);
  const result=monitoredDimer(request,source,archive,"monitored-test",timestamp);
  assert.equal(result.strengths.length,3);
  for(const strength of result.strengths){
    assert.equal(strength.paths.length,128);assert.equal(strength.samples.length,5);
    for(const row of strength.samples){
      assert.ok(Math.abs(row.master.trace-1)<1e-10);
      assert.ok(row.master.smallestPrincipalMinor>=-2e-8);
      assert.ok(Math.abs(row.master.p11-row.archive.p11Exact)<2e-8);
      assert.ok(Math.abs(row.master.purity-row.archive.masterPurity)<2e-8);
      assert.ok(Math.abs(row.ensemble.p11-row.master.p11)<=result.uncertainty.p11Bound+.01);
    }
    for(const path of strength.paths){
      assert.equal(path.frames.length,5);
      for(const frame of path.frames)assert.ok(Math.abs(frame.norm-1)<1e-9);
      for(const jump of path.jumps){assert.ok(jump.time>0&&jump.time<=3);assert.ok(jump.site===0||jump.site===1);}
    }
  }
  assert.ok(result.strengths[0].paths.every(path=>path.jumps.length===0));
  assert.ok(consistentMonitoredDimer(result,request,source,archive));
  assert.deepEqual(monitoredDimer(request,source,archive,"monitored-test",timestamp),result);
  const markup=renderToStaticMarkup(React.createElement(MonitoredDimerVisual,{result}));
  assert.match(markup,/Mean conditional mode entropy/);
  assert.match(markup,/Mathematical jump events/);
  assert.match(markup,/not detected photons/);
});

test("saved monitored dimer rejects rehashed forgery and changed pinned source",async()=>{
  const temp=await mkdtemp(join(tmpdir(),"qlab-rbm-"));
  const pinned=join(temp,"source"),runs=join(temp,"runs");
  await mkdir(pinned);
  for(const name of ["Chapter_8_Measurement_Feedback_QEC.pdf","trajectory_results.csv"])
    await copyFile(join(sourceRoot,name),join(pinned,name));
  try{
    const store=new MonitoredDimerRunStore(runs,pinned),{source,archive}=await store.source();
    const result=monitoredDimer(request,source,archive,"saved-monitored-test",timestamp);
    const summary=await store.record(request,result);
    assert.match(summary.resultSha256,/^[a-f0-9]{64}$/);
    const restarted=new MonitoredDimerRunStore(runs,pinned);
    assert.equal(JSON.stringify(await restarted.get(result.runId)),JSON.stringify(result));
    assert.equal((await restarted.list()).length,1);
    const folder=join(runs,result.runId),resultPath=join(folder,"result.json");
    const original=await readFile(resultPath,"utf8"),forged=JSON.parse(original);
    forged.strengths[2].paths[0].frames[2].amplitudesRe[1]+=.1;
    const forgedText=JSON.stringify(forged,null,2)+"\n";
    await writeFile(resultPath,forgedText);
    const manifestPath=join(folder,"manifest.json"),manifest=JSON.parse(await readFile(manifestPath,"utf8"));
    manifest.resultSha256=digest(forgedText);
    await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n");
    await assert.rejects(restarted.get(result.runId),/scientific replay/);
    assert.deepEqual(await restarted.list(),[]);
    await writeFile(resultPath,original);
    manifest.resultSha256=digest(original);
    await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n");
    await writeFile(join(pinned,"trajectory_results.csv"),"changed archive\n");
    await assert.rejects(restarted.get(result.runId),/source changed/);
    assert.deepEqual(await restarted.list(),[]);
    await copyFile(join(sourceRoot,"trajectory_results.csv"),join(pinned,"trajectory_results.csv"));
    const pdfPath=join(pinned,"Chapter_8_Measurement_Feedback_QEC.pdf"),pdf=await readFile(pdfPath);
    pdf[0]^=1;await writeFile(pdfPath,pdf);
    await assert.rejects(restarted.get(result.runId),/source changed/);
    assert.deepEqual(await restarted.list(),[]);
  }finally{await rm(temp,{recursive:true,force:true});}
});
