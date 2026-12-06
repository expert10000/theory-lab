import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSpatialWellMultilevelRequest, type SpatialWellMultilevelRequest,
  type SpatialWellMultilevelResult, type SpatialWellMultilevelSummary } from "../../../packages/contracts/spatial-well-multilevel";
import { computeSpatialWellMultilevel, consistentSpatialWellMultilevel } from "../../../packages/models/spatial-well-multilevel";
import { spatialWellInterferenceMapScene } from "../../../packages/quantum-scene/spatial-well-interference-map";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellBarrierRunStore } from "./spatial-well-barrier-runs";

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const maxFileBytes = 8 * 1024 * 1024;

export class SpatialWellMultilevelRunStore {
  private readonly verified = new Set<string>();
  constructor(private readonly root: string, private readonly maps: SpatialWellInterferenceMapRunStore,
    private readonly barriers: SpatialWellBarrierRunStore) {}
  async run(request: SpatialWellMultilevelRequest): Promise<SpatialWellMultilevelResult> {
    assertSpatialWellMultilevelRequest(request);
    const map = await this.maps.get(request.sourceRunId);
    if (map.resultSha256 !== request.sourceResultSha256) throw new Error("Rate–hold map source hash changed");
    const barrier = await this.barriers.get(map.result.source.runId);
    if (barrier.resultSha256 !== map.result.source.resultSha256) throw new Error("Barrier source hash changed");
    const result: SpatialWellMultilevelResult = {
      schema: "quantum-spatial-well-multilevel-result/v1", runId: randomUUID(), request,
      ...computeSpatialWellMultilevel(request, map.result, barrier.result),
      provenance: { computedAt: new Date().toISOString(), solver: "fixed-basis-cn-multilevel/v1" } };
    await this.record(request, result);
    return result;
  }
  private async record(request: SpatialWellMultilevelRequest, result: SpatialWellMultilevelResult) {
    const map = await this.maps.get(request.sourceRunId);
    const barrier = await this.barriers.get(map.result.source.runId);
    if (map.resultSha256 !== request.sourceResultSha256 ||
        barrier.resultSha256 !== map.result.source.resultSha256 ||
        !consistentSpatialWellMultilevel(request, map.result, barrier.result, result))
      throw new Error("Invalid multilevel result or source");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        if (Buffer.byteLength(resultText) > maxFileBytes) throw new Error("Multilevel result exceeds saved-run limit");
        const manifest = { schema: "quantum-spatial-well-multilevel-run/v1", runId: result.runId,
          requestSha256: hash(requestText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Multilevel run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
        this.verified.add(`${result.runId}:${manifest.requestSha256}:${manifest.resultSha256}:${request.sourceResultSha256}`);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  async get(runId: string): Promise<{ result: SpatialWellMultilevelResult; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid multilevel run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid multilevel run directory");
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > maxFileBytes)
        throw new Error("Invalid multilevel run file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-spatial-well-multilevel-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.requestSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.requestSha256 !== hash(requestText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Multilevel run failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as SpatialWellMultilevelResult;
    assertSpatialWellMultilevelRequest(request);
    const map = await this.maps.get(request.sourceRunId);
    const barrier = await this.barriers.get(map.result.source.runId);
    const cacheKey = `${runId}:${manifest.requestSha256}:${manifest.resultSha256}:${request.sourceResultSha256}`;
    if (result.runId !== runId || map.resultSha256 !== request.sourceResultSha256 ||
        barrier.resultSha256 !== map.result.source.resultSha256 ||
        (!this.verified.has(cacheKey) && !consistentSpatialWellMultilevel(request, map.result, barrier.result, result)))
      throw new Error("Multilevel run failed scientific or source consistency check");
    this.verified.add(cacheKey);
    return { result, resultSha256: manifest.resultSha256 };
  }
  async list(): Promise<SpatialWellMultilevelSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: SpatialWellMultilevelSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.get(entry.name);
        summaries.push({ runId: result.runId, computedAt: result.provenance.computedAt,
          sourceRunId: result.source.mapRunId, sourceResultSha256: result.source.mapResultSha256,
          resultSha256 }); }
      catch { /* Altered or orphaned runs are withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
  async playback(runId: string, rateIndex: number) {
    if (!Number.isInteger(rateIndex) || rateIndex < 0 || rateIndex > 2) throw new Error("Invalid multilevel rate");
    const { result, resultSha256 } = await this.get(runId);
    const map = await this.maps.get(result.source.mapRunId);
    if (map.resultSha256 !== result.source.mapResultSha256) throw new Error("Multilevel map source changed");
    return spatialWellInterferenceMapScene(map.result, map.resultSha256, rateIndex, 4,
      async bytes => createHash("sha256").update(bytes).digest("hex"), { result, resultSha256 });
  }
}
