# FUL-PLAT-014 — Add discovery/deepening cadence and preserve repeated CHALLENGE attribution
> Status: ✅ Completed
> Cycle: 1
> Commit: 9bff41073ade633074c29d4b748a951cf266b775
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T05:04:43Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** B
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Add the discovery/deepening cadence, keep repeated CHALLENGE on the same gate, and preserve the attribution chain for a later admitted refutation.

## Why

Make discovery and deepening alternate under the same gate, then keep later refutations linked back to the original kill-question.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/mission/cycle.ts
- packages/platform/src/fulcrum/admission-writer.ts
- packages/platform/src/fulcrum/gate/admission.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/fulcrum/cadence.ts
- packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-014 - Add discovery/deepening cadence and preserve repeated CHALLENGE attribution
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave B)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/mission/cycle.ts packages/platform/src/fulcrum/admission-writer.ts packages/platform/src/fulcrum/gate/admission.ts packages/platform/src/db/schema/fulcrum.ts packages/platform/src/fulcrum/cadence.ts packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Add the discovery/deepening cadence, keep repeated CHALLENGE on the same gate, and preserve the attribution chain for a later admitted refutation.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real Postgres, real HTTP or filesystem boundaries, and the real service process named by each AC.
- MUST preserve router-truthful identity and fail closed when required evidence is absent.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings during outage playback.
- STRICTLY write only the declared writeAllowed paths.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [x] AC-1 (PRIMARY): Discovery and deepening alternate according to stored cadence and are visible in cycle history.
- [x] AC-2: Repeated CHALLENGE uses the same gate, and a later admitted refutation still passes through that gate.
- [x] AC-3: A later admitted refutation is attributed back to the queued kill-question and the originating candidate.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Make discovery and deepening alternate under the same gate, then keep later refutations linked back to the original kill-question."
- **algorithm:** Alternate discovery and deepening according to stored cadence state.; Run repeated CHALLENGE through the same admission gate every time.; Queue the strongest disconfirmation as a kill-question.; When a later cycle admits a refutation, attach it back to the queued question and the originating candidate.
- **state_sources:** candidate lifecycle rows; claim_evidence_bindings; probe rows; mission_stage_runs; mission_events

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-PLAT-013
blocks: FUL-INFRA-005, FUL-PLAT-015, FUL-PLAT-016
touches_capabilities: CAP-EVIDENCE-01, CAP-INFER-01
prd_requirements: UC-CYC-03, UC-CYC-05, T-CYC-010, T-CYC-011, T-CYC-012, T-CYC-013, T-CYC-018, T-CYC-019, T-CYC-020, T-CYC-021, T-CYC-022, T-CYC-028, T-LIS-028

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: Discovery and deepening alternate according to stored cadence and are visible in cycle history. [PRIMARY]
  GIVEN: Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation.
  WHEN:  Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres.
  THEN:  the next mode is `discovery` or `deepening` from stored cadence; exactly 1 cadence event is appended; replay preserves the same mode

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Flip the cadence state and verify the next mode changes deterministically without changing any other candidate data.
  EVIDENCE:             mission_events rows, mission_stage_runs rows, cadence state row

AC-2: Repeated CHALLENGE uses the same gate, and a later admitted refutation still passes through that gate.
  GIVEN: Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation.
  WHEN:  Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres.
  THEN:  every repeated stage records `stage:CHALLENGE`; the same admission gate version is recorded on 2 challenge attempts; a rejected refutation creates 0 admitted claims

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Force a refutation that should fail the gate and verify it remains rejected on replay.
  EVIDENCE:             fleet header trace, mission_stage_runs entries, admission gate output

AC-3: A later admitted refutation is attributed back to the queued kill-question and the originating candidate.
  GIVEN: Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation.
  WHEN:  Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres.
  THEN:  the admitted refutation stores 1 originating candidate id; the attribution stores the original `kill_question_id`; the brief query resolves the same 1 attribution chain

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t "AC-3"
  NEGATIVE_CONTROL:     Remove the queued question from the candidate history and verify the later admission no longer has a valid attribution chain.
  EVIDENCE:             candidate row history, claim_evidence_bindings rows, probe row or equivalent attribution record

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/mission/cycle.ts
- packages/platform/src/fulcrum/admission-writer.ts
- packages/platform/src/fulcrum/gate/admission.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/fulcrum/cadence.ts
- packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts

writeProhibited:
- packages/mobile/**
- packages/docs-reader/**
- stubbed admission tests
- canned refutation fixtures
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Write one failing real-boundary test before implementation for each AC.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Restore every deliberately stopped service and verify health before finishing.

⚠️ Ask First:
- Add a new dependency or modify a schema beyond this task's stated contract.
- Change a public API or CLI contract not named in an AC.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. .spec/prds/fulcrum/README.md
2. .spec/prds/fulcrum/ROADMAP.md
3. .spec/prds/fulcrum/10-e2e-testing-criteria.md
4. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-cyc-03-alternate-divergeconverge
5. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-cyc-05-challenge-cross-model-refutation

--------------------------------------------------------------------------------
EVIDENCE GATES
--------------------------------------------------------------------------------

1. RED evidence: each focused test fails for the missing behavior, not environment setup.
2. GREEN evidence: each focused test passes against the real dependency.
3. Root typecheck: `pnpm typecheck`.
4. Root unit gate: `pnpm test:unit`.
5. Boundary gate: `pnpm fallow:boundaries`.
6. Scope gate: `git diff --name-only` lists only writeAllowed paths.
7. Stub scan: touched production code and tests contain no fake success, placeholder transport, runtime skip, or TODO deferral.
```

<!-- REQUIREMENT-CONTRACT v1
-->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-014",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "cadence_history": {
      "description": "Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation.",
      "seed_method": "migration_fixture",
      "records": [
        "2 completed cadence turns",
        "1 queued kill-question",
        "1 later refuting source artifact"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation. WHEN Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres. THEN Discovery and deepening alternate according to stored cadence and are visible in cycle history.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-014-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Flip the cadence state and verify the next mode changes deterministically without changing any other candidate data.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "cadence_history",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the next mode is `discovery` or `deepening` from stored cadence",
                "1 captured assertion proves: exactly 1 cadence event is appended",
                "1 captured assertion proves: replay preserves the same mode"
              ],
              "must_not_observe": [
                "0 fake, empty, stubbed, or disconnected success artifacts",
                "the literal `status:success` without persisted causal evidence"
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
      "description": "GIVEN Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation. WHEN Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres. THEN Repeated CHALLENGE uses the same gate, and a later admitted refutation still passes through that gate.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-014-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Force a refutation that should fail the gate and verify it remains rejected on replay.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "cadence_history",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: every repeated stage records `stage:CHALLENGE`",
                "1 captured assertion proves: the same admission gate version is recorded on 2 challenge attempts",
                "1 captured assertion proves: a rejected refutation creates 0 admitted claims"
              ],
              "must_not_observe": [
                "0 fake, empty, stubbed, or disconnected success artifacts",
                "the literal `status:success` without persisted causal evidence"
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
      "description": "GIVEN Real Postgres candidate history with persisted discovery/deepening cadence, a queued kill-question, and later corpus evidence for a refutation. WHEN Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres. THEN A later admitted refutation is attributed back to the queued kill-question and the originating candidate.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-014-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Remove the queued question from the candidate history and verify the later admission no longer has a valid attribution chain.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "cadence_history",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run the real cycle through the Holo command surface and inspect admission, challenge, and attribution rows in Postgres.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-3\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the admitted refutation stores 1 originating candidate id",
                "1 captured assertion proves: the attribution stores the original `kill_question_id`",
                "1 captured assertion proves: the brief query resolves the same 1 attribution chain"
              ],
              "must_not_observe": [
                "0 fake, empty, stubbed, or disconnected success artifacts",
                "the literal `status:success` without persisted causal evidence"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "primary": false,
      "description": "Discovery and deepening alternate according to stored cadence and are visible in cycle history. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Repeated CHALLENGE uses the same gate, and a later admitted refutation still passes through that gate. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "A later admitted refutation is attributed back to the queued kill-question and the originating candidate. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-cadence-challenge.test.ts -t \"AC-3\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>
