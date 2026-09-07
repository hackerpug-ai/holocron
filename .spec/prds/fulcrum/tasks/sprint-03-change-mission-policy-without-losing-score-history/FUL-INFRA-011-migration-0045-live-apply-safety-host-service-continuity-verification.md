---
# FUL-INFRA-011 — Migration 0045 live-apply safety + host service continuity verification
> Status: ✅ Completed
> Commit: 79d52b004b88236c4c723d1499a62d99c4965811

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** D
> **Assignee:** devops-engineer · **Reviewer:** mastra-reviewer
> **Priority:** P1 · **Points:** 2 · **Type:** TASK
> **Proposed by:** devops-engineer
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Apply migration `0045_belief_scores_contract_version.sql` to holocron_nonprod through the canonical runner `./bin/holo db:migrate`, prove the backfill equality invariant with psql, kickstart-restart the local holocron-mastra launchd service, and prove the brief/lease substrate survived — recording everything in `MIGRATION-0045-SAFETY.log` plus the `FLOW-FULCRUM-SCORE-HISTORY-PRESERVED.red` proof.

## Why

Append-only score history is only trustworthy if the contract-version stamp lands on real Postgres without dropping or mutating a single historical row, and if the host services come back healthy after a standard local restart.

## How to verify

Primary acceptance criterion **AC-1** runs the live sequence against real services:

```bash
set -a; source .env; set +a
./bin/holo db:migrate
psql "$DATABASE_URL" -tAc 'select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null);'
```

AC-2 then verifies service continuity:

```bash
launchctl kickstart -k gui/$(id -u)/holocron-mastra
./bin/holo fulcrum:brief sleep-discipline
```

The lane backing this task's flow also runs:

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/MIGRATION-0045-SAFETY.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SCORE-HISTORY-PRESERVED.red

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-INFRA-011 - Migration 0045 live-apply safety + host service continuity verification
================================================================================

TASK_TYPE:  TASK
STATUS:     Backlog
PRIORITY:   P1
POINTS:     2
AGENT:      implementer=devops-engineer | reviewer=mastra-reviewer
SPRINT:     sprint-03-change-mission-policy-without-losing-score-history (wave D)
PROPOSED_BY:devops-engineer
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/tests/integration/sprint-03/score-history.test.ts

PROGRESS: 0/2 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

Migration 0045 applied to holocron_nonprod via ./bin/holo db:migrate with the psql backfill equality printing `t` and unchanged row counts, followed by a local-only launchd restart of holocron-mastra after which the sleep-discipline brief regenerates containing `Movers` and the sprint-02 fulcrum:cycle lease substrate still functions — all captured in MIGRATION-0045-SAFETY.log.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST apply through the canonical runner `./bin/holo db:migrate` (the cli/holo.ts db:migrate case backed by the ordinal-gated Drizzle journal runner in packages/platform/src/db/migrate.ts) — never hand-run SQL against the database.
- MUST run against holocron_nonprod only (DATABASE_URL loaded via `set -a; source .env; set +a`); never touch the operator's live restore tuple.
- Restart is local-only `launchctl kickstart -k gui/$(id -u)/holocron-mastra`; NEVER ssh, NEVER change Wi-Fi/interfaces/network settings (network continuity is non-negotiable).
- NEVER stub, mock, or hardcode the equality result `t` or the restart evidence.
- STRICTLY write only the two declared evidence artifacts; the migration itself is FUL-PLAT-017's, the lane test file is FUL-INFRA-010's (consumed read-only).

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): `./bin/holo db:migrate` advances the Drizzle journal to 0045 on holocron_nonprod; the psql equality query prints `t`; the pre- and post-apply row counts are equal.
- [ ] AC-2: `launchctl kickstart -k gui/$(id -u)/holocron-mastra` exits 0 and `./bin/holo fulcrum:brief sleep-discipline` writes a fresh brief containing `Movers`, with the fulcrum:cycle lease substrate intact and zero network changes.
- [ ] Captured RED (pre-0045 `column "contract_version" does not exist` psql error) then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Prove migration 0045 is append-only safe on live Postgres and that host service continuity survives a standard local restart."
- **backfill_invariant:** count(belief_scores) = count(belief_scores where contract_version is not null) after 0045 — every historical row interpretable, none dropped
- **restart_model:** local-only launchctl kickstart of holocron-mastra; health proven by brief regeneration (`brief written: .holocron/fulcrum/briefs/` plus a `Movers` section) and the sprint-02 fulcrum:cycle lease still functioning

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------

depends_on: FUL-PLAT-017, FUL-PLAT-021
blocks: none (terminal wave D; FUL-INFRA-010 runs in parallel on disjoint paths)
touches_capabilities: CAP-EVIDENCE-01
prd_requirements: UC-LED-06, T-LED-023, T-LED-026

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: Migration 0045 lands on holocron_nonprod with backfill equality and zero row loss. [PRIMARY]
  GIVEN: FUL-PLAT-017's landed 0045_belief_scores_contract_version.sql, holocron_nonprod reachable with N pre-migration belief_scores rows (all weighted/domain-tier stamped, none contract-stamped), and DATABASE_URL loaded from .env.
  WHEN:  Record `select count(*) from belief_scores` before; run `./bin/holo db:migrate`; run `psql "$DATABASE_URL" -tAc 'select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null);'`; record the count after.
  THEN:  db:migrate exits 0 and the ordinal-gated Drizzle journal advances to 0045; the equality query prints `t`; the after-count equals N — no rows dropped, added, or mutated by the migration

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real holocron_nonprod Postgres + real migration runner
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/score-history.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"
  NEGATIVE_CONTROL:     Run the equality query before 0045 is applied — psql errors `column "contract_version" does not exist`, proving the `t` is live-queried, not hardcoded.
  EVIDENCE:             MIGRATION-0045-SAFETY.log (journal output, before/after counts, psql `t`), FLOW-FULCRUM-SCORE-HISTORY-PRESERVED.red

AC-2: A local-only holocron-mastra restart preserves the brief and lease substrate with zero network changes.
  GIVEN: Migration 0045 applied, the sleep-discipline mission applied, holocron-mastra running under the gui launchd domain, and a pre-restart newest brief under .holocron/fulcrum/briefs/.
  WHEN:  Run `launchctl kickstart -k gui/$(id -u)/holocron-mastra`; then run `./bin/holo fulcrum:brief sleep-discipline`.
  THEN:  kickstart exits 0; the brief command prints `brief written: .holocron/fulcrum/briefs/`; the newest brief mtime is after the restart and its Markdown contains `Movers`; the sprint-02 fulcrum:cycle lease substrate still functions; zero ssh/interface/network actions appear in the evidence

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real launchd service + real filesystem boundary
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/score-history.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t "FLOW-FULCRUM-SCORE-HISTORY-PRESERVED"
  NEGATIVE_CONTROL:     Unset DATABASE_URL and rerun the brief command — it must fail closed rather than emit a stubbed `brief written:` line; grep MIGRATION-0045-SAFETY.log for ssh/networksetup/ifconfig and verify zero matches.
  EVIDENCE:             MIGRATION-0045-SAFETY.log (kickstart exit code, brief stdout, brief path + mtime), post-restart brief file

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/MIGRATION-0045-SAFETY.log
- .spec/prds/fulcrum/tasks/sprint-03-change-mission-policy-without-losing-score-history/e2e-evidence/FLOW-FULCRUM-SCORE-HISTORY-PRESERVED.red

writeProhibited:
- packages/platform/src/db/schema/**
- packages/platform/src/db/migrations/**
- packages/platform/src/fulcrum/**
- packages/platform/src/cli/**
- packages/platform/tests/integration/sprint-03/*.test.ts
- any database other than holocron_nonprod (including the operator's live restore tuple)
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Apply only after FUL-PLAT-017 lands 0045; record before/after row counts in MIGRATION-0045-SAFETY.log.
- Restart only via local `launchctl kickstart -k gui/$(id -u)/holocron-mastra`; verify service health before finishing.
- Capture the RED proof at HEAD (pre-0045 column-missing psql error) before running the live apply.

⚠️ Ask First:
- Apply to any database other than holocron_nonprod.
- Use any restart method other than launchctl kickstart (ssh, pkill over the tailnet, service destruction).
- Touch scheduler lease tables or any engine/CLI/schema code directly.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. .spec/prds/fulcrum/09-technical-requirements/03-data-schema.md
2. .spec/prds/fulcrum/08-capability-chains.md
3. packages/platform/src/db/migrate.ts
4. packages/platform/tests/integration/fulcrum-scheduler-lease.test.ts
5. .spec/prds/fulcrum/tasks/sprint-02-wake-to-a-resilient-evidence-brief/human-flows.json

--------------------------------------------------------------------------------
EVIDENCE GATES
--------------------------------------------------------------------------------

1. RED evidence: the pre-0045 psql error `column "contract_version" does not exist` captured in FLOW-FULCRUM-SCORE-HISTORY-PRESERVED.red.
2. GREEN evidence: the equality `t`, unchanged row counts, and restart-continuity outputs captured in MIGRATION-0045-SAFETY.log.
3. Root typecheck: `pnpm typecheck`.
4. Root unit gate: `pnpm test:unit`.
5. Boundary gate: `pnpm fallow:boundaries`.
6. Scope gate: `git diff --name-only` lists only the two writeAllowed evidence artifacts.
7. Stub scan: no hardcoded `t`, no fabricated restart evidence, no placeholder or TODO deferral.
```

<!-- REQUIREMENT-CONTRACT v1
-->
<!--
{
  "version": "1",
  "task_id": "FUL-INFRA-011",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "migration_continuity_inputs": {
      "description": "Real holocron_nonprod Postgres with pre-migration belief_scores rows (weighted and domain-tier stamped, none contract-stamped), the landed 0045_belief_scores_contract_version.sql from FUL-PLAT-017, the applied sleep-discipline mission, and the host launchd holocron-mastra service.",
      "seed_method": "migration_fixture",
      "records": [
        "N pre-migration belief_scores rows (count recorded before apply)",
        "1 landed migration 0045_belief_scores_contract_version.sql",
        "1 applied sleep-discipline mission",
        "1 running holocron-mastra launchd service in the gui domain"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN FUL-PLAT-017's landed 0045_belief_scores_contract_version.sql, holocron_nonprod reachable with N pre-migration belief_scores rows, and DATABASE_URL loaded from .env. WHEN Record the count before, run ./bin/holo db:migrate, run the psql equality query, record the count after. THEN Migration 0045 lands on holocron_nonprod with backfill equality and zero row loss.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-011-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real holocron_nonprod Postgres, and the real ordinal-gated migration runner",
        "negative_control": {
          "would_fail_if": [
            "Run the equality query before 0045 is applied and psql errors `column \"contract_version\" does not exist`, proving the `t` is live-queried.",
            "The migration drops, adds, or mutates any belief_scores row so the after-count differs from N.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "migration_continuity_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "After `set -a; source .env; set +a`, record the pre-apply count, run `./bin/holo db:migrate`, then run `psql \"$DATABASE_URL\" -tAc 'select (select count(*) from belief_scores) = (select count(*) from belief_scores where contract_version is not null);'` and record the post-apply count.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured run proves: `./bin/holo db:migrate` exits 0 and the Drizzle journal advances to 0045",
                "1 captured query proves: the psql equality output is `t`",
                "1 captured pair proves: the post-apply belief_scores count equals the pre-apply count N"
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
      "description": "GIVEN Migration 0045 applied, the sleep-discipline mission applied, holocron-mastra running under the gui launchd domain, and a pre-restart newest brief. WHEN Run launchctl kickstart -k gui/$(id -u)/holocron-mastra then ./bin/holo fulcrum:brief sleep-discipline. THEN A local-only restart preserves the brief and lease substrate with zero network changes.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-INFRA-011-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real launchd holocron-mastra service, and real filesystem boundary",
        "negative_control": {
          "would_fail_if": [
            "Unset DATABASE_URL and rerun the brief command; it must fail closed rather than emit a stubbed `brief written:` line.",
            "Grep MIGRATION-0045-SAFETY.log for ssh/networksetup/ifconfig and find any match.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "migration_continuity_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `launchctl kickstart -k gui/$(id -u)/holocron-mastra` (local restart only), then run `./bin/holo fulcrum:brief sleep-discipline` and open the newest file under .holocron/fulcrum/briefs/.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured run proves: `launchctl kickstart -k gui/$(id -u)/holocron-mastra` exits 0",
                "1 captured stdout proves: the brief command prints `brief written: .holocron/fulcrum/briefs/`",
                "1 captured file proves: the newest brief mtime is after the restart and its Markdown contains `Movers`",
                "1 captured log proves: 0 ssh/networksetup/ifconfig actions and a functioning sprint-02 fulcrum:cycle lease substrate"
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
      "description": "Migration 0045 backfill equality with zero row loss is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "Local-only restart continuity with brief regeneration and intact lease substrate is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/score-history.test.ts -t \"FLOW-FULCRUM-SCORE-HISTORY-PRESERVED\"",
      "maps_to_ac": "AC-2"
    }
  ]
}
-->
</details>

---
