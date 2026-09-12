# FUL-FIX-022: Move the passed sprint-03 second-mission gate and the Fulcrum alias RED test off canned claims

> Status: Backlog
> Assignee: devops-engineer · Reviewer: mastra-reviewer
> Priority: P0 · Points: 3 · Wave: RC8
> Sprint: sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference
> Planned by: FUL01-RECONCILE (mastra-planner), 2026-09-12 · Context: [FUL01-RECONCILIATION.md](./FUL01-RECONCILIATION.md)

--------------------------------------------------------------------------------
TASK METADATA
--------------------------------------------------------------------------------

TASK ID:              FUL-FIX-022
TYPE:                 FEATURE
POINTS:               3
WAVE:                 RC8
PROPOSED BY:          mastra-planner (FUL01-RECONCILE)
TDD_MODE:             red_first
RED_GREEN_REQUIRED:   yes
SEEDED_EVIDENCE:      required

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`./bin/fulcrum-second-mission-gate.sh` still prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`, and the `fulcrum-alias-uses-existing-template` case still passes, with neither passing `--claims`. The corpus-only refusal for sprint-01 gate step 5 can then land without turning a passed gate red.

--------------------------------------------------------------------------------
WHY (evidence at HEAD ad73d75aa)
--------------------------------------------------------------------------------

- Sprint-01 gate step 5 requires `holo fulcrum … --claims <file>` to return `FULCRUM_CORPUS_ONLY`. FUL-PLAT-012 (amended) adds that refusal for the `fulcrum` instantiation.
- Two committed consumers pass canned claims under that instantiation: `bin/fulcrum-second-mission-gate.sh:50` (sprint-03 gate step 14, T-GATE-003, landed by FUL-INFRA-010 in `62cd4457e`) and `packages/platform/tests/integration/mission-engine-red.test.ts:4073`.
- Sprint 03's gate record also reached `completed` for its steps 2 and 6 only through `--claims` (`.spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/gate-results.json`, `amendments`).

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- MUST: Seed each mission's evidence with `bin/holo fulcrum:corpus-ingest --manifest` (FUL-FIX-005), never with `--claims` or `--refuting`.
- MUST: Keep T-GATE-003's output lines, engine-diff check, and exit codes unchanged.
- MUST: Capture corpus pages by a real HTTP GET, pin them with sha256 in `BindingImportManifestSchema` manifests, and use only US federal government works (for example nih.gov, cdc.gov, health.gov).
- NEVER: Edit anything under `packages/platform/src/`.
- NEVER: Edit sprint 03's SPRINT.md, gate-results.json, or human-flows.json.
- NEVER: Make the second-mission gate pass by counting `suspended` or `failed` runs as committed.
- MUST: Keep an inherited `DATABASE_URL` in `bin/fulcrum-second-mission-gate.sh`; read `.env` only when `DATABASE_URL` is unset. Today the script sources `.env` unconditionally (lines 21-28), so the locked flow FLOW-FULCRUM-SECOND-MISSION, which runs inside the integration lane, would reach whatever `.env` names instead of the lane cluster.

--------------------------------------------------------------------------------
GUARDRAILS
--------------------------------------------------------------------------------

**WRITE-ALLOWED**
- bin/fulcrum-second-mission-gate.sh (MODIFY — replace the `--claims` invocation with a corpus-ingest step, and read `.env` only when `DATABASE_URL` is unset)
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/corpus/** (NEW)
- packages/platform/tests/integration/sprint-03/fixtures/zone2-training/corpus/** (NEW)
- packages/platform/tests/integration/mission-engine-red.test.ts (MODIFY — the `fulcrum-alias-uses-existing-template` case only: drop `--claims` and ingest a pinned corpus into the suite cluster first)

**WRITE-PROHIBITED**
- packages/platform/src/**
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/**

--------------------------------------------------------------------------------
GATE MAPPING
--------------------------------------------------------------------------------

- Step 5: unblocks FUL-PLAT-012 AC-4 without regressing sprint 03's passed gate step 14.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): T-GATE-003 passes on corpus evidence without canned claims
- [ ] AC-2: The Fulcrum alias RED case passes without canned claims
- [ ] `pnpm test:integration` passes and `pnpm tsgo --noEmit` is clean
- [ ] Only WRITE-ALLOWED files modified (`git diff --name-only`)

AC-1: T-GATE-003 passes on corpus evidence without canned claims [PRIMARY]
  GIVEN: FUL-FIX-005's ingest command and FUL-PLAT-009's committing cycle are on main; holocron_nonprod reachable; the fleet router on 127.0.0.1:4545
  WHEN:  the operator runs `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod ./bin/fulcrum-second-mission-gate.sh`
  THEN:  stdout contains `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`, the script exits 0, and the script text contains no `--claims`

  TEST_TIER:            e2e
  VERIFICATION_SERVICE: real bin/fulcrum-second-mission-gate.sh + real holo CLI + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545
  TDD_STATE:            none
  VERIFY:               DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod ./bin/fulcrum-second-mission-gate.sh && ! grep -n -- '--claims' bin/fulcrum-second-mission-gate.sh

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real bin/fulcrum-second-mission-gate.sh + real holo CLI + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545
    NEGATIVE_CONTROL: would fail if the script still passes --claims, so the corpus-only refusal breaks it; the ingest step is skipped and another mission's corpus happens to satisfy retrieval; missions_committed counts suspended runs
    EVIDENCE:         stdout (required_capture=True)
    CASES:
      - START_REF: sleep_zone2_corpora
        ACTOR:     cli_user
        STEP:      run the script and capture stdout, stderr and exit code
        STEP:      grep the script for `--claims`
        STEP:      for the two runIds the script prints on stderr, SELECT status, args_json ? 'researchEvidence' FROM mission_runs
        MUST_OBSERVE:     stdout contains `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`
        MUST_OBSERVE:     exit code 0
        MUST_OBSERVE:     0 `--claims` matches in the script
        MUST_OBSERVE:     both runs have status `completed` and no researchEvidence key
        MUST_OBSERVE:     with DATABASE_URL inherited from the caller, both runs land in that database, not the one `.env` names
        MUST_NOT_OBSERVE: `T-GATE-003: FAIL`
        MUST_NOT_OBSERVE: a run with status `suspended` counted as committed

AC-2: The Fulcrum alias RED case passes without canned claims
  GIVEN: the migrated `fulcrum-alias-uses-existing-template` case running inside the integration lane on the FUL-FIX-024 private cluster, which starts without that corpus; the case first ingests the sleep-discipline corpus manifest into that cluster through `bin/holo fulcrum:corpus-ingest`
  WHEN:  the operator runs `PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod pnpm vitest run --project integration packages/platform/tests/integration/mission-engine-red.test.ts -t 'fulcrum-alias-uses-existing-template'`
  THEN:  exit 0; the case passes no `--claims`; its mission_runs row still has template_key evidence-research and instantiation fulcrum

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real holo CLI child process + real Postgres holocron_nonprod
  TDD_STATE:            none
  VERIFY:               PLATFORM_IT=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod pnpm vitest run --project integration packages/platform/tests/integration/mission-engine-red.test.ts -t 'fulcrum-alias-uses-existing-template'

  SCENARIO (the proof, not the claim — SCENARIO-CONTRACT-V1):
    TIER:             visible
    TOPOLOGY:         single-node
    SERVICE:          real holo CLI child process + real Postgres holocron_nonprod
    NEGATIVE_CONTROL: would fail if the case is skipped or filtered out instead of migrated; the case still passes --claims; the template_key or instantiation assertion is removed
    EVIDENCE:         event_log (required_capture=True)
    CASES:
      - START_REF: migrated_alias_case
        ACTOR:     cli_user
        STEP:      run the VERIFY command and capture the reported passed and skipped counts
        STEP:      read the case source from its `it(` line to its closing timeout argument
        STEP:      read the case's corpus-ingest invocation and the DATABASE_URL it passes
        MUST_OBSERVE:     exit code 0
        MUST_OBSERVE:     1 passed test and 0 skipped
        MUST_OBSERVE:     the case source contains no `--claims`
        MUST_OBSERVE:     the case still asserts template_key `evidence-research` and instantiation `fulcrum`
        MUST_OBSERVE:     the ingest targets the lane cluster recorded in HOLOCRON_IT_PRIVATE_CLUSTER, not 127.0.0.1:5432
        MUST_NOT_OBSERVE: 0 tests collected
        MUST_NOT_OBSERVE: a `.skip` on the case
        MUST_NOT_OBSERVE: an ingest or run against 127.0.0.1:5432

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- Depends on: FUL-FIX-005, FUL-FIX-024 (the alias case and the locked flow run on the lane cluster), FUL-PLAT-009. External: web-client FIX-GATE06-5 (AC-1 runs against the shared database).
- Blocks: FUL-PLAT-012 (its corpus-only refusal must not land first)
- Waits for sprint 04: none

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "FUL-FIX-022",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "sleep_zone2_corpora": {
      "description": "sha256-pinned BindingImportManifestSchema manifests of captured US federal public-record pages under the sprint-03 sleep-discipline and zone2-training fixture folders",
      "seed_method": "cli",
      "records": [
        "1 manifest per mission",
        "every artifact sha256 matches its file bytes"
      ]
    },
    "migrated_alias_case": {
      "description": "mission-engine-red.test.ts with the fulcrum-alias-uses-existing-template case invoking holo fulcrum without --claims",
      "seed_method": "cli",
      "records": [
        "0 --claims occurrences inside the case"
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
        "verification_service": "real bin/fulcrum-second-mission-gate.sh + real holo CLI + real Postgres holocron_nonprod + fleet LiteLLM router 127.0.0.1:4545",
        "negative_control": {
          "would_fail_if": [
            "the script still passes --claims, so the corpus-only refusal breaks it",
            "the ingest step is skipped and another mission's corpus happens to satisfy retrieval",
            "missions_committed counts suspended runs"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "sleep_zone2_corpora",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the script and capture stdout, stderr and exit code",
                "grep the script for `--claims`",
                "for the two runIds the script prints on stderr, SELECT status, args_json ? 'researchEvidence' FROM mission_runs"
              ]
            },
            "end_state": {
              "must_observe": [
                "stdout contains `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`",
                "exit code 0",
                "0 `--claims` matches in the script",
                "both runs have status `completed` and no researchEvidence key",
                "with DATABASE_URL inherited from the caller, both runs land in that database, not the one `.env` names"
              ],
              "must_not_observe": [
                "`T-GATE-003: FAIL`",
                "a run with status `suspended` counted as committed"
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
        "verification_service": "real holo CLI child process + real Postgres holocron_nonprod",
        "negative_control": {
          "would_fail_if": [
            "the case is skipped or filtered out instead of migrated",
            "the case still passes --claims",
            "the template_key or instantiation assertion is removed"
          ]
        },
        "evidence": {
          "artifact_type": "event_log",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "migrated_alias_case",
            "action": {
              "actor": "cli_user",
              "steps": [
                "run the VERIFY command and capture the reported passed and skipped counts",
                "read the case source from its `it(` line to its closing timeout argument",
                "read the case's corpus-ingest invocation and the DATABASE_URL it passes"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0",
                "1 passed test and 0 skipped",
                "the case source contains no `--claims`",
                "the case still asserts template_key `evidence-research` and instantiation `fulcrum`",
                "the ingest targets the lane cluster recorded in HOLOCRON_IT_PRIVATE_CLUSTER, not 127.0.0.1:5432"
              ],
              "must_not_observe": [
                "0 tests collected",
                "a `.skip` on the case",
                "an ingest or run against 127.0.0.1:5432"
              ]
            }
          }
        ]
      }
    }
  ]
}
-->
