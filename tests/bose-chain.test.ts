import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isBoseChainJob, isBoseChainResult } from "../packages/contracts/bose-chain";
import { boseChainJob, consistentBoseChainResult } from "../packages/models/bose-chain";
import { BoseChainRunStore } from "../apps/desktop/main/bose-chain-runs";
import { WorkerSupervisor } from "../apps/desktop/main/worker";
import { BoseChainLab } from "../apps/desktop/renderer/BoseChainLab";
import { decodeDataset } from "../packages/quantum-scene";
import { readSceneBundle, writeSceneBundle } from "../packages/quantum-scene/bundle";

test("chain contract has bounded open fixed-N scope", () => {
  const job = boseChainJob(3, 2, 2, "chain-test");
  assert.ok(isBoseChainJob(job));
  for (const change of [{ sites: 2 }, { sites: 6 }, { particles: 4 }, { interactionRatio: 21 },
    { hopping: 2 }, { boundary: "periodic" }])
    assert.equal(isBoseChainJob({ ...job, model: { ...job.model,
      parameters: { ...job.model.parameters, ...change } } }), false);
  const html = renderToStaticMarkup(React.createElement(BoseChainLab, { ready: false }));
  assert.match(html, /Chain sites L/);
  assert.match(html, /Native worker unavailable/);
  assert.match(html, /Run and save chain/);
});

test("worker chain result reopens and produces a source-bound portable scene", async () => {
  const temp = await mkdtemp(join(tmpdir(), "qlab-bhc-"));
  const worker = new WorkerSupervisor(process.cwd());
  const job = boseChainJob(3, 2, 2, "chain-worker-test");
  try {
    await worker.start();
    const output = await worker.request("quantum.boseChain", job);
    assert.ok(isBoseChainResult(output));
    assert.ok(consistentBoseChainResult(job, output));
    assert.equal(output.basis.occupations.length, 6);
    const largestJob = boseChainJob(5, 3, 20, "chain-largest-test");
    const largest = await worker.request("quantum.boseChain", largestJob);
    assert.ok(isBoseChainResult(largest));
    assert.ok(consistentBoseChainResult(largestJob, largest));
    assert.equal(largest.basis.occupations.length, 35);
    assert.ok(Buffer.byteLength(JSON.stringify(largest)) < 65536);
    for (const sites of [3, 4, 5]) for (const particles of [2, 3]) for (const ratio of [0, 20]) {
      const cornerJob = boseChainJob(sites, particles, ratio, `corner-${sites}-${particles}-${ratio}`);
      const corner = await worker.request("quantum.boseChain", cornerJob);
      assert.ok(isBoseChainResult(corner));
      assert.ok(consistentBoseChainResult(cornerJob, corner), `L=${sites}, N=${particles}, U/J=${ratio}`);
    }
    const store = new BoseChainRunStore(join(temp, "runs"));
    const summary = await store.record(job, output);
    const reopened = new BoseChainRunStore(join(temp, "runs"));
    assert.deepEqual((await reopened.get(output.runId)).states, output.states);
    const payload = await reopened.scene(output.runId, 0);
    assert.equal(payload.scene.provenance.resultSha256, summary.resultSha256);
    assert.equal(payload.scene.provenance.model, "bose_hubbard_chain");
    assert.deepEqual(Array.from(decodeDataset(payload.artifacts["occupation.f64"])), output.states[0].occupation);
    assert.deepEqual(Array.from(decodeDataset(payload.artifacts["one-body-matrix.f64"])), output.states[0].oneBody.flat());
    const directory = await writeSceneBundle(payload, temp);
    assert.equal((await readSceneBundle(directory)).scene.provenance.resultSha256, summary.resultSha256);
    await assert.rejects(reopened.scene(output.runId, 8), /eigenstate index/);
    const path = join(temp, "runs", output.runId, "result.json");
    const changed = JSON.parse(await readFile(path, "utf8"));
    changed.states[0].oneBody[0][1] += .1;
    const changedText = JSON.stringify(changed, null, 2) + "\n";
    await writeFile(path, changedText);
    await assert.rejects(reopened.get(output.runId), /integrity check/);
    const manifestPath = join(temp, "runs", output.runId, "manifest.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.resultSha256 = createHash("sha256").update(changedText).digest("hex");
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
    await assert.rejects(reopened.scene(output.runId, 0), /scientific consistency/);
    assert.deepEqual(await reopened.list(), []);
  } finally { await worker.stop(); await rm(temp, { recursive: true, force: true }); }
});
