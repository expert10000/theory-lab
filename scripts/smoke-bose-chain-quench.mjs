import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const profile = await mkdtemp(join(tmpdir(), "qlab-bhq-desktop-"));
const env = { ...process.env, QLAB_TEST_PROFILE: profile };
delete env.ELECTRON_RUN_AS_NODE;
let desktop;
async function openLab() {
  desktop = await electron.launch({ args: ["."], env });
  const page = await desktop.firstWindow();
  await page.getByTestId("worker-status").filter({ hasText: "READY" }).waitFor({ timeout: 45000 });
  await page.getByTestId("open-atlas").click();
  await page.getByLabel("Search Atlas").fill("bose_hubbard");
  await page.getByRole("button", { name: /Bose-Hubbard model/ }).click();
  await page.getByTestId("atlas-open-model").click();
  await page.getByTestId("bose-chain-quench-lab").waitFor();
  return page;
}
try {
  let page = await openLab();
  await page.getByTestId("run-bose-chain").click();
  await page.getByTestId("bose-chain-result").waitFor({ timeout: 45000 });
  await page.getByTestId("run-bose-chain-quench").click();
  await page.getByTestId("bose-chain-quench-result").waitFor({ timeout: 45000 });
  assert.equal(await page.getByTestId("bose-chain-quench-visual").locator("svg").count(),2);
  const [summary] = await page.evaluate(()=>window.quantum.listBoseChainQuenches());
  assert.equal(summary.samples,41);
  await page.getByLabel("Quench recorded sample").fill("20");
  assert.match(await page.getByTestId("bose-chain-quench-visual").textContent(),/21 \/ 41/);
  if (process.env.QLAB_VISUAL_CAPTURE)
    await page.getByTestId("bose-chain-quench-lab").screenshot({path:process.env.QLAB_VISUAL_CAPTURE});
  const frame = await page.evaluate(id=>window.quantum.getBoseChainQuenchScene(id,20),summary.runId);
  assert.equal(frame.scene.provenance.resultSha256,summary.resultSha256);
  assert.equal(frame.scene.provenance.parameters.sampleIndex,20);
  await page.getByTestId("view-bose-chain-quench-scene").click();
  await page.getByTestId("scene-source").filter({hasText:"EXACT RECORDED FRAME"}).waitFor();
  await page.getByTestId("scene-run-id").filter({hasText:summary.resultSha256}).waitFor();
  await page.getByRole("button",{name:"Next frame →"}).click();
  await page.getByTestId("scene-run-id").filter({hasText:summary.resultSha256}).waitFor();
  const next = await page.evaluate(id=>window.quantum.getBoseChainQuenchScene(id,21),summary.runId);
  assert.notDeepEqual(next.artifacts["occupation.f64"],frame.artifacts["occupation.f64"]);
  await desktop.close(); desktop = undefined;
  page = await openLab();
  await page.getByTestId("bose-chain-quench-lab").getByRole("button",{name:/Open L=3, U\/J 2→6/}).click();
  await page.getByTestId("bose-chain-quench-result").waitFor();
  await page.getByRole("tab",{name:"Runs"}).click();
  await page.getByTestId("saved-chain-quench-run").getByRole("button",{name:"Inspect saved quench"}).click();
  await page.getByTestId("chain-quench-run-inspection").waitFor();
  const parentFile = join(profile,"bose-chain-runs",summary.sourceRunId,"result.json");
  const changed = JSON.parse(await readFile(parentFile,"utf8"));
  changed.states[0].occupation[0] += .1;
  await writeFile(parentFile,JSON.stringify(changed,null,2)+"\n");
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainQuenchScene(id,0),summary.runId),/integrity check/);
  await page.getByRole("button",{name:/Refresh runs/}).click();
  await page.getByTestId("saved-chain-quench-run").waitFor({state:"hidden"});
  console.log(`Bose–Hubbard quench desktop path verified: ${summary.runId}`);
} finally {
  if (desktop) await desktop.close();
  await rm(profile,{recursive:true,force:true});
}
