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
  await page.getByTestId("bose-chain-measurement-lab").waitFor();
  await page.getByTestId("run-bose-chain-measurement").click();
  await page.getByTestId("bose-chain-measurement-result").waitFor();
  assert.equal(await page.getByTestId("bose-chain-measurement-visual").locator(".bhm-card").count(),2);
  const [readout] = await page.evaluate(()=>window.quantum.listBoseChainMeasurements());
  assert.equal(readout.sampleIndex,20);
  const savedReadout = await page.evaluate(id=>window.quantum.getBoseChainMeasurement(id),readout.runId);
  assert.equal(savedReadout.shots.length,64);
  assert.equal(savedReadout.source.resultSha256,summary.resultSha256);
  await page.getByLabel("Measurement saved shot").fill("1");
  assert.match(await page.getByTestId("bose-chain-measurement-visual").textContent(),/Shot 2/);
  await page.getByRole("button",{name:"Show saved doublon shot ↗"}).click();
  assert.equal(await page.getByTestId("bose-chain-measurement-visual").locator(".bhm-card-title strong").nth(1).textContent(),"0 · 0 · 0");
  await page.getByTestId("run-bose-chain-open").click();
  await page.getByTestId("bose-chain-open-result").waitFor({timeout:45000});
  const [dephasing] = await page.evaluate(()=>window.quantum.listBoseChainOpenRuns());
  assert.equal(dephasing.channel,"dephasing");
  assert.equal((await page.evaluate(id=>window.quantum.getBoseChainOpenRun(id),dephasing.runId)).rows[20].sectorWeights[2] > .999999,true);
  await page.getByLabel("Open-chain channel").selectOption("loss");
  await page.getByTestId("run-bose-chain-open").click();
  await page.getByTestId("bose-chain-open-result").waitFor({timeout:45000});
  const openRuns = await page.evaluate(()=>window.quantum.listBoseChainOpenRuns());
  const loss = openRuns.find(row=>row.channel==="loss");
  assert.ok(loss);
  assert.equal(openRuns.length,2);
  const lossResult = await page.evaluate(id=>window.quantum.getBoseChainOpenRun(id),loss.runId);
  assert.ok(lossResult.rows[20].sectorWeights[0]>.1);
  await page.getByTestId("run-bose-chain-trajectories").click();
  await page.getByTestId("bose-chain-trajectory-result").waitFor({timeout:45000});
  const [trajectorySummary] = await page.evaluate(()=>window.quantum.listBoseChainTrajectories());
  assert.equal(trajectorySummary.baselineRunId,loss.runId);
  const paths = await page.evaluate(id=>window.quantum.getBoseChainTrajectories(id),trajectorySummary.runId);
  assert.equal(paths.trajectories.length,256);
  assert.ok(paths.uncertainty.largestNormalizedDeviation<=1);
  await page.getByRole("group",{name:"Observation sample times"}).getByRole("button",{name:"6",exact:true}).click();
  await page.getByRole("group",{name:"Observation sample times"}).getByRole("button",{name:"11",exact:true}).click();
  await page.getByTestId("run-bose-chain-observations").click();
  await page.getByTestId("bose-chain-observation-result").waitFor({timeout:45000});
  const [observationSummary]=await page.evaluate(()=>window.quantum.listBoseChainObservations());
  assert.equal(observationSummary.trajectoryRunId,trajectorySummary.runId);
  const observations=await page.evaluate(id=>window.quantum.getBoseChainObservations(id),observationSummary.runId);
  assert.deepEqual(observations.samples.map(row=>row.sampleIndex),[0,5,20]);
  assert.equal(observations.samples[0].shots.length,256);
  assert.ok(observations.uncertainty.largestNormalizedDeviation<=1);
  assert.equal(await page.getByTestId("bose-chain-observation-visual").locator(".bho2-stages article").count(),3);
  await page.getByLabel("Observation saved time").selectOption("2");
  await page.getByLabel("Observation path").fill("1");
  if(process.env.QLAB_OBSERVATION_CAPTURE)
    await page.getByTestId("bose-chain-observation-visual").screenshot({path:process.env.QLAB_OBSERVATION_CAPTURE});
  await page.getByRole("group",{name:"Photon proxy sample times"}).getByRole("button",{name:"6",exact:true}).click();
  await page.getByRole("group",{name:"Photon proxy sample times"}).getByRole("button",{name:"11",exact:true}).click();
  await page.getByTestId("run-bose-chain-photon-proxy").click();
  await page.getByTestId("bose-chain-photon-proxy-result").waitFor({timeout:45000});
  const [photonSummary]=await page.evaluate(()=>window.quantum.listBoseChainPhotonProxies());
  assert.equal(photonSummary.trajectoryRunId,trajectorySummary.runId);
  const photon=await page.evaluate(id=>window.quantum.getBoseChainPhotonProxy(id),photonSummary.runId);
  assert.deepEqual(photon.samples.map(row=>row.sampleIndex),[0,5,20]);
  assert.equal(photon.samples[0].shots.length,256);
  assert.ok(photon.uncertainty.largestNormalizedDeviation<=1);
  const photonLayout=await page.getByTestId("bose-chain-photon-proxy-visual").evaluate(element=>({
    edge:element.getBoundingClientRect().right,
    card:element.querySelector(".bhp-stages article:last-child").getBoundingClientRect().right,
    scroll:element.scrollWidth,client:element.clientWidth}));
  assert.ok(photonLayout.card<=photonLayout.edge+1 && photonLayout.scroll<=photonLayout.client+1,
    `Photon proxy cards overflow their pane: ${JSON.stringify(photonLayout)}`);
  await page.getByLabel("Photon proxy saved time").selectOption("2");
  await page.getByLabel("Photon proxy path").fill("1");
  if(process.env.QLAB_PHOTON_CAPTURE)
    await page.getByTestId("bose-chain-photon-proxy-visual").screenshot({path:process.env.QLAB_PHOTON_CAPTURE});
  await page.getByRole("group",{name:"Chain image sample times"}).getByRole("button",{name:"6",exact:true}).click();
  await page.getByRole("group",{name:"Chain image sample times"}).getByRole("button",{name:"11",exact:true}).click();
  await page.getByTestId("run-bose-chain-image").click();
  await page.getByTestId("bose-chain-image-result").waitFor({timeout:45000});
  const [imageSummary]=await page.evaluate(()=>window.quantum.listBoseChainImages());
  assert.equal(imageSummary.trajectoryRunId,trajectorySummary.runId);
  const image=await page.evaluate(id=>window.quantum.getBoseChainImage(id),imageSummary.runId);
  assert.deepEqual(image.samples.map(row=>row.sampleIndex),[0,5,20]);
  assert.equal(image.response.pixels,9);
  assert.equal(image.samples[0].shots.length,256);
  assert.ok(image.uncertainty.largestNormalizedDeviation<=1);
  await page.getByLabel("Chain image saved time").selectOption("2");
  await page.getByLabel("Chain image path").fill("1");
  await page.getByTestId("bose-chain-image-visual").getByRole("button",{name:"Parity image"}).click();
  const imageLayout=await page.getByTestId("bose-chain-image-visual").evaluate(element=>({
    edge:element.getBoundingClientRect().right,
    card:element.querySelector(".bhi-image-grid article:last-child").getBoundingClientRect().right,
    scroll:element.scrollWidth,client:element.clientWidth}));
  assert.ok(imageLayout.card<=imageLayout.edge+1 && imageLayout.scroll<=imageLayout.client+1,
    `Synthetic image cards overflow their pane: ${JSON.stringify(imageLayout)}`);
  const stripLayout=await page.getByTestId("bose-chain-image-visual").evaluate(element=>{
    const card=element.querySelector(".bhi-image-grid article:first-child");
    const strip=card.querySelector(".bhi-strip"),pixel=strip.querySelector("i"),count=strip.querySelector("strong");
    return {stripTop:strip.getBoundingClientRect().top,stripBottom:strip.getBoundingClientRect().bottom,
      pixelTop:pixel.getBoundingClientRect().top,pixelBottom:pixel.getBoundingClientRect().bottom,
      countTop:count.getBoundingClientRect().top,textTop:card.querySelector("p").getBoundingClientRect().top};
  });
  assert.ok(stripLayout.stripBottom<=stripLayout.textTop+1 &&
    stripLayout.pixelTop>=stripLayout.stripTop-1 && stripLayout.pixelBottom<=stripLayout.stripBottom+1 &&
    stripLayout.countTop>=stripLayout.stripTop-1,
    `Synthetic pixel counts overlap their label: ${JSON.stringify(stripLayout)}`);
  if(process.env.QLAB_IMAGE_CAPTURE)
    await page.getByTestId("bose-chain-image-visual").locator(".bhi-image-grid").screenshot({path:process.env.QLAB_IMAGE_CAPTURE});
  if (process.env.QLAB_TRAJECTORY_CAPTURE)
    await page.getByTestId("bose-chain-trajectory-visual").screenshot({path:process.env.QLAB_TRAJECTORY_CAPTURE});
  await page.getByLabel("Trajectory index").fill("1");
  await page.getByLabel("Trajectory recorded sample").fill("20");
  assert.match(await page.getByTestId("bose-chain-trajectory-visual").textContent(),/21 \/ 21/);
  assert.equal(await page.getByTestId("bose-chain-open-visual").locator("svg").count(),2);
  await page.getByLabel("Open-chain recorded sample").fill("20");
  if(process.env.QLAB_OPEN_CAPTURE)
    await page.getByTestId("bose-chain-open-visual").screenshot({path:process.env.QLAB_OPEN_CAPTURE});
  if (process.env.QLAB_VISUAL_CAPTURE)
    await page.getByTestId("bose-chain-measurement-visual").screenshot({path:process.env.QLAB_VISUAL_CAPTURE});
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
  await page.getByLabel("Quench recorded sample").fill("20");
  await page.getByTestId("bose-chain-measurement-lab").getByRole("button",{name:/Open seed run/}).click();
  await page.getByTestId("bose-chain-measurement-result").waitFor();
  await page.getByTestId("bose-chain-open-lab").getByRole("button",{name:/Open loss/}).click();
  await page.getByTestId("bose-chain-open-result").waitFor();
  await page.getByTestId("bose-chain-trajectory-lab").getByRole("button",{name:/Open seed 87/}).click();
  await page.getByTestId("bose-chain-trajectory-result").waitFor();
  await page.getByTestId("bose-chain-observation-lab").getByRole("button",{name:/Open seed 2087/}).click();
  await page.getByTestId("bose-chain-observation-result").waitFor();
  await page.getByTestId("bose-chain-photon-proxy-lab").getByRole("button",{name:/Open seed 3001/}).click();
  await page.getByTestId("bose-chain-photon-proxy-result").waitFor();
  await page.getByTestId("bose-chain-image-lab").getByRole("button",{name:/Open seed 7001/}).click();
  await page.getByTestId("bose-chain-image-result").waitFor();
  await page.getByRole("tab",{name:"Runs"}).click();
  await page.getByTestId("saved-chain-image-run").getByRole("button",{name:"Inspect saved pixel strips"}).click();
  await page.getByTestId("chain-image-runs").getByTestId("bose-chain-image-visual").waitFor();
  await page.getByTestId("saved-chain-photon-proxy-run").getByRole("button",{name:"Inspect saved photon proxy"}).click();
  await page.getByTestId("chain-photon-proxy-runs").getByTestId("bose-chain-photon-proxy-visual").waitFor();
  await page.getByTestId("saved-chain-observation-run").getByRole("button",{name:"Inspect saved observations"}).click();
  await page.getByTestId("chain-observation-runs").getByTestId("bose-chain-observation-visual").waitFor();
  await page.getByTestId("saved-chain-trajectory-run").getByRole("button",{name:"Inspect saved trajectories"}).click();
  await page.getByTestId("chain-trajectory-runs").getByTestId("bose-chain-trajectory-visual").waitFor();
  await page.getByTestId("saved-chain-open-run").first().getByRole("button",{name:"Inspect saved open chain"}).click();
  await page.getByTestId("chain-open-run-inspection").waitFor();
  await page.getByTestId("saved-chain-measurement-run").getByRole("button",{name:"Inspect saved measurement"}).click();
  await page.getByTestId("chain-measurement-run-inspection").waitFor();
  await page.getByTestId("saved-chain-quench-run").getByRole("button",{name:"Inspect saved quench"}).click();
  await page.getByTestId("chain-quench-run-inspection").waitFor();
  const parentFile = join(profile,"bose-chain-runs",summary.sourceRunId,"result.json");
  const changed = JSON.parse(await readFile(parentFile,"utf8"));
  changed.states[0].occupation[0] += .1;
  await writeFile(parentFile,JSON.stringify(changed,null,2)+"\n");
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainQuenchScene(id,0),summary.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainMeasurement(id),readout.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainOpenRun(id),loss.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainTrajectories(id),trajectorySummary.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainObservations(id),observationSummary.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainPhotonProxy(id),photonSummary.runId),/integrity check/);
  await assert.rejects(page.evaluate(id=>window.quantum.getBoseChainImage(id),imageSummary.runId),/integrity check/);
  await page.getByRole("button",{name:/Refresh runs/}).click();
  await page.getByTestId("saved-chain-quench-run").waitFor({state:"hidden"});
  await page.getByTestId("saved-chain-measurement-run").waitFor({state:"hidden"});
  await page.getByTestId("saved-chain-open-run").waitFor({state:"hidden"});
  await page.getByTestId("saved-chain-trajectory-run").waitFor({state:"hidden"});
  await page.getByTestId("saved-chain-observation-run").waitFor({state:"hidden"});
  await page.getByTestId("saved-chain-photon-proxy-run").waitFor({state:"hidden"});
  await page.getByTestId("saved-chain-image-run").waitFor({state:"hidden"});
  console.log(`Bose–Hubbard quench, trajectory, observation, photon proxy and image paths verified: ${summary.runId}`);
} finally {
  if (desktop) await desktop.close();
  await rm(profile,{recursive:true,force:true});
}
