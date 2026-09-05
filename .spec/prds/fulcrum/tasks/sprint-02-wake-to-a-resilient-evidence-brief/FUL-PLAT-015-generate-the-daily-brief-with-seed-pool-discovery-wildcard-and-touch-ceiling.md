# FUL-PLAT-015 — Generate the daily brief with seed pool, discovery wildcard, and touch ceiling
> Status: ✅ Completed
> Cycle: 1
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T07:18:06Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** E
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Render the daily brief from live Fulcrum state with the five required sections, a capped nomination list, at least one discovery wildcard, and a read-only file path that only changes when POST /api/missions/:id/touches is called.

## Why

Produce the daily brief and keep its acknowledgement semantics strictly mutation-only through the touch endpoint.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/http/missions.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/mission/runtime.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/tests/integration/fulcrum-daily-brief.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-015 - Generate the daily brief with seed pool, discovery wildcard, and touch ceiling
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave E)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/http/missions.ts packages/platform/src/cli/holo.ts packages/platform/src/mission/runtime.ts packages/platform/src/db/schema/fulcrum.ts packages/platform/src/fulcrum/brief-renderer.ts packages/platform/tests/integration/fulcrum-daily-brief.test.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Render the daily brief from live Fulcrum state with the five required sections, a capped nomination list, at least one discovery wildcard, and a read-only file path that only changes when POST /api/missions/:id/touches is called.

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

- [x] AC-1 (PRIMARY): The generated brief contains the five required non-empty sections and links to a regenerated dossier.
- [x] AC-2: The brief shows at most three nominations and at least one discovery wildcard, while the seed pool remains visible.
- [x] AC-3: Only POST /api/missions/:id/touches may mutate the brief ack state and the touch ceiling.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Produce the daily brief and keep its acknowledgement semantics strictly mutation-only through the touch endpoint."
- **format:** {"sections":["Movers","Seed pool","Discovery wildcard","Retired this cycle","Loop health"],"nominations_cap":3,"wildcard_floor":1,"output_path":".holocron/fulcrum/briefs/{YYYY-MM-DD}.md"}
- **mutation_model:** read brief files without mutating state; write ack touches only through the POST touch endpoint; reset or cap the brief touch ceiling through stored rows, not through file reads

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-PLAT-013, FUL-PLAT-014, FUL-INFRA-005, FUL-INFRA-007
blocks: FUL-PLAT-016, FUL-INFRA-009
touches_capabilities: CAP-COMMIT-01, CAP-PUBLISH-01
prd_requirements: UC-GATE-02, UC-GATE-04, T-GATE-005, T-GATE-006, T-GATE-013, T-GATE-014, T-GATE-015, T-GATE-016, T-GATE-017, T-GATE-018

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: The generated brief contains the five required non-empty sections and links to a regenerated dossier. [PRIMARY]
  GIVEN: Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch.
  WHEN:  Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows.
  THEN:  the Markdown contains all 5 required section headings; each section has at least 1 data line; the dossier link names 1 readable file

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-daily-brief.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Remove the live dossier row and verify the brief no longer contains a valid dossier link.
  EVIDENCE:             brief Markdown file, mission run output, linked dossier path

AC-2: The brief shows at most three nominations and at least one discovery wildcard, while the seed pool remains visible.
  GIVEN: Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch.
  WHEN:  Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows.
  THEN:  the brief contains no more than 3 nominations; at least 1 nomination carries `Discovery wildcard`; the seed pool is non-empty before the cycle

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-daily-brief.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Seed four eligible candidates and verify the brief still emits only three nominations.
  EVIDENCE:             brief Markdown file, candidate pool query, nominations count

AC-3: Only POST /api/missions/:id/touches may mutate the brief ack state and the touch ceiling.
  GIVEN: Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch.
  WHEN:  Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows.
  THEN:  the POST returns `touch_type:brief_ack`; exactly 1 brief_ack row exists after acknowledgement; raw file reads create 0 additional touches

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-daily-brief.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t "AC-3"
  NEGATIVE_CONTROL:     Read the brief file directly without calling POST /api/missions/:id/touches and verify the touches table stays unchanged.
  EVIDENCE:             HTTP response, touches row before and after, brief file checksum or contents

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/http/missions.ts
- packages/platform/src/cli/holo.ts
- packages/platform/src/mission/runtime.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/tests/integration/fulcrum-daily-brief.test.ts

writeProhibited:
- packages/mobile/**
- packages/docs-reader/**
- filesystem writes outside .holocron/fulcrum
- stubbed brief rendering
- fake ack success paths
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
4. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-gate-02-seed-a-missions-candidate-pool
5. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-gate-04-generate-the-daily-brief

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
  "task_id": "FUL-PLAT-015",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "brief_inputs": {
      "description": "Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch.",
      "seed_method": "migration_fixture",
      "records": [
        "4 eligible candidates",
        "1 discovery wildcard",
        "1 retired candidate",
        "1 published dossier",
        "0 initial brief_ack touches"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch. WHEN Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows. THEN The generated brief contains the five required non-empty sections and links to a regenerated dossier.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-015-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Remove the live dossier row and verify the brief no longer contains a valid dossier link.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "brief_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the Markdown contains all 5 required section headings",
                "1 captured assertion proves: each section has at least 1 data line",
                "1 captured assertion proves: the dossier link names 1 readable file"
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
      "description": "GIVEN Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch. WHEN Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows. THEN The brief shows at most three nominations and at least one discovery wildcard, while the seed pool remains visible.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-015-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Seed four eligible candidates and verify the brief still emits only three nominations.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "brief_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the brief contains no more than 3 nominations",
                "1 captured assertion proves: at least 1 nomination carries `Discovery wildcard`",
                "1 captured assertion proves: the seed pool is non-empty before the cycle"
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
      "description": "GIVEN Real Postgres seed-pool candidates, one discovery wildcard, one retired candidate, loop-health telemetry, a published dossier, and no initial brief_ack touch. WHEN Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows. THEN Only POST /api/missions/:id/touches may mutate the brief ack state and the touch ceiling.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-015-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Read the brief file directly without calling POST /api/missions/:id/touches and verify the touches table stays unchanged.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "brief_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Generate the brief from the real platform, read its Markdown, call POST /api/missions/:id/touches, and compare Postgres touch rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-3\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the POST returns `touch_type:brief_ack`",
                "1 captured assertion proves: exactly 1 brief_ack row exists after acknowledgement",
                "1 captured assertion proves: raw file reads create 0 additional touches"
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
      "description": "The generated brief contains the five required non-empty sections and links to a regenerated dossier. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "The brief shows at most three nominations and at least one discovery wildcard, while the seed pool remains visible. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Only POST /api/missions/:id/touches may mutate the brief ack state and the touch ceiling. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-daily-brief.test.ts -t \"AC-3\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>
