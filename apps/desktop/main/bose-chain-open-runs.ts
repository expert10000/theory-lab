import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertBoseChainOpenJob, isBoseChainOpenResult,
  type BoseChainOpenJob, type BoseChainOpenResult, type BoseChainOpenSummary } from "../../../packages/contracts/bose-chain-open";
import { consistentBoseChainOpenResult } from "../../../packages/models/bose-chain-open";
import { BoseChainQuenchRunStore } from "./bose-chain-quench-runs";

const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

/** Immutable Lindblad evidence bound through quench to its static-chain parent. */
export class BoseChainOpenRunStore {
  constructor(private readonly root: string, private readonly quenches: BoseChainQuenchRunStore) {}
  private async parent(job: BoseChainOpenJob) {
    const { result, resultSha256 } = await this.quenches.verified(job.source.runId);
    const frame = result.rows[job.source.sampleIndex];
    if (resultSha256 !== job.source.resultSha256 || !frame ||
        frame.time !== job.source.time ||
        result.model.parameters.sites !== job.model.parameters.sites ||
        result.model.parameters.targetRatio !== job.model.parameters.interactionRatio ||
        JSON.stringify(frame.amplitudesRe) !== JSON.stringify(job.initial.amplitudesRe) ||
        JSON.stringify(frame.amplitudesIm) !== JSON.stringify(job.initial.amplitudesIm))
      throw new Error("Open-chain source changed or disagrees with saved quench frame");
  }
  private summary(result: BoseChainOpenResult, resultSha256: string): BoseChainOpenSummary {
    return { runId: result.runId, sourceRunId: result.source.runId,
      sourceResultSha256: result.source.resultSha256, resultSha256,
      sampleIndex: result.source.sampleIndex, sites: result.model.parameters.sites,
      channel: result.model.parameters.channel, rate: result.model.parameters.rate,
      duration: result.grid.duration, computedAt: result.provenance.computedAt };
  }
  async record(job: BoseChainOpenJob, result: BoseChainOpenResult): Promise<BoseChainOpenSummary> {
    assertBoseChainOpenJob(job);
    await this.parent(job);
    if (!isBoseChainOpenResult(result) || !consistentBoseChainOpenResult(job, result) ||
        !identifier.test(result.runId)) throw new Error("Invalid or inconsistent open-chain result");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const jobText = JSON.stringify(job, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-bose-chain-open-run/v1", runId: result.runId,
          jobSha256: hash(jobText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "job.json"), jobText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Open-chain run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await this.parent(job);
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  private async load(runId: string): Promise<{ result: BoseChainOpenResult; resultSha256: string }> {
    if (!identifier.test(runId)) throw new Error("Invalid open-chain run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid open-chain run directory");
    for (const name of ["manifest.json", "job.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 512 * 1024)
        throw new Error("Invalid open-chain run file");
    }
    const [manifestText, jobText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "job.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-bose-chain-open-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.jobSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.jobSha256 !== hash(jobText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Open-chain run failed integrity check");
    const job: unknown = JSON.parse(jobText), result: unknown = JSON.parse(resultText);
    assertBoseChainOpenJob(job);
    await this.parent(job);
    if (!isBoseChainOpenResult(result) || result.runId !== runId ||
        !consistentBoseChainOpenResult(job, result))
      throw new Error("Open-chain run failed scientific consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async get(runId: string) { return (await this.load(runId)).result; }
  async verified(runId: string) { return this.load(runId); }
  async list(): Promise<BoseChainOpenSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const rows: BoseChainOpenSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name);
        rows.push(this.summary(result, resultSha256)); }
      catch { /* Changed parent or numerical evidence is withheld. */ }
    }
    return rows.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
