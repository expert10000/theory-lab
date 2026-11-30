import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertBoseChainQuenchJob, isBoseChainQuenchResult,
  type BoseChainQuenchJob, type BoseChainQuenchResult, type BoseChainQuenchSummary } from "../../../packages/contracts/bose-chain-quench";
import { consistentBoseChainQuenchResult } from "../../../packages/models/bose-chain-quench";
import { boseChainQuenchScene } from "../../../packages/quantum-scene/bose-chain-quench";
import { BoseChainRunStore } from "./bose-chain-runs";

const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const checkedId = (id: string) => { if (!identifier.test(id)) throw new Error("Invalid quench run ID"); };

/** Separate saved run with exact parent identity; every read rechecks the parent. */
export class BoseChainQuenchRunStore {
  constructor(private readonly root: string, private readonly chains: BoseChainRunStore) {}
  private async parent(job: BoseChainQuenchJob) {
    const { result, resultSha256 } = await this.chains.verified(job.source.runId);
    if (resultSha256 !== job.source.resultSha256 || result.model.parameters.sites !== job.model.parameters.sites ||
        result.model.parameters.particles !== 2 || result.model.parameters.interactionRatio !== job.model.parameters.initialRatio ||
        result.spectrum.energies[0] !== job.initial.groundEnergyJ || result.spectrum.gap !== job.initial.gapJ ||
        JSON.stringify(result.states[0].amplitudes) !== JSON.stringify(job.initial.amplitudes))
      throw new Error("Quench source changed or disagrees with saved ground state");
  }
  private summary(result: BoseChainQuenchResult, resultSha256: string): BoseChainQuenchSummary {
    return { runId: result.runId, sourceRunId: result.source.runId,
      sourceResultSha256: result.source.resultSha256, resultSha256,
      sites: result.model.parameters.sites, initialRatio: result.model.parameters.initialRatio,
      targetRatio: result.model.parameters.targetRatio, duration: result.grid.duration,
      samples: result.grid.samples, computedAt: result.provenance.computedAt };
  }
  async record(job: BoseChainQuenchJob, result: BoseChainQuenchResult): Promise<BoseChainQuenchSummary> {
    assertBoseChainQuenchJob(job);
    await this.parent(job);
    if (!isBoseChainQuenchResult(result) || !consistentBoseChainQuenchResult(job, result))
      throw new Error("Invalid or inconsistent quench result");
    checkedId(result.runId);
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const jobText = JSON.stringify(job, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-bose-chain-quench-run/v1", runId: result.runId,
          jobSha256: hash(jobText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "job.json"), jobText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Quench run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await this.parent(job);
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  private async load(runId: string): Promise<{ result: BoseChainQuenchResult; resultSha256: string }> {
    checkedId(runId);
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid quench run directory");
    for (const name of ["manifest.json", "job.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 256 * 1024)
        throw new Error("Invalid quench run file");
    }
    const [manifestText, jobText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "job.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-bose-chain-quench-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.jobSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.jobSha256 !== hash(jobText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Quench run failed integrity check");
    const job: unknown = JSON.parse(jobText), result: unknown = JSON.parse(resultText);
    assertBoseChainQuenchJob(job);
    await this.parent(job);
    if (!isBoseChainQuenchResult(result) || result.runId !== runId ||
        !consistentBoseChainQuenchResult(job, result))
      throw new Error("Quench run failed scientific consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async get(runId: string) { return (await this.load(runId)).result; }
  async verified(runId: string) { return this.load(runId); }
  async scene(runId: string, sampleIndex: number) {
    const { result, resultSha256 } = await this.load(runId);
    return boseChainQuenchScene(result, resultSha256, sampleIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
  async list(): Promise<BoseChainQuenchSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: BoseChainQuenchSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name);
        summaries.push(this.summary(result, resultSha256)); }
      catch { /* An invalid quench or parent is withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
