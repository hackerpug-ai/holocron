# FUL-PLAT-013 — Select the next Fulcrum work item from Postgres with EVoI and anti-starvation
> Status: ✅ Completed
> Cycle: 1
> Commit: 9b346b71a7e902cb1d4049f980621d55b7538dd1
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T03:40:02Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** A
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Build the next-work selector that scores thinness, unrun challenge pressure, staleness, discovery gaps, and boost signals, then forces aged work through anti-starvation when needed.

## Why

Choose the next Fulcrum work item from Postgres using a deterministic EVoI rule.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/mission/cycle.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/mission/repository.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/fulcrum/selector.ts
- packages/platform/tests/integration/fulcrum-selector.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-013 - Select the next Fulcrum work item from Postgres with EVoI and anti-starvation
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave A)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/mission/cycle.ts packages/platform/src/db/schema/fulcrum.ts packages/platform/src/mission/repository.ts packages/platform/src/cli/holo.ts packages/platform/src/fulcrum/selector.ts packages/platform/tests/integration/fulcrum-selector.test.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Build the next-work selector that scores thinness, unrun challenge pressure, staleness, discovery gaps, and boost signals, then forces aged work through anti-starvation when needed.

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

- [ ] AC-1 (PRIMARY): The selector returns the highest-EVoI candidate directly from Postgres with no operator input.
- [ ] AC-2: Thinness, unrun challenge pressure, staleness, discovery gaps, and boost all affect the score.
- [ ] AC-3: Anti-starvation can force an aged item ahead of fresher boosted work without breaking determinism.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Choose the next Fulcrum work item from Postgres using a deterministic EVoI rule."
- **algorithm:** Prefer thin or undercovered items.; Increase priority for unrun challenge pressure.; Increase priority for stale items and discovery gaps.; Honor boost signals as a positive adjustment.; Override with anti-starvation when an item has aged past the floor.; Persist the choice reason so a later audit can reconstruct it.
- **state_sources:** candidate history; belief score history; mission run telemetry; role-resolution telemetry; touch history

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: None
blocks: FUL-PLAT-014, FUL-INFRA-005, FUL-PLAT-015
touches_capabilities: CAP-COMMIT-01, CAP-INFER-01
prd_requirements: UC-CYC-02, UC-LIS-04, T-CYC-006, T-CYC-007, T-CYC-008, T-CYC-009, T-LIS-015, T-LIS-016, T-LIS-017, T-LIS-018, T-LIS-019, T-LIS-020

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: The selector returns the highest-EVoI candidate directly from Postgres with no operator input. [PRIMARY]
  GIVEN: Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture.
  WHEN:  Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event.
  THEN:  exactly 1 candidate id is selected; the persisted reason contains `evoi_rank`; the selected id matches the Postgres ordering

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-selector.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Seed two candidates where the lower-coverage item has a nicer label and verify the selector still follows stored EVoI, not presentation order.
  EVIDENCE:             mission_events row, mission_runs row, Postgres query output showing the ranking inputs, selection-rationale payload

AC-2: Thinness, unrun challenge pressure, staleness, discovery gaps, and boost all affect the score.
  GIVEN: Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture.
  WHEN:  Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event.
  THEN:  all 5 score axes have numeric contributions; changing 1 axis changes only its stored contribution; the selector makes 0 model calls

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-selector.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Flip one input at a time in Postgres and verify only the intended axis changes the chosen item.
  EVIDENCE:             before/after psql snapshots, selector explanation payload, mission_stage_runs telemetry

AC-3: Anti-starvation can force an aged item ahead of fresher boosted work without breaking determinism.
  GIVEN: Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture.
  WHEN:  Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event.
  THEN:  the aged item has `selection_reason:anti_starvation`; replay returns the same 1 candidate id; lowering age below the floor removes forced selection

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-selector.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t "AC-3"
  NEGATIVE_CONTROL:     Reset the age below the floor and verify the item no longer forces selection.
  EVIDENCE:             mission_events replay pair, Postgres age snapshot, selector rationale row

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/mission/cycle.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/mission/repository.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/fulcrum/selector.ts
- packages/platform/tests/integration/fulcrum-selector.test.ts

writeProhibited:
- packages/mobile/**
- packages/docs-reader/**
- .spec/prd/**
- stubbed selector tests
- fake ranking fixtures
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
4. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-cyc-02-select-next-work-item-by-rule
5. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-lis-04-degrade-per-role-never-substitute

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

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-PLAT-013",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "selector_state": {
      "description": "Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture.",
      "seed_method": "migration_fixture",
      "records": [
        "5 candidate rows",
        "5 belief-score histories",
        "3 challenge-gap states",
        "1 aged item above the starvation floor"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture. WHEN Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event. THEN The selector returns the highest-EVoI candidate directly from Postgres with no operator input.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-013-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Seed two candidates where the lower-coverage item has a nicer label and verify the selector still follows stored EVoI, not presentation order.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "selector_state",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: exactly 1 candidate id is selected",
                "1 captured assertion proves: the persisted reason contains `evoi_rank`",
                "1 captured assertion proves: the selected id matches the Postgres ordering"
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
      "description": "GIVEN Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture. WHEN Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event. THEN Thinness, unrun challenge pressure, staleness, discovery gaps, and boost all affect the score.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-013-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Flip one input at a time in Postgres and verify only the intended axis changes the chosen item.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "selector_state",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: all 5 score axes have numeric contributions",
                "1 captured assertion proves: changing 1 axis changes only its stored contribution",
                "1 captured assertion proves: the selector makes 0 model calls"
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
      "description": "GIVEN Real Postgres candidates, belief scores, mission history, challenge gaps, staleness, and boost rows seeded through the platform migration fixture. WHEN Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event. THEN Anti-starvation can force an aged item ahead of fresher boosted work without breaking determinism.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-013-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Reset the age below the floor and verify the item no longer forces selection.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "db_query",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "selector_state",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Invoke the real mission-cycle entrypoint, then query the same Postgres rows and persisted selection event.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-3\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the aged item has `selection_reason:anti_starvation`",
                "1 captured assertion proves: replay returns the same 1 candidate id",
                "1 captured assertion proves: lowering age below the floor removes forced selection"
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
      "description": "The selector returns the highest-EVoI candidate directly from Postgres with no operator input. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Thinness, unrun challenge pressure, staleness, discovery gaps, and boost all affect the score. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Anti-starvation can force an aged item ahead of fresher boosted work without breaking determinism. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-selector.test.ts -t \"AC-3\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>
