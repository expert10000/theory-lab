import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

type Request = { sourceRunId: string; sourceResultSha256: string };
type Result = { runId: string; provenance: { computedAt: string } };
const idPattern = /^[A-Za-z0-9_-]{1,100}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
// A scope lives only for one top-level run/get/list operation. Every later call
// re-reads manifests, so a changed ancestor cannot inherit an old validation.
const verificationScope = new AsyncLocalStorage<Map<string, Promise<unknown>>>();
let nextStoreId = 0;

/** Atomic, source-bound JSON storage for the bounded Volume VIII follow-on studies. */
export class BoundedStudyRunStore<R extends Request, S, V extends Result, Q> {
  private readonly verified = new Set<string>();
  private readonly storeId = ++nextStoreId;
  constructor(private readonly root: string, private readonly config: {
    manifestSchema: string; maxFileBytes?: number;
    assertRequest: (value: unknown) => asserts value is R;
    sourceFor: (request: R) => Promise<S>;
    compute: (request: R, source: S, runId: string, computedAt: string) => V;
    consistent: (request: R, source: S, result: V) => boolean;
    summary: (result: V, resultSha256: string) => Q;
  }) {}
  private withVerification<T>(operation: () => Promise<T>): Promise<T> {
    return verificationScope.getStore() ? operation() :
      verificationScope.run(new Map<string, Promise<unknown>>(), operation);
  }
  run(request: R): Promise<V> { return this.withVerification(() => this.runChecked(request)); }
  private async runChecked(request: R): Promise<V> {
    this.config.assertRequest(request);
    const source = await this.config.sourceFor(request);
    const result = this.config.compute(request, source, randomUUID(), new Date().toISOString());
    await mkdir(this.root, { recursive: true });
    const target = join(this.root, result.runId), claim = join(this.root, `.claim-${result.runId}`);
    await mkdir(claim);
    try {
      const stage = await mkdtemp(join(this.root, ".stage-"));
      try {
        const requestText = JSON.stringify(request, null, 2) + "\n", resultText = JSON.stringify(result, null, 2) + "\n";
        const limit = this.config.maxFileBytes ?? 8 * 1024 * 1024;
        if (Buffer.byteLength(resultText) > limit) throw new Error("Bounded study exceeds saved-run limit");
        const manifest = { schema: this.config.manifestSchema, runId: result.runId,
          requestSha256: hash(requestText), resultSha256: hash(resultText) };
        await writeFile(join(stage, "request.json"), requestText, { flag: "wx" });
        await writeFile(join(stage, "result.json"), resultText, { flag: "wx" });
        await writeFile(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { flag: "wx" });
        try { await lstat(target); throw new Error("Study run already exists"); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
        await rename(stage, target);
        this.verified.add(`${result.runId}:${manifest.requestSha256}:${manifest.resultSha256}:${request.sourceResultSha256}`);
      } catch (error) { await rm(stage, { recursive: true, force: true }); throw error; }
    } finally { await rmdir(claim); }
    return result;
  }
  get(runId: string): Promise<{ result: V; resultSha256: string }> {
    return this.withVerification(() => {
      const cache = verificationScope.getStore()!, key = `${this.storeId}:${runId}`;
      const existing = cache.get(key);
      if (existing) return existing as Promise<{ result: V; resultSha256: string }>;
      const pending = this.getChecked(runId);
      cache.set(key, pending);
      return pending;
    });
  }
  private async getChecked(runId: string): Promise<{ result: V; resultSha256: string }> {
    if (!idPattern.test(runId)) throw new Error("Invalid bounded study run ID");
    const directory = join(this.root, runId), info = await lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Invalid bounded study directory");
    const limit = this.config.maxFileBytes ?? 8 * 1024 * 1024;
    for (const name of ["manifest.json", "request.json", "result.json"]) {
      const item = await lstat(join(directory, name));
      if (!item.isFile() || item.isSymbolicLink() || item.size > limit)
        throw new Error("Invalid bounded study file");
    }
    const [manifestText, requestText, resultText] = await Promise.all([
      readFile(join(directory, "manifest.json"), "utf8"), readFile(join(directory, "request.json"), "utf8"),
      readFile(join(directory, "result.json"), "utf8")]);
    const manifest = JSON.parse(manifestText);
    if (manifest.schema !== this.config.manifestSchema || manifest.runId !== runId ||
        !/^[a-f0-9]{64}$/.test(manifest.requestSha256) || !/^[a-f0-9]{64}$/.test(manifest.resultSha256) ||
        manifest.requestSha256 !== hash(requestText) || manifest.resultSha256 !== hash(resultText))
      throw new Error("Bounded study failed integrity check");
    const request: unknown = JSON.parse(requestText), result = JSON.parse(resultText) as V;
    this.config.assertRequest(request);
    const source = await this.config.sourceFor(request);
    const cacheKey = `${runId}:${manifest.requestSha256}:${manifest.resultSha256}:${request.sourceResultSha256}`;
    if (result.runId !== runId ||
        (!this.verified.has(cacheKey) && !this.config.consistent(request, source, result)))
      throw new Error("Bounded study failed scientific or source consistency check");
    this.verified.add(cacheKey);
    return { result, resultSha256: manifest.resultSha256 };
  }
  list(): Promise<Q[]> { return this.withVerification(() => this.listChecked()); }
  private async listChecked(): Promise<Q[]> {
    await mkdir(this.root, { recursive: true });
    const entries = await readdir(this.root, { withFileTypes: true });
    const summaries: Q[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !idPattern.test(entry.name)) continue;
      try { const { result, resultSha256 } = await this.get(entry.name);
        summaries.push(this.config.summary(result, resultSha256)); }
      catch { /* Altered or orphaned records are withheld. */ }
    }
    return summaries.sort((a, b) => {
      const aa = a as { computedAt?: string }, bb = b as { computedAt?: string };
      return (bb.computedAt ?? "").localeCompare(aa.computedAt ?? "");
    });
  }
}
