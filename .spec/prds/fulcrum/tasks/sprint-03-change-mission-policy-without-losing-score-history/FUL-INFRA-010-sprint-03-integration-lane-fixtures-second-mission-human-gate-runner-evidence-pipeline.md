---
# FUL-INFRA-010 — Sprint-03 integration lane, fixtures, second-mission human-gate runner, evidence pipeline
> Status: ✅ Completed
> Commit: 62cd4457e82c9a4924594a5c7ec2c1e70d5faf08

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** D
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 5 · **Type:** FEATURE
> **Proposed by:** devops-engineer
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Author the sprint-03 verification substrate red-first: six integration tests under `packages/platform/tests/integration/sprint-03/` (one per flow id), the sleep-discipline v1/v2/v3 and zone2-training fixture contracts that fix the gate's literal counts and version advances, the `bin/fulcrum-second-mission-gate.sh` human-gate runner proving `engine_diff_files=0`, and the FLOW-*.log plus `.red` evidence artifacts in the sprint-02 lock format.

## Why

The committed 18-step gate is only stranger-runnable if every literal (reassayed=1 admitted=1, rescored=1 inference_calls=0, engine_diff_files=0) is fixed by deterministic fixtures and proven through real boundaries; this task owns that verification substrate end to end.

## How to verify

Primary acceptance criterion **AC-1** runs against real services:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
```

AC-5 additionally runs the human-gate runner directly:

```bash
./bin/fulcrum-second-mission-gate.sh
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/tests/integration/sprint-03/mission-contract.test.ts
- packages/platform/tests/integration/sprint-03/tier-reassay.test.ts
- packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts
- packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts
- packages/platform/tests/integration/sprint-03/second-mission.test.ts
- packages/platform/tests/integration/sprint-03/score-history.test.ts
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v2/contract.json
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v3/contract.json
- packages/platform/tests/integration/sprint-03/fixtures/zone2-training/v1/contract.json
- bin/fulcrum-second-mission-gate.sh
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-MISSION-CONTRACT-APPLY.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-MISSION-CONTRACT-APPLY.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-TIER-ADD-REASSAY.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-TIER-ADD-REASSAY.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-CONTRACT-EDIT-RESCORE.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-CONTRACT-EDIT-RESCORE.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-RECONSIDER-BRIEF.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-RECONSIDER-BRIEF.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SECOND-MISSION.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SECOND-MISSION.red

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-INFRA-010 - Sprint-03 integration lane, fixtures, second-mission human-gate runner, evidence pipeline
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     5
AGENT:      implementer=devops-engineer | reviewer=mastra-reviewer
SPRINT:     sprint-03-change-mission-policy-without-losing-score-history (wave D)
PROPOSED_BY:devops-engineer
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/sprint-03/mission-contract.test.ts packages/platform/tests/integration/sprint-03/tier-reassay.test.ts packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts packages/platform/tests/integration/sprint-03/second-mission.test.ts packages/platform/tests/integration/sprint-03/score-history.test.ts

PROGRESS: 0/5 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Six red-first integration tests (one per flow id) collected by the verified integration glob, fixture contracts fixing the gate's literal counts and version advances (reassayed=1 admitted=1, rescored=1 inference_calls=0), the bin/fulcrum-second-mission-gate.sh runner proving `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`, and the sprint-02-lock-format FLOW-*.log plus .red evidence artifacts.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real holocron_nonprod Postgres (DATABASE_URL from .env via `set -a; source .env; set +a`), the real platform process, and the real CLI/git boundaries named by each AC.
- MUST capture RED at HEAD before implementation lands: the four fulcrum:* commands do not exist and belief_scores has no contract_version column — each lane must fail for the missing behavior, not environment setup.
- Fixtures encode contract inputs only (ladder, weights, scope, ban-list, cadence); NEVER embed expected stdout strings or fake counts — reassayed=1 admitted=1, rescored=1, and inference_calls=0 must arise from real re-assay/rescore runs observed by the tests.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings; the gate script uses local CLI + git only — no ssh, no launchctl, no service degradation.
- STRICTLY write only the declared writeAllowed paths; engine/CLI/schema failures route to their owning tasks (FUL-PLAT-017..021), never fixed here.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): `./bin/holo fulcrum:mission-apply .../fixtures/sleep-discipline/v1` prints `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`, appends exactly the version-1 rows, and a same-hash re-apply is a no-op.
- [ ] AC-2 (PRIMARY): Every belief_scores row is stamped non-null (weight_version, domain_tier_version, contract_version), pre-migration rows are backfilled to contract_version=1, and a mission cycle still executes after migration.
- [ ] AC-3: The six-lane red-first substrate exists — one test per flow id, each selected by exactly one file + flow id, all collected by the integration project glob, with five .red and five .log artifacts in the sprint-02 lock format.
- [ ] AC-4: The fixture triple drives the committed literals — v1/v2/v3 applies print contract 1→2→3, weight 1→1→2, tier 1→2→2; reassay prints `reassayed=1 admitted=1`; rescore prints `rescored=1 inference_calls=0`; the tier-reassay lane also drives the single-domain `fulcrum:tier-add` operator path.
- [ ] AC-5: `./bin/fulcrum-second-mission-gate.sh` applies sleep-discipline + zone2-training, commits both goals, and prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2` with the diff scoped to packages/platform/src/fulcrum/, packages/platform/src/mission/, and packages/platform/src/cli/holo.ts.
- [ ] All six lane tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Own the sprint-03 verification substrate so every committed gate literal is fixed by deterministic fixtures and proven through real boundaries."
- **run_cmd_policy:** every run_cmd selects exactly one file + flow id via `-t "FLOW-FULCRUM-<NAME>"` — never a directory, never bare pnpm test
- **format:** {"lane_glob":"packages/platform/tests/integration/sprint-03/","flows":6,"fixtures":{"sleep-discipline":["v1","v2","v3"],"zone2-training":["v1"]},"count_literals":{"reassayed":1,"admitted":1,"rescored":1,"inference_calls":0,"engine_diff_files":0,"missions_committed":2},"gate_script":"bin/fulcrum-second-mission-gate.sh","engine_diff_scope":["packages/platform/src/fulcrum/","packages/platform/src/mission/","packages/platform/src/cli/holo.ts"]}
- **fixture_delta_model:** v2 is exactly one added plos.org tier row away from v1; v3 is exactly one evidence-component weight change away from v2 — so the gate's version-advance literals are deterministic

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-PLAT-021 (green completion; RED authoring starts immediately at HEAD)
blocks: none (terminal wave D; FUL-INFRA-011 runs in parallel on disjoint paths)
touches_capabilities: CAP-COMMIT-01, CAP-EVIDENCE-01, CAP-PUBLISH-01
prd_requirements: UC-GATE-01, UC-LED-01, UC-LED-06, T-LED-004, T-LED-023, T-LED-024, T-LED-025, T-GATE-001, T-GATE-003

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: The v1 mission-contract apply appends exactly the version-1 rows and a same-hash re-apply is a no-op. [PRIMARY]
  GIVEN: The committed sleep-discipline v1 fixture (two-domain ladder omitting plos.org), real holocron_nonprod Postgres, and the landed sprint-03 CLI surface (FUL-PLAT-021).
  WHEN:  Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1`, re-run the identical apply, and run the mission-contract lane.
  THEN:  the first apply prints `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1` and appends exactly one mission_template_versions version-1 row for templateKey sleep-discipline with weight_version=1 and domain_tier_version=1 published; the identical re-apply appends 0 new version rows and leaves latestVersion/latestDefinitionHash unchanged

  FLOW:                  FLOW-FULCRUM-MISSION-CONTRACT-APPLY (task-scope; this AC is its primary owner)
  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real holocron_nonprod Postgres + real filesystem boundary
  SURFACE_POLICY:       .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/mission-contract.test.ts
  TEST_FUNCTION:        FLOW-FULCRUM-MISSION-CONTRACT-APPLY
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t "FLOW-FULCRUM-MISSION-CONTRACT-APPLY"
  NEGATIVE_CONTROL:     Apply a one-byte-modified copy of v1 (different definition hash) and verify a NEW version row appends — proving the no-op is hash-based, not a silent skip; corrupt the fixture ladder and verify the apply exits non-zero without appending any version row.
  EVIDENCE:             apply stdout (both runs), mission_template_versions row count + latestVersion/latestDefinitionHash query, lane output

AC-2: Every belief_scores row is stamped non-null with pre-migration rows backfilled to contract_version=1 and a cycle still executes after migration. [PRIMARY]
  GIVEN: Migration 0045 landed and applied to the test database via the canonical runner `./bin/holo db:migrate`, pre-migration belief_scores rows, and one executed sprint-03 mission cycle.
  WHEN:  Query the belief_scores version stamps and run the score-history lane.
  THEN:  every row carries non-null weight_version, domain_tier_version, and contract_version; every pre-migration row carries contract_version=1 (backfill); a mission cycle still executes after the migration with 0 dropped rows

  FLOW:                  FLOW-FULCRUM-SCORE-HISTORY-PRESERVED (task-scope; this AC is its primary owner)
  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real holocron_nonprod Postgres + real migration runner
  SURFACE_POLICY:       .spec/e2e-policy/fulcrum-surface.json
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/score-history.test.ts
  TEST_FUNCTION:        FLOW-FULCRUM-SCORE-HISTORY-PRESERVED
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"
  NEGATIVE_CONTROL:     Run the stamp query against a database where 0045 has not been applied and verify the `column "contract_version" does not exist` error rather than a fabricated pass.
  EVIDENCE:             stamp query output, pre-migration backfill count, post-migration cycle run output, lane output

AC-3: The six-lane red-first substrate exists with bound selectors and lock-format evidence.
  GIVEN: HEAD 10e2f7f0 state where `./bin/holo fulcrum:mission-apply|tier-add|reassay|rescore` do not exist and belief_scores has no contract_version column, plus the verified integration project glob `packages/platform/tests/integration/**`.
  WHEN:  Author the six lane tests red-first, run each of the six run_cmds (one file + flow id each), and read the captured e2e-evidence artifacts.
  THEN:  all 6 files are collected by the integration project (no `no test files found`); each lane fails for the missing behavior (unknown fulcrum:* command, missing contract_version column) rather than environment setup; 5 `.red` and 5 `.log` artifacts exist under the sprint-03 e2e-evidence directory in the sprint-02 lock format

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real holocron_nonprod Postgres + real filesystem/git boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/tier-reassay.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t "FLOW-FULCRUM-TIER-ADD-REASSAY"
  NEGATIVE_CONTROL:     Mistype one lane's flow id in its -t selector and verify vitest reports zero matching tests for that file; run any lane with PLATFORM_IT unset and verify it does not fabricate a green run.
  EVIDENCE:             five .red artifacts, five .log artifacts, vitest output per lane

AC-4: The fixture triple fixes the committed count and version-advance literals, and the tier-add operator path is exercised.
  GIVEN: The committed fixtures (sleep-discipline v1 two-domain ladder omitting plos.org; v2 = v1 + exactly one plos.org tier row; v3 = v2 + exactly one evidence-component weight change; zone2-training v1), real holocron_nonprod Postgres, and the landed sprint-03 CLI surface (FUL-PLAT-021).
  WHEN:  Apply v1, v2, v3 in sequence via `./bin/holo fulcrum:mission-apply`; run `./bin/holo fulcrum:reassay sleep-discipline` after v2 and `./bin/holo fulcrum:rescore sleep-discipline` after v3; drive `fulcrum:tier-add` once as the single-domain operator path inside the tier-reassay lane.
  THEN:  applies print `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`, then `contract_version=2 weight_version=1 domain_tier_version=2`, then `contract_version=3 weight_version=2 domain_tier_version=2`; reassay prints `reassayed=1 admitted=1`; rescore prints `rescored=1 inference_calls=0` with the fleet-call counter asserting zero inference calls

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real holocron_nonprod Postgres + real fleet-call counter seam
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t "FLOW-FULCRUM-CONTRACT-EDIT-RESCORE"
  NEGATIVE_CONTROL:     Point the re-assay run at the v1 ladder (plos.org still omitted) and verify `reassayed=0 admitted=0`; apply v2 twice and verify the second apply does not advance domain_tier_version past 2.
  EVIDENCE:             apply/reassay/rescore stdout, belief_scores version-stamp query, tier-add stdout

AC-5: The second-mission human-gate runner proves zero engine changes between two committed instantiations.
  GIVEN: Both fixture missions and a clean git tree over the engine scope packages/platform/src/fulcrum/, packages/platform/src/mission/, and packages/platform/src/cli/holo.ts.
  WHEN:  Run `./bin/fulcrum-second-mission-gate.sh` (and the second-mission lane, which asserts the same invariant in CI).
  THEN:  the script applies both missions, runs `holo fulcrum '<goal>'` under each, both commit, and it prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`; the script contains no ssh/networksetup/ifconfig/launchctl actions — local CLI + git only

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real holocron_nonprod Postgres + real git boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/second-mission.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/second-mission.test.ts -t "FLOW-FULCRUM-SECOND-MISSION"
  NEGATIVE_CONTROL:     Introduce an uncommitted one-line engine edit under packages/platform/src/fulcrum/ between the two applies and verify the script reports a non-zero engine_diff_files count and exits non-zero; revert the edit afterwards.
  EVIDENCE:             gate script stdout, `git diff --name-only` output over the engine scope, second-mission lane output

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/tests/integration/sprint-03/mission-contract.test.ts
- packages/platform/tests/integration/sprint-03/tier-reassay.test.ts
- packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts
- packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts
- packages/platform/tests/integration/sprint-03/second-mission.test.ts
- packages/platform/tests/integration/sprint-03/score-history.test.ts
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1/contract.json
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v2/contract.json
- packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v3/contract.json
- packages/platform/tests/integration/sprint-03/fixtures/zone2-training/v1/contract.json
- bin/fulcrum-second-mission-gate.sh
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-MISSION-CONTRACT-APPLY.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-MISSION-CONTRACT-APPLY.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-TIER-ADD-REASSAY.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-TIER-ADD-REASSAY.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-CONTRACT-EDIT-RESCORE.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-CONTRACT-EDIT-RESCORE.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-RECONSIDER-BRIEF.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-RECONSIDER-BRIEF.red
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SECOND-MISSION.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SECOND-MISSION.red

writeProhibited:
- packages/platform/src/db/schema/**
- packages/platform/src/db/migrations/**
- packages/platform/src/fulcrum/**
- packages/platform/src/cli/**
- packages/mobile/**
- packages/web/**
- engine/CLI/schema edits made directly to turn a red lane green (route to FUL-PLAT-017..021 instead)
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Write one failing real-boundary test per flow before any implementation-dependent green run; capture RED at HEAD immediately (commands missing, column missing).
- Fixtures encode contract inputs only; every literal count is produced by the real platform against real Postgres.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Keep the gate script local: CLI + git only, no ssh, no launchctl, no network actions.

⚠️ Ask First:
- Add any lane outside packages/platform/tests/integration/sprint-03/ or any evidence path outside the sprint-03 e2e-evidence directory.
- Fix engine/CLI/schema behavior directly instead of routing the failure to FUL-PLAT-017..021.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. .spec/prds/fulcrum/README.md
2. .spec/prds/fulcrum/ROADMAP.md
3. .spec/prds/fulcrum/06-uc-led.md
4. .spec/prds/fulcrum/07-uc-gate.md
5. .spec/prds/fulcrum/08-capability-chains.md
6. .spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/human-flows.json
7. packages/platform/tests/integration/fulcrum-daily-brief.test.ts
8. packages/platform/tests/integration/fulcrum-mission-contract.test.ts

--------------------------------------------------------------------------------
EVIDENCE GATES
--------------------------------------------------------------------------------

1. RED evidence: all six lanes fail at HEAD for the missing behavior (missing fulcrum:* commands, missing contract_version column), not environment setup; captured in the five .red artifacts.
2. GREEN evidence: all six lanes pass against the real dependency after FUL-PLAT-021 lands.
3. Root typecheck: `pnpm typecheck`.
4. Root unit gate: `pnpm test:unit`.
5. Boundary gate: `pnpm fallow:boundaries`.
6. Scope gate: `git diff --name-only` lists only writeAllowed paths.
7. Stub scan: fixtures and tests contain no expected-output strings, fake counts, placeholder transport, runtime skip, or TODO deferral.
```

<!-- REQUIREMENT-CONTRACT v1
-->
<!--
{
  "version": "1",
  "task_id": "FUL-INFRA-010",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "sprint-03_fixture_missions": {
      "description": "Committed fixture contracts under packages/platform/tests/integration/sprint-03/fixtures/: sleep-discipline v1 (two-domain ladder omitting plos.org), v2 (v1 + exactly one plos.org tier row), v3 (v2 + exactly one evidence-component weight change), and zone2-training v1 for the second mission; plus lane-seeded ledger rows on real holocron_nonprod Postgres.",
      "seed_method": "cli",
      "records": [
        "2 laddered domains in sleep-discipline v1 (plos.org omitted)",
        "1 plos.org evidence item (unclassified under v1)",
        "1 tier row added in v2",
        "1 evidence-component weight changed in v3",
        "1 retired candidate sleep-window-cortisol-01 seeded for the reconsider set",
        "1 second mission zone2-training v1"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-MISSION-CONTRACT-APPLY",
      "test_file": "packages/platform/tests/integration/sprint-03/mission-contract.test.ts",
      "test_function": "FLOW-FULCRUM-MISSION-CONTRACT-APPLY",
      "test_tier": "integration",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "description": "GIVEN The committed sleep-discipline v1 fixture, real holocron_nonprod Postgres, and the landed sprint-03 CLI surface. WHEN Run the v1 mission-apply, re-run the identical apply, and run the mission-contract lane. THEN The v1 apply appends exactly the version-1 rows and a same-hash re-apply is a no-op.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-010-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real holocron_nonprod Postgres, and real filesystem boundary",
        "negative_control": {
          "would_fail_if": [
            "Apply a one-byte-modified copy of v1 (different definition hash) and no NEW version row appends \u2014 the no-op would be a silent skip, not hash-based.",
            "Corrupt the fixture ladder and the apply still exits 0 while appending a version row.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "sprint-03_fixture_missions",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:mission-apply packages/platform/tests/integration/sprint-03/fixtures/sleep-discipline/v1`, re-run the identical apply, and query mission_template_versions.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured stdout proves: `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1`",
                "1 captured query proves: exactly 1 mission_template_versions version-1 row for templateKey sleep-discipline with weight_version=1 and domain_tier_version=1 published",
                "1 captured pair proves: the identical re-apply appends 0 new version rows and leaves latestVersion/latestDefinitionHash unchanged"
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
      "primary": true,
      "flow_ref": "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED",
      "test_file": "packages/platform/tests/integration/sprint-03/score-history.test.ts",
      "test_function": "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED",
      "test_tier": "integration",
      "surface_policy": ".spec/e2e-policy/fulcrum-surface.json",
      "description": "GIVEN Migration 0045 applied via the canonical runner, pre-migration belief_scores rows, and one executed sprint-03 mission cycle. WHEN Query the belief_scores version stamps and run the score-history lane. THEN Every belief_scores row is stamped non-null with pre-migration rows backfilled to contract_version=1 and a cycle still executes after migration.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-010-AC-2",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real holocron_nonprod Postgres, and the real ordinal-gated migration runner",
        "negative_control": {
          "would_fail_if": [
            "Run the stamp query against a database where 0045 has not been applied and it returns anything other than the `column \"contract_version\" does not exist` error.",
            "Any pre-migration row carries a contract_version other than 1 or any row carries a null stamp.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "sprint-03_fixture_missions",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "After migration 0045 is applied via `./bin/holo db:migrate` and one mission cycle executes, query the belief_scores version stamps.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured query proves: every belief_scores row has non-null weight_version, domain_tier_version, and contract_version",
                "1 captured query proves: every pre-migration row carries contract_version=1",
                "1 captured run proves: a mission cycle still executes after the migration with 0 dropped rows"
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
      "description": "GIVEN HEAD 10e2f7f0 state where the four fulcrum:* commands do not exist and belief_scores has no contract_version column, plus the verified integration project glob. WHEN Author the six lane tests red-first, run each of the six run_cmds, and read the captured e2e-evidence artifacts. THEN The six-lane red-first substrate exists with bound selectors and lock-format evidence.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-010-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real holocron_nonprod Postgres, and real filesystem/git boundary",
        "negative_control": {
          "would_fail_if": [
            "Mistype one lane's flow id in its -t selector and vitest reports zero matching tests for that file.",
            "Run any lane with PLATFORM_IT unset and it fabricates a green run instead of skipping or failing.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "sprint-03_fixture_missions",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Author the six lane tests red-first and run each of the six run_cmds, each selecting exactly one file + flow id.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured run proves: 6 lane files are collected by the integration project glob with 0 uncollected",
                "1 captured run proves: 6 run_cmds each select exactly one file + flow id via -t",
                "1 captured listing proves: 5 .red and 5 .log artifacts exist under .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/"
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
      "description": "GIVEN The committed fixtures, real holocron_nonprod Postgres, and the landed sprint-03 CLI surface. WHEN Apply v1, v2, v3 in sequence; run reassay after v2 and rescore after v3; drive tier-add once inside the tier-reassay lane. THEN The fixture triple fixes the committed count and version-advance literals and the tier-add operator path is exercised.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-010-AC-4",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real holocron_nonprod Postgres, and real fleet-call counter seam",
        "negative_control": {
          "would_fail_if": [
            "Point the re-assay run at the v1 ladder (plos.org still omitted) and it must print `reassayed=0 admitted=0`.",
            "Apply v2 twice; the second apply must not advance domain_tier_version past 2.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "sprint-03_fixture_missions",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Apply fixtures v1, v2, v3 in sequence; run fulcrum:reassay after v2 and fulcrum:rescore after v3; drive fulcrum:tier-add once inside the tier-reassay lane.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured stdout proves: `mission=sleep-discipline contract_version=1 weight_version=1 domain_tier_version=1` then `contract_version=2 weight_version=1 domain_tier_version=2` then `contract_version=3 weight_version=2 domain_tier_version=2`",
                "1 captured stdout proves: `reassayed=1 admitted=1`",
                "1 captured stdout proves: `rescored=1 inference_calls=0` with the fleet-call counter at zero",
                "1 captured stdout proves: the single-domain `fulcrum:tier-add` path appends a new domain_tier_versions row and prints `domain_tier_version=<n> domain=<dom> tier=<t>`"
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
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN Both fixture missions and a clean git tree over the engine scope. WHEN Run ./bin/fulcrum-second-mission-gate.sh and the second-mission lane. THEN The runner proves zero engine changes between two committed instantiations.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/second-mission.test.ts -t \"FLOW-FULCRUM-SECOND-MISSION\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-010-AC-5",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real holocron_nonprod Postgres, and real git boundary",
        "negative_control": {
          "would_fail_if": [
            "Introduce an uncommitted one-line engine edit under packages/platform/src/fulcrum/ between the two applies; the script must report non-zero engine_diff_files and exit non-zero.",
            "The gate script invokes ssh, networksetup, ifconfig, or launchctl anywhere in its body.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "sprint-03_fixture_missions",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/fulcrum-second-mission-gate.sh` which applies sleep-discipline and zone2-training, runs `holo fulcrum '<goal>'` under each, and diffs the engine scope between the two instantiations.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/second-mission.test.ts -t \"FLOW-FULCRUM-SECOND-MISSION\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured run proves: the script prints `T-GATE-003: PASS engine_diff_files=0 missions_committed=2`",
                "1 captured diff proves: 0 changed files under packages/platform/src/fulcrum/, packages/platform/src/mission/, and packages/platform/src/cli/holo.ts between the two instantiations",
                "1 captured scan proves: the gate script contains 0 ssh/networksetup/ifconfig/launchctl invocations"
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
      "description": "The v1 apply version-1 append plus same-hash no-op is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/mission-contract.test.ts -t \"FLOW-FULCRUM-MISSION-CONTRACT-APPLY\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Non-null stamps with contract_version=1 backfill and a post-migration cycle are proven through the real boundary and fail under the negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "The six-lane red-first substrate with bound selectors and lock-format evidence is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/tier-reassay.test.ts -t \"FLOW-FULCRUM-TIER-ADD-REASSAY\"",
      "maps_to_ac": "AC-3"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "primary": false,
      "description": "The fixture-fixed count and version-advance literals plus the tier-add operator path are proven through the real boundary and fail under the negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/contract-edit-rescore.test.ts -t \"FLOW-FULCRUM-CONTRACT-EDIT-RESCORE\"",
      "maps_to_ac": "AC-4"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "primary": false,
      "description": "The second-mission engine-diff-empty invariant is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/second-mission.test.ts -t \"FLOW-FULCRUM-SECOND-MISSION\"",
      "maps_to_ac": "AC-5"
    }
  ]
}
-->
</details>

---
