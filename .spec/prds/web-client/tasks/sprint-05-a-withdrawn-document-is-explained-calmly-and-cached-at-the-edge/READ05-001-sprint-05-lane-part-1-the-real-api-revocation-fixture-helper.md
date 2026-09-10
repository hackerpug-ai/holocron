# TASK: READ05-001 — Sprint-05 lane part 1 — the real-API revocation fixture helper and the withdrawn-page spec (flow: a-withdrawn-link-resolves-to-a-calm-designed-page)

> **Sprint:** [sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge](./SPRINT.md)
> **Agent:** — · **Type:** FEATURE · **Points:** 3 · **Wave:** C
> **Status:** ✅ Completed
> **Commit:** e44bf1479542dd9557c6e19dbb45bed174a7e27c (APPROVED cycle 2; merged 88671953). AC-1/2/4 + helper verified on the reviewer's own stack; cycle 2 was a docs-only docblock correction after the reviewer refuted the implementer's font-family measurement (probe artifact now attached; assertion byte-identical). AC-3's byte-identity oracle is the one unsatisfied item — the enumeration-echo product defect (requested token embedded 6× in the vinext router bootstrap of the withdrawn 404), split per AMEND-2 to FIX-READ05-001-1 (proxy.ts/worker seam); AC-3 re-verifies green when that FIX lands, and human gate step 9 is the end-to-end oracle.
> **Priority:** P1 · **Assignee:** nextjs-implementer · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Author the sprint-05 lane's shared real-API revocation helper, then the locked core-flow spec proving that a share link revoked through the real platform MCP API resolves to the calm, designed, identity-free withdrawn page — HTTP 404, two-tier copy in the product's own typography, opaque in both colour schemes, no sign-in surface, and indistinguishable from a never-minted token.

## Why

Success state: The locked run_cmd exits 0 with 1 passed against the built Worker and the really-revoked fixture; FLOW-READ05-WITHDRAWN-PAGE.png and the body artifact sit in the sprint-05 evidence tree; the governed surface check prints surface_ok=true; typecheck, lint, and fallow:boundaries all exit 0 with only the two write_allowed files touched.

## How to verify

- **AC-1 locked core-flow playback (gate step 11):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` — exit 0, 1 passed, against the built Worker with the really-revoked fixture; FLOW-READ05-WITHDRAWN-PAGE.png and the body artifact written under .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/
- **AC-2 operator-cookie replay (gate step 7):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "withdrawn-link-resolves"` — exit 0 — byte-identical bodies, zero set-cookie/vary headers, zero sign-in surfaces
- **AC-3 never-minted indistinguishability (gate step 9):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "calm-designed-page"` — exit 0 — /d/share-e2e-neverminted and /d/share-e2e-revoked byte-identical
- **AC-4 grammar-malformed calm 404:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05"` — exit 0 — the malformed token renders the same calm 404 page, never 500/JSON/redirect
- **governed surface policy (gate step 13):** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --policy .spec/e2e-policy/surface.json --governed` — prints surface_ok=true, exit 0
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-05/fixtures/revocation.ts` (NEW)
- `packages/web/e2e/sprint-05/withdrawn-page.spec.ts` (NEW)

**WRITE-PROHIBITED:**

- packages/web/app/(public)/d/[token]/not-found.tsx — DESIGN-009's write set (the copy under test)
- packages/web/proxy.ts and packages/web/worker/** — EDGE-004's named contingency; this task asserts page observables only
- packages/platform/src/db/seed-e2e.ts — PLAT-012's write set
- packages/web/scripts/revoke-e2e-shared-document.mjs — PLAT-013's write set
- packages/web/e2e/colour-scheme.spec.ts — the withdrawn-404 pin moves only inside DESIGN-009
- any file not explicitly listed in write_allowed

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Author packages/web/e2e/sprint-05/fixtures/revocation.ts FIRST; the spec imports ensureRevokedViaPlatformApi() and never re-implements the MCP wire inline
- MUST: Drive revocation only through the real platform MCP gateway: initialize then tools/call unshare_document over POST /mcp with Bearer $HOLO_KEY_MCP, handling both SSE and JSON response envelopes, origin resolved from E2E_ORIGIN_URL else http://127.0.0.1:4111
- MUST: Keep the pre-revocation 200 confirmation origin-direct (E2E_ORIGIN_URL) — the revoked token is never fetched through the Worker before revocation, so no live 200 ever warms the edge
- MUST: Absorb at most one stale-cache TTL window with test.setTimeout (the 60s pair) — the spec never purges .wrangler/state and never restarts or boots the Worker
- NEVER: Never test.skip()/test.fixme()/test.fail() on the unseeded or already-revoked precondition — an absent document row throws an honest error naming `pnpm seed:e2e`; an already-revoked row is a legal idempotent replay path
- NEVER: Never use page.route/context.route/addInitScript/addCookies, a non-empty storageState cookie array, an E2E_BASE_URL assignment, or INSERT INTO documents/citations — the governed surface and coldboot policies ban all of these in test sources
- NEVER: Never read colour, luminance, or typography off body/html/main/document/.reading-column — [data-public-surface] is the only legal oracle on this surface
- NEVER: Never accept a 200-with-404-content as withdrawn — the HTTP 404 status itself is the contract, because the edge caches on status
- STRICTLY: The Playwright test title is byte-equal to the flow id 'UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page', and the PRIMARY AC's verify is byte-equal to the locked run_cmd
- STRICTLY: Write the screenshot and body artifacts to .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/ via an explicit-path write (the unfurl-head writeDeclaredArtifact precedent), never test.info().attach alone
- STRICTLY: Assert the opaque-paper guard on [data-public-surface] BEFORE any typography or colour read, in BOTH emulated colourScheme contexts (light and dark)

## SPECIFICATION

**Objective:** Author the sprint-05 lane's shared real-API revocation helper, then the locked core-flow spec proving that a share link revoked through the real platform MCP API resolves to the calm, designed, identity-free withdrawn page — HTTP 404, two-tier copy in the product's own typography, opaque in both colour schemes, no sign-in surface, and indistinguishable from a never-minted token.

**Success state:** The locked run_cmd exits 0 with 1 passed against the built Worker and the really-revoked fixture; FLOW-READ05-WITHDRAWN-PAGE.png and the body artifact sit in the sprint-05 evidence tree; the governed surface check prints surface_ok=true; typecheck, lint, and fallow:boundaries all exit 0 with only the two write_allowed files touched.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1: The revoked link renders the calm designed withdrawn page [PRIMARY]
  GIVEN: the seeded fixture share-e2e-revoked (document 19) exists and ensureRevokedViaPlatformApi() has confirmed it revoked through the real platform MCP API, with the built Worker running on E2E_BASE_URL
  WHEN:  a fresh anonymous browser context at 390x844 opens /d/share-e2e-revoked, emulating light and then dark colourScheme
  THEN:  the response is HTTP 404 rendering 'This document is no longer shared.' exactly once at reader title scale, a second muted tier naming the author's deliberate withdrawal pushing rendered body text past 40 characters, computed typography from the product's --text-*/--font-reading tokens on [data-public-surface], opaque paper in both emulations, a truthful tab title, no stack trace, no document prose echo, and zero og tags

  FLOW_REF:              UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin (E2E_ORIGIN_URL, default http://127.0.0.1:4111) + MCP tools/call unshare_document + real non-production Postgres
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-page.spec.ts
  TEST_FUNCTION:         UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_share_document
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if the share-e2e-revoked fixture is unseeded — the helper fails at the `pnpm seed:e2e` precondition instead of skipping (the pre-PLAT-012 RED), the withdrawn copy is still the incumbent 34-character single line with no second tier and the 'holocron' tab title (the pre-DESIGN-009 RED), the Worker answers 200 carrying 404 content, which the edge would cache as a live document, the page response is intercepted, routed, or mocked (patterns the governed surface policy bans)
    EVIDENCE:         screenshot (required_capture=True)
    CASE:
      ACTION:       user: open /d/share-e2e-revoked in a fresh anonymous 390x844 context emulating colourScheme light; repeat the open in a second fresh context emulating colourScheme dark; read computed typography and background on [data-public-surface]
      MUST_OBSERVE: HTTP response status 404 on both emulations | 'This document is no longer shared.' appears exactly once | rendered body text length greater than 40 characters (incumbent copy is 34) | exactly 1 second text-tier element (element count 1) beyond the primary statement, whose text matches /withdraw|author|no longer/i and whose computed color is the muted ink tier (strictly lower contrast than the primary ink on [data-public-surface]) | tab title 'This document is no longer shared' (not 'holocron') | opaque background (alpha 1) on [data-public-surface] in both light and dark | computed font-size >= 19px (the product's text-h3 title tier, measured ~19.3px at 390px — reconciled from the proposer's 20px against DESIGN-009's verified tier measurement) and computed font-family equal to the resolved --font-reading stack on [data-public-surface]
      MUST_NOT_OBSERVE: HTTP 200 | the 34-character single-line body with no second tier | stack-trace frames or framework error text | document title or prose echo such as 'Seeded e2e document' | any og:-prefixed meta tag

### AC-2: Operator-cookie replay is byte-identical with zero sign-in surface
  GIVEN: the revoked fixture is confirmed and the anonymous withdrawn body has been captured at /d/share-e2e-revoked
  WHEN:  the same URL is replayed via request.get carrying an operator-shaped Cookie header (holocron-session=operator-e2e)
  THEN:  the replay answers 404 with a body byte-identical to the anonymous run, zero set-cookie and zero vary headers, and the anonymous body exposes no sign-in link, auth form, account-creation copy, or redirect to an auth route

  FLOW_REF:              UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-page.spec.ts
  TEST_FUNCTION:         UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_share_document
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if the surface branches on the presence of a session cookie (a cookie-triggered fork would break byte-identity), the response carries a set-cookie or vary header (the cache fill would no longer be anonymous and shared), a sign-in link, auth form, or account-creation prompt is rendered on the withdrawn page
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       api_client: request.get /d/share-e2e-revoked anonymously and capture the body; request.get the same URL with header 'Cookie: holocron-session=operator-e2e'; compare the two bodies byte-for-byte and sweep the response headers
      MUST_OBSERVE: HTTP 404 on the replay | 0 differing bytes between the operator-cookie replay body and the anonymous body (Buffer.compare === 0)
      MUST_NOT_OBSERVE: any set-cookie header | any vary header | sign-in link, auth form, or account-creation copy in the body | a redirect to an auth route (maxRedirects 0, final URL stays /d/share-e2e-revoked)

### AC-3: Never-minted and revoked tokens are byte-identical
  GIVEN: the revoked fixture is confirmed and /d/share-e2e-revoked serves the withdrawn 404
  WHEN:  the never-minted token /d/share-e2e-neverminted is fetched anonymously alongside the revoked token
  THEN:  both answer 404 with byte-identical bodies — token enumeration learns nothing about which tokens ever existed

  FLOW_REF:              UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-page.spec.ts
  TEST_FUNCTION:         UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_share_document
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if the withdrawn page echoes the requested token or any per-token byte (enumeration oracle), the never-minted token renders a different state (default framework 404, JSON error, or empty body) than the revoked one
    EVIDENCE:         file_artifact (required_capture=True)
    CASE:
      ACTION:       api_client: request.get /d/share-e2e-neverminted anonymously; compare its body byte-for-byte with the captured /d/share-e2e-revoked body
      MUST_OBSERVE: HTTP 404 on /d/share-e2e-neverminted | 0 differing bytes between the /d/share-e2e-neverminted body and the /d/share-e2e-revoked body (Buffer.compare === 0)
      MUST_NOT_OBSERVE: token-specific bytes distinguishing revoked from never-minted | the token literal appearing in the rendered body

### AC-4: A grammar-malformed token renders the same calm 404
  GIVEN: the calm withdrawn page contract is green at /d/share-e2e-revoked
  WHEN:  a token the Worker's public token grammar refuses (the incumbent grammar's refused lookalike class — a character outside [A-Za-z0-9_-], e.g. an embedded space) is opened at /d/<malformed> in a fresh anonymous context
  THEN:  the response is the SAME calm 404 withdrawn page — never a 500, a JSON error body, or a redirect

  FLOW_REF:              UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  TEST_TIER:             e2e
  VERIFICATION_SERVICE:  built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres
  SURFACE_POLICY:        .spec/e2e-policy/surface.json
  TDD_STATE:             none
  TEST_FILE:             packages/web/e2e/sprint-05/withdrawn-page.spec.ts
  TEST_FUNCTION:         UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page
  VERIFY:                `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"`

  SCENARIO (validated — zero CRITICAL via validate_scenario.py):
    START_REF:        revoked_share_document
    TIER / TOPOLOGY:  visible · single-node · e2e
    NEGATIVE_CONTROL: would fail if the malformed token crashes the route (500) or leaks a JSON error body, the malformed token redirects to an auth or error route instead of rendering the withdrawn state
    EVIDENCE:         api_response (required_capture=True)
    CASE:
      ACTION:       user: open /d/<grammar-malformed-token> in a fresh anonymous 390x844 context; read the status and the rendered withdrawn literal
      MUST_OBSERVE: HTTP 404 | 'This document is no longer shared.' rendered exactly once | the same calm page composition as /d/share-e2e-revoked
      MUST_NOT_OBSERVE: HTTP 500 | a JSON error body | a redirect to an auth route

## TEST CRITERIA

| ID | Criterion (boolean) | Maps to | Verify |
|----|--------------------|---------|--------|
| TC-1 | The revoked share URL /d/share-e2e-revoked answers HTTP 404 to a fresh anonymous context at 390x844. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` |
| TC-2 | The literal 'This document is no longer shared.' appears exactly once in the withdrawn page. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` |
| TC-3 | The withdrawn page's rendered body text length exceeds 40 characters. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` |
| TC-4 | A second muted text tier attributing the withdrawal to the author is visible on the withdrawn page. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` |
| TC-5 | The tab title of the withdrawn page reads 'This document is no longer shared'. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` |
| TC-6 | The withdrawn response head carries zero og:-prefixed meta tags. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` |
| TC-7 | The operator-cookie replay body is byte-identical to the anonymous withdrawn body. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "withdrawn-link-resolves"` |
| TC-8 | The operator-cookie replay response carries zero set-cookie headers. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "withdrawn-link-resolves"` |
| TC-9 | The operator-cookie replay response carries zero vary headers. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "withdrawn-link-resolves"` |
| TC-10 | The anonymous withdrawn body exposes zero sign-in surfaces (sign-in link, auth form, account-creation prompt). | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "withdrawn-link-resolves"` |
| TC-11 | The /d/share-e2e-neverminted body is byte-identical to the /d/share-e2e-revoked body. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "calm-designed-page"` |
| TC-12 | A grammar-malformed token under /d/ renders the same calm 404 withdrawn page. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts` [PRIMARY PATTERN — the locked-flow lane shape: FLOW_ID constant byte-equal to the test title, request.get raw-response reads with maxRedirects 0, test.step blocks named for the gate step they hold, declared-artifact write on green playback]
   - Lines: 43-79
2. `packages/web/e2e/colour-scheme.spec.ts` [the withdrawn-404 incumbent pin DESIGN-009 moves (status 404 + 'This document is no longer shared.' + opaque-white [data-public-surface]) and the openEmulatedPage/readSurfaceRgb opacity-guard patterns this spec reuses for both colourScheme emulations]
   - Lines: 346-382
3. `packages/web/e2e/fixtures/unfurl-head.ts` [the lane-fixture-helper precedent: exported constants, resolveWorkerBaseUrl() that READS E2E_BASE_URL and never assigns it, and writeDeclaredArtifact's explicit-path evidence-tree write — note REPO_ROOT is FIVE '..' hops from sprint-05/fixtures, one deeper than unfurl-head's four]
   - Lines: 36-76
4. `packages/web/scripts/revoke-e2e-shared-document.mjs` [the PLAT-013 revocation driver (exists by wave C) whose MCP wire the helper mirrors: initialize + tools/call unshare_document over POST /mcp with Bearer $HOLO_KEY_MCP, origin-direct pre/post GETs, and the already-unshared idempotent replay print]
   - Lines: 1-80
5. `packages/platform/src/mcp/executor.ts` [the unshare_document wire contract: NOT_FOUND error when the document row is missing (the unseeded-precondition signal), idempotent {documentId, isPublic:false} when already unshared, and the is_public=false + share_token=NULL write]
   - Lines: 1786-1804

## DESIGN

**References:** `SPRINT.md`

**Enrichment references:** `.spec/prds/web-client/tasks/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/SPRINT.md`, `.spec/scenarios/UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page.scenario.md`, `packages/web/app/(public)/d/[token]/not-found.tsx`

**Interaction notes:**

- Treat the two tiers as DISTINCT oracles: pin the primary 'This document is no longer shared.' (the promoted title-scale element, exact match) and the supporting /withdrawn|no longer available/i match each exactly once — j-cold-forward.spec.ts:505-508 already pins the supporting regex at count 1, so never let a second element (the <title>, a repeated phrase) satisfy it.
- Body-text length oracle: reuse SPRINT gate step 6's whole-page extraction (strip script/style, strip tags, unescape, collapse whitespace) rather than innerText of one locator — the >40 floor counts the page's entire rendered text, and today's page prints 34.
- Operator-cookie run stays byte-identical (gate step 7): assert no Set-Cookie/Vary on the withdrawn response and identical body bytes between the anonymous and operator-shaped-cookie runs — the surface is identity-free by design; any cookie-conditional rendering is a defect.
- Never-minted vs revoked indistinguishability (gate step 9): compare response bodies byte-for-byte — the designed state must not vary by absence reason, which is also why DESIGN-009's copy carries no document-specific data.
- Screenshot evidence at 390x844 in BOTH schemes lands under .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/ — capture against the real built Worker, never a dev server.
- Helper state machine (author first, import in the spec): GET {origin}/article/share-e2e-revoked -> 200 means still public, so drive MCP initialize + tools/call unshare_document (Bearer $HOLO_KEY_MCP, SSE-or-JSON envelopes, origin from E2E_ORIGIN_URL else http://127.0.0.1:4111) and confirm the post-revocation 404; -> 404 means already revoked, a legal idempotent replay path (the executor returns {documentId, isPublic:false} without error); an MCP NOT_FOUND (document row missing) is the unseeded precondition — throw an honest error naming `pnpm seed:e2e`, never test.skip
- The helper exports the lane literals (E2E_REVOKED_SHARE_TOKEN='share-e2e-revoked', E2E_REVOKED_DOCUMENT_ID='00000000-0000-4000-8000-b00000000013') — the LONG_TOKEN='share-e2e-long' precedent; REPO_ROOT from sprint-05/fixtures is five '..' hops, one deeper than unfurl-head.ts
- The operator replay sends a plain 'Cookie: holocron-session=operator-e2e' header on request.get (never addCookies) — the DECLARED DEVIATION recorded in SPRINT.md until Sprint 07's BetterAuth; byte-identity is the observable the identity-free surface owns today
- If the first Worker fetch sees a stale positive entry (a non-404 from a prior run's warmed 200), wait out the 60s TTL inside test.setTimeout and re-fetch — never purge .wrangler/state (banned in test sources) and never restart the Worker
- EDGE-004 owns the origin-log counting oracle and packages/web/e2e/sprint-05/withdrawn-edge-cache.spec.ts — reference its flow, never restate its assertions here

**Pattern:** single locked-flow Playwright test (title byte-equal to the flow id) with test.step blocks per gate observable, backed by a shared lane fixture helper under sprint-05/fixtures/ — the sprint-04 opengraph-metadata.spec.ts + fixtures/unfurl-head.ts lane pattern
**Pattern source:** packages/web/e2e/sprint-04/opengraph-metadata.spec.ts + packages/web/e2e/fixtures/unfurl-head.ts
**Anti-pattern:** per-assertion micro-tests over mocked routes, addInitScript-planted state, post-hydration DOM oracles on banned roots (body/html/main), a 200-asserted withdrawn page, or test.skip on the unseeded precondition — the governed policies and this contract reject all of these

## AGENT INSTRUCTIONS (TDD flow per AC)

For each acceptance criterion: RED (write one failing test exercising GIVEN-WHEN-THEN; run the AC's VERIFY; capture the failure output) → GREEN (minimal code to pass) → REFACTOR (keep green). The PRIMARY AC's RED must be a failing functional/e2e run at the human surface against real services — never a unit test, never a mock. Record TDD_STATE per AC.

## VERIFICATION GATES

- **AC-1 locked core-flow playback (gate step 11):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page"` — exit 0, 1 passed, against the built Worker with the really-revoked fixture; FLOW-READ05-WITHDRAWN-PAGE.png and the body artifact written under .tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/
- **AC-2 operator-cookie replay (gate step 7):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "withdrawn-link-resolves"` — exit 0 — byte-identical bodies, zero set-cookie/vary headers, zero sign-in surfaces
- **AC-3 never-minted indistinguishability (gate step 9):** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "calm-designed-page"` — exit 0 — /d/share-e2e-neverminted and /d/share-e2e-revoked byte-identical
- **AC-4 grammar-malformed calm 404:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep "UC-READ-05"` — exit 0 — the malformed token renders the same calm 404 page, never 500/JSON/redirect
- **governed surface policy (gate step 13):** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --policy .spec/e2e-policy/surface.json --governed` — prints surface_ok=true, exit 0
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **boundaries:** `pnpm --filter @holocron/web fallow:boundaries` — exit 0

## REVIEW (for the nextjs-implementer review pass)

- One test per AC; tests verify behavior not implementation
- RED evidence present in TDD_STATE history (where requires_red_evidence)
- Minimal implementation; no gold-plating; SCOPE respected (git diff --name-only ⊆ write_allowed)
- Scenarios' MUST_OBSERVE literals actually asserted (no weakened oracles)

## DEPENDENCIES

- Depends on: PLAT-012, PLAT-013, DESIGN-009
- Blocks: EDGE-004

## Amendments (cycle 1)

**AMEND-1 — AC-1 typography oracle (font family).** *(corrected cycle 1 review — the original amendment text carried a false empirical claim from the implementer's report, which the reviewer re-measured and refuted; the oracle itself stands.)* Original: "computed font-family equal to the resolved --font-reading stack on [data-public-surface]". Replacement: "computed font-family equal to the resolved `--font-chrome` stack on [data-public-surface]". Because, per the cycle-1 reviewer's own measurement on the real Worker: the WITHDRAWN surface resolves `--font-chrome` (the h1's chain sets no family and it sits outside `.reading-measure-pad`, so it inherits the body's font-sans stack), while the LIVE reader's `.reading-title` resolves `--font-reading` via `.reading-measure-pad` (`tokens.css:483-486`) — the two surfaces do NOT share a resolved family, so the original `--font-reading` criterion was unsatisfiable against the real withdrawn surface, and the replacement pins the token this surface actually resolves (stricter against browser-default drift than a bare token name would be elsewhere). The font-SIZE tier (>= 19px, the --text-h3 tier, measured ~19.25px at 390px) is unchanged and remains asserted. The assertion stays as the replacement states; the spec's docblock must carry the true mechanism (probe artifact required in the remediation cycle), not the false shared-family claim.

**AMEND-2 — AC-3 byte-identity defect split to FIX-READ05-001-1.** Cycle 1 found AC-3 RED on a real product defect OUTSIDE this task's write set: the withdrawn 404 HTML embeds the REQUESTED token six times in the vinext router bootstrap flight payload (params.token, nav.pathname, __route/route keys) — invisible bootstrap bytes, rendered text identical — so /d/share-e2e-revoked (13141 bytes) and /d/share-e2e-neverminted (13165 bytes) can never be raw-body byte-identical. This is the exact enumeration oracle the locked scenario's MUST_NOT forbids, and it will also fail human gate step 9's `cmp`. Per the orchestrator's judgment table the fix is chartered as FIX-READ05-001-1 (write set: packages/web/proxy.ts + packages/web/worker/** — the named contingency seam); this task's spec keeps the byte-exact oracle with NO weakening. Evidence: `.tmp/sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge/e2e-evidence/FLOW-READ05-WITHDRAWN-PAGE.gate-step-9.enumeration-echo.red.log` (failing assertion: Buffer.compare at withdrawn-page.spec.ts:476; all preceding steps passed in the same run). AC-3 re-verifies green after FIX-READ05-001-1 lands; human gate step 9 is the end-to-end oracle on merged trunk.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ05-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "revoked_share_document": {
      "description": "Seed v18's document 19 (id 00000000-0000-4000-8000-b00000000013) is seeded PUBLIC with share_token=share-e2e-revoked by `pnpm seed:e2e`, then revoked through the real platform API (MCP tools/call unshare_document via POST /mcp) so that GET /article/share-e2e-revoked answers 404 at the origin while the token never passed through the Worker while live",
      "seed_method": "public_api",
      "records": [
        "documents row 00000000-0000-4000-8000-b00000000013 with share_token='share-e2e-revoked', is_public=true (seed v18, PLAT-012)",
        "MCP tools/call unshare_document -> {\"documentId\":\"00000000-0000-4000-8000-b00000000013\",\"isPublic\":false} (token NULLed, idempotent on replay)",
        "origin GET /article/share-e2e-revoked -> 404 after revocation (was 200 before)"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "num": 1,
      "name": "The revoked link renders the calm designed withdrawn page",
      "primary": true,
      "given": "the seeded fixture share-e2e-revoked (document 19) exists and ensureRevokedViaPlatformApi() has confirmed it revoked through the real platform MCP API, with the built Worker running on E2E_BASE_URL",
      "when": "a fresh anonymous browser context at 390x844 opens /d/share-e2e-revoked, emulating light and then dark colourScheme",
      "then": "the response is HTTP 404 rendering 'This document is no longer shared.' exactly once at reader title scale, a second muted tier naming the author's deliberate withdrawal pushing rendered body text past 40 characters, computed typography from the product's --text-*/--font-reading tokens on [data-public-surface], opaque paper in both emulations, a truthful tab title, no stack trace, no document prose echo, and zero og tags",
      "flow_ref": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-page.spec.ts",
      "test_function": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin (E2E_ORIGIN_URL, default http://127.0.0.1:4111) + MCP tools/call unshare_document + real non-production Postgres",
      "unit_test_justified": null,
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": true,
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + MCP unshare_document + real non-production Postgres",
        "negative_control": {
          "would_fail_if": [
            "the share-e2e-revoked fixture is unseeded — the helper fails at the `pnpm seed:e2e` precondition instead of skipping (the pre-PLAT-012 RED)",
            "the withdrawn copy is still the incumbent 34-character single line with no second tier and the 'holocron' tab title (the pre-DESIGN-009 RED)",
            "the Worker answers 200 carrying 404 content, which the edge would cache as a live document",
            "the page response is intercepted, routed, or mocked (patterns the governed surface policy bans)"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_share_document",
            "action": {
              "actor": "user",
              "steps": [
                "open /d/share-e2e-revoked in a fresh anonymous 390x844 context emulating colourScheme light",
                "repeat the open in a second fresh context emulating colourScheme dark",
                "read computed typography and background on [data-public-surface]"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP response status 404 on both emulations",
                "'This document is no longer shared.' appears exactly once",
                "rendered body text length greater than 40 characters (incumbent copy is 34)",
                "exactly 1 second text-tier element (element count 1) beyond the primary statement, whose text matches /withdraw|author|no longer/i and whose computed color is the muted ink tier (strictly lower contrast than the primary ink on [data-public-surface])",
                "tab title 'This document is no longer shared' (not 'holocron')",
                "opaque background (alpha 1) on [data-public-surface] in both light and dark",
                "computed font-size >= 19px (the product's text-h3 title tier, measured ~19.3px at 390px — reconciled from the proposer's 20px against DESIGN-009's verified tier measurement) and computed font-family equal to the resolved --font-reading stack on [data-public-surface]"
              ],
              "must_not_observe": [
                "HTTP 200",
                "the 34-character single-line body with no second tier",
                "stack-trace frames or framework error text",
                "document title or prose echo such as 'Seeded e2e document'",
                "any og:-prefixed meta tag"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "num": 2,
      "name": "Operator-cookie replay is byte-identical with zero sign-in surface",
      "primary": false,
      "given": "the revoked fixture is confirmed and the anonymous withdrawn body has been captured at /d/share-e2e-revoked",
      "when": "the same URL is replayed via request.get carrying an operator-shaped Cookie header (holocron-session=operator-e2e)",
      "then": "the replay answers 404 with a body byte-identical to the anonymous run, zero set-cookie and zero vary headers, and the anonymous body exposes no sign-in link, auth form, account-creation copy, or redirect to an auth route",
      "flow_ref": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-page.spec.ts",
      "test_function": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres",
      "unit_test_justified": null,
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres",
        "negative_control": {
          "would_fail_if": [
            "the surface branches on the presence of a session cookie (a cookie-triggered fork would break byte-identity)",
            "the response carries a set-cookie or vary header (the cache fill would no longer be anonymous and shared)",
            "a sign-in link, auth form, or account-creation prompt is rendered on the withdrawn page"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_share_document",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-revoked anonymously and capture the body",
                "request.get the same URL with header 'Cookie: holocron-session=operator-e2e'",
                "compare the two bodies byte-for-byte and sweep the response headers"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP 404 on the replay",
                "0 differing bytes between the operator-cookie replay body and the anonymous body (Buffer.compare === 0)"
              ],
              "must_not_observe": [
                "any set-cookie header",
                "any vary header",
                "sign-in link, auth form, or account-creation copy in the body",
                "a redirect to an auth route (maxRedirects 0, final URL stays /d/share-e2e-revoked)"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "num": 3,
      "name": "Never-minted and revoked tokens are byte-identical",
      "primary": false,
      "given": "the revoked fixture is confirmed and /d/share-e2e-revoked serves the withdrawn 404",
      "when": "the never-minted token /d/share-e2e-neverminted is fetched anonymously alongside the revoked token",
      "then": "both answer 404 with byte-identical bodies — token enumeration learns nothing about which tokens ever existed",
      "flow_ref": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-page.spec.ts",
      "test_function": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres",
      "unit_test_justified": null,
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres",
        "negative_control": {
          "would_fail_if": [
            "the withdrawn page echoes the requested token or any per-token byte (enumeration oracle)",
            "the never-minted token renders a different state (default framework 404, JSON error, or empty body) than the revoked one"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_share_document",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-neverminted anonymously",
                "compare its body byte-for-byte with the captured /d/share-e2e-revoked body"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP 404 on /d/share-e2e-neverminted",
                "0 differing bytes between the /d/share-e2e-neverminted body and the /d/share-e2e-revoked body (Buffer.compare === 0)"
              ],
              "must_not_observe": [
                "token-specific bytes distinguishing revoked from never-minted",
                "the token literal appearing in the rendered body"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "num": 4,
      "name": "A grammar-malformed token renders the same calm 404",
      "primary": false,
      "given": "the calm withdrawn page contract is green at /d/share-e2e-revoked",
      "when": "a token the Worker's public token grammar refuses (the incumbent grammar's refused lookalike class — a character outside [A-Za-z0-9_-], e.g. an embedded space) is opened at /d/<malformed> in a fresh anonymous context",
      "then": "the response is the SAME calm 404 withdrawn page — never a 500, a JSON error body, or a redirect",
      "flow_ref": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "test_file": "packages/web/e2e/sprint-05/withdrawn-page.spec.ts",
      "test_function": "UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres",
      "unit_test_justified": null,
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "topology": "single-node",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker under wrangler dev (http://127.0.0.1:8788) + real platform origin + real non-production Postgres",
        "negative_control": {
          "would_fail_if": [
            "the malformed token crashes the route (500) or leaks a JSON error body",
            "the malformed token redirects to an auth or error route instead of rendering the withdrawn state"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "revoked_share_document",
            "action": {
              "actor": "user",
              "steps": [
                "open /d/<grammar-malformed-token> in a fresh anonymous 390x844 context",
                "read the status and the rendered withdrawn literal"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP 404",
                "'This document is no longer shared.' rendered exactly once",
                "the same calm page composition as /d/share-e2e-revoked"
              ],
              "must_not_observe": [
                "HTTP 500",
                "a JSON error body",
                "a redirect to an auth route"
              ]
            }
          }
        ]
      },
      "type": "acceptance_criterion",
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The revoked share URL /d/share-e2e-revoked answers HTTP 404 to a fresh anonymous context at 390x844.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The literal 'This document is no longer shared.' appears exactly once in the withdrawn page.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The withdrawn page's rendered body text length exceeds 40 characters.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "A second muted text tier attributing the withdrawal to the author is visible on the withdrawn page.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The tab title of the withdrawn page reads 'This document is no longer shared'.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The withdrawn response head carries zero og:-prefixed meta tags.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05/a-withdrawn-link-resolves-to-a-calm-designed-page\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The operator-cookie replay body is byte-identical to the anonymous withdrawn body.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"withdrawn-link-resolves\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The operator-cookie replay response carries zero set-cookie headers.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"withdrawn-link-resolves\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "The operator-cookie replay response carries zero vary headers.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"withdrawn-link-resolves\""
    },
    {
      "id": "TC-10",
      "type": "test_criterion",
      "description": "The anonymous withdrawn body exposes zero sign-in surfaces (sign-in link, auth form, account-creation prompt).",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"withdrawn-link-resolves\""
    },
    {
      "id": "TC-11",
      "type": "test_criterion",
      "description": "The /d/share-e2e-neverminted body is byte-identical to the /d/share-e2e-revoked body.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"calm-designed-page\""
    },
    {
      "id": "TC-12",
      "type": "test_criterion",
      "description": "A grammar-malformed token under /d/ renders the same calm 404 withdrawn page.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-05/withdrawn-page.spec.ts --project=chromium --grep \"UC-READ-05\""
    }
  ]
}
-->

</details>
