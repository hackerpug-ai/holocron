# PLAT-005 — remediation cycle 2

Reviewer verdict (cycle 1): NEEDS_FIXES. Two findings remediated here:

1. **Out-of-scope files in `git diff main...285e1e40`** — `vitest.config.ts`
   (`+fileParallelism:false`) and `.npmrc` (`+reporter=silent`) were outside
   WRITE-ALLOWED and unexplained. **Fix:** reverted both to trunk state
   (`b66fe2a0`) in commit `fb25c754`. See `red/revert-scope-diff.txt`.
2. **TC-9 artifact recorded a 502 via curl-exit-0 harvest** — the artifact was
   a transport-exit harvest, not a real HTTP-status assertion. **Fix:**
   re-harvested with real HTTP status parsing. See `green/tc-9-output.txt`.

## What the re-run proved

- `typecheck` → exit 0 (unchanged by the revert).
- `lint` → exit 1, **4 errors + 589 warnings**, byte-identical to the cycle-1
  committed `lint-output.txt` (all in `packages/mobile/**` — untouched by this
  task or the revert). Pre-existing, not a regression.
- TC-1 … TC-7 → PASS (seed reports 18/3/17; three ordered `share-e2e` tokens;
  `share-e2e-long` carries title + `published_at`/`date` = 2026-03-12; body
  `t|0|14|t`; one citation row linked in the body; frozen comparator still
  NULL; two consecutive seeds CONVERGED).
- TC-8 → **FAILS without serialization** (see `green/tc-8-blocker.md`): the two
  pinned live files race the shared `holocron_nonprod` DB
  (`duplicate key value violates unique constraint "file_objects_pkey"`).
  Each file passes in isolation. Reported as a blocker with the precise infra
  ask (per-suite DB namespacing), not re-added global serialization.
- TC-9 → **PASS** — HTTP 200 through the built Worker for `/d/share-e2e-long`
  (origin JSON branch 200, negative control 404).

## Layout

- `red/revert-scope-diff.txt` — the pre-revert out-of-scope hunks + proof of revert.
- `green/` — typecheck, lint, TC-1…TC-9 outputs, TC-8 blocker + isolation controls.
- `logs/` — origin / worker build / worker runtime logs for the TC-9 run.
- `summary.json` — machine-readable cycle-2 result.

Ports used for TC-9 (defaults 4111/8788 in use by siblings): origin
`HOLO_PORT=4511`, worker `HOLO_WORKER_PORT=9088`, `.dev.vars`
`ORIGIN_BASE_URL=http://127.0.0.1:4511` (never-committed local file).
