# FIX-VERIFIER-MARKER — stack run manifest (harvest of record, 2026-09-01)

## worker-24917.log provenance note
The committed `worker-24917.log` is the FINAL boot session only (a post-harvest
traversal re-run: fresh origin + fresh cold-cache worker, pid-verified, PASS
exit 0, full teardown) — kept as a representative wrangler-local session; the
harvest-of-record's four per-case boots were truncated for repo size. The
evidentiary channels of record are the per-case output files, the interlocked
origin request-log JSONL, and verification-summary.json.

## Stack (per case — see run-one-case.sh)
- **Worktree/branch**: `/Users/justinrich/Projects/holocron/.kb-run-sprint/worktrees/REGATE-002`
  on `kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-002`,
  harvest run at commit 46557659 (branch reused from REGATE-002 per dispatch contract — no new
  worktree was created; FIX-VERIFIER-MARKER commits land on this branch).
- **Worker**: `pnpm --filter @holocron/web build:worker` (vinext build of THIS worktree, served by
  `wrangler dev --local --port 24917`). `packages/web/.dev.vars` (local-only, deleted after
  capture — see dev-vars.env): ORIGIN_BASE_URL=http://127.0.0.1:24919 + LOCAL-DUMMY non-empty
  CF Access tuple (the local Hono origin performs no Access validation; the tuple only satisfies
  the worker's refuse-to-construct-hop-without-credentials gate).
- **Origin**: `bun packages/platform/src/index.ts`, PORT=24919 on 127.0.0.1,
  DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod (read-side; NO seeds run),
  HOLO_ORIGIN_REQUEST_LOG=1 with VERIFY_ORIGIN_REQUEST_LOG interlocked to
  `.tmp/FIX-VERIFIER-MARKER/origin-request-log.jsonl`.
- **Isolation**: one fresh worker per case with `packages/web/.wrangler/state/v3/cache` purged
  (route contract `Cache-Control: public, max-age=60` on /d/:token + wrangler-local persisted
  CacheObject — see judgment.md); pid-ownership proof on both listeners before each case; full
  teardown after (ports released, verified).

## Per-case stacks (harvest of record)
| case | origin pid:port | worker pid:port | result |
|------|-----------------|-----------------|--------|
| minted-tokens | 22827:24919 | 23032:24917 | exit 0 PASS |
| never-minted | 23805:24919 | 24130:24917 | exit 1 (structural, supervisor-ruled) |
| traversal | 24706:24919 | 25274:24917 | exit 0 PASS |
| grammar-matrix | 26186:24919 | 26578:24917 | exit 0 PASS |

Canonical-corpus confirmation runs of the full four-case runner (`run-all-cases.sh`): 11:07:16Z
and 11:37:36Z — identical shape (3 PASS + never-minted structural), runner exit 0, teardown ports
released. Snapshots under `green-run/`.

## Accounting channel
Calibrated per case: channel A (origin request-log JSONL, interlocked path), every measured
window opened AFTER the health probes via a token outside each case's set
(`share-health-probe-x`; its 404 is no-store and never cached).
