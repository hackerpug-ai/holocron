# Red-Hat Review Report

**Report Date**: 2026-09-02T21:21:23Z
**Target**: Sprint 01 — A shared document renders every figure it carries (`.spec/prds/web-client/tasks/sprint-01-a-shared-document-renders-every-figure-it-carries/`)
**Reviewed By**: nextjs-reviewer, cloudflare-workers-reviewer, mastra-reviewer, betterauth-reviewer, shadcn-ai-elements-reviewer, security-reviewer, test-quality-reviewer
**Test-reality lens**: ran (implemented mode — oracle-strength mutation probes, seed/fixture reality, negative-path coverage)

## Executive Summary

The 17/17 implementation claim is **substantively honest**: seven adversarial reviewers found **zero Category 1–4 stubs** across the entire sprint diff, and the platform reviewer independently re-ran the live stack (real origin :4111, real Postgres, real PNG blobs, live psql) and reproduced gate steps 2–8, 19, and 31 exactly as documented. The Worker, the validator lift, the asset route, the sanitiser, the named-track grid, and the security boundary are all real-fat code. **However, the sprint is not done**: three human-gate steps (25, 26, 27) have broken, vacuous, or misdirected oracles that would pass on a real regression; the content negotiation has a live-confirmed RFC 9110 specificity bug; the UI-003 guard and all negative controls are wired to nothing; and five ACs landed PARTIAL. Verdict: **needs-revision** — then the human testing gate (`/kb-run-human-tests`) still has to run, since no `gate-results.json` exists.

## HIGH Confidence Findings (3+ Agents Agree)

- [ ] **Finding 1 — Gate step 26 is unexecutable and its oracle does not resolve.** `pnpm --filter @holocron/web test -- document-body-golden` fails: `packages/web/package.json` defines **no `test` script** (confirmed independently by orchestrator + 2 agents). The golden corpus is a *Playwright* spec, so even adding a vitest passthrough would be wrong twice over. And the step's stated oracle — "snapshot shows the sanitiser preserved `width`, `height` and `title` on every img" — is false against the actual golden file (`e2e/golden/document-body/share-e2e-figures.html` contains none of those attributes). Severity: **High**. Agents: orchestrator gate-pre-check, nextjs-reviewer, test-quality-reviewer.
      FIX: re-point step 26 at `pnpm e2e:web -- --grep document-body-golden` (or a dedicated `test:golden` script running Playwright) and rewrite the oracle to what the golden corpus actually pins (caption presence, sanitised attrs actually emitted).
- [ ] **Finding 2 — Gate step 25's oracle is a tautology (passes on a real regression).** Executed for ground truth by two agents: `grep -rL 'error.tsx' <(grep -rl 'use client' 'packages/web/app/(public)')` prints nothing, exit 0 — but for the wrong reason: the process substitution feeds the outer grep a single stream whose text always contains the literal `error.tsx`, so it can **never** emit output. The inner `grep -rl 'use client'` also over-matches prose (comments in `not-found.tsx:6`, `Figure.tsx:30/38`, `HeadingAnchor.tsx:16/18` mention `"use client"` in prose). A new `"use client"` file in the public tree would still print nothing. The real guard — `verify-public-tree.mjs`, a genuine directive-prologue parser that ignores comments — supersedes it. Severity: **High**. Agents: orchestrator gate-pre-check, nextjs-reviewer, shadcn-ai-elements-reviewer, betterauth-reviewer, test-quality-reviewer.
      FIX: rewrite step 25 to `pnpm --filter @holocron/web verify:public-tree`.
- [ ] **Finding 3 — Gate step 27 audits the wrong directories (vacuous w.r.t. the served bundle).** The step greps `packages/web/.next/static` (directory does not exist; error suppressed by `2>/dev/null`) and `packages/web/.vinext` (holds only `fonts/`), but the bundle that actually ships is **`dist/client`** (`wrangler.jsonc:14` `assets.directory` — confirmed: `dist/client/_next/`, `_headers`, client manifest present). A `CF_ACCESS_CLIENT_*` leak into the served bytes passes undetected. The verifier's own `caseClientBundlePurity` scans `dist/client` correctly — the gate step just doesn't. Severity: **High**. Agents: orchestrator gate-pre-check, cloudflare-workers-reviewer, betterauth-reviewer.
      FIX: re-point step 27 at `packages/web/dist/client` (or simply run `verify-origin-boundary.mjs caseClientBundlePurity`, which already does this with a canary-calibrated scanner).
- [ ] **Finding 4 — `origin.ts` is dead code with a false contract comment, and the verified boundary ≠ the production boundary.** `lib/public-reader/origin.ts:39 fetchPublicDocument` has zero production importers; `page.tsx:66` and `assets/[id]/route.ts:98` each inline their own validate-then-fetch (three boundary copies, differing in Accept handling). `verify-origin-boundary.mjs` proves the *harness* path (`fetchPublicDocument` → `originUnavailableResponse`), not the path the page actually runs (throw → `error.tsx` → worker marker sniff → 502). The "single origin client — every privileged hop crosses this module" docstring is false. No current hole (the secret-header logic IS shared via `getOriginAccessHeaders`), but a tested-but-unshipped boundary plus 3-way drift risk. Severity: **Medium**. Agents: nextjs-reviewer, betterauth-reviewer, security-reviewer.
      FIX: either make `page.tsx`/`route.ts` call a JSON-accepting `fetchPublicDocument` and delete the inline copies, or delete `origin.ts` and re-point the verifier at the real page/route path.
- [ ] **Finding 5 — Vary posture unreconciled across four artifacts.** SEC-001 AC-4 says "no Vary"; its verifier relaxes to "no *identity-bearing* Vary" (disclosed); `worker/index.ts` FIX-VARY-MASKING claims the strip makes Vary zero; observed green evidence shows Vary present. Either the strip is ineffective at the observed surface or the evidence is stale — nobody reconciled it, and gate step 23's "prints 0" oracle is at risk of failing (or passing on weakened evidence) at the human gate. Severity: **Medium**. Agents: security-reviewer, cloudflare-workers-reviewer, nextjs-reviewer.
      FIX: re-run the hostile-boundary verifier at HEAD, and make AC-4 / verifier / step 23 agree on one posture.

## MEDIUM Confidence Findings (2 Agents Agree)

- [ ] **Guard + negative controls wired to nothing.** `verify:public-tree` (and its 5 sibling `verify-*.mjs` guards) is defined in `package.json:15` but invoked by no CI workflow, no lefthook, no harness step; `e2e-web.yml` runs only `pnpm e2e:web`; the harness never calls the negative-target/origin/lifecycle scripts. UI-003's spec comment "the verify chain runs both halves" is false — no chain exists. The task's headline objective ("a future import cannot silently hydrate") holds only if a human remembers to run the guard. Agents: shadcn-ai-elements-reviewer (exhaustive grep), test-quality-reviewer.
- [ ] **Document-route cache headers have no automated oracle.** All cache-header specs assert the *asset route*; nothing automated pins `proxy.ts`'s document-route `cache-control`/`cloudflare-cdn-cache-control` pair (gate steps 21/22 are manual DevTools). A regression that drops the header at the document route ships green. Agents: test-quality-reviewer, cloudflare-workers-reviewer (its `checkPublicCachePair` verifier exists but is one of the unwired scripts).
- [ ] **Traversal-404 attribution is not test-proven.** The guarantee (zero origin requests; grammar whitelist admits no `.`/`/`/`%` pre-decode) is real in `share-token.ts`, but no spec fetches `/d/..%2F..%2F` — steps 29/30 are manual, and the manual 404 check cannot distinguish validator rejection from router-normalization accident. Agents: security-reviewer, test-quality-reviewer.
- [ ] **Popover composition (step 24's `10`) is unasserted.** `popoverCloneImgCount` is computed and only `console.log`ged; no spec pins total=10. A regression that drops the popover clone `<img>` survives green. Agents: test-quality-reviewer, shadcn-ai-elements-reviewer (corroborating the composition exists server-side).
- [ ] **No RED evidence in trunk; post-completion fixes under "Completed" tasks.** RED artifacts live only in worktree `.tmp/` paths; PLAT-002 originally shipped broken `assets/assets/<id>` srcs (404 on all 3 local figures) and was fixed *after* the ✅ mark; PLAT-001/002/003 landed as single GREEN commits. Agents: mastra-reviewer, shadcn-ai-elements-reviewer.
- [ ] **`server-only` build-time enforcement is unverified.** `env.server.ts:1` marker import is the real fence only if vinext respects it at build; the verifier itself aliases `server-only → empty.js` in its harness, and no gate proves a client import fails the build. Agents: betterauth-reviewer (primary), shadcn-ai-elements-reviewer (adjacent transitive-analysis gap in the guard: directive-scan only, no import-graph).

## LOW Confidence Findings (Single Agent)

- [ ] **RFC 9110 §12.5.1 specificity violation in content negotiation — LIVE-CONFIRMED.** `Accept: application/json, text/*` returns **HTML** (reproduced against the live origin). `acceptQuality` takes max-q across matched ranges instead of preferring the more specific type at equal q. A real JSON client with a wildcard fallback gets the wrong representation. Single agent, but live-reproduced evidence — treat as a correctness block, not taste. Agent: mastra-reviewer.
- [ ] **WEB-004 AC-2 PARTIAL: `publisher: "Holocron"` is a fabricated default** (`page.tsx:99`); the AC's `must_observe publisher === origin.publisher` is unsatisfiable (`OriginArticle` has no publisher field) and the test bakes in the same hardcoded value (circular oracle). Agent: nextjs-reviewer.
- [ ] **WEB-005 AC-1 PARTIAL: semantic drift** — "preserves `title`/`width`/`height`" delivered as caption + intrinsic dimensions, not img attributes (golden file carries none). Honest, but the AC text and step-26 oracle as written cannot pass. Agent: nextjs-reviewer.
- [ ] **PLAT-003 contract contradiction:** "HTML branch byte-for-byte untouched" is false as a universal claim — SEC-001's in-sprint escaping rewrite (`article.ts:93,522-537`) changes output for any content with `<>&`; the golden pins only HTML-significant-free content. Deliberate security fix, unreconciled with the AC text. Agent: mastra-reviewer.
- [ ] **PLAT-002 AC-2 contract drift:** "plain has image-marker count 0" silently became 1 (hostile-corpus rescope); the run-book was GATE-FIX'd (`8e3ed569`) but the task file's Done-when was never amended. Agent: mastra-reviewer.
- [ ] **`PLATFORM_IT` skip-gate:** live platform suites gate on `const itLive = PLATFORM_IT ? it : it.skip` — without the env var they report green while running zero tests. Agent: mastra-reviewer.
- [ ] **Cache key ignores Accept/Accept-Language** (`proxy.ts:95-99` forwards them into the fill render but `cacheKeyRequest` keys on pathname) — first-hit variant pins content for later Accepts. Benign for markdown today. Agents: cloudflare-workers-reviewer, security-reviewer (LOW).
- [ ] **WEB-001 AC-3 PARTIAL: static-404 rests on unverified vinext behavior** — `not_found_handling:"none"` + vinext handler is asserted by comments and the verifier, not proven by any code in the diff. Agent: cloudflare-workers-reviewer.
- [ ] **Proxy matcher placeholder pass-through** (`/`, `/chats/:path*`, `/library/:path*` enter and pass ungated) — admitted debt pending BetterAuth. Agent: cloudflare-workers-reviewer.
- [ ] **Seed version drift:** `E2E_SEED_VERSION = 13` vs header comment describing v14. Agent: mastra-reviewer.
- [ ] **Test-fixture complexity debt** (blob-mutex, byte-exact restore contracts) — defensive against real races; keep. Agent: nextjs-reviewer.

## OVER-ENGINEERING (scoped to the artifact)

- `packages/web/lib/public-reader/origin.ts` (whole file): **delete** — dead on arrival in this same sprint; zero production importers; docstring claims a contract production code doesn't use. Severity: MEDIUM | Agents: nextjs-reviewer, betterauth-reviewer, security-reviewer.
  FIX: consolidate the three fetch sites through it (JSON-accepting) and re-point the verifier, or delete it and test the real path.
- `packages/web/proxy.ts:100-104`: **debt/yagni** — `/`, `/chats/:path*`, `/library/:path*` matcher entries pass through with no gate today. Severity: LOW | Agents: cloudflare-workers-reviewer.
  FIX: drop until BetterAuth lands, or comment-bound the TODO. Never cut the `/d/:token` allowlist entry.
- `worker/document-response.ts:136-142`: **yagni** — `stripNavigationVary` exported "for focused tests", one call site. Severity: LOW | Agent: cloudflare-workers-reviewer.
- Step 25's inline grep: superseded (rewrite, don't delete — gate steps are never-cut). Cosmetic duplicate output lines in `verify-public-tree.mjs:184,190`: LOW debt. Agents: shadcn-ai-elements-reviewer.

Everything else in scope: **Lean already.** dropped_out_of_scope: 0 (no out-of-scope over-engineering findings were emitted).

## Agent Contradictions & Debates

| Topic | Agent A | Agent B | Assessment |
|-------|---------|---------|------------|
| Step 25 output | Orchestrator pre-check predicted it prints `not-found.tsx` | nextjs/shadcn/testquality executed it: prints **nothing** (process-substitution semantics) | Resolved: the oracle is worse than predicted — a tautology. Finding stands, stronger. |
| Transitive `Badge` client-JS risk | betterauth-reviewer: `ui/badge → @base-ui/react` hooks, unverified, needs build check | shadcn-reviewer: traced it — no directive, no shipped client runtime today; only `button` carries one and is reachable solely via the allowed `error.tsx` | Resolved: clean today; residual risk is the guard's no-import-graph gap, already captured under MEDIUM findings. |
| Vary: present or stripped? | security-reviewer: green evidence shows Vary present (verifier relaxes AC-4) | cloudflare-reviewer: FIX-VARY-MASKING strips Vary in `worker/index.ts` (post-SEC-001 commit) | **Unreconciled** — kept as HIGH Finding 5; re-run at HEAD required. |
| `origin.ts` | nextjs: dead + misleading | betterauth/security: same finding, adds equivalence gap | Consolidated (Finding 4). |

## Recommendations by Category

1. **Gaps (blocking)**: Fix the three broken gate-step oracles (25 → `verify:public-tree`; 26 → Playwright grep + honest oracle; 27 → `dist/client`). Wire `verify:public-tree` + the negative-control scripts into `pnpm e2e:web` or CI so the guards can actually regress-guard.
2. **Risks (blocking)**: Fix the q-value specificity bug (or document the lenient grammar + amend PLAT-003's AC); reconcile the Vary posture across AC-4/verifier/worker/step 23.
3. **Assumptions**: Amend WEB-004 AC-2 (publisher), WEB-005 AC-1 (attribute wording), PLAT-002 AC-2 (plain-marker count) to match delivered reality — or deliver the literal AC. Prove `server-only` build enforcement once with a canary build.
4. **Contradictions**: Re-run SEC-001's verifier at HEAD and reconcile the Vary story; reconcile "HTML untouched" vs the SEC-001 escaping rewrite in the task text.
5. **Over-engineering (in-scope only)**: Consolidate or delete `origin.ts`; trim the two LOW debt items when convenient. Advisory golf only; not a block.

## Agent Reports (Summary)

- **nextjs-reviewer**: 34 ACs → 32 PASS / 2 PARTIAL / 0 FAIL; zero stubs; found step 25/26 defects, dead `origin.ts`, publisher fabrication.
- **cloudflare-workers-reviewer**: WEB-001/007 substantially real; step 27 wrong-directory (verified with `ls`); static-404 unproven; cache-key note.
- **mastra-reviewer**: **live-verified** the platform slice (real psql + origin runs; steps 2–8, 19, 31 reproduce); zero stubs; q-value bug live-confirmed; contract drift ×2.
- **betterauth-reviewer**: 8/8 ACs PASS on substance; validator is a byte-identical lift; calibrated anti-fabrication verifiers praised; equivalence gap + server-only enforcement gap.
- **shadcn-ai-elements-reviewer**: guard parser real (comment-aware prologue detection) with RED controls, but unwired to any gate; spec's "verify chain" claim false.
- **security-reviewer**: hostile-token guarantee **genuinely closed** (grammar whitelist pre-decode, ownership join, calibrated zero-origin-request proofs); AC-4 Vary relaxation + 4-way Vary contradiction.
- **test-quality-reviewer** (standing seat): 5/5 mutation probes run (static): 3 strong, 2 survive (document-route headers, popover count); seed reality REAL (3→5 figure reuse pinned, captions asserted per-figure); negative path 3/6 automated; steps 25/26 CRITICAL-broken.

## Metadata

- **Agents**: 7 (6 domain + standing seat test-quality-reviewer). All reviewers had read/grep/find/ls/bash.
- **Confidence Framework**: HIGH (3+ agents), MEDIUM (2 agents), LOW (1 agent). Single-agent live-reproduced findings flagged inline.
- **dropped_out_of_scope**: 0
- **Skill-emitted gate-pre-check findings**: 3 (steps 25, 26, 27 — all corroborated by ≥2 reviewers)
- **Report Generated**: 2026-09-02T21:21:23Z
- **Duration**: ~32m (parallel dispatch 14:49→15:19 + consolidation)
- **Next Steps**: **Remediate findings** — the completion gate tripped (multiple PARTIAL + broken gate oracles → `needs-revision`). After fixes: run `/kb-run-sprint` re-gate or the targeted fixes, then `/kb-run-human-tests` on this sprint (no `gate-results.json` exists yet — the human gate itself has not been executed), then re-review.
