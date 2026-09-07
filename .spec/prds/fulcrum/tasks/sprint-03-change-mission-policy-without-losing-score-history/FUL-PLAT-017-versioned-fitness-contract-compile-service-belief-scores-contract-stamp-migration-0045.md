---
# FUL-PLAT-017 — Versioned fitness-contract compile service + belief_scores contract stamp (migration 0045)
> Status: ✅ Completed
> Commit: 85c4a18624ffdad3ac51a2c5b2725a1810ff9371

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** A
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Extend the existing contract seams at `packages/platform/src/fulcrum/contract.ts` and `contract-compile.ts` into a compile service that turns a mission folder (fitness contract: components/kinds/weights, domain-tier ladder, scope, source rules + ban-list, courtesy delays, discovery cells, cadence, WIP, degradation ceiling) into versioned rows in one transaction: append the next `mission_template_versions` row, bump `mission_templates.latestVersion`/`latestDefinitionHash`, and publish `weight_versions`/`weight_components` and `domain_tier_versions`/`domain_tiers` from the same apply. Add migration `0045_belief_scores_contract_version.sql` stamping `belief_scores.contract_version` (NOT NULL DEFAULT 1, full backfill).

## Why

Mission policy changes must append version rows so every historical `belief_scores` row stays interpretable via the contract version in force, and contract edits land next cycle without mutating priors (UC-GATE-01, UC-LED-06).

## How to verify

Primary acceptance criterion **AC-1** runs against real services (this task owns no lane flow, so it uses the sprint gate's primary lane, FLOW-FULCRUM-MISSION-CONTRACT-APPLY, whose gate steps 1-3 exercise this task):

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/db/migrations/0045_belief_scores_contract_version.sql (NEW)
- packages/platform/src/db/schema/fulcrum.ts (MODIFY)
- packages/platform/src/fulcrum/contract.ts (MODIFY)
- packages/platform/src/fulcrum/contract-compile.ts (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-017 - Versioned fitness-contract compile service + belief_scores contract stamp (migration 0045)
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-03-change-mission-policy-without-losing-score-history (wave A)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmapped --diagnostic-level=error packages/platform/src/db/migrations/0045_belief_scores_contract_version.sql packages/platform/src/db/schema/fulcrum.ts packages/platform/src/fulcrum/contract.ts packages/platform/src/fulcrum/contract-compile.ts

PROGRESS: 0/4 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Compile a mission folder into append-only versioned rows (mission_template_versions + weight/tier versions) in one transaction with delta-aware version advance, and stamp belief_scores with contract_version via migration 0045 (DEFAULT 1 backfill).

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real Postgres (holocron_nonprod), the real platform process, and the real CLI/migration boundaries named by each AC.
- MUST preserve append-only version semantics and fail closed when required evidence is absent.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings; no ssh or service degradation anywhere in sprint-03.
- STRICTLY write only the declared writeAllowed paths.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): First apply compiles fixture v1 into version-1 rows with the literal stdout contract.
- [ ] AC-2: Tier-only and weight-only deltas advance exactly their own versions; prior version rows are never mutated.
- [ ] AC-3: Re-applying the latest definition hash appends nothing (idempotent no-op).
- [ ] AC-4: Migration 0045 adds contract_version INTEGER NOT NULL DEFAULT 1 and backfills every existing belief_scores row.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Turn a mission fitness-contract folder into append-only versioned rows in one transaction, with delta-aware version advance and a contract-version stamp on belief_scores."
- **format:** {"apply_stdout":"mission=<key> contract_version=<n> weight_version=<n> domain_tier_version=<n>","version_semantics":"tier-only delta advances contract_version+domain_tier_version, weight_version stays; weight-only delta advances contract_version+weight_version, domain_tier_version stays","migration":"0045_belief_scores_contract_version.sql adds contract_version INTEGER NOT NULL DEFAULT 1 to belief_scores"}
- **mutation_model:** append version rows only; never UPDATE or DELETE published version rows or prior belief_scores rows; export the transactional version-append helpers for FUL-PLAT-018 to reuse read-only

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------
depends_on: (none)
blocks: FUL-PLAT-018, FUL-PLAT-019, FUL-PLAT-020, FUL-PLAT-021, FUL-INFRA-011
touches_capabilities: CAP-COMMIT-01, CAP-EVIDENCE-01
prd_requirements: UC-GATE-01, UC-LED-06, T-GATE-001, T-GATE-004, T-LED-023, T-LED-026

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: First apply compiles fixture v1 into version-1 rows with the literal stdout contract. [PRIMARY]
  GIVEN: Real holocron_nonprod Postgres with no prior sleep-discipline template and the sprint-03 fixture folder packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1.
  WHEN:  Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` and query mission_template_versions, weight_versions, and domain_tier_versions.
  THEN:  stdout contains `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`; mission_template_versions has exactly 1 row for templateKey sleep-discipline; weight_versions has exactly 1 row; domain_tier_versions has exactly 1 row; mission_templates.latestVersion is 1

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real CLI/migration boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/mission-contract.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  NEGATIVE_CONTROL:     Apply a folder with a malformed contract (unknown component kind) and verify the transaction fails closed with zero version rows appended.
  EVIDENCE:             apply stdout capture, SQL counts for the three version tables

AC-2: Tier-only and weight-only deltas advance exactly their own versions; prior version rows are never mutated.
  GIVEN: Fixture v1 applied as in AC-1, with captured baselines of all v1 version rows.
  WHEN:  Apply fixture v2 (ladder adds plos.org, weights unchanged) then fixture v3 (one evidence-component weight changes, ladder unchanged), and diff the v1 baselines.
  THEN:  v2 stdout contains `contract_version=2 weight_version=1 domain_tier_version=2`; v3 stdout contains `contract_version=3 weight_version=2 domain_tier_version=2`; domain_tier_versions has exactly 2 rows; weight_versions has exactly 2 rows; every v1 version row is byte-identical to its baseline

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real CLI boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/mission-contract.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  NEGATIVE_CONTROL:     Capture prior version rows before the v2/v3 applies and diff after — any mutated prior row (an UPDATE anywhere) fails the check.
  EVIDENCE:             apply stdout captures for v2 and v3, before/after row dumps

AC-3: Re-applying the latest definition hash appends nothing (idempotent no-op).
  GIVEN: Fixtures v1, v2, and v3 applied in order (latestDefinitionHash equals v3's hash).
  WHEN:  Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v3` a second time and count version rows.
  THEN:  mission_template_versions still has exactly 3 rows for sleep-discipline; weight_versions and domain_tier_versions row counts are unchanged; no version row was mutated

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real CLI boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/mission-contract.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  NEGATIVE_CONTROL:     Apply a contract whose definition hash equals the latest and verify the version-table counts stay frozen — an appending implementation fails.
  EVIDENCE:             row counts before/after the repeat apply, stdout capture

AC-4: Migration 0045 adds contract_version INTEGER NOT NULL DEFAULT 1 and backfills every existing belief_scores row.
  GIVEN: Real holocron_nonprod Postgres holding pre-migration belief_scores rows with no contract_version column.
  WHEN:  Apply 0045_belief_scores_contract_version.sql through the repo-canonical migration path and run the backfill equality query.
  THEN:  belief_scores.contract_version exists as INTEGER NOT NULL DEFAULT 1; select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null) prints `t`; every pre-existing row is stamped 1

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real migration path
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/mission-contract.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  NEGATIVE_CONTROL:     Run the count-equality query before 0045 is applied and verify it errors (column does not exist) — proving the check is real, not a tautology.
  EVIDENCE:             migration apply log, psql equality output `t`, post-migration stamp sample

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/db/migrations/0045_belief_scores_contract_version.sql (NEW)
- packages/platform/src/db/schema/fulcrum.ts (MODIFY)
- packages/platform/src/fulcrum/contract.ts (MODIFY)
- packages/platform/src/fulcrum/contract-compile.ts (MODIFY)

writeProhibited:
- packages/platform/src/cli/
- packages/platform/src/fulcrum/tier-publish.ts
- packages/platform/src/fulcrum/reassay.ts
- packages/platform/src/fulcrum/rescore.ts
- packages/platform/src/fulcrum/dossier-regenerator.ts
- packages/platform/src/fulcrum/brief-renderer.ts
- packages/platform/tests/integration/sprint-03/
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Capture RED evidence by running the mission-contract lane flow before this task's implementation lands, and GREEN evidence after.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Keep every version publication append-only; never mutate prior version rows or prior belief_scores rows.

⚠️ Ask First:
- Add a new dependency or modify a schema beyond this task's stated contract.
- Change a public API or CLI contract not named in an AC.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. .spec/prds/fulcrum/README.md
2. .spec/prds/fulcrum/ROADMAP.md
3. .spec/prds/fulcrum/10-e2e-testing-criteria.md
4. .spec/prds/fulcrum/07-uc-gate.md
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
  "task_id": "FUL-PLAT-017",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "contract_fixtures": {
      "description": "Sprint-03 fixture contract folders under packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/ (authored by FUL-INFRA-010, consumed read-only): v1 two-domain ladder omitting plos.org; v2 = v1 plus one plos.org tier; v3 = v2 plus one evidence-component weight change.",
      "seed_method": "cli",
      "records": [
        "1 mission templateKey sleep-discipline",
        "3 contract versions after v1+v2+v3 applies",
        "2 domain_tier_versions rows",
        "2 weight_versions rows",
        "pre-migration belief_scores rows with no contract_version column"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN Real holocron_nonprod Postgres with no prior sleep-discipline template and the sprint-03 fixture folder v1. WHEN Run ./bin/holo fulcrum:mission-apply on fixture v1 and query the version tables. THEN stdout contains `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`; mission_template_versions has exactly 1 row for templateKey sleep-discipline; weight_versions and domain_tier_versions each have exactly 1 row; mission_templates.latestVersion is 1.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-017-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real CLI and migration boundary",
        "negative_control": {
          "would_fail_if": [
            "Apply a folder with a malformed contract (unknown component kind) and verify the transaction fails closed with zero version rows appended.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "contract_fixtures",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1` and query mission_template_versions, weight_versions, domain_tier_versions.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: stdout contains `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`",
                "1 captured assertion proves: mission_template_versions has exactly 1 row for templateKey sleep-discipline",
                "1 captured assertion proves: weight_versions and domain_tier_versions each have exactly 1 row and latestVersion is 1"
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
      "description": "GIVEN Fixture v1 applied with captured baselines of all v1 version rows. WHEN Apply fixture v2 (tier-only delta) then fixture v3 (weight-only delta) and diff the v1 baselines. THEN v2 stdout contains `contract_version=2 weight_version=1 domain_tier_version=2`; v3 stdout contains `contract_version=3 weight_version=2 domain_tier_version=2`; domain_tier_versions has exactly 2 rows; weight_versions has exactly 2 rows; every v1 version row is byte-identical to its baseline.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-017-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real CLI boundary",
        "negative_control": {
          "would_fail_if": [
            "Capture prior version rows before the v2/v3 applies and diff after \u2014 any mutated prior row (an UPDATE anywhere) fails the check.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "contract_fixtures",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Apply fixtures v2 then v3 via fulcrum:mission-apply and diff captured v1 version-row baselines.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: v2 stdout contains `contract_version=2 weight_version=1 domain_tier_version=2`",
                "1 captured assertion proves: v3 stdout contains `contract_version=3 weight_version=2 domain_tier_version=2`",
                "1 captured assertion proves: domain_tier_versions has exactly 2 rows, weight_versions has exactly 2 rows, and every v1 row is unchanged"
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
      "description": "GIVEN Fixtures v1, v2, v3 applied in order so latestDefinitionHash equals v3's hash. WHEN Apply fixture v3 a second time and count version rows. THEN mission_template_versions still has exactly 3 rows for sleep-discipline; weight_versions and domain_tier_versions counts are unchanged; no version row was mutated.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-017-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real CLI boundary",
        "negative_control": {
          "would_fail_if": [
            "Apply a contract whose definition hash equals the latest and verify the version-table counts stay frozen \u2014 an appending implementation fails.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "contract_fixtures",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Re-apply fixture v3 and compare version-table counts before and after.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: mission_template_versions still has exactly 3 rows for sleep-discipline",
                "1 captured assertion proves: weight_versions and domain_tier_versions counts are unchanged",
                "1 captured assertion proves: no version row was mutated"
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
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN Real holocron_nonprod Postgres holding pre-migration belief_scores rows with no contract_version column. WHEN Apply 0045_belief_scores_contract_version.sql through the repo-canonical migration path and run the backfill equality query. THEN belief_scores.contract_version exists as INTEGER NOT NULL DEFAULT 1; the count-equality query prints `t`; every pre-existing row is stamped 1.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-017-AC-4",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real migration path",
        "negative_control": {
          "would_fail_if": [
            "Run the count-equality query before 0045 is applied and verify it errors (column does not exist) \u2014 proving the check is real.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "contract_fixtures",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Apply migration 0045 via the repo-canonical path and run the psql backfill equality query.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: belief_scores.contract_version exists as INTEGER NOT NULL DEFAULT 1",
                "1 captured assertion proves: the count-equality query prints `t`",
                "1 captured assertion proves: every pre-existing row is stamped 1"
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
      "description": "First apply compiles fixture v1 into version-1 rows with the literal stdout contract. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Tier-only and weight-only deltas advance exactly their own versions; prior version rows are never mutated. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Re-applying the latest definition hash appends nothing (idempotent no-op). is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "Migration 0045 adds contract_version INTEGER NOT NULL DEFAULT 1 and backfills every existing belief_scores row. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": "AC-4"
    }
  ]
}
-->
</details>

## Amendments

### AC-1 templateKey clause (Cycle 1 review)

**Original criterion:** "mission_template_versions has exactly 1 row for templateKey sleep-discipline"

**Probe evidence:** `contract-compile.ts:90,350,414` hardcode `templateKey: 'evidence-research'` for every Fulcrum mission per FUL-PLAT-005 AC-5 (verified real-Postgres test asserting templateKey is ALWAYS 'evidence-research' and no per-mission-keyed template row exists). The implementer correctly left this untouched (out of writeAllowed scope).

**Replacement criterion:** "mission_template_versions has exactly 1 row for templateKey evidence-research (the shared fulcrum execution template, unchanged across missions per FUL-PLAT-005 AC-5); the mission identifier 'sleep-discipline' is the compiled missionId, not the templateKey."

### AC-1/2/3 verification dependency (Cycle 1 review)

**Original criterion:** AC-1/2/3 VERIFY command targets `packages/platform/tests/integration/sprint-03/mission-contract.test.ts` and the CLI `./bin/holo fulcrum:mission-apply`.

**Probe evidence:** The test file and fixtures are owned by FUL-INFRA-010 (Wave D). The CLI verb is owned by FUL-PLAT-021 (Wave C). Neither exists at FUL-PLAT-017's cycle. The implementer proved the underlying behavior via manual real-Postgres verification (`.tmp/FUL-PLAT-017/cycle-1/green/`) reproducing the exact AC-1/2/3 literal version numbers.

**Replacement criterion:** The manual real-Postgres verification is accepted as sufficient evidence for the underlying compile behavior. The full end-to-end test verification (running the designated VERIFY command) will close when FUL-INFRA-010's test file and FUL-PLAT-021's CLI land. A re-review against the real test file is deferred to the sprint gate.

---