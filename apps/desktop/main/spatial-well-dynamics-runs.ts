import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSpatialWellDynamicsRequest, type SpatialWellDynamicsRequest,
  type SpatialWellDynamicsResult, type SpatialWellDynamicsSummary } from "../../../packages/contracts/spatial-well-dynamics";
import { computeSpatialWellDynamics, consistentSpatialWellDynamics } from "../../../packages/models/spatial-well-dynamics";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";
import { spatialWellDynamicsPlaybackScene } from "../../../packages/quantum-scene/spatial-well-playback";

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const maxFileBytes = 2 * 1024 * 1024;

export class SpatialWellDynamicsRunStore {
  constructor(private readonly root: string, private readonly barriers: SpatialWellBarrierRunStore) {}
  async playback(runId: string) {
    const { result, resultSha256 } = await this.get(runId);
    return spatialWellDynamicsPlaybackScene(result, resultSha256,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
  async run(request: SpatialWellDynamicsRequest): Promise<SpatialWellDynamicsResult> {
    assertSpatialWellDynamicsRequest(request);
    const source = await this.barriers.get(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256) throw new Error("Barrier source hash changed");
    const result: SpatialWellDynamicsResult = { schema: "quantum-spatial-well-dynamics-result/v1", runId: randomUUID(),
      request, ...computeSpatialWellDynamics(request, source.result),
      provenance: { computedAt: new Date().toISOString(), solver: "crank-nicolson-complex-tridiagonal/v1" } };
    await this.record(request, result);
    return result;
  }
  private summary(result: SpatialWellDynamicsResult, resultSha256: string): SpatialWellDynamicsSummary {
    return { runId: result.runId, computedAt: result.provenance.computedAt,
      sourceRunId: result.source.runId, sourceResultSha256: result.source.resultSha256,
      stiffness: result.model.stiffness, finalDetuning: result.model.finalDetuning, resultSha256 };
  }
  private async record(request: SpatialWellDynamicsRequest, result: SpatialWellDynamicsResult) {
    const source = await this.barriers.get(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256 ||
        !consistentSpatialWellDynamics(request, source.result, result))
      throw new Error("Invalid spatial dynamics result or source");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        if (Buffer.byteLength(resultText) > maxFileBytes) throw new Error("Dynamics result exceeds saved-run limit");
        const manifest = { schema: "quantum-spatial-well-dynamics-run/v1", runId: result.runId,
          requestSha256: hash(requestText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Dynamics run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  async get(runId: string): Promise<{ result: SpatialWellDynamicsResult; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid dynamics run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid dynamics run directory");
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > maxFileBytes)
        throw new Error("Invalid dynamics run file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-spatial-well-dynamics-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.requestSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.requestSha256 !== hash(requestText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Dynamics run failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as SpatialWellDynamicsResult;
    assertSpatialWellDynamicsRequest(request);
    const source = await this.barriers.get(request.sourceRunId);
    if (result.runId !== runId || source.resultSha256 !== request.sourceResultSha256 ||
        !consistentSpatialWellDynamics(request, source.result, result))
      throw new Error("Dynamics run failed scientific or source consistency check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async list(): Promise<SpatialWellDynamicsSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: SpatialWellDynamicsSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.get(entry.name);
        summaries.push(this.summary(result, resultSha256)); }
      catch { /* Altered or orphaned runs are withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
