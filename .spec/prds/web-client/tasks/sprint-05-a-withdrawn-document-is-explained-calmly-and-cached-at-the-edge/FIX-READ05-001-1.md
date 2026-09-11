# TASK: FIX-READ05-001-1 — Token-free withdrawn 404 at the edge seam: revoked and never-minted bodies byte-identical (enumeration echo fix)

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** INFRA · **Points:** 2 · **Wave:** C' (after READ05-001 merges; before EDGE-004)
> **Status:** ✅ Completed
> **Commit:** 4856770227ea49d92129e2edffdefb5f0722863f (APPROVED cycle 1; merged 2535d3ad). Structural fix: the withdrawn 404's dead vinext bootstrap inline scripts are stripped at the inner cache-fill render (document-response.ts), so served AND cached bytes are token-free — reviewer proved byte-identity for the revoked, never-minted, AND a third random token (6564 B each), with the 200 path byte-untouched and the colour-scheme net 6/6. Read05-001 AC-3 now re-verifies green on trunk (its spec passes in the FIX's own locked run). Known stale tracked artifact: FLOW-READ05-WITHDRAWN-PAGE.operator-replay.body.html at merge time still holds the pre-fix 13141-byte body; the next gate/lane playback commits the refreshed 6564-byte artifact.
> **Priority:** P0 · **Assignee:** cloudflare-workers-implementer · **Proposed by:** orchestrator (kb-run-sprint judgment table, split from READ05-001 AMEND-2)
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Makes the withdrawn 404 raw body token-free so a revoked token and a never-minted token serve byte-identical responses: the vinext router bootstrap flight payload currently embeds the REQUESTED token six times (params.token, nav.pathname, `__route`/`route` keys) — invisible bootstrap bytes on a zero-client-JS page — so `/d/share-e2e-revoked` (13141 bytes) and `/d/share-e2e-neverminted` (13165 bytes) differ at the raw-body level. Normalize at the worker boundary (proxy.ts / worker/**): for the withdrawn branch (404 + `[data-public-surface]` body), serve and cache a response whose bytes carry no per-request token, while every landed cache semantic stays intact.

## Why

READ05-001 AC-3 / human gate step 9: `curl -s http://127.0.0.1:8788/d/share-e2e-neverminted | cmp -s - /tmp/withdrawn.html` must print `INDISTINGUISHABLE` — token enumeration must learn nothing. Locked scenario MUST_NOT: "the token literal appearing in the rendered body", "token-specific bytes distinguishing revoked from never-minted". Evidence: `.tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/FLOW-READ05-WITHDRAWN-PAGE.gate-step-9.enumeration-echo.red.log` (Buffer.compare failure at withdrawn-page.spec.ts:476; 13141 vs 13165 bytes). The withdrawn page ships ZERO client JavaScript (verify:public-tree allows only error.tsx), so the flight payload is dead weight on this branch — nothing hydrates, and scrubbing it cannot break the designed render.

## How to verify

- **RED (pre-fix, reproduce):** run READ05-001's locked run_cmd (below) — AC-3 fails at the Buffer.compare with ~24 bytes of bootstrap drift; or directly: `curl -s http://127.0.0.1:8788/d/share-e2e-revoked -o /tmp/a.html; curl -s http://127.0.0.1:8788/d/share-e2e-neverminted -o /tmp/b.html; cmp /tmp/a.html /tmp/b.html` — differs.
- **GREEN (post-fix):** the same locked run_cmd exits 0, 1 passed — AC-3's byte-identity assertion passes; the two curl bodies are byte-identical; `grep -c 'share-e2e-revoked' <revoked-body>` prints 0 AND `grep -c 'share-e2e-neverminted' <neverminted-body>` prints 0 (NO token appears in either body).
- **Designed state intact:** `grep -c 'This document is no longer shared' <body>` >= 1; `grep -c 'data-public-surface' <body>` >= 1; rendered text still > 40 chars (gate-step-6 extraction).
- **Cache posture unchanged:** the 404 still carries `cache-control: public, max-age=60, s-maxage=60` + `cloudflare-cdn-cache-control: max-age=60` + exactly one `x-holocron-cache: MISS|HIT`; zero set-cookie/vary.
- **Zero client JS still:** `pnpm --filter @holocron/web verify:public-tree` — exit 0.
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0.
- **Scope:** `git diff --name-only` — only write_allowed files.

## Scope

**WRITE-ALLOWED:**

- `packages/web/proxy.ts` (MODIFY — the withdrawn-branch response normalization and/or its cache fill; landed semantics preserved: 200/404-only put, exact 60s pair, per-branch MISS/HIT stamp, pathname-only key, PUBLIC_CACHE_CONTROL unchanged)
- `packages/web/worker/**` (MODIFY — e.g. worker/document-response.ts; the same withdrawn-branch-only normalization)
- `packages/web/e2e/sprint-05/withdrawn-edge-cache-fix.proof.md` optional — NO: keep evidence in `.tmp` only. Evidence dir: `.tmp/FIX-READ05-001-1/**` (NEW, committed `git add -f`)
- `.tmp/FIX-READ05-001-1/**` (NEW — RED/GREEN evidence)

**WRITE-PROHIBITED:**

- packages/web/app/** — the page/not-found markup is designed and landed; this fix does not reshape the body's rendered content
- packages/platform/** — origin contract untouched
- packages/web/e2e/** — READ05-001's spec asserts the oracle; never weaken it to pass. EDGE-004's spec does not exist yet — do not author it here
- PUBLIC_CACHE_CONTROL's 60 seconds — load-bearing for EDGE-003's TTL deadline; never change it
- any file not listed above

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: The fix applies to the WITHDRAWN branch only (404 responses carrying the designed `[data-public-surface]` body). Live-document (200) responses must pass through byte-untouched — sprint-04's unfurl/sprint-02's cache lanes depend on them.
- MUST: Preserve every landed proxy semantic: cache put on 200/404 only, the exact 60s header pair, MISS on the returned copy / HIT on repeats, pathname-only cache key, Vary strip, outage-200→502 no-store downgrade, PUBLIC_CACHE_CONTROL value unchanged.
- MUST: The normalized withdrawn body must contain NO occurrence of the requested token (or any other token) anywhere in the raw bytes — assert `grep -c <token>` = 0 on captured bodies for BOTH a revoked and a never-minted token.
- MUST: The normalized body still contains `[data-public-surface]` and the full designed rendered text (the two tiers + title) — verify the gate-step-6 extraction stays > 40 chars.
- MUST: RED-first: capture the enumeration echo failing (the locked run_cmd or the cmp one-liner) BEFORE the fix under `.tmp/FIX-READ05-001-1/cycle-1/red/`; GREEN after under `cycle-1/green/`.
- NEVER: Never weaken, edit, or skip READ05-001's spec (`withdrawn-page.spec.ts`) or its helper — they are the oracle, write-prohibited here.
- NEVER: Never add client JavaScript or hydration surface to the withdrawn branch; `verify:public-tree` must stay exit 0.
- NEVER: Never change PUBLIC_CACHE_CONTROL (60s) or widen the proxy matcher; never add PURGE or state-mutating verbs.
- NEVER: Never "fix" this by disabling the worker boundary for 404s (no-store would hammer the sleeping device — the exact CAP-EDGE-01 failure) or by serving a bare status shell (the body must remain the designed surface).
- STRICTLY: Hydration-safety reasoning must appear in the commit message: the withdrawn branch ships zero client JS (verify:public-tree), so a token-free bootstrap cannot break a hydration that does not exist; the live 200 branch keeps its payload untouched.

## SPECIFICATION

**Objective:** Withdrawn-branch 404 responses are byte-identical regardless of the requested token, cached exactly as today, with the designed surface intact and zero client JS.

**Success state:** READ05-001's locked run_cmd exits 0 with 1 passed (AC-3 byte-identity green); both curl bodies byte-identical and token-free; cache pair + MISS/HIT stamp unchanged; verify:public-tree exit 0.

## ACCEPTANCE CRITERIA

### AC-1: Revoked and never-minted withdrawn bodies are byte-identical and token-free [PRIMARY]
  GIVEN: the built Worker + origin up, corpus seed v18, share-e2e-revoked revoked through the real API (or already-revoked replay)
  WHEN:  GET /d/share-e2e-revoked and GET /d/share-e2e-neverminted are fetched anonymously
  THEN:  both answer 404 with byte-identical raw bodies (cmp silent / Buffer.compare === 0), zero occurrences of either token literal in either body, the designed surface intact ([data-public-surface], both text tiers, >40 extracted chars), and READ05-001's locked run_cmd passes its AC-3 assertion

  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin (http://127.0.0.1:4111) + real non-production Postgres (seed v18)
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-page.spec.ts (the oracle — read-only for this task)
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "calm-designed-page"`

### AC-2: The normalization leaves live documents and the cache posture byte-for-byte intact
  GIVEN: the same stack
  WHEN:  a live seeded token (share-e2e-figures) is fetched through the Worker, and a withdrawn 404 is captured with full headers, then repeated
  THEN:  the live 200 body passes through with its vinext bootstrap intact (no normalization applied to 200s), and the withdrawn 404 keeps the exact 60s pair + one x-holocron-cache stamp + zero set-cookie/vary, with a repeat answering HIT inside the TTL

  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  built Worker + real origin + seeded Postgres
  TEST_FILE:             .tmp/FIX-READ05-001-1/cycle-1/green/ (curl-captured header/body evidence; EDGE-004's spec will hold the durable lane later)
  VERIFY:                curl header capture + repeat stamp check (commands in How to verify)

## DEPENDENCIES

- Depends on: READ05-001 (its spec is the oracle; merge first so the FIX worktree contains it)
- Blocks: EDGE-004 (its spec asserts the withdrawn body properties this fix guarantees), human gate steps 8-9

</details>
