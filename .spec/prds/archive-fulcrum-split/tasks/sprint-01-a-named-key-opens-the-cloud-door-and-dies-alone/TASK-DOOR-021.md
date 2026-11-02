# DOOR-021 — Provision the preview stack apart from production

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: B
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: 0119f9b6574c16b6d532c8e9718a134a47dae1c6

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** The door has no delete tool, so every gate step that writes a document needs a stack that is not production. **Why it matters.** DOOR-003 applies its migration here, DOOR-013's probe binds here, and DOOR-018 and the 36 gate steps write here. **Current.** After DOOR-002 only production resources exist. **Desired.** A second, separately named stack.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: create D1 `holocron-archive-preview` and R2 `holocron-files-preview`, then add `env.preview` to wrangler.jsonc restating `d1_databases` (with `migrations_dir`), `r2_buckets`, `workers_dev: true`, `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` (the same value DOOR-002 set for production), because wrangler does not inherit bindings or vars
- MUST: deploy the preview Worker once with `wrangler deploy --env preview` so the bindings are real
- MUST: write packages/archive/README.md naming which command targets which environment
- MUST: name the three cases with the tokens `DOOR-021-SEPARATE`, `DOOR-021-DEPLOYED` and `DOOR-021-CONFIG` at the start of their it() titles, and satisfy .spec/e2e-policy/archive-infra-surface.json
- NEVER: share a database or a bucket between preview and production
- NEVER: change a production binding or var; this task only appends `env.preview`
- NEVER: read, print or commit a Cloudflare credential
- STRICTLY: three write_allowed paths: packages/archive/wrangler.jsonc (MODIFY), packages/archive/README.md (NEW) and the test file packages/archive/tests/sprint-01/door021-preview.e2e.test.ts (NEW)
- STRICTLY: the resource names above exactly; they make the two environments impossible to confuse

## SPECIFICATION

**Objective:** Provision a preview stack apart from production: its own D1 database, R2 bucket and deployed Worker, reachable with `--env preview`.

**Success state:** `wrangler d1 info holocron-archive-preview --json` prints an id different from production; `wrangler r2 bucket list` shows both buckets; `wrangler deployments list --env preview` shows the Worker; the preview address answers 404 at its root; env.preview restates every binding and var; the README names both deploy commands.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **production_only_account** (cli): the account after DOOR-002: production database `holocron-archive` and bucket `holocron-files` exist, no preview resources do
  - `wrangler d1 info holocron-archive-preview` answers that no such database exists (read at task start)
  - packages/archive/wrangler.jsonc has no `env.preview` block
- **preview_stack** (cli): the preview stack as this task leaves it
  - D1 `holocron-archive-preview`, R2 `holocron-files-preview`, Worker `holocron-archive-preview` deployed on workers.dev
  - env.preview in wrangler.jsonc restates every binding and var

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The preview database and bucket are separate from production

**GIVEN** production_only_account
**WHEN** `wrangler d1 create holocron-archive-preview` and `wrangler r2 bucket create holocron-files-preview` have run and both are read back
**THEN** the D1 id equals the `database_id` in `env.preview`, differs from the production `database_id`, and `wrangler r2 bucket list` names both buckets

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door021-preview.e2e.test.ts` |
| Test function | `DOOR-021-SEPARATE` |
| Tier | `e2e` |
| Verification service | `the real Cloudflare account pinned in packages/web/wrangler.jsonc, driven by the pinned wrangler CLI` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, driven by the pinned wrangler CLI
- **negative control** — would fail if:
  - preview points at the production database id
  - the preview bucket was never created
  - the check compares two copies of one static string
- **evidence**: stdout, api_response (capture required: True)
- **case 1** — start `production_only_account` · actor: cli_user
  - step: run the vitest case `DOOR-021-SEPARATE`, which spawns the real commands listed below and asserts their output
  - step: run `wrangler d1 info holocron-archive-preview --json`
  - step: run `wrangler r2 bucket list`
  - step: read both `database_id` values from wrangler.jsonc
  - must_observe: JSON `name` equal to `holocron-archive-preview`
  - must_observe: JSON `uuid` equal to `env.preview.d1_databases[0].database_id` and different from the top-level `database_id`
  - must_observe: 2 bucket names: `holocron-files` and `holocron-files-preview`
  - must_not_observe: the preview uuid equal to the production uuid
  - must_not_observe: `no such database`
  - must_not_observe: a preview binding whose bucket_name is `holocron-files`
  - must_not_observe: an empty answer from the service

</details>

### AC-2 — The preview Worker is deployed under its own name and its root answers 404

**GIVEN** preview_stack
**WHEN** `wrangler deploy --env preview` has run once, then the deployments list is read and the preview address is requested
**THEN** the list shows a deployment for `holocron-archive-preview` and the preview root answers 404

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door021-preview.e2e.test.ts` |
| Test function | `DOOR-021-DEPLOYED` |
| Tier | `e2e` |
| Verification service | `the deployed preview Worker on workers.dev, called with curl` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the deployed preview Worker on workers.dev, called with curl
- **negative control** — would fail if:
  - the preview Worker was never deployed so curl fails
  - env.preview deploys under the production name and overwrites production
  - the root answers 200 from a placeholder page
  - the answer is a static canned value instead of real service output
- **evidence**: stdout (capture required: True)
- **case 1** — start `preview_stack` · actor: cli_user
  - step: run the vitest case `DOOR-021-DEPLOYED`, which spawns the real commands listed below and asserts their output
  - step: run `wrangler deployments list --env preview`
  - step: curl the root of the `env.preview.vars.DOOR_URL` host
  - must_observe: a `Version(s):` line holding a 36-character version id
  - must_observe: status `404`
  - must_observe: the host contains `holocron-archive-preview`
  - must_not_observe: `This Worker does not exist on your account`
  - must_not_observe: status `200`
  - must_not_observe: a connection error, the empty answer of a Worker that was never deployed

</details>

### AC-3 — env.preview restates every binding and var and the README names both deploy commands

**GIVEN** preview_stack
**WHEN** packages/archive/wrangler.jsonc is parsed and packages/archive/README.md is searched
**THEN** `env.preview` holds `d1_databases` with `migrations_dir`, `r2_buckets`, `workers_dev` true and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN`, and the README names `wrangler deploy --env preview`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door021-preview.e2e.test.ts` |
| Test function | `DOOR-021-CONFIG` |
| Tier | `e2e` |
| Verification service | `the real packages/archive/wrangler.jsonc parsed by Bun.JSONC and the real README` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real packages/archive/wrangler.jsonc parsed by Bun.JSONC and the real README
- **negative control** — would fail if:
  - env.preview omits a binding that wrangler does not inherit
  - the README is a placeholder that names only production
  - the one-liner prints a canned object without reading the file
  - the answer is a static canned value instead of real service output
- **evidence**: stdout (capture required: True)
- **case 1** — start `preview_stack` · actor: cli_user
  - step: run the vitest case `DOOR-021-CONFIG`, which spawns the real commands listed below and asserts their output
  - step: run the bun one-liner and the grep count
  - must_observe: `{"d1":"DB","mig":"migrations","r2":"FILES","dev":true,"origin":"https://docs.holocrnlib.com","door":true}`
  - must_observe: a grep count of `1` or more
  - must_not_observe: `null` or `undefined` for any key
  - must_not_observe: a throw because env.preview is missing
  - must_not_observe: a grep count of `0`
  - must_not_observe: an empty answer from the service

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The preview database id differs from the production id and both buckets exist. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE` |
| TC-2 | The preview Worker has a deployment and its root answers 404. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED` |
| TC-3 | env.preview restates bindings and vars and the README names the preview deploy command. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG` |

## READING LIST (canonical pattern first)

- `packages/archive/wrangler.jsonc` :whole file - the production config DOOR-002 creates; env.preview is appended to it
- `packages/web/wrangler.jsonc` :20-50 - account_id and the D1 binding shape
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md` :1-96 - stance 9
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md` :70-84 - landmine ledger: D1 preview-vs-local drift
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md` :1-159 - CAP-MIGR-01: production never touched by rehearsal

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/wrangler.jsonc (MODIFY)
- packages/archive/README.md (NEW)
- packages/archive/tests/sprint-01/door021-preview.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/**
- packages/platform/**

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01, CAP-DEPL-01
- **provide**: preview Worker `holocron-archive-preview` with its own D1 database `holocron-archive-preview` and R2 bucket `holocron-files-preview`, deployed
- **provide**: DOOR_URL var for preview
- **provide**: the `preview` wrangler environment that `holo clients --env preview` targets
- **consume**: archive package and production wrangler config (DOOR-002)
- **boundary_contract**: preview never shares a database or a bucket with production
- **boundary_contract**: resource names make the two environments impossible to confuse
- **boundary_contract**: wrangler is pinned so local and preview D1 do not drift
- **boundary_contract**: every binding is restated inside `env.preview` because wrangler does not inherit d1_databases, r2_buckets or vars

## DESIGN / CODE PATTERN

- ORDER: create resources, edit config, deploy preview once, run the three gates.

**Pattern:** One wrangler.jsonc with a top-level production block and an `env.preview` block that restates every binding and var.

**Pattern source:** packages/web/wrangler.jsonc:20-50 (binding shape) and wrangler's environments documentation

**Anti-pattern:** relying on wrangler to inherit d1_databases, r2_buckets or vars into env.preview; deploying preview under the production Worker name.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing vitest case FIRST and capture RED under `.tmp/DOOR-021/cycle-1/red/` (no preview resources exist yet), then create the resources, edit the config, deploy once, until GREEN. The test file spawns the real wrangler, curl and bun commands and fails closed when no Cloudflare login is present; it never skips.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE` | the D1 id equals the `database_id` in `env.preview`, differs from the production `database_id`, and `wrangler r2 bucket list` names both buckets |
| AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED` | the list shows a deployment for `holocron-archive-preview` and the preview root answers 404 |
| AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG` | `env.preview` holds `d1_databases` with `migrations_dir`, `r2_buckets`, `workers_dev` true and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN`, and the README names `wrangler deploy --env preview` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Wrangler environments, bindings and Worker deploys are Workers-suite work; the planner roster has no devops suite and the fusion round moved this task here.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-021/cycle-N/
- every case output captured under .tmp/DOOR-021/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- preview and production share no database id and no bucket name
- every binding and var is restated inside env.preview
- the production block is byte-unchanged and only env.preview is appended
- git diff --name-only is a subset of WRITE-ALLOWED
- the three cases assert real wrangler and curl output and fail closed without a Cloudflare login

## DEPENDENCIES

- Depends on: DOOR-002
- Blocks: DOOR-003, CFW-007

## CODING STANDARDS

- AGENTS.md Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: preview-clients-absent-from-production-list.
- AGENT CHANGE (fusion): the committed agent was devops-engineer, which belongs to no planner suite; the task is now cloudflare-workers-implementer with cloudflare-workers-reviewer. Nothing else changed.
- FUSION F6: this task restates `PUBLIC_DOCS_ORIGIN` in env.preview; DOOR-002 declares it.
- FUSION F7: wrangler.jsonc writers are ordered DOOR-002, DOOR-021, CFW-007, DOOR-018.
- Later sprints add Vectorize and the rehearsal import to this same stack.
- WRITE_ALLOWED_ADDED: packages/archive/tests/sprint-01/door021-preview.e2e.test.ts — the plan checker refuses a verify that does not select a test path the task owns; the three named cases run the same wrangler, curl and bun commands the shell checks ran and assert the same values.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-021",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "production_only_account": {
   "description": "the account after DOOR-002: production database `holocron-archive` and bucket `holocron-files` exist, no preview resources do",
   "seed_method": "cli",
   "records": [
    "`wrangler d1 info holocron-archive-preview` answers that no such database exists (read at task start)",
    "packages/archive/wrangler.jsonc has no `env.preview` block"
   ]
  },
  "preview_stack": {
   "description": "the preview stack as this task leaves it",
   "seed_method": "cli",
   "records": [
    "D1 `holocron-archive-preview`, R2 `holocron-files-preview`, Worker `holocron-archive-preview` deployed on workers.dev",
    "env.preview in wrangler.jsonc restates every binding and var"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN production_only_account WHEN `wrangler d1 create holocron-archive-preview` and `wrangler r2 bucket create holocron-files-preview` have run and both are read back THEN the D1 id equals the `database_id` in `env.preview`, differs from the production `database_id`, and `wrangler r2 bucket list` names both buckets",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door021-preview.e2e.test.ts",
   "test_function": "DOOR-021-SEPARATE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE",
   "test_tier": "e2e",
   "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, driven by the pinned wrangler CLI",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real Cloudflare account pinned in packages/web/wrangler.jsonc, driven by the pinned wrangler CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "preview points at the production database id",
      "the preview bucket was never created",
      "the check compares two copies of one static string"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "production_only_account",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-021-SEPARATE`, which spawns the real commands listed below and asserts their output",
        "run `wrangler d1 info holocron-archive-preview --json`",
        "run `wrangler r2 bucket list`",
        "read both `database_id` values from wrangler.jsonc"
       ]
      },
      "end_state": {
       "must_observe": [
        "JSON `name` equal to `holocron-archive-preview`",
        "JSON `uuid` equal to `env.preview.d1_databases[0].database_id` and different from the top-level `database_id`",
        "2 bucket names: `holocron-files` and `holocron-files-preview`"
       ],
       "must_not_observe": [
        "the preview uuid equal to the production uuid",
        "`no such database`",
        "a preview binding whose bucket_name is `holocron-files`",
        "an empty answer from the service"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN preview_stack WHEN `wrangler deploy --env preview` has run once, then the deployments list is read and the preview address is requested THEN the list shows a deployment for `holocron-archive-preview` and the preview root answers 404",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door021-preview.e2e.test.ts",
   "test_function": "DOOR-021-DEPLOYED",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED",
   "test_tier": "e2e",
   "verification_service": "the deployed preview Worker on workers.dev, called with curl",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the deployed preview Worker on workers.dev, called with curl",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the preview Worker was never deployed so curl fails",
      "env.preview deploys under the production name and overwrites production",
      "the root answers 200 from a placeholder page",
      "the answer is a static canned value instead of real service output"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "preview_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-021-DEPLOYED`, which spawns the real commands listed below and asserts their output",
        "run `wrangler deployments list --env preview`",
        "curl the root of the `env.preview.vars.DOOR_URL` host"
       ]
      },
      "end_state": {
       "must_observe": [
        "a `Version(s):` line holding a 36-character version id",
        "status `404`",
        "the host contains `holocron-archive-preview`"
       ],
       "must_not_observe": [
        "`This Worker does not exist on your account`",
        "status `200`",
        "a connection error, the empty answer of a Worker that was never deployed"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN preview_stack WHEN packages/archive/wrangler.jsonc is parsed and packages/archive/README.md is searched THEN `env.preview` holds `d1_databases` with `migrations_dir`, `r2_buckets`, `workers_dev` true and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN`, and the README names `wrangler deploy --env preview`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door021-preview.e2e.test.ts",
   "test_function": "DOOR-021-CONFIG",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG",
   "test_tier": "e2e",
   "verification_service": "the real packages/archive/wrangler.jsonc parsed by Bun.JSONC and the real README",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real packages/archive/wrangler.jsonc parsed by Bun.JSONC and the real README",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "env.preview omits a binding that wrangler does not inherit",
      "the README is a placeholder that names only production",
      "the one-liner prints a canned object without reading the file",
      "the answer is a static canned value instead of real service output"
     ]
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [
      "stdout"
     ],
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "preview_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-021-CONFIG`, which spawns the real commands listed below and asserts their output",
        "run the bun one-liner and the grep count"
       ]
      },
      "end_state": {
       "must_observe": [
        "`{\"d1\":\"DB\",\"mig\":\"migrations\",\"r2\":\"FILES\",\"dev\":true,\"origin\":\"https://docs.holocrnlib.com\",\"door\":true}`",
        "a grep count of `1` or more"
       ],
       "must_not_observe": [
        "`null` or `undefined` for any key",
        "a throw because env.preview is missing",
        "a grep count of `0`",
        "an empty answer from the service"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The preview database id differs from the production id and both buckets exist.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-SEPARATE"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The preview Worker has a deployment and its root answers 404.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-DEPLOYED"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "env.preview restates bindings and vars and the README names the preview deploy command.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door021-preview.e2e.test.ts -t DOOR-021-CONFIG"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/wrangler.jsonc",
   "packages/archive/README.md",
   "packages/archive/tests/sprint-01/door021-preview.e2e.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-021",
  "commit_sha": "0119f9b6574c16b6d532c8e9718a134a47dae1c6",
  "done": "DOOR-021 is implemented and deployed: created the real D1 database `holocron-archive-preview` (uuid e79af9cc-4b2f-474d-900d-05d55d2a9bd4) and R2 bucket `holocron-files-preview`, appended an `env.preview` block to packages/archive/wrangler.jsonc that restates `d1_databases` (binding DB, migrations_dir migrations), `r2_buckets` (binding FILES), `workers_dev: true`, and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` (the top-level production block is byte-unchanged; the diff is pure addition after the vars block), deployed the Worker once with `wrangler deploy --env preview` under the name `holocron-archive-preview` (version 4620aa0d-f40f-4aae-bd3b-57d041b9872b, root answers 404), and wrote packages/archive/README.md naming `wrangler deploy` for production and `wrangler deploy --env preview` for preview. The new e2e file packages/archive/tests/sprint-01/door021-preview.e2e.test.ts has the three required cases (DOOR-021-SEPARATE, DOOR-021-DEPLOYED, DOOR-021-CONFIG); each drives real subprocesses (pinned wrangler 4.127.1, curl against the deployed Worker, bun with Bun.JSONC, grep against the real README), fails closed with no Cloudflare login, and never skips. RED was captured first with 3/3 failing (no env.preview, no resources), then GREEN with 3/3 passing; root typecheck, biome lint, and the commit hooks all pass.",
  "deviations": [
    "The DEPLOYED case initially also asserted that the Worker name appeared in `wrangler deployments list --env preview` output. Wrangler selects the Worker by the `--env` flag and does not print its name, so that extra assertion (not part of the contract) was replaced by the contract's actual requirements: a `Version(s):` line holding a 36-character version id, plus config-level assertions that `env.preview.name` is holocron-archive-preview and that `DOOR_URL`'s host contains it. No requirement was weakened."
  ],
  "concerns": [
    "DOOR-002-PIN fails in this worktree, but it is pre-existing and environmental, not caused by this diff: `pnpm install --frozen-lockfile` inside this worktree sees the symlinked node_modules and prints a 'modules directories will be removed and reinstalled' prompt instead of 'Lockfile is up to date'. Proved by stashing this task's three files and re-running the single DOOR-002-PIN case at base, which failed identically (evidence: implementer-cycle-1/green/door002-pin-baseline.log and door002-baseline-stash.log). The other three DOOR-002 cases pass with this diff.",
    "Production Worker holocron-archive has never been deployed (`wrangler deployments list` returns 'This Worker does not exist on your account'), so the preview deploy is currently the only live Worker from this package. This is DOOR-002's state, not a DOOR-021 finding, but later tasks that assume a production deployment should know it."
  ],
  "findings": [
    "`wrangler r2 bucket create holocron-files-preview` prints a config snippet and an interactive 'Would you like Wrangler to add it?' prompt rather than a success line; existence is proved by `wrangler r2 bucket list` (artifact-r2-buckets.txt names both holocron-files and holocron-files-preview).",
    "The wrangler config's production `vars` block was already the last key in the JSON object, so appending `env` required inserting a comma after the vars closing brace; all production lines remain byte-identical and the diff contains only added lines."
  ],
  "scope_impact": [
    {
      "target": "DOOR-021",
      "found": "packages/archive/wrangler.jsonc held only the top-level production block (D1 holocron-archive, R2 holocron-files, DOOR_URL, PUBLIC_DOCS_ORIGIN); no preview environment and no preview resources existed.",
      "change": "Appended an `env.preview` block that restates every binding and var wrangler does not inherit: d1_databases (binding DB, database_name holocron-archive-preview, database_id e79af9cc-4b2f-474d-900d-05d55d2a9bd4, migrations_dir migrations), r2_buckets (binding FILES, bucket_name holocron-files-preview), workers_dev true, and vars DOOR_URL/PUBLIC_DOCS_ORIGIN; production keys untouched."
    },
    {
      "target": "DOOR-021",
      "found": "No README existed in packages/archive, so nothing named which deploy command targets which environment.",
      "change": "Added packages/archive/README.md with the stack table (prod names and commands vs preview names and command), the two literal commands `wrangler deploy` and `wrangler deploy --env preview`, why preview exists (CAP-MIGR-01), and the package test command."
    },
    {
      "target": "DOOR-021",
      "found": "No preview e2e proof existed; DOOR-002 covered production only.",
      "change": "Added packages/archive/tests/sprint-01/door021-preview.e2e.test.ts with DOOR-021-SEPARATE (real `wrangler d1 info --json` uuid equals env.preview database_id and differs from production; `wrangler r2 bucket list` names both buckets; preview bucket is not holocron-files), DOOR-021-DEPLOYED (real `wrangler deployments list --env preview` prints a Version(s): line with a 36-char id and no 'does not exist' error; curl of the DOOR_URL host root returns 404, not 200), and DOOR-021-CONFIG (real bun Bun.JSONC read prints exactly the contract object, and grep counts `wrangler deploy --env preview` in the README)."
    },
    {
      "target": "DOOR-021",
      "found": "Cloudflare account had only production resources after DOOR-002.",
      "change": "Created D1 database holocron-archive-preview (uuid e79af9cc-4b2f-474d-900d-05d55d2a9bd4) and R2 bucket holocron-files-preview, then deployed Worker holocron-archive-preview once with `wrangler deploy --env preview` (version 4620aa0d-f40f-4aae-bd3b-57d041b9872b). No production binding, var, or resource was read-write touched."
    }
  ],
  "feedback": []
}
```
