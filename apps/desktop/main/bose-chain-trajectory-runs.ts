import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isBoseChainTrajectoryRequest, trajectoryParentsMatch,
  type BoseChainTrajectoryRequest, type BoseChainTrajectoryResult, type BoseChainTrajectorySummary } from "../../../packages/contracts/bose-chain-trajectory";
import { consistentBoseChainTrajectories } from "../../../packages/models/bose-chain-trajectory";
import { BoseChainQuenchRunStore } from "./bose-chain-quench-runs";
import { BoseChainOpenRunStore } from "./bose-chain-open-runs";

const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
export class BoseChainTrajectoryRunStore {
  constructor(private readonly root: string, private readonly quenches: BoseChainQuenchRunStore,
    private readonly open: BoseChainOpenRunStore) {}
  private async parents(request: BoseChainTrajectoryRequest) {
    const [source, baseline] = await Promise.all([
      this.quenches.verified(request.sourceRunId), this.open.verified(request.baselineRunId)]);
    if (!trajectoryParentsMatch(source.result, source.resultSha256, baseline.result, baseline.resultSha256, request))
      throw new Error("Trajectory source or loss baseline changed");
    return { source, baseline };
  }
  private summary(result: BoseChainTrajectoryResult, resultSha256: string): BoseChainTrajectorySummary {
    return { runId: result.runId, resultSha256, sourceRunId: result.source.runId,
      sourceResultSha256: result.source.resultSha256, sampleIndex: result.source.sampleIndex,
      baselineRunId: result.baseline.runId, baselineResultSha256: result.baseline.resultSha256,
      seed: result.seed, trajectoryCount: result.trajectoryCount, rate: result.model.rate,
      duration: result.grid.duration, computedAt: result.computedAt };
  }
  async record(request: BoseChainTrajectoryRequest, result: BoseChainTrajectoryResult) {
    if (!isBoseChainTrajectoryRequest(request) || !identifier.test(result.runId)) throw new Error("Invalid trajectory request");
    if (result.source.runId !== request.sourceRunId || result.source.resultSha256 !== request.sourceResultSha256 ||
        result.source.sampleIndex !== request.sampleIndex || result.baseline.runId !== request.baselineRunId ||
        result.baseline.resultSha256 !== request.baselineResultSha256 || result.seed !== request.seed ||
        result.trajectoryCount !== request.trajectoryCount) throw new Error("Trajectory request disagrees with result");
    const { source, baseline } = await this.parents(request);
    if (!consistentBoseChainTrajectories(source.result, source.resultSha256, baseline.result, baseline.resultSha256, result))
      throw new Error("Invalid or inconsistent trajectory evidence");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n";
        const resultText = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-bose-chain-trajectory-run/v1", runId: result.runId,
          requestSha256: sha(requestText), resultSha256: sha(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Trajectory run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await this.parents(request);
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  private async load(runId: string) {
    if (!identifier.test(runId)) throw new Error("Invalid trajectory run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid trajectory run directory");
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 16 * 1024 * 1024)
        throw new Error("Invalid trajectory run file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-bose-chain-trajectory-run/v1" || manifest.runId !== runId ||
        manifest.requestSha256 !== sha(requestText) || manifest.resultSha256 !== sha(resultText))
      throw new Error("Trajectory run failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as BoseChainTrajectoryResult;
    if (!isBoseChainTrajectoryRequest(request) || result.runId !== runId ||
        result.source.runId !== request.sourceRunId || result.source.resultSha256 !== request.sourceResultSha256 ||
        result.source.sampleIndex !== request.sampleIndex || result.baseline.runId !== request.baselineRunId ||
        result.baseline.resultSha256 !== request.baselineResultSha256 || result.seed !== request.seed ||
        result.trajectoryCount !== request.trajectoryCount) throw new Error("Trajectory request changed");
    const { source, baseline } = await this.parents(request);
    if (!consistentBoseChainTrajectories(source.result, source.resultSha256, baseline.result, baseline.resultSha256, result))
      throw new Error("Trajectory run failed scientific replay check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async get(runId: string) { return (await this.load(runId)).result; }
  async verified(runId: string) { return this.load(runId); }
  async list(): Promise<BoseChainTrajectorySummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const rows: BoseChainTrajectorySummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name); rows.push(this.summary(result, resultSha256)); }
      catch { /* Changed parent or trajectory evidence is withheld. */ }
    }
    return rows.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
