/**
 * LOAD-006 — RETIRED 2026-11-09 by owner ruling. Kept for the record; not a live lane.
 *
 * **What this file used to prove.** Two cases, both against real services:
 *
 * - `LOAD-REBUILD-NEW-INDEX` (gate step 31) built the 40-document corpus through
 *   LOAD-001's private-stack factory, embedded it with the first provider through
 *   Sprint 02's real `runEmbeddingJobs`, recorded the first index's `vectorCount`,
 *   `processedUpToMutation` and sorted-id SHA-256, then ran
 *   `bin/holo migrate reembed --env rehearsal --provider openai
 *   --force-primary-failure --into <new index>` as a process. The rebuild created
 *   the new index at the second provider's own dimension (1536) with the same
 *   three metadata indexes before its first upsert, embedded every D1 passage
 *   through the real OpenAI embeddings API, and verified the result by exact
 *   passage id with LOAD-005's verifier. The case then read the new index back
 *   through `wrangler vectorize get` and `list-vectors`, and re-read the first
 *   index: its three recorded values must not have moved.
 * - `LOAD-REBUILD-DIMENSION-REFUSED` built the same world, then proved two
 *   dimensions never mix in one index: a real 1024-number vector sent to the
 *   1536-dimension index was refused naming 1536, a real 1536-number vector sent
 *   to the 1024-dimension index was refused naming 1024, and neither index's
 *   `vectorCount` moved. It then proved the command refused a missing key and a
 *   non-rehearsal environment before any request: the index name it was pointed
 *   at was never created.
 *
 * **Why it is retired.** The owner withdrew the capability on 2026-11-09
 * (`SPRINT.md`, owner answer 7): the OpenAI `text-embedding-3-small` fallback
 * rebuild is withdrawn, Cloudflare Workers AI `bge-large-en-v1.5` at 1024
 * dimensions is the only embedding provider, no `OPENAI_API_KEY` is used, no
 * second provider's index is created or promoted, and gate step 31 must not be
 * run. A meaning-search parity failure is now remediated as a product defect
 * against the same 1024-dimension space. `TASK-LOAD-006.md` carries the same
 * supersession notice.
 *
 * **What remains.** The two case names, each of which refuses in its own words.
 * The refusal is thrown by the case itself — never a `skip`, never a silent pass
 * — so no configuration of this lane can report green for a capability the owner
 * withdrew. This is the same fail-closed shape LOAD-001 and LOAD-004 use for a
 * missing prerequisite in this directory.
 *
 * Run (worktree root):
 *   pnpm vitest run --project integration \
 *     packages/platform/tests/integration/migrate/load-rebuild-new-index.test.ts
 *   → both cases fail with the named refusal below. That is the intended,
 *     documented outcome; a green run here would be a lie.
 */
import { describe, it } from 'vitest';

/** The two cases this file played, kept as the record of what was withdrawn. */
const REBUILD = 'LOAD-REBUILD-NEW-INDEX';
const REFUSED = 'LOAD-REBUILD-DIMENSION-REFUSED';

/**
 * The owner's ruling, 2026-11-09 (`SPRINT.md`, owner answer 7), in the words a
 * reader of a failed run needs: what was withdrawn, what replaced it, and that
 * the gate step must not be run.
 */
function retired(testName: string): string {
  return `LOAD-006 ${testName} is retired: the owner withdrew the OpenAI rebuild on 2026-11-09 (SPRINT.md owner answer 7) — Cloudflare Workers AI is the only embedding provider, no OPENAI_API_KEY is used, no second provider's index is created or promoted, and gate step 31 must not be run. This file is kept for the record and refuses rather than skipping`;
}

describe('LOAD-006 — retired 2026-11-09 by owner ruling (kept for the record)', () => {
  it(REBUILD, () => {
    throw new Error(retired(REBUILD));
  });

  it(REFUSED, () => {
    throw new Error(retired(REFUSED));
  });
});
