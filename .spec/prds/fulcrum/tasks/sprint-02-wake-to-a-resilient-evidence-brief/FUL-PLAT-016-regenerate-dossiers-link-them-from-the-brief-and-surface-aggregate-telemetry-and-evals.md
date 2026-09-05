# FUL-PLAT-016 — Regenerate dossiers, link them from the brief, and surface aggregate telemetry and evals
> Status: ✅ Completed
> Cycle: 1
> Commit: 758af6dc
> Reviewer: mastra-reviewer
> Completed: 2026-09-05T07:47:10Z

> **Sprint:** [sprint-02-wake-to-a-resilient-evidence-brief](./SPRINT.md) · **Wave:** F
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Regenerate dossiers from live mission state, link them from the daily brief, and expose aggregate telemetry and eval evidence without inventing any success path.

## Why

Regenerate candidate dossiers from live state, link them from the brief, and surface aggregate telemetry and eval results from real services.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t "AC-1"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/mission/document-publish.ts
- packages/platform/src/mission/runtime.ts
- packages/platform/src/observability/mission-research.ts
- packages/platform/src/http/missions.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/fulcrum/dossier-regenerator.ts
- packages/platform/src/fulcrum/loop-health.ts
- packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-016 - Regenerate dossiers, link them from the brief, and surface aggregate telemetry and evals
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-02-wake-to-a-resilient-evidence-brief (wave F)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t "AC-1"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/mission/document-publish.ts packages/platform/src/mission/runtime.ts packages/platform/src/observability/mission-research.ts packages/platform/src/http/missions.ts packages/platform/src/db/schema/fulcrum.ts packages/platform/src/fulcrum/dossier-regenerator.ts packages/platform/src/fulcrum/loop-health.ts packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Regenerate dossiers from live mission state, link them from the daily brief, and expose aggregate telemetry and eval evidence without inventing any success path.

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

- [x] AC-1 (PRIMARY): A dossier regenerates on material change and the brief links to the regenerated file.
- [x] AC-2: Aggregate telemetry shows per-role and per-backend evidence using headers and /model/info, not body fields.
- [x] AC-3: Eval and replay reporting stays honest and fails closed on drift or fake success.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Regenerate candidate dossiers from live state, link them from the brief, and surface aggregate telemetry and eval results from real services."
- **reporting:** per-mission aggregate tokens and time; per-role backend identity; embedding dimensionality; real-service eval or replay outcomes
- **linkage:** brief links to dossier; dossier links to the latest material change; telemetry rows link back to the originating run

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-PLAT-014, FUL-PLAT-015, FUL-INFRA-007
blocks: FUL-INFRA-009
touches_capabilities: CAP-EVIDENCE-01, CAP-PUBLISH-01, CAP-INFER-01
prd_requirements: UC-LIS-05, UC-GATE-05, T-LIS-021, T-LIS-022, T-LIS-023, T-LIS-024, T-LIS-025, T-LIS-026, T-GATE-019, T-GATE-020, T-GATE-021, T-GATE-022, T-GATE-023

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: A dossier regenerates on material change and the brief links to the regenerated file. [PRIMARY]
  GIVEN: A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change.
  WHEN:  Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts.
  THEN:  the regenerated dossier checksum differs after 1 material change; the brief link resolves to the regenerated `.md` file; a non-material change preserves the prior checksum

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t "AC-1"
  NEGATIVE_CONTROL:     Change a non-material field and verify the dossier does not regenerate.
  EVIDENCE:             dossier Markdown file, brief Markdown file, mission status or run output

AC-2: Aggregate telemetry shows per-role and per-backend evidence using headers and /model/info, not body fields.
  GIVEN: A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change.
  WHEN:  Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts.
  THEN:  all 3 stages contain numeric tokens and duration; each stage stores requested role and backend identity; the embedding row contains `dimensions:1024`

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t "AC-2"
  NEGATIVE_CONTROL:     Force a deliberate backend substitution and verify the header-based detector catches it.
  EVIDENCE:             infer:trace output, fleet model-info output, mission_stage_runs telemetry rows

AC-3: Eval and replay reporting stays honest and fails closed on drift or fake success.
  GIVEN: A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change.
  WHEN:  Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts.
  THEN:  the eval artifact names the same 1 run and dossier; a drifted run yields `eval_status:failed`; 0 canned-success artifacts are accepted

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem/HTTP
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t "AC-3"
  NEGATIVE_CONTROL:     Modify the underlying run state and verify the prior eval artifact no longer matches without regeneration.
  EVIDENCE:             eval artifact, documents row, mission_runs row, dossier Markdown file

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/mission/document-publish.ts
- packages/platform/src/mission/runtime.ts
- packages/platform/src/observability/mission-research.ts
- packages/platform/src/http/missions.ts
- packages/platform/src/db/schema/fulcrum.ts
- packages/platform/src/fulcrum/dossier-regenerator.ts
- packages/platform/src/fulcrum/loop-health.ts
- packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts

writeProhibited:
- packages/mobile/**
- packages/docs-reader/**
- stubbed telemetry collectors
- fake eval success paths
- non-deterministic dossier writers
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
4. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-lis-05-record-inference-telemetry-from-router-truthful-sources
5. .spec/prds/fulcrum/10-e2e-testing-criteria.md#uc-gate-05-open-a-candidate-dossier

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
  "task_id": "FUL-PLAT-016",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "material_change": {
      "description": "A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change.",
      "seed_method": "migration_fixture",
      "records": [
        "1 committed run",
        "1 existing dossier",
        "1 daily brief",
        "3 mission stages",
        "1 embedding row with 1024 dimensions"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change. WHEN Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts. THEN A dossier regenerates on material change and the brief links to the regenerated file.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-1\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-016-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Change a non-material field and verify the dossier does not regenerate.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "material_change",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-1\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the regenerated dossier checksum differs after 1 material change",
                "1 captured assertion proves: the brief link resolves to the regenerated `.md` file",
                "1 captured assertion proves: a non-material change preserves the prior checksum"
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
      "description": "GIVEN A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change. WHEN Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts. THEN Aggregate telemetry shows per-role and per-backend evidence using headers and /model/info, not body fields.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-2\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-016-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Force a deliberate backend substitution and verify the header-based detector catches it.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "material_change",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-2\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: all 3 stages contain numeric tokens and duration",
                "1 captured assertion proves: each stage stores requested role and backend identity",
                "1 captured assertion proves: the embedding row contains `dimensions:1024`"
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
      "description": "GIVEN A real committed run, published dossier, brief, mission-stage telemetry, router headers, embedding record, and subsequent material claim change. WHEN Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts. THEN Eval and replay reporting stays honest and fails closed on drift or fake success.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-3\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-016-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, and real filesystem or HTTP boundary",
        "negative_control": {
          "would_fail_if": [
            "Modify the underlying run state and verify the prior eval artifact no longer matches without regeneration.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "material_change",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run the real Fulcrum CLI, mutate state through the real persistence surface, regenerate documents, and compare telemetry and evaluation artifacts.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-3\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the eval artifact names the same 1 run and dossier",
                "1 captured assertion proves: a drifted run yields `eval_status:failed`",
                "1 captured assertion proves: 0 canned-success artifacts are accepted"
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
      "description": "A dossier regenerates on material change and the brief links to the regenerated file. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-1\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Aggregate telemetry shows per-role and per-backend evidence using headers and /model/info, not body fields. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-2\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Eval and replay reporting stays honest and fails closed on drift or fake success. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/fulcrum-brief-dossier-telemetry.test.ts -t \"AC-3\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>
