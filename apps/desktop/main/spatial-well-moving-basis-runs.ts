import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSpatialWellMovingBasisRequest, type SpatialWellMovingBasisRequest,
  type SpatialWellMovingBasisResult, type SpatialWellMovingBasisSummary } from "../../../packages/contracts/spatial-well-moving-basis";
import { computeSpatialWellMovingBasis, consistentSpatialWellMovingBasis } from "../../../packages/models/spatial-well-moving-basis";
import { spatialWellMovingBasisScene } from "../../../packages/quantum-scene/spatial-well-moving-basis";
import { SpatialWellInterferenceMapRunStore } from "./spatial-well-interference-map-runs";
import { SpatialWellMultilevelRunStore } from "./spatial-well-multilevel-runs";

const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const maxFileBytes = 8 * 1024 * 1024;

export class SpatialWellMovingBasisRunStore {
  private readonly verified = new Set<string>();
  constructor(private readonly root: string, private readonly fixedRuns: SpatialWellMultilevelRunStore,
    private readonly maps: SpatialWellInterferenceMapRunStore) {}
  async run(request: SpatialWellMovingBasisRequest): Promise<SpatialWellMovingBasisResult> {
    assertSpatialWellMovingBasisRequest(request);
    const fixed = await this.fixedRuns.get(request.sourceRunId);
    if (fixed.resultSha256 !== request.sourceResultSha256) throw new Error("Fixed benchmark source hash changed");
    const map = await this.maps.get(fixed.result.source.mapRunId);
    if (map.resultSha256 !== fixed.result.source.mapResultSha256) throw new Error("Rate–hold map source hash changed");
    const result: SpatialWellMovingBasisResult = {
      schema: "quantum-spatial-well-moving-basis-result/v1", runId: randomUUID(), request,
      ...computeSpatialWellMovingBasis(request, fixed.result, map.result),
      provenance: { computedAt: new Date().toISOString(), solver: "instantaneous-pair-connection/v1" } };
    await this.record(request, result);
    return result;
  }
  private async record(request: SpatialWellMovingBasisRequest, result: SpatialWellMovingBasisResult) {
    const fixed = await this.fixedRuns.get(request.sourceRunId);
    const map = await this.maps.get(fixed.result.source.mapRunId);
    if (fixed.resultSha256 !== request.sourceResultSha256 ||
        map.resultSha256 !== fixed.result.source.mapResultSha256 ||
        !consistentSpatialWellMovingBasis(request, fixed.result, map.result, result))
      throw new Error("Invalid moving-basis result or source");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        if (Buffer.byteLength(resultText) > maxFileBytes) throw new Error("Moving-basis result exceeds saved-run limit");
        const manifest = { schema: "quantum-spatial-well-moving-basis-run/v1", runId: result.runId,
          requestSha256: hash(requestText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Moving-basis run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
        this.verified.add(`${result.runId}:${manifest.requestSha256}:${manifest.resultSha256}:${request.sourceResultSha256}`);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  async get(runId: string): Promise<{ result: SpatialWellMovingBasisResult; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid moving-basis run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid moving-basis run directory");
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > maxFileBytes)
        throw new Error("Invalid moving-basis run file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-spatial-well-moving-basis-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.requestSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.requestSha256 !== hash(requestText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Moving-basis run failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as SpatialWellMovingBasisResult;
    assertSpatialWellMovingBasisRequest(request);
    const fixed = await this.fixedRuns.get(request.sourceRunId);
    const map = await this.maps.get(fixed.result.source.mapRunId);
    const cacheKey = `${runId}:${manifest.requestSha256}:${manifest.resultSha256}:${request.sourceResultSha256}`;
    if (result.runId !== runId || fixed.resultSha256 !== request.sourceResultSha256 ||
        map.resultSha256 !== fixed.result.source.mapResultSha256 ||
        (!this.verified.has(cacheKey) && !consistentSpatialWellMovingBasis(request, fixed.result, map.result, result)))
      throw new Error("Moving-basis run failed scientific or source consistency check");
    this.verified.add(cacheKey);
    return { result, resultSha256: manifest.resultSha256 };
  }
  async list(): Promise<SpatialWellMovingBasisSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: SpatialWellMovingBasisSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.get(entry.name);
        summaries.push({ runId: result.runId, computedAt: result.provenance.computedAt,
          sourceRunId: result.source.fixedRunId,
          sourceResultSha256: result.source.fixedResultSha256, resultSha256 }); }
      catch { /* Altered or orphaned runs are withheld. */ }
    }
    return summaries.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
  async playback(runId: string, rateIndex: number) {
    if (!Number.isInteger(rateIndex) || rateIndex < 0 || rateIndex > 2) throw new Error("Invalid moving-basis rate");
    const { result, resultSha256 } = await this.get(runId);
    const map = await this.maps.get(result.source.mapRunId);
    if (map.resultSha256 !== result.source.mapResultSha256) throw new Error("Moving-basis map source changed");
    return spatialWellMovingBasisScene(result, resultSha256, map.result, rateIndex,
      async bytes => createHash("sha256").update(bytes).digest("hex"));
  }
}
