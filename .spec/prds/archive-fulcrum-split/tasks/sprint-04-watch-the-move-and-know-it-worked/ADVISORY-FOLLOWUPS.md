# Sprint 04 — advisory follow-ups (owner directive 2026-11-09)

The owner ruled: **at most one review pass per remaining task; a review that returns only
non-blocking findings is a PASS** — record the findings here and land. No second or third cycle
for advisories. These are therefore carried forward as follow-ups, not as blockers.

## From MOVE-006 (landed `dbe17858c` → merge `74bdda29b`)

1. **Vector-identity rule has no perturbing case** (`F-MOVE-006-1`). `counts.ts:415-423,467-474`
   compares the D1 passage ids against the Vectorize ids and the verdict reads it
   (`parity.ts:113-126`), but both owned flows always show 220 vectors against 220 passages, so a
   correct comparison and one that reports no differences print the same result. Suggested case:
   upsert one vector under an id no passage holds and delete one passage's vector (same count,
   different ids), then assert `search vectors ... differs`, the `<a> passages have no vector,
   <b> vectors have no passage` clause, and `move: not done`.
2. **RED capture fails in the harness guard, not at the CLI** (`F-MOVE-006-2`).
   `counts.test.ts:299-307` throws "the migrate group registers no 'parity' subcommand" inside
   `beforeAll`, where the task's RED input records the CLI's `unknown command: migrate`. The
   absence is genuine; only the captured sentence differs. Rediscover nothing — just make the
   recorded RED input and the capture say the same thing.

## From MOVE-007 (landed `1033cc891` → merge `3641efc96`)

3. **RED proof is a reconstruction on a dirty tree** (`F-MOVE-007-1`). The retained RED log was
   captured at `71582521d+dirty`, a commit that already carried `searches` and
   `known-answers.ts`, so TDD ordering is not provable from history. The RED still fails for the
   contract's reason and the implementer's receipt discloses the retention.

## From MOVE-007's implementer (blocker that was cleared by amendment)

4. **`cf-api.ts` orphans the machine's Cloudflare login.** `packages/platform/src/migrate/load/cf-api.ts`
   refreshes the stored wrangler OAuth token **in memory only**; because Cloudflare rotates the
   refresh token, one long `holo migrate *` lane can invalidate the machine's login for every other
   process. This bit four separate lanes in this sprint (implementer, reviewer, twice). Repair is a
   `wrangler login` + browser consent; the fix is to persist the rotated token or run lanes with a
   scoped `CLOUDFLARE_API_TOKEN`. Not in any task's write scope in this sprint.
5. **`holo migrate reset --env rehearsal` can exit 70** after ~300 s while LOAD-001's asynchronous
   Vectorize drain walks down 220 ids. It is a timeout, not a product result: a manual reset then
   returns 0. Worth a larger drain budget or a documented retry.
6. **`run_flow.py` overwrites the flow's declared artifact** with its own receipt, so a lane's own
   observations must be printed to stdout to survive. Recorded by both MOVE-006 and MOVE-007
   implementers.
