================================================================================
TASK: SHELL07-005 - Operator account bootstrap through the real sign-up entrypoint + harness seeding of the e2e credential
================================================================================

TASK_ID:     SHELL07-005
SPRINT:      sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:   INFRA
STATUS:     Completed

Commit: 5d13cb3b08ed39e79cc91bd21734362ab1c4063b
PRIORITY:    P0
POINTS:      3
WAVE:        B
AGENT:       planner=betterauth-planner | implementer=betterauth-implementer | reviewer=betterauth-reviewer
PROPOSED-BY: betterauth-planner
TDD_MODE:    skipped
RED_GREEN_REQUIRED: no
PROGRESS:    0/3 ACs complete

RUNTIME_COMMANDS:
  test:      node packages/web/scripts/auth-bootstrap.mjs --base-url http://127.0.0.1:8788 --email operator@holocron.local --password holocron-e2e-operator
  typecheck: null
  lint:      pnpm --filter @holocron/web run lint

--------------------------------------------------------------------------------
BACKGROUND
--------------------------------------------------------------------------------

The gate's start state — one seeded operator credential — does not exist: seed:e2e writes device Postgres only, and under the D1 ruling the operator lives in D1 where the Postgres seeder cannot reach. Create packages/web/scripts/auth-bootstrap.mjs: POST the real /api/auth/sign-up/email against a running Worker (local harness or deployed zone with AUTH_ALLOW_BOOTSTRAP temporarily set), idempotently. Wire it into scripts/lib/e2e-web/harness.mjs: extend the run-scoped .dev.vars provisioning body with BETTER_AUTH_SECRET (a fixed local dev value), BETTER_AUTH_URL=http://127.0.0.1:8788, AUTH_ALLOW_BOOTSTRAP=1, and the e2e operator credential; after the bound Worker boot gate, invoke the bootstrap script so every harness run starts with the credential present. Update .env.example with the new names (no secret values) and add the credential NAMES to the AGENTS.md secret index. Fix harness.mjs:21's stale "documents=18, document_assets=3" comment to the pinned 19/6 in passing. The ONE observable: gate step 5's curl signs in as operator@holocron.local and gets 200 + cookies — impossible before this task because no credential exists in any store.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- NEVER hand-insert a hash row — the operator exists only via POST /api/auth/sign-up/email against the real D1 binding (the 5-0 D1 ruling's owned consequence: seed:e2e writes device Postgres only and cannot reach D1)
- NEVER print or commit a production secret VALUE — the e2e credential is local-dev-only (the HOLO_KEY_MCP run-scoped precedent); the production credential's NAME alone enters AGENTS.md's value-free index
- The harness must FAIL FAST if an operator-owned .dev.vars conflicts with the run-scoped lines it appends (the devvars.mjs refuse-closed contract), never overwrite silently
- Local D1 state persists across harness runs while Postgres resets — the bootstrap MUST be idempotent (already-present is a success path, not an error)

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

**Objective / success state:** Every e2e-web harness run starts with exactly one real operator credential in local D1, created through BetterAuth's real sign-up endpoint.

Boundary contracts (from the merged promotion — binding):

- the operator is created ONLY through BetterAuth's own sign-up endpoint against the real D1 binding — real scrypt hash, never a hand-inserted hash row
- idempotent: re-running against a D1 that already holds the exact operator signs in (or probes get-session) and reports already-present — local D1 state persists across harness runs while Postgres resets
- the e2e credential (operator@holocron.local / holocron-e2e-operator) exists only in local wrangler D1 state and harness .dev.vars provisioning; the production credential lives in the operator's password manager and only its NAME enters AGENTS.md — never a value in any file
- the harness fails fast if an operator-owned .dev.vars conflicts with the run-scoped provisioning lines it appends

Touches capabilities: CAP-AUTH-01

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

Verification-checklist task (TDD skipped). Proof is the per-AC EVIDENCE_COMMAND against the real services named in VERIFICATION_SERVICE.

AC-1: auth-bootstrap.mjs creates the operator through the real sign-up endpoint, idempotently  [PRIMARY]
  VERDICT[red-hat 2026-09-15]: PASS — no SQL anywhere in the script; real POST /sign-up + sign-in probe idempotency (scripts/auth-bootstrap.mjs:106-136); GATE-RESULTS.md records Run-1 created + Run-2 already-present (HTTP 200).
  GIVEN: the harness Worker is held on 127.0.0.1:8788 with the bootstrap flag provisioned
  WHEN:  node scripts/auth-bootstrap.mjs runs twice against the same local D1
  THEN:  first run creates via real sign-up; second run reports already-present; the step-5 curl then signs in with 200 + both cookies

  DESCRIPTION: GIVEN the held harness Worker with AUTH_ALLOW_BOOTSTRAP=1, WHEN scripts/auth-bootstrap.mjs runs against it, THEN it POSTs the real /api/auth/sign-up/email and reports the operator created; WHEN it runs a second time against the same D1, THEN it reports already-present (probing sign-in or get-session) without erroring.

  FLOW_REF:             null
  TEST_TIER:            integration
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding, driven by the real sign-up endpoint
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (INFRA: gate-step proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (INFRA: proof via EVIDENCE_COMMAND below + gate steps)
  EVIDENCE_COMMAND:     node packages/web/scripts/auth-bootstrap.mjs --base-url http://127.0.0.1:8788 --email operator@holocron.local --password holocron-e2e-operator && node packages/web/scripts/auth-bootstrap.mjs --base-url http://127.0.0.1:8788 --email operator@holocron.local --password holocron-e2e-operator && curl -s -D - -o /dev/null -X POST http://127.0.0.1:8788/api/auth/sign-in/email -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:8788' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}'
  EVIDENCE_EXPECTED:    run 1 prints created via POST /api/auth/sign-up/email; run 2 prints already-present; the curl answers HTTP/1.1 200 OK with both better-auth cookies (gate step 5's observable — impossible pre-sprint because no credential exists in any store)

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the script hand-inserts a hash row instead of calling the real sign-up endpoint (a stubbed seed would leave a row the real scrypt verify cannot open)
    - the idempotent path is a no-op that errors on the second run, breaking every subsequent harness run
    - the credential is absent, so the step-5 sign-in curl answers `401` instead of `200`
  EVIDENCE: stdout (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding, driven by the real sign-up endpoint
  CASES:
    - START_REF: cold_harness_stack
      ACTION (cli_user): run scripts/auth-bootstrap.mjs against the held Worker; run it a second time against the same D1
      MUST_OBSERVE:
        - run 1 reports the operator created via `POST /api/auth/sign-up/email`
        - run 2 reports `already-present` with exit code `0`
        - the subsequent sign-in curl answers `200` with `2` better-auth set-cookie lines
      MUST_NOT_OBSERVE:
        - a SQL INSERT into the D1 `user` table anywhere in the script
        - an error exit on the second run
        - 0 better-auth cookies on the sign-in curl

AC-2: The harness provisions BETTER_AUTH_* and bootstraps on every run
  VERDICT[red-hat 2026-09-15]: PASS — provisioningBody writes BETTER_AUTH_SECRET/BETTER_AUTH_URL/AUTH_ALLOW_BOOTSTRAP=1/HOLO_KEY_WEB run-scoped (scripts/lib/e2e-web/devvars.mjs:96-105); harness runs the bootstrap with a wait gate (scripts/lib/e2e-web/harness.mjs:143,1019-1048); cold boot green in the 09-15 gate run.
  GIVEN: a cold harness run with fresh Postgres and persisted local D1
  WHEN:  pnpm e2e:web --hold runs end to end
  THEN:  credential present before pass 1; suite green with documents:19 in the seed self-report; step-5 curl 200

  DESCRIPTION: GIVEN a cold harness invocation, WHEN pnpm e2e:web runs, THEN the run-scoped .dev.vars gains BETTER_AUTH_SECRET / BETTER_AUTH_URL=http://127.0.0.1:8788 / AUTH_ALLOW_BOOTSTRAP=1, the bootstrap runs after the Worker boot gate, and the full suite (gate step 1) plus the step-5 sign-in curl both pass against the provisioned credential.

  FLOW_REF:             null
  TEST_TIER:            integration
  VERIFICATION_SERVICE: the managed e2e-web harness (real Postgres + real Hono origin + built vinext Worker on wrangler-local workerd + local D1)
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (INFRA: gate-step proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (INFRA: proof via EVIDENCE_COMMAND below + gate steps)
  EVIDENCE_COMMAND:     pnpm e2e:web --hold  (then, held: the AC-1 sign-in curl)
  EVIDENCE_EXPECTED:    gate step 1's terminal output: suite-green line with 'documents":19' in the seed self-report; then step 5's curl 200 — the credential was provisioned and bootstrapped inside the run

  SCENARIO (validated: validate_scenario.py — zero CRITICAL/HIGH):
  NEGATIVE_CONTROL: would fail if
    - the .dev.vars provisioning is omitted or stubbed, so the Worker boots without BETTER_AUTH_URL and the auth route answers `500` on every call
    - the bootstrap invocation is skipped, so the harness runs with `0` operators and every sign-in assertion fails
    - an operator-owned .dev.vars is silently overwritten instead of failing fast
  EVIDENCE: stdout (required_capture=true)
  TIER: visible | TEST_TIER: integration | TOPOLOGY: single-node
  VERIFICATION_SERVICE: the managed e2e-web harness (real Postgres + real Hono origin + built vinext Worker on wrangler-local workerd + local D1)
  CASES:
    - START_REF: cold_harness_stack
      ACTION (cli_user): run `pnpm e2e:web --hold` from the repo root; while held, run the gate-step-5 sign-in curl
      MUST_OBSERVE:
        - the seed self-report contains `"documents":19`
        - the suite-green closing line with `0` failed and `0` skipped
        - the held Worker signs the operator in with `200`
      MUST_NOT_OBSERVE:
        - the stale `documents=18, document_assets=3` comment surviving at harness.mjs:21
        - an empty .dev.vars (0 BETTER_AUTH provisioning lines)
        - the harness exiting before pass 1 because the credential is missing

AC-3: Credential surface is name-only
  VERDICT[red-hat 2026-09-15]: PASS — AGENTS.md:76-82 and .env.example:110-122 carry names/comments only; the only literals are the declared local-dev harness values (devvars.mjs) and lane-test non-secrets.
  GIVEN: the task's edits land
  WHEN:  the committed surface is inspected
  THEN:  names present in AGENTS.md + .env.example; zero production values in any file

  DESCRIPTION: The new credential NAMES (BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_ALLOW_BOOTSTRAP, HOLO_KEY_WEB, the production operator credential) appear in AGENTS.md's value-free index and .env.example with comments only; the PRODUCTION credential value and a real BETTER_AUTH_SECRET value appear in no committed file (the local e2e value in harness provisioning is the accepted run-scoped local-dev exception, per the HOLO_KEY_MCP precedent).

  FLOW_REF:             null
  TEST_TIER:            null
  VERIFICATION_SERVICE: null
  SURFACE_POLICY:       null
  TDD_STATE:            none
  TEST_FILE:            null (INFRA: gate-step proof, see EVIDENCE_COMMAND)
  TEST_FUNCTION:        null
  VERIFY:               null (INFRA: proof via EVIDENCE_COMMAND below + gate steps)
  EVIDENCE_COMMAND:     git grep -n 'BETTER_AUTH_SECRET\|AUTH_ALLOW_BOOTSTRAP\|HOLO_KEY_WEB' -- AGENTS.md .env.example
  EVIDENCE_EXPECTED:    name-only entries in both files; no value-bearing line (repo-hygiene criterion — not a product-behavior AC, so it carries no scenario by design on this INFRA task)

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | harness.mjs:21's stale 'documents=18, document_assets=3' comment reads the pinned 19/6 (boy-scout fix while touching the file). | AC-2 | `null (evidence_command)` |
| TC-2 | The harness refuses fail-closed when an operator-owned .dev.vars conflicts with the run-scoped provisioning lines (the devvars.mjs contract extended to the BETTER_AUTH_* lines). | AC-2 | `null (evidence_command)` |
| TC-3 | The deployed bootstrap path is the put-flag / bootstrap / delete-flag sequence, and the production credential never appears in a file (executed at gate step 19 by SHELL07-013; this task only ships the script that sequence drives). | AC-1 | `null (evidence_command)` |

--------------------------------------------------------------------------------
READING LIST (max 5 — canonical pattern first)
--------------------------------------------------------------------------------

1. scripts/lib/e2e-web/devvars.mjs [PRIMARY PATTERN]
   - Lines: 1-25
   - Focus: PRIMARY PATTERN — the run-scoped .dev.vars provisioning contract (0600, removal only of byte-identical harness lines, fail-closed on operator conflict) the BETTER_AUTH_* lines must follow
2. scripts/lib/e2e-web/harness.mjs
   - Lines: 855-880
   - Focus: the run-scoped env precedent (HOLO_KEY_MCP: ambient wins, else the pinned e2e key, never committed) the bootstrap invocation and credential follow
3. scripts/lib/e2e-web/harness.mjs
   - Lines: 160-175
   - Focus: EXPECTED_SEED pins documents=19 / document_assets=6 — the stale line-21 comment this task fixes to match
4. AGENTS.md
   - Lines: 55-70
   - Focus: the value-free credential-name index the new names (BETTER_AUTH_SECRET, AUTH_ALLOW_BOOTSTRAP, operator credential, HOLO_KEY_WEB) join
5. .env.example
   - Lines: 1-15
   - Focus: the name-plus-comment template shape the new BETTER_AUTH_* entries follow — values never

Coding standards: AGENTS.md

--------------------------------------------------------------------------------
GUARDRAILS / SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/web/scripts/auth-bootstrap.mjs
- scripts/lib/e2e-web/harness.mjs
- .env.example
- AGENTS.md
writeProhibited:
- Any file not explicitly listed above
supersedes: [] (no existing tests changed)

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS
--------------------------------------------------------------------------------

Verification-checklist flow (TDD skipped — INFRA):
1. Read the READING LIST primary pattern and the per-AC EVIDENCE_COMMAND.
2. Implement the change inside writeAllowed only.
3. Execute each AC's EVIDENCE_COMMAND against the real services named in
   VERIFICATION_SERVICE and capture the EVIDENCE_EXPECTED output verbatim.
4. Run lint (typecheck is null on this script/config task). 5. Report per-AC evidence, not 'done'.
Never: hand-insert a hash row; print or commit a secret value; silently overwrite an
operator-owned .dev.vars; or claim an AC without its captured evidence output.

--------------------------------------------------------------------------------
ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)
--------------------------------------------------------------------------------

- Gate `gate_step_1_harness_green`: `pnpm e2e:web --hold` -> suite green, documents":19 in the seed self-report
- Gate `gate_step_5_sign_in`: `the AC-1 sign-in curl` -> HTTP/1.1 200 OK + both better-auth cookies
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
3. All AC proofs pass: node packages/web/scripts/auth-bootstrap.mjs --base-url http://127.0.0.1:8788 --email operator@holocron.local --password holocron-e2e-operator (twice — created then already-present) + the gate-step-5 sign-in curl
4. Type check: n/a (script/config task — typecheck is null by design)
5. Lint: pnpm --filter @holocron/web run lint -> exit 0
6. Scope: git diff --name-only ⊆ writeAllowed
7. Integration/E2E coverage: PRIMARY AC tier is integration/e2e (no unit PRIMARY)
8. Scenario un-fakeable: validate_scenario.py exit 0 on the contract below; the PRIMARY
   proof was impossible pre-sprint (no credential exists in any store); captured
   evidence shows the seeded MUST_OBSERVE values, not 'tests passed'
9. Functional-flow ownership: no locked flow owned (INFRA by design — the harness run and
   gate-step curls are the proof); the REQUIREMENT-CONTRACT below carries identical proof fields

--------------------------------------------------------------------------------
REVIEW CRITERIA (for betterauth-reviewer)
--------------------------------------------------------------------------------

Must pass:
- One proof per AC; proofs verify behavior (real sign-up creation, idempotent
  already-present, harness provisioning, name-only credential surface)
- Minimal implementation; no gold-plating; SCOPE respected
- Pattern consistent with the READING LIST primary pattern (devvars.mjs refuse-closed contract)
Should verify:
- No secret VALUE reaches a file, log, or artifact (names only; the local e2e credential
  is the accepted run-scoped local-dev exception)
- Idempotency: second run reports already-present with exit 0; no SQL INSERT anywhere;
  the harness fails fast on an operator-owned .dev.vars conflict
Verdict: APPROVED | NEEDS_FIXES

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

Depends on: SHELL07-001
Blocks:     SHELL07-007
Parallel:   SHELL07-004, SHELL07-006 (same wave B — no shared write paths)

--------------------------------------------------------------------------------
NOTES
--------------------------------------------------------------------------------

merge_note: MERGE NOTE: absorbs nextjs-planner SHELL07-006 (bootstrap-operator.mjs + E2E_OPERATOR_* export) — same task, same entrypoint; betterauth's version is the superset. Owns the AGENTS.md secret-index NAME edits for both the operator credential and HOLO_KEY_WEB (avoids the wave-A write collision with SHELL07-002).

orchestrator_flag: TASK-TYPE DIVERGENCE, deliberate: my dispatch instruction lists SHELL07-005 as (INFRA, 3, wave B) while SPRINT.md's table prints FEATURE for the same id/title/agent/points/wave. I preserved every frozen column (id, title, agent, points, wave) and used task_type INFRA per the dispatch. Why it matters structurally: this task's merged write_allowed contains no test path, so as a FEATURE task every integration/e2e AC would need a locked-flow binding whose test file it does not own (FLOW_PROOF_UNOWNED + TEST_PATH_UNOWNED, guaranteed validator rejection); as INFRA it verifies through the harness run and the gate-step curls, exactly like sprint-06's shell-verified CONFIG tasks. If the orchestrator wants FEATURE back, the remedy is a lane test path added to write_allowed — a write-set change I was told to preserve, so I did not make it.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- The BetterAuth server surface being bootstrapped against (SHELL07-001)
- The deployed-zone put-flag/bootstrap/delete-flag execution and its 403 re-probe (SHELL07-013, gate steps 18-19)
- The browser sign-in flow that consumes the credential (SHELL07-007)

<!-- REQUIREMENT-CONTRACT v1
{
 "version": "1",
 "task_id": "SHELL07-005",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "cold_harness_stack": {
   "description": "The managed e2e harness mid-boot: Postgres and the real Hono origin are up, the built vinext Worker is bound on 127.0.0.1:8788 with a run-scoped .dev.vars carrying BETTER_AUTH_SECRET (fixed local dev value), BETTER_AUTH_URL=http://127.0.0.1:8788 and AUTH_ALLOW_BOOTSTRAP=1; the local D1 user table holds 0 operator rows before bootstrap runs",
   "seed_method": "cli",
   "records": [
    "the harness booted the Worker with the BETTER_AUTH_* provisioning lines in place",
    "local D1 `user` table count is `0` before the bootstrap call on a fresh state",
    "the operator credential is created through BetterAuth's own sign-up endpoint, never a SQL insert"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "GIVEN the held harness Worker with AUTH_ALLOW_BOOTSTRAP=1, WHEN scripts/auth-bootstrap.mjs runs against it, THEN it POSTs the real /api/auth/sign-up/email and reports the operator created; WHEN it runs a second time against the same D1, THEN it reports already-present (probing sign-in or get-session) without erroring.",
   "maps_to_ac": null,
   "primary": true,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": "integration",
   "verification_service": "built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding, driven by the real sign-up endpoint",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "built vinext Worker on wrangler-local workerd + real Cloudflare D1 binding, driven by the real sign-up endpoint",
    "negative_control": {
     "would_fail_if": [
      "the script hand-inserts a hash row instead of calling the real sign-up endpoint (a stubbed seed would leave a row the real scrypt verify cannot open)",
      "the idempotent path is a no-op that errors on the second run, breaking every subsequent harness run",
      "the credential is absent, so the step-5 sign-in curl answers `401` instead of `200`"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "cold_harness_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run scripts/auth-bootstrap.mjs against the held Worker",
        "run it a second time against the same D1"
       ]
      },
      "end_state": {
       "must_observe": [
        "run 1 reports the operator created via `POST /api/auth/sign-up/email`",
        "run 2 reports `already-present` with exit code `0`",
        "the subsequent sign-in curl answers `200` with `2` better-auth set-cookie lines"
       ],
       "must_not_observe": [
        "a SQL INSERT into the D1 `user` table anywhere in the script",
        "an error exit on the second run",
        "0 better-auth cookies on the sign-in curl"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "GIVEN a cold harness invocation, WHEN pnpm e2e:web runs, THEN the run-scoped .dev.vars gains BETTER_AUTH_SECRET / BETTER_AUTH_URL=http://127.0.0.1:8788 / AUTH_ALLOW_BOOTSTRAP=1, the bootstrap runs after the Worker boot gate, and the full suite (gate step 1) plus the step-5 sign-in curl both pass against the provisioned credential.",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": "integration",
   "verification_service": "the managed e2e-web harness (real Postgres + real Hono origin + built vinext Worker on wrangler-local workerd + local D1)",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "topology": "single-node",
    "verification_service": "the managed e2e-web harness (real Postgres + real Hono origin + built vinext Worker on wrangler-local workerd + local D1)",
    "negative_control": {
     "would_fail_if": [
      "the .dev.vars provisioning is omitted or stubbed, so the Worker boots without BETTER_AUTH_URL and the auth route answers `500` on every call",
      "the bootstrap invocation is skipped, so the harness runs with `0` operators and every sign-in assertion fails",
      "an operator-owned .dev.vars is silently overwritten instead of failing fast"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "cold_harness_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `pnpm e2e:web --hold` from the repo root",
        "while held, run the gate-step-5 sign-in curl"
       ]
      },
      "end_state": {
       "must_observe": [
        "the seed self-report contains `\"documents\":19`",
        "the suite-green closing line with `0` failed and `0` skipped",
        "the held Worker signs the operator in with `200`"
       ],
       "must_not_observe": [
        "the stale `documents=18, document_assets=3` comment surviving at harness.mjs:21",
        "an empty .dev.vars (0 BETTER_AUTH provisioning lines)",
        "the harness exiting before pass 1 because the credential is missing"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "description": "The new credential NAMES (BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_ALLOW_BOOTSTRAP, HOLO_KEY_WEB, the production operator credential) appear in AGENTS.md's value-free index and .env.example with comments only; the PRODUCTION credential value and a real BETTER_AUTH_SECRET value appear in no committed file (the local e2e value in harness provisioning is the accepted run-scoped local-dev exception, per the HOLO_KEY_MCP precedent).",
   "maps_to_ac": null,
   "primary": false,
   "flow_ref": null,
   "test_file": null,
   "test_function": null,
   "verify": null,
   "test_tier": null,
   "verification_service": null,
   "surface_policy": null,
   "scenario": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "harness.mjs:21's stale 'documents=18, document_assets=3' comment reads the pinned 19/6 (boy-scout fix while touching the file).",
   "maps_to_ac": "AC-2",
   "verify": null,
   "evidence_command": "sed -n '21p' scripts/lib/e2e-web/harness.mjs",
   "evidence_expected": "the comment names documents=19 and document_assets=6"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The harness refuses fail-closed when an operator-owned .dev.vars conflicts with the run-scoped provisioning lines (the devvars.mjs contract extended to the BETTER_AUTH_* lines).",
   "maps_to_ac": "AC-2",
   "verify": null,
   "evidence_command": "create a .dev.vars carrying a conflicting BETTER_AUTH_URL line and start the harness",
   "evidence_expected": "the harness exits with the refuse-closed remedy naming the file and the exact removal step"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The deployed bootstrap path is the put-flag / bootstrap / delete-flag sequence, and the production credential never appears in a file (executed at gate step 19 by SHELL07-013; this task only ships the script that sequence drives).",
   "maps_to_ac": "AC-1",
   "verify": null,
   "evidence_command": "gate step 19: npx wrangler secret put AUTH_ALLOW_BOOTSTRAP; node scripts/auth-bootstrap.mjs --base-url https://docs.holocrnlib.com --email … --password …; npx wrangler secret delete AUTH_ALLOW_BOOTSTRAP",
   "evidence_expected": "bootstrap prints created (or already found) exactly one operator; the password comes from the operator's password manager, never a file"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-005",
  "commit_sha": "5d13cb3b08ed39e79cc91bd21734362ab1c4063b",
  "done": "Provenance confirmed — this session implemented SHELL07-005 (cycle-1 commit a1ac158076447eaec97f45f7c0cdce8fd436e7c0, cycle-2 format-only fix 5d13cb3b08ed39e79cc91bd21734362ab1c4063b, merged to main as 554392d628209d81823d83ade7fad0feb4b1be69). Landed: packages/web/scripts/auth-bootstrap.mjs (idempotent operator creation through the real POST /api/auth/sign-up/email, sign-in probe first, no SQL, password never printed); scripts/lib/e2e-web/harness.mjs (BETTER_AUTH_* run-scoped .dev.vars block under the PUBLIC_DOCS_ORIGIN append/strip discipline, Gate 6b bootstrap after the bound Worker boot gate, E2E_OPERATOR_* Playwright export, line-21 comment fixed to documents=19/document_assets=6); .env.example and AGENTS.md name-only credential surface; live evidence committed under .tmp/SHELL07-005/cycle-1/green/ (created -> already-present exit 0 -> gate-step-5 curl HTTP 200 with both better-auth cookies; full pnpm e2e:web run suite green 188+1 passed, 0 failed, 0 skipped, seed documents=19 document_assets=6; TC-2 refuse-closed exit 5 with the operator file untouched).",
  "deviations": [
    "All evidence ran on E2E_BASE_URL=http://127.0.0.1:8790 instead of the task's 8788 because the parallel SHELL07-004 wave task's worker held 8788 for the entire session; the harness's own sanctioned parallel-run knob was used, and BETTER_AUTH_URL stayed pinned to the literal http://127.0.0.1:8788 per the stable-bytes contract.",
    "The background sentence 'extend the run-scoped .dev.vars provisioning body with ... and the e2e operator credential' was resolved against AC-2's binding text and the REQUIREMENT-CONTRACT fixture (three names only in .dev.vars): the credential rides the Gate 6b bootstrap invocation plus the E2E_OPERATOR_EMAIL/E2E_OPERATOR_PASSWORD Playwright export, not a .dev.vars line.",
    "Local D1 migrations are not applied by the harness (outside the task's spec); they remain one-time local setup via wrangler d1 migrations apply DB --local per packages/web/wrangler.jsonc:38-48, and a fresh clone's first harness run fails closed at Gate 6b with the auth-bootstrap log naming the failure."
  ],
  "concerns": [
    "The primary checkout's local D1 holds the operator created during SHELL07-001's evidence runs; if that row was created with a password other than holocron-e2e-operator, the first post-merge harness run fails closed with the script's 'already exists with a DIFFERENT password' remedy at packages/web/scripts/auth-bootstrap.mjs:137-145 — watch the first primary-checkout run.",
    "wrangler dev watches packages/web/.dev.vars, so any concurrent write to it (e.g. a TC-2-style operator-conflict probe) while a harness holds its worker hot-reloads bindings mid-suite; TC-2 probes must be serialized against live harness runs.",
    "The TC-2 probe file .kb-run-sprint/worktrees/.../SHELL07-005/packages/web/.dev.vars (placeholder values only) still needs a manual rm — the Critical-File Guard blocks agents from deleting .dev.vars paths; any harness run in that worktree refuses closed on it by design.",
    "The Bash tool's 120s default timeout SIGTERMs run_in_background pipelines mid-boot; holding the harness requires the daemonize pattern (python os.setsid fork) used in this session, and the SIGTERM'd run's cleanup was verified graceful (4/4 descendants, ports freed)."
  ],
  "findings": [
    "wrangler-local's custom-domain route rewrite carries trusted-origin validation even on non-default worker ports: the pinned BETTER_AUTH_URL=8788 provisioning works when the harness runs on 8790 because the rewritten plain-http docs.holocrnlib.com origin (lib/auth.ts TRUSTED_ORIGINS) is what the origin check sees, confirmed live by the 200+cookies curl in ac1-evidence-command.txt.",
    "Each bootstrap probe/sign-up mints a real session row (BetterAuth autoSignIn default), so local D1 accumulates session rows across harness runs — harmless for sign-in, but SHELL07-001's '0 sessions' fixture note no longer holds after harness runs.",
    "The raw seed self-report JSON at .tmp/e2e-web/logs/seed.log is wiped by the next harness start (resetLogs in scripts/lib/e2e-web/logs.mjs) — raw-report evidence must be captured before any subsequent harness invocation; only the stdout gate line survives in committed harness logs.",
    "biome's default 20-diagnostic cap hid a format error in the new file from the first lint pass (root-biome with explicit script paths also reports them ignored, while the web package's lint DOES check scripts/*.mjs) — verifying a new file is clean requires biome check --max-diagnostics=100 from packages/web.",
    "tmux is unavailable in this agent sandbox (no server socket); the reliable hold pattern is a python os.setsid daemon feeding `(sleep N) | pnpm e2e:web --hold`, released cleanly by killing the sleep for a stdin-EOF exit 0."
  ],
  "scope_impact": [
    {"target": "SHELL07-009", "found": "The exact provisioning bytes this task pinned: BETTER_AUTH_SECRET=local-e2e-web-better-auth-secret-0123456789abcdef (scripts/lib/e2e-web/harness.mjs:161), BETTER_AUTH_URL=http://127.0.0.1:8788, AUTH_ALLOW_BOOTSTRAP=1, appended after PUBLIC_DOCS_ORIGIN with the stripHarnessAppendedLines normalize/strip pair (harness.mjs:420-447)", "change": "Its devvars.mjs isHarnessProvisioningShape extension must adopt BOTH stale forms a hard-killed run leaves (module 3-line + docs + auth block, and pre-005 module 3-line + docs) while still refusing foreign files, and must keep the local secret literal byte-stable if it moves the lines into provisioningBody"},
    {"target": "SHELL07-007", "found": "E2E_OPERATOR_EMAIL / E2E_OPERATOR_PASSWORD are exported in the harness Playwright env (harness.mjs playwrightEnv block)", "change": "The browser sign-in spec should read those env names instead of hardcoding the credential"},
    {"target": "SHELL07-013", "found": "The deployed leg drives this same script (--base-url https://docs.holocrnlib.com); its fail-closed paths print exact remedies for 403 flag-absent, USER_ALREADY_EXISTS-with-different-password, and 429 rate-limit (auth-bootstrap.mjs:108-150)", "change": "Gate step 19's expected outputs can quote those literal lines, and the put-flag/bootstrap/delete-flag sequence should not retry aggressively given the /sign-in/email 10-per-minute D1 rate limit"},
    {"target": "SHELL07-004", "found": "Its worktree's held worker occupied port 8788 for this entire session, forcing the E2E_BASE_URL port substitution", "change": "Parallel wave-B harness runs must pin distinct E2E_BASE_URL ports (already supported by the harness) or serialize"},
    {"target": "GATE:sprint-07 gate step 5", "found": "The locked curl targets 127.0.0.1:8788; the identical curl against my 8790 evidence run answered HTTP 200 with both better-auth set-cookie lines (ac1-evidence-command.txt)", "change": "None to the locked command, but the gate runner must ensure 8788 is free of parallel-wave workers before executing it"}
  ],
  "feedback": [
    "The background's '.dev.vars gains ... and the e2e operator credential' contradicts AC-2's binding list and the REQUIREMENT-CONTRACT fixture (three names only); the file should state the credential rides the bootstrap invocation plus the E2E_OPERATOR_* Playwright export.",
    "The EVIDENCE_COMMAND hardcodes base URL 8788 with no parallel-wave fallback note; one line ('if a parallel wave task holds 8788, run on a free E2E_BASE_URL port and record the substitution') would have saved a session real time.",
    "writeAllowed omits scripts/lib/e2e-web/devvars.mjs, so the refuse-closed extension to the BETTER_AUTH_* lines had to live as harness-appended bytes — deliberate per the SHELL07-009 handoff, but the task file should name that placement so a reviewer does not expect a devvars.mjs edit.",
    "The 'yours must be clean' lint criterion needs biome check --max-diagnostics=100 from packages/web to be verifiable; the default 20-diagnostic cap hides format errors in new files and caused the cycle-2 round trip."
  ]
}
```
