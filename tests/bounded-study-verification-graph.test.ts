import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BoundedStudyRunStore } from "../apps/desktop/main/bounded-study-runs";

type Request = { sourceRunId: string; sourceResultSha256: string };
type Result = { runId: string; provenance: { computedAt: string }; value: number };
function assertRequest(value: unknown): asserts value is Request {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      typeof (value as Request).sourceRunId !== "string" ||
      typeof (value as Request).sourceResultSha256 !== "string")
    throw new Error("Invalid graph request");
}

test("a verification operation reads shared ancestors once and refuses later mutation", async () => {
  const root = await mkdtemp(join(tmpdir(), "qlab-verification-graph-"));
  try {
    let leafReads = 0;
    const leaf = new BoundedStudyRunStore<Request, number, Result, string>(join(root, "leaf"), {
      manifestSchema: "graph-leaf/v1", assertRequest,
      sourceFor: async () => { leafReads++; return 2; },
      compute: (_request, source, runId, computedAt) => ({ runId, provenance: { computedAt }, value: source }),
      consistent: (_request, source, result) => result.value === source,
      summary: result => result.runId,
    });
    const leafRun = await leaf.run({ sourceRunId: "root", sourceResultSha256: "a".repeat(64) });
    const leafHash = (await leaf.get(leafRun.runId)).resultSha256;
    const config = {
      manifestSchema: "graph-parent/v1", assertRequest,
      sourceFor: async (request: Request) => {
        const [left, right] = await Promise.all([leaf.get(request.sourceRunId), leaf.get(request.sourceRunId)]);
        if (left.resultSha256 !== request.sourceResultSha256 || right.resultSha256 !== request.sourceResultSha256)
          throw new Error("Parent source hash changed");
        return left.result.value + right.result.value;
      },
      compute: (_request: Request, source: number, runId: string, computedAt: string): Result =>
        ({ runId, provenance: { computedAt }, value: source }),
      consistent: (_request: Request, source: number, result: Result) => result.value === source,
      summary: (result: Result) => result.runId,
    };
    const parent = new BoundedStudyRunStore<Request, number, Result, string>(join(root, "parent"), config);
    const request = { sourceRunId: leafRun.runId, sourceResultSha256: leafHash };
    leafReads = 0;
    const one = await parent.run(request), two = await parent.run(request);
    assert.equal(leafReads, 2, "each run checks its shared source once");
    const reopened = new BoundedStudyRunStore<Request, number, Result, string>(join(root, "parent"), config);
    leafReads = 0;
    assert.deepEqual(new Set(await reopened.list()), new Set([one.runId, two.runId]));
    assert.equal(leafReads, 1, "both parent records share one verified leaf read within list");
    const file = join(root, "leaf", leafRun.runId, "result.json");
    const original = await readFile(file, "utf8"), changed = JSON.parse(original);
    changed.value = 3;
    await writeFile(file, JSON.stringify(changed, null, 2) + "\n");
    await assert.rejects(reopened.get(one.runId), /integrity/);
    await writeFile(file, original);
    assert.equal((await reopened.get(one.runId)).result.value, 4,
      "a new operation verifies the repaired source again");
  } finally { await rm(root, { recursive: true, force: true }); }
});
