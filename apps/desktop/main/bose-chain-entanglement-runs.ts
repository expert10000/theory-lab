import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isBoseChainEntanglementRequest, type BoseChainEntanglementRequest,
  type BoseChainEntanglementResult, type BoseChainEntanglementSummary } from "../../../packages/contracts/bose-chain-entanglement";
import { consistentBoseChainEntanglement } from "../../../packages/models/bose-chain-entanglement";
import { BoseChainQuenchRunStore } from "./bose-chain-quench-runs";

const identifier = /^[A-Za-z0-9_-]{1,100}$/;
const digest = (text: string) => createHash("sha256").update(text).digest("hex");

/** Exact analysis of saved quench amplitudes; every read rechecks the full static ancestry. */
export class BoseChainEntanglementRunStore {
  constructor(private readonly root: string, private readonly quenches: BoseChainQuenchRunStore) {}
  private async parent(request: BoseChainEntanglementRequest) {
    const source = await this.quenches.verified(request.sourceRunId);
    if (source.resultSha256 !== request.sourceResultSha256)
      throw new Error("Entanglement quench parent changed");
    return source;
  }
  private summary(result: BoseChainEntanglementResult, resultSha256: string): BoseChainEntanglementSummary {
    return { runId: result.runId, resultSha256, sourceRunId: result.source.sourceRunId,
      sourceResultSha256: result.source.sourceResultSha256, samples: result.frames.length,
      computedAt: result.computedAt };
  }
  async record(request: BoseChainEntanglementRequest, result: BoseChainEntanglementResult) {
    if (!isBoseChainEntanglementRequest(request) || !identifier.test(result.runId))
      throw new Error("Invalid entanglement request or run ID");
    const source = await this.parent(request);
    if (!consistentBoseChainEntanglement(source.result, source.resultSha256, request, result))
      throw new Error("Invalid or inconsistent entanglement evidence");
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n";
        const resultText = JSON.stringify(result, null, 2) + "\n";
        const manifest = { schema: "quantum-bose-chain-entanglement-run/v1", runId: result.runId,
          requestSha256: digest(requestText), resultSha256: digest(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Entanglement run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await this.parent(request);
        await rename(stage, target);
        return this.summary(result, manifest.resultSha256);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
  }
  private async load(runId: string) {
    if (!identifier.test(runId)) throw new Error("Invalid entanglement run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid entanglement run directory");
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > 2 * 1024 * 1024)
        throw new Error("Invalid entanglement run file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== "quantum-bose-chain-entanglement-run/v1" || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.requestSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.requestSha256 !== digest(requestText) || manifest.resultSha256 !== digest(resultText))
      throw new Error("Entanglement run failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as BoseChainEntanglementResult;
    if (!isBoseChainEntanglementRequest(request) || result.runId !== runId)
      throw new Error("Entanglement run request changed");
    const source = await this.parent(request);
    if (!consistentBoseChainEntanglement(source.result, source.resultSha256, request, result))
      throw new Error("Entanglement run failed independent spectrum check");
    return { result, resultSha256: manifest.resultSha256 };
  }
  async get(runId: string) { return (await this.load(runId)).result; }
  async verified(runId: string) { return this.load(runId); }
  async list(): Promise<BoseChainEntanglementSummary[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const rows: BoseChainEntanglementSummary[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !identifier.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.load(entry.name);
        rows.push(this.summary(result, resultSha256)); }
      catch { /* Changed source or forged evidence is withheld. */ }
    }
    return rows.sort((a, b) => b.computedAt.localeCompare(a.computedAt));
  }
}
