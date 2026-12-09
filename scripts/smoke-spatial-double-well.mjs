import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { _electron as electron } from "playwright";

const root = await mkdtemp(join(tmpdir(), "qlab-spatial-well-"));
const profile = join(root, "profile"), target = join(root, "math3d"), capture = join(root, "launched.json");
await mkdir(profile);
await mkdir(join(target, "node_modules", "electron", "dist"), { recursive: true });
await mkdir(join(target, "renderer", "dist"), { recursive: true });
await mkdir(join(target, "dist"), { recursive: true });
await writeFile(join(target, "package.json"), JSON.stringify({ name: "math3d", main: "dist/main.js" }));
await writeFile(join(target, "dist", "main.js"),
  "require('node:fs').writeFileSync(process.env.QLAB_MATH3D_CAPTURE, JSON.stringify({ argv: process.argv }));\n");
await writeFile(join(target, "renderer", "dist", "index.html"), "<!doctype html>\n");
await copyFile(process.execPath, join(target, "node_modules", "electron", "dist", process.platform === "win32" ? "electron.exe" : "electron"));
const env = { ...process.env, QLAB_TEST_PROFILE: profile, QLAB_MATH3D_HOME: target, QLAB_MATH3D_CAPTURE: capture };
delete env.ELECTRON_RUN_AS_NODE;
const desktop = await electron.launch({ args: ["."], cwd: resolve("."), env });
try {
  const page = await desktop.firstWindow();
  desktop.on("disconnected", () => console.error("Spatial smoke: Electron disconnected"));
  page.on("pageerror", error => console.error("Spatial smoke page error:", error));
  page.on("console", message => { if (message.type() === "error") console.error("Spatial smoke console:", message.text()); });
  await page.getByTestId("worker-status").filter({ hasText: "READY" }).waitFor({ timeout: 45000 });
  await page.getByTestId("result-state").filter({ hasText: "COMPUTED" }).waitFor({ timeout: 30000 });
  const trail = page.getByTestId("chapter51-experiment-trail");
  await trail.getByRole("button", { name: "Go to Sensitivity" }).click();
  await trail.getByRole("status").filter({ hasText: "Save the parent Chapter 51 study" }).waitFor();
  await trail.getByRole("button", { name: "Go to Spatial states" }).click();
  await trail.getByRole("status").filter({ hasText: "Showing Spatial states" }).waitFor();
  const lab = page.getByTestId("spatial-double-well-lab");
  await lab.waitFor();
  await lab.getByTestId("spatial-well-run").click();
  await lab.getByRole("status").filter({ hasText: "Saved exact spatial run" }).waitFor();
  const initial = await lab.locator(".sdw-frames strong").innerText();
  await lab.getByRole("button", { name: "Next →" }).click();
  assert.notEqual(await lab.locator(".sdw-frames strong").innerText(), initial);
  const saved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialDoubleWellRuns();
    return window.quantum.getSpatialDoubleWellRun(rows[0].runId);
  });
  assert.equal(saved.samples.length, 9);
  assert.equal(saved.grid.points, 241);
  assert.ok(saved.samples[8].gapRelativeError > .1);
  await mkdir("artifacts", { recursive: true });
  await lab.screenshot({ path: "artifacts/spatial-double-well-lab.png" });
  const barriers = page.getByTestId("spatial-barrier-lab");
  await barriers.getByTestId("barrier-study-run").click();
  await barriers.getByRole("status").filter({ hasText: "Saved four barrier strengths" }).waitFor();
  await barriers.getByRole("button", { name: /BARRIER a = 0\.65/ }).click();
  assert.match(await barriers.locator(".sb-barriers button[aria-pressed=true]").innerText(), /0\.65/);
  await barriers.getByRole("button", { name: /Barrier 0\.65, detuning 3\.00/ }).click();
  const barrierSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellBarrierRuns();
    return window.quantum.getSpatialWellBarrierRun(rows[0].runId);
  });
  assert.equal(barrierSaved.barriers.length, 4);
  assert.ok(barrierSaved.barriers[3].samples[4].convergence.gridEnergyDifference < .001);
  await barriers.screenshot({ path: "artifacts/spatial-well-barriers.png" });
  await rm(capture, { force: true });
  await barriers.getByTestId("spatial-barrier-playback").click();
  await barriers.getByRole("status").filter({ hasText: "verified detuning frames in Math3D" }).waitFor({ timeout: 15000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const barrierLaunch = JSON.parse(await readFile(capture, "utf8"));
  const barrierDirectory = barrierLaunch.argv[barrierLaunch.argv.indexOf("--quantum-scene") + 1];
  const barrierScene = JSON.parse(await readFile(join(barrierDirectory, "scene.json"), "utf8"));
  assert.equal(barrierScene.time.frameObjects.length, 5);
  assert.equal(barrierScene.time.frameObjects[0].objects.length, 3);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(barrierDirectory);
    assert.equal(imported.mappedObjectIds.length, 15);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const dynamics = page.getByTestId("spatial-well-dynamics-lab");
  await dynamics.getByRole("combobox", { name: "Dynamics final detuning" }).selectOption("4");
  await dynamics.getByTestId("spatial-dynamics-run").click();
  await dynamics.getByRole("status").filter({ hasText: "Saved 49 verified spatial density frames" }).waitFor({ timeout: 30000 });
  await dynamics.getByRole("slider", { name: "Spatial dynamics time frame" }).fill("24");
  const motion = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellDynamicsRuns();
    return window.quantum.getSpatialWellDynamicsRun(rows[0].runId);
  });
  assert.equal(motion.frames.length, 49);
  assert.ok(motion.diagnostics.maxModelLeftDifference > .1);
  await dynamics.screenshot({ path: "artifacts/spatial-well-dynamics.png" });
  await rm(capture, { force: true });
  await dynamics.getByTestId("spatial-dynamics-playback").click();
  await dynamics.getByRole("status").filter({ hasText: "verified density frames in Math3D" }).waitFor({ timeout: 15000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const motionLaunch = JSON.parse(await readFile(capture, "utf8"));
  const motionDirectory = motionLaunch.argv[motionLaunch.argv.indexOf("--quantum-scene") + 1];
  const motionScene = JSON.parse(await readFile(join(motionDirectory, "scene.json"), "utf8"));
  assert.equal(motionScene.time.frameObjects.length, 49);
  assert.equal(motionScene.time.frameObjects[24].objects[0], "density-24");
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(motionDirectory);
    assert.equal(imported.mappedObjectIds.length, 50);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const sweep = page.getByTestId("spatial-well-sweep-lab");
  await sweep.getByTestId("spatial-sweep-run").click();
  await sweep.getByRole("status").filter({ hasText: "Saved three source-bound finite-rate passages" }).waitFor({ timeout: 30000 });
  await sweep.getByRole("button", { name: /SWEEP TΔ₀ = 12/ }).click();
  await sweep.getByRole("slider", { name: "Spatial sweep time frame" }).fill("24");
  assert.match(await sweep.innerText(), /Energy − E₀ − work/);
  await sweep.screenshot({ path: "artifacts/spatial-well-sweep.png" });
  await rm(capture, { force: true });
  await sweep.getByTestId("spatial-sweep-playback").click();
  await sweep.getByRole("status").filter({ hasText: "Opened all 25 saved potential and density frames" }).waitFor({ timeout: 15000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const sweepLaunch = JSON.parse(await readFile(capture, "utf8"));
  const sweepDirectory = sweepLaunch.argv[sweepLaunch.argv.indexOf("--quantum-scene") + 1];
  const sweepScene = JSON.parse(await readFile(join(sweepDirectory, "scene.json"), "utf8"));
  assert.equal(sweepScene.time.frameObjects.length, 25);
  assert.equal(sweepScene.time.frameObjects[24].objects.length, 2);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(sweepDirectory);
    assert.equal(imported.mappedObjectIds.length, 50);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const interference = page.getByTestId("spatial-well-interference-lab");
  await interference.getByTestId("spatial-interference-run").click();
  await interference.getByRole("status").filter({ hasText: "Saved nine verified round trips" }).waitFor({ timeout: 45000 });
  await interference.getByRole("slider", { name: "Round-trip hold phase" }).fill("4");
  await interference.getByRole("slider", { name: "Round-trip time frame" }).fill("20");
  assert.match(await interference.innerText(), /Return probability fringe/);
  await interference.screenshot({ path: "artifacts/spatial-well-interference.png" });
  await rm(capture, { force: true });
  await interference.getByTestId("spatial-interference-playback").click();
  await interference.getByRole("status").filter({ hasText: "Opened all 21 saved round-trip frames" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const returnLaunch = JSON.parse(await readFile(capture, "utf8"));
  const returnDirectory = returnLaunch.argv[returnLaunch.argv.indexOf("--quantum-scene") + 1];
  const returnScene = JSON.parse(await readFile(join(returnDirectory, "scene.json"), "utf8"));
  assert.equal(returnScene.time.frameObjects.length, 21);
  assert.equal(returnScene.time.frameObjects[20].objects.length, 2);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(returnDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  await interference.getByRole("slider", { name: "Round-trip hold phase" }).fill("0");
  await rm(capture, { force: true });
  await interference.getByTestId("spatial-interference-playback").click();
  await interference.getByRole("status").filter({ hasText: "Opened all 21 saved round-trip frames" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const zeroLaunch = JSON.parse(await readFile(capture, "utf8"));
  const zeroDirectory = zeroLaunch.argv[zeroLaunch.argv.indexOf("--quantum-scene") + 1];
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(zeroDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
  }
  const rateHoldMap = page.getByTestId("spatial-well-interference-map-lab");
  await rateHoldMap.getByTestId("spatial-interference-map-run").click({ timeout: 90000, noWaitAfter: true });
  await rateHoldMap.getByRole("status").filter({ hasText: "Saved 27 verified rate–hold cells" }).waitFor({ timeout: 90000 });
  await rateHoldMap.getByTestId("rate-hold-cell-2-8").click();
  assert.match(await rateHoldMap.innerText(), /Rate 12, hold 2π/);
  await rateHoldMap.getByRole("slider", { name: "Rate–hold cell time frame" }).fill("10");
  await rateHoldMap.screenshot({ path: "artifacts/spatial-well-interference-map.png" });
  await rm(capture, { force: true });
  await rateHoldMap.getByTestId("spatial-interference-map-playback").click();
  await rateHoldMap.getByRole("status").filter({ hasText: "Opened the selected cell’s 21 saved frames" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const mapLaunch = JSON.parse(await readFile(capture, "utf8"));
  const mapDirectory = mapLaunch.argv[mapLaunch.argv.indexOf("--quantum-scene") + 1];
  const mapScene = JSON.parse(await readFile(join(mapDirectory, "scene.json"), "utf8"));
  assert.equal(mapScene.time.frameObjects.length, 21);
  assert.equal(mapScene.provenance.parameters.rateIndex, 2);
  assert.equal(mapScene.provenance.parameters.holdIndex, 8);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(mapDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  await rateHoldMap.getByTestId("rate-hold-cell-0-0").click();
  await rm(capture, { force: true });
  await rateHoldMap.getByTestId("spatial-interference-map-playback").click();
  await rateHoldMap.getByRole("status").filter({ hasText: "Opened the selected cell’s 21 saved frames" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const zeroMapLaunch = JSON.parse(await readFile(capture, "utf8"));
  const zeroMapDirectory = zeroMapLaunch.argv[zeroMapLaunch.argv.indexOf("--quantum-scene") + 1];
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(zeroMapDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
  }
  const multilevel = rateHoldMap.getByTestId("spatial-well-multilevel-lab");
  await multilevel.getByTestId("spatial-multilevel-run").click({ timeout: 90000, noWaitAfter: true });
  await multilevel.getByRole("status").filter({ hasText: "Saved 2/4/6-level fringe comparisons" }).waitFor({ timeout: 90000 });
  await multilevel.getByRole("combobox", { name: "Multilevel basis size" }).selectOption("4");
  assert.match(await multilevel.innerText(), /fixed 4/);
  await multilevel.screenshot({ path: "artifacts/spatial-well-multilevel.png" });
  await rm(capture, { force: true });
  await multilevel.getByRole("button", { name: "Open π-hold path in Math3D" }).click();
  await multilevel.getByRole("status").filter({ hasText: "verified multilevel scene" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const multilevelLaunch = JSON.parse(await readFile(capture, "utf8"));
  const multilevelDirectory = multilevelLaunch.argv[multilevelLaunch.argv.indexOf("--quantum-scene") + 1];
  const multilevelScene = JSON.parse(await readFile(join(multilevelDirectory, "scene.json"), "utf8"));
  assert.equal(multilevelScene.provenance.model, "spatial_well_multilevel");
  assert.equal(multilevelScene.time.frameObjects.length, 21);
  assert.ok(multilevelScene.time.tracks.some(track => track.id === "full-grid-levels-2-to-5"));
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(multilevelDirectory);
    assert.equal(imported.mappedObjectIds.length, 51);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  await rateHoldMap.getByTestId("rate-hold-cell-2-4").click();
  await rateHoldMap.getByRole("slider", { name: "Rate–hold cell time frame" }).fill("10");
  const moving = multilevel.getByTestId("spatial-well-moving-basis-lab");
  await moving.getByTestId("spatial-moving-basis-run").click({ timeout: 90000, noWaitAfter: true });
  await moving.getByRole("status").filter({ hasText: "Saved 27 moving-basis comparisons" }).waitFor({ timeout: 90000 });
  const movingSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellMovingBasisRuns();
    return window.quantum.getSpatialWellMovingBasisRun(rows[0].runId);
  });
  assert.equal(movingSaved.rows.length, 3);
  assert.ok(movingSaved.rows[2].points[4].movingAbsoluteError <
    Math.abs(movingSaved.rows[2].points[4].legacyTwoStateLeftProbability -
      movingSaved.rows[2].points[4].fullGridLeftProbability));
  await moving.screenshot({ path: "artifacts/spatial-well-moving-basis.png" });
  await rm(capture, { force: true });
  await moving.getByRole("button", { name: "Play changing modes in Math3D" }).click();
  await moving.getByRole("status").filter({ hasText: "verified moving modes in Math3D" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const movingLaunch = JSON.parse(await readFile(capture, "utf8"));
  const movingDirectory = movingLaunch.argv[movingLaunch.argv.indexOf("--quantum-scene") + 1];
  const movingScene = JSON.parse(await readFile(join(movingDirectory, "scene.json"), "utf8"));
  assert.equal(movingScene.provenance.model, "spatial_well_moving_basis");
  assert.equal(movingScene.time.frameObjects.length, 11);
  assert.equal(movingScene.time.frameObjects[0].objects.length, 4);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(movingDirectory);
    assert.equal(imported.mappedObjectIds.length, 44);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const pathways = moving.getByTestId("spatial-well-pathways-lab");
  await pathways.getByTestId("spatial-pathways-run").click({ timeout: 90000, noWaitAfter: true });
  await pathways.getByRole("status").filter({ hasText: "Saved 27 coherent return decompositions" }).waitFor({ timeout: 90000 });
  const pathwaySaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellPathwaysRuns();
    return window.quantum.getSpatialWellPathwaysRun(rows[0].runId);
  });
  assert.equal(pathwaySaved.rows.length, 3);
  assert.ok(pathwaySaved.rows[2].path.maxReconstructionError < 1e-10);
  await pathways.screenshot({ path: "artifacts/spatial-well-pathways.png" });
  await rm(capture, { force: true });
  await pathways.getByRole("button", { name: "Play pathways in Math3D" }).click();
  await pathways.getByRole("status").filter({ hasText: "verified pathway scene" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const pathwayLaunch = JSON.parse(await readFile(capture, "utf8"));
  const pathwayDirectory = pathwayLaunch.argv[pathwayLaunch.argv.indexOf("--quantum-scene") + 1];
  const pathwayScene = JSON.parse(await readFile(join(pathwayDirectory, "scene.json"), "utf8"));
  assert.equal(pathwayScene.provenance.model, "spatial_well_pathways");
  assert.equal(pathwayScene.time.frameObjects.length, 11);
  assert.equal(pathwayScene.time.tracks.length, 5);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(pathwayDirectory);
    assert.equal(imported.mappedObjectIds.length, 22);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const validityAtlas = rateHoldMap.getByTestId("spatial-well-validity-atlas-lab");
  await validityAtlas.getByTestId("spatial-validity-atlas-run").click({ timeout: 90000, noWaitAfter: true });
  await validityAtlas.getByRole("status").filter({ hasText: "Saved 108 barrier–rate–hold comparisons" }).waitFor({ timeout: 600000 });
  const atlasSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellValidityAtlasRuns();
    return window.quantum.getSpatialWellValidityAtlasRun(rows[0].runId);
  });
  assert.equal(atlasSaved.rows.length, 4);
  assert.equal(atlasSaved.rows[3].rates[2].points.length, 9);
  await validityAtlas.screenshot({ path: "artifacts/spatial-well-validity-atlas.png" });
  await rm(capture, { force: true });
  await validityAtlas.getByRole("button", { name: "Play selected π hold in Math3D" }).click();
  await validityAtlas.getByRole("status").filter({ hasText: "verified atlas scene" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const atlasLaunch = JSON.parse(await readFile(capture, "utf8"));
  const atlasDirectory = atlasLaunch.argv[atlasLaunch.argv.indexOf("--quantum-scene") + 1];
  const atlasScene = JSON.parse(await readFile(join(atlasDirectory, "scene.json"), "utf8"));
  assert.equal(atlasScene.provenance.model, "spatial_well_validity_atlas");
  assert.equal(atlasScene.time.frameObjects.length, 21);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(atlasDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const shaped = rateHoldMap.getByTestId("spatial-well-shaped-crossings-lab");
  await shaped.getByTestId("spatial-shaped-crossings-run").click({ timeout: 90000, noWaitAfter: true });
  await shaped.getByRole("status").filter({ hasText: "Saved 81 shaped return comparisons" }).waitFor({ timeout: 120000 });
  const shapedSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellShapedCrossingsRuns();
    return window.quantum.getSpatialWellShapedCrossingsRun(rows[0].runId);
  });
  assert.deepEqual(shapedSaved.rows.map(row => row.shape), ["linear", "cosine", "smoothstep"]);
  await shaped.getByRole("button", { name: /cosine/i }).click();
  await shaped.screenshot({ path: "artifacts/spatial-well-shaped-crossings.png" });
  await rm(capture, { force: true });
  await shaped.getByRole("button", { name: "Play shaped passage in Math3D" }).click();
  await shaped.getByRole("status").filter({ hasText: "verified shaped crossing" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const shapedLaunch = JSON.parse(await readFile(capture, "utf8"));
  const shapedDirectory = shapedLaunch.argv[shapedLaunch.argv.indexOf("--quantum-scene") + 1];
  const shapedScene = JSON.parse(await readFile(join(shapedDirectory, "scene.json"), "utf8"));
  assert.equal(shapedScene.provenance.model, "spatial_well_shaped_crossings");
  assert.equal(shapedScene.provenance.parameters.shape, "cosine");
  assert.equal(shapedScene.time.frameObjects.length, 21);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(shapedDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const pulseSearch = shaped.getByTestId("spatial-well-pulse-search-lab");
  await pulseSearch.getByTestId("spatial-pulse-search-run").click({ timeout: 90000, noWaitAfter: true });
  await pulseSearch.getByRole("status").filter({ hasText: "Saved 81 ranked candidates" }).waitFor({ timeout: 90000 });
  const pulseSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellPulseSearchRuns();
    return window.quantum.getSpatialWellPulseSearchRun(rows[0].runId);
  });
  assert.equal(pulseSaved.candidates.length, 81);
  assert.equal(pulseSaved.verification.frames.length, 21);
  await pulseSearch.getByRole("slider", { name: "Winning pulse time frame" }).fill("10");
  await pulseSearch.screenshot({ path: "artifacts/spatial-well-pulse-search.png" });
  await rm(capture, { force: true });
  await pulseSearch.getByRole("button", { name: "Play winning pulse in Math3D" }).click();
  await pulseSearch.getByRole("status").filter({ hasText: "verified winning pulse" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const pulseLaunch = JSON.parse(await readFile(capture, "utf8"));
  const pulseDirectory = pulseLaunch.argv[pulseLaunch.argv.indexOf("--quantum-scene") + 1];
  const pulseScene = JSON.parse(await readFile(join(pulseDirectory, "scene.json"), "utf8"));
  assert.equal(pulseScene.provenance.model, "spatial_well_pulse_search");
  assert.equal(pulseScene.time.frameObjects.length, 21);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(pulseDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const robustness = pulseSearch.getByTestId("spatial-well-pulse-robustness-lab");
  await robustness.getByTestId("spatial-pulse-robustness-run").click({ timeout: 90000, noWaitAfter: true });
  await robustness.getByRole("status").filter({ hasText: "Saved nine offset cells" }).waitFor({ timeout: 90000 });
  const robustnessSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellPulseRobustnessRuns();
    return window.quantum.getSpatialWellPulseRobustnessRun(rows[0].runId);
  });
  assert.equal(robustnessSaved.cells.length, 9);
  assert.ok(robustnessSaved.summary.maxCenterReplayDifference < 1e-9);
  await robustness.getByRole("slider", { name: "Sensitivity time frame" }).fill("10");
  await robustness.screenshot({ path: "artifacts/spatial-well-pulse-robustness.png" });
  await rm(capture, { force: true });
  await robustness.getByRole("button", { name: "Play selected sensitivity cell in Math3D" }).click();
  await robustness.getByRole("status").filter({ hasText: "verified sensitivity cell" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const robustLaunch = JSON.parse(await readFile(capture, "utf8"));
  const robustDirectory = robustLaunch.argv[robustLaunch.argv.indexOf("--quantum-scene") + 1];
  const robustScene = JSON.parse(await readFile(join(robustDirectory, "scene.json"), "utf8"));
  assert.equal(robustScene.provenance.model, "spatial_well_pulse_robustness");
  assert.equal(robustScene.time.frameObjects.length, 21);
  assert.equal(robustScene.time.tracks.length, 2);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(robustDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  await rm(capture, { force: true });
  await robustness.getByRole("button", { name: "Compare both preparation densities in Math3D" }).click();
  await robustness.getByRole("status").filter({ hasText: "both verified preparation densities" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const pairLaunch = JSON.parse(await readFile(capture, "utf8"));
  const pairDirectory = pairLaunch.argv[pairLaunch.argv.indexOf("--quantum-scene") + 1];
  const pairScene = JSON.parse(await readFile(join(pairDirectory, "scene.json"), "utf8"));
  assert.equal(pairScene.provenance.model, "spatial_well_pulse_preparation_pair");
  assert.equal(pairScene.time.frameObjects.length, 21);
  assert.equal(pairScene.time.tracks.length, 3);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(pairDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const fidelity = robustness.getByTestId("spatial-well-return-fidelity-lab");
  await fidelity.getByTestId("spatial-return-fidelity-run").click({ timeout: 90000, noWaitAfter: true });
  await fidelity.getByRole("status").filter({ hasText: "Saved 81 coherent returns" }).waitFor({ timeout: 120000 });
  const fidelitySaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellReturnFidelityRuns();
    return window.quantum.getSpatialWellReturnFidelityRun(rows[0].runId);
  });
  assert.equal(fidelitySaved.candidates.length, 81);
  assert.equal(fidelitySaved.offsets.length, 9);
  assert.ok(fidelitySaved.summary.maxSourceReplayDifference < 1e-9);
  await fidelity.getByRole("button", { name: "Select highest-fidelity control" }).click();
  await fidelity.screenshot({ path: "artifacts/spatial-well-return-fidelity.png" });
  const phase = fidelity.getByTestId("spatial-well-return-phase-lab");
  await phase.getByTestId("spatial-return-phase-run").click({ timeout: 90000, noWaitAfter: true });
  await phase.getByRole("status").filter({ hasText: "Saved three phase-resolved" }).waitFor({ timeout: 120000 });
  const phaseSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellReturnPhaseRuns();
    return window.quantum.getSpatialWellReturnPhaseRun(rows[0].runId);
  });
  assert.equal(phaseSaved.paths.length, 3);
  assert.ok(phaseSaved.diagnostics.maxProjectedIdentityError < 1e-9);
  await phase.getByRole("slider", { name: "Return phase time frame" }).fill("10");
  await phase.screenshot({ path: "artifacts/spatial-well-return-phase.png" });
  const asymmetric = phase.getByTestId("spatial-well-asymmetric-return-lab");
  await asymmetric.getByTestId("spatial-asymmetric-return-run").click({ timeout: 90000, noWaitAfter: true });
  await asymmetric.getByRole("status").filter({ hasText: "Saved 81 asymmetric" }).waitFor({ timeout: 300000 });
  const asymmetricSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellAsymmetricReturnRuns();
    return window.quantum.getSpatialWellAsymmetricReturnRun(rows[0].runId);
  });
  assert.equal(asymmetricSaved.rows.length, 3);
  assert.equal(asymmetricSaved.detailed.length, 3);
  assert.ok(asymmetricSaved.summary.maxDiagonalReplayDifference < 1e-9);
  await asymmetric.getByRole("slider", { name: "Asymmetric return time frame" }).fill("10");
  await asymmetric.screenshot({ path: "artifacts/spatial-well-asymmetric-return.png" });
  await rm(capture, { force: true });
  await asymmetric.getByRole("button", { name: "Play selected asymmetric path in Math3D" }).click();
  await asymmetric.getByRole("status").filter({ hasText: "verified asymmetric path" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const asymmetricLaunch = JSON.parse(await readFile(capture, "utf8"));
  const asymmetricDirectory = asymmetricLaunch.argv[asymmetricLaunch.argv.indexOf("--quantum-scene") + 1];
  const asymmetricScene = JSON.parse(await readFile(join(asymmetricDirectory, "scene.json"), "utf8"));
  assert.equal(asymmetricScene.provenance.model, "spatial_well_asymmetric_return");
  assert.equal(asymmetricScene.time.frameObjects.length, 21);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(asymmetricDirectory);
    assert.equal(imported.mappedObjectIds.length, 42);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const holdDetuning = asymmetric.getByTestId("spatial-well-hold-detuning-lab");
  await holdDetuning.getByTestId("spatial-hold-detuning-run").click({ timeout: 90000, noWaitAfter: true });
  await holdDetuning.getByRole("status").filter({ hasText: "Saved 81 hold-detuning" }).waitFor({ timeout: 600000 });
  const holdSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellHoldDetuningRuns();
    return window.quantum.getSpatialWellHoldDetuningRun(rows[0].runId);
  });
  assert.equal(holdSaved.rows.length, 3);
  assert.equal(holdSaved.detailed.length, 3);
  assert.ok(holdSaved.summary.maxCenterReplayDifference < 1e-9);
  await holdDetuning.getByRole("slider", { name: "Hold detuning time frame" }).fill("14");
  await holdDetuning.screenshot({ path: "artifacts/spatial-well-hold-detuning.png" });
  await rm(capture, { force: true });
  await holdDetuning.getByRole("button", { name: "Play this detuning’s π-hold path in Math3D" }).click();
  await holdDetuning.getByRole("status").filter({ hasText: "verified hold-detuning path" }).waitFor({ timeout: 30000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const holdLaunch = JSON.parse(await readFile(capture, "utf8"));
  const holdDirectory = holdLaunch.argv[holdLaunch.argv.indexOf("--quantum-scene") + 1];
  const holdScene = JSON.parse(await readFile(join(holdDirectory, "scene.json"), "utf8"));
  assert.equal(holdScene.provenance.model, "spatial_well_hold_detuning");
  assert.equal(holdScene.time.frameObjects.length, 25);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(holdDirectory);
    assert.equal(imported.mappedObjectIds.length, 50);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const atlas = holdDetuning.getByTestId("spatial-well-control-atlas-lab");
  await atlas.getByTestId("spatial-control-atlas-run").click({ timeout: 90000, noWaitAfter: true });
  await atlas.getByRole("status").filter({ hasText: "Saved 243 controls" }).waitFor({ timeout: 300000 });
  const controlAtlasSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellControlAtlasRuns();
    return window.quantum.getSpatialWellControlAtlasRun(rows[0].runId);
  });
  assert.equal(controlAtlasSaved.candidates.length, 243);
  assert.equal(controlAtlasSaved.shortlistIndices.length, 6);
  assert.ok(controlAtlasSaved.nondominatedIndices.length > 0);
  await atlas.screenshot({ path: "artifacts/spatial-well-control-atlas.png" });
  await rm(capture, { force: true });
  await atlas.getByRole("button", { name: "Replay selected control in Math3D" }).click();
  await atlas.getByRole("status").filter({ hasText: "verified control replay" }).waitFor({ timeout: 300000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const controlAtlasLaunch = JSON.parse(await readFile(capture, "utf8"));
  const controlAtlasDirectory = controlAtlasLaunch.argv[controlAtlasLaunch.argv.indexOf("--quantum-scene") + 1];
  const controlAtlasScene = JSON.parse(await readFile(join(controlAtlasDirectory, "scene.json"), "utf8"));
  assert.equal(controlAtlasScene.provenance.model, "spatial_well_control_atlas");
  assert.ok([21, 25].includes(controlAtlasScene.time.frameObjects.length));
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(controlAtlasDirectory);
    assert.equal(imported.mappedObjectIds.length, controlAtlasScene.time.frameObjects.length * 2);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const shortlist = atlas.getByTestId("spatial-well-shortlist-robustness-lab");
  await shortlist.getByTestId("spatial-shortlist-robustness-run").click({ timeout: 90000, noWaitAfter: true });
  await shortlist.getByRole("status").filter({ hasText: "Saved six shortlist" }).waitFor({ timeout: 600000 });
  const shortlistSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellShortlistRobustnessRuns();
    return window.quantum.getSpatialWellShortlistRobustnessRun(rows[0].runId);
  });
  assert.equal(shortlistSaved.candidates.length, 6);
  assert.ok(shortlistSaved.candidates.every(item => item.cells.length === 9));
  assert.ok(shortlistSaved.summary.maxCenterReplayDifference < 1e-8);
  await shortlist.getByRole("slider", { name: "Shortlist robustness time frame" }).fill("10");
  await shortlist.screenshot({ path: "artifacts/spatial-well-shortlist-robustness.png" });
  await rm(capture, { force: true });
  await shortlist.getByRole("button", { name: "Play worst-offset path in Math3D" }).click();
  await shortlist.getByRole("status").filter({ hasText: "verified worst-offset path" }).waitFor({ timeout: 300000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const shortlistLaunch = JSON.parse(await readFile(capture, "utf8"));
  const shortlistDirectory = shortlistLaunch.argv[shortlistLaunch.argv.indexOf("--quantum-scene") + 1];
  const shortlistScene = JSON.parse(await readFile(join(shortlistDirectory, "scene.json"), "utf8"));
  assert.equal(shortlistScene.provenance.model, "spatial_well_shortlist_robustness");
  assert.ok([21, 25].includes(shortlistScene.time.frameObjects.length));
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(shortlistDirectory);
    assert.equal(imported.mappedObjectIds.length, shortlistScene.time.frameObjects.length * 2);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const timing = shortlist.getByTestId("spatial-well-timing-sensitivity-lab");
  await timing.getByTestId("spatial-timing-sensitivity-run").click({ timeout: 90000, noWaitAfter: true });
  await timing.getByRole("status").filter({ hasText: "Saved 27 timing-offset endpoints" }).waitFor({ timeout: 600000 });
  const timingSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellTimingSensitivityRuns();
    return window.quantum.getSpatialWellTimingSensitivityRun(rows[0].runId);
  });
  assert.equal(timingSaved.candidates.length, 3);
  assert.ok(timingSaved.candidates.every(item => item.cells.length === 9));
  await timing.screenshot({ path: "artifacts/spatial-well-timing-sensitivity.png" });
  const selection = timing.getByTestId("spatial-well-robust-selection-lab");
  await selection.getByTestId("spatial-robust-selection-run").click({ timeout: 90000, noWaitAfter: true });
  await selection.getByRole("status").filter({ hasText: /Saved (constrained selection|held-out baseline)/ }).waitFor({ timeout: 600000 });
  const selectionSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellRobustSelectionRuns();
    return window.quantum.getSpatialWellRobustSelectionRun(rows[0].runId);
  });
  assert.equal(selectionSaved.ranking.length, 6);
  assert.ok(selectionSaved.evaluations.every(item => item.cells.length === 4));
  const comparison = selection.getByTestId("spatial-well-robust-comparison");
  await comparison.getByRole("slider", { name: "Comparison protocol progress" }).fill("5");
  await comparison.screenshot({ path: "artifacts/spatial-well-robust-comparison.png" });
  await rm(capture, { force: true });
  await comparison.getByRole("button", { name: "Play comparison in Math3D" }).click();
  await comparison.getByRole("status").filter({ hasText: "Opened verified comparison" }).waitFor({ timeout: 300000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const comparisonLaunch = JSON.parse(await readFile(capture, "utf8"));
  const comparisonDirectory = comparisonLaunch.argv[comparisonLaunch.argv.indexOf("--quantum-scene") + 1];
  const comparisonScene = JSON.parse(await readFile(join(comparisonDirectory, "scene.json"), "utf8"));
  assert.equal(comparisonScene.provenance.model, "spatial_well_robust_comparison");
  assert.equal(comparisonScene.time.frameObjects.length, 11);
  assert.equal(comparisonScene.time.tracks.length, selectionSaved.selectedAtlasIndex === null ? 2 : 4);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(comparisonDirectory);
    assert.equal(imported.mappedObjectIds.length, comparisonScene.objects.length);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const fringeLab = selection.getByTestId("spatial-well-finalist-fringes-lab");
  await fringeLab.getByTestId("spatial-finalist-fringes-run").click({ timeout: 90000, noWaitAfter: true });
  await fringeLab.getByRole("status").filter({ hasText: "Saved 90 full-grid hold-fringe endpoints" }).waitFor({ timeout: 600000 });
  const fringeSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellFinalistFringesRuns();
    return window.quantum.getSpatialWellFinalistFringesRun(rows[0].runId);
  });
  assert.equal(fringeSaved.summary.endpointCount, 90);
  assert.equal(fringeSaved.finalists.length, 2);
  assert.ok(fringeSaved.finalists.every(item => item.cells.length === 5 && item.paths.length === 3));
  await fringeLab.getByRole("slider", { name: "Finalist hold point" }).fill("7");
  await fringeLab.getByTestId("spatial-fringe-features-run").click({ timeout: 90000, noWaitAfter: true });
  await fringeLab.getByRole("status").filter({ hasText: "Saved contrast, sampled peak width" }).waitFor({ timeout: 300000 });
  const featureSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellFringeFeaturesRuns();
    return window.quantum.getSpatialWellFringeFeaturesRun(rows[0].runId);
  });
  assert.equal(featureSaved.finalists.length, 2);
  assert.ok(featureSaved.summary.maxProjectorIdentityError < 1e-9);
  await fringeLab.getByTestId("spatial-well-fringe-features-lab").screenshot({ path: "artifacts/spatial-well-fringe-features.png" });
  const fringePlayback = fringeLab.getByTestId("spatial-well-fringe-playback");
  await fringePlayback.getByRole("button", { name: "Worst held-out center" }).click();
  await fringePlayback.getByRole("slider", { name: "Fringe path progress" }).fill("5");
  await fringePlayback.screenshot({ path: "artifacts/spatial-well-fringe-playback.png" });
  await rm(capture, { force: true });
  await fringePlayback.getByRole("button", { name: "Play selected path in Math3D" }).click();
  await fringeLab.getByRole("status").filter({ hasText: "Opened verified fringe playback" }).waitFor({ timeout: 300000 });
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const fringeLaunch = JSON.parse(await readFile(capture, "utf8"));
  const fringeDirectory = fringeLaunch.argv[fringeLaunch.argv.indexOf("--quantum-scene") + 1];
  const fringeScene = JSON.parse(await readFile(join(fringeDirectory, "scene.json"), "utf8"));
  assert.equal(fringeScene.provenance.model, "spatial_well_finalist_fringe");
  assert.equal(fringeScene.provenance.parameters.pathIndex, 1);
  assert.equal(fringeScene.time.frameObjects.length, 11);
  assert.equal(fringeScene.time.tracks.length, 4);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(fringeDirectory);
    assert.equal(imported.mappedObjectIds.length, fringeScene.objects.length);
    assert.equal(imported.deferredObjectIds.length, 0);
  }
  const transient = fringeLab.getByTestId("spatial-well-transient-levels-lab");
  await transient.getByTestId("spatial-transient-levels-run").click({ timeout: 90000, noWaitAfter: true });
  await fringeLab.getByRole("status").filter({ hasText: "Saved instantaneous level weights" }).waitFor({ timeout: 300000 });
  const transientSaved = await page.evaluate(async () => {
    const rows = await window.quantum.listSpatialWellTransientLevelsRuns();
    return window.quantum.getSpatialWellTransientLevelsRun(rows[0].runId);
  });
  assert.equal(transientSaved.summary.pathCount, 6);
  assert.ok(transientSaved.summary.maxProjectionIdentityError < 1e-8);
  await transient.screenshot({ path: "artifacts/spatial-well-transient-levels.png" });
  await lab.getByTestId("spatial-well-scene").click();
  await page.getByTestId("scenes-page").waitFor();
  const sceneControls = page.getByTestId("spatial-well-scene-controls");
  const sampleSlider = sceneControls.getByRole("slider", { name: "Spatial well scene sample" });
  await sampleSlider.fill("5");
  assert.equal(await sampleSlider.inputValue(), "5");
  await sceneControls.getByRole("button", { name: "Next sample →" }).click();
  assert.equal(await sampleSlider.inputValue(), "6");
  await sceneControls.getByRole("button", { name: "← Previous sample" }).click();
  assert.equal(await sampleSlider.inputValue(), "5");
  const scene = await page.evaluate(({ id, sample }) =>
    window.quantum.getSpatialDoubleWellScene(id, sample), { id: saved.runId, sample: 5 });
  assert.equal(scene.scene.provenance.runId, saved.runId);
  assert.equal(scene.scene.provenance.parameters.sampleIndex, 5);
  for (const id of ["potential", "state-0-density", "state-1-density"])
    assert.ok(scene.scene.objects.some(o => o.id === id));
  await rm(capture, { force: true });
  await page.getByTestId("open-in-math3d").click();
  await page.getByRole("status").filter({ hasText: "Math3D launched" }).waitFor({ timeout: 15000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const launch = JSON.parse(await readFile(capture, "utf8"));
  const flag = launch.argv.indexOf("--quantum-scene");
  assert.ok(flag >= 0);
  const directory = launch.argv[flag + 1];
  const exported = JSON.parse(await readFile(join(directory, "scene.json"), "utf8"));
  assert.equal(exported.provenance.resultSha256, scene.scene.provenance.resultSha256);
  assert.equal(exported.provenance.parameters.sampleIndex, 5);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(directory);
    for (const id of ["potential", "state-0-density", "state-1-density"])
      assert.ok(imported.mappedObjectIds.includes(id), `Math3D must map ${id}`);
    assert.ok(imported.document.geometry.segments.length > 700);
  }
  console.log("PASS: bounded spatial wells, 27-cell return map, verified scenes, and Math3D handoff");
} finally {
  await desktop.close();
  const safeRoot = resolve(root);
  if (!safeRoot.startsWith(resolve(tmpdir()) + sep) || !safeRoot.includes("qlab-spatial-well-"))
    throw new Error("Unsafe spatial-well smoke cleanup path");
  await rm(safeRoot, { recursive: true, force: true });
}
