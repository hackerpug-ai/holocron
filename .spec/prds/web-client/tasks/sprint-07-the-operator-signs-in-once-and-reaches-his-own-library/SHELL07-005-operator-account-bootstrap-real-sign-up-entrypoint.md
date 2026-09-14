================================================================================
TASK: SHELL07-005 - Operator account bootstrap through the real sign-up entrypoint + harness seeding of the e2e credential
================================================================================

TASK_ID:     SHELL07-005
SPRINT:      sprint-07-the-operator-signs-in-once-and-reaches-his-own-library
TASK_TYPE:   INFRA
STATUS:      Backlog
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
