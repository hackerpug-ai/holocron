# FUL-FIX-006: Retire a failed mission run's idempotency key through a supported operator command

> Status: Backlog
> Assignee: mastra-implementer · Reviewer: mastra-reviewer
> Priority: P0 · Points: 2 · Wave: RC2
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-006
TYPE:                 FEATURE
POINTS:               2
WAVE:                 RC2
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`bin/holo mission retire <runId>` releases the idempotency key of a `failed` run, so the next invocation with that key starts a new run instead of replaying the failure. The failed row, its stage rows, and its events stay intact, and the command refuses every other status.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- `createMissionRun` returns any existing run for `(template_key, idempotency_key)` (`packages/platform/src/mission/runtime.ts:2795-2830`), and a terminal run comes back as a replay (`runtime.ts:4226-4227`). `failed` is terminal.
- The 2026-09-12 gate rerun left two failed rows in `holocron_nonprod`, both `MISSION_RETRIEVE_EMPTY`: `01a0973c-3ab3-79f6-bedf-d99f3bd4c2e2` (key `fulcrum:Assess whether usage-based AI support automation can sustain 70% gross margin:default`) and `01a0973c-a1b2-7d39-bacc-f6780cc4bb1c` (key `fulcrum-human-gate-01`). Gate steps 1 and 3 run without `--fresh`, so a rerun replays both failures.
- No supported path clears them. `holo mission` offers only `template:register`, `run`, `resume`, `status`, `runner:status`, and `seed` (`packages/platform/src/cli/holo.ts:8259-9024`), and nothing in `packages/platform/src/mission` cancels or retires a run. `holo seed:e2e --reset` removes them only by truncating every public table outside an 11-entry exclusion list: `drizzle_migrations`, `data_plane_ponr`, `candidates`, and the eight tables migration 0043 guards against TRUNCATE (`packages/platform/src/db/seed-e2e.ts:989-1012`) in the shared database. After web-client FIX-GATE06-5 lands it will not touch mission tables at all, but the runtime still replays any terminal run.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: Run in one transaction that locks the run row (`SELECT … FOR UPDATE`) and refuses unless `status = 'failed'`.
- MUST: Change only `idempotency_key`, to `<old key>#retired:<runId>`, and append one `mission_events` row (`event_type` `run.idempotency_retired`, next `event_index`, `payload_json` carrying the previous key and the `--reason` text).
- MUST: Apply the same mission write fence `runtime.ts` applies before its own writes (`assertMissionWritable`).
- MUST: Exit 0 with `retired: true` on success; exit 2 with `MISSION_RUN_NOT_FOUND`, `MISSION_RETIRE_NOT_FAILED`, or `MISSION_RETIRE_ALREADY_RETIRED`.
- NEVER: Delete rows, change `status`, or touch stage rows, commits, or any other run.
- NEVER: Retire `completed`, `budget_exceeded`, `suspended`, `running`, `pending`, or `blocked` runs; replaying or resuming those is intended.
- NEVER: Change replay semantics inside `createMissionRun`.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- packages/platform/src/mission/retire.ts (NEW)
- packages/platform/src/cli/holo.ts (MODIFY — the `mission retire` branch and its usage line only)
- packages/platform/tests/integration/mission-retire.test.ts (NEW)

**WRITE-PROHIBITED**
- packages/platform/src/mission/runtime.ts
- packages/platform/src/db/migrations/**
- packages/platform/src/db/seed-e2e.ts

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- Steps 1 and 3: gate pre-step `bin/holo mission retire <runId>` for every failed run under the two gate keys, so the unchanged steps start fresh runs.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): A retired failed run stops replaying and a new run starts under the same key
- [ ] AC-2: A run that is not failed cannot be retired
- [ ] AC-3: Unknown and already-retired runs are refused without changes
- [ ] `pnpm test:integration` passes and `pnpm tsgo --noEmit` is clean
- [ ] Only WRITE-ALLOWED files modified (`git diff --name-only`)

AC-1: A retired failed run stops replaying and a new run starts under the same key [PRIMARY]
  GIVEN: a real failed evidence-research run from `bin/holo fulcrum '<per-run goal>' --idempotency-key <per-run key> --json` with the embed role on a closed loopback port (FLEET_URL=http://127.0.0.1:9/v1), which fails at retrieval
  WHEN:  the operator runs the same command again, then `bin/holo mission retire <runId> --json`, then the same command a third time
  THEN:  the second response replays the failed runId; retire exits 0; the third response carries a different runId and is not a replay; the retired row keeps status failed with key `<key>#retired:<runId>` and one retirement event

  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod + a real refused TCP connect on 127.0.0.1:9
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod pnpm vitest run --project integration packages/platform/tests/integration/mission-retire.test.ts -t 'AC-1'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod + a real refused TCP connect on 127.0.0.1:9
    NEGATIVE_CONTROL: would fail if retire deletes the failed row instead of re-keying it; retire reports success without changing idempotency_key, so the third call still replays; the audit event is not written
    EVIDENCE:         api_response (required_capture=True)
    CASES:
      - START_REF: failed_run_for_unique_key
        ACTOR:     cli_user
        STEP:      run the fulcrum command twice and capture both JSON responses (if the runtime ignores FLEET_URL for retrieval, use FLEET_MANIFEST_PATH with a copied manifest whose endpoints are 127.0.0.1:9)
        STEP:      run `bin/holo mission retire <first runId> --json`
        STEP:      run the fulcrum command a third time and capture the response
        STEP:      SELECT status, idempotency_key FROM mission_runs WHERE id = <first runId>
        STEP:      SELECT count(*) FROM mission_events WHERE run_id = <first runId> AND event_type = 'run.idempotency_retired'
        MUST_OBSERVE:     the first response status is `failed`
        MUST_OBSERVE:     the second response has `"replay": true` and the first runId
        MUST_OBSERVE:     retire exits 0 with `retired: true`
        MUST_OBSERVE:     the third response runId differs from the first and `replay` is not true
        MUST_OBSERVE:     the first row still has status `failed` and idempotency_key `<key>#retired:<first runId>`
        MUST_OBSERVE:     1 retirement event for the first runId
        MUST_NOT_OBSERVE: 0 mission_runs rows for the first runId
        MUST_NOT_OBSERVE: a third response runId equal to the first
        MUST_NOT_OBSERVE: 2 retirement events for the first runId

AC-2: A run that is not failed cannot be retired
  GIVEN: a real run whose status is not `failed`: `bin/holo fulcrum '<per-run goal>' --idempotency-key <per-run key> --json` against the FUL-FIX-005 corpus with the router reachable (today it suspends at the research gate; after FUL-PLAT-008 it completes)
  WHEN:  the operator runs `bin/holo mission retire <runId> --json`
  THEN:  retire exits 2 with MISSION_RETIRE_NOT_FAILED, the key is unchanged, and re-running the fulcrum command returns the same runId

  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod FLEET_URL=http://127.0.0.1:4545/v1 pnpm vitest run --project integration packages/platform/tests/integration/mission-retire.test.ts -t 'AC-2'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545
    NEGATIVE_CONTROL: would fail if retire accepts any terminal status and releases the key of a committed run; the refusal exits 2 but the key was already rewritten; the test skips instead of failing when the precondition run fails
    EVIDENCE:         api_response (required_capture=True)
    CASES:
      - START_REF: non_failed_run
        ACTOR:     cli_user
        STEP:      run the fulcrum command and require its status to be anything except `failed` (a failed precondition fails the test)
        STEP:      run `bin/holo mission retire <runId> --json`
        STEP:      SELECT idempotency_key FROM mission_runs WHERE id = <runId>
        STEP:      run the original fulcrum command again
        MUST_OBSERVE:     retire exit code 2
        MUST_OBSERVE:     errorCode `MISSION_RETIRE_NOT_FAILED`
        MUST_OBSERVE:     idempotency_key unchanged
        MUST_OBSERVE:     the re-run returns the same runId
        MUST_NOT_OBSERVE: `retired: true`
        MUST_NOT_OBSERVE: a `#retired:` suffix on the key

AC-3: Unknown and already-retired runs are refused without changes
  GIVEN: a random UUID with no run, and AC-1's retired run
  WHEN:  the operator runs retire on each
  THEN:  exit 2 with MISSION_RUN_NOT_FOUND and MISSION_RETIRE_ALREADY_RETIRED; no mission_runs or mission_events rows change

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod pnpm vitest run --project integration packages/platform/tests/integration/mission-retire.test.ts -t 'AC-3'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod
    NEGATIVE_CONTROL: would fail if an unknown id exits 0; a second retire appends a second `#retired:` suffix; a second retirement event is written
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: retired_run
        ACTOR:     cli_user
        STEP:      count mission_runs and mission_events rows
        STEP:      run `bin/holo mission retire <random uuid> --json`
        STEP:      run `bin/holo mission retire <AC-1's retired runId> --json`
        STEP:      count again
        MUST_OBSERVE:     first exit code 2 with `MISSION_RUN_NOT_FOUND`
        MUST_OBSERVE:     second exit code 2 with `MISSION_RETIRE_ALREADY_RETIRED`
        MUST_OBSERVE:     both counts unchanged
        MUST_NOT_OBSERVE: a key with two `#retired:` suffixes
        MUST_NOT_OBSERVE: exit code 0

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-005 (AC-2 needs a corpus; holo.ts merge order)
- Blocks: the sprint-01 gate rerun (pre-step)
- Waits for sprint 04: holo.ts — land before sprint-04 FUL-PLAT-024 starts, or rebase after FUL-PLAT-027 merges

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "failed_run_for_unique_key": {
      "description": "a failed evidence-research run created by the real CLI with the embed role on a closed loopback port",
      "seed_method": "cli",
      "records": [
        "1 mission_runs row with status failed for a per-run idempotency key"
      ]
    },
    "non_failed_run": {
      "description": "a suspended or completed evidence-research run created by the real CLI against the FUL-FIX-005 corpus",
      "seed_method": "cli",
      "records": [
        "1 mission_runs row whose status is not failed"
      ]
    },
    "retired_run": {
      "description": "AC-1's run after one successful retire",
      "seed_method": "cli",
      "records": [
        "idempotency_key ends with #retired:<runId>",
        "1 run.idempotency_retired event"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "primary": true,
      "scenario": {
        "tier": "visible",
        "test_tier": "e2e",
        "primary": true,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod + a real refused TCP connect on 127.0.0.1:9",
        "negative_control": {
          "would_fail_if": [
            "retire deletes the failed row instead of re-keying it",
            "retire reports success without changing idempotency_key, so the third call still replays",
            "the audit event is not written"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "failed_run_for_unique_key",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the fulcrum command twice and capture both JSON responses (if the runtime ignores FLEET_URL for retrieval, use FLEET_MANIFEST_PATH with a copied manifest whose endpoints are 127.0.0.1:9)",
                "run `bin/holo mission retire <first runId> --json`",
                "run the fulcrum command a third time and capture the response",
                "SELECT status, idempotency_key FROM mission_runs WHERE id = <first runId>",
                "SELECT count(*) FROM mission_events WHERE run_id = <first runId> AND event_type = 'run.idempotency_retired'"
              ]
            },
            "end_state": {
              "must_observe": [
                "the first response status is `failed`",
                "the second response has `\"replay\": true` and the first runId",
                "retire exits 0 with `retired: true`",
                "the third response runId differs from the first and `replay` is not true",
                "the first row still has status `failed` and idempotency_key `<key>#retired:<first runId>`",
                "1 retirement event for the first runId"
              ],
              "must_not_observe": [
                "0 mission_runs rows for the first runId",
                "a third response runId equal to the first",
                "2 retirement events for the first runId"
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
        "test_tier": "e2e",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545",
        "negative_control": {
          "would_fail_if": [
            "retire accepts any terminal status and releases the key of a committed run",
            "the refusal exits 2 but the key was already rewritten",
            "the test skips instead of failing when the precondition run fails"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "non_failed_run",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the fulcrum command and require its status to be anything except `failed` (a failed precondition fails the test)",
                "run `bin/holo mission retire <runId> --json`",
                "SELECT idempotency_key FROM mission_runs WHERE id = <runId>",
                "run the original fulcrum command again"
              ]
            },
            "end_state": {
              "must_observe": [
                "retire exit code 2",
                "errorCode `MISSION_RETIRE_NOT_FAILED`",
                "idempotency_key unchanged",
                "the re-run returns the same runId"
              ],
              "must_not_observe": [
                "`retired: true`",
                "a `#retired:` suffix on the key"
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
        "tier": "visible",
        "test_tier": "integration",
        "primary": false,
        "topology": "single-node",
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod",
        "negative_control": {
          "would_fail_if": [
            "an unknown id exits 0",
            "a second retire appends a second `#retired:` suffix",
            "a second retirement event is written"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "retired_run",
            "action": {
              "actor": "cli_user",
              "steps": [
                "count mission_runs and mission_events rows",
                "run `bin/holo mission retire <random uuid> --json`",
                "run `bin/holo mission retire <AC-1's retired runId> --json`",
                "count again"
              ]
            },
            "end_state": {
              "must_observe": [
                "first exit code 2 with `MISSION_RUN_NOT_FOUND`",
                "second exit code 2 with `MISSION_RETIRE_ALREADY_RETIRED`",
                "both counts unchanged"
              ],
              "must_not_observe": [
                "a key with two `#retired:` suffixes",
                "exit code 0"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
