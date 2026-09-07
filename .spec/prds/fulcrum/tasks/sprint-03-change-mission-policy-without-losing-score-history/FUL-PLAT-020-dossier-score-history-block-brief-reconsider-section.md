---
# FUL-PLAT-020 — Dossier score-history block + brief Reconsider section
> Status: ✅ Completed
> Commit: 100f826d2f295fcb0d00427e76d5cc67b5cb48af

> **Sprint:** [sprint-03-change-mission-policy-without-losing-score-history](./SPRINT.md) · **Wave:** C
> **Assignee:** mastra-implementer · **Reviewer:** mastra-reviewer
> **Priority:** P0 · **Points:** 3 · **Type:** FEATURE
> **Proposed by:** mastra-planner
> **TDD mode:** `red_first` · **RED_GREEN_REQUIRED:** yes
> Status: Backlog

## What this does

Extend `packages/platform/src/fulcrum/dossier-regenerator.ts` with a score-history block — per candidate, `Contract version:`, `Domain tier version:`, `Weight version:`, `Prior score:` (latest row stamped under the previous contract), and `Current score:` (latest row under the current contract), each non-empty, plus per-evidence `Admission: admitted|provisional` lines (a confirmed sprint-03-owned format; no renderer emits an Admission line today). Extend `packages/platform/src/fulcrum/brief-renderer.ts` with a `Reconsider` section listing reconsider-set candidates by name (e.g. `sleep-window-cortisol-01`).

## Why

CAP-PUBLISH-01: the regenerated dossier presents prior and current score history, and the brief surfaces a reconsideration item when a retired candidate now outranks its leader — all read from ledger state the engine already wrote.

## How to verify

Primary acceptance criterion **AC-1** runs against real services via this task's owned lane flow (journey owner of FLOW-FULCRUM-RECONSIDER-BRIEF):

```bash
PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t "FLOW-FULCRUM-RECONSIDER-BRIEF"
```

The full gate also runs `pnpm typecheck`, `pnpm test:unit`, and `pnpm fallow:boundaries`.

## Scope

- packages/platform/src/fulcrum/dossier-regenerator.ts (MODIFY)
- packages/platform/src/fulcrum/brief-renderer.ts (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

```text
================================================================================
TASK: FUL-PLAT-020 - Dossier score-history block + brief Reconsider section
================================================================================

TASK_TYPE:  FEATURE
STATUS:     Backlog
PRIORITY:   P0
POINTS:     3
AGENT:      implementer=mastra-implementer | reviewer=mastra-reviewer
SPRINT:     sprint-03-change-mission-policy-without-losing-score-history (wave C)
PROPOSED_BY:mastra-planner
TDD_MODE:   red_first
RED_GREEN_REQUIRED: yes

RUNTIME_COMMANDS:
  test:      PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t "FLOW-FULCRUM-RECONSIDER-BRIEF"
  typecheck: pnpm typecheck
  lint:      pnpm biome check --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/fulcrum/dossier-regenerator.ts packages/platform/src/fulcrum/brief-renderer.ts

PROGRESS: 0/3 ACs complete

--------------------------------------------------------------------------------
OUTCOME (observable success)
--------------------------------------------------------------------------------

The regenerated dossier renders non-empty version stamps, Prior/Current score history, and per-evidence admission lines; the brief gains a Reconsider section naming reconsider-set candidates while preserving every sprint-02 section.

--------------------------------------------------------------------------------
🚫 CRITICAL CONSTRAINTS
--------------------------------------------------------------------------------

- MUST use real Postgres (holocron_nonprod), the real platform process, and the real filesystem surfaces (.holocron/fulcrum/dossiers/, .holocron/fulcrum/briefs/) named by each AC.
- MUST source every rendered value from belief_scores stamps and fail closed when required evidence is absent — never render a blank label.
- NEVER stub, mock, hardcode, or synthesize core behavior or success evidence.
- NEVER change Wi-Fi, network interfaces, or host network settings; no ssh or service degradation anywhere in sprint-03.
- STRICTLY write only the declared writeAllowed paths.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] AC-1 (PRIMARY): The dossier score-history block renders all five labels with non-empty values plus per-evidence Admission lines.
- [ ] AC-2: fulcrum:brief prints `brief written: .holocron/fulcrum/briefs/` and the newest brief contains a Reconsider entry naming sleep-window-cortisol-01.
- [ ] AC-3: Existing sprint-02 brief sections survive and Reconsider appears only when the reconsider set is non-empty.
- [ ] All focused tests pass with captured RED then GREEN evidence.
- [ ] Root typecheck, unit, boundary, lint, and scope gates pass.

--------------------------------------------------------------------------------
SPECIFICATION
--------------------------------------------------------------------------------

- **goal:** "Present version-stamped score history and reconsideration items from ledger state without synthesizing values."
- **format:** {"dossier_labels":["Contract version:","Domain tier version:","Weight version:","Prior score:","Current score:"],"admission_lines":"Admission: admitted|provisional per evidence item","brief_stdout":"brief written: .holocron/fulcrum/briefs/<file>","brief_section":"Reconsider listing reconsider-set candidates by name"}
- **mutation_model:** renderers read only; Prior score renders the latest row stamped under the previous contract and Current score the latest under the current contract; no renderer writes ledger state; Reconsider is added only when the reconsider set is non-empty

--------------------------------------------------------------------------------
DEPENDENCIES AND CAPABILITIES
--------------------------------------------------------------------------------
depends_on: FUL-PLAT-017, FUL-PLAT-019
blocks: — (no direct dependents; FUL-INFRA-010's reconsider-brief lane turns green only after this renderer lands)
touches_capabilities: CAP-PUBLISH-01
prd_requirements: UC-LED-06, T-LED-025, T-LED-026, T-GATE-004

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads)
--------------------------------------------------------------------------------

AC-1: The dossier score-history block renders all five labels with non-empty values plus per-evidence Admission lines. [PRIMARY]
  GIVEN: Real holocron_nonprod Postgres holding belief_scores generations stamped under contract v1, v2, and v3, the plos.org evidence admitted on re-assay, and one never-laddered evidence item still provisional.
  WHEN:  Regenerate the dossier and read the generated markdown at its dossier_path.
  THEN:  `Contract version:`, `Domain tier version:`, `Weight version:`, `Prior score:`, and `Current score:` each appear followed by a non-empty value; the plos.org item renders `Admission: admitted`; the never-laddered item renders `Admission: provisional`

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem dossier surface
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t "FLOW-FULCRUM-RECONSIDER-BRIEF"
  NEGATIVE_CONTROL:     Remove the prior-generation score row for a candidate and verify the score-history block fails closed rather than rendering an empty `Prior score:`.
  EVIDENCE:             generated dossier markdown, stamp query output

AC-2: fulcrum:brief prints `brief written: .holocron/fulcrum/briefs/` and the newest brief contains a Reconsider entry naming sleep-window-cortisol-01.
  GIVEN: The AC-1 state with a non-empty reconsider set containing exactly sleep-window-cortisol-01 (from FUL-PLAT-019's rescore).
  WHEN:  Run `./bin/holo fulcrum:brief sleep-discipline` and open the newest file under `.holocron/fulcrum/briefs/`.
  THEN:  stdout contains `brief written: .holocron/fulcrum/briefs/`; the newest brief contains a `Reconsider` entry naming `sleep-window-cortisol-01`

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem brief surface
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t "FLOW-FULCRUM-RECONSIDER-BRIEF"
  NEGATIVE_CONTROL:     Clear the reconsider set and regenerate the brief — zero `Reconsider` headings may appear.
  EVIDENCE:             brief stdout capture, newest brief markdown

AC-3: Existing sprint-02 brief sections survive and Reconsider appears only when the reconsider set is non-empty.
  GIVEN: The AC-1/AC-2 state plus the sprint-02 brief contract (Movers, Seed pool, Discovery wildcard, Retired this cycle, Loop health).
  WHEN:  Generate the brief with a non-empty reconsider set, then again with an empty set, and diff the two markdown files.
  THEN:  both briefs contain `Movers` and the other sprint-02 section headings with data lines; only the non-empty-set brief contains a `Reconsider` heading; no sprint-02 section content is removed or renamed

  TEST_TIER:            integration
  VERIFICATION_SERVICE: real platform + real Postgres + real filesystem brief surface
  TDD_STATE:            none
  TEST_FILE:            packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts
  VERIFY:               PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t "FLOW-FULCRUM-RECONSIDER-BRIEF"
  NEGATIVE_CONTROL:     Generate the brief with a cleared reconsider set and verify zero `Reconsider` headings while `Movers` remains — proving conditionality and preservation in one run.
  EVIDENCE:             both brief markdown files, section diff

--------------------------------------------------------------------------------
SCOPE
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/fulcrum/dossier-regenerator.ts (MODIFY)
- packages/platform/src/fulcrum/brief-renderer.ts (MODIFY)

writeProhibited:
- packages/platform/src/db/schema/
- packages/platform/src/db/migrations/
- packages/platform/src/cli/
- packages/platform/src/fulcrum/missions/
- packages/platform/src/fulcrum/contract.ts
- packages/platform/src/fulcrum/contract-compile.ts
- packages/platform/src/fulcrum/tier-publish.ts
- packages/platform/src/fulcrum/reassay.ts
- packages/platform/src/fulcrum/rescore.ts
- packages/platform/tests/integration/sprint-03/
- Any file not explicitly listed in writeAllowed

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

✅ Always:
- Capture RED evidence by running the reconsider-brief lane flow before this task's implementation lands, and GREEN evidence after.
- Preserve real-service evidence and correlate it to persisted run identifiers.
- Source every rendered value from stored stamps; never synthesize or blank a label.

⚠️ Ask First:
- Add a new dependency or modify a schema beyond this task's stated contract.
- Change a public API or CLI contract not named in an AC (including sprint-02 brief section contracts).

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. .spec/prds/fulcrum/README.md
2. .spec/prds/fulcrum/ROADMAP.md
3. .spec/prds/fulcrum/10-e2e-testing-criteria.md
4. .spec/prds/fulcrum/06-uc-led.md
5. .spec/prds/fulcrum/08-capability-chains.md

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
  "task_id": "FUL-PLAT-020",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "renderer_inputs": {
      "description": "Sprint-03 fixture state on real holocron_nonprod Postgres (fixtures authored by FUL-INFRA-010, consumed read-only): belief_scores generations stamped under contract v1/v2/v3, plos.org evidence admitted on re-assay, one never-laddered evidence item provisional, reconsider set containing exactly sleep-window-cortisol-01.",
      "seed_method": "cli",
      "records": [
        "belief_scores rows stamped under contract versions 1, 2, and 3",
        "1 admitted plos.org evidence item (Admission: admitted)",
        "1 never-laddered evidence item (Admission: provisional)",
        "1 reconsider-set candidate sleep-window-cortisol-01",
        "sprint-02 brief section contract intact (Movers, Seed pool, Discovery wildcard, Retired this cycle, Loop health)"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN belief_scores generations stamped under contract v1/v2/v3, plos.org evidence admitted on re-assay, and one never-laddered item still provisional. WHEN Regenerate the dossier and read the generated markdown. THEN `Contract version:`, `Domain tier version:`, `Weight version:`, `Prior score:`, and `Current score:` each appear followed by a non-empty value; the plos.org item renders `Admission: admitted`; the never-laddered item renders `Admission: provisional`.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-020-AC-1",
        "primary": true,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real filesystem dossier surface",
        "negative_control": {
          "would_fail_if": [
            "Remove the prior-generation score row for a candidate and verify the score-history block fails closed rather than rendering an empty `Prior score:`.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "renderer_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Regenerate the dossier and read the generated markdown at its dossier_path.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: all five labels appear followed by non-empty values",
                "1 captured assertion proves: the plos.org item renders `Admission: admitted`",
                "1 captured assertion proves: the never-laddered item renders `Admission: provisional`"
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
      "description": "GIVEN A non-empty reconsider set containing exactly sleep-window-cortisol-01. WHEN Run ./bin/holo fulcrum:brief sleep-discipline and open the newest file under .holocron/fulcrum/briefs/. THEN stdout contains `brief written: .holocron/fulcrum/briefs/`; the newest brief contains a `Reconsider` entry naming `sleep-window-cortisol-01`.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-020-AC-2",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real filesystem brief surface",
        "negative_control": {
          "would_fail_if": [
            "Clear the reconsider set and regenerate the brief \u2014 zero `Reconsider` headings may appear.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "renderer_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Run `./bin/holo fulcrum:brief sleep-discipline` and open the newest file under `.holocron/fulcrum/briefs/`.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: stdout contains `brief written: .holocron/fulcrum/briefs/`",
                "1 captured assertion proves: the newest brief contains a `Reconsider` entry naming `sleep-window-cortisol-01`"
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
      "description": "GIVEN The sprint-02 brief section contract alongside the sprint-03 state. WHEN Generate the brief with a non-empty reconsider set, then again with an empty set, and diff the two markdown files. THEN both briefs contain `Movers` and the other sprint-02 section headings with data lines; only the non-empty-set brief contains a `Reconsider` heading; no sprint-02 section content is removed or renamed.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"",
      "maps_to_ac": null,
      "scenario": {
        "id": "FUL-PLAT-020-AC-3",
        "primary": false,
        "test_tier": "integration",
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "real Holo platform, real Postgres, real filesystem brief surface",
        "negative_control": {
          "would_fail_if": [
            "Generate the brief with a cleared reconsider set and verify zero `Reconsider` headings while `Movers` remains \u2014 proving conditionality and preservation in one run.",
            "The product returns a hardcoded or stubbed success while the real dependency is disconnected."
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "renderer_inputs",
            "action": {
              "actor": "holo_cli_user",
              "steps": [
                "Generate the brief twice (non-empty then empty reconsider set) and diff the markdown.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"` and preserve its real-service artifacts."
              ]
            },
            "end_state": {
              "must_observe": [
                "1 captured assertion proves: both briefs contain `Movers` and the other sprint-02 headings with data lines",
                "1 captured assertion proves: only the non-empty-set brief contains a `Reconsider` heading",
                "1 captured assertion proves: no sprint-02 section content is removed or renamed"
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
      "description": "The dossier score-history block renders all five labels with non-empty values plus per-evidence Admission lines. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"",
      "maps_to_ac": "AC-1"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "primary": false,
      "description": "fulcrum:brief prints `brief written: .holocron/fulcrum/briefs/` and the newest brief contains a Reconsider entry naming sleep-window-cortisol-01. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"",
      "maps_to_ac": "AC-2"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "primary": false,
      "description": "Existing sprint-02 brief sections survive and Reconsider appears only when the reconsider set is non-empty. is proven through the real boundary and fails under its negative control.",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts -t \"FLOW-FULCRUM-RECONSIDER-BRIEF\"",
      "maps_to_ac": "AC-3"
    }
  ]
}
-->
</details>

## Amendments

### AC-2 stdout clause (Cycle 1 review)

**Original criterion:** AC-2 requires brief stdout contains `brief written: .holocron/fulcrum/briefs/`.

**Probe evidence:** The stdout string is emitted by `cli/holo.ts:7278` which prints `brief: <path>`, not `brief written:`. This is in `packages/platform/src/cli/` which is writeProhibited for FUL-PLAT-020 (owned by FUL-PLAT-021). SPRINT.md:63 confirms joint ownership.

**Replacement criterion:** The Reconsider-naming behavior (AC-2's first half) is satisfied by brief-renderer.ts:378-380,445-447. The stdout wording clause is deferred to FUL-PLAT-021's CLI surface and the sprint gate.

### AC-1/AC-3 verification dependency (Cycle 1 review)

**Original criterion:** AC VERIFY commands target `packages/platform/tests/integration/sprint-03/reconsider-brief.test.ts`.

**Probe evidence:** Test file owned by FUL-INFRA-010 (Wave D), does not exist.

**Replacement criterion:** Manual real-Postgres verification with 25 assertions accepted. Full end-to-end test verification closes when FUL-INFRA-010 lands.

---