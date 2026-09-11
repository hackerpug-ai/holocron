# TASK: FIX-EDGE-004-1 — One origin fetch per MISS render: request-scoped single-flight for the public reader's privileged hop

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 2 · **Wave:** D' (after EDGE-004 merges; before the human gate)
> **Status:** ✅ Completed
> **Commit:** 48559abc891910d394d3d3234b02f7991bbeee00 (reviewer APPROVED cycle 1; merged to main as e350f5199)
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** orchestrator (kb-run-sprint judgment table, escalated by EDGE-004 cycle 1)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Makes ONE cold MISS on `/d/<token>` produce EXACTLY ONE origin `GET /article/<token>`. Today one MISS render emits TWO concurrent origin GETs 1–2 ms apart — for live documents too — violating `page.tsx`'s own one-privileged-hop contract (packages/web/app/(public)/d/[token]/page.tsx:62-64: "Wrapped in React `cache()` so generateMetadata and the page component share ONE origin fetch per request — never a second privileged hop for the head"): the vinext worker runtime does not dedupe CONCURRENT invocations of `cache()`. The hop is `fetchPublicDocument` from `@/lib/public-reader/origin` (packages/web/lib/public-reader/origin). Fix with a request-scoped single-flight (in-flight promise shared by both callers per request) so the head and the body can never issue a second privileged hop — and a cold fill costs the origin one request, which is the observable CAP-EDGE-01 and human gate step 8 ("exactly 1") are owed.

## Why

EDGE-004 cycle 1 escalated the defect with captured evidence: `.tmp/EDGE-004/cycle-1/red/intermediate-2-double-origin-fetch-on-miss.log` (two `GET /article/<token>` lines 1–2 ms apart per worker MISS; live tokens included). Consequences if unfixed: on a cold edge the contracted "at most one fill line" oracle reads 2; human gate step 8's `grep -c` prints 2, not 1 — the sprint gate is unreachable. The doubling sits inside the vinext render BELOW the proxy/worker seam (EDGE-004's contingency files cannot reach it), so the orchestrator charters this app-layer FIX.

## How to verify

- **RED (reproduce):** with a cold edge (purged `packages/web/.wrangler/state` — do this OUTSIDE any test source; the spec never arranges coldness) and a byte-marked origin-log window, issue ONE GET `/d/<token>` that answers MISS; the window shows TWO `/article/<token>` lines. Capture under `.tmp/FIX-EDGE-004-1/cycle-1/red/`.
- **GREEN:** the same cold-edge procedure shows EXACTLY ONE line per MISS fill; a repeat GET answers HIT with zero new lines.
- **Lanes stay green:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` → exit 0, 1 passed (the EDGE-004 spec's four greps re-run by its lane as well; the cold-fill arm becomes honestly reachable).
- **Cold replay of the edge lane:** the locked run_cmd `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts --project=chromium --grep "UC-READ-05/the-withdrawn-response-is-cached-at-the-edge-so-dead-links-never-reach"` → exit 0, 1 passed — now including an honestly cold first GET where reachable (never arranging coldness inside the spec; the FIX's own cold replay is a shell-side capture).
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0. **Lint:** `pnpm --filter @holocron/web lint` — exit 0 (trunk is green; see note below).
- **Scope:** `git diff --name-only` — only write_allowed files.

## Scope

**WRITE-ALLOWED:**

- `packages/web/app/(public)/d/[token]/page.tsx` (MODIFY — the privileged-hop call sites / wrapper only; the withdrawn-branch generateMetadata return { title } and the designed not-found surface are landed and must not change)
- `packages/web/lib/public-reader/origin.ts` (MODIFY — request-scoped single-flight for the hop; the origin URL resolution, credential handling, and response contract unchanged)
- `.tmp/FIX-EDGE-004-1/**` (NEW — RED/GREEN evidence, committed `git add -f`)

**WRITE-PROHIBITED:**

- packages/web/proxy.ts and packages/web/worker/** — the edge seam is landed (sprint-02 semantics + FIX-READ05-001-1's token-free withdrawn 404); the defect is one layer below it
- packages/web/e2e/** — all lane specs are oracles; never weaken (EDGE-004's "at most 1" oracle becomes exactly-1-capable cold; do not touch it to pass)
- packages/platform/** — origin untouched
- any file not listed above

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: One cold MISS render => exactly ONE origin `GET /article/<token>` for the whole request (head + body share the single in-flight fetch). Prove with a byte-marked cold window, shell-side, not inside a spec.
- MUST: The single-flight is REQUEST-SCOPED: two different concurrent requests for DIFFERENT tokens must never share an in-flight promise (no cross-request body bleed). If the runtime offers no request-scoped store, scope by the request object identity (WeakMap keyed on the incoming Request) — never a bare module-level Map keyed only by token, which would be a cross-request correctness hazard under concurrent load.
- MUST: Preserve the exact fetch contract: `null` for invalid-token/not-found, throw for outage, same headers sent, same response parsed. A repeated call in the same request returns the SAME resolved value (never a second GET).
- NEVER: Never fix this by caching across requests, prewarming, or any state that outlives the request.
- NEVER: Never change the designed withdrawn surface, the metadata literals, or the token-free 404 (worker-side strip stays).
- NEVER: Never weaken any lane spec or the EDGE-004 oracle.
- STRICTLY: The React `cache()` wrapper may stay (sequential dedupe is still right); the concurrent-call leak is what the single-flight closes. Comment the mechanism and why cache() alone is insufficient under the vinext worker runtime.

## SPECIFICATION

**Objective:** One privileged origin hop per request under concurrent head+body rendering; cold fills cost exactly one origin GET; all lanes stay green.

**Success state:** Cold-edge window shows exactly one /article line per MISS; withdrawn-page and edge-cache lanes exit 0; typecheck/lint 0; scope respected.

## ACCEPTANCE CRITERIA

### AC-1: One cold MISS, one origin line [PRIMARY]
  GIVEN: cold edge (fresh .wrangler/state), origin with request log on, byte-marked window
  WHEN:  exactly one GET /d/<token> is issued (any seeded or revoked token)
  THEN:  the response renders normally (200 live / 404 withdrawn as applicable) and the window holds EXACTLY ONE `/article/<token>` line; a repeat GET inside the TTL answers HIT with zero new lines

  TEST_TIER:             e2e (shell-driven capture + lane specs as regression net)
  VERIFICATION_SERVICE:  built Worker (wrangler dev 8788) + real origin (4111, HOLO_ORIGIN_REQUEST_LOG=1) + real non-production Postgres
  VERIFY:                the cold-window shell capture under .tmp/FIX-EDGE-004-1/cycle-1/green/ + the two locked lane run_cmds exiting 0

### AC-2: Concurrent-request isolation
  GIVEN: the single-flight in place
  WHEN:  two concurrent requests for different tokens are issued
  THEN:  each request causes exactly its own origin GET(s) (two lines total, one per token) — no cross-request promise sharing, no body bleed

  TEST_TIER:             e2e (same capture harness)
  VERIFY:                concurrent curl pair with byte-marked window under .tmp/FIX-EDGE-004-1/cycle-1/green/

## DEPENDENCIES

- Depends on: EDGE-004 (its spec is a regression oracle; merge first so this worktree contains it)
- Blocks: the human testing gate (step 8's "exactly 1" print is unreachable cold until this lands)

</details>
