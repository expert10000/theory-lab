import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSpatialWellBarrierJob, type SpatialWellBarrierJob, type SpatialWellBarrierResult,
  type SpatialWellBarrierSummary } from "../../../packages/contracts/spatial-well-barriers";
import { computeSpatialWellBarriers, consistentSpatialWellBarriers } from "../../../packages/models/spatial-well-barriers";
import { spatialWellBarrierPlaybackScene } from "../../../packages/quantum-scene/spatial-well-playback";

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const maxFileBytes = 2 * 1024 * 1024;

export class SpatialWellBarrierRunStore {
  constructor(private readonly root: string) {}
  async playback(runId: string, barrierIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellBarrierPlaybackScene(result, resultSha256, barrierIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }

  async run(job: SpatialWellBarrierJob): Promise<SpatialWellBarrierResult> {
    assertSpatialWellBarrierJob(job);
    const result: SpatialWellBarrierResult = { schema: "quantum-spatial-well-barriers-result/v1", jobId: job.jobId,
      runId: randomUUID(), operation: "spatial_well_barriers", model: job.model,
      ...computeSpatialWellBarriers(job),
      provenance: { computedAt: new Date().toISOString(), solver: "tridiagonal-sturm-inverse-iteration/v1" } };
    await this.record(job, result);
    return result;
  }
  private summary(result: SpatialWellBarrierResult, resultSha256: string): SpatialWellBarrierSummary {
    return { runId: result.runId, computedAt: result.provenance.computedAt,
      maxDetuning: result.model.parameters.maxDetuning, samples: result.model.parameters.samples, resultSha256 };
  }
  private async record(job: SpatialWellBarrierJob, result: SpatialWellBarrierResult) {
    if (!consistentSpatialWellBarriers(job, result)) throw new Error("Invalid spatial barrier result");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const jobText = JSON.stringify(job, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        if (Buffer.byteLength(resultText) > maxFileBytes) throw new Error("Barrier result exceeds saved-run limit");
        const manifest = { schema: "quantum-spatial-well-barriers-run/v1", runId: result.runId,
          jobSha256: hash(jobText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "job.json"), jobText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Barrier run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  async get(runId: string): Promise<{ result: SpatialWellBarrierResult; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid spatial barrier run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid barrier run directory");
    for (const name of ["manifest.json", "job.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > maxFileBytes)
        throw new Error("Invalid barrier run file");
    }
    const [manifestText, jobText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "job.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-spatial-well-barriers-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.jobSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.jobSha256 !== hash(jobText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Barrier run failed integrity check");
    const job: unknown = JSON.parse(jobText), result = JSON.parse(resultText) as SpatialWellBarrierResult;
    assertSpatialWellBarrierJob(job);
    if (result.runId !== runId || !consistentSpatialWellBarriers(job, result))
      throw new Error("Barrier run failed scientific consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async list(): Promise<SpatialWellBarrierSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: SpatialWellBarrierSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.get(entry.name);
        summaries.push(this.summary(result, resultSha256)); }
      catch { /* Altered runs are withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
