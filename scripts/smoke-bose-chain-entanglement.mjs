import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const profile=await mkdtemp(join(tmpdir(),"qlab-bhe-desktop-"));
const env={...process.env,QLAB_TEST_PROFILE:profile};delete env.ELECTRON_RUN_AS_NODE;
let desktop;
async function openLab(){
  desktop=await electron.launch({args:["."],env});
  const page=await desktop.firstWindow();
  await page.getByTestId("worker-status").filter({hasText:"READY"}).waitFor({timeout:45000});
  await page.getByTestId("open-atlas").click();
  await page.getByLabel("Search Atlas").fill("bose_hubbard");
  await page.getByRole("button",{name:/Bose-Hubbard model/}).click();
  await page.getByTestId("atlas-open-model").click();
  await page.getByTestId("bose-chain-quench-lab").waitFor();
  return page;
}
try{
  let page=await openLab();
  await page.getByLabel("Chain sites L").fill("4");
  await page.getByTestId("run-bose-chain").click();
  await page.getByTestId("bose-chain-result").waitFor({timeout:45000});
  await page.getByTestId("run-bose-chain-quench").click();
  await page.getByTestId("bose-chain-quench-result").waitFor({timeout:45000});
  await page.getByTestId("bose-chain-entanglement-lab").waitFor();
  await page.getByTestId("run-bose-chain-entanglement").click();
  await page.getByTestId("bose-chain-entanglement-result").waitFor({timeout:45000});
  const [summary]=await page.evaluate(()=>window.quantum.listBoseChainEntanglements());
  const result=await page.evaluate(id=>window.quantum.getBoseChainEntanglement(id),summary.runId);
  assert.equal(result.frames.length,41);assert.equal(result.frames[0].cuts.length,3);
  const middle=result.frames[20].cuts[1];
  assert.ok(Math.abs(middle.entropy-middle.numberEntropy-middle.configurationEntropy)<1e-8);
  await page.getByLabel("Quench recorded sample").fill("20");
  await page.getByRole("group",{name:"Entanglement spatial cut"}).getByRole("button",{name:"Cut 2|2"}).click();
  assert.match(await page.getByTestId("bose-chain-entanglement-result").textContent(),/frame 21\/41/);
  const layout=await page.getByTestId("bose-chain-entanglement-visual").evaluate(element=>({
    scroll:element.scrollWidth,client:element.clientWidth,
    chart:element.querySelector("svg").getBoundingClientRect().right,
    edge:element.getBoundingClientRect().right}));
  assert.ok(layout.scroll<=layout.client+1&&layout.chart<=layout.edge+1,`Entanglement chart overflow: ${JSON.stringify(layout)}`);
  if(process.env.QLAB_ENTANGLEMENT_CAPTURE)
    await page.getByTestId("bose-chain-entanglement-result").screenshot({path:process.env.QLAB_ENTANGLEMENT_CAPTURE});
  await page.getByTestId("bose-chain-backaction-lab").waitFor();
  await page.getByTestId("run-bose-chain-backaction").click();
  await page.getByTestId("bose-chain-backaction-result").waitFor({timeout:45000});
  const [backactionSummary]=await page.evaluate(()=>window.quantum.listBoseChainBackactions());
  const branches=await page.evaluate(id=>window.quantum.getBoseChainBackaction(id),backactionSummary.runId);
  assert.equal(branches.source.sampleIndex,20);
  assert.deepEqual(branches.channels.map(item=>item.outcomes.length),[3,2]);
  assert.ok(branches.channels.every(item=>item.diagnostics.maximumEnsembleError<1e-8));
  await page.getByRole("group",{name:"Projective measurement channel"}).getByRole("button",{name:"Parity-only"}).click();
  assert.match(await page.getByTestId("bose-chain-backaction-visual").textContent(),/parity-even branch/i);
  const branchLayout=await page.getByTestId("bose-chain-backaction-visual").evaluate(element=>({
    scroll:element.scrollWidth,client:element.clientWidth,
    edge:element.getBoundingClientRect().right,
    last:element.querySelector(".bhb-pair article:last-child").getBoundingClientRect().right}));
  assert.ok(branchLayout.scroll<=branchLayout.client+1&&branchLayout.last<=branchLayout.edge+1,
    `Backaction branch cards overflow: ${JSON.stringify(branchLayout)}`);
  if(process.env.QLAB_BACKACTION_CAPTURE)
    await page.getByTestId("bose-chain-backaction-result").screenshot({path:process.env.QLAB_BACKACTION_CAPTURE});
  await page.getByTestId("view-bose-chain-quench-scene").click();
  await page.getByTestId("scene-entanglement-frame").waitFor({timeout:45000});
  await page.getByTestId("scene-backaction-frame").waitFor({timeout:45000});
  await page.getByTestId("scene-backaction-frame").getByTestId("bose-chain-backaction-visual").waitFor();
  await page.getByTestId("scene-backaction-frame").getByRole("group",{name:"Projective measurement channel"})
    .getByRole("button",{name:"Parity-only"}).click();
  assert.match(await page.getByTestId("scene-backaction-frame").textContent(),/RECORDED FRAME 21/);
  assert.match(await page.getByTestId("scene-entanglement-frame").textContent(),/RECORDED FRAME 21/);
  await page.getByRole("button",{name:"Next frame →"}).click();
  await page.getByTestId("scene-entanglement-frame").filter({hasText:"RECORDED FRAME 22"}).waitFor();
  await desktop.close();desktop=undefined;
  page=await openLab();
  await page.getByRole("tab",{name:"Runs"}).click();
  await page.getByTestId("chain-entanglement-runs").getByRole("button",{name:"Inspect saved entanglement"}).click();
  await page.getByTestId("chain-entanglement-run-inspection").waitFor();
  await page.getByTestId("chain-backaction-runs").getByRole("button",{name:"Inspect saved backaction"}).click();
  await page.getByTestId("chain-backaction-run-inspection").waitFor();
  await page.getByTestId("chain-backaction-run-inspection").getByTestId("bose-chain-backaction-visual").waitFor();
  await page.getByLabel("Saved entanglement frame").fill("20");
  assert.match(await page.getByTestId("chain-entanglement-run-inspection").textContent(),/21\/41/);
  const sourceFile=join(profile,"bose-chain-runs",(await page.evaluate(id=>window.quantum.getBoseChainQuench(id),summary.sourceRunId)).source.runId,"result.json");
  const source=JSON.parse(await readFile(sourceFile,"utf8"));
  source.states[0].occupation[0]+=.1;
  await writeFile(sourceFile,JSON.stringify(source,null,2)+"\n");
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainEntanglement(id),summary.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainBackaction(id),backactionSummary.runId),/integrity check/);
  assert.deepEqual(await page.evaluate(()=>window.quantum.listBoseChainEntanglements()),[]);
  assert.deepEqual(await page.evaluate(()=>window.quantum.listBoseChainBackactions()),[]);
  console.log(`Bose–Hubbard entanglement and backaction saved, replayed, stepped in Scenes, and withheld after source mutation: ${summary.runId}`);
}finally{if(desktop)await desktop.close();await rm(profile,{recursive:true,force:true});}
