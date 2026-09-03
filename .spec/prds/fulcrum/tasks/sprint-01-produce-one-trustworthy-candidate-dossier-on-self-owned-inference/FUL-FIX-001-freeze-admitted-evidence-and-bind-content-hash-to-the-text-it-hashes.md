# FUL-FIX-001: Freeze admitted evidence and bind content_hash to the text it hashes

> Status: ✅ Completed
> Cycle: 1
> Commit: dc1b32c1db5e7b488023c623daae1257a36f94bd
> Reviewer: mastra-reviewer
> Completed: 2026-09-03T01:48:35Z
> Assignee: mastra-implementer
> Priority: P0
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-001
TYPE:                 FEATURE
POINTS:               5
WAVE:                 R1
PROPOSED BY:          mastra-planner
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

After a claim is admitted, the `sources` row its quote was verified against can no longer be rewritten by any role including the table owner, and every `sources` row's `content_hash` is a Postgres-enforced sha256 of its own `normalized_text`.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST add migration `0042_fulcrum_evidence_immutability.sql` with a contiguous ordinal — checkMigrationOrdinals fails closed on a gap or collision; 0041 is the current maximum
- MUST enforce the freeze with a Postgres trigger that fires for EVERY role including the table owner, mirroring 0041:212-260 — a GRANT revoke is insufficient because the runtime connects as `mortal_context`, the table owner
- MUST scope the freeze to rows that already carry an admitted binding — an un-admitted `sources` row stays editable
- MUST express the hash binding as a Postgres CHECK: content_hash = encode(sha256(normalized_text::bytea),'hex')
- NEVER change what `content_hash` hashes to make an existing fixture pass — it is the syndication-collapse key FUL-PLAT-003 AC-1 depends on
- NEVER drop, rewrite or reorder an existing migration file; append 0042 only
- STRICTLY additive to schema/evidence.ts — sources_content_hash_uidx at :63 stays exactly as it is

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/src/db/migrations/0042_fulcrum_evidence_immutability.sql (NEW)
- packages/platform/src/db/schema/evidence.ts (MODIFY — additive constraint on sources only)
- packages/platform/tests/integration/fulcrum-evidence-immutability.test.ts (NEW)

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
  VERIFICATION_SERVICE: real Postgres holocron_nonprod (packages/platform/src/db/client.ts) connected as the mortal_context owner role
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod (packages/platform/src/db/client.ts) connected as the mortal_context owner role
    NEGATIVE_CONTROL: the freeze trigger is omitted from migration 0042 so the UPDATE succeeds and the artifact is rewritten; the trigger is installed but its admitted-binding predicate is hardcoded to false, so no row is ever frozen; the barrier is expressed only as a REVOKE so the owner role's UPDATE path is unchanged; the test asserts on an in-memory copy of the row instead of re-reading persisted `sources.normalized_text` (mocked client)
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: admitted_claim_bound_to_artifact
        ACTOR:     cli_user
        STEP:      run `bun packages/platform/src/cli/holo.ts db:migrate` against holocron_nonprod so migration 0042 is applied
        STEP:      SELECT id, passes_gate, qualifying_grade, quote_offset FROM claims for the admitted claim and capture the pre-attempt values
        STEP:      attempt `UPDATE sources SET normalized_text = 'the quote is gone; this artifact no longer supports any admitted claim'` on the bound source as the mortal_context owner role
        STEP:      SELECT length(normalized_text), content_hash FROM sources for the bound source
        STEP:      recompute the claim's quote offset against the persisted `sources.normalized_text`
        MUST_OBSERVE:     the UPDATE raises an error naming `SOURCE_EVIDENCE_FROZEN`
        MUST_OBSERVE:     `SELECT length(normalized_text) FROM sources` still returns 1800
        MUST_OBSERVE:     the claim's recomputed quote offset still reads 473
        MUST_OBSERVE:     the claim still reads `passes_gate` = true and `qualifying_grade` = 0.92
        MUST_OBSERVE:     `SELECT count(*) FROM sources WHERE content_hash = the pre-attempt digest` returns 1
        MUST_NOT_OBSERVE: the UPDATE completing with 0 errors raised
        MUST_NOT_OBSERVE: `SELECT normalized_text FROM sources` returning the placeholder rewrite text
        MUST_NOT_OBSERVE: the claim's recomputed quote offset reading 0
        MUST_NOT_OBSERVE: `SELECT count(*) FROM sources WHERE content_hash = the pre-attempt digest` returning 0

AC-2: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod (packages/platform/src/db/client.ts)
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod (packages/platform/src/db/client.ts)
    NEGATIVE_CONTROL: the CHECK constraint is omitted from migration 0042 so a mismatched digest inserts cleanly; the binding is enforced in TypeScript only, so a direct SQL insert with a wrong constant is accepted; the constraint is declared in the Drizzle schema but no SQL is emitted, leaving the database static; the test asserts on the Drizzle table object rather than issuing a real INSERT against Postgres (mocked client)
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: empty_fulcrum_sources
        ACTOR:     cli_user
        STEP:      INSERT one `sources` row with `normalized_text` of 1800 characters and a correct 64-character hex sha256 in `content_hash`
        STEP:      INSERT a second `sources` row with different `normalized_text` but the SAME 64-character digest copied from the first row
        STEP:      SELECT count(*), content_hash FROM sources
        MUST_OBSERVE:     the first INSERT succeeds and `SELECT count(*) FROM sources` returns 1
        MUST_OBSERVE:     the second INSERT raises an error naming `sources_content_hash_binds_text`
        MUST_OBSERVE:     the surviving row's `content_hash` is 64 characters long
        MUST_OBSERVE:     `SELECT count(*) FROM sources WHERE content_hash = encode(sha256(normalized_text::bytea),'hex')` returns 1
        MUST_NOT_OBSERVE: `SELECT count(*) FROM sources` returning 2
        MUST_NOT_OBSERVE: the second INSERT completing with 0 errors raised
        MUST_NOT_OBSERVE: `SELECT count(*) FROM sources WHERE content_hash <> encode(sha256(normalized_text::bytea),'hex')` returning a non-zero count
        MUST_NOT_OBSERVE: a `content_hash` value that is empty

AC-3: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod with two distinct role connections (holocron_app and mortal_context)
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             holdout
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod with two distinct role connections (holocron_app and mortal_context)
    NEGATIVE_CONTROL: the barrier is a GRANT revoke only, so the owner role's UPDATE path stays unchanged and succeeds; the trigger body checks `current_user` against a hardcoded role name and lets every other role through; the owner-role leg of the test is omitted so only holocron_app is exercised; both legs connect with the same credentials, so the second role identity is absent from the capture
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: admitted_claim_bound_to_artifact
        ACTOR:     cli_user
        STEP:      open a connection as `holocron_app` and attempt `UPDATE sources SET normalized_text = 'rewritten by app'` on the bound source
        STEP:      open a connection as `mortal_context` and attempt the same UPDATE on the same row
        STEP:      SELECT current_user on each connection and capture both values
        STEP:      SELECT length(normalized_text) FROM sources for the bound source
        MUST_OBSERVE:     the holocron_app UPDATE raises an error naming `SOURCE_EVIDENCE_FROZEN`
        MUST_OBSERVE:     the mortal_context UPDATE raises an error naming `SOURCE_EVIDENCE_FROZEN`
        MUST_OBSERVE:     the captured `current_user` values are 2 distinct role names `holocron_app` and `mortal_context`
        MUST_OBSERVE:     `SELECT length(normalized_text) FROM sources` still returns 1800
        MUST_NOT_OBSERVE: the mortal_context UPDATE completing with 0 errors raised
        MUST_NOT_OBSERVE: only 1 role identity recorded in the captured evidence
        MUST_NOT_OBSERVE: `SELECT length(normalized_text) FROM sources` returning 0
        MUST_NOT_OBSERVE: an empty captured role list

AC-4: 

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real Postgres holocron_nonprod (packages/platform/src/db/client.ts)
  TDD_STATE:            none

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real Postgres holocron_nonprod (packages/platform/src/db/client.ts)
    NEGATIVE_CONTROL: the trigger freezes every `sources` row unconditionally, so ordinary corpus ingest is deleted as a capability and this UPDATE raises; the admitted-binding predicate is hardcoded to true so an unbound row is treated as frozen; the re-normalization writes new text but the digest recompute is omitted, so the CHECK rejects a legitimate ingest; the test seeds a row that already has an admitted binding, so the un-admitted path is never exercised
    EVIDENCE:         db_query (required_capture=True)
    CASES:
      - START_REF: unbound_ingested_source
        ACTOR:     cli_user
        STEP:      confirm `SELECT count(*) FROM claim_evidence_bindings WHERE source_id = the ingested source` returns 0
        STEP:      UPDATE that row setting `normalized_text` to a re-normalized 1650-character body and `content_hash` to its recomputed hex sha256
        STEP:      SELECT length(normalized_text), content_hash FROM sources for that row
        MUST_OBSERVE:     the UPDATE succeeds and reports `UPDATE 1`
        MUST_OBSERVE:     `SELECT length(normalized_text) FROM sources` returns 1650
        MUST_OBSERVE:     `SELECT count(*) FROM sources WHERE content_hash = encode(sha256(normalized_text::bytea),'hex')` returns 1
        MUST_OBSERVE:     the new `content_hash` is 64 characters long and differs from the pre-update digest
        MUST_NOT_OBSERVE: the UPDATE raising `SOURCE_EVIDENCE_FROZEN` on a row with 0 admitted bindings
        MUST_NOT_OBSERVE: `SELECT length(normalized_text) FROM sources` returning 0
        MUST_NOT_OBSERVE: an empty `content_hash` after the update
        MUST_NOT_OBSERVE: `SELECT count(*) FROM sources` returning 0

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: None
- Blocks: FUL-FIX-002, FUL-PLAT-003, FUL-PLAT-010

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "admitted_claim_bound_to_artifact": {
      "description": "one candidate with 1 `sources` row of exactly 1800 normalized characters, ingested through the corpus CLI, and 1 `claims` row admitted through the real evaluateAdmission path",
      "seed_method": "cli",
      "records": [
        "1 `sources` row with `normalized_text` of length 1800 and a matching 64-character `content_hash`",
        "1 `claims` row with `status` = 'admitted', `passes_gate` = true, `qualifying_grade` = 0.92",
        "1 `claim_evidence_bindings` row joining that claim to that source",
        "the claim's `quote_text` occurs exactly once in `sources.normalized_text` starting at character offset 473"
      ]
    },
    "empty_fulcrum_sources": {
      "description": "a migrated holocron_nonprod database with 0 Fulcrum `sources` rows and 0 `claims` rows for the test mission",
      "seed_method": "migration_fixture",
      "records": [
        "`SELECT count(*) FROM sources` returns 0 for the test mission scope",
        "migration 0042 is applied"
      ]
    },
    "unbound_ingested_source": {
      "description": "1 `sources` row ingested through the corpus CLI with 0 rows in claim_evidence_bindings referencing it",
      "seed_method": "cli",
      "records": [
        "1 `sources` row with `normalized_text` of length 1800 and a matching 64-character `content_hash`",
        "`SELECT count(*) FROM claim_evidence_bindings WHERE source_id = that row` returns 0"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": true,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod (packages/platform/src/db/client.ts) connected as the mortal_context owner role",
        "negative_control": {
          "would_fail_if": [
            "the freeze trigger is omitted from migration 0042 so the UPDATE succeeds and the artifact is rewritten",
            "the trigger is installed but its admitted-binding predicate is hardcoded to false, so no row is ever frozen",
            "the barrier is expressed only as a REVOKE so the owner role's UPDATE path is unchanged",
            "the test asserts on an in-memory copy of the row instead of re-reading persisted `sources.normalized_text` (mocked client)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "admitted_claim_bound_to_artifact",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run `bun packages/platform/src/cli/holo.ts db:migrate` against holocron_nonprod so migration 0042 is applied",
                "SELECT id, passes_gate, qualifying_grade, quote_offset FROM claims for the admitted claim and capture the pre-attempt values",
                "attempt `UPDATE sources SET normalized_text = 'the quote is gone; this artifact no longer supports any admitted claim'` on the bound source as the mortal_context owner role",
                "SELECT length(normalized_text), content_hash FROM sources for the bound source",
                "recompute the claim's quote offset against the persisted `sources.normalized_text`"
              ]
            },
            "end_state": {
              "must_observe": [
                "the UPDATE raises an error naming `SOURCE_EVIDENCE_FROZEN`",
                "`SELECT length(normalized_text) FROM sources` still returns 1800",
                "the claim's recomputed quote offset still reads 473",
                "the claim still reads `passes_gate` = true and `qualifying_grade` = 0.92",
                "`SELECT count(*) FROM sources WHERE content_hash = the pre-attempt digest` returns 1"
              ],
              "must_not_observe": [
                "the UPDATE completing with 0 errors raised",
                "`SELECT normalized_text FROM sources` returning the placeholder rewrite text",
                "the claim's recomputed quote offset reading 0",
                "`SELECT count(*) FROM sources WHERE content_hash = the pre-attempt digest` returning 0"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod (packages/platform/src/db/client.ts)",
        "negative_control": {
          "would_fail_if": [
            "the CHECK constraint is omitted from migration 0042 so a mismatched digest inserts cleanly",
            "the binding is enforced in TypeScript only, so a direct SQL insert with a wrong constant is accepted",
            "the constraint is declared in the Drizzle schema but no SQL is emitted, leaving the database static",
            "the test asserts on the Drizzle table object rather than issuing a real INSERT against Postgres (mocked client)"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "empty_fulcrum_sources",
            "action": {
              "actor": "cli_user",
              "steps": [
                "INSERT one `sources` row with `normalized_text` of 1800 characters and a correct 64-character hex sha256 in `content_hash`",
                "INSERT a second `sources` row with different `normalized_text` but the SAME 64-character digest copied from the first row",
                "SELECT count(*), content_hash FROM sources"
              ]
            },
            "end_state": {
              "must_observe": [
                "the first INSERT succeeds and `SELECT count(*) FROM sources` returns 1",
                "the second INSERT raises an error naming `sources_content_hash_binds_text`",
                "the surviving row's `content_hash` is 64 characters long",
                "`SELECT count(*) FROM sources WHERE content_hash = encode(sha256(normalized_text::bytea),'hex')` returns 1"
              ],
              "must_not_observe": [
                "`SELECT count(*) FROM sources` returning 2",
                "the second INSERT completing with 0 errors raised",
                "`SELECT count(*) FROM sources WHERE content_hash <> encode(sha256(normalized_text::bytea),'hex')` returning a non-zero count",
                "a `content_hash` value that is empty"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "scenario": {
        "tier": "holdout",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod with two distinct role connections (holocron_app and mortal_context)",
        "negative_control": {
          "would_fail_if": [
            "the barrier is a GRANT revoke only, so the owner role's UPDATE path stays unchanged and succeeds",
            "the trigger body checks `current_user` against a hardcoded role name and lets every other role through",
            "the owner-role leg of the test is omitted so only holocron_app is exercised",
            "both legs connect with the same credentials, so the second role identity is absent from the capture"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "admitted_claim_bound_to_artifact",
            "action": {
              "actor": "cli_user",
              "steps": [
                "open a connection as `holocron_app` and attempt `UPDATE sources SET normalized_text = 'rewritten by app'` on the bound source",
                "open a connection as `mortal_context` and attempt the same UPDATE on the same row",
                "SELECT current_user on each connection and capture both values",
                "SELECT length(normalized_text) FROM sources for the bound source"
              ]
            },
            "end_state": {
              "must_observe": [
                "the holocron_app UPDATE raises an error naming `SOURCE_EVIDENCE_FROZEN`",
                "the mortal_context UPDATE raises an error naming `SOURCE_EVIDENCE_FROZEN`",
                "the captured `current_user` values are 2 distinct role names `holocron_app` and `mortal_context`",
                "`SELECT length(normalized_text) FROM sources` still returns 1800"
              ],
              "must_not_observe": [
                "the mortal_context UPDATE completing with 0 errors raised",
                "only 1 role identity recorded in the captured evidence",
                "`SELECT length(normalized_text) FROM sources` returning 0",
                "an empty captured role list"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "scenario": {
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real Postgres holocron_nonprod (packages/platform/src/db/client.ts)",
        "negative_control": {
          "would_fail_if": [
            "the trigger freezes every `sources` row unconditionally, so ordinary corpus ingest is deleted as a capability and this UPDATE raises",
            "the admitted-binding predicate is hardcoded to true so an unbound row is treated as frozen",
            "the re-normalization writes new text but the digest recompute is omitted, so the CHECK rejects a legitimate ingest",
            "the test seeds a row that already has an admitted binding, so the un-admitted path is never exercised"
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "unbound_ingested_source",
            "action": {
              "actor": "cli_user",
              "steps": [
                "confirm `SELECT count(*) FROM claim_evidence_bindings WHERE source_id = the ingested source` returns 0",
                "UPDATE that row setting `normalized_text` to a re-normalized 1650-character body and `content_hash` to its recomputed hex sha256",
                "SELECT length(normalized_text), content_hash FROM sources for that row"
              ]
            },
            "end_state": {
              "must_observe": [
                "the UPDATE succeeds and reports `UPDATE 1`",
                "`SELECT length(normalized_text) FROM sources` returns 1650",
                "`SELECT count(*) FROM sources WHERE content_hash = encode(sha256(normalized_text::bytea),'hex')` returns 1",
                "the new `content_hash` is 64 characters long and differs from the pre-update digest"
              ],
              "must_not_observe": [
                "the UPDATE raising `SOURCE_EVIDENCE_FROZEN` on a row with 0 admitted bindings",
                "`SELECT length(normalized_text) FROM sources` returning 0",
                "an empty `content_hash` after the update",
                "`SELECT count(*) FROM sources` returning 0"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
