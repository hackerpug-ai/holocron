---
# FUL-PLAT-019 — Zero-inference rescore + leader-comparison reconsider set
> Status: ✅ Completed
> Commit: b576c156b7891f1921d97a80b76a11998a834177

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** B
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Implement `fulcrum:rescore <mission>`: recompute belief scores over already-admitted claims using the frozen `weight_components` of the current weight version and current tier ladder, appending new `belief_scores` rows stamped with `weight_version`, `domain_tier_version`, and `contract_version`. The same pass runs the leader comparison: any retired candidate whose rescored score now strictly beats its leader enters the reconsider set that FUL-PLAT-020's brief consumes.

## Why

UC-LED-06: a new weight version re-scores a mission's candidates by recomputing over already-admitted claims with zero inference calls, and a retired candidate that would now beat its niche's leader resurfaces — while every historical row stays interpretable via version stamps.

## How to verify

Primary acceptance criterion **AC-1** runs against real services via this task's owned lane flow (journey owner of FLOW-FULCRUM-CONTRACT-EDIT-RESCORE):

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/fulcrum/rescore.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-019 - Zero-inference rescore + leader-comparison reconsider set
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-03-change-mission-policy-without-losing-score-history (wave B)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/fulcrum/rescore.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Rescore recomputes a mission's candidates over already-admitted claims against the current weight version with ZERO inference calls, appends stamped rows without mutating history, and produces the leader-comparison reconsider set.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real Postgres (holocron_nonprod), the real platform process, and the real fleet-call counter seam named by each AC.
- MUST keep rescore offline-deterministic (zero fleet or model-provider calls) and append-only, and fail closed when required evidence is absent.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings; no ssh or service degradation anywhere in sprint-03.
- STRICTLY write only the declared writeAllowed paths.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): Under the v3 weight-only advance, fulcrum:rescore prints `rescored=1 inference_calls=0` and appends rows stamped weight_version=2.
- [ ] AC-2: Every pre-existing belief_scores row keeps its original stamps and values; history stays interpretable across both delta kinds.
- [ ] AC-3: The retired candidate sleep-window-cortisol-01, now strictly beating its leader, is the reconsider set's sole entry.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Recompute scores over already-admitted claims against the current weight version with zero inference, appending stamped rows and emitting the reconsider set."
- **format:** {"rescore_stdout":"rescored=<n> inference_calls=0","stamps":["weight_version","domain_tier_version","contract_version"],"reconsider_set":"retired candidates whose rescored score strictly beats the current leader's"}
- **mutation_model:** append new belief_scores rows only; never UPDATE or DELETE prior score rows or their version stamps; never invoke the fleet or any model provider; the inference-call count is asserted by the lane's fleet-call counter seam

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------
depends_on: FUL-PLAT-017
blocks: FUL-PLAT-020, FUL-PLAT-021
touches_capabilities: CAP-EVIDENCE-01, CAP-PUBLISH-01
prd_requirements: UC-LED-06, T-LED-023, T-LED-024, T-LED-026

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: Under the v3 weight-only advance, fulcrum:rescore prints `rescored=1 inference_calls=0` and appends rows stamped weight_version=2. [PRIMARY]
  GIVEN: Real holocron_nonprod Postgres with fixtures v1, v2, v3 applied in order, the plos.org evidence reassayed and admitted, exactly one admitted candidate, and the fleet-call counter seam armed.
  WHEN:  Run `./bin/holo fulcrum:rescore sleep-discipline` and inspect the appended belief_scores rows and the counter.
  THEN:  stdout contains `rescored=1 inference_calls=0`; the fleet-call counter delta is 0; a new belief_scores row stamps weight_version=2, domain_tier_version=2, contract_version=3; the recompute used the frozen weight_components of weight version 2

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real fleet-call counter seam
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
  NEGATIVE_CONTROL:     Run rescore before any weight-only advance (still under v2) and verify the appended rows stamp weight_version=1 — the stamp must reflect the version in force, not a constant.
  EVIDENCE:             rescore stdout capture, counter reading, stamped row dump

AC-2: Every pre-existing belief_scores row keeps its original stamps and values; history stays interpretable across both delta kinds.
  GIVEN: The AC-1 state with checksums captured over all pre-existing belief_scores rows (generations stamped under v1, v2, and the reassay pass).
  WHEN:  Run `./bin/holo fulcrum:rescore sleep-discipline` and re-checksum the prior rows.
  THEN:  every pre-existing row is byte-identical to its checksum; the total row count only grows; querying by stamp returns distinct interpretable generations (tier-only v2 rows and weight-only v3 rows coexist)

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
  NEGATIVE_CONTROL:     Diff the pre/post checksums — any changed prior row (an UPDATE or DELETE anywhere) fails the check.
  EVIDENCE:             pre/post checksums, generation query output

AC-3: The retired candidate sleep-window-cortisol-01, now strictly beating its leader, is the reconsider set's sole entry.
  GIVEN: The AC-1 state with retired candidate `sleep-window-cortisol-01` seeded so its rescored score under weight version 2 strictly beats its niche leader, plus one other retired candidate that still loses.
  WHEN:  Run `./bin/holo fulcrum:rescore sleep-discipline` and read the reconsider set.
  THEN:  the reconsider set contains exactly `sleep-window-cortisol-01`; the still-losing retired candidate is absent; the leader's own rows are unchanged by the comparison

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
  NEGATIVE_CONTROL:     Seed a retired candidate that still loses under the new weights and verify it does not appear in the reconsider set.
  EVIDENCE:             reconsider set output, candidate/leader score rows

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/fulcrum/rescore.ts (NEW)

writeProhibited:
- packages/platform/src/db/schema/
- packages/platform/src/db/migrations/
- packages/platform/src/cli/
- packages/platform/src/fulcrum/contract.ts
- packages/platform/src/fulcrum/contract-compile.ts
- packages/platform/src/fulcrum/tier-publish.ts
- packages/platform/src/fulcrum/reassay.ts
- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/tests/integration/sprint-03/
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Capture RED evidence by running the contract-edit-rescore lane flow before this task's implementation lands, and GREEN evidence after.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Keep rescore append-only and inference-free; never mutate prior rows or touch the fleet.

⚠️ Ask First:
- Add a new dependency or modify a schema beyond this task's stated contract.
- Change a public API or CLI contract not named in an AC.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. .spec/prds/fulcrum/README.md
2. .spec/prds/fulcrum/ROADMAP.md
3. .spec/prds/fulcrum/10-e2e-testing-criteria.md
4. .spec/prds/fulcrum/06-uc-led.md
5. .spec/prds/fulcrum/09-technical-requirements/03-data-schema.md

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
  "task_id": "FUL-PLAT-019",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "rescore_inputs": {
      "description": "Sprint-03 fixture state on real holocron_nonprod Postgres (fixtures authored by FUL-INFRA-010, consumed read-only): sleep-discipline v1+v2+v3 applied in order, plos.org evidence reassayed and admitted, exactly one rescored candidate, retired candidate sleep-window-cortisol-01 seeded to strictly beat its niche leader under weight version 2.",
      "seed_method": "cli",
      "records": [
        "1 admitted candidate (fixed literal count rescored=1)",
        "1 retired candidate sleep-window-cortisol-01 beating its leader under weight_version=2",
        "1 retired candidate still losing (negative case)",
        "fleet-call counter seam armed at 0",
        "belief_score generations stamped under contract v1, v2, and v3"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Fixtures v1, v2, v3 applied in order, plos.org evidence reassayed and admitted, exactly one admitted candidate, and the fleet-call counter seam armed. WHEN Run ./bin/holo fulcrum:rescore sleep-discipline and inspect the appended rows and the counter. THEN stdout contains `rescored=1 inference_calls=0`; the fleet-call counter delta is 0; a new belief_scores row stamps weight_version=2, domain_tier_version=2, contract_version=3; the recompute used the frozen weight_components of weight version 2.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-019-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real fleet-call counter seam",
        "negative_control": {
          "would_fail_if": [
            "Run rescore before any weight-only advance (still under v2) and verify the appended rows stamp weight_version=1 \u2014 the stamp must reflect the version in force, not a constant.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rescore_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:rescore sleep-discipline` and read the counter seam and appended belief_scores rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: stdout contains `rescored=1 inference_calls=0`",
                "1 captured assertion proves: the fleet-call counter delta is 0",
                "1 captured assertion proves: a new row stamps weight_version=2 domain_tier_version=2 contract_version=3 from the frozen weight_components of weight version 2"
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
      "description": "GIVEN The AC-1 state with checksums captured over all pre-existing belief_scores rows. WHEN Run ./bin/holo fulcrum:rescore sleep-discipline and re-checksum the prior rows. THEN every pre-existing row is byte-identical to its checksum; the total row count only grows; querying by stamp returns distinct interpretable generations (tier-only v2 rows and weight-only v3 rows coexist).",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-019-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres",
        "negative_control": {
          "would_fail_if": [
            "Diff the pre/post checksums \u2014 any changed prior row (an UPDATE or DELETE anywhere) fails the check.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rescore_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Checksum all pre-existing belief_scores rows, run `./bin/holo fulcrum:rescore sleep-discipline`, and re-checksum.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: every pre-existing row is byte-identical to its checksum",
                "1 captured assertion proves: the total row count only grows",
                "1 captured assertion proves: querying by stamp returns distinct interpretable generations across tier-only and weight-only advances"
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
      "description": "GIVEN Retired candidate sleep-window-cortisol-01 seeded to strictly beat its niche leader under weight version 2, plus one other retired candidate that still loses. WHEN Run ./bin/holo fulcrum:rescore sleep-discipline and read the reconsider set. THEN the reconsider set contains exactly sleep-window-cortisol-01; the still-losing retired candidate is absent; the leader's own rows are unchanged by the comparison.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-019-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres",
        "negative_control": {
          "would_fail_if": [
            "Seed a retired candidate that still loses under the new weights and verify it does not appear in the reconsider set.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "rescore_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:rescore sleep-discipline` and read the reconsider set alongside candidate and leader score rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the reconsider set contains exactly `sleep-window-cortisol-01`",
                "1 captured assertion proves: the still-losing retired candidate is absent",
                "1 captured assertion proves: the leader's own rows are unchanged by the comparison"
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
      "description": "Under the v3 weight-only advance, fulcrum:rescore prints `rescored=1 inference_calls=0` and appends rows stamped weight_version=2. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Every pre-existing belief_scores row keeps its original stamps and values; history stays interpretable across both delta kinds. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The retired candidate sleep-window-cortisol-01, now strictly beating its leader, is the reconsider set's sole entry. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>

## Amendments

### AC-1/2/3 verification dependency (Cycle 1 review)

**Original criterion:** AC-1/2/3 VERIFY commands target `packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts`.

**Probe evidence:** Test file owned by FUL-INFRA-010 (Wave D), which depends on FUL-PLAT-021 (Wave C), which depends on this task — a circular sprint dependency. File confirmed absent via `git log --all --diff-filter=A --name-only`. Reviewer independently reproduced all behavioral claims against real holocron_nonprod Postgres, including AC-1 literal stamps via a supplementary probe.

**Replacement criterion:** Manual real-Postgres verification accepted as sufficient evidence. Full end-to-end test verification closes when FUL-INFRA-010 lands.

---