import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSpatialWellSweepRequest, type SpatialWellSweepRequest,
  type SpatialWellSweepResult, type SpatialWellSweepSummary } from "../../../packages/contracts/spatial-well-sweep";
import { computeSpatialWellSweep, consistentSpatialWellSweep } from "../../../packages/models/spatial-well-sweep";
import { spatialWellSweepPlaybackScene } from "../../../packages/quantum-scene/spatial-well-sweep";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const maxFileBytes = 8 * 1024 * 1024;

export class SpatialWellSweepRunStore {
  constructor(private readonly root: string, private readonly barriers: SpatialWellBarrierRunStore) {}
  async run(request: SpatialWellSweepRequest): Promise<SpatialWellSweepResult> {
    assertSpatialWellSweepRequest(request);
    const source = await this.barriers.get(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256) throw new Error("Barrier source hash changed");
    const result: SpatialWellSweepResult = { schema: "quantum-spatial-well-sweep-result/v1", runId: randomUUID(),
      request, ...computeSpatialWellSweep(request, source.result),
      provenance: { computedAt: new Date().toISOString(), solver: "midpoint-crank-nicolson-time-dependent/v1" } };
    await this.record(request, result);
    return result;
  }
  private summary(result: SpatialWellSweepResult, resultSha256: string): SpatialWellSweepSummary {
    return { runId: result.runId, computedAt: result.provenance.computedAt,
      sourceRunId: result.source.runId, sourceResultSha256: result.source.resultSha256,
      stiffness: result.model.stiffness, detuningSpan: result.model.endDetuning, resultSha256 };
  }
  private async record(request: SpatialWellSweepRequest, result: SpatialWellSweepResult) {
    const source = await this.barriers.get(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256 ||
        !consistentSpatialWellSweep(request, source.result, result))
      throw new Error("Invalid spatial sweep result or source");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        if (Buffer.byteLength(resultText) > maxFileBytes) throw new Error("Sweep result exceeds saved-run limit");
        const manifest = { schema: "quantum-spatial-well-sweep-run/v1", runId: result.runId,
          requestSha256: hash(requestText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Sweep run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  async get(runId: string): Promise<{ result: SpatialWellSweepResult; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid sweep run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid sweep run directory");
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > maxFileBytes)
        throw new Error("Invalid sweep run file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-spatial-well-sweep-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.requestSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.requestSha256 !== hash(requestText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Sweep run failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as SpatialWellSweepResult;
    assertSpatialWellSweepRequest(request);
    const source = await this.barriers.get(request.sourceRunId);
    if (result.runId !== runId || source.resultSha256 !== request.sourceResultSha256 ||
        !consistentSpatialWellSweep(request, source.result, result))
      throw new Error("Sweep run failed scientific or source consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async list(): Promise<SpatialWellSweepSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: SpatialWellSweepSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.get(entry.name);
        summaries.push(this.summary(result, resultSha256)); }
      catch { /* Altered or orphaned runs are withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
  async playback(runId: string, rateIndex: number) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellSweepPlaybackScene(result, resultSha256, rateIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
