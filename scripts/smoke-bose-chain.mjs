import { _electron as electron } from "playwright";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const profile = await mkdtemp(join(tmpdir(), "qlab-bhc-desktop-"));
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
  await page.getByTestId("bose-chain-lab").waitFor();
  return page;
}
try {
  let page = await openLab();
  await page.getByTestId("run-bose-hubbard").click();
  await page.getByTestId("bose-hubbard-result").waitFor({ timeout: 45000 });
  await page.getByTestId("run-bose-chain").click();
  await page.getByTestId("bose-chain-result").waitFor({ timeout: 45000 });
  const [chain] = await page.evaluate(() => window.quantum.listBoseChainRuns());
  assert.equal(chain.sites, 3);
  assert.equal(chain.particles, 2);
  await page.getByLabel("Matching saved dimer").selectOption({ index: 1 });
  await page.getByTestId("bose-chain-comparison").waitFor();
  assert.match(await page.getByTestId("bose-chain-comparison").textContent(), /connected number correlation/);
  const scene = await page.evaluate(id => window.quantum.getBoseChainScene(id, 0), chain.runId);
  assert.equal(scene.scene.provenance.resultSha256, chain.resultSha256);
  await page.getByTestId("view-bose-chain-scene").click();
  await page.getByTestId("scene-source").filter({ hasText: "VERIFIED SAVED BOSE–HUBBARD CHAIN" }).waitFor();
  await page.getByTestId("scene-run-id").filter({ hasText: chain.resultSha256 }).waitFor();
  await desktop.close(); desktop = undefined;
  page = await openLab();
  await page.getByTestId("bose-chain-lab").getByRole("button", { name: /Open L=3, N=2, U\/J=2/ }).click();
  await page.getByTestId("bose-chain-result").waitFor();
  assert.match(await page.getByTestId("bose-chain-result").textContent(), new RegExp(chain.runId));
  await page.getByRole("tab", { name: "Runs" }).click();
  await page.getByTestId("saved-chain-run").getByRole("button", { name: "Inspect saved chain" }).click();
  await page.getByTestId("chain-run-inspection").waitFor();
  const resultFile = join(profile, "bose-chain-runs", chain.runId, "result.json");
  const changed = JSON.parse(await readFile(resultFile, "utf8"));
  changed.states[0].oneBody[0][1] += .1;
  await writeFile(resultFile, JSON.stringify(changed, null, 2) + "\n");
  await assert.rejects(page.evaluate(id => window.quantum.getBoseChainScene(id, 0), chain.runId), /integrity check/);
  await page.getByRole("button", { name: /Refresh runs/ }).click();
  await page.getByTestId("saved-chain-run").waitFor({ state: "hidden" });
  assert.equal(await page.getByTestId("saved-chain-run").count(), 0);
  console.log(`Bose–Hubbard chain desktop path verified: ${chain.runId}`);
} finally {
  if (desktop) await desktop.close();
  await rm(profile, { recursive: true, force: true });
}
