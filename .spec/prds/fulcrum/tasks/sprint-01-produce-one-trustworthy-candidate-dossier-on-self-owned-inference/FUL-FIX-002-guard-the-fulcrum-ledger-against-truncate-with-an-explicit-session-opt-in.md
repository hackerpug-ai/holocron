# FUL-FIX-002: Guard the Fulcrum ledger against TRUNCATE with an explicit session opt-in

> Status: ✅ Completed
> Commit: b780586e
> Completed: 2026-09-03T05:53:58Z
> Assignee: mastra-implementer
> Priority: P0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-002
TYPE:                 FEATURE
POINTS:               5
WAVE:                 R2
PROPOSED BY:          mastra-planner
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

TRUNCATE on any of the 8 append-only Fulcrum ledger tables raises for every role including the owner, unless the caller has deliberately set the session GUC `fulcrum.allow_ledger_reset` inside the same transaction.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST add migration `0043_fulcrum_truncate_guard.sql` with a contiguous ordinal — 0042 (FUL-FIX-001) is the immediate predecessor
- MUST reuse enforce_append_only() and the BEFORE TRUNCATE ... FOR EACH STATEMENT pattern from 0031_data_plane_ponr_truncate_guard.sql — do not invent a second mechanism
- MUST cover all 8 tables: belief_scores, weight_versions, weight_components, domain_tier_versions, domain_tiers, touches, probes, claim_evidence_bindings
- MUST ship the opt-in as a transaction-scoped GUC (SET LOCAL fulcrum.allow_ledger_reset = 'on') so it cannot leak past COMMIT
- MUST ship resetFulcrumLedger() as the single sanctioned reset path
- NEVER weaken the existing UPDATE/DELETE triggers from 0041
- NEVER modify the three landed Fulcrum suites — FUL-FIX-003 owns rewiring them
- NEVER grant the opt-in to production configuration or any path under packages/platform/src/

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/src/db/migrations/0043_fulcrum_truncate_guard.sql (NEW)
- packages/platform/tests/integration/helpers/fulcrum-ledger-reset.ts (NEW)
- packages/platform/tests/integration/fulcrum-truncate-guard.test.ts (NEW)

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): 
- [ ] AC-2: 
- [ ] AC-3: 
- [ ] AC-4: 
- [ ] pnpm test:integration passes + pnpm tsgo --noEmit clean
- [ ] Only writeAllowed files modified (git diff --name-only)

AC-1: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod connected as the mortal_context owner role
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod connected as the mortal_context owner role
    NEGATIVE_CONTROL: the BEFORE TRUNCATE triggers are omitted from migration 0043 so TRUNCATE empties the ledger silently; the guard is installed on 1 table only, mirroring 0031, so the other 7 stay unprotected; the test loops over a hardcoded 3-table list instead of the full 8, so dropping 5 guards leaves the suite green; the assertion counts thrown errors without naming the table, so a single unrelated failure is read as 8 refusals
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: populated_fulcrum_ledger
        ACTOR:     cli_user
        STEP:      run `bun packages/platform/src/cli/holo.ts db:migrate` so migration 0043 is applied
        STEP:      capture `SELECT count(*)` for each of the 8 tables
        STEP:      attempt `TRUNCATE` on each of the 8 tables in a separate transaction as mortal_context with no opt-in set
        STEP:      re-capture `SELECT count(*)` for all 8 tables
        MUST_OBSERVE:     8 distinct TRUNCATE statements each raise an error naming its own table as append-only
        MUST_OBSERVE:     the collected refused-table name set has size 8 and equals the 8 table names under test
        MUST_OBSERVE:     `SELECT count(*) FROM belief_scores` reads the same value before and after, and that value is greater than 0
        MUST_OBSERVE:     `SELECT count(*) FROM domain_tiers` still returns 8
        MUST_OBSERVE:     the post-attempt row counts for all 8 tables equal the pre-attempt row counts
        MUST_NOT_OBSERVE: any of the 8 TRUNCATE statements completing with 0 errors raised
        MUST_NOT_OBSERVE: `SELECT count(*) FROM belief_scores` returning 0 after the attempts
        MUST_NOT_OBSERVE: a refused-table name set that is empty
        MUST_NOT_OBSERVE: fewer than 8 tables represented in the captured refusals

AC-2: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod (packages/platform/src/db/client.ts)
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod (packages/platform/src/db/client.ts)
    NEGATIVE_CONTROL: the guard has no opt-in branch at all, so the sanctioned reset is refused and the two landed suites are deleted as a capability; the opt-in is read from an environment variable rather than the transaction GUC, so a stale export unlocks every connection; `resetFulcrumLedger()` is a no-op that reports success without issuing any TRUNCATE; the test asserts the helper returned without re-reading the persisted row counts
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: populated_fulcrum_ledger
        ACTOR:     cli_user
        STEP:      confirm `SELECT count(*) FROM belief_scores` returns a value greater than 0
        STEP:      open a transaction, run `SET LOCAL fulcrum.allow_ledger_reset = 'on'`, call `resetFulcrumLedger()` and COMMIT
        STEP:      SELECT count(*) for each of the 8 append-only tables
        MUST_OBSERVE:     the transaction commits with 0 errors raised
        MUST_OBSERVE:     `SELECT count(*) FROM belief_scores` returns 0 after the sanctioned reset
        MUST_OBSERVE:     all 8 append-only tables return a row count of 0
        MUST_OBSERVE:     the pre-reset `belief_scores` count captured in the evidence is greater than 0
        MUST_NOT_OBSERVE: `resetFulcrumLedger()` raising an append-only error under a correctly set opt-in
        MUST_NOT_OBSERVE: `SELECT count(*) FROM belief_scores` still returning its pre-reset value, unchanged
        MUST_NOT_OBSERVE: an empty list of reset tables in the captured evidence
        MUST_NOT_OBSERVE: fewer than 8 tables reset

AC-3: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod on one reused connection across two transactions
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod on one reused connection across two transactions
    NEGATIVE_CONTROL: the opt-in is implemented with `SET` rather than `SET LOCAL`, so it persists on the connection and the second TRUNCATE is unchanged in behaviour and succeeds; the second leg opens a fresh connection, so connection-scoped leakage is absent from the test and cannot be detected; the guard reads a hardcoded true after any prior opt-in in the session; the assertion checks only that no exception escaped the helper, so a silent no-op passes
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: populated_fulcrum_ledger
        ACTOR:     cli_user
        STEP:      on connection A open a transaction, `SET LOCAL fulcrum.allow_ledger_reset = 'on'`, call `resetFulcrumLedger()` and COMMIT
        STEP:      re-seed 3 `belief_scores` rows on connection A
        STEP:      on the SAME connection A open a new transaction and attempt `TRUNCATE belief_scores` without setting the GUC
        STEP:      SELECT count(*) FROM belief_scores
        MUST_OBSERVE:     the second TRUNCATE raises an error naming `belief_scores` as append-only
        MUST_OBSERVE:     `SELECT count(*) FROM belief_scores` still returns 3
        MUST_OBSERVE:     `SHOW fulcrum.allow_ledger_reset` on connection A reads `off` in the second transaction
        MUST_OBSERVE:     the first transaction and the second used 1 identical connection identity
        MUST_NOT_OBSERVE: the second TRUNCATE completing with 0 errors raised
        MUST_NOT_OBSERVE: `SELECT count(*) FROM belief_scores` returning 0 after the second attempt
        MUST_NOT_OBSERVE: `SHOW fulcrum.allow_ledger_reset` reading `on` outside the opt-in transaction
        MUST_NOT_OBSERVE: an empty captured connection identity

AC-4: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real filesystem scan of packages/platform/src and packages/platform/tests
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real filesystem scan of packages/platform/src and packages/platform/tests
    NEGATIVE_CONTROL: a production module sets the GUC so the barrier is unchanged for the runtime and the guard is decorative; the scan is a static string list rather than a real filesystem read, so a new setter is absent from the result; the scan path is hardcoded to a single file instead of walking the module tree; the assertion accepts an empty scan result as a pass, so a broken glob reports green
    EVIDENCE:         file_artifact (required_capture=True)
    CASES:
      - START_REF: landed_platform_tree
        ACTOR:     cli_user
        STEP:      walk every `.ts` file under `packages/platform/src/` and count occurrences of the literal `fulcrum.allow_ledger_reset`
        STEP:      walk every `.ts` file under `packages/platform/tests/` and collect the files containing that literal
        STEP:      count the `.ts` files walked in each tree
        MUST_OBSERVE:     the count of `fulcrum.allow_ledger_reset` occurrences under `packages/platform/src/` reads 0
        MUST_OBSERVE:     the number of `.ts` files walked under `packages/platform/src/` is greater than 50
        MUST_OBSERVE:     exactly 1 file under `packages/platform/tests/` contains the literal, and it is `helpers/fulcrum-ledger-reset.ts`
        MUST_OBSERVE:     the migration `0043_fulcrum_truncate_guard.sql` contains the literal `fulcrum.allow_ledger_reset` at least 1 time
        MUST_NOT_OBSERVE: an empty file list from the `packages/platform/src/` walk, which would make the 0 count meaningless
        MUST_NOT_OBSERVE: 0 files walked under `packages/platform/tests/`
        MUST_NOT_OBSERVE: a second setter file under `packages/platform/tests/` beyond the sanctioned helper
        MUST_NOT_OBSERVE: any occurrence of the literal under `packages/platform/src/`

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-001
- Blocks: FUL-FIX-003

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "populated_fulcrum_ledger": {
      "description": "a migrated holocron_nonprod database seeded through the Fulcrum contract-compile CLI so each of the 8 append-only tables holds at least 1 row and domain_tiers holds exactly 8",
      "seed_method": "cli",
      "records": [
        "`belief_scores` holds at least 1 stamped row",
        "`domain_tiers` holds 8 rows",
        "`weight_versions`, `weight_components`, `domain_tier_versions`, `touches`, `probes` and `claim_evidence_bindings` each hold at least 1 row",
        "migration 0043 is applied"
      ]
    },
    "landed_platform_tree": {
      "description": "the checked-out packages/platform tree at the commit under review, with migration 0043 present on disk",
      "seed_method": "migration_fixture",
      "records": [
        "`packages/platform/src/` contains more than 50 `.ts` files",
        "`packages/platform/src/db/migrations/0043_fulcrum_truncate_guard.sql` exists"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod connected as the mortal_context owner role",
        "negative_control": {
          "would_fail_if": [
            "the BEFORE TRUNCATE triggers are omitted from migration 0043 so TRUNCATE empties the ledger silently",
            "the guard is installed on 1 table only, mirroring 0031, so the other 7 stay unprotected",
            "the test loops over a hardcoded 3-table list instead of the full 8, so dropping 5 guards leaves the suite green",
            "the assertion counts thrown errors without naming the table, so a single unrelated failure is read as 8 refusals"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "populated_fulcrum_ledger",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run `bun packages/platform/src/cli/holo.ts db:migrate` so migration 0043 is applied",
                "capture `SELECT count(*)` for each of the 8 tables",
                "attempt `TRUNCATE` on each of the 8 tables in a separate transaction as mortal_context with no opt-in set",
                "re-capture `SELECT count(*)` for all 8 tables"
              ]
            },
            "end_state": {
              "must_observe": [
                "8 distinct TRUNCATE statements each raise an error naming its own table as append-only",
                "the collected refused-table name set has size 8 and equals the 8 table names under test",
                "`SELECT count(*) FROM belief_scores` reads the same value before and after, and that value is greater than 0",
                "`SELECT count(*) FROM domain_tiers` still returns 8",
                "the post-attempt row counts for all 8 tables equal the pre-attempt row counts"
              ],
              "must_not_observe": [
                "any of the 8 TRUNCATE statements completing with 0 errors raised",
                "`SELECT count(*) FROM belief_scores` returning 0 after the attempts",
                "a refused-table name set that is empty",
                "fewer than 8 tables represented in the captured refusals"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod (packages/platform/src/db/client.ts)",
        "negative_control": {
          "would_fail_if": [
            "the guard has no opt-in branch at all, so the sanctioned reset is refused and the two landed suites are deleted as a capability",
            "the opt-in is read from an environment variable rather than the transaction GUC, so a stale export unlocks every connection",
            "`resetFulcrumLedger()` is a no-op that reports success without issuing any TRUNCATE",
            "the test asserts the helper returned without re-reading the persisted row counts"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "populated_fulcrum_ledger",
            "action": {
              "actor": "cli_user",
              "steps": [
                "confirm `SELECT count(*) FROM belief_scores` returns a value greater than 0",
                "open a transaction, run `SET LOCAL fulcrum.allow_ledger_reset = 'on'`, call `resetFulcrumLedger()` and COMMIT",
                "SELECT count(*) for each of the 8 append-only tables"
              ]
            },
            "end_state": {
              "must_observe": [
                "the transaction commits with 0 errors raised",
                "`SELECT count(*) FROM belief_scores` returns 0 after the sanctioned reset",
                "all 8 append-only tables return a row count of 0",
                "the pre-reset `belief_scores` count captured in the evidence is greater than 0"
              ],
              "must_not_observe": [
                "`resetFulcrumLedger()` raising an append-only error under a correctly set opt-in",
                "`SELECT count(*) FROM belief_scores` still returning its pre-reset value, unchanged",
                "an empty list of reset tables in the captured evidence",
                "fewer than 8 tables reset"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "primary": false,
      "scenario": {
        "tier": "holdout",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod on one reused connection across two transactions",
        "negative_control": {
          "would_fail_if": [
            "the opt-in is implemented with `SET` rather than `SET LOCAL`, so it persists on the connection and the second TRUNCATE is unchanged in behaviour and succeeds",
            "the second leg opens a fresh connection, so connection-scoped leakage is absent from the test and cannot be detected",
            "the guard reads a hardcoded true after any prior opt-in in the session",
            "the assertion checks only that no exception escaped the helper, so a silent no-op passes"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "populated_fulcrum_ledger",
            "action": {
              "actor": "cli_user",
              "steps": [
                "on connection A open a transaction, `SET LOCAL fulcrum.allow_ledger_reset = 'on'`, call `resetFulcrumLedger()` and COMMIT",
                "re-seed 3 `belief_scores` rows on connection A",
                "on the SAME connection A open a new transaction and attempt `TRUNCATE belief_scores` without setting the GUC",
                "SELECT count(*) FROM belief_scores"
              ]
            },
            "end_state": {
              "must_observe": [
                "the second TRUNCATE raises an error naming `belief_scores` as append-only",
                "`SELECT count(*) FROM belief_scores` still returns 3",
                "`SHOW fulcrum.allow_ledger_reset` on connection A reads `off` in the second transaction",
                "the first transaction and the second used 1 identical connection identity"
              ],
              "must_not_observe": [
                "the second TRUNCATE completing with 0 errors raised",
                "`SELECT count(*) FROM belief_scores` returning 0 after the second attempt",
                "`SHOW fulcrum.allow_ledger_reset` reading `on` outside the opt-in transaction",
                "an empty captured connection identity"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real filesystem scan of packages/platform/src and packages/platform/tests",
        "negative_control": {
          "would_fail_if": [
            "a production module sets the GUC so the barrier is unchanged for the runtime and the guard is decorative",
            "the scan is a static string list rather than a real filesystem read, so a new setter is absent from the result",
            "the scan path is hardcoded to a single file instead of walking the module tree",
            "the assertion accepts an empty scan result as a pass, so a broken glob reports green"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "landed_platform_tree",
            "action": {
              "actor": "cli_user",
              "steps": [
                "walk every `.ts` file under `packages/platform/src/` and count occurrences of the literal `fulcrum.allow_ledger_reset`",
                "walk every `.ts` file under `packages/platform/tests/` and collect the files containing that literal",
                "count the `.ts` files walked in each tree"
              ]
            },
            "end_state": {
              "must_observe": [
                "the count of `fulcrum.allow_ledger_reset` occurrences under `packages/platform/src/` reads 0",
                "the number of `.ts` files walked under `packages/platform/src/` is greater than 50",
                "exactly 1 file under `packages/platform/tests/` contains the literal, and it is `helpers/fulcrum-ledger-reset.ts`",
                "the migration `0043_fulcrum_truncate_guard.sql` contains the literal `fulcrum.allow_ledger_reset` at least 1 time"
              ],
              "must_not_observe": [
                "an empty file list from the `packages/platform/src/` walk, which would make the 0 count meaningless",
                "0 files walked under `packages/platform/tests/`",
                "a second setter file under `packages/platform/tests/` beyond the sanctioned helper",
                "any occurrence of the literal under `packages/platform/src/`"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
