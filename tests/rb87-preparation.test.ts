import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {PreparationRunStore} from "../apps/desktop/main/rb87-preparation-runs";
import {PreparationVisual} from "../apps/desktop/renderer/PreparationLab";
import {isPreparationRequest} from "../packages/contracts/rb87-preparation";
import {consistentPreparation,parsePreparationArchive,preparation,
  PREPARATION_CSV_SHA256,PREPARATION_PDF_SHA256} from "../packages/models/rb87-preparation";

const root=join(process.cwd(),"docs","source-material","rb87-companion","Chapter_VIII");
const hash=(bytes:string|Buffer)=>createHash("sha256").update(bytes).digest("hex");
const request={seed:180826,trajectories:512},computedAt="2026-12-03T00:00:00.000Z";

test("preparation exactly follows the target law and seeded resets reproduce its master mixture",async()=>{
  const [pdf,csv]=await Promise.all([
    readFile(join(root,"Chapter_8_Measurement_Feedback_QEC.pdf")),
    readFile(join(root,"dissipative_preparation.csv"),"utf8")]);
  const source={pdfSha256:hash(pdf),csvSha256:hash(csv)},archive=parsePreparationArchive(csv);
  assert.equal(source.pdfSha256,PREPARATION_PDF_SHA256);
  assert.equal(source.csvSha256,PREPARATION_CSV_SHA256);
  assert.equal(isPreparationRequest({...request,trajectories:3001}),false);
  const result=preparation(request,source,archive,"preparation-test",computedAt);
  assert.equal(result.paths.length,512);assert.equal(result.samples.length,21);
  assert.ok(Math.abs(result.model.groundEnergyJ-(2-2*Math.SQRT2))<1e-12);
  assert.equal(result.model.excitedEnergyJ,4);
  for(const [index,row] of result.samples.entries()){
    const time=index/4,expected=1-.75*Math.exp(-time);
    assert.equal(row.kappaTime,time);
    assert.ok(Math.abs(row.master.targetFidelity-expected)<1e-12);
    assert.ok(Math.abs(row.master.targetFidelity-row.archive.exactFidelity)<1e-12);
    assert.ok(Math.abs(row.master.trace-1)<1e-12);
    assert.ok(row.master.smallestPrincipalMinor>=-1e-12);
    assert.ok(row.master.equationResidual<1e-12);
    assert.ok(Math.abs(row.ensemble.targetFidelity-expected)<=result.uncertainty.fidelityBound);
    assert.ok(Math.abs(row.ensemble.targetFidelity-
      result.paths.filter(path=>path.frames[index].state==="G").length/result.paths.length)<1e-12);
  }
  for(const path of result.paths){
    assert.equal(path.frames.length,21);
    if(path.initialState==="G")assert.equal(path.resetTime,null);
    if(path.resetTime!==null)assert.ok(path.resetTime>0&&path.resetTime<=5);
    for(const frame of path.frames){
      assert.ok(Math.abs(frame.norm-1)<1e-12);
      assert.equal(frame.targetFidelity,frame.state==="G"?1:0);
      if(path.resetTime!==null)assert.equal(frame.state,path.resetTime<=frame.kappaTime?"G":"E");
    }
  }
  assert.ok(consistentPreparation(result,request,source,archive));
  assert.equal(JSON.stringify(result),JSON.stringify(preparation(request,source,archive,"preparation-test",computedAt)));
  const markup=renderToStaticMarkup(React.createElement(PreparationVisual,{result}));
  assert.match(markup,/IDEAL PREPARATION OF A KNOWN STATE/);
  assert.match(markup,/first excited/);
  assert.match(markup,/unknown encoded qubit/);
});

test("preparation run survives restart and refuses rehashed result or changed PDF and table",async()=>{
  const temp=await mkdtemp(join(tmpdir(),"qlab-rbp-")),sourceRoot=join(temp,"source"),runs=join(temp,"runs");
  await mkdir(sourceRoot);
  for(const name of ["Chapter_8_Measurement_Feedback_QEC.pdf","dissipative_preparation.csv"])
    await copyFile(join(root,name),join(sourceRoot,name));
  try{
    const store=new PreparationRunStore(runs,sourceRoot),pinned=await store.source();
    const result=preparation(request,pinned.source,pinned.archive,"saved-preparation-test",computedAt);
    const summary=await store.record(request,result);
    assert.match(summary.resultSha256,/^[a-f0-9]{64}$/);
    const reopened=new PreparationRunStore(runs,sourceRoot);
    assert.equal(JSON.stringify(await reopened.get(result.runId)),JSON.stringify(result));
    assert.equal((await reopened.list()).length,1);
    const folder=join(runs,result.runId),resultPath=join(folder,"result.json"),manifestPath=join(folder,"manifest.json");
    const original=await readFile(resultPath,"utf8"),forged=JSON.parse(original);
    forged.paths[0].frames[4].targetFidelity=1-forged.paths[0].frames[4].targetFidelity;
    const bytes=JSON.stringify(forged,null,2)+"\n",manifest=JSON.parse(await readFile(manifestPath,"utf8"));
    await writeFile(resultPath,bytes);manifest.resultSha256=hash(bytes);
    await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n");
    await assert.rejects(reopened.get(result.runId),/scientific replay/);
    assert.deepEqual(await reopened.list(),[]);
    await writeFile(resultPath,original);manifest.resultSha256=hash(original);
    await writeFile(manifestPath,JSON.stringify(manifest,null,2)+"\n");
    await writeFile(join(sourceRoot,"dissipative_preparation.csv"),"changed\n");
    await assert.rejects(reopened.get(result.runId),/source changed/);
    await copyFile(join(root,"dissipative_preparation.csv"),join(sourceRoot,"dissipative_preparation.csv"));
    const pdfPath=join(sourceRoot,"Chapter_8_Measurement_Feedback_QEC.pdf"),pdf=await readFile(pdfPath);
    pdf[0]^=1;await writeFile(pdfPath,pdf);
    await assert.rejects(reopened.get(result.runId),/source changed/);
  }finally{await rm(temp,{recursive:true,force:true});}
});
