# DOOR-022 — Record the archive package and its Workers deploy path in the project rules

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: B
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 2 · TYPE: FEATURE · PRIORITY: P1
> Status: ✅ Completed

Commit: 7c5ca0edfa1ba7927a51d1ef6f984e5c4e097afd

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** AGENTS.md lists five packages and its Deploy Policy describes only the device-host pipeline. **Why it matters.** DOOR-018 deploys a Worker and must follow a written procedure, not an improvised one. **Current.** `tests/monorepo-packages-layout.test.ts` pins the five-package map. **Desired.** The map and the policy name the archive Worker, and the test pins them.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: extend tests/monorepo-packages-layout.test.ts in the same commit that edits AGENTS.md: the product-package list gains `archive` and one NEW test whose title starts with `DOOR-022-LAYOUT` asserts the Package map entry and the Workers branch
- MUST: write the Workers branch of the Deploy Policy as: `wrangler deploy` per environment (production, then `--env preview` first), `wrangler versions list` and `wrangler rollback` for rollback, and live verification at the door (`tools/list` with a real key) before reporting done
- NEVER: edit any file under packages/** (write_prohibited)
- NEVER: weaken or delete an existing assertion in the layout test
- NEVER: describe a Workers change as complete before it is deployed and verified live
- STRICTLY: UNIT_TEST_JUSTIFIED does not apply: the proof is integration tier over the real repository files
- STRICTLY: the two write_allowed paths only; the layout test is an existing file and is listed in `supersedes` as a bare path

## SPECIFICATION

**Objective:** Record packages/archive in the AGENTS.md package map and add a Workers branch to the Deploy Policy, with the layout test pinning both.

**Success state:** `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` passes 1 test; AGENTS.md lists `packages/archive` and the Deploy Policy has a Workers branch.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **repo_at_sprint_start** (cli): repository at sprint start: AGENTS.md package map lists five packages, Deploy Policy has only the device-host pipeline, packages/archive exists from DOOR-002
  - AGENTS.md has no packages/archive entry
  - Deploy Policy has no Workers branch

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The package map and the layout test pin packages/archive

**GIVEN** repo_at_sprint_start and DOOR-002 has created packages/archive/package.json
**WHEN** the extended layout test runs with the selector `DOOR-022-LAYOUT`
**THEN** it asserts that packages/archive/package.json exists with name `@holocron/archive`, that the AGENTS.md Package map between `## Package map` and `## Secret index` names `packages/archive` and `holocron-archive`, and that 1 test passes with 0 failing

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `tests/monorepo-packages-layout.test.ts` |
| Test function | `DOOR-022-LAYOUT` |
| Tier | `integration` |
| Verification service | `real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project` |
| Surface policy | `None` |
| Verify | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project
- **negative control** — would fail if:
  - AGENTS.md package map omits packages/archive
  - Deploy Policy has no Workers branch
  - packages/archive/package.json is absent
- **evidence**: stdout (capture required: True)
- **case 1** — start `repo_at_sprint_start` · actor: cli_user
  - step: npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT
  - must_observe: test asserts packages/archive/package.json exists and its name is '@holocron/archive'
  - must_observe: AGENTS.md Package map between '## Package map' and '## Secret index' contains 'packages/archive' and 'holocron-archive'
  - must_observe: AGENTS.md Deploy Policy contains a Workers heading with 'wrangler deploy', 'wrangler versions' and 'rollback'
  - must_observe: 1 test named `DOOR-022-LAYOUT` passes, 0 fail
  - must_not_observe: empty package map entry
  - must_not_observe: packages/archive missing from the package map
  - must_not_observe: a Deploy Policy that describes only the device-host pipeline

</details>

### AC-2 — The Deploy Policy has a Workers branch with commands and live verification

**GIVEN** repo_at_sprint_start
**WHEN** the same test reads the Deploy Policy section
**THEN** it finds a Workers heading, the per-environment `wrangler deploy` commands, the versions and rollback commands, and the live verification at the door

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `tests/monorepo-packages-layout.test.ts` |
| Test function | `DOOR-022-LAYOUT` |
| Tier | `integration` |
| Verification service | `real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project` |
| Surface policy | `None` |
| Verify | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project
- **negative control** — would fail if:
  - the Workers section is an empty heading
  - the test greps only the word Workers and not the commands
  - the assertions are hardcoded true without reading AGENTS.md
- **evidence**: stdout (capture required: True)
- **case 1** — start `repo_at_sprint_start` · actor: cli_user
  - step: `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` reads the Deploy Policy section of AGENTS.md
  - must_observe: a heading containing `Workers` inside the Deploy Policy section
  - must_observe: the commands `wrangler deploy --env preview` and `wrangler deploy` for production
  - must_observe: the commands `wrangler versions list` and `wrangler rollback`
  - must_observe: a sentence requiring live verification at the door with `tools/list`
  - must_not_observe: a Workers branch that is a bare heading with no commands
  - must_not_observe: a Deploy Policy that describes only the device-host pipeline
  - must_not_observe: an empty answer from the service

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The layout test fails before AGENTS.md is edited and passes after. | AC-1 | happy_path | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` |
| TC-2 | The Package map names packages/archive and holocron-archive. | AC-1 | edge_case | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` |
| TC-3 | The Workers branch names deploy, versions, rollback and live verification. | AC-2 | edge_case | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` |
| TC-4 | With packages/archive/package.json absent the test fails naming the path. | AC-1 | error_case | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` |

## READING LIST (canonical pattern first)

- `AGENTS.md` :7-16 - package map table
- `AGENTS.md` :286-326 - Deploy Policy device-host pipeline to mirror for Workers
- `tests/monorepo-packages-layout.test.ts` :12-62 - assertions to extend
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md` :1-96 - stance 9

## GUARDRAILS

**WRITE-ALLOWED**

- AGENTS.md (MODIFY)
- tests/monorepo-packages-layout.test.ts (MODIFY)

**WRITE-PROHIBITED**

- packages/**

**SUPERSEDES**

- tests/monorepo-packages-layout.test.ts

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **provide**: `packages/archive` in the AGENTS.md package map and in the layout test that pins it
- **provide**: a Workers branch in § Deploy Policy: deploy per environment, versions, rollback, live verification at the door
- **consume**: archive package (DOOR-002)
- **boundary_contract**: a Workers change is not done until it is deployed and verified live, the same bar the device pipeline sets

## DESIGN / CODE PATTERN

- RED first: add the DOOR-022-LAYOUT test, run it, capture the failure under .tmp/DOOR-022/cycle-1/red/, then edit AGENTS.md.

**Pattern:** Extend the existing repo-meta test; keep assertions on real file contents.

**Pattern source:** tests/monorepo-packages-layout.test.ts:12-62 (read helper and Package map assertions)

**Anti-pattern:** asserting only that the word Workers appears; editing AGENTS.md without the test in the same commit.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test first, capture RED under `.tmp/DOOR-022/cycle-1/red/`, then edit AGENTS.md until GREEN. Never edit AGENTS.md before the RED log is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1/AC-2 | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` | 1 test passes, 0 fail |
| whole layout file | `npx vitest run --project unit tests/monorepo-packages-layout.test.ts` | all tests in the file pass |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error tests/monorepo-packages-layout.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck:tests` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: cloudflare-workers-planner found both gaps while grounding; the Workers deploy path is its suite's procedure.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-022/cycle-N/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- every assertion reads real AGENTS.md text
- no existing assertion was weakened
- the Workers branch names deploy, versions, rollback and live verification
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-002
- Blocks: DOOR-018

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: door-deploys-follow-written-policy.
- DARK: Project rules and a layout test; no product surface shows them. They make DOOR-018's deploy the documented procedure instead of an improvised one.
- SUPERSEDES: tests/monorepo-packages-layout.test.ts is an existing file this task edits; it is listed as a bare path per the sprint rule.
- The unit project collects `tests/*.test.ts`, so no new lane is needed.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-022",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "repo_at_sprint_start": {
   "description": "repository at sprint start: AGENTS.md package map lists five packages, Deploy Policy has only the device-host pipeline, packages/archive exists from DOOR-002",
   "seed_method": "cli",
   "records": [
    "AGENTS.md has no packages/archive entry",
    "Deploy Policy has no Workers branch"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN repo_at_sprint_start and DOOR-002 has created packages/archive/package.json WHEN the extended layout test runs with the selector `DOOR-022-LAYOUT` THEN it asserts that packages/archive/package.json exists with name `@holocron/archive`, that the AGENTS.md Package map between `## Package map` and `## Secret index` names `packages/archive` and `holocron-archive`, and that 1 test passes with 0 failing",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "tests/monorepo-packages-layout.test.ts",
   "test_function": "DOOR-022-LAYOUT",
   "verify": "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT",
   "test_tier": "integration",
   "verification_service": "real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project",
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "AGENTS.md package map omits packages/archive",
      "Deploy Policy has no Workers branch",
      "packages/archive/package.json is absent"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "vitest summary line"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "repo_at_sprint_start",
      "action": {
       "actor": "cli_user",
       "steps": [
        "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT"
       ]
      },
      "end_state": {
       "must_observe": [
        "test asserts packages/archive/package.json exists and its name is '@holocron/archive'",
        "AGENTS.md Package map between '## Package map' and '## Secret index' contains 'packages/archive' and 'holocron-archive'",
        "AGENTS.md Deploy Policy contains a Workers heading with 'wrangler deploy', 'wrangler versions' and 'rollback'",
        "1 test named `DOOR-022-LAYOUT` passes, 0 fail"
       ],
       "must_not_observe": [
        "empty package map entry",
        "packages/archive missing from the package map",
        "a Deploy Policy that describes only the device-host pipeline"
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
   "description": "GIVEN repo_at_sprint_start WHEN the same test reads the Deploy Policy section THEN it finds a Workers heading, the per-environment `wrangler deploy` commands, the versions and rollback commands, and the live verification at the door",
   "maps_to_ac": null,
   "flow_ref": null,
   "test_file": "tests/monorepo-packages-layout.test.ts",
   "test_function": "DOOR-022-LAYOUT",
   "verify": "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT",
   "test_tier": "integration",
   "verification_service": "real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project",
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real repository files (AGENTS.md, pnpm-workspace.yaml, packages/archive/package.json) read by the vitest unit project",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the Workers section is an empty heading",
      "the test greps only the word Workers and not the commands",
      "the assertions are hardcoded true without reading AGENTS.md"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "vitest summary line"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "repo_at_sprint_start",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT` reads the Deploy Policy section of AGENTS.md"
       ]
      },
      "end_state": {
       "must_observe": [
        "a heading containing `Workers` inside the Deploy Policy section",
        "the commands `wrangler deploy --env preview` and `wrangler deploy` for production",
        "the commands `wrangler versions list` and `wrangler rollback`",
        "a sentence requiring live verification at the door with `tools/list`"
       ],
       "must_not_observe": [
        "a Workers branch that is a bare heading with no commands",
        "a Deploy Policy that describes only the device-host pipeline",
        "an empty answer from the service"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The layout test fails before AGENTS.md is edited and passes after.",
   "maps_to_ac": "AC-1",
   "verify": "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The Package map names packages/archive and holocron-archive.",
   "maps_to_ac": "AC-1",
   "verify": "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The Workers branch names deploy, versions, rollback and live verification.",
   "maps_to_ac": "AC-2",
   "verify": "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "With packages/archive/package.json absent the test fails naming the path.",
   "maps_to_ac": "AC-1",
   "verify": "npx vitest run --project unit tests/monorepo-packages-layout.test.ts -t DOOR-022-LAYOUT"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "AGENTS.md",
   "tests/monorepo-packages-layout.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-022",
  "commit_sha": "7c5ca0edfa1ba7927a51d1ef6f984e5c4e097afd",
  "done": "Recorded the archive package and its Workers deploy path in the project rules. AGENTS.md's Package map gained a `packages/archive` row naming `@holocron/archive` deployed as `holocron-archive` (the MCP surface at `/mcp` over D1 + R2), and the Deploy Policy gained an 'Archive Worker changes — Cloudflare Workers' branch stating that a Workers change is not done until deployed and verified live, with `npx wrangler deploy --env preview` before production `npx wrangler deploy`, `npx wrangler versions list` + `npx wrangler rollback` for rollback, and a `tools/list` call with a real key at the door as the live check; 'Two deploy surfaces' became 'Three'. tests/monorepo-packages-layout.test.ts gained `archive` in the product-package list and a new DOOR-022-LAYOUT test that reads the real AGENTS.md slice between `## Package map` and `## Secret index`, the real `packages/archive/package.json` name, and the real Deploy Policy slice (preview-before-production ordering, versions/rollback, tools/list + verified live + real key). RED was captured before AGENTS.md was touched, both negative controls (Workers branch deleted; `wrangler rollback` renamed) fail the exact assertions that name them, and TC-4 is proven in a throwaway worktree where packages/archive is absent. No existing assertion was weakened; the diff is exactly the two write-allowed files.",
  "deviations": [
    "The task's DESIGN/CODE PATTERN says to capture RED under `.tmp/DOOR-022/cycle-1/red/`; sprint-level evidence was written to the mandated `evidence/implementer-cycle-1/{red,green}/` instead, which sits outside the worktree and is untracked.",
    "`pnpm typecheck:tests` (an ORCHESTRATOR VERIFICATION PROTOCOL gate expecting exit 0) exits 2 on pre-existing errors in packages/platform/src/inference/telemetry.ts (LanguageModelV4 vs V3). Proven pre-existing by stash-and-rerun: baseline exit 2 without this task's changes (evidence/implementer-cycle-1/red/typecheck-tests-baseline.log), and zero errors mentioning tests/monorepo-packages-layout.test.ts. `pnpm typecheck` (the actual pre-commit gate) and `pnpm fallow:boundaries` both exit 0."
  ],
  "concerns": [
    "The mandated `wrangler deploy --env preview` cannot succeed today because packages/archive/wrangler.jsonc declares no preview environment; the policy states that plainly so DOOR-018 does not follow a command that silently errors.",
    "packages/archive/src/index.ts has no authorization code yet (no header read at all), so the `tools/list` live check is a procedure for the state after the key tasks land, not something runnable this instant.",
    "typecheck:tests remains red repo-wide in packages/platform/src/inference/telemetry.ts; it is unrelated to this task but will keep failing the protocol gate until that file is fixed elsewhere."
  ],
  "findings": [
    "packages/archive/wrangler.jsonc has no `env` block despite the sprint's preview-first deploy policy; the preview D1 database id and R2 bucket for that environment do not exist yet.",
    "packages/archive/src/index.ts currently routes only `/mcp` on workers.dev (dev port 8791) and reads no auth header, so the door's key checks are still to come from the key tasks."
  ],
  "scope_impact": [
    {
      "target": "DOOR-022",
      "found": "AGENTS.md listed five product packages and its Deploy Policy described only the device-host pipeline; no written Workers deploy procedure existed for packages/archive, and no test pinned either.",
      "change": "none — both gaps are closed and pinned by the layout test"
    },
    {
      "target": "packages/archive/wrangler.jsonc",
      "found": "No `env` block, so `wrangler deploy --env preview` (the command this task mandates) cannot run until a `preview` environment is declared.",
      "change": "add an `env.preview` block with the preview D1/R2 bindings and the preview DOOR_URL when the first change deploys to preview; out of this task's write scope (packages/** is write-prohibited)"
    }
  ],
  "feedback": [
    "The task mandates both the preview-first command and a write prohibition that makes the preview environment undeclarable; a follow-up task should own `env.preview` in wrangler.jsonc so the documented procedure is executable."
  ]
}
```
