import {_electron as electron} from "playwright";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

const profile=await mkdtemp(join(tmpdir(),"qlab-rbp-desktop-"));
const env={...process.env,QLAB_TEST_PROFILE:profile};delete env.ELECTRON_RUN_AS_NODE;
let desktop;
async function open(){
  desktop=await electron.launch(process.env.QLAB_PREPARATION_PACKAGED_EXE?
    {executablePath:process.env.QLAB_PREPARATION_PACKAGED_EXE,args:[],env}:
    {args:["."],env});
  const page=await desktop.firstWindow();
  await page.getByTestId("worker-status").filter({hasText:"READY"}).waitFor({timeout:90000});
  return page;
}
try{
  let page=await open();
  await page.getByTestId("open-atlas").click();
  await page.getByLabel("Search Atlas").fill("bose_hubbard");
  await page.getByRole("button",{name:/Bose-Hubbard model/}).click();
  await page.getByTestId("atlas-open-model").click();
  await page.getByTestId("preparation-lab").waitFor();
  await page.getByLabel("Preparation path count").fill("512");
  await page.getByTestId("run-preparation").click();
  await page.getByTestId("preparation-result").waitFor({timeout:45000});
  const [summary]=await page.evaluate(()=>window.quantum.listPreparations());
  assert.equal(summary.trajectories,512);
  const result=await page.evaluate(id=>window.quantum.getPreparation(id),summary.runId);
  assert.equal(result.samples.length,21);assert.equal(result.paths.length,512);
  assert.ok(result.uncertainty.largestNormalizedDeviation<=1);
  assert.ok(Math.abs(result.samples[20].master.targetFidelity-(1-.75*Math.exp(-5)))<1e-12);
  await page.getByLabel("Preparation recorded time").fill("20");
  assert.match(await page.getByTestId("preparation-visual-run").textContent(),/κt = 5.00/);
  const layout=await page.getByTestId("preparation-visual-run").evaluate(element=>({
    scroll:element.scrollWidth,client:element.clientWidth,
    chart:element.querySelector(".rbp-chart svg").getBoundingClientRect().right,
    edge:element.getBoundingClientRect().right}));
  assert.ok(layout.scroll<=layout.client+1&&layout.chart<=layout.edge+1,`Preparation overflow: ${JSON.stringify(layout)}`);
  if(process.env.QLAB_PREPARATION_CAPTURE)
    await page.getByTestId("preparation-result").screenshot({path:process.env.QLAB_PREPARATION_CAPTURE});
  await desktop.close();desktop=undefined;
  page=await open();
  await page.getByRole("tab",{name:"Runs"}).click();
  await page.getByTestId("preparation-runs").getByRole("button",{name:"Inspect preparation"}).click();
  await page.getByTestId("preparation-run-inspection").waitFor({timeout:45000});
  const resultFile=join(profile,"rb87-preparations",summary.runId,"result.json");
  const manifestFile=join(profile,"rb87-preparations",summary.runId,"manifest.json");
  const forged=JSON.parse(await readFile(resultFile,"utf8"));
  forged.paths[0].frames[1].targetFidelity=1-forged.paths[0].frames[1].targetFidelity;
  const bytes=JSON.stringify(forged,null,2)+"\n";
  await writeFile(resultFile,bytes);
  const manifest=JSON.parse(await readFile(manifestFile,"utf8"));
  manifest.resultSha256=createHash("sha256").update(bytes).digest("hex");
  await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
  await assert.rejects(page.evaluate(id=>window.quantum.getPreparation(id),summary.runId),/scientific replay/);
  assert.deepEqual(await page.evaluate(()=>window.quantum.listPreparations()),[]);
  console.log(`Chapter VIII preparation ran, saved, reopened, and rejected rehashed tampering: ${summary.runId}`);
}finally{if(desktop)await desktop.close();await rm(profile,{recursive:true,force:true});}
