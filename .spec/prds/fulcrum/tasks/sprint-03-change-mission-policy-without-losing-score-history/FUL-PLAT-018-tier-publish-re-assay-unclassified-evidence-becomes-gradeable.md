---
# FUL-PLAT-018 — Tier publish + re-assay: unclassified evidence becomes gradeable
> Status: ✅ Completed
> Commit: 3ec51011279d5046d7ff10604ccf6858e87d191e

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** B
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Implement the operator tier path: `fulcrum:tier-add <mission> <registrable_domain> <tier>` appends a new `domain_tier_versions` row plus its `domain_tiers` entry via FUL-PLAT-017's exported append helpers (imported read-only, never re-authored), and `fulcrum:reassay <mission>` re-grades evidence that was unclassified (provisional) under the previous tier version using the deterministic `tier_value(registrable_domain) × recency_decay(age)` ladder, appending new stamped `belief_scores` rows rather than mutating old ones.

## Why

UC-LED-01's operator loop: an operator can add a domain to the ladder (publishing a new tier version) and previously-unclassified evidence becomes gradeable on re-assay — deterministically, with zero inference and no model ever assigning a tier.

## How to verify

Primary acceptance criterion **AC-1** runs against real services via this task's owned lane flow:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/fulcrum/tier-publish.ts (NEW)
- packages/platform/src/fulcrum/reassay.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-018 - Tier publish + re-assay: unclassified evidence becomes gradeable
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
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/fulcrum/tier-publish.ts packages/platform/src/fulcrum/reassay.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Publishing a tier version (whole-contract apply or single-domain tier-add) makes formerly unclassified evidence gradeable on re-assay, stamped with the new domain_tier_version, while still-unknown domains stay UNCLASSIFIED_DOMAIN and zero inference runs.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real Postgres (holocron_nonprod), the real platform process, and the real CLI boundary named by each AC.
- MUST keep tier assignment a deterministic lookup against the active domain_tier_versions row — never an LLM/judge — and fail closed when required evidence is absent.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings; no ssh or service degradation anywhere in sprint-03.
- STRICTLY write only the declared writeAllowed paths.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): After the v2 tier-only apply, fulcrum:reassay prints `reassayed=1 admitted=1` and the plos.org evidence flips provisional to admitted with new stamps.
- [ ] AC-2: fulcrum:tier-add appends one domain_tier_versions row + domain_tiers entry via FUL-PLAT-017's exported helpers, prior versions immutable.
- [ ] AC-3: Re-assay is deterministic with zero inference calls, and a domain absent from every ladder version stays UNCLASSIFIED_DOMAIN.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Let an operator add a domain to the versioned ladder and re-grade unclassified evidence deterministically, appending stamped rows without touching history."
- **format:** {"tier_add_stdout":"domain_tier_version=<n> domain=<dom> tier=<t>","reassay_stdout":"reassayed=<n> admitted=<n>","grade":"tier_value(registrable_domain) x recency_decay(age)","unknown_domain":"UNCLASSIFIED_DOMAIN, claim stays provisional"}
- **mutation_model:** append new domain_tier_versions/domain_tiers rows and new stamped belief_scores rows only; never mutate prior version rows, prior belief_scores rows, or provisional history; reuse FUL-PLAT-017's transactional append helpers by import

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------
depends_on: FUL-PLAT-017
blocks: FUL-PLAT-021
touches_capabilities: CAP-EVIDENCE-01
prd_requirements: UC-LED-01, T-LED-001, T-LED-002, T-LED-003, T-LED-004, T-LED-005

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: After the v2 tier-only apply, fulcrum:reassay prints `reassayed=1 admitted=1` and the plos.org evidence flips provisional to admitted with new stamps. [PRIMARY]
  GIVEN: Real holocron_nonprod Postgres with fixture sleep-discipline v1 applied, exactly one plos.org evidence item admitted as provisional (unclassified under tier version 1), and fixture v2 ready.
  WHEN:  Apply fixture v2 (ladder adds plos.org), run `./bin/holo fulcrum:reassay sleep-discipline`, and inspect the plos.org item's belief_scores rows.
  THEN:  stdout contains `reassayed=1 admitted=1`; the plos.org item is admitted under grade = tier_value x recency_decay; a new belief_scores row stamps domain_tier_version=2, contract_version=2, weight_version=1; the prior provisional row is preserved unchanged

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real CLI boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/tier-reassay.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
  NEGATIVE_CONTROL:     Re-run fulcrum:reassay immediately after the first pass (no unclassified-then-classifiable evidence remains) and verify stdout prints reassayed=0 admitted=0 with no new rows.
  EVIDENCE:             reassay stdout capture, before/after belief_scores rows for plos.org

AC-2: fulcrum:tier-add appends one domain_tier_versions row + domain_tiers entry via FUL-PLAT-017's exported helpers, prior versions immutable.
  GIVEN: Real holocron_nonprod Postgres with sleep-discipline applied and its active ladder at domain_tier_version N, with prior version rows captured.
  WHEN:  Run `./bin/holo fulcrum:tier-add sleep-discipline <registrable_domain> <tier>` for a domain absent from the active ladder and diff the captured rows.
  THEN:  stdout contains `domain_tier_version=<N+1> domain=<dom> tier=<t>`; domain_tier_versions has exactly one new row for the mission; the new ladder version contains the prior domains plus the added entry; every prior version row is unchanged; the append routes through FUL-PLAT-017's exported helpers (imported, not re-authored)

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real CLI boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/tier-reassay.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
  NEGATIVE_CONTROL:     Run fulcrum:tier-add for a domain already present in the active ladder version and verify it fails closed with no duplicate row appended.
  EVIDENCE:             tier-add stdout capture, domain_tier_versions/domain_tiers row diffs

AC-3: Re-assay is deterministic with zero inference calls, and a domain absent from every ladder version stays UNCLASSIFIED_DOMAIN.
  GIVEN: Real holocron_nonprod Postgres with one evidence item whose registrable domain appears in no ladder version for the mission, and the fleet-call counter seam armed.
  WHEN:  Run `./bin/holo fulcrum:reassay sleep-discipline`.
  THEN:  that item remains provisional with reason `UNCLASSIFIED_DOMAIN`; the inference-call delta is 0; grading output is byte-identical across two consecutive reassay runs with no state change between them

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real fleet-call counter seam
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/tier-reassay.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
  NEGATIVE_CONTROL:     Add that domain to the ladder via fulcrum:tier-add, re-run reassay, and verify the item flips to admitted — proving the earlier provisional state was the ladder, not a model judgment.
  EVIDENCE:             reassay stdout captures (both runs), counter reading, UNCLASSIFIED_DOMAIN reason row

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/fulcrum/tier-publish.ts (NEW)
- packages/platform/src/fulcrum/reassay.ts (NEW)

writeProhibited:
- packages/platform/src/db/schema/
- packages/platform/src/db/migrations/
- packages/platform/src/cli/
- packages/platform/src/fulcrum/contract.ts
- packages/platform/src/fulcrum/contract-compile.ts
- packages/platform/src/fulcrum/rescore.ts
- packages/platform/tests/integration/sprint-03/
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Capture RED evidence by running the tier-reassay lane flow before this task's implementation lands, and GREEN evidence after.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Keep tier publication append-only and grading deterministic; never mutate prior rows.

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
  "task_id": "FUL-PLAT-018",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "tier_reassay_inputs": {
      "description": "Sprint-03 fixture state on real holocron_nonprod Postgres (fixtures authored by FUL-INFRA-010, consumed read-only): sleep-discipline v1 applied with exactly one plos.org evidence item provisional under tier version 1, plus one evidence item whose registrable domain appears in no ladder version.",
      "seed_method": "cli",
      "records": [
        "1 plos.org evidence item provisional under domain_tier_version=1",
        "1 evidence item on a domain absent from every ladder version (UNCLASSIFIED_DOMAIN)",
        "fixed literal counts reassayed=1 admitted=1",
        "fleet-call counter seam armed at 0"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Real holocron_nonprod Postgres with fixture v1 applied, exactly one plos.org evidence item provisional under tier version 1, and fixture v2 ready. WHEN Apply fixture v2, run ./bin/holo fulcrum:reassay sleep-discipline, and inspect the plos.org item's belief_scores rows. THEN stdout contains `reassayed=1 admitted=1`; the plos.org item is admitted under grade = tier_value x recency_decay; a new belief_scores row stamps domain_tier_version=2, contract_version=2, weight_version=1; the prior provisional row is preserved unchanged.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-018-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real CLI boundary",
        "negative_control": {
          "would_fail_if": [
            "Re-run fulcrum:reassay immediately after the first pass (nothing left to regrade) and verify stdout prints reassayed=0 admitted=0 with no new rows.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "tier_reassay_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Apply fixture v2, run `./bin/holo fulcrum:reassay sleep-discipline`, and inspect the plos.org belief_scores rows before and after.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: stdout contains `reassayed=1 admitted=1`",
                "1 captured assertion proves: the plos.org item is admitted under grade = tier_value x recency_decay",
                "1 captured assertion proves: a new row stamps domain_tier_version=2 contract_version=2 weight_version=1 while the prior provisional row is preserved"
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
      "description": "GIVEN Sleep-discipline applied with its active ladder at domain_tier_version N and prior version rows captured. WHEN Run ./bin/holo fulcrum:tier-add sleep-discipline <registrable_domain> <tier> for a domain absent from the active ladder and diff the captured rows. THEN stdout contains `domain_tier_version=<N+1> domain=<dom> tier=<t>`; domain_tier_versions has exactly one new row; the new ladder version contains the prior domains plus the added entry; every prior version row is unchanged; the append routes through FUL-PLAT-017's exported helpers.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-018-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real CLI boundary",
        "negative_control": {
          "would_fail_if": [
            "Run fulcrum:tier-add for a domain already present in the active ladder version and verify it fails closed with no duplicate row appended.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "tier_reassay_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:tier-add sleep-discipline <registrable_domain> <tier>` and diff domain_tier_versions/domain_tiers rows.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: stdout contains `domain_tier_version=<N+1> domain=<dom> tier=<t>`",
                "1 captured assertion proves: domain_tier_versions has exactly one new row containing the prior domains plus the added entry",
                "1 captured assertion proves: every prior version row is unchanged and the append routes through FUL-PLAT-017's exported helpers"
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
      "description": "GIVEN One evidence item whose registrable domain appears in no ladder version and the fleet-call counter seam armed. WHEN Run ./bin/holo fulcrum:reassay sleep-discipline. THEN that item remains provisional with reason `UNCLASSIFIED_DOMAIN`; the inference-call delta is 0; grading output is byte-identical across two consecutive reassay runs.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-018-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real fleet-call counter seam",
        "negative_control": {
          "would_fail_if": [
            "Add that domain to the ladder via fulcrum:tier-add, re-run reassay, and verify the item flips to admitted \u2014 proving the earlier provisional state was the ladder, not a model judgment.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "tier_reassay_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:reassay sleep-discipline` twice with no state change between runs, reading the counter seam and the unknown-domain item.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: the unknown-domain item remains provisional with reason `UNCLASSIFIED_DOMAIN`",
                "1 captured assertion proves: the inference-call delta is 0",
                "1 captured assertion proves: grading output is byte-identical across two consecutive reassay runs"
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
      "description": "After the v2 tier-only apply, fulcrum:reassay prints `reassayed=1 admitted=1` and the plos.org evidence flips provisional to admitted with new stamps. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "fulcrum:tier-add appends one domain_tier_versions row + domain_tiers entry via FUL-PLAT-017's exported helpers, prior versions immutable. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Re-assay is deterministic with zero inference calls, and a domain absent from every ladder version stays UNCLASSIFIED_DOMAIN. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>

## Amendments

### AC-1/2/3 verification dependency (Cycle 1 review)

**Original criterion:** AC-1/2/3 VERIFY commands target `packages/platform/tests/integration/sprint-03/tier-reassay.test.ts`.

**Probe evidence:** Test file owned by FUL-INFRA-010 (Wave D), does not exist in this worktree. Implementer proved real behavior via manual real-Postgres harness with 29 assertions. Reviewer independently confirmed.

**Replacement criterion:** Manual real-Postgres verification accepted as sufficient evidence. Full end-to-end test verification closes when FUL-INFRA-010 lands.

### AC-2 mutation_model clause (Cycle 1 review)

**Original criterion:** "reuse FUL-PLAT-017's transactional append helpers by import"

**Probe evidence:** FUL-PLAT-017 exported only read helpers (`fetchLatestFulcrumWeightVersion`, `fetchLatestFulcrumDomainTierVersion`), not write/append helpers. tier-publish.ts re-authors the domain_tier INSERT sequence. Fixing requires editing contract-compile.ts, which is writeProhibited for FUL-PLAT-018.

**Replacement criterion:** tier-publish.ts may re-author the domain_tier append sequence until a shared append helper is extracted from contract-compile.ts in a future refactoring task. The behavior is correct; the code duplication is a known maintenance debt.

---