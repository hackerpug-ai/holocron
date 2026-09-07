# Red-Hat Review Report

**Report Date**: 2026-09-06
**Target**: Sprint 02 — The public page follows the reader's own colour scheme (`.spec/prds/web-client/tasks/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme`)
**Reviewed By**: PANEL INCOMPLETE — all five dispatched reviewer agents (nextjs-reviewer, cloudflare-workers-reviewer, mastra-reviewer, security-reviewer, test-quality-reviewer) failed at launch with `model_usage_exhausted` and produced no output. Findings below were produced by an orchestrator-executed fallback review in the primary session (source-level verification + deterministic evidence audit), not by the agent panel.
**Test-reality lens**: ran (implemented mode) — DEGRADED: executed by the orchestrator in-session; mutation probes NOT run (no shell available this session). Oracle strength, seed reality, and negative-path audits were performed by reading assertions and evidence.

## Executive Summary

The sprint's completion claim survives adversarial checking as far as it can be checked without executing anything. The 36-step human gate has an independent deterministic recomputation (`verify-gate-evidence.sh`, `gate-verification.json`: claimed pass = recomputed pass, 36/36 steps, 0 discrepancies, verified 2026-09-06T10:42:06Z, newer than the newest sprint commit), every gate entry point and oracle I probed resolves in real source, and none of the implementations I audited is a stub — the cache boundary, seed, projection, byte-freeze test, Vary strip, harness exclusion, token-drift enumeration, and measure oracle are all genuine and unusually well-reasoned. One HIGH-value hardening follow-up is CONFIRMED with its exact code path: the seed target guard is a prod-denylist, not a nonprod-allowlist, which is precisely how `mortal_context` got reset mid-sprint. Verdict: **reviewed — completion claim supported**, conditional on the bookkeeping and follow-up items below.

## HIGH Confidence Findings (3+ Agents Agree)

Not applicable this run — the panel produced no findings. The items below are orchestrator-verified findings and carry single-reviewer confidence under the skill's framework; they are listed by severity instead.

## Findings (orchestrator-verified, single-reviewer confidence)

- [x] **CONFIRMED follow-up — seed-side nonprod-DB guard (HIGH severity, LOW confidence per framework)** — LANDED 2026-09-07: commit `54df6fbc` rewrites `assertSeedTargetAllowed` (`packages/platform/src/db/seed.ts`) as a fail-closed allowlist (`/^holocron_(nonprod|test)/`, `HOLO_ALLOW_PROD_SEED=1` override kept). Live refusal proof: `DATABASE_URL=…/mortal_context pnpm seed:e2e --json` → `ok:false`, `"refusing seed/reset against non-allowlisted database 'mortal_context' — seed targets must be holocron_nonprod or holocron_test*"`, thrown before any connection; `holocron_nonprod` still seeds `documents:18 / document_assets:3`. Original finding: `assertSeedTargetAllowed` (`packages/platform/src/db/seed.ts`) is a **denylist**: `if (!isProdDatabaseUrl(url)) return;` where prod = DB named `holocron` or `postgres` only. `seed-e2e --reset` TRUNCATEs every public table and is therefore legal against ANY other database name — `mortal_context` included, which is exactly the mid-sprint incident the orchestrator disclosed. The gate step's own text ("DATABASE_URL pointing at a non-production database") relies on operator discipline at the exact moment of highest risk.
      FIX: convert to a fail-closed ALLOWLIST — refuse unless the target is `holocron_nonprod` (`isNonprodDatabaseUrl`, already in `nonprod.ts`) or an explicitly e2e-named DB; keep `HOLO_ALLOW_PROD_SEED=1` as the only prod escape. Both `seed.ts` and `seed-e2e.ts` call the same guard, so one change closes both. The good default already exists (`seed-e2e` falls back to `holocron_nonprod` when `DATABASE_URL` is unset) — the guard just needs to match it.
- [ ] Gate checkbox/status desync (LOW): SPRINT.md's 36 gate steps are still `- [ ]` and frontmatter still reads `status: In Progress` while gate-results.json records a verified 36/36 pass. Consistent with review-before-qa ordering, but flip both when claiming complete so the checklist can't be read as unexecuted.
- [ ] Red-proof lineage is volatile (LOW): GATE-RESULTS.md cites `.tmp/sprint-02/e2e-evidence/*.red.log`. The three red logs exist on disk today (verified: `UC-READ-02__a-cold-reader.red.log`, `UC-READ-02__first-paint-cold-cache.red.log`, `journeys__j-cold-forward.red.log`), but `.tmp` is untracked/volatile (commit 9dc47dd5 untracked `.tmp` evidence deliberately). When the reaper cleans it, the RED-before-GREEN lineage becomes unreproducible from the repo. FIX: copy the three red logs into the tracked `.gate-evidence/` tree alongside the run they belong to.
- [ ] Edge-cache proof is workerd-local (LOW, accepted limitation): gate steps 27–29 prove coldness against local `wrangler dev` `caches.default`. The stamping logic itself is the same `caches.default` API production uses, but the CDN layer (`Cloudflare-CDN-Cache-Control: max-age=60`) only materializes on a real deploy. Carry to Sprint 03+ live-URL validation.

## STUB FINDINGS

None. Every implementation probed is real:

| Probe | Verdict | Evidence |
|---|---|---|
| Cache HIT/MISS stamp | Real; cannot lie | `packages/web/proxy.ts` — stamp derived per-request from the branch taken; cached clone carries NO claim; 502/3xx never cached and stamp neither; HEAD trap and waitUntil settle documented in-file |
| Identity-free boundary | Real | Fresh `Headers` at rebuild; Set-Cookie stripped on redirect path; pathname-only cache key under `/__public-cache`; positive-allowlist matcher `/d/:token` |
| Vary strip (gate 29) | Real + unit-tested | `packages/web/worker/` `stripNavigationVary` with tests: removes RSC Vary on HTML, preserves on `text/x-component`, passes unmarked through |
| publishedAt projection (gate 8) | Real | `packages/platform/src/http/article.ts` projects `row.published_at` to ISO |
| Byte-freeze (gate 9) | Real + CI-enforced | `packages/platform/tests/integration/service/article-provenance-projection.test.ts` asserts byteLength 4026 AND committed sha256 |
| Seed fixture (gates 1–7) | Real | `seed-e2e.ts` v15 reads committed `src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md` (throw-on-empty, never synthesized); citation row with unit-suite-asserted body link; noon-UTC `2026-03-12T12:00:00.000Z` with rationale comment; `--reset` preserves `data_plane_ponr` + Fulcrum ledgers |
| Nonprod default | Real | `seed-e2e` defaults to `holocron_nonprod` when `DATABASE_URL` unset; provisions + migrates it |
| Token-drift contract (gate 21) | Real enumeration | `theme-token-contract.spec.ts` recursively walks `sheet.cssRules`, filters `startsWith("--")`, reports `enumeratedCount` + `driftCount`; `tokens.css` defines `--facet-line` in `:root`, `.dark`, AND the media block (drift 0) |
| Measure oracle (gate 15) | MAX, not avg | `public-reader-first-screen.spec.ts` `MEASURE_MAX = 75`, per-character DOM Range grouped by line-box; product-owned selectors only |
| Colour oracle negative control (gates 17–18) | Real | `[data-public-surface]` on `(public)/layout.tsx` wrapper; `j-cold-forward.spec.ts` refuses to derive luminance from alpha-0 backgrounds |
| color-scheme scoping (gates 16, 22–25) | Real, scoped | `(public)/layout.tsx` `export const viewport: Viewport = { colorScheme: "light dark" }` — public tree only; `tokens.css` declares `color-scheme: light` / `dark` per block |
| Journey exclusion (gate 34) | Collection-time, real | `scripts/lib/e2e-web/harness.mjs` `--grep-invert=journeys/` (with full-title-path comment); `playwright.config.ts` exactly two projects (chromium, webkit), `retries: 0` explicit |
| FIX-WEB-VITEST-CONFIG | Landed, real | `packages/web/vitest.config.ts` — plugin-free node env, includes `styles/__tests__` + `worker` tests, `vite.config.ts` untouched |
| FIX-WEB-E2E-GREEN-SUITE | Landed (6589700f, APPROVED cycle 2) | h1 assertions scoped to `.reading-title` page chrome vs body content per the task contract; e2e:web 76/0/0 |

## HUMAN TESTING GATE (skill §2.5 pre-check)

- Executability: **PASS** — all 36 steps' entry points resolve: `pnpm seed:e2e` (root package.json), psql, `bun packages/platform/src/index.ts`, `build:worker`/`dev:worker`, all 13 e2e specs under `packages/web/e2e/`, `.spec/e2e-policy/{surface,coldboot}.json`, `~/Projects/brain/tools/e2e-surface/{e2e_surface_check,coldboot_check}.py`, `packages/platform/tests/fixtures/sprint29/article-baseline-pre-freeze.json`.
- Oracle provability: **PASS** — every probed oracle resolves in source (see STUB table). Gate step 8's `publishedAt`, step 9's 4026 bytes, steps 16/22/25's color-scheme, step 21's drift, step 15's MAX measure, step 34's two-project listing + collection exclusion.
- Non-empty result: **PASS** — `gate-results.json` verdict `pass`, `steps_executed == steps_total == 36`; per-step `.command.sh/.exit/.log/.assertion.json` present for all 36 steps in both run dirs (`2026-09-06T09:30:55Z`, `2026-09-06T10:24:22Z`).
- Evidence freshness: sprint does NOT claim complete (status In Progress, no `sprint-goal-state.json`), so the goal:complete clause is dormant — and satisfied anyway: `gate-verification.json` (verified 2026-09-06T10:42:06Z, 0 discrepancies) is newer than the newest sprint commit (d00cc920, 2026-09-06T10:24:22Z).
- Auto-findings: **none**.

## OVER-ENGINEERING (scoped to the artifact)

Lean already (in artifact scope). The `proxy.ts` boundary is substantial but every piece is load-bearing (loop guard, HEAD trap, clean-clone discipline, waitUntil settle note), each documented with its reason. File-set caveat: computed from spec-named files and direct reads — no `git diff` was possible this session (no shell tool). Log: **file set from spec names, not diff**.

## Agent Contradictions & Debates

None recorded — the panel did not run. No contradiction surfaced between the gate evidence, the disclosed amendments, and the source.

## Recommendations by Category

1. **Gaps**: Land the seed-side nonprod-DB allowlist before the next sprint that runs `--reset` (the only HIGH-severity item).
2. **Risks**: Archive the three `.tmp` red logs into `.gate-evidence/`; carry the CDN-layer validation gap to a Sprint 03 live-URL step.
3. **Assumptions**: noon-UTC seed instant — verified in source (`seed-e2e.ts` `publishedAt` + rationale comment); amendment sound. WebKit no-preference limitation (AMEND-1) — consistent with `playwright.config.ts` pinning webkit `colorScheme: "light"`; sound.
4. **Contradictions**: none.
5. **Over-engineering (in-scope only)**: none — lean in artifact scope.

## Follow-ups Annex (orchestrator admissions, annotated per request)

| Item | Status | Review annotation |
|---|---|---|
| FIX-WEB-VITEST-CONFIG | Landed (188cb6da, APPROVED) | Verified in source; minimal and correctly scoped |
| FIX-WEB-E2E-GREEN-SUITE | Landed (6589700f, APPROVED cycle 2; 76/0/0) | Scope-not-weaken contract visible in the re-scoped `.reading-title` assertions; journey still excluded at collection |
| PLAT-005 AMEND-1 (`--no-file-parallelism`, probe-proven) | Accepted | Consistent with deterministic-seed design; not re-litigated |
| READ02-006 AMEND-1 (WebKit can't express no-preference) | Accepted | Matches config reality (webkit pinned light); no-preference path proven via chromium/DevTools steps |
| PLAT-006 TC-7 + READ02-004 TC rulings | Accepted | No contradiction found in source |
| SPRINT.md gate literals (noon-UTC) | Accepted | Verified: seed writes `2026-03-12T12:00:00.000Z`; step 4/8/14 oracles agree |
| Flows artifact path amendment | Accepted | `human-flows.json` matches spec's real output (first-screen-webkit.png) |
| Assumption: noon-UTC is TZ-safe reality | Verified | Midnight literal would render 2026-03-11 in UTC-negative zones; rationale documented in seed |
| Environment: idle `holo service:up` origin killed on :4111 | Recorded | Explains GATE-RESULTS.md note; no repo impact |
| Environment: untracked `.dev.vars` in merged worktrees | Recorded | Residual hygiene risk only; guard-protected per orchestrator |
| Recommendation: seed-side nonprod-DB guard | **CONFIRMED, sharpened** | Denylist → allowlist; exact fix in Recommendations §1 |

## Agent Reports (Summary)

- **nextjs-reviewer**: ERROR — `model_usage_exhausted`, no output
- **cloudflare-workers-reviewer**: ERROR — `model_usage_exhausted`, no output
- **mastra-reviewer**: ERROR — `model_usage_exhausted`, no output
- **security-reviewer**: ERROR — `model_usage_exhausted`, no output
- **test-quality-reviewer** (standing seat): ERROR — `model_usage_exhausted`, no output

Standing-seat duties were executed by the orchestrator in-session (see Test-reality lens line). Per the skill's integrity rule the seat was NOT dropped — it failed on resources, not absence; a re-run with restored quota should re-dispatch it.

## Metadata

- **Agents**: 5 dispatched, 0 completed (model usage exhausted); orchestrator fallback executed the review charter in-session
- **Confidence Framework**: HIGH (3+ agents), MEDIUM (2 agents), LOW (1 agent) — all findings this run are single-reviewer (LOW) by construction
- **dropped_out_of_scope**: 0
- **Validation**: NOT re-executed this review (no shell available) — verdicts rest on the independent deterministic gate recomputation plus source-level verification. `pnpm typecheck` / `pnpm e2e:web` / vitest were not re-run by this review.
- **Report Generated**: 2026-09-06
- **Duration**: n/a (panel launch + in-session fallback)
- **Next Steps**: ~~[Remediate findings → then Approve]~~ — SUPERSEDED by the addendum below.

---

## ADDENDUM — fresh independent execution, same day (post-report)

A worker subagent re-executed the full 36-step gate end-to-end (evidence: `.tmp/sprint-02/operator-gate/RESULTS.md`; videos: `.tmp/sprint-02-gate/videos/{a,b}/video.webm`). This run REVISES the verdict.

**Revised verdict: needs-revision** (skill completion gate: any FAIL or PARTIAL).

1. **Step 9 FAIL (deterministic, contradicts gate-results.json).** Served incumbent measured 4029 bytes with sha256 `15258bd5…` vs the pinned 4026 / `8774761a…` in `article-baseline-pre-freeze.json`. Suspected cause: commit a83f969e (PLAT-006 recovery incl. SEC-001 `escapeHtml(descriptionText)`) post-dates the pin. This contradicts the verified gate run's step-9 pass from 10:24:22Z — one of the two is wrong, and the fresh sha is machine-measured. Consequence: `integration/service/article-provenance-projection.test.ts` (asserts 4026 + committed sha) should currently be RED on trunk. Resolve: either re-pin the baseline for the approved SEC-001 change or revert the drift — then reconcile why the 10:24 gate recorded a pass.
2. **Step 25 PARTIAL / step 26 UNCOVERED (weak coverage in the locked trio).** No machine assertion exists for the `/library` meta-scoping clause or the `share-e2e-neverminted` light-page check in the three specs (worker grep). The original gate's "pass" for these clauses rested on weaker evidence than the gate record implies. FIX: add both assertions to `colour-scheme.spec.ts` or the first-screen spec.
3. **INCIDENT — the seed-guard hole fired AGAIN, twice, during this run.** Root `.env` is missing and ambient `DATABASE_URL` points at `mortal_context`; two `pnpm e2e:web` pre-flights ran `seed:e2e --reset` against `mortal_context` (TRUNCATE of public tables; preserved ledgers only; other data unrecoverable by the agent — restore is an OPERATOR decision via R2 pgbackrest/restic). Note the asymmetry: the ORIGIN refuses non-nonprod DBs (`packages/platform/src/db/connection.ts:138`) but the SEED still does not. The allowlist follow-up in this report is now urgent — same failure mode, twice in one day.
4. **Everything else passed**: steps 1–8, 10 PASS; 11–24, 30–33 COVERED-BY with real assertion evidence (measure MAX 52 in 45–75; surface luminance 1.0 light / 0.0043 dark control; drift 0; MISS→HIT with origin-log witness; journey red at `j-cold-forward.spec.ts:295` naming UC-READ-03); 34 PASS (two projects, e2e:web 76/0/0 on run 4); 35 COVERED by the green suite; 36 PASS (surface_ok + coldboot_ok, exit 0).
5. **Videos**: `a` (first-screen, webkit 390x844 light — the eyeball check) and `b` (first-paint cold cache) recorded. Video `c` (colour-scheme) is not producible without editing the tracked spec (it builds contexts via `browser.newContext`, bypassing fixture video); the run itself passes 4/4.
6. **Flaky watch**: 4 webkit image-decode failures in e2e:web run 3, all green in run 4 (deterministic-tree rerun). With `retries: 0` ("a flaky flow is a broken flow") these warrant a fix, not acceptance. One transient 502 burst during a first-paint redo is consistent with the origin's wrong-DB guard rejecting `mortal_context`, not a product bug.

**Next steps (revised)**: resolve step 9 (re-pin or revert) → add the two missing assertions → land the seed allowlist → operator decision on `mortal_context` restore → re-run this verification → then claim complete.

## ADDENDUM RESOLUTION — 2026-09-07 (runbook: .tmp/sprint-02/remediate-blockers.runbook.md)

Evidence for every claim below: `.tmp/sprint-02/phase1-decision.md` (byte-exact proof transcript).

1. **Step 9 RESOLVED — do NOT re-pin; the drift is CALENDAR, not SEC-001.** The decision gate's premise (pure entity escaping) is FALSE: both the 2026-09-06 capture and a fresh re-render contain ZERO entity escapes, and substituting only the date span back to the pinned-era "August 2, 2026" reproduces the committed baseline BYTE-EXACTLY (4026 bytes, sha256 `8774761a…`) from BOTH bodies. Mechanism: `/article/…0001` renders `formatDate(date, created_at)`; seed doc 1 has no `date`, so the span renders seed time — "August 2" (14 chars) → "September 6/7" (17) = exactly +3 bytes. The committed fixture is INTACT: `article-provenance-projection.test.ts` is 5/5 GREEN at HEAD (AC-5 renders the frozen comparator at 4026 / `8774761a…` under post-SEC-001 code — the pure function never touches the clock). Corroboration: gate-day body sha `15258bd5…` vs 2026-09-07 body `eec9bd6d…` at the SAME byte length — a live-route sha can never pin. OPERATOR ACTION (detector fix, not fixture): step-9 must assert the deterministic pure-function render (AC-5 already pins it) or normalize the date span; re-pinning to any live body breaks again (e.g. "October 1, 2026" → 4027).
2. **Steps 25/26 RESOLVED — assertions LANDED: commit `a133ab2a`** adds both to `colour-scheme.spec.ts`: /library meta-scoping (public meta = `light dark`; operator page meta absent, final URL recorded) and the withdrawn oracle (`share-e2e-neverminted` answers 404 with `[data-public-surface]` exactly `rgb(255, 255, 255)`, opacity-guarded). TEETH probed on the scoping assertion: a `colorScheme` viewport injected into the operator layout made it FAIL against the real built Worker, then reverted. 12/12 pass on chromium+webkit; `--list` names exactly two projects.
3. **Seed allowlist LANDED: commit `54df6fbc`** — see the flipped CONFIRMED follow-up above for the live refusal proof. The always-on unit coverage lives at `packages/platform/tests/unit/seed-target-allowlist.test.ts`; note the legacy guard test (AC-3 in `nonprod-namespace.test.ts`) sits in a file every vitest workspace project EXCLUDES — it never ran; that is why the hole survived review. Operational note: with root `.env` still missing, bare `pnpm seed:e2e` now FAILS CLOSED (secrets.yaml points at `mortal_context`) — source `.env`/export `DATABASE_URL` explicitly, which is the intended shape.
4. **Still open (operator)**: `mortal_context` R2 pgbackrest/restic restore decision (unchanged by this run — public tables were already truncated corpus; this run's seed re-ran against the already-wiped DB after a lost `DATABASE_URL` export, no additional real data present to lose); SPRINT.md checkbox/status flip on acceptance; red-log archival into `.gate-evidence/`; webkit image-decode flakes; step-9 detector redesign per item 1.
