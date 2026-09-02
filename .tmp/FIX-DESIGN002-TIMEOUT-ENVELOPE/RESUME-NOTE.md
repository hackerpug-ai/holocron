# RESUME NOTE — FIX-DESIGN002-TIMEOUT-ENVELOPE REQ-2 re-gate (for REGATE-R5)

## State at handoff (2026-09-02T08:18Z)

- Budget fix COMMITTED at `413d2888` (packages/web/e2e/figure-treatment.spec.ts
  only): AC-3 `test.setTimeout(45_000)` headroom citing REGATE-R4 + opt-in
  `skipTrailingSettle` trim of the two fixed 250ms post-scroll sleeps.
  Assertions byte-identical; unavailable-state poll predicate and its 20s
  budget untouched; suite-wide per-test timeout and worker defaults untouched.
- REQ-1 verified PASS (`.tmp/FIX-DESIGN002-TIMEOUT-ENVELOPE/req-1-output.txt`,
  harvest-stamped): diff vs main touches exactly one source file; removed
  lines are exactly the helper signature, the gated fixed sleep, and the two
  plain call sites; added lines assertion-free; poll budget line exactly once.
- REQ-2 (two consecutive turnkey green runs) DEFERRED-EXTERNAL: the operator's
  machine entered a ~2h+ disk/CPU I/O storm (root-run Backblaze `bztransmit`
  completesync since ~06:15Z, disk0 at 231.79 MB/s at peak, load spikes 39,
  psql count-query canary up to 7.7s) that outlasted the supervisor's
  60-minute bounded waiter (07:20-08:18Z, full timeline in `io-storm-log.txt`).
- STRONGEST GREEN PROOF the fix works when quiet: pair attempt 2, run 1 —
  FULL GREEN 56/0/0, exit 0, at 06:32:43-06:34:40Z with the fix in place
  (`failed-pair-2-partial/run-1.log`; extraction in `REQ-2-green.txt`).
  DESIGN-002 AC-3 passed in EVERY suite attempt across all four pairs
  (chromium + webkit) after the fix — the 30.1s timeout signature never
  recurred once the 45s headroom existed.

## How to re-run the pair (REGATE-R5)

1. `cd` to this worktree (branch
   `kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/FIX-DESIGN002-TIMEOUT-ENVELOPE`,
   HEAD includes 413d2888 + the evidence commit).
2. Confirm a TRUE quiet window with the multi-signal canary (CPU load alone
   lies — it showed 8.49 during a 231MB/s disk storm):
   - `pgrep -x bztransmit` empty (or whatever heavy backup/index job is active),
   - 1-min load < 12,
   - DB canary < 150ms:
     `time psql postgres://127.0.0.1:5432/holocron_nonprod --tuples-only --no-align -c "SELECT count(*) FROM documents;"`
   - Sanity reference: on a quiet machine the harness seed gate prints
     2-5s (R4: 3.0s/4.0s). If the seed gate prints >10s, the machine is NOT
     quiet — abort the attempt and re-canary; do not burn the pair.
3. Fire back-to-back (gap <120s is checked):
   `bash .tmp/FIX-DESIGN002-TIMEOUT-ENVELOPE/run-one.sh 1 && bash .tmp/FIX-DESIGN002-TIMEOUT-ENVELOPE/run-one.sh 2`
   (next free run-N numbering; the script refuses to overwrite existing
   evidence and already carries the sanctioned env:
   `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`,
   `E2E_BASE_URL=http://127.0.0.1:24731`, `E2E_ORIGIN_URL=http://127.0.0.1:14151`,
   `E2E_BLOB_ROOT=$PWD/.tmp/holocron-blobs` — the packet's REQ-2 verify line).
4. Expect: both runs exit 0, `playwright summary passed=56 failed=0 skipped=0`.
5. After the pair: `git restore -- .tmp/WEB-010/artifacts/` (the suite
   rewrites those TRACKED fixture artifacts; restore keeps the branch
   evidence-scoped), then re-run
   `node .tmp/FIX-DESIGN002-TIMEOUT-ENVELOPE/verify-req2-two-green-runs.mjs`
   (PASS = the deferred REQ-2 is satisfied by reference), then harvest again
   with TASK_ID=FIX-DESIGN002-TIMEOUT-ENVELOPE.

## Known environment hazards (pre-existing, out of this task's scope)

- `public-asset-route.spec.ts` REPO_ROOT overshoot (4 levels from `e2e/`)
  breaks WEB-006 in worktrees WITHOUT `E2E_BLOB_ROOT` — see
  `pre-existing-issues.md`. The env override above is the sanctioned remedy
  (identical to REGATE-R3/R4 and FIX-E2E-MUTEX greens).
- One wrangler 4.127.1 ProxyWorker "Network connection lost" infra flake
  observed once (first pair, run-2) — see `pre-existing-issues.md`.
