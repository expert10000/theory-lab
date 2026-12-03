import {_electron as electron} from "playwright";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";

const profile=await mkdtemp(join(tmpdir(),"qlab-rbm-desktop-"));
const env={...process.env,QLAB_TEST_PROFILE:profile};delete env.ELECTRON_RUN_AS_NODE;
let desktop;
async function open(){
  desktop=await electron.launch(process.env.QLAB_MONITORED_DIMER_PACKAGED_EXE?
    {executablePath:process.env.QLAB_MONITORED_DIMER_PACKAGED_EXE,args:[],env}:
    {args:["."],env});
  const page=await desktop.firstWindow();
  await page.getByTestId("worker-status").filter({hasText:"READY"}).waitFor({timeout:45000});
  return page;
}
try{
  let page=await open();
  await page.getByTestId("open-atlas").click();
  await page.getByLabel("Search Atlas").fill("bose_hubbard");
  await page.getByRole("button",{name:/Bose-Hubbard model/}).click();
  await page.getByTestId("atlas-open-model").click();
  await page.getByTestId("monitored-dimer-lab").waitFor();
  await page.getByLabel("Monitored dimer path count").fill("128");
  await page.getByTestId("run-monitored-dimer").click();
  await page.getByTestId("monitored-dimer-result").waitFor({timeout:45000});
  const [summary]=await page.evaluate(()=>window.quantum.listMonitoredDimers());
  assert.equal(summary.trajectoriesPerStrength,128);
  const result=await page.evaluate(id=>window.quantum.getMonitoredDimer(id),summary.runId);
  assert.deepEqual(result.strengths.map(row=>row.gamma),[0,.5,2]);
  assert.ok(result.uncertainty.largestNormalizedDeviation<=1);
  await page.getByRole("group",{name:"Chapter VIII monitoring strength"}).getByRole("button",{name:"γ/J = 2"}).click();
  await page.getByLabel("Monitored dimer recorded time").fill("4");
  assert.match(await page.getByTestId("monitored-dimer-visual").textContent(),/Recorded time 3.0/);
  const layout=await page.getByTestId("monitored-dimer-visual").evaluate(element=>({
    scroll:element.scrollWidth,client:element.clientWidth,
    chart:element.querySelector(".rbm-chart svg").getBoundingClientRect().right,
    edge:element.getBoundingClientRect().right}));
  assert.ok(layout.scroll<=layout.client+1&&layout.chart<=layout.edge+1,`Monitored dimer overflow: ${JSON.stringify(layout)}`);
  if(process.env.QLAB_MONITORED_DIMER_CAPTURE)
    await page.getByTestId("monitored-dimer-result").screenshot({path:process.env.QLAB_MONITORED_DIMER_CAPTURE});
  await desktop.close();desktop=undefined;
  page=await open();
  await page.getByRole("tab",{name:"Runs"}).click();
  await page.getByTestId("monitored-dimer-runs").getByRole("button",{name:"Inspect monitored dimer"}).click();
  await page.getByTestId("monitored-dimer-run-inspection").waitFor({timeout:45000});
  const resultFile=join(profile,"rb87-monitored-dimers",summary.runId,"result.json");
  const manifestFile=join(profile,"rb87-monitored-dimers",summary.runId,"manifest.json");
  const forged=JSON.parse(await readFile(resultFile,"utf8"));
  forged.strengths[1].paths[0].frames[1].p11=.9;
  const bytes=JSON.stringify(forged,null,2)+"\n";
  await writeFile(resultFile,bytes);
  const manifest=JSON.parse(await readFile(manifestFile,"utf8"));
  manifest.resultSha256=createHash("sha256").update(bytes).digest("hex");
  await writeFile(manifestFile,JSON.stringify(manifest,null,2)+"\n");
  await assert.rejects(page.evaluate(id=>window.quantum.getMonitoredDimer(id),summary.runId),/scientific replay/);
  assert.deepEqual(await page.evaluate(()=>window.quantum.listMonitoredDimers()),[]);
  console.log(`Chapter VIII monitored dimer ran, saved, reopened, and rejected rehashed tampering: ${summary.runId}`);
}finally{if(desktop)await desktop.close();await rm(profile,{recursive:true,force:true});}
