import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertBoseChainJob, isBoseChainResult,
  type BoseChainJob, type BoseChainResult, type BoseChainRunSummary } from "../../../packages/contracts/bose-chain";
import { consistentBoseChainResult } from "../../../packages/models/bose-chain";
import { boseChainScene } from "../../../packages/quantum-scene/bose-chain";

const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const checkedId = (id: string) => { if (!identifier.test(id)) throw new Error("Invalid chain run ID"); };

export class BoseChainRunStore {
  constructor(private readonly root: string) {}
  async record(job: BoseChainJob, result: BoseChainResult): Promise<BoseChainRunSummary> {
    assertBoseChainJob(job);
    if (!isBoseChainResult(result) || !consistentBoseChainResult(job, result))
      throw new Error("Invalid or inconsistent chain result");
    checkedId(result.runId);
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const jobText = JSON.stringify(job, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-bose-chain-run/v1", runId: result.runId,
          jobSha256: hash(jobText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "job.json"), jobText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Chain run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  private summary(result: BoseChainResult, resultSha256: string): BoseChainRunSummary {
    const { sites, particles, interactionRatio } = result.model.parameters;
    return { runId: result.runId, computedAt: result.provenance.computedAt,
      sites, particles, interactionRatio, resultSha256 };
  }
  private async load(runId: string): Promise<{ result: BoseChainResult; resultSha256: string }> {
    checkedId(runId);
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid chain run directory");
    for (const name of ["manifest.json", "job.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 256 * 1024)
        throw new Error("Invalid chain run file");
    }
    const [manifestText, jobText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "job.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-bose-chain-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.jobSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.jobSha256 !== hash(jobText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Chain run failed integrity check");
    const job: unknown = JSON.parse(jobText), result: unknown = JSON.parse(resultText);
    assertBoseChainJob(job);
    if (!isBoseChainResult(result) || result.runId !== runId || !consistentBoseChainResult(job, result))
      throw new Error("Chain run failed scientific consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async get(runId: string) { return (await this.load(runId)).result; }
  async verified(runId: string) { return this.load(runId); }
  async scene(runId: string, stateIndex: number) {
    const { result, resultSha256 } = await this.load(runId);
    return boseChainScene(result, resultSha256, stateIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
  async list(): Promise<BoseChainRunSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: BoseChainRunSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name);
        summaries.push(this.summary(result, resultSha256)); }
      catch { /* Changed runs never enter the saved-run list. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
