import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import { _electron as electron } from "playwright";

const root = await mkdtemp(join(tmpdir(), "qlab-ch51-"));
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
  await page.getByTestId("worker-status").filter({ hasText: "READY" }).waitFor({ timeout: 45000 });
  await page.getByTestId("result-state").filter({ hasText: "COMPUTED" }).waitFor({ timeout: 30000 });
  const lens = page.getByTestId("chapter51-coupled-wells");
  await lens.waitFor();
  const runId = await page.getByTestId("workspace-run-id").innerText();
  const initial = await lens.locator(".ch51-saved").innerText();
  await lens.getByRole("slider", { name: "Explore Chapter 51 detuning" }).fill("-0.8");
  assert.equal(await lens.locator(".ch51-saved").innerText(), initial, "analytic preview must not mutate the saved state");
  await lens.getByRole("button", { name: "Upper E+" }).click();
  assert.match(await lens.locator(".ch51-saved").innerText(), /Saved upper eigenstate/);
  await mkdir("artifacts", { recursive: true });
  await lens.screenshot({ path: "artifacts/chapter51-lab.png" });
  await lens.getByTestId("chapter51-open-scene").click();
  await page.getByTestId("scenes-page").waitFor();
  const scene = await page.evaluate(id => window.quantum.getScene(id, "standard"), runId);
  assert.equal(scene.scene.provenance.runId, runId);
  assert.ok(scene.scene.objects.some(o => o.id === "lower-branch"));
  assert.ok(scene.scene.objects.some(o => o.id === "level-0-populations"));
  await page.getByTestId("open-in-math3d").click();
  await page.getByRole("status").filter({ hasText: "Math3D launched" }).waitFor({ timeout: 15000 });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { await stat(capture); break; } catch { await new Promise(done => setTimeout(done, 100)); }
  }
  const launch = JSON.parse(await readFile(capture, "utf8"));
  const flag = launch.argv.indexOf("--quantum-scene");
  assert.ok(flag >= 0);
  const exported = JSON.parse(await readFile(join(launch.argv[flag + 1], "scene.json"), "utf8"));
  assert.equal(exported.provenance.resultSha256, scene.scene.provenance.resultSha256);
  if (process.env.QLAB_MATH3D_CONSUMER_CHECKOUT) {
    const require = createRequire(import.meta.url);
    const importer = require(join(resolve(process.env.QLAB_MATH3D_CONSUMER_CHECKOUT), "dist", "main", "quantumScene", "importer.js"));
    const imported = await importer.importQuantumSceneBundle(launch.argv[flag + 1]);
    for (const id of ["lower-branch", "upper-branch", "saved-levels", "level-0-populations"])
      assert.ok(imported.mappedObjectIds.includes(id), `Math3D must map ${id}`);
    assert.ok(imported.document.geometry.segments.length > 200);
  }
  console.log("PASS: Chapter 51 preview, saved state, verified scene, and Math3D handoff");
} finally {
  await desktop.close();
  const safeRoot = resolve(root);
  if (!safeRoot.startsWith(resolve(tmpdir()) + sep) || !safeRoot.includes("qlab-ch51-"))
    throw new Error("Unsafe Chapter 51 smoke cleanup path");
  await rm(safeRoot, { recursive: true, force: true });
}
