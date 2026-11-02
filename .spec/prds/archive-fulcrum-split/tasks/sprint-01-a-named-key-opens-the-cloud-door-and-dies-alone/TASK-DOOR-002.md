# DOOR-002 — Scaffold the holocron-archive Worker package and create its production D1 database and R2 bucket

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: Backlog

> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

## BACKGROUND

**Problem.** No `packages/archive` exists, so the door has no runtime, no database and no bucket to bind. **Why it matters.** DOOR-003's migration test, the preview stack (DOOR-021), every door lane and the deployed reference flow (DOOR-018) start from this package. **Current.** HEAD 4f6ff66ec: packages/web/wrangler.jsonc and packages/docs-reader/wrangler.jsonc show the account and the workers.dev pattern; wrangler 4.127.1 is installed at the root. **Desired.** A package whose config is real and whose only route is /mcp.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: run `wrangler d1 create holocron-archive` and `wrangler r2 bucket create holocron-files` first, then write the returned database_id into wrangler.jsonc; a config that names a database that does not exist cannot deploy
- MUST: copy `account_id` from packages/web/wrangler.jsonc verbatim; bind D1 as `DB` with `migrations_dir` `migrations`, R2 as `FILES`, and declare the vars `DOOR_URL` (the /mcp address) and `PUBLIC_DOCS_ORIGIN` (`https://docs.holocrnlib.com`, the public reader origin that `share_document` builds `shareUrl` from)
- MUST: pin wrangler to the exact string `4.127.1` as a devDependency (the version packages/web resolves)
- MUST: make src/index.ts answer 404 for every path except /mcp
- MUST: name the four cases with the tokens `DOOR-002-RESOURCES`, `DOOR-002-DEFAULT-DENY`, `DOOR-002-PIN` and `DOOR-002-BINDINGS` at the start of their it() titles, and satisfy .spec/e2e-policy/archive-infra-surface.json
- NEVER: declare a custom domain or a route: `mcp.holocrnlib.com` stays on the device tunnel until the door's own cutover
- NEVER: add any Mastra code to the bundle in this sprint
- NEVER: read, print or commit a Cloudflare credential; wrangler uses the operator's own login
- STRICTLY: the seven write_allowed paths only (the six scaffold paths and the test file); packages/archive/tsconfig.json extends the root tsconfig (`"extends": "../../tsconfig.json"`) and packages/archive has no biome.json, so it is governed by the root gates and needs no lefthook.yml
- STRICTLY: src/index.ts declares its own minimal `Env` (`DOOR_URL`, `PUBLIC_DOCS_ORIGIN`) and imports no Workers ambient types, so the root `pnpm typecheck` passes without editing the root tsconfig (DOOR-004 and later tasks add the D1 and R2 types they need)

## SPECIFICATION

**Objective:** Create the @holocron/archive package with a deployable wrangler config whose production D1 database `holocron-archive` and R2 bucket `holocron-files` exist, whose only reachable route is /mcp, and whose wrangler is pinned to 4.127.1.

**Success state:** `wrangler d1 info holocron-archive --json` prints the id wrangler.jsonc holds; `wrangler r2 bucket info holocron-files` exits 0; the local Worker answers 404 on `/` and `/anything-else`; package.json pins `4.127.1`; `pnpm install --frozen-lockfile` exits 0; the dry deploy lists DB, FILES, DOOR_URL and PUBLIC_DOCS_ORIGIN.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **account_before_scaffold** (cli): the Cloudflare account pinned in packages/web/wrangler.jsonc before this task: packages/archive does not exist
  - `ls packages/archive` prints `No such file or directory`
  - `wrangler d1 info holocron-archive` answers that no such database exists, and `wrangler r2 bucket info holocron-files` answers that no such bucket exists (read at task start, never assumed)
- **scaffolded_package** (cli): packages/archive as this task leaves it, with the production database and bucket created
  - packages/archive/wrangler.jsonc names database `holocron-archive`, bucket `holocron-files`, vars DOOR_URL and PUBLIC_DOCS_ORIGIN
  - packages/archive/package.json pins wrangler to the exact version `4.127.1`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The production D1 database and R2 bucket exist and wrangler.jsonc names them

**GIVEN** account_before_scaffold
**WHEN** `wrangler d1 create holocron-archive` and `wrangler r2 bucket create holocron-files` have run and the database_id is written into packages/archive/wrangler.jsonc, then both are read back
**THEN** the D1 answer carries a 36-character id equal to the `database_id` in wrangler.jsonc and the R2 answer names `holocron-files`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts` |
| Test function | `DOOR-002-RESOURCES` |
| Tier | `e2e` |
| Verification service | `the real Cloudflare account pinned in packages/web/wrangler.jsonc, driven by the pinned wrangler CLI` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real Cloudflare account pinned in packages/web/wrangler.jsonc, driven by the pinned wrangler CLI
- **negative control** — would fail if:
  - wrangler.jsonc names a database id copied from another package
  - the check is a static file comparison that never calls wrangler
  - the database or bucket was never created so the answer is empty
- **evidence**: stdout, api_response (capture required: True)
- **case 1** — start `account_before_scaffold` · actor: cli_user
  - step: run the vitest case `DOOR-002-RESOURCES`, which spawns the real commands listed below and asserts their output
  - step: run `wrangler d1 info holocron-archive --json`
  - step: run `wrangler r2 bucket info holocron-files`
  - step: read `database_id` and the `FILES` bucket_name from packages/archive/wrangler.jsonc
  - must_observe: JSON `name` equal to `holocron-archive`
  - must_observe: JSON `uuid` matching `^[0-9a-f-]{36}$` and equal to the `database_id` in wrangler.jsonc
  - must_observe: output line `name: holocron-files`, equal to the `bucket_name` of the `FILES` binding
  - must_not_observe: a placeholder id such as `00000000-0000-0000-0000-000000000000`
  - must_not_observe: `The specified bucket does not exist`
  - must_not_observe: no such database
  - must_not_observe: an empty answer from the service

</details>

### AC-2 — Every path except /mcp answers 404 on the local Worker

**GIVEN** scaffolded_package
**WHEN** `wrangler dev` serves packages/archive on port 8791 and `curl` asks for `/`, `/anything-else` and `/mcp`
**THEN** `/` and `/anything-else` answer 404, and `/mcp` answers a status other than 404

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts` |
| Test function | `DOOR-002-DEFAULT-DENY` |
| Tier | `e2e` |
| Verification service | `wrangler dev (workerd) serving the real Worker entry, called with curl` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: wrangler dev (workerd) serving the real Worker entry, called with curl
- **negative control** — would fail if:
  - src/index.ts answers 200 on every path
  - every path including /mcp answers 404
  - the Worker is not started and the curl output is canned
  - the answer is a static canned value instead of real service output
- **evidence**: stdout (capture required: True)
- **case 1** — start `scaffolded_package` · actor: cli_user
  - step: run the vitest case `DOOR-002-DEFAULT-DENY`, which spawns the real commands listed below and asserts their output
  - step: start `wrangler dev --port 8791` in packages/archive
  - step: curl `/`, `/anything-else` and `/mcp`
  - must_observe: `404 /`
  - must_observe: `404 /anything-else`
  - must_observe: `/mcp` answers 501 until DOOR-004 replaces the handler; any status other than 404 is accepted
  - must_not_observe: `200 /`
  - must_not_observe: `200 /anything-else`
  - must_not_observe: an empty status because the server never started

</details>

### AC-3 — wrangler is pinned to one exact version and the lockfile matches

**GIVEN** scaffolded_package
**WHEN** packages/archive/package.json is read and `pnpm install --frozen-lockfile` runs at the repository root
**THEN** devDependencies.wrangler is the exact string `4.127.1` and the install exits 0

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts` |
| Test function | `DOOR-002-PIN` |
| Tier | `e2e` |
| Verification service | `the real packages/archive/package.json, pnpm-lock.yaml and pnpm workspace` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: the real packages/archive/package.json, pnpm-lock.yaml and pnpm workspace
- **negative control** — would fail if:
  - the version carries a caret so local and preview D1 can drift
  - package.json changed without pnpm-lock.yaml
  - the install is skipped and exit 0 is assumed
  - the answer is a static canned value instead of real service output
- **evidence**: stdout (capture required: True)
- **case 1** — start `scaffolded_package` · actor: cli_user
  - step: run the vitest case `DOOR-002-PIN`, which spawns the real commands listed below and asserts their output
  - step: print devDependencies.wrangler
  - step: run `pnpm install --frozen-lockfile` at the repository root
  - must_observe: `4.127.1` printed
  - must_observe: exit code 0
  - must_observe: `@holocron/archive` among the workspace projects
  - must_not_observe: `^4.127.1`
  - must_not_observe: `ERR_PNPM_OUTDATED_LOCKFILE`
  - must_not_observe: `undefined`, the empty start state where no pin exists

</details>

### AC-4 — The deployable config lists the bindings and both vars and no route

**GIVEN** scaffolded_package
**WHEN** `wrangler deploy --dry-run` runs for the production config
**THEN** it prints the D1 binding `DB`, the R2 binding `FILES`, and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` with the value `https://docs.holocrnlib.com`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts` |
| Test function | `DOOR-002-BINDINGS` |
| Tier | `e2e` |
| Verification service | `wrangler's own bundler and config validator, run as a dry deploy` |
| Surface policy | `.spec/e2e-policy/archive-infra-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: wrangler's own bundler and config validator, run as a dry deploy
- **negative control** — would fail if:
  - the config lacks a var so the dry run prints fewer than 4 entries
  - a custom route is declared and the dry run lists it
  - the bindings are hardcoded in the check instead of read from wrangler
- **evidence**: stdout (capture required: True)
- **case 1** — start `scaffolded_package` · actor: cli_user
  - step: run the vitest case `DOOR-002-BINDINGS`, which spawns the real commands listed below and asserts their output
  - step: run the dry deploy and read the bindings table
  - must_observe: binding `env.DB` of type D1 Database
  - must_observe: binding `env.FILES` of type R2 Bucket
  - must_observe: var `env.PUBLIC_DOCS_ORIGIN` with value `https://docs.holocrnlib.com`
  - must_observe: var `env.DOOR_URL` ending in `/mcp`
  - must_observe: 0 custom-domain or route entries
  - must_not_observe: `mcp.holocrnlib.com` anywhere in the output
  - must_not_observe: a missing var
  - must_not_observe: an empty bindings table

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The database id in wrangler.jsonc is the id Cloudflare reports, and the bucket holocron-files exists. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES` |
| TC-2 | `/` and `/anything-else` answer 404 and `/mcp` does not. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY` |
| TC-3 | wrangler is the exact string 4.127.1 and a frozen-lockfile install exits 0. | AC-3 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN` |
| TC-4 | The dry deploy lists DB, FILES, DOOR_URL and PUBLIC_DOCS_ORIGIN and no custom domain. | AC-4 | error_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS` |

## READING LIST (canonical pattern first)

- `packages/web/wrangler.jsonc` :20-50 - account_id and the D1 binding shape to copy
- `packages/docs-reader/wrangler.jsonc` :1-12 - a workers.dev Worker in this account
- `packages/docs-reader/package.json` :1-10 - smallest Worker package.json in the repo
- `tsconfig.json` :1-20 - root config the archive tsconfig extends
- `lefthook.yml` :1-8 - when a package owns its own lefthook.yml
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/01-architecture-posture.md` :1-96 - stances 2, 4, 9
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/06-external-dependencies.md` :1-51 - Cloudflare services
- `.spec/e2e-policy/archive-infra-surface.json` :whole file - the governed surface policy these e2e cases satisfy

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/package.json (NEW)
- packages/archive/wrangler.jsonc (NEW)
- packages/archive/tsconfig.json (NEW)
- packages/archive/src/index.ts (NEW)
- packages/archive/.gitignore (NEW)
- pnpm-lock.yaml (MODIFY)
- packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/**
- packages/docs-reader/**
- packages/platform/**

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01, CAP-KEY-01
- **provide**: `@holocron/archive` package with a Worker entry and production D1 (`holocron-archive`) and R2 (`holocron-files`) bindings that point at databases and buckets that exist
- **provide**: DOOR_URL var for production
- **provide**: wrangler pinned to one exact version
- **consume**: the Cloudflare account already pinned in packages/web/wrangler.jsonc
- **boundary_contract**: default-deny: every path except /mcp answers 404
- **boundary_contract**: no custom domain: `mcp.holocrnlib.com` stays on the device tunnel until the door's own cutover
- **boundary_contract**: the workers.dev address is public, so no route except /mcp exists and /mcp admits nothing without a bearer key
- **boundary_contract**: wrangler is an exact-version devDependency so local, preview and production D1 behave alike

## DESIGN / CODE PATTERN

- ORDER: create the two resources, write the ids, then write src/index.ts, then run the four gates.
- `/mcp` answers `501` with the body `{"error":"door_not_built"}` until DOOR-004 replaces the `/mcp` branch. This is an explicit, honest seam owned by DOOR-004; this task claims no door behaviour.

**Pattern:** A minimal Worker package: one wrangler.jsonc, one fetch handler that routes by path, default deny.

**Pattern source:** packages/docs-reader/wrangler.jsonc:1-12 (config shape) and packages/web/wrangler.jsonc:20-50 (account and D1 binding shape)

**Anti-pattern:** a config that names a database id that was never created; a caret on the wrangler version; a catch-all route that answers 200.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing vitest case FIRST and capture RED under `.tmp/DOOR-002/cycle-1/red/` (the resources and files do not exist yet), then create the resources and files until GREEN. The test file spawns the real wrangler, curl and pnpm commands and fails closed when no Cloudflare login is present; it never skips. DOOR-016's vitest.config.ts does not exist yet when this task runs, so vitest uses its default config from packages/archive; give each case its own timeout.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES` | the D1 answer carries a 36-character id equal to the `database_id` in wrangler.jsonc and the R2 answer names `holocron-files` |
| AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY` | `/` and `/anything-else` answer 404, and `/mcp` answers a status other than 404 |
| AC-3 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN` | devDependencies.wrangler is the exact string `4.127.1` and the install exits 0 |
| AC-4 | `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS` | it prints the D1 binding `DB`, the R2 binding `FILES`, and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` with the value `https://docs.holocrnlib.com` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Owns Wrangler config, bindings and the Worker entry; the door cannot exist without this runtime or its production resources.

## EVIDENCE GATES

- RED and GREEN logs under .tmp/DOOR-002/cycle-N/
- every case output captured under .tmp/DOOR-002/
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- wrangler.jsonc names resources that Cloudflare reports
- no route and no custom domain appear in the config
- wrangler is the exact string 4.127.1
- the 501 seam on /mcp is documented as owned by DOOR-004
- git diff --name-only is a subset of WRITE-ALLOWED
- the four cases assert real wrangler, curl and pnpm output and fail closed without a Cloudflare login

## DEPENDENCIES

- Depends on: none
- Blocks: DOOR-003, DOOR-004, DOOR-016, DOOR-021, DOOR-022, DOOR-024, CLI-102

## CODING STANDARDS

- AGENTS.md Package map and Deploy Policy
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: cloud-door-answers-from-cloudflare. Gate steps 1, 2 and 7 exercise this task through the door address it creates.
- FUSION F6: this task declares `PUBLIC_DOCS_ORIGIN`; DOOR-021 restates it in env.preview; DOOR-012 does not edit wrangler.jsonc.
- Binding names fixed here for later tasks: D1 `DB`, R2 `FILES`.
- FUSION F4: DOOR-016 and DOOR-023 edit packages/archive/package.json and pnpm-lock.yaml after this task; both depend on it.
- Credential note: wrangler needs the operator's Cloudflare login with Workers, D1 and R2 scope; no secret value is read or written here.
- WRITE_ALLOWED_ADDED: packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts — the plan checker refuses a verify that does not select a test path the task owns; the four named cases run the same wrangler, curl, node and pnpm commands the shell checks ran and assert the same values.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "account_before_scaffold": {
   "description": "the Cloudflare account pinned in packages/web/wrangler.jsonc before this task: packages/archive does not exist",
   "seed_method": "cli",
   "records": [
    "`ls packages/archive` prints `No such file or directory`",
    "`wrangler d1 info holocron-archive` answers that no such database exists, and `wrangler r2 bucket info holocron-files` answers that no such bucket exists (read at task start, never assumed)"
   ]
  },
  "scaffolded_package": {
   "description": "packages/archive as this task leaves it, with the production database and bucket created",
   "seed_method": "cli",
   "records": [
    "packages/archive/wrangler.jsonc names database `holocron-archive`, bucket `holocron-files`, vars DOOR_URL and PUBLIC_DOCS_ORIGIN",
    "packages/archive/package.json pins wrangler to the exact version `4.127.1`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN account_before_scaffold WHEN `wrangler d1 create holocron-archive` and `wrangler r2 bucket create holocron-files` have run and the database_id is written into packages/archive/wrangler.jsonc, then both are read back THEN the D1 answer carries a 36-character id equal to the `database_id` in wrangler.jsonc and the R2 answer names `holocron-files`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts",
   "test_function": "DOOR-002-RESOURCES",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES",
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
      "wrangler.jsonc names a database id copied from another package",
      "the check is a static file comparison that never calls wrangler",
      "the database or bucket was never created so the answer is empty"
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
      "start_ref": "account_before_scaffold",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-002-RESOURCES`, which spawns the real commands listed below and asserts their output",
        "run `wrangler d1 info holocron-archive --json`",
        "run `wrangler r2 bucket info holocron-files`",
        "read `database_id` and the `FILES` bucket_name from packages/archive/wrangler.jsonc"
       ]
      },
      "end_state": {
       "must_observe": [
        "JSON `name` equal to `holocron-archive`",
        "JSON `uuid` matching `^[0-9a-f-]{36}$` and equal to the `database_id` in wrangler.jsonc",
        "output line `name: holocron-files`, equal to the `bucket_name` of the `FILES` binding"
       ],
       "must_not_observe": [
        "a placeholder id such as `00000000-0000-0000-0000-000000000000`",
        "`The specified bucket does not exist`",
        "no such database",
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
   "description": "GIVEN scaffolded_package WHEN `wrangler dev` serves packages/archive on port 8791 and `curl` asks for `/`, `/anything-else` and `/mcp` THEN `/` and `/anything-else` answer 404, and `/mcp` answers a status other than 404",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts",
   "test_function": "DOOR-002-DEFAULT-DENY",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY",
   "test_tier": "e2e",
   "verification_service": "wrangler dev (workerd) serving the real Worker entry, called with curl",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "wrangler dev (workerd) serving the real Worker entry, called with curl",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "src/index.ts answers 200 on every path",
      "every path including /mcp answers 404",
      "the Worker is not started and the curl output is canned",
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
      "start_ref": "scaffolded_package",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-002-DEFAULT-DENY`, which spawns the real commands listed below and asserts their output",
        "start `wrangler dev --port 8791` in packages/archive",
        "curl `/`, `/anything-else` and `/mcp`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`404 /`",
        "`404 /anything-else`",
        "`/mcp` answers 501 until DOOR-004 replaces the handler; any status other than 404 is accepted"
       ],
       "must_not_observe": [
        "`200 /`",
        "`200 /anything-else`",
        "an empty status because the server never started"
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
   "description": "GIVEN scaffolded_package WHEN packages/archive/package.json is read and `pnpm install --frozen-lockfile` runs at the repository root THEN devDependencies.wrangler is the exact string `4.127.1` and the install exits 0",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts",
   "test_function": "DOOR-002-PIN",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN",
   "test_tier": "e2e",
   "verification_service": "the real packages/archive/package.json, pnpm-lock.yaml and pnpm workspace",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real packages/archive/package.json, pnpm-lock.yaml and pnpm workspace",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the version carries a caret so local and preview D1 can drift",
      "package.json changed without pnpm-lock.yaml",
      "the install is skipped and exit 0 is assumed",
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
      "start_ref": "scaffolded_package",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-002-PIN`, which spawns the real commands listed below and asserts their output",
        "print devDependencies.wrangler",
        "run `pnpm install --frozen-lockfile` at the repository root"
       ]
      },
      "end_state": {
       "must_observe": [
        "`4.127.1` printed",
        "exit code 0",
        "`@holocron/archive` among the workspace projects"
       ],
       "must_not_observe": [
        "`^4.127.1`",
        "`ERR_PNPM_OUTDATED_LOCKFILE`",
        "`undefined`, the empty start state where no pin exists"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN scaffolded_package WHEN `wrangler deploy --dry-run` runs for the production config THEN it prints the D1 binding `DB`, the R2 binding `FILES`, and the vars `DOOR_URL` and `PUBLIC_DOCS_ORIGIN` with the value `https://docs.holocrnlib.com`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts",
   "test_function": "DOOR-002-BINDINGS",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS",
   "test_tier": "e2e",
   "verification_service": "wrangler's own bundler and config validator, run as a dry deploy",
   "surface_policy": ".spec/e2e-policy/archive-infra-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "wrangler's own bundler and config validator, run as a dry deploy",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the config lacks a var so the dry run prints fewer than 4 entries",
      "a custom route is declared and the dry run lists it",
      "the bindings are hardcoded in the check instead of read from wrangler"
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
      "start_ref": "scaffolded_package",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the vitest case `DOOR-002-BINDINGS`, which spawns the real commands listed below and asserts their output",
        "run the dry deploy and read the bindings table"
       ]
      },
      "end_state": {
       "must_observe": [
        "binding `env.DB` of type D1 Database",
        "binding `env.FILES` of type R2 Bucket",
        "var `env.PUBLIC_DOCS_ORIGIN` with value `https://docs.holocrnlib.com`",
        "var `env.DOOR_URL` ending in `/mcp`",
        "0 custom-domain or route entries"
       ],
       "must_not_observe": [
        "`mcp.holocrnlib.com` anywhere in the output",
        "a missing var",
        "an empty bindings table"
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
   "description": "The database id in wrangler.jsonc is the id Cloudflare reports, and the bucket holocron-files exists.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-RESOURCES"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`/` and `/anything-else` answer 404 and `/mcp` does not.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-DEFAULT-DENY"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "wrangler is the exact string 4.127.1 and a frozen-lockfile install exits 0.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-PIN"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The dry deploy lists DB, FILES, DOOR_URL and PUBLIC_DOCS_ORIGIN and no custom domain.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t DOOR-002-BINDINGS"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/package.json",
   "packages/archive/wrangler.jsonc",
   "packages/archive/tsconfig.json",
   "packages/archive/src/index.ts",
   "packages/archive/.gitignore",
   "pnpm-lock.yaml",
   "packages/archive/tests/sprint-01/door002-scaffold.e2e.test.ts"
  ],
  "write_prohibited": []
 }
}
-->
