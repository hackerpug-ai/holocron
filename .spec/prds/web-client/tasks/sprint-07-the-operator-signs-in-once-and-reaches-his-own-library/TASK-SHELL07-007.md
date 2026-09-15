================================================================================
TASK: SHELL07-007 - Real sign-in and sign-out wiring: lib/auth-client.ts, the /sign-in flow with callbackURL round trip, session read in the (app) shell
================================================================================

TASK_ID:     SHELL07-007
SPRINT:      sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:   FEATURE
STATUS:     Completed

Commit: f0b5546a39e9b120772a12fe45e327a07d74bbea
PRIORITY:    P0
POINTS:      5
WAVE:        C
AGENT:       planner=betterauth-planner | implementer=betterauth-implementer | reviewer=betterauth-reviewer
PROPOSED-BY: betterauth-planner
TDD_MODE:    red_first
RED_GREEN_REQUIRED: yes
PROGRESS:    0/2 ACs complete

RUNTIME_COMMANDS:
  test:      pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"
  typecheck: pnpm --filter @holocron/web exec tsc --noEmit
  lint:      pnpm --filter @holocron/web run lint

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

The built screens are props-driven stubs: signIn() always fails ((auth)/actions.ts:6-11 returns backend-unreachable), and nothing signs out because nothing signs in. Create lib/auth-client.ts (createAuthClient from better-auth/react, baseURL from the window origin — no server imports). Replace the stub server action chain: a small client SignInPanel under (auth)/sign-in/ reads callbackURL from searchParams, calls authClient.signIn.email inside SignInScreen's existing onSignIn callback, and routes to the callback destination (default `/`, which the routing contract redirects to /chats); delete or repurpose (auth)/actions.ts. Add data-testid="sign-in-form" to SignInScreen's form (the operator-surface policy's product target — visual contract untouched). In (app)/layout.tsx, read the session server-side via auth.api.getSession and surface the operator identity plus a sign-out affordance wired to authClient.signOut (keep the edit to the session read + identity/sign-out surface only — SHELL07-010 wraps this layout with the tRPC provider island later). Author the lane spec packages/web/e2e/sprint-07/operator-sign-in.spec.ts (test title exactly `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`): sign-in through the real form from a 0-cookie context, the six switches, the three hard reloads, the /library 19-titled-rows assertion, and the sign-out group (sign out via the shell affordance, land on /sign-in, revisit /chats → redirected) — no cookie injection anywhere; Set-Cookie happens through the form. The ONE observable: gate step 2 — one sign-in reaches the destinations and survives the reloads. RED FIRST: the locked red log (.tmp/sprint-07-…/e2e-evidence/UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.red.log) shows this exact run_cmd failing pre-sprint — the stub server action returns { ok: false, reason: "backend-unreachable" } and no operator account exists in any store.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- NEVER inject the session — no addCookies, no route interception, no non-empty storageState; the cookie arrives ONLY through the real form submit and BetterAuth's Set-Cookie (banned patterns are fatal)
- The spec's ONE test title is exactly 'UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload' — never a title containing 'journeys/' (harness pass 1 greps it out) — and every assertion group of both ACs lives INSIDE that single test so the locked verify command proves them
- SignInScreen's props contract and visual states are preserved — wiring plus data-testid="sign-in-form" only, no redesign; the browser's only auth import is lib/auth-client.ts
- Sign-out must hit the real POST /api/auth/sign-out (D1 row deleted) before routing — a client-side cookie clear alone is a CAP-AUTH-04 failure
- DECLARED DEVIATION, do not assert: AC-2's destination-STATE preservation (the Chats draft `pricing tiers question` and the `infrastructure` chip surviving round trips) — no state container exists yet; Sprint 08 supersedes and asserts it. The archive count asserted is `19`, not the scenario end-state's 200

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

**Objective / success state:** One real form sign-in at /sign-in lands the operator at /chats and keeps both destinations authenticated across switches and reloads; sign-out ends the session server-side.

Boundary contracts (from the merged promotion — binding):

- the browser's only auth import is lib/auth-client.ts (createAuthClient from better-auth/react) — no fetch hand-rolled against /api/auth from components
- sign-in honors ?callbackURL= through the gate redirect and the post-sign-in navigation, so a deep link survives the trip through sign-in
- sign-out calls the real POST /api/auth/sign-out (session row deleted server-side, both cookies expired) then routes to /sign-in — never a client-side cookie clear alone
- SignInScreen's existing props contract and visual states are preserved; the change is wiring plus a stable data-testid on the form, not a redesign
- the (app) layout performs its session read via auth.api.getSession({ headers }) and feeds the shell user identity; a null session renders no operator chrome

Touches capabilities: CAP-AUTH-01, CAP-AUTH-04

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

TDD red-first task — owns locked flow UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload. The flow AC (AC-1) is PRIMARY and its VERIFY equals the locked run_cmd verbatim; RED proof is the pre-sprint locked red log.

AC-1: One sign-in reaches both destinations and survives a reload  [PRIMARY]
  VERDICT[red-hat 2026-09-15]: PASS — flow artifact (09-15 13:32): postSignInPath /chats, 2 better-auth cookies, 6 switches with 0 sign-in visits / 0 401s, 3/3 reloads authenticated, library rowCount 19 with titled rows; sign-in is the real authClient.signIn.email (SignInPanel.tsx:25), stub server action deleted ((auth)/actions.ts gone).
  GIVEN: the harness Worker is held with the seeded operator in D1 and the gate live, and the browser context holds 0 cookies
  WHEN:  sign in through the real form, switch destinations six times, hard-reload three routes, then open /library
  THEN:  route is /chats post-sign-in; 0 sign-in visits across 6 switches; all 3 reloads authenticated; 19 titled rows on /library

  DESCRIPTION: GIVEN the seeded harness and a 0-cookie browser, WHEN the operator signs in through the real form at /sign-in with operator@holocron.local, THEN the post-sign-in route is /chats, six chats/library destination switches produce zero visits to /sign-in and zero 401s, three hard reloads (chats, library, a document route) all stay authenticated, and /library lists exactly 19 document rows titled from the seeded archive. DECLARED DEVIATIONS (locked in the flow desc): the archive count is 19, not the scenario end-state's 200 (the seed writes 19; the roadmap's 17 was the category count); AC-2's destination-STATE observables (draft text `pricing tiers question`, the `infrastructure` chip) are NOT asserted — no state container exists yet, Sprint 08 supersedes and asserts them. The no-401 and no-sign-in-redirect-after-reload negatives ARE asserted.

  FLOW_REF:             UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload
  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + real Hono origin (127.0.0.1:4111) + local D1 session store + seeded 19-document Postgres archive
  SURFACE_POLICY:       .spec/e2e-policy/operator-shell-surface.json
  TDD_STATE:            none
  TEST_FILE:            packages/web/e2e/sprint-07/operator-sign-in.spec.ts
  TEST_FUNCTION:        UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload
  VERIFY:               pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the sign-in path is still the stub server action, so the form returns `backend-unreachable` and the route never leaves `/sign-in`
    - the session cookie is not persisted (or is injected rather than earned), so a hard reload lands on a static sign-in page instead of the authenticated destination
    - navigation remounts a disconnected shell that bounces to `/sign-in` mid-sequence, producing `1` or more sign-in visits across the 6 switches
  EVIDENCE: screenshot (required_capture=true)
  TIER: visible | TEST_TIER: e2e | TOPOLOGY: single-node
  VERIFICATION_SERVICE: real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + real Hono origin (127.0.0.1:4111) + local D1 session store + seeded 19-document Postgres archive
  CASES:
    - START_REF: seeded_operator
      ACTION (user): open /sign-in in a 0-cookie context; submit operator@holocron.local / holocron-e2e-operator through the real form (data-testid `sign-in-form`)
      MUST_OBSERVE:
        - the post-sign-in route is `/chats`
        - the browser carries `2` better-auth cookies set by the server through the form submit
        - the stub error copy `Your holocron is unreachable right now` does NOT appear
      MUST_NOT_OBSERVE:
        - the route remaining `/sign-in` after submit
        - 0 better-auth cookies after a successful submit
        - the stub reason `backend-unreachable` rendered on the screen
    - START_REF: seeded_operator
      ACTION (user): switch between /chats and /library six times via the persistent navigation
      MUST_OBSERVE:
        - `0` visits to `/sign-in` across the `6` destination switches
        - `0` `401` responses during the sequence
      MUST_NOT_OBSERVE:
        - `1` or more sign-in route visits across the switches
        - any `401` response during the sequence
        - an empty navigation history with `0` recorded switches
    - START_REF: seeded_operator
      ACTION (user): hard-reload /chats; hard-reload /library; hard-reload a document route
      MUST_OBSERVE:
        - all `3` hard reloads render the authenticated destination
        - `0` redirects to `/sign-in` after any of the 3 reloads
      MUST_NOT_OBSERVE:
        - a redirect to `/sign-in` after any reload
        - 0 of the 3 reloads landing on the authenticated destination
    - START_REF: seeded_operator
      ACTION (user): open /library and read the document rows
      MUST_OBSERVE:
        - exactly `19` document rows on `/library`
        - row titles match the seeded archive by title (`Edge Inference Cost Curves` present among the 19)
      MUST_NOT_OBSERVE:
        - 0 document rows on `/library` (the stub's empty list)
        - an empty library view with no result count

AC-2: Sign-out ends the session server-side and the deep link survives the trip
  VERDICT[red-hat 2026-09-15]: PASS — real awaited POST /api/auth/sign-out before routing (lib/auth-client.ts:38-48); artifact: signOutStatus 200, both cookies epoch-expired on the wire, 0 live jar cookies, /chats revisit -> /sign-in, deep link round-trips its exact path. (The D1-row-deletion half is TASK-SHELL07-001 AC-3's captured curl proof.)
  GIVEN: the operator is signed in on /library after AC-1's sequence
  WHEN:  sign out via the shell affordance, revisit /chats, then take a signed-out deep link through a fresh sign-in
  THEN:  route /sign-in after sign-out; /chats 302 on revisit; deep link lands on its own route after the trip

  DESCRIPTION: GIVEN the signed-in operator, WHEN the shell's sign-out affordance fires, THEN the app calls the real POST /api/auth/sign-out (D1 session row deleted), both cookies expire, and the route lands on /sign-in; WHEN /chats is revisited, THEN it 302s to sign-in; WHEN a signed-out deep link to /library/<seeded documentId> is followed by a real sign-in, THEN the operator lands back on the deep-linked route. (The curl replay proof that a captured token is dead after sign-out is gate step 6, asserted by SHELL07-001 AC-3.)

  FLOW_REF:             UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload
  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + local D1 session store (session row deleted server-side)
  SURFACE_POLICY:       .spec/e2e-policy/operator-shell-surface.json
  TDD_STATE:            none
  TEST_FILE:            packages/web/e2e/sprint-07/operator-sign-in.spec.ts
  TEST_FUNCTION:        UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload
  VERIFY:               pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - sign-out only clears the cookie client-side, leaving the D1 session row alive so the shell still renders authenticated after sign-out
    - the sign-out affordance is a stub no-op that routes to `/sign-in` while the session persists
    - callbackURL is dropped on the sign-in trip, so the deep link lands on `/chats` instead of the deep-linked route
  EVIDENCE: screenshot (required_capture=true)
  TIER: visible | TEST_TIER: e2e | TOPOLOGY: single-node
  VERIFICATION_SERVICE: real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + local D1 session store (session row deleted server-side)
  CASES:
    - START_REF: seeded_operator
      ACTION (user): trigger the shell's sign-out affordance; revisit /chats
      MUST_OBSERVE:
        - the route lands on `/sign-in` after sign-out
        - the revisit of `/chats` is redirected to the sign-in route
        - both better-auth cookies carry a past expiry (`Expires=Thu, 01 Jan 1970` shape)
      MUST_NOT_OBSERVE:
        - the operator shell still rendering after sign-out
        - an empty response from the sign-out call
        - the `/chats` revisit rendering `200` authenticated content
    - START_REF: seeded_operator
      ACTION (user): signed out, open the deep link /library/<seeded documentId>; sign in through the real form when the gate redirects to /sign-in?callbackURL=…
      MUST_OBSERVE:
        - the deep link redirects to `/sign-in?callbackURL=%2Flibrary%2F<seeded documentId>` while signed out
        - after the real sign-in the operator lands on `/library/<seeded documentId>` — the deep-linked route itself
      MUST_NOT_OBSERVE:
        - the post-sign-in route landing on `/chats` instead of the deep link
        - an empty callbackURL on the gate redirect
        - 0 redirects on the signed-out deep link

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | The sign-in cookie arrives only through the real form: the spec's source contains no addCookies/route interception/non-empty storageState, and the surface checker (gate step 4) passes both governed checks on this spec. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` |
| TC-2 | The (app) layout performs its session read via auth.api.getSession({ headers }) and surfaces the operator identity plus the sign-out affordance; a null session renders no operator chrome (the CAP-AUTH-03 belt behind the gate). | AC-2 | `null (evidence_command)` |
| TC-3 | The sign-out leg observed by curl at gate step 6 — sign-out expires both cookies to the epoch and the captured session_token replays to null — holds with this task's wiring in place (the assertion itself is SHELL07-001 AC-3's). | AC-2 | `null (evidence_command)` |

--------------------------------------------------------------------------------
READING LIST (max 5 — canonical pattern first)
--------------------------------------------------------------------------------

1. packages/web/components/screens/SignInScreen.tsx [PRIMARY PATTERN]
   - Lines: 1-30
   - Focus: PRIMARY PATTERN — the props-driven screen whose onSignIn contract and 4 visual states are preserved; the change is wiring plus the data-testid hook
2. packages/web/app/(auth)/actions.ts
   - Lines: 1-12
   - Focus: the stub being replaced — the always-failing signIn() that is the sprint's RED anchor
3. packages/web/app/(app)/layout.tsx
   - Lines: 16-40
   - Focus: the (app) layout's TODO(data-wiring) shell-data slot where the server-side session read and operator identity land
4. packages/web/playwright.config.ts
   - Lines: 9-30
   - Focus: no webServer block — specs run against the already-held Worker; two projects; the journeys/ pass-1 grep the test title must avoid
5. packages/web/e2e/sprint-06/circulating-links.spec.ts
   - Lines: 1-60
   - Focus: lane spec precedent — browser-level flow specs against the held harness with artifact evidence

Coding standards: AGENTS.md, brain/docs/REACT-RULES.md, brain/docs/THEME-RULES.md

--------------------------------------------------------------------------------
GUARDRAILS / SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/lib/auth-client.ts
- packages/web/app/(auth)/actions.ts
- packages/web/app/(auth)/sign-in/page.tsx
- packages/web/app/(auth)/sign-in/SignInPanel.tsx
- packages/web/components/screens/SignInScreen.tsx
- packages/web/app/(app)/layout.tsx
- packages/web/e2e/sprint-07/operator-sign-in.spec.ts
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
2. Author the lane spec inside writeAllowed only; keep every assertion group of both
   ACs INSIDE the single locked-flow test title (never 'journeys/…').
3. Implement the minimal wiring to green (auth-client, SignInPanel, layout session
   read); no scope beyond writeAllowed.
4. Run typecheck + lint + the governed surface/coldboot checks.
5. Report per-AC RED→GREEN evidence, not 'done'.
Never: inject the session (addCookies/route interception/non-empty storageState); clear
cookies client-side for sign-out; redesign SignInScreen; or claim an AC without its
captured evidence output.

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)
--------------------------------------------------------------------------------

- Gate `tests`: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` -> exit 0, 1 passed, artifact written to .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.json
- Gate `gate_step_6_signout_replay`: `curl -s -c /tmp/s07.jar -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email … && curl -s -b /tmp/s07.jar -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-out | head -20 && curl -s -w '\n%{http_code}\n' -H "Cookie: better-auth.session_token=…" http://127.0.0.1:8788/api/auth/get-session` -> epoch-expiring set-cookie lines; replay prints null then 200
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
3. All AC proofs pass: pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"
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
- One proof per AC; proofs verify behavior (post-sign-in route, reload survival, 19
  titled rows, server-side sign-out, deep-link round trip)
- FEATURE tasks: RED evidence present in TDD_STATE history
- Minimal implementation; no gold-plating; SCOPE respected
- Pattern consistent with the READING LIST primary pattern
Should verify:
- No session injection anywhere in the spec (addCookies/route interception/non-empty
  storageState are fatal banned patterns)
- Session security: the browser's only auth import is lib/auth-client.ts; sign-out hits
  the real POST /api/auth/sign-out before routing; the (app) layout renders no operator
  chrome on a null session
Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: SHELL07-001, SHELL07-004, SHELL07-005
Blocks:     none (no task lists SHELL07-007 in depends_on)
Parallel:   SHELL07-008, SHELL07-009 (same wave C — no shared write paths)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

merge_note: MERGE NOTE: absorbs nextjs-planner SHELL07-002 (sign-in wiring, 5) and SHELL07-003 ((app) layout session belt + device-call tolerance, 3) — three proposals, one file cluster. Wiring philosophy follows the primary lens (browser-direct authClient; CAP-AUTH-01 hop 2 is 'browser POSTs /api/auth/sign-in/email'); nextjs's callbackURL capture, data-testid contract, and layout tolerance wrap fold in as requirements.

orchestrator_flag: Wave-order note: TC-1's governed policy checks depend on SHELL07-012's policy files (wave E). The locked flow-1 record names surface_policy .spec/e2e-policy/operator-shell-surface.json and coldboot_policy .spec/e2e-policy/operator-coldboot.json, but gate step 4 as committed runs e2e_surface_check with --policy .spec/e2e-policy/operator-surface.json and coldboot_check with --policy .spec/e2e-policy/operator-coldboot.json — THREE names for two files across the committed artifacts, and SHELL07-012's write_allowed contains only operator-shell-surface.json (coldboot.json is reused as-is per the 2-1 ruling). The orchestrator should reconcile gate step 4's policy paths with human-flows.json + SHELL07-012 before the gate runs: the consistent set implied by the locked flows and 012's write boundary is operator-shell-surface.json (new, 012) + coldboot.json (reused). I did not re-litigate the ruling; this is a name-drift flag only.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- AC-2's destination-STATE preservation (Chats draft text, Library chip round trips) — Sprint 08 supersedes and asserts it (declared deviation)
- The tRPC client island and the /library data wiring that fills the 19 rows (SHELL07-010 — the row test ids land there)
- The operator surface-policy files (SHELL07-012) and the deployed-zone cutover (SHELL07-013)

<!-- REQUIREMENT-CONTRACT v1
{
 "version": "1",
 "task_id": "SHELL07-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "seeded_operator": {
   "description": "Managed e2e harness stack with the gate live: local D1 holds exactly 1 operator account (operator@holocron.local / holocron-e2e-operator) bootstrapped through BetterAuth's real sign-up endpoint with a real scrypt hash; device Postgres holds the seeded archive of 19 documents; proxy.ts's operator session gate is live; the browser context starts with 0 cookies and 0 storage entries",
   "seed_method": "public_api",
   "records": [
    "POST /api/auth/sign-up/email created 1 operator account in local D1 (real scrypt hash, never a SQL insert)",
    "`holo.ts seed:e2e --reset` wrote 19 document rows (17 category-cycled + the long-form and revocable fixtures)",
    "the browser context starts with 0 cookies and 0 storage entries"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "GIVEN the seeded harness and a 0-cookie browser, WHEN the operator signs in through the real form at /sign-in with operator@holocron.local, THEN the post-sign-in route is /chats, six chats/library destination switches produce zero visits to /sign-in and zero 401s, three hard reloads (chats, library, a document route) all stay authenticated, and /library lists exactly 19 document rows titled from the seeded archive. DECLARED DEVIATIONS (locked in the flow desc): the archive count is 19, not the scenario end-state's 200 (the seed writes 19; the roadmap's 17 was the category count); AC-2's destination-STATE observables (draft text `pricing tiers question`, the `infrastructure` chip) are NOT asserted — no state container exists yet, Sprint 08 supersedes and asserts them. The no-401 and no-sign-in-redirect-after-reload negatives ARE asserted.",
   "maps_to_ac": null,
   "primary": true,
   "flow_ref": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload",
   "test_file": "packages/web/e2e/sprint-07/operator-sign-in.spec.ts",
   "test_function": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"",
   "test_tier": "e2e",
   "verification_service": "real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + real Hono origin (127.0.0.1:4111) + local D1 session store + seeded 19-document Postgres archive",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "topology": "single-node",
    "verification_service": "real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + real Hono origin (127.0.0.1:4111) + local D1 session store + seeded 19-document Postgres archive",
    "negative_control": {
     "would_fail_if": [
      "the sign-in path is still the stub server action, so the form returns `backend-unreachable` and the route never leaves `/sign-in`",
      "the session cookie is not persisted (or is injected rather than earned), so a hard reload lands on a static sign-in page instead of the authenticated destination",
      "navigation remounts a disconnected shell that bounces to `/sign-in` mid-sequence, producing `1` or more sign-in visits across the 6 switches"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "seeded_operator",
      "action": {
       "actor": "user",
       "steps": [
        "open /sign-in in a 0-cookie context",
        "submit operator@holocron.local / holocron-e2e-operator through the real form (data-testid `sign-in-form`)"
       ]
      },
      "end_state": {
       "must_observe": [
        "the post-sign-in route is `/chats`",
        "the browser carries `2` better-auth cookies set by the server through the form submit",
        "the stub error copy `Your holocron is unreachable right now` does NOT appear"
       ],
       "must_not_observe": [
        "the route remaining `/sign-in` after submit",
        "0 better-auth cookies after a successful submit",
        "the stub reason `backend-unreachable` rendered on the screen"
       ]
      }
     },
     {
      "start_ref": "seeded_operator",
      "action": {
       "actor": "user",
       "steps": [
        "switch between /chats and /library six times via the persistent navigation"
       ]
      },
      "end_state": {
       "must_observe": [
        "`0` visits to `/sign-in` across the `6` destination switches",
        "`0` `401` responses during the sequence"
       ],
       "must_not_observe": [
        "`1` or more sign-in route visits across the switches",
        "any `401` response during the sequence",
        "an empty navigation history with `0` recorded switches"
       ]
      }
     },
     {
      "start_ref": "seeded_operator",
      "action": {
       "actor": "user",
       "steps": [
        "hard-reload /chats",
        "hard-reload /library",
        "hard-reload a document route"
       ]
      },
      "end_state": {
       "must_observe": [
        "all `3` hard reloads render the authenticated destination",
        "`0` redirects to `/sign-in` after any of the 3 reloads"
       ],
       "must_not_observe": [
        "a redirect to `/sign-in` after any reload",
        "0 of the 3 reloads landing on the authenticated destination"
       ]
      }
     },
     {
      "start_ref": "seeded_operator",
      "action": {
       "actor": "user",
       "steps": [
        "open /library and read the document rows"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly `19` document rows on `/library`",
        "row titles match the seeded archive by title (`Edge Inference Cost Curves` present among the 19)"
       ],
       "must_not_observe": [
        "0 document rows on `/library` (the stub's empty list)",
        "an empty library view with no result count"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "GIVEN the signed-in operator, WHEN the shell's sign-out affordance fires, THEN the app calls the real POST /api/auth/sign-out (D1 session row deleted), both cookies expire, and the route lands on /sign-in; WHEN /chats is revisited, THEN it 302s to sign-in; WHEN a signed-out deep link to /library/<seeded documentId> is followed by a real sign-in, THEN the operator lands back on the deep-linked route. (The curl replay proof that a captured token is dead after sign-out is gate step 6, asserted by SHELL07-001 AC-3.)",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload",
   "test_file": "packages/web/e2e/sprint-07/operator-sign-in.spec.ts",
   "test_function": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"",
   "test_tier": "e2e",
   "verification_service": "real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + local D1 session store (session row deleted server-side)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "topology": "single-node",
    "verification_service": "real chromium browser against the built vinext Worker (127.0.0.1:8788, wrangler-local workerd) + local D1 session store (session row deleted server-side)",
    "negative_control": {
     "would_fail_if": [
      "sign-out only clears the cookie client-side, leaving the D1 session row alive so the shell still renders authenticated after sign-out",
      "the sign-out affordance is a stub no-op that routes to `/sign-in` while the session persists",
      "callbackURL is dropped on the sign-in trip, so the deep link lands on `/chats` instead of the deep-linked route"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "seeded_operator",
      "action": {
       "actor": "user",
       "steps": [
        "trigger the shell's sign-out affordance",
        "revisit /chats"
       ]
      },
      "end_state": {
       "must_observe": [
        "the route lands on `/sign-in` after sign-out",
        "the revisit of `/chats` is redirected to the sign-in route",
        "both better-auth cookies carry a past expiry (`Expires=Thu, 01 Jan 1970` shape)"
       ],
       "must_not_observe": [
        "the operator shell still rendering after sign-out",
        "an empty response from the sign-out call",
        "the `/chats` revisit rendering `200` authenticated content"
       ]
      }
     },
     {
      "start_ref": "seeded_operator",
      "action": {
       "actor": "user",
       "steps": [
        "signed out, open the deep link /library/<seeded documentId>",
        "sign in through the real form when the gate redirects to /sign-in?callbackURL=…"
       ]
      },
      "end_state": {
       "must_observe": [
        "the deep link redirects to `/sign-in?callbackURL=%2Flibrary%2F<seeded documentId>` while signed out",
        "after the real sign-in the operator lands on `/library/<seeded documentId>` — the deep-linked route itself"
       ],
       "must_not_observe": [
        "the post-sign-in route landing on `/chats` instead of the deep link",
        "an empty callbackURL on the gate redirect",
        "0 redirects on the signed-out deep link"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The sign-in cookie arrives only through the real form: the spec's source contains no addCookies/route interception/non-empty storageState, and the surface checker (gate step 4) passes both governed checks on this spec.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"",
   "evidence_command": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-coldboot.json --governed",
   "evidence_expected": "exit 0 on both (gate step 4; the policy files land with SHELL07-012 — until then this check is expected to fail on the missing policy, which is the declared wave-E sequencing)"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The (app) layout performs its session read via auth.api.getSession({ headers }) and surfaces the operator identity plus the sign-out affordance; a null session renders no operator chrome (the CAP-AUTH-03 belt behind the gate).",
   "maps_to_ac": "AC-2",
   "verify": null,
   "evidence_command": "review check on packages/web/app/(app)/layout.tsx — the session read call, the identity surface, and the null-session branch",
   "evidence_expected": "reviewer confirms the server-side read and the null-session chrome branch; the flow spec's sign-out group exercises the affordance end-to-end"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The sign-out leg observed by curl at gate step 6 — sign-out expires both cookies to the epoch and the captured session_token replays to null — holds with this task's wiring in place (the assertion itself is SHELL07-001 AC-3's).",
   "maps_to_ac": "AC-2",
   "verify": null,
   "evidence_command": "the gate step 6 curl sequence",
   "evidence_expected": "epoch-expiring set-cookie lines; replay prints null then 200"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-007",
  "commit_sha": "f0b5546a39e9b120772a12fe45e327a07d74bbea",
  "done": "Cycle 1 (b04f51325) replaced the stub auth chain with real wiring inside the seven writeAllowed files — packages/web/lib/auth-client.ts (single createAuthClient from better-auth/react, baseURL from window origin, plus the OperatorSurface identity + sign-out affordance calling the real POST /api/auth/sign-out before routing), a client SignInPanel under (auth)/sign-in/ consuming the gate's sanitized callbackURL, deletion of the always-failing (auth)/actions.ts stub, data-testid=\"sign-in-form\" on SignInScreen's form composition, and the (app)/layout.tsx server-side session read with the operator surface — and authored the locked flow spec packages/web/e2e/sprint-07/operator-sign-in.spec.ts with every assertion group in one test, captured RED first at the locked red_proof path, then GREEN against the real held harness on every owned leg (gate step 6 curl replay evidence included). Cycle 2 (f0b5546a) added the single governed inline observation at operator-sign-in.spec.ts:171 so e2e_surface_check --governed exits 0. Both commits merged to main as 7db7e8fa66503d49ce0dee97e400f460bd1b575b; the locked run_cmd currently exits 1 solely on the 19-titled-rows library leg, which is SHELL07-010's designed wave-D RED.",
  "deviations": [
    "data-testid=\"sign-in-form\" sits on the SignInScreen-owned wrapper div immediately enclosing the real form (components/screens/SignInScreen.tsx:60), not on the <form> element itself, because the form lives in components/molecules/SignInForm.tsx which is outside this task's writeAllowed — the submit path is still the real form's own submit event.",
    "The OperatorSurface client component is defined with createElement inside packages/web/lib/auth-client.ts:52 rather than JSX, because the write boundary pins the client auth surface to that exact .ts path and JSX is unparseable in .ts.",
    "The (app) layout belt redirects to /sign-in only when a session cookie is presented-but-invalid (app/(app)/layout.tsx:79); a cookie-less render renders children with zero operator chrome and no redirect (layout.tsx:84), a refinement of the task's blanket 'a null session renders no operator chrome' needed to keep the unmatched-path 404 fallthrough answering 404.",
    "The spec runs the 19-rows library group LAST, after both AC-2 groups (operator-sign-in.spec.ts:435), so every SHELL07-007-owned leg asserts before the designed wave-D RED instead of the scenario's nominal sign-in→switches→reloads→library order aborting the test mid-flow.",
    "The sign-out cookie oracle asserts the SET of expired cookie names plus every line's epoch Expires shape rather than a count of two lines, because BetterAuth 1.7.4 emits session_data twice (plus dont_remember) on sign-out.",
    "The spec reads E2E_OPERATOR_EMAIL/E2E_OPERATOR_PASSWORD with fallback to the committed harness literals, because gate step 2 invokes the run_cmd from a bare terminal with no env prefix."
  ],
  "concerns": [
    "Until SHELL07-010 lands, main carries a spec whose single test fails by design on the library leg — any full-suite Playwright pass (e.g. the harness's pass 1) run before wave D will report 1 failed, which is expected but will look like a regression to anyone who does not know the handoff.",
    "headers() must stay OUTSIDE the try in the (app) layout session read (layout.tsx:65) — a future refactor that wraps it in a catch will silently re-bake the whole (app) subtree as static output, the 307-answers-everything regression I hit and fixed live.",
    "The operator identity strip currently renders at the top of the AppShell content area; SHELL07-010 wraps this layout with the provider island and may want to relocate or restyle it, which is a visual-surface decision, not a wiring one.",
    "The error mapping in SignInPanel (400/401 → invalid-credentials, anything else → backend-unreachable) is coarse — a real BetterAuth error code catalogue would map more honestly if 007.5 ever revisits it.",
    "The spec's cookie-name oracle asserts the unprefixed local names exactly (better-auth.session_token/session_data); a future deployed-zone variant of this flow must use the __Secure- prefix-tolerant form per the SHELL07-006 handoff."
  ],
  "findings": [
    "vinext routes unmatched-path 404 fallthrough THROUGH the (app) layout, so any unconditional session-belt redirect in that layout turns every cookie-less 404 into a 307 and fails verify-worker-runtime's missing-static-404 probe — this is why the belt keys on cookie presence.",
    "Awaiting headers() inside a try/catch in a server component swallows Next's dynamic-render signal and lets the build bake the entire (app) subtree as static output (observed live as a 307 to /sign-in answering every path, missing static assets included).",
    "BetterAuth 1.7.4 sign-out emits three-to-four epoch-expiring Set-Cookie lines (session_token once, session_data twice from the session row and the 300s cookie-cache snapshot, plus dont_remember), so any line-count oracle on sign-out breaks.",
    "The wrangler-local gate redirect Location arrives RELATIVE for browser-like requests in this lane (the committed auth-gate artifact and my browser runs agree), so browser follow-ups stay on the harness origin — the absolute-on-docs.holocrnlib.com rewrite shape never materialized here.",
    "The e2e harness requires DATABASE_URL exported and pointing at the holocron_nonprod database name (a mortal_context URL is refused by the seed guard), and it fail-closed refuses a leftover non-harness-shape packages/web/.dev.vars — the adoptable shape is ORIGIN_BASE_URL plus the two local CF Access placeholder lines.",
    "The governed surface checker's observation windows only see selectors at-or-after an expect/assert marker, so a getByTestId hoisted above its expect never registers — the inline page.locator('[data-testid=\"sign-in-form\"]') expect is the pattern that satisfies the policy while keeping the hoisted handle."
  ],
  "scope_impact": [
    { "target": "TASK-SHELL07-010", "found": "That task's documented RED (TASK-SHELL07-010.md:186-192 — sign-in succeeds, /library renders the empty stub, no data-testid=\"library-row\" anywhere) is exactly the current failing state of the locked run_cmd on merged main, verified against the real harness twice.", "change": "Nothing to change in its text; its GREEN phase turns this flow's run_cmd to 1-passed and should commit the refreshed flow artifact the spec rewrites on every run." },
    { "target": "TASK-SHELL07-012", "found": "Only .spec/e2e-policy/coldboot.json exists as a coldboot policy (human-flows.json:23 names it); operator-coldboot.json does not exist, and the committed gate step 4 line names operator-surface.json while the file on disk is operator-shell-surface.json.", "change": "Reconcile gate step 4's policy paths to operator-shell-surface.json + coldboot.json (the planner's orchestrator_flag predicted this name drift; it is now confirmed empirically — both checks exit 0 against those two files)." },
    { "target": "GATE:UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "found": "The locked flow artifact, red log, and three required screenshots are committed under .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/, and the spec rewrites the artifact (fresh timestamps) on every run.", "change": "Gate step 2's expected '1 passed' holds only after SHELL07-010 lands; until then the same command fails solely on the 19-rows assertion with all other groups recorded green in the artifact." }
  ],
  "feedback": [
    "The task file demands run_cmd exit 0 in its own verification gates at wave C while the 19-titled-rows leg is explicitly SHELL07-010's wave-D deliverable — state the expected wave-C library-leg failure in 007's gates the way 010's file does for its RED, so an implementer is not left to discover the sequencing contradiction.",
    "\"Add data-testid=\\\"sign-in-form\\\" to SignInScreen's form\" is not implementable as written because the <form> element lives in SignInForm.tsx outside writeAllowed — either name the SignInScreen-owned wrapper as the target or widen the boundary to the molecule.",
    "The writeAllowed set has no home for the client-side operator surface the (app) layout must render (a sign-out affordance wired to authClient.signOut): no .tsx under (app) is writable, which forced the createElement component inside lib/auth-client.ts — name the intended home in a future task or widen this one.",
    "TC-1's evidence_command cites .spec/e2e-policy/operator-shell-surface.json while the flow record and gate step 4 cite operator-surface.json/operator-coldboot.json — pin the real filenames once so implementers do not have to reconcile three names for two files."
  ]
}
```
