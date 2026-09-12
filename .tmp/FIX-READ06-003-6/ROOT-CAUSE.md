# FIX-READ06-003-6 — root cause: public-reader-server-only AC-1 30s timeout

## Failure signature (two independent full-harness runs, FIX-READ06-003-4 lane)

```
✘ [chromium] › e2e/public-reader-server-only.spec.ts:338:3 › AC-1 … (30.0s)
  Test timeout of 30000ms exceeded.
  Error: page.waitForTimeout: Test ended.
    at waitForAllFiguresLoaded (…/public-reader-server-only.spec.ts:305:16)
    at …/public-reader-server-only.spec.ts:383:30
```

- Red run (`cycle-1/red/harness-run-1.log`): chromium AC-1 killed at 30.0s;
  webkit AC-1 PASSED at 7.0s; AC-4 passed in both projects (1.9-2.3s).
- Green run (`cycle-1/green/harness-run-2.log`): identical envelope —
  chromium AC-1 killed at exactly 30.0s; webkit AC-1 PASSED at 7.1s.
- The same runs recorded 4 live hero-asset 404 bursts on the origin request
  log (4.7s / 0.0s / 1.0s / 12.9s, 46 requests) — the sanctioned
  blob-mutation windows (FIX-READ06-003-4's `ROOT-CAUSE.md`).
- Not in READ06-003's original 13-failure inventory → interference that
  emerged with suite scheduling, not a product regression. Worker/origin/DB
  are healthy: the webkit copy of the SAME test, same Worker, same five
  images, passed both times.

## Mechanism (chain, each link verified on the real stack)

1. AC-1 opens `/d/share-e2e-figures` with JavaScript DISABLED and polls
   `waitForAllFiguresLoaded` until all five reading-column figure images
   have REAL 200 `image/*` wire fates. With no page script, the browser
   never re-requests a broken image — the test's own stall-reload path
   (`page.reload` + `scrollThroughDocument`, ~2.5-3.5s per cycle) is the
   only recovery.
2. The five images include the shared first figure
   `00000000-0000-77cf-a990-297acca9f8ce` (the hero). `figure-treatment.spec.ts`
   DESIGN-002 AC-3 — "the suite's longest chromium section" per its own
   `FIX-DESIGN002-TIMEOUT-ENVELOPE` comment — PHYSICALLY RENAMES that blob
   under the cross-project blob mutex for a measured 20-31s (page open +
   double scroll + reload + a 20s broken-state poll all inside the window);
   the origin answers 404 for the hero asset for the whole window
   (`hono-app.ts`: `!blobStore.exists(...)`), and the asset-route cache is
   rewarm-fixed only in the window's in-mutex finally.
3. AC-1's chromium copy schedules EARLY (worker test index ~33 in both
   runs) — concurrently with those window-driving chromium sections.
   Its webkit copy schedules much later (index ~122) — after the convoy —
   which is exactly why webkit passed at ~7s both times while chromium
   died at exactly 30.0s both times.
4. While a window overlaps the poll, the loaded count cannot reach 5 until
   the window closes, its finally rewarm lands, and one more reload cycle
   completes. DESIGN-002 AC-3's window alone is documented at 20-31s —
   longer than (or cutting into) AC-1's entire default 30s per-test budget.
   The helper's internal heal deadline was ALSO 30s — equal to the whole
   test budget — so the loop could never outlive even a modest stall.
5. Ruled out: the origin-outage leg never stops the origin in-suite (it is
   fail-closed and THROWS when the origin is healthy — observed in both
   runs — so the origin never flapped mid-run), and `applyFiguresFixture`
   only upserts idempotent rows (its advisory-locked writes never touch the
   blob or the body).

## Fix (in-file, assertion strength unchanged)

`packages/web/e2e/public-reader-server-only.spec.ts` only:

- AC-1 declares `test.setTimeout(120_000)` — the suite's blessed envelope
  for exactly this transient class (DESIGN-002 AC-3's
  `FIX-DESIGN002-TIMEOUT-ENVELOPE` precedent, and FIX-READ06-003-4's
  hero-stamp settle uses the same 120s budget for the same windows).
- `waitForAllFiguresLoaded` heal deadline 30s → 100s — strictly INSIDE the
  test budget, so recovery now has room to ride out a full window plus one
  reload cycle, and a permanent image loss still exits the loop and fails
  on the real wire count with full artifacts (never the Playwright cliff).

Every assertion (figure_count=5, all five 200 image/* wire fates, zero page
errors, zero console errors) is unchanged. Nothing skipped, nothing weakened.

## Verification (this worktree)

See `verification.md` for the isolated + full `pnpm e2e:web` runs.
