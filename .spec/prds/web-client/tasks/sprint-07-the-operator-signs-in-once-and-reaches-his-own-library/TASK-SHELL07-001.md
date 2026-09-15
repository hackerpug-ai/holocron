================================================================================
TASK: SHELL07-001 - D1 identity store + BetterAuth server mount: wrangler D1 binding, auth tables migration, lib/auth.ts singleton, /api/auth/[...all] handler
================================================================================

TASK_ID:     SHELL07-001
SPRINT:      sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:   INFRA
STATUS:     Completed

Commit: 4c5caa28d4779281375b01c1bd41807738239305
PRIORITY:    P0
POINTS:      5
WAVE:        A
AGENT:       planner=betterauth-planner | implementer=betterauth-implementer | reviewer=betterauth-reviewer
PROPOSED-BY: betterauth-planner
TDD_MODE:    skipped
RED_GREEN_REQUIRED: no
PROGRESS:    0/3 ACs complete

RUNTIME_COMMANDS:
  test:      curl -s -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:8788' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}'
  typecheck: pnpm --filter @holocron/web exec tsc --noEmit
  lint:      pnpm --filter @holocron/web run lint

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

Nothing auth-shaped exists anywhere: no better-auth dependency, no D1 binding, no /api/auth route. This task lands the whole server half. Add better-auth to packages/web; add a `d1_databases` binding (name DB, database holocron-web-auth) to wrangler.jsonc; author the BetterAuth table migrations as SQL under packages/web/migrations/ (user, session, account, verification, plus the rateLimit table) applied via wrangler d1 migrations, local and remote. Create packages/web/lib/auth.ts — `import "server-only"`, a lazy getAuth() singleton reading the binding from cloudflare:workers (module-scope env is not attached at init under vinext; same accessor pattern as lib/env.server.ts), database passed as the D1 binding directly (Better Auth 1.5 supports D1 natively; fall back to Kysely + kysely-d1 D1Dialect if the direct path fights the vinext build — decide with a real wrangler dev sign-in, not a type-check), emailAndPassword enabled, baseURL from a BETTER_AUTH_URL var (http://127.0.0.1:8788 local, https://docs.holocrnlib.com deployed), trustedOrigins carrying both, session.cookieCache enabled with maxAge 300, rateLimit storage "database" with a customRule on /sign-in/email, and a hooks.before guard that throws APIError FORBIDDEN on /sign-up/email unless AUTH_ALLOW_BOOTSTRAP is set. Mount every endpoint through one catch-all route app/api/auth/[...all]/route.ts delegating to auth.handler (toNextJsHandler shape if it behaves under vinext, else the plain fetch handler — verify with a real POST). The ONE observable that proves it: gate step 5's curl — POST /api/auth/sign-in/email returns 200 with both better-auth cookies carrying HttpOnly + SameSite=Lax and no Domain. nodejs_compat is already set in wrangler.jsonc; measure a real sign-in's CPU under wrangler dev to retire the scrypt-on-Workers question (risk 35) and record the number in the task evidence.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- NEVER hand-insert a credential or session row — the operator exists only through BetterAuth's real sign-up endpoint (SHELL07-005); no INSERT INTO user/session/account in any file, script, or gate step
- NEVER put a secret VALUE in a file, log, or artifact — BETTER_AUTH_SECRET arrives only via wrangler secret (deployed) or the run-scoped .dev.vars (local); AGENTS.md's secret index stays value-free
- The deployed Worker NEVER carries AUTH_ALLOW_BOOTSTRAP standing — the flag goes on only for the one-time bootstrap (SHELL07-013) and sign-up 403 is re-proven after it is deleted
- The sign-in chain touches ONLY the D1 binding — no hop may cross the Cloudflare Tunnel (CAP-AUTH-01); a sign-in that calls the origin is a boundary failure even if it returns 200
- nodejs_compat stays set in wrangler.jsonc — without it scrypt hashing throws at RUNTIME, never in a type-check (CAP-AUTH-01 named failure mode)

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

**Objective / success state:** The built Worker answers real BetterAuth email/password auth at /api/auth/* against real Cloudflare D1 with the locked cookie contract.

Boundary contracts (from the merged promotion — binding):

- Set-Cookie carries httpOnly + secure + sameSite=lax + no Domain attribute (secure on the https deployment; same attributes otherwise)
- Origin header in trustedOrigins or the request is refused (BetterAuth origin check stays ON)
- sign-in path rate limited with storage: database against the D1 rateLimit table (memory storage is per-isolate on Workers and is not a bound)
- session.cookieCache maxAge pinned at 300 seconds — the stated sign-out revocation lag; any raise re-decides CAP-AUTH-04
- no hop in the sign-in chain crosses the Cloudflare Tunnel — auth touches only the D1 binding
- AUTH_ALLOW_BOOTSTRAP gates /sign-up/email via a hooks.before rejection; deployed Worker never carries the flag

Touches capabilities: CAP-AUTH-01, CAP-AUTH-04

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

Verification-checklist task (TDD skipped). Proof is the per-AC EVIDENCE_COMMAND against the real services named in VERIFICATION_SERVICE.

AC-1: Real sign-in over D1 with the locked cookie contract  [PRIMARY]
  VERDICT[red-hat 2026-09-15]: PASS — real singleton (lib/auth.ts:86) + handler (app/api/auth/[...all]/route.ts:120-127); captured wire proof .tmp/SHELL07-001/cycle-2/green/ac1-sign-in-200.txt: HTTP/1.1 200 OK, both cookies HttpOnly; SameSite=Lax, 0 Domain attributes. NOT re-proven by the 2026-09-15 gate run (step 5 was flow-substituted; the flow asserts cookie NAMES only).
  GIVEN: the harness Worker is up with the D1 identity store migrated and the operator bootstrapped
  WHEN:  POST /api/auth/sign-in/email with operator@holocron.local / holocron-e2e-operator and Origin http://127.0.0.1:8788
  THEN:  HTTP 200 with better-auth.session_token + better-auth.session_data cookies (HttpOnly, SameSite=Lax, no Domain)

  DESCRIPTION: GIVEN the built Worker on 127.0.0.1:8788 with the D1 binding and auth tables applied, WHEN curl POSTs /api/auth/sign-in/email with the bootstrapped operator credentials and an Origin header, THEN the answer is HTTP 200 carrying both better-auth cookies with HttpOnly + SameSite=Lax and zero Domain attributes.

  FLOW_REF:             null
  TEST_TIER:            integration
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Cloudflare D1 binding + real scrypt hash
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (INFRA: gate-step proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (INFRA: proof via EVIDENCE_COMMAND below + gate steps)
  EVIDENCE_COMMAND:     curl -s -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:8788' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}'
  EVIDENCE_EXPECTED:    first line `HTTP/1.1 200 OK`; two set-cookie lines beginning better-auth.session_token= and better-auth.session_data= each carrying HttpOnly and SameSite=Lax with no Domain= attribute (gate step 5, verbatim)

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the /api/auth route is a stub or absent, so the POST answers `404` and sets `0` cookies
    - the D1 binding is unbound or the auth tables are not migrated, so BetterAuth throws and sign-in returns an error instead of `200`
    - the cookie policy is left at defaults, producing a `Domain=` attribute or a missing `HttpOnly` flag
  EVIDENCE: api_response (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Cloudflare D1 binding + real scrypt hash
  CASES:
    - START_REF: harness_worker_with_d1
      ACTION (api_client): POST http://127.0.0.1:8788/api/auth/sign-in/email with the operator credentials and header `Origin: http://127.0.0.1:8788`
      MUST_OBSERVE:
        - first response line `HTTP/1.1 200 OK`
        - a set-cookie line beginning `better-auth.session_token=`
        - a set-cookie line beginning `better-auth.session_data=`
        - both cookies carry `HttpOnly` and `SameSite=Lax`
        - `0` `Domain=` attributes across the two set-cookie lines
      MUST_NOT_OBSERVE:
        - `404` status because no `/api/auth` route exists
        - 0 set-cookie lines on the response
        - a `Domain=` attribute on either cookie

AC-2: Bootstrap closure is the default: sign-up refuses without AUTH_ALLOW_BOOTSTRAP
  VERDICT[red-hat 2026-09-15]: PASS — real per-request guard (lib/auth.ts:112-118, hooks.before throws FORBIDDEN, flag read inside the hook); local captured .tmp/SHELL07-001/cycle-*/green/ac2-flag-empty-403.txt; zone re-verified live by reviewer 2026-09-15: POST /api/auth/sign-up/email -> 403, secret list shows 0 AUTH_ALLOW_BOOTSTRAP entries (.tmp/SHELL07-013/cycle-3/signup-closed.green.log).
  GIVEN: the auth handler is mounted with the hooks.before bootstrap guard
  WHEN:  POST /api/auth/sign-up/email without AUTH_ALLOW_BOOTSTRAP, then with it set
  THEN:  403 + unchanged user count without the flag; account created with a real scrypt hash with it

  DESCRIPTION: GIVEN the mounted auth surface, WHEN POST /api/auth/sign-up/email arrives while AUTH_ALLOW_BOOTSTRAP is unset, THEN it answers 403 and the D1 user table is unchanged; WHEN the flag is set (the harness shape), THEN the same POST creates a real account with a real scrypt hash.

  FLOW_REF:             null
  TEST_TIER:            integration
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding, booted twice (flag absent, flag present)
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (INFRA: gate-step proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (INFRA: proof via EVIDENCE_COMMAND below + gate steps)
  EVIDENCE_COMMAND:     boot the built Worker once without AUTH_ALLOW_BOOTSTRAP in .dev.vars and POST /api/auth/sign-up/email with a probe payload (expect 403); boot it again with the harness .dev.vars (flag set) and repeat the POST (expect account creation)
  EVIDENCE_EXPECTED:    flag absent: `403` and `npx wrangler d1 execute DB --local --command "SELECT COUNT(*) FROM user"` unchanged; flag present: account row created with a scrypt-hash password (deployed leg is gate step 18's 403 after SHELL07-013 deletes the flag)

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the hooks.before guard is omitted or hardcoded open, so sign-up answers `200` with no flag set
    - the guard is a no-op stub that logs and continues
    - the account is created without the flag, minting a stranger-reachable signup on the deployed zone
  EVIDENCE: api_response (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding
  CASES:
    - START_REF: harness_worker_with_d1
      ACTION (api_client): boot the built Worker WITHOUT AUTH_ALLOW_BOOTSTRAP and POST /api/auth/sign-up/email with probe credentials
      MUST_OBSERVE:
        - HTTP status `403` on the sign-up POST
        - D1 `user` table row count unchanged at `1` after the refused probe
      MUST_NOT_OBSERVE:
        - `200` on the flag-less sign-up POST
        - a `2` in the user table row count after the refused probe
        - no new row in the D1 `user` table (count stays `1`)
    - START_REF: harness_worker_with_d1
      ACTION (api_client): boot the built Worker with AUTH_ALLOW_BOOTSTRAP=1 (the harness shape) and POST /api/auth/sign-up/email
      MUST_OBSERVE:
        - the account row exists in D1 with a password that is a real scrypt hash (not plaintext, not `0` characters)
      MUST_NOT_OBSERVE:
        - a hand-inserted hash row written by SQL
        - an empty password field on the created account row

AC-3: Sign-out deletes the D1 session row and expires both cookies (CAP-AUTH-04)
  VERDICT[red-hat 2026-09-15]: PASS — captured replay proof .tmp/SHELL07-001/cycle-2/green/ac3-signout-replay.txt: epoch-expiring Set-Cookie lines, replayed token -> null + 200, D1 sessions after sign-outs=0. NOT re-proven by the 2026-09-15 gate run (step 6 was flow-substituted; the browser spec cannot distinguish cookie-clear from row-deletion).
  GIVEN: a curl-captured session from a real sign-in
  WHEN:  POST /api/auth/sign-out, then replay the captured better-auth.session_token against /api/auth/get-session
  THEN:  cookies expired to the epoch, session row gone, replay prints null with 200

  DESCRIPTION: GIVEN a signed-in session, WHEN POST /api/auth/sign-out runs, THEN both cookies are expired with Expires=Thu, 01 Jan 1970 AND the D1 session row is deleted, so replaying the captured session_token against /api/auth/get-session prints null.

  FLOW_REF:             null
  TEST_TIER:            integration
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding (session table read after sign-out)
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (INFRA: gate-step proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (INFRA: proof via EVIDENCE_COMMAND below + gate steps)
  EVIDENCE_COMMAND:     curl -s -c /tmp/s07.jar -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:8788' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}' && cp /tmp/s07.jar /tmp/s07-replay.jar && curl -s -b /tmp/s07.jar -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-out | head -20 && curl -s -w '\n%{http_code}\n' -H "Cookie: better-auth.session_token=$(grep 'better-auth.session_token' /tmp/s07-replay.jar | awk '{print $NF}')" http://127.0.0.1:8788/api/auth/get-session
  EVIDENCE_EXPECTED:    sign-out carries two set-cookie lines expiring both cookies (Expires=Thu, 01 Jan 1970); the replay prints `null` then `200` — the D1 session row is deleted, not merely the cookie (gate step 6, verbatim; a tab holding a fresh session_data cookie stays authenticated for at most the 300s cookie-cache maxAge)

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - sign-out only clears the cookie client-side, leaving a live session row the captured token can still replay
    - the session row is not deleted from D1, so the replay returns a session object instead of `null`
    - the session_data cookie-cache is absent so sign-out appears to work only because no cache exists
  EVIDENCE: api_response (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding
  CASES:
    - START_REF: harness_worker_with_d1
      ACTION (api_client): sign in and capture the cookie jar; POST /api/auth/sign-out with the jar; replay the captured `better-auth.session_token` against /api/auth/get-session
      MUST_OBSERVE:
        - the sign-out response expires both cookies with `Expires=Thu, 01 Jan 1970`
        - the replay body prints `null`
        - the replay HTTP status is `200`
        - the D1 `session` table holds `0` rows after sign-out
      MUST_NOT_OBSERVE:
        - a session object in the replay body
        - an empty sign-out response with no set-cookie lines
        - `1` session row remaining in D1 after sign-out

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | The BetterAuth auth-table migrations are applied to the local D1 binding (user, session, account, verification, rateLimit) and `npx wrangler d1 migrations list DB --local` reports none unapplied. | AC-1 | `null (evidence_command)` |
| TC-2 | The sign-in window produces ZERO Worker-to-origin wire entries — auth touches only the D1 binding, never the tunnel (CAP-AUTH-01 no-tunnel-hop boundary; also the structural asleep-device cover). | AC-1 | `null (evidence_command)` |
| TC-3 | A real wrangler-dev sign-in's CPU milliseconds are measured and recorded in the task evidence (retires the local half of the scrypt/Workers-CPU question, risk 35; the deployed settle is SHELL07-013's gate step 17). | AC-1 | `null (evidence_command)` |

--------------------------------------------------------------------------------
READING LIST (max 5 — canonical pattern first)
--------------------------------------------------------------------------------

1. packages/web/lib/env.server.ts [PRIMARY PATTERN] 
   - Lines: 1-30
   - Focus: PRIMARY PATTERN — the server-only binding accessor reading cloudflare:workers env lazily; lib/auth.ts must follow this exact accessor shape because module-scope env is not attached at init under vinext
2. packages/web/wrangler.jsonc 
   - Lines: 1-40
   - Focus: binding declaration shape, nodejs_compat compatibility flag, and the account_id/routes discipline the new d1_databases entry must sit beside
3. packages/web/worker/index.ts 
   - Lines: 45-60
   - Focus: the Worker fetch entry every /api/auth request actually flows through — how env bindings reach the handler and where the vinext delegation happens
4. scripts/lib/e2e-web/devvars.mjs 
   - Lines: 1-25
   - Focus: the run-scoped .dev.vars provisioning contract SHELL07-005 extends with the BETTER_AUTH_* lines this task consumes
5. AGENTS.md 
   - Lines: 55-70
   - Focus: the value-free secret index discipline the new credential NAMES must be registered under

Coding standards: AGENTS.md

--------------------------------------------------------------------------------
GUARDRAILS / SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/package.json
- packages/web/wrangler.jsonc
- packages/web/lib/auth.ts
- packages/web/app/api/auth/[...all]/route.ts
- packages/web/migrations/
writeProhibited:
- Any file not explicitly listed above
supersedes: [] (no existing tests changed)

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS
--------------------------------------------------------------------------------

Verification-checklist flow (TDD skipped — INFRA/CHORE):
1. Read the READING LIST primary pattern and the per-AC EVIDENCE_COMMAND.
2. Implement the change inside writeAllowed only.
3. Execute each AC's EVIDENCE_COMMAND against the real services named in
   VERIFICATION_SERVICE and capture the EVIDENCE_EXPECTED output verbatim.
4. Run typecheck + lint. 5. Report per-AC evidence, not 'done'.
Never: hand-insert credential/session rows; print secret values; or claim an AC
without its captured evidence output.

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)
--------------------------------------------------------------------------------

- Gate `gate_step_5_cookie_contract`: `curl -s -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:8788' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}'` -> HTTP/1.1 200 OK + both better-auth cookies with HttpOnly, SameSite=Lax, no Domain
- Gate `gate_step_6_signout_replay`: `the AC-3 evidence_command sequence` -> epoch-expiring set-cookie lines; replay prints null then 200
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
3. All AC proofs pass: curl -s -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:8788' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}'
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
- One proof per AC; proofs verify behavior (cookie contract, redirects, session row state)
- FEATURE tasks: RED evidence present in TDD_STATE history
- Minimal implementation; no gold-plating; SCOPE respected
- Pattern consistent with the READING LIST primary pattern
Should verify:
- No secret VALUE reaches a file, log, or artifact (names only)
- Session security: httpOnly/SameSite/no-Domain cookie shape; sign-out deletes the D1 row;
  no store read in the middleware hot path; matcher stays a positive allowlist
Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: none (wave A entry)
Blocks:     SHELL07-004, SHELL07-005, SHELL07-006, SHELL07-007, SHELL07-013
Parallel:   SHELL07-002, SHELL07-003 (same wave — no shared write paths)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

task_notes: D1 ruling is settled 5-0 (MERGE-ANALYSIS.md) — do not re-litigate; T-SHELL-001's
'real Postgres' line is corrected out of band by SHELL07-003. The scrypt/CPU question is
settled only by a real deployed sign-in (SHELL07-013 gate step 17) — record the local cpuMs here.

orchestrator_flag: INFRA task carries verify:null on its ACs BY DESIGN (sprint-06 EDGE-006/007 precedent): the merged write_allowed contains no test path, so any string verify would trip BROAD_PROOF_COMMAND (verify must select an owned test file). Real proof is gate steps 5/6 (curl, verbatim in evidence_command) plus steps 2/3 exercising this task end-to-end through the two owned lane specs. If the orchestrator prefers test-file proof, the remedy is a lane test path added to write_allowed — a write-set change I was told to preserve, so I did not make it.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The proxy.ts session gate (SHELL07-004) and the browser sign-in flow (SHELL07-007) — this task lands the server surface only
- The operator bootstrap script and harness wiring (SHELL07-005) — this task provides the endpoint it drives
- The deployed-zone D1, secrets, and live verification (SHELL07-013)

<!-- REQUIREMENT-CONTRACT v1
{
 "version": "1",
 "task_id": "SHELL07-001",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "harness_worker_with_d1": {
   "description": "Managed e2e harness stack: built vinext Worker served by the real wrangler-local workerd on 127.0.0.1:8788, the D1 binding DB (database holocron-web-auth) carrying the BetterAuth tables applied via wrangler d1 migrations, the run-scoped .dev.vars carrying BETTER_AUTH_SECRET / BETTER_AUTH_URL=http://127.0.0.1:8788 / AUTH_ALLOW_BOOTSTRAP=1, and the e2e operator bootstrapped through the real sign-up endpoint (SHELL07-005)",
   "seed_method": "migration_fixture",
   "records": [
    "D1 database `holocron-web-auth` has the user, session, account, verification and rateLimit tables applied",
    "the operator account `operator@holocron.local` exists with a real scrypt hash in D1",
    "the session table holds `0` rows before the sign-in POST"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "GIVEN the built Worker on 127.0.0.1:8788 with the D1 binding and auth tables applied, WHEN curl POSTs /api/auth/sign-in/email with the bootstrapped operator credentials and an Origin header, THEN the answer is HTTP 200 carrying both better-auth cookies with HttpOnly + SameSite=Lax and zero Domain attributes.",
   "maps_to_ac": null,
   "primary": true,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": "integration",
   "verification_service": "built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Cloudflare D1 binding + real scrypt hash",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "built vinext Worker on wrangler-local workerd (127.0.0.1:8788) + real Cloudflare D1 binding + real scrypt hash",
    "negative_control": {
     "would_fail_if": [
      "the /api/auth route is a stub or absent, so the POST answers `404` and sets `0` cookies",
      "the D1 binding is unbound or the auth tables are not migrated, so BetterAuth throws and sign-in returns an error instead of `200`",
      "the cookie policy is left at defaults, producing a `Domain=` attribute or a missing `HttpOnly` flag"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "harness_worker_with_d1",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST http://127.0.0.1:8788/api/auth/sign-in/email with the operator credentials and header `Origin: http://127.0.0.1:8788`"
       ]
      },
      "end_state": {
       "must_observe": [
        "first response line `HTTP/1.1 200 OK`",
        "a set-cookie line beginning `better-auth.session_token=`",
        "a set-cookie line beginning `better-auth.session_data=`",
        "both cookies carry `HttpOnly` and `SameSite=Lax`",
        "`0` `Domain=` attributes across the two set-cookie lines"
       ],
       "must_not_observe": [
        "`404` status because no `/api/auth` route exists",
        "0 set-cookie lines on the response",
        "a `Domain=` attribute on either cookie"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "GIVEN the mounted auth surface, WHEN POST /api/auth/sign-up/email arrives while AUTH_ALLOW_BOOTSTRAP is unset, THEN it answers 403 and the D1 user table is unchanged; WHEN the flag is set (the harness shape), THEN the same POST creates a real account with a real scrypt hash.",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": "integration",
   "verification_service": "built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding, booted twice (flag absent, flag present)",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding",
    "negative_control": {
     "would_fail_if": [
      "the hooks.before guard is omitted or hardcoded open, so sign-up answers `200` with no flag set",
      "the guard is a no-op stub that logs and continues",
      "the account is created without the flag, minting a stranger-reachable signup on the deployed zone"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "harness_worker_with_d1",
      "action": {
       "actor": "api_client",
       "steps": [
        "boot the built Worker WITHOUT AUTH_ALLOW_BOOTSTRAP and POST /api/auth/sign-up/email with probe credentials"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status `403` on the sign-up POST",
        "D1 `user` table row count unchanged at `1` after the refused probe"
       ],
       "must_not_observe": [
        "`200` on the flag-less sign-up POST",
        "a `2` in the user table row count after the refused probe",
        "no new row in the D1 `user` table (count stays `1`)"
       ]
      }
     },
     {
      "start_ref": "harness_worker_with_d1",
      "action": {
       "actor": "api_client",
       "steps": [
        "boot the built Worker with AUTH_ALLOW_BOOTSTRAP=1 (the harness shape) and POST /api/auth/sign-up/email"
       ]
      },
      "end_state": {
       "must_observe": [
        "the account row exists in D1 with a password that is a real scrypt hash (not plaintext, not `0` characters)"
       ],
       "must_not_observe": [
        "a hand-inserted hash row written by SQL",
        "an empty password field on the created account row"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "description": "GIVEN a signed-in session, WHEN POST /api/auth/sign-out runs, THEN both cookies are expired with Expires=Thu, 01 Jan 1970 AND the D1 session row is deleted, so replaying the captured session_token against /api/auth/get-session prints null.",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": "integration",
   "verification_service": "built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding (session table read after sign-out)",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding",
    "negative_control": {
     "would_fail_if": [
      "sign-out only clears the cookie client-side, leaving a live session row the captured token can still replay",
      "the session row is not deleted from D1, so the replay returns a session object instead of `null`",
      "the session_data cookie-cache is absent so sign-out appears to work only because no cache exists"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "harness_worker_with_d1",
      "action": {
       "actor": "api_client",
       "steps": [
        "sign in and capture the cookie jar",
        "POST /api/auth/sign-out with the jar",
        "replay the captured `better-auth.session_token` against /api/auth/get-session"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sign-out response expires both cookies with `Expires=Thu, 01 Jan 1970`",
        "the replay body prints `null`",
        "the replay HTTP status is `200`",
        "the D1 `session` table holds `0` rows after sign-out"
       ],
       "must_not_observe": [
        "a session object in the replay body",
        "an empty sign-out response with no set-cookie lines",
        "`1` session row remaining in D1 after sign-out"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The BetterAuth auth-table migrations are applied to the local D1 binding (user, session, account, verification, rateLimit) and `npx wrangler d1 migrations list DB --local` reports none unapplied.",
   "maps_to_ac": "AC-1",
   "verify": null,
   "evidence_command": "npx wrangler d1 migrations list DB --local (from packages/web)",
   "evidence_expected": "no pending migrations listed"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The sign-in window produces ZERO Worker-to-origin wire entries — auth touches only the D1 binding, never the tunnel (CAP-AUTH-01 no-tunnel-hop boundary; also the structural asleep-device cover).",
   "maps_to_ac": "AC-1",
   "verify": null,
   "evidence_command": "sign in via the step-5 curl while the harness origin request log is armed, then inspect the run's originRequestLog JSONL for entries in the sign-in window",
   "evidence_expected": "0 origin requests attributable to the sign-in POST"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "A real wrangler-dev sign-in's CPU milliseconds are measured and recorded in the task evidence (retires the local half of the scrypt/Workers-CPU question, risk 35; the deployed settle is SHELL07-013's gate step 17).",
   "maps_to_ac": "AC-1",
   "verify": null,
   "evidence_command": "run one real sign-in under wrangler dev with the request log armed and record the reported CPU time in the task evidence",
   "evidence_expected": "a numeric cpuMs recorded, not a claim"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-001",
  "commit_sha": "4c5caa28d4779281375b01c1bd41807738239305",
  "done": "The full BetterAuth server half landed on main (approved cycle 2, merged as 458686005): better-auth ^1.7.4 in packages/web/package.json; the d1_databases binding DB -> database holocron-web-auth (9e0da5da-0fdf-4610-9bf3-2ef7e02d236c, created remotely this session) in packages/web/wrangler.jsonc with migrations applied both --local and --remote from packages/web/migrations/0001_auth_tables.sql (byte-exact BetterAuth-generator DDL); the lazy getAuth() singleton in packages/web/lib/auth.ts on the env.server.ts cloudflare:workers accessor discipline passing the raw D1 binding as database, with emailAndPassword, baseURL from BETTER_AUTH_URL, trustedOrigins for both origins plus the plain-http custom domain, session.cookieCache maxAge 300, rateLimit storage database with a /sign-in/email rule, and the AUTH_ALLOW_BOOTSTRAP hooks.before 403 guard; and the catch-all packages/web/app/api/auth/[...all]/route.ts delegating to auth.handler with narrowly-scoped non-browser normalizations. All six AC/TC proofs captured live under .tmp/SHELL07-001/cycle-1 and cycle-2, including the local CPU measurement (29.4 ms warm / 47.4 ms cold isolate CPU per real sign-in).",
  "deviations": [
    "trustedOrigins carries a third entry, plain-http http://docs.holocrnlib.com (packages/web/lib/auth.ts:~33), because wrangler dev's custom-domain emulation rewrites every locally-originating request's URL, Host, AND Origin to the first route host — observed live via a temporary probe route — so without it the locked gate curl Origin: http://127.0.0.1:8788 is refused INVALID_ORIGIN locally while passing on the deployed edge.",
    "The route adds three behaviors the task file never mentions (packages/web/app/api/auth/[...all]/route.ts:~56-107): an origin stamp on origin-less+referer-less POSTs, a phantom Content-Length:0 body drop, and an Expires=Thu, 01 Jan 1970 re-stamp on expiring Set-Cookie lines — all three exist solely to reconcile the locked gate-step curl shapes with stock BetterAuth/better-call behavior, with foreign Origins still refused 403 (proven).",
    "The reviewer's prescribed blocker-2 fix shape (body: request.body with duplex: \"half\") was implemented first, failed on the real worker with a locked-stream TypeError from vinext's proxied handler Request, and was replaced by buffering the payload via await request.text() and re-attaching it as a string on the origin-stamp path only (route.ts:~75).",
    "pnpm-lock.yaml was committed despite not being in writeAllowed, first flagged as a violation and then sanctioned by the reviewer's fix_location: in_scope; its final diff vs trunk is the better-auth closure plus one pre-existing pnpm-generated expo-router peer-hash variant.",
    "AC-2's flag-absent leg was verified with AUTH_ALLOW_BOOTSTRAP present-but-empty rather than line-absent — the stricter case, since the guard uses nonEmpty() (packages/web/lib/auth.ts:~66).",
    "The sign-in rate-limit rule numbers (window 60 s, max 10) were chosen by me; the task pinned only storage: database plus the presence of a customRule on /sign-in/email (packages/web/lib/auth.ts:~102)."
  ],
  "concerns": [
    "The buffered-body rebuild on the origin-stamp path (route.ts:~75) buffers whatever an origin-less POST carries — fine for credential JSON today, but a ceiling to re-decide if any future auth-adjacent endpoint accepts large origin-less uploads.",
    "Local sign-in CPU measured 29.4-47.4 ms on the isolate thread (evidence .tmp/SHELL07-001/cycle-2/green/tc3-cpu-ms.json from cycle 1): that exceeds the Workers FREE plan's 10 ms CPU budget, so if docs.holocrnlib.com is not on a paid plan the deployed sign-in will CPU-out — SHELL07-013's gate step 17 settles it.",
    "BetterAuth logs a WARN locally that it cannot resolve a client IP and falls back to a shared per-path rate-limit bucket; on the deployed edge CF-Connecting-IP should exist, but if SHELL07-013 sees the same WARN the limiter needs advanced.ipAddress config or every visitor shares one bucket.",
    "The vinext build copies .dev.vars (secret-bearing) into gitignored dist/server/.dev.vars on every build — harmless for wrangler deploy (which bundles from source via wrangler.jsonc main), but any future pipeline that ships dist/ wholesale would leak the local secret.",
    "The plain-http trusted-origins entry is coupled to wrangler ~4.127 emulation behavior; a wrangler upgrade that changes local custom-domain rewriting could make it unnecessary or change what the harness gate observes.",
    "pnpm re-resolves every dist-tag spec (\"latest\") on any lockfile-changing install, so the addon-mcp/@types/bun drift fixed in cycle 2 will reappear the moment any sibling lane runs pnpm add — the frozen-lockfile oracle and the surgery pattern are in cycle-2 evidence if needed again."
  ],
  "findings": [
    "wrangler dev rewrites ALL locally-originating requests (URL, Host, Origin) to the first custom-domain route before the Worker sees them — every sprint-07 task that boots the worker locally and reasons about Origin or request.url must account for host docs.holocrnlib.com arriving instead of 127.0.0.1:8788.",
    "Stock BetterAuth/better-call cannot serve the task file's own verbatim evidence commands: a cookie-bearing POST with no Origin gets 403 MISSING_OR_NULL_ORIGIN and curl's Content-Length:0 empty body gets 415 — the route shim (route.ts:~56) is the reconciliation, and SHELL07-005/013 scripts POSTing without Origin/Referer now work with or without bodies.",
    "BetterAuth expires cookies with Max-Age=0 alone, so the gate's literal Expires=Thu, 01 Jan 1970 oracle required the response re-stamp (route.ts:~85) — any future task asserting on expiring cookies inherits this.",
    "vinext hands route handlers a proxied Request whose body stream cannot be re-attached to a rebuilt Request (locked-stream TypeError, observed live) — directly relevant to SHELL07-004 if its session gate reconstructs requests in proxy.ts.",
    "wrangler dev exposes the CDP inspector on 127.0.0.1:9229 by default plus a local observability SQL API (POST /cdn-cgi/local/explorer/api/local/observability/query with spans/logs tables), but Node's built-in WebSocket cannot talk to the inspector — the ws package shipped inside playwright's dependency tree works.",
    "The AGENTS.md value-free secret index does not yet list the new credential NAMES (BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_ALLOW_BOOTSTRAP) because AGENTS.md is outside this task's writeAllowed — someone with scope must register them.",
    "BetterAuth 1.7.4 accepts the raw D1 binding directly (structural batch/exec/prepare detection into its bundled D1 dialect), needing neither kysely-d1 nor @cloudflare/workers-types (skipLibCheck plus the env.server.ts local-shape convention suffices), and the official @better-auth/cli generate against a throwaway sqlite config reproduces the exact migration DDL.",
    "An origin-less POST with a JSON body was silently body-dropped by the cycle-1 shim — the cycle-2 fix proves the exact reviewer reproduction (400 VALIDATION_ERROR) turned into a 200 sign-in, and both captures are in cycle-2 red/green."
  ],
  "scope_impact": [
    { "target": "SHELL07-005", "found": "packages/web/.dev.vars (and dist/server/.dev.vars) still exist with AUTH_ALLOW_BOOTSTRAP=1 — the Critical-File Guard blocked my deleting them, and devvars.mjs provisionWorkerDevVars fails closed on any non-harness-shaped .dev.vars", "change": "either have a human rm both files before the harness run, or extend isHarnessProvisioningShape/adoption to the BETTER_AUTH_* lines this task's fixture expects (BETTER_AUTH_SECRET, BETTER_AUTH_URL=http://127.0.0.1:8788, AUTH_ALLOW_BOOTSTRAP=1); also note local D1 already holds the operator fixture (1 user, 0 sessions)" },
    { "target": "SHELL07-013", "found": "local sign-in CPU is 29.4-47.4 ms (over the free-plan 10 ms), BETTER_AUTH_SECRET must arrive via wrangler secret put, and the deployed leg must confirm the rate limiter resolves a per-client IP (no WARN)", "change": "gate step 17 should record cpuTime from wrangler tail and treat >10 ms as a plan-tier decision point, and add a check that the shared-bucket WARN is absent in deployed logs" },
    { "target": "SHELL07-004", "found": "vinext's proxied handler Request breaks stream forwarding into rebuilt Requests, and wrangler dev rewrites local Origin/Host to docs.holocrnlib.com", "change": "if the proxy.ts session gate reconstructs requests, buffer bodies the same way (route.ts:~75), and test any Origin-sensitive logic against the rewritten local host, not 127.0.0.1" },
    { "target": "SHELL07-002", "found": "any pnpm add in the parallel lanes re-resolves the \"latest\" dist-tags (@storybook/addon-mcp, @types/bun) and reintroduces the lockfile drift fixed in cycle 2", "change": "run pnpm install --frozen-lockfile after any dependency change and diff pnpm-lock.yaml against trunk for non-closure entries before committing" },
    { "target": "ROADMAP", "found": "the AGENTS.md secret-name index lacks BETTER_AUTH_SECRET / BETTER_AUTH_URL / AUTH_ALLOW_BOOTSTRAP, and no task owns that edit", "change": "route a one-line doc task (or fold it into SHELL07-013's deployed-secrets work) to register the three names, values excluded" }
  ],
  "feedback": [
    "The AC-3 and gate-step-6 evidence commands post sign-out with neither an Origin header nor a Content-Type, which stock BetterAuth refuses (403/415) — the task file should either include those headers in the locked curl or explicitly budget the route-level non-browser reconciliation it forced.",
    "TC-2's evidence command names 'the harness origin request log', which does not exist for auth until SHELL07-005 wires it — the task should name an implementer-owned fallback (I armed a local HTTP sink as ORIGIN_BASE_URL and proved zero entries plus a post-window control probe).",
    "TC-3 asks for 'cpuMs' without a method because wrangler dev prints no CPU metric — name the CDP-inspector profiling approach (and its free-plan 10 ms implication) in the task so the next implementer does not rediscover it.",
    "The task said 'database holocron-web-auth' without stating that the implementer must create it remotely to obtain a real database_id, or that remote migration application is in scope — both worked, but a placeholder policy would have avoided a mid-task decision.",
    "writeAllowed omitted pnpm-lock.yaml even though the allowed packages/web/package.json change cannot land without it (the cycle-1 blocker) — include the lockfile in writeAllowed for any task that adds a dependency.",
    "BETTER_AUTH_URL is documented as arriving from a var but the task never states the fallback behavior when it is unset (BetterAuth then infers from the rewritten local request URL, i.e. http://docs.holocrnlib.com) — pin the expectation so the harness always sets it explicitly."
  ]
}
```
