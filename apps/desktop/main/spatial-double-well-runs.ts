import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSpatialDoubleWellJob, type SpatialDoubleWellJob, type SpatialDoubleWellResult,
  type SpatialDoubleWellSummary } from "../../../packages/contracts/spatial-double-well";
import { computeSpatialDoubleWell, consistentSpatialDoubleWellResult } from "../../../packages/models/spatial-double-well";
import { spatialDoubleWellScene } from "../../../packages/quantum-scene/spatial-double-well";

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

export class SpatialDoubleWellRunStore {
  constructor(private readonly root: string) {}

  async run(job: SpatialDoubleWellJob): Promise<SpatialDoubleWellResult> {
    assertSpatialDoubleWellJob(job);
    const result: SpatialDoubleWellResult = { schema: "quantum-spatial-double-well-result/v1", jobId: job.jobId,
      runId: randomUUID(), operation: "spatial_double_well", model: job.model,
      ...computeSpatialDoubleWell(job),
      provenance: { computedAt: new Date().toISOString(), solver: "tridiagonal-sturm-inverse-iteration/v1" } };
    await this.record(job, result);
    return result;
  }

  private summary(result: SpatialDoubleWellResult, resultSha256: string): SpatialDoubleWellSummary {
    return { runId: result.runId, computedAt: result.provenance.computedAt,
      maxDetuning: result.model.parameters.maxDetuning, samples: result.samples.length, resultSha256 };
  }

  async record(job: SpatialDoubleWellJob, result: SpatialDoubleWellResult): Promise<SpatialDoubleWellSummary> {
    assertSpatialDoubleWellJob(job);
    if (!consistentSpatialDoubleWellResult(job, result)) throw new Error("Invalid spatial double-well result");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const jobText = JSON.stringify(job, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-spatial-double-well-run/v1", runId: result.runId,
          jobSha256: hash(jobText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "job.json"), jobText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Spatial double-well run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }

  private async load(runId: string): Promise<{ result: SpatialDoubleWellResult; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid spatial double-well run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid spatial double-well run directory");
    for (const name of ["manifest.json", "job.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 2 * 1024 * 1024)
        throw new Error("Invalid spatial double-well run file");
    }
    const [manifestText, jobText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "job.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-spatial-double-well-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.jobSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.jobSha256 !== hash(jobText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Spatial double-well run failed integrity check");
    const job: unknown = JSON.parse(jobText), result = JSON.parse(resultText) as SpatialDoubleWellResult;
    assertSpatialDoubleWellJob(job);
    if (result.runId !== runId || !consistentSpatialDoubleWellResult(job, result))
      throw new Error("Spatial double-well run failed scientific consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }

  async get(runId: string) { return (await this.load(runId)).result; }
  async verified(runId: string) { return this.load(runId); }
  async scene(runId: string, sampleIndex: number) {
    const { result, resultSha256 } = await this.load(runId);
    return spatialDoubleWellScene(result, resultSha256, sampleIndex, async bytes => hash(bytes));
  }
  async list(): Promise<SpatialDoubleWellSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: SpatialDoubleWellSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name);
        summaries.push(this.summary(result, resultSha256)); }
      catch { /* Corrupted or altered runs are withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
