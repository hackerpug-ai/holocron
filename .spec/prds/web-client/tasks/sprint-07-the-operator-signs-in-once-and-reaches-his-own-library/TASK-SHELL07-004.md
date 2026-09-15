================================================================================
TASK: SHELL07-004 - Session gate in proxy.ts: expand the matcher to the operator routes, validate the signed session cookie with no store read, never touch /d/
================================================================================

TASK_ID:     SHELL07-004
SPRINT:      sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:   FEATURE
STATUS:     Completed

Commit: 752fa141547c1aaed2381add60b946a1910ea846
PRIORITY:    P0
POINTS:      5
WAVE:        B
AGENT:       planner=betterauth-planner | implementer=betterauth-implementer | reviewer=betterauth-reviewer
PROPOSED-BY: betterauth-planner
TDD_MODE:    red_first
RED_GREEN_REQUIRED: yes
PROGRESS:    2/2 ACs complete (red-hat re-review 2026-09-15: AC-1 PASS, AC-2 PASS)

RUNTIME_COMMANDS:
  test:      pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader"
  typecheck: pnpm --filter @holocron/web exec tsc --noEmit
  lint:      pnpm --filter @holocron/web run lint

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

proxy.ts:160-172 already carries the carved slot: its own comment says to re-add `/`, `/chats/:path*`, `/library/:path*` "only when the session gate is real" — this task makes it real. Expand config.matcher to the four positive entries, add an operator branch ahead of the cache branch that checks the request path explicitly (/, /chats…, /library…), validates the signed session_data cookie with getSessionCookie from better-auth/cookies (no D1 read), and redirects to /sign-in?callbackURL=… when absent or tampered — a garbage cookie must produce a clean 302, never a 500 or a loop. The INNER_RENDER passthrough and the entire /d/ cache boundary stay untouched. Author the lane spec packages/web/e2e/sprint-07/auth-gate.spec.ts (test title exactly `UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader`, never `journeys/…` — pass 1 of the harness excludes that prefix): the redirect/no-redirect/no-Set-Cookie contract of flow 2, the tampered-cookie sweep, and the deep-link sweep (GET /library/<seeded id> with no cookie 302s to /sign-in?callbackURL=%2Flibrary%2F<id>). The ONE observable: gate steps 3 and 14 — /chats and /library 302 to sign-in everywhere while /d/ keeps its zero-Set-Cookie zero-redirect 200/404. RED FIRST: the locked red log (.tmp/sprint-07-…/e2e-evidence/UC-SHELL-01-the-auth-gate-covers-the-shell-and-never-touches-the-public-reader.red.log) already shows this exact run_cmd failing pre-sprint — GET /chats returns 200 with no redirect because worker/index.ts:51-53 delegates every non-/d/ path straight to vinext and the matcher (proxy.ts:170-172) is exactly ["/d/:token"].

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- NEVER convert the matcher to a negative lookahead (risk 15) — it stays a positive allowlist of exactly the four entries, and the /d/ branch and operator branch are structurally disjoint by explicit path test
- NEVER perform a D1/store read in the middleware hot path — signed session_data validation via getSessionCookie only; a garbage cookie must yield a clean 302, never a 500 or a loop
- NEVER inject cookies, routes, or init scripts in the spec — any session needed is earned through the real form; storageState only in the legal empty form (surface.json banned_patterns are fatal)
- The spec's ONE test title is exactly 'UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader' — never a title containing 'journeys/' (harness pass 1 greps it out) — and all sweep assertion groups live INSIDE that single test so the locked verify command proves them
- The /d/ public-cache branch stays byte-identical — sprint-05/06 cache gates must stay green; the dedicated session-carrying regression is SHELL07-011's, but this task may not break the standing ones

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

**Objective / success state:** Unauthenticated /, /chats, /library requests 302 to /sign-in with callbackURL while /d/ keeps its zero-Set-Cookie, zero-redirect public contract.

Boundary contracts (from the merged promotion — binding):

- matcher stays a POSITIVE allowlist — exactly ["/d/:token", "/", "/chats/:path*", "/library/:path*"]; never a negative lookahead (risk 15)
- /d/** can never reach the operator branch and the operator branch can never touch /d/** — structurally disjoint by explicit path test, asserted in the spec
- the gate validates the signed session_data cookie via getSessionCookie (better-auth/cookies) with NO store read — no D1 query in the middleware hot path
- unauthenticated operator requests 302 to /sign-in?callbackURL=<original path+query>; /sign-in itself is not in the matcher (no redirect loop)
- the guard is UX, not the boundary — the load-bearing check is the tRPC context (CAP-AUTH-03, coordinated with the trpc lens)
- the existing public-cache branch behavior for /d/ is byte-identical after the change (sprint-05/06 gates must stay green)

Touches capabilities: CAP-AUTH-01, CAP-AUTH-02

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

TDD red-first task — owns locked flow UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader. The flow AC (AC-1) is PRIMARY and its VERIFY equals the locked run_cmd verbatim; RED proof is the pre-sprint locked red log.

AC-1: The gate covers the operator routes and never touches the public reader  [PRIMARY]
  VERDICT[red-hat 2026-09-15]: PASS — matcher is exactly the four positive entries (proxy.ts:173); gate branch presence-only via getSessionCookie (proxy.ts:240-249), structurally disjoint from the /d/ branch; spec green in the live gate run, fresh artifact (UC-SHELL-01-the-auth-gate-...json, 09-15 13:28).
  VERDICT (red-hat re-review 2026-09-15): PASS — matcher exactly the four positive entries (proxy.ts:172-174); operator branch presence-gates ahead of the /d/ branch, structurally disjoint (proxy.ts:183-189,240-249); real spec auth-gate.spec.ts:136-341; live zone /chats,/library 302s re-verified 2026-09-15 (curl: 302 /sign-in?callbackURL=%2Fchats|%2Flibrary)
  GIVEN: the seeded harness Worker is up and the requesting context holds 0 session cookies
  WHEN:  GET /chats and /library with no session cookie; GET /d/share-e2e-figures twice, the second time with cookies blocked
  THEN:  operator routes 302 to /sign-in; public doc 200 with its title, 0 redirects, 0 Set-Cookie

  DESCRIPTION: GIVEN the seeded harness stack and a 0-cookie context, WHEN GET /chats and GET /library arrive with no session cookie while GET /d/share-e2e-figures runs twice (once normal, once with cookies blocked entirely), THEN both operator routes 302 to /sign-in and the public document returns 200 with 'Edge Inference Cost Curves' in the body, zero redirects, zero Set-Cookie headers on both public runs. DECLARED DEVIATION (locked in the flow desc): the content-bearing public half runs against the seeded local harness (where the fixture exists); the deployed zone — zero figure-bearing shared documents today — is proven at gate steps 14-16 for what it can honestly prove (302 operator routes; /d/ unchanged).

  FLOW_REF:             UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader
  TEST_TIER:            integration
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + seeded Postgres archive + local D1
  SURFACE_POLICY:       .spec/e2e-policy/surface.json
  TDD_STATE:            none
  TEST_FILE:            packages/web/e2e/sprint-07/auth-gate.spec.ts
  TEST_FUNCTION:        UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader
  VERIFY:               pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader"

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the auth middleware matcher is a no-op stub or too narrow, so `/chats` renders `200` ungated
    - the matcher is too broad and the public `/d/` path inherits the redirect, converting every stranger into a bounce
    - shared middleware sets a session cookie unconditionally on the public host, so the public response carries `1` Set-Cookie instead of `0`
  EVIDENCE: file_artifact (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + seeded Postgres archive + local D1
  CASES:
    - START_REF: harness_public_fixture
      ACTION (api_client): GET /chats with 0 session cookies; GET /library with 0 session cookies
      MUST_OBSERVE:
        - `/chats` answers `302` with Location `/sign-in?callbackURL=%2Fchats`
        - `/library` answers `302` with Location `/sign-in?callbackURL=%2Flibrary`
        - each operator route performs exactly `1` redirect
      MUST_NOT_OBSERVE:
        - `200` HTML on `/chats` delivered with 0 session cookies
        - empty Location header on either operator route
    - START_REF: harness_public_fixture
      ACTION (api_client): GET /d/share-e2e-figures with the same empty context
      MUST_OBSERVE:
        - HTTP `200`
        - body contains `Edge Inference Cost Curves`
        - `0` redirects on the public path
        - `0` `Set-Cookie` headers on the public response
      MUST_NOT_OBSERVE:
        - a `302` to sign-in on the public document path
        - an empty body on the public response
        - a `Set-Cookie` header on the public response
    - START_REF: harness_public_fixture
      ACTION (api_client): GET /d/share-e2e-figures again with cookies blocked entirely
      MUST_OBSERVE:
        - HTTP `200` again
        - body contains `Edge Inference Cost Curves` again
        - `0` redirects and `0` `Set-Cookie` headers on the second public run
      MUST_NOT_OBSERVE:
        - a `302` to sign-in on the cookies-blocked public run
        - an empty body on the cookies-blocked public run
        - a `Set-Cookie` header on the cookies-blocked public run

AC-2: A tampered or absent cookie yields a clean redirect — never a loop, a 500, or a leak
  VERDICT[red-hat 2026-09-15]: PASS — tampered-cookie 302 (no echo, no 500), exact deep-link callbackURL round trip, /sign-in 200 all asserted in the green spec run (auth-gate.spec.ts:259-324) against the held stack.
  VERDICT (red-hat re-review 2026-09-15): PASS (with the declared presence-only deviation) — gate keys on better-auth.session_token presence via getSessionCookie(request.headers), NO store read (proxy.ts:240-249); tampered session_data/deep-link//sign-in cases asserted (auth-gate.spec.ts:258-324); caveat: a present-but-garbage session_token passes the gate by design (UX-not-boundary) and NO spec case asserts that pass — see handoff concerns
  GIVEN: the operator branch is live in proxy.ts
  WHEN:  tampered-cookie GET /library, cookie-less deep link GET /library/<seeded documentId>, and GET /sign-in
  THEN:  clean 302s with exact callbackURL values; /sign-in 200; no 500, no loop, no cookie echo

  DESCRIPTION: GIVEN the expanded matcher, WHEN /library carries a garbage better-auth.session_data value, or a deep-linked /library/<seeded id> arrives with no cookie, or /sign-in itself is fetched, THEN the tampered case 302s cleanly to /sign-in without echoing the cookie and without a 500, the deep link round-trips its exact path in callbackURL, and /sign-in renders 200 (no redirect loop).

  FLOW_REF:             UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader
  TEST_TIER:            integration
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + local D1
  SURFACE_POLICY:       .spec/e2e-policy/surface.json
  TDD_STATE:            none
  TEST_FILE:            packages/web/e2e/sprint-07/auth-gate.spec.ts
  TEST_FUNCTION:        UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader
  VERIFY:               pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader"

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the tampered signed cookie crashes getSessionCookie, producing a `500` instead of a clean `302`
    - the gate redirects /sign-in itself, producing a redirect loop instead of a `200` render
    - the gate is omitted from the operator routes so the deep link renders `200` with no callbackURL round trip
  EVIDENCE: file_artifact (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + local D1
  CASES:
    - START_REF: harness_public_fixture
      ACTION (api_client): GET /library carrying a garbage `better-auth.session_data=tampered-value` cookie
      MUST_OBSERVE:
        - clean `302` to `/sign-in`
        - response status is `302`, not `500`
        - `0` occurrences of the tampered cookie value echoed in the Location header
      MUST_NOT_OBSERVE:
        - `500` internal error
        - a Location pointing back to `/library` (redirect loop)
        - the tampered `session_data` value echoed in the redirect
        - an empty Location header on the tampered-cookie response
    - START_REF: harness_public_fixture
      ACTION (api_client): GET /library/<seeded documentId> with 0 session cookies; GET /sign-in
      MUST_OBSERVE:
        - the deep link answers `302` with Location `/sign-in?callbackURL=%2Flibrary%2F<seeded documentId>`
        - the callbackURL value contains the literal `%2Flibrary%2F` followed by the seeded document id segment
        - `/sign-in` itself answers `200` HTML (not in the matcher — no loop)
      MUST_NOT_OBSERVE:
        - `200` document HTML on the cookie-less deep link
        - an empty callbackURL parameter
        - a `302` from `/sign-in` back to `/sign-in`

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | config.matcher in proxy.ts is exactly the positive allowlist ["/d/:token", "/", "/chats/:path*", "/library/:path*"] — no negative lookahead (risk 15) and no other entry. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader"` |
| TC-2 | The deployed zone's /chats and /library answer 302 to /sign-in?callbackURL=… after SHELL07-013's auth cutover deploy (gate step 14; observed 200 ungated TODAY — the deployed-leg RED). | AC-1 | `null (evidence_command)` |
| TC-3 | The operator branch performs no D1/store read in the middleware hot path — getSessionCookie (better-auth/cookies) signed-cookie validation only. | AC-2 | `null (evidence_command)` |

--------------------------------------------------------------------------------
READING LIST (max 5 — canonical pattern first)
--------------------------------------------------------------------------------

1. packages/web/proxy.ts [PRIMARY PATTERN]
   - Lines: 155-175
   - Focus: PRIMARY PATTERN — the carved matcher slot whose own comment names this sprint: re-add `/`, `/chats/:path*`, `/library/:path*` only when the session gate is real; never a negative lookahead
2. packages/web/proxy.ts
   - Lines: 236-304
   - Focus: the /d/ anonymous cache fill, identity-free header rebuild, and cache admission gate that must stay byte-identical after the operator branch lands
3. packages/web/worker/index.ts
   - Lines: 45-60
   - Focus: the delegation that made the RED: every non-/d/ path bypasses to vinext today, so the proxy gate is the only place a redirect can originate
4. packages/web/e2e/sprint-06/token-path-outcomes.spec.ts
   - Lines: 1-60
   - Focus: lane spec precedent — request-level assertions against the held harness Worker with artifact evidence
5. .spec/e2e-policy/surface.json
   - Lines: 1-40
   - Focus: the governing policy for this flow's spec: /d/share-e2e- navigation targets, product targets, and the fatal banned_patterns the spec must avoid

Coding standards: AGENTS.md

--------------------------------------------------------------------------------
GUARDRAILS / SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/proxy.ts
- packages/web/e2e/sprint-07/auth-gate.spec.ts
writeProhibited:
- Any file not explicitly listed above
supersedes: [] (no existing tests changed)

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS
--------------------------------------------------------------------------------

TDD red-first flow (FEATURE — locked flow owner):
1. Read the READING LIST primary pattern; run the VERIFY command against the pre-sprint
   state and confirm the locked red log's failure (the RED is already on record —
   never fabricate one).
2. Author the lane spec inside writeAllowed only; keep every assertion group INSIDE the
   single locked-flow test title (never 'journeys/…').
3. Implement the minimal proxy.ts change to green; no scope beyond writeAllowed.
4. Run typecheck + lint + the governed surface/coldboot checks.
5. Report per-AC RED→GREEN evidence, not 'done'.
Never: convert the matcher to a negative lookahead; read the store in the middleware
hot path; inject cookies, routes, or init scripts in the spec; or claim an AC without
its captured evidence output.

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)
--------------------------------------------------------------------------------

- Gate `tests`: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader"` -> exit 0, 1 passed, artifact written to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/UC-SHELL-01-the-auth-gate-covers-the-shell-and-never-touches-the-public-reader.json
- Gate `surface_policy`: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/surface.json --governed` -> exit 0
- Gate `coldboot_policy`: `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/auth-gate.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` -> exit 0
- Gate `typecheck`: `pnpm --filter @holocron/web exec tsc --noEmit` -> exit 0
- Gate `lint`: `pnpm --filter @holocron/web run lint` -> exit 0
- Gate `scope`: git diff --name-only ⊆ writeAllowed

--------------------------------------------------------------------------------
AGENT ASSIGNMENT
--------------------------------------------------------------------------------

- planner: betterauth-planner (auth domain planning; owns the locked proof bindings)
- implementer: betterauth-implementer (BetterAuth config, D1 adapter, handler mounting,
  route protection — TDD against real services, no stubs)
- reviewer: betterauth-reviewer (session security, plugin config, handler mounting, migration safety)

--------------------------------------------------------------------------------
EVIDENCE GATES (fast/cheap first)
--------------------------------------------------------------------------------

1. RED evidence (FEATURE tasks: per-AC TDD_STATE history shows red before green)
2. One test per AC; behavior tests, not implementation tests
3. All AC proofs pass: pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader"
4. Type check: pnpm --filter @holocron/web exec tsc --noEmit -> exit 0
5. Lint: pnpm --filter @holocron/web run lint -> exit 0
6. Scope: git diff --name-only ⊆ writeAllowed
7. Integration/E2E coverage: PRIMARY AC tier is integration/e2e (no unit PRIMARY)
8. Scenario un-fakeable: validate_scenario.py exit 0 on the contract below; the PRIMARY
   proof was watched RED against the pre-sprint state (locked red logs); captured
   evidence shows the seeded MUST_OBSERVE values, not 'tests passed'
9. Functional-flow ownership: VERIFY equals the locked run_cmd; test_file/test_function
   resolve; the REQUIREMENT-CONTRACT below carries identical proof fields

--------------------------------------------------------------------------------
REVIEW CRITERIA (for betterauth-reviewer)
--------------------------------------------------------------------------------

Must pass:
- One proof per AC; proofs verify behavior (redirects, callbackURL round trip, zero
  Set-Cookie on public paths)
- FEATURE tasks: RED evidence present in TDD_STATE history
- Minimal implementation; no gold-plating; SCOPE respected
- Pattern consistent with the READING LIST primary pattern
Should verify:
- No secret VALUE reaches a file, log, or artifact (names only)
- Session security: matcher stays a positive allowlist of exactly the four entries;
  no store read in the middleware hot path; /d/ branch byte-identical (sprint-05/06
  cache gates stay green); a garbage cookie yields a clean 302, never a 500 or a loop
Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: SHELL07-001
Blocks:     SHELL07-007
Parallel:   SHELL07-005, SHELL07-006 (same wave B — no shared write paths)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

merge_note: MERGE NOTE: absorbs nextjs-planner SHELL07-001 (the same proxy.ts task at 5 pts). Estimate 5 = the union's surviving estimate: the merged scope carries nextjs's explicit vinext-redirect-must-actually-happen proof obligation and the stale-comment fix alongside betterauth's getSessionCookie/no-store-read contract and lane spec.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The browser sign-in flow and sign-out wiring (SHELL07-007)
- The BetterAuth server mount the gate validates cookies against (SHELL07-001)
- The session-carrying /d/ cache byte-identity regression (SHELL07-011) and the deployed-zone cutover (SHELL07-013)

<!-- REQUIREMENT-CONTRACT v1
{
 "version": "1",
 "task_id": "SHELL07-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "harness_public_fixture": {
   "description": "Managed e2e harness stack: the real built vinext Worker served by wrangler-local workerd on 127.0.0.1:8788 with the real Hono origin on 127.0.0.1:4111 behind it, local D1 auth state, and the seeded archive; the public document exists at token share-e2e-figures; the requesting context holds 0 session cookies",
   "seed_method": "cli",
   "records": [
    "`holo.ts seed:e2e --reset` publishes 1 document with 5 figures at token `share-e2e-figures` (title `Edge Inference Cost Curves`)",
    "no operator session exists in the requesting context (0 session cookies)",
    "pre-sprint RED anchor: the proxy matcher on disk is exactly `[\"/d/:token\"]` and GET /chats answers `200`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "GIVEN the seeded harness stack and a 0-cookie context, WHEN GET /chats and GET /library arrive with no session cookie while GET /d/share-e2e-figures runs twice (once normal, once with cookies blocked entirely), THEN both operator routes 302 to /sign-in and the public document returns 200 with 'Edge Inference Cost Curves' in the body, zero redirects, zero Set-Cookie headers on both public runs. DECLARED DEVIATION (locked in the flow desc): the content-bearing public half runs against the seeded local harness (where the fixture exists); the deployed zone — zero figure-bearing shared documents today — is proven at gate steps 14-16 for what it can honestly prove (302 operator routes; /d/ unchanged).",
   "maps_to_ac": null,
   "primary": true,
   "flow_ref": "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader",
   "test_file": "packages/web/e2e/sprint-07/auth-gate.spec.ts",
   "test_function": "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep \"UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader\"",
   "test_tier": "integration",
   "verification_service": "built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + seeded Postgres archive + local D1",
   "surface_policy": ".spec/e2e-policy/surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + seeded Postgres archive + local D1",
    "negative_control": {
     "would_fail_if": [
      "the auth middleware matcher is a no-op stub or too narrow, so `/chats` renders `200` ungated",
      "the matcher is too broad and the public `/d/` path inherits the redirect, converting every stranger into a bounce",
      "shared middleware sets a session cookie unconditionally on the public host, so the public response carries `1` Set-Cookie instead of `0`"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "harness_public_fixture",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /chats with 0 session cookies",
        "GET /library with 0 session cookies"
       ]
      },
      "end_state": {
       "must_observe": [
        "`/chats` answers `302` with Location `/sign-in?callbackURL=%2Fchats`",
        "`/library` answers `302` with Location `/sign-in?callbackURL=%2Flibrary`",
        "each operator route performs exactly `1` redirect"
       ],
       "must_not_observe": [
        "`200` HTML on `/chats` delivered with 0 session cookies",
        "empty Location header on either operator route"
       ]
      }
     },
     {
      "start_ref": "harness_public_fixture",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /d/share-e2e-figures with the same empty context"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP `200`",
        "body contains `Edge Inference Cost Curves`",
        "`0` redirects on the public path",
        "`0` `Set-Cookie` headers on the public response"
       ],
       "must_not_observe": [
        "a `302` to sign-in on the public document path",
        "an empty body on the public response",
        "a `Set-Cookie` header on the public response"
       ]
      }
     },
     {
      "start_ref": "harness_public_fixture",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /d/share-e2e-figures again with cookies blocked entirely"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP `200` again",
        "body contains `Edge Inference Cost Curves` again",
        "`0` redirects and `0` `Set-Cookie` headers on the second public run"
       ],
       "must_not_observe": [
        "a `302` to sign-in on the cookies-blocked public run",
        "an empty body on the cookies-blocked public run",
        "a `Set-Cookie` header on the cookies-blocked public run"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "GIVEN the expanded matcher, WHEN /library carries a garbage better-auth.session_data value, or a deep-linked /library/<seeded id> arrives with no cookie, or /sign-in itself is fetched, THEN the tampered case 302s cleanly to /sign-in without echoing the cookie and without a 500, the deep link round-trips its exact path in callbackURL, and /sign-in renders 200 (no redirect loop).",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader",
   "test_file": "packages/web/e2e/sprint-07/auth-gate.spec.ts",
   "test_function": "UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep \"UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader\"",
   "test_tier": "integration",
   "verification_service": "built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + local D1",
   "surface_policy": ".spec/e2e-policy/surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + local D1",
    "negative_control": {
     "would_fail_if": [
      "the tampered signed cookie crashes getSessionCookie, producing a `500` instead of a clean `302`",
      "the gate redirects /sign-in itself, producing a redirect loop instead of a `200` render",
      "the gate is omitted from the operator routes so the deep link renders `200` with no callbackURL round trip"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "harness_public_fixture",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library carrying a garbage `better-auth.session_data=tampered-value` cookie"
       ]
      },
      "end_state": {
       "must_observe": [
        "clean `302` to `/sign-in`",
        "response status is `302`, not `500`",
        "`0` occurrences of the tampered cookie value echoed in the Location header"
       ],
       "must_not_observe": [
        "`500` internal error",
        "a Location pointing back to `/library` (redirect loop)",
        "the tampered `session_data` value echoed in the redirect",
        "an empty Location header on the tampered-cookie response"
       ]
      }
     },
     {
      "start_ref": "harness_public_fixture",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/<seeded documentId> with 0 session cookies",
        "GET /sign-in"
       ]
      },
      "end_state": {
       "must_observe": [
        "the deep link answers `302` with Location `/sign-in?callbackURL=%2Flibrary%2F<seeded documentId>`",
        "the callbackURL value contains the literal `%2Flibrary%2F` followed by the seeded document id segment",
        "`/sign-in` itself answers `200` HTML (not in the matcher — no loop)"
       ],
       "must_not_observe": [
        "`200` document HTML on the cookie-less deep link",
        "an empty callbackURL parameter",
        "a `302` from `/sign-in` back to `/sign-in`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "config.matcher in proxy.ts is exactly the positive allowlist [\"/d/:token\", \"/\", \"/chats/:path*\", \"/library/:path*\"] — no negative lookahead (risk 15) and no other entry.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/auth-gate.spec.ts --project=chromium --grep \"UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader\"",
   "evidence_command": "the flow test fails if the matcher regresses in either direction (operator route ungated, or /d/ captured)"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The deployed zone's /chats and /library answer 302 to /sign-in?callbackURL=… after SHELL07-013's auth cutover deploy (gate step 14; observed 200 ungated TODAY — the deployed-leg RED).",
   "maps_to_ac": "AC-1",
   "verify": null,
   "evidence_command": "curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\\n' https://docs.holocrnlib.com/chats and the same against /library",
   "evidence_expected": "302 https://docs.holocrnlib.com/sign-in?callbackURL=%2Fchats and 302 …callbackURL=%2Flibrary (executed at gate step 14 after SHELL07-013's deploy; no local proof exists for this TC by design — the deployed leg is 013's theatre)"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The operator branch performs no D1/store read in the middleware hot path — getSessionCookie (better-auth/cookies) signed-cookie validation only.",
   "maps_to_ac": "AC-2",
   "verify": null,
   "evidence_command": "review check: proxy.ts's operator branch contains no database/ctx.context.internalAdapter call — the tampered-cookie case in the flow spec would 500 or slow-respond if validation hit the store",
   "evidence_expected": "reviewer confirms code shape; the flow test's tampered-cookie case stays a fast clean 302"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-004",
  "commit_sha": "752fa141547c1aaed2381add60b946a1910ea846",
  "done": "Landed on main as d41ea480148ee61f8b0d56ac0972ddaf36e29069: packages/web/proxy.ts now carries the four-entry positive matcher allowlist and an operator branch ahead of the byte-identical /d/ cache branch that presence-checks the BetterAuth session-token cookie via getSessionCookie(request.headers) with zero store reads and 302s to /sign-in?callbackURL=<path+query>, and packages/web/e2e/sprint-07/auth-gate.spec.ts holds every AC-1/AC-2 sweep inside the single locked-flow test title, with RED (GET /chats 200 ungated) and GREEN (1 passed) evidence plus the flow artifact committed under .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/ and the standing sprint-05/06 /d/ gates re-proven green (8/8) against the same held harness.",
  "deviations": [
    "The task prose says the gate 'validates the signed session_data cookie with getSessionCookie', but in the installed better-auth 1.7.4 getSessionCookie reads better-auth.session_token by default and is presence-only (getCookieCache is the signature-verifying session_data reader and needs the secret), so the gate keys on session_token presence — every AC-2 observable still holds because a context carrying only a tampered session_data holds no session token and still lands on the clean 302 — rationale documented at packages/web/proxy.ts:212-226.",
    "The task claimed the pre-sprint locked red log was 'already on record', but it existed nowhere on disk (worktree or main checkout .tmp), so I produced the RED by authoring the spec first and running the locked run_cmd against the pre-sprint proxy, observing exactly the recorded anchor failure (GET /chats 200) and saving it to the declared red_proof path.",
    "The spec asserts the redirect Location's path+query rather than the full absolute value and drives follow-ups through the harness base URL, because wrangler dev's custom-domain emulation rewrites request.url to https://docs.holocrnlib.com so the Location arrives absolute on that host and following it verbatim would leave the harness for the deployed zone."
  ],
  "concerns": [
    "The gate is presence-only by design: a present-but-garbage better-auth.session_token passes it and renders the operator shell, which is inside the task's 'UX, not the boundary' contract but means nothing downstream may treat middleware-passed as authenticated (packages/web/proxy.ts:212).",
    "The local redirect Location host is docs.holocrnlib.com (emulation artifact of request.url); in production the same code yields the correct absolute URL, so SHELL07-013's deployed-leg curl should confirm the https apex form rather than assume it.",
    "The local BetterAuth singleton has no BETTER_AUTH_URL in the harness .dev.vars, so local cookie naming (__Secure- prefix or not) derives from the rewritten host and was never observed in this task (no sign-in was performed) — SHELL07-007's browser sign-in will be the first live check, and getSessionCookie handles both names so the gate is agnostic.",
    "The standing sprint-05/06 specs fail 8-for-8 when run standalone against a held harness without the harness-exported env (E2E_ORIGIN_URL pointing at the relocated origin port when 4111 is busy, E2E_ORIGIN_REQUEST_LOG, and the ambient HOLO_KEY_MCP which wins over the default) — those failures are environmental, not regressions."
  ],
  "findings": [
    "better-auth 1.7.4 exports two distinct cookie helpers — getSessionCookie (sync, presence-only, session_token, __Secure- name checked first) and getCookieCache (async, signature-verifying, session_data, chunk-aware, requires secret) — and the task prose conflated them.",
    "vinext runs proxy.ts for the expanded matcher and NextResponse.redirect(url, 302) produces a real 302 with an absolute Location, discharging the merge note's 'vinext-redirect-must-actually-happen' proof obligation (observed live: /chats 302, one-hop settle to 200).",
    "The pre-sprint scaffold commit a053c96a1 already carries /sign-in, /chats, and /library pages, so AC-2's '/sign-in answers 200' was satisfiable without SHELL07-002/003 landing.",
    "The e2e harness relocates the origin off 4111 whenever it is occupied (a foreign service held it this session) while the specs default to 127.0.0.1:4111, so any standalone spec run must inherit the harness env or it probes the wrong service.",
    "Tracked sprint-05/06 lane artifacts under .tmp get rewritten by every standing-gate run and had to be reverted post-run to keep the task diff inside writeAllowed."
  ],
  "scope_impact": [
    { "target": "SHELL07-007", "found": "The gate now bounces cookie-less operators to /sign-in?callbackURL=<path+query> with the exact encoded path+query", "change": "The sign-in page must consume the callbackURL parameter on success, and its POST to /api/auth/sign-in/email stays outside the matcher so the gate cannot interfere" },
    { "target": "SHELL07-006", "found": "The proxy gate passes on session_token presence alone, so a garbage-but-present token reaches the operator routes", "change": "The tRPC context must remain the load-bearing D1-backed session validation (CAP-AUTH-03) and must not assume middleware-gated equals authenticated" },
    { "target": "SHELL07-005", "found": "The harness .dev.vars provisioning carries only ORIGIN_BASE_URL and the CF tuple, leaving BETTER_AUTH_URL and BETTER_AUTH_SECRET unset locally", "change": "Its dev-vars provisioning should pin BETTER_AUTH_URL (and the secret) so local cookie naming and baseURL are deterministic across local and deployed" },
    { "target": "SHELL07-013", "found": "TC-2's deployed-leg expectation is a 302 whose Location this code builds absolutely from request.url", "change": "The gate-step-14 curl should assert the full https://docs.holocrnlib.com/sign-in?callbackURL=%2Fchats form, and capture the deployed 200-ungated RED before the cutover deploy since no such log exists on disk" },
    { "target": "SHELL07-011", "found": "The /d/ branch is byte-identical and all eight standing sprint-05/06 gates passed against the new proxy", "change": "Nothing — its session-carrying /d/ regression proceeds on an unchanged base" },
    { "target": "GATE:UC-SHELL-01/the-auth-gate-covers-the-shell-and-never-touches-the-public-reader", "found": "The declared red log, green artifact, and cycle evidence all exist at the human-flows.json paths", "change": "Nothing — the flow's evidence contract is satisfied" }
  ],
  "feedback": [
    "The boundary contract's phrase 'validates the signed session_data cookie via getSessionCookie' is not implementable as written in better-auth 1.7.4 and should name the helper's real semantics (session_token presence) so implementers do not discover the conflation mid-task.",
    "The task asserted the pre-sprint red log was on record when it was not, so the task template should either commit that artifact at planning time or explicitly instruct the implementer to generate it the way this cycle did.",
    "AC-2 tampers only session_data (which the gate never reads); adding a tampered session_token case with the explicit expectation that it passes the gate (UX-not-boundary) would preempt a reviewer mistaking that pass for a security hole.",
    "The standing-gates requirement would be far cheaper to honor if the task named the harness-exported env (E2E_ORIGIN_URL, E2E_ORIGIN_REQUEST_LOG, ambient HOLO_KEY_MCP) needed to run those specs against a held harness."
  ]
}
```
