# FIX-READ06-003-6 — verification record

All runs on this worktree (base cb3764844), real stack cold-booted by
`pnpm e2e:web` (built vinext Worker on 127.0.0.1:8788, real Hono origin on
127.0.0.1:4111 + wire capture, seeded real Postgres `holocron_nonprod`).
Runs invoked with the shell's ambient `DATABASE_URL` overridden to
`postgres://127.0.0.1:5432/holocron_nonprod` (the harness requires an
explicit allowlisted DATABASE_URL; the ambient cmux value names
`mortal_context` and is refused by the seed entrypoint, correctly).

## Run 1 — isolated under the full harness (`-- --grep=public-reader-server-only`)

`isolated-run.log`: main suite `passed=4 failed=0` — AC-1 + AC-4 in BOTH
projects green, `figure_count=5 loaded_image_count=5 page_errors=0`.
(The harness exit was 1 only because the extra `--grep` leaked into the
journey pass invocation and matched nothing — an artifact of the diagnostic
invocation, not of the suite. Not used as acceptance.)

Baseline established: the spec is green on this base when nothing contends.

## Run 2 — FULL managed harness, no extra args (AC-1 acceptance)

`full-run.log`: main suite `passed=177 failed=7 (1.2m)`, journey pass
`passed=1 failed=0` (j-cold-forward, 1.0m), corpus restored (documents=19,
document_assets=6).

### MY spec — green in BOTH projects, in its real scheduled position

```
✓ 123 [webkit]  e2e/public-reader-server-only.spec.ts:344 AC-1 … (4.0s)
✓ 148 [webkit]  e2e/public-reader-server-only.spec.ts:440 AC-4 … (1.9s)
✓  35 [chromium] e2e/public-reader-server-only.spec.ts:344 AC-1 … (1.1m)
✓ 184 [chromium] e2e/public-reader-server-only.spec.ts:440 AC-4 … (441ms)
```

Chromium AC-1 passed at 1.1m — the fix observed working under live
interference: the run's origin request log (`origin-request-log.jsonl`)
records two hero-asset 404 bursts exactly in AC-1's early slot —

- burst A: 15:23:03.945Z → 15:23:08.358Z (4.4s, 28 requests)
- burst B: 15:23:13.725Z → 15:23:25.184Z (11.5s, 22 requests)

— i.e. ~21s of consecutive sanctioned-window 404s on the hero image
(50 hero-path 404s total in the run). Under the old envelope the test died
at exactly 30.0s in both prior full runs; with the 120s budget + 100s heal
deadline it stalled, rode out the window convoy with stall-reload cycles,
and completed with every assertion intact. Pass artifacts:
`ac-1-js-disabled-artifact-{chromium,webkit}.json` — all five fates
`200 image/png`, `page_errors=0`, `console_errors=0`.

### The 7 residual failures — none in this lane's file

| Failure | Owner |
|---|---|
| og-card-variants :301 hero-stamp × chromium + webkit | FIX-READ06-003-4 (settle fix in review, not on this base) |
| withdrawn-edge-cache :237 × chromium + webkit | FIX-READ06-003-5 (pending) |
| opengraph-image-route :372 origin outage × chromium + webkit | outage leg — moved out of the in-harness suite by FIX-READ06-003-3, already landed on main AFTER this worktree's base (e2017631f) |
| circulating-links :82 webkit ("the first figure asset answers 200 … Received: 404") | the SAME hero-blob in-window 404 class documented in FIX-READ06-003-4's ROOT-CAUSE.md (its :272 observation); another reader of the shared first figure without window tolerance |

## Gates

- `pnpm typecheck` — exit 0.
- `biome check packages/web/e2e/public-reader-server-only.spec.ts` (package
  config) — exit 0. Note: `pnpm exec biome check` from the repo root reports
  a spurious "Lint: 2 errors" line followed by an npm resolution error; the
  direct binary run against the package-local biome.json is clean, and the
  same command on the untouched HEAD version behaves identically.
- Diff confined to `packages/web/e2e/public-reader-server-only.spec.ts`
  (+ this evidence directory). No assertion weakened, nothing skipped, no
  product source touched.
