import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isBoseChainMeasurementRequest, isBoseChainMeasurementResult,
  type BoseChainMeasurementRequest, type BoseChainMeasurementResult, type BoseChainMeasurementSummary } from "../../../packages/contracts/bose-chain-measurement";
import { consistentBoseChainMeasurement } from "../../../packages/models/bose-chain-measurement";
import { BoseChainQuenchRunStore } from "./bose-chain-quench-runs";

const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

/** Source-bound ideal readout. Every list, read and save rechecks the quench and its static parent. */
export class BoseChainMeasurementRunStore {
  constructor(private readonly root: string, private readonly quenches: BoseChainQuenchRunStore) {}
  private async parent(result: BoseChainMeasurementResult) {
    const source = await this.quenches.verified(result.source.runId);
    if (source.resultSha256 !== result.source.resultSha256 ||
        !consistentBoseChainMeasurement(source.result, source.resultSha256, result))
      throw new Error("Measurement source changed or scientific consistency check failed");
  }
  private summary(result: BoseChainMeasurementResult, resultSha256: string): BoseChainMeasurementSummary {
    return { runId: result.runId, sourceRunId: result.source.runId,
      sourceResultSha256: result.source.resultSha256, resultSha256,
      sampleIndex: result.source.sampleIndex, time: result.source.time, sites: result.model.sites,
      shotCount: result.shotCount, computedAt: result.computedAt };
  }
  async record(request: BoseChainMeasurementRequest, result: BoseChainMeasurementResult): Promise<BoseChainMeasurementSummary> {
    if (!isBoseChainMeasurementRequest(request) || !isBoseChainMeasurementResult(result) ||
        request.sourceRunId !== result.source.runId || request.sourceResultSha256 !== result.source.resultSha256 ||
        request.sampleIndex !== result.source.sampleIndex || request.seed !== result.seed ||
        request.shotCount !== result.shotCount || !identifier.test(result.runId))
      throw new Error("Invalid bounded measurement run");
    await this.parent(result);
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const text = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-bose-chain-measurement-run/v1", runId: result.runId,
          resultSha256: digest(text) };
        await writeFile(join(stage, "result.json"), text, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Measurement run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await this.parent(result);
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  private async load(runId: string): Promise<{ result: BoseChainMeasurementResult; resultSha256: string }> {
    if (!identifier.test(runId)) throw new Error("Invalid measurement run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid measurement run directory");
    for (const name of ["manifest.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 256 * 1024)
        throw new Error("Invalid measurement run file");
    }
    const [manifestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-bose-chain-measurement-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.resultSha256) || manifest.resultSha256 !== digest(resultText))
      throw new Error("Measurement run failed integrity check");
    const result: unknown = JSON.parse(resultText);
    if (!isBoseChainMeasurementResult(result) || result.runId !== runId)
      throw new Error("Measurement run failed contract check");
    await this.parent(result);
    return { result, resultSha256: manifest.resultSha256 };
  }
  async get(runId: string) { return (await this.load(runId)).result; }
  async list(): Promise<BoseChainMeasurementSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const rows: BoseChainMeasurementSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name);
        rows.push(this.summary(result, resultSha256)); }
      catch { /* Withhold changed parent or readout. */ }
    }
    return rows.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
