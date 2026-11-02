# DOOR-002 — Scaffold the holocron-archive Worker package and create its production D1 database and R2 bucket

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> Proposed By: cloudflare-workers-planner
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: ea8b07bd0831f80dea02b4da1da3a9c7a0b1b5cf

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

## Handoff

```json
{
  "task": "DOOR-002",
  "commit_sha": "ea8b07bd0831f80dea02b4da1da3a9c7a0b1b5cf",
  "done": "Added `packages/archive/vitest.config.ts` (the file the scope fix placed in WRITE-ALLOWED) so the package's four e2e gates become collectable, then drove all four green against the real services. Before the file existed, every one of the four verify commands exited 1 with vitest's `No test files found, exiting with code 1`, because the root `vitest.config.ts` distributes `include` globs per lane in `vitest.workspace.ts` and no lane reaches `packages/archive` — that is this cycle's RED, captured for all four. The lane is a standalone `defineConfig` on the `tests/harness/fulcrum-vitest.config.ts` precedent (no `extends: true`, so the react-native plugin, the `@` → packages/mobile alias and `tests/setup/react-native.ts` never load for a Worker's e2e proofs), with `include: ['tests/sprint-*/**/*.test.ts', 'tests/harness/harness-boot.test.ts']`, `retry: 0`, `fileParallelism: false`, and default `testTimeout` 60s / `hookTimeout` 120s per DOOR-016 step 3. With it in place each gate exits 0: DOOR-002-RESOURCES reads uuid `118d915f-2bfc-4b6c-aae5-8664d4d38925` and `name: holocron-files` back from the account and matches them against `wrangler.jsonc`; DOOR-002-DEFAULT-DENY gets `404 /`, `404 /anything-else` and `501 {\"error\":\"door_not_built\"}` on `/mcp` from a real `wrangler dev` on port 8791; DOOR-002-PIN prints `4.127.1` and runs `pnpm install --frozen-lockfile` to exit 0 with `Lockfile is up to date`; DOOR-002-BINDINGS' dry deploy lists `env.DB` (D1 Database), `env.FILES` (R2 Bucket), `env.DOOR_URL` and `env.PUBLIC_DOCS_ORIGIN` (`https://docs.holocrnlib.com`) with zero route/custom-domain lines. Repo gates green too: `biome check` clean, `pnpm typecheck` exit 0, `pnpm fallow:boundaries` exit 0, and `e2e_surface_check.py --governed` against `.spec/e2e-policy/archive-infra-surface.json` prints `surface_ok=true`. The prior attempt's six committed files were kept as-is; the only change this cycle is the new config.",
  "deviations": [
    "The task's AGENT INSTRUCTIONS paragraph still says \"DOOR-016's vitest.config.ts does not exist yet when this task runs, so vitest uses its default config from packages/archive\". That prose is now contradicted by the guardrail, which lists `packages/archive/vitest.config.ts (NEW)` in WRITE-ALLOWED. I followed the guardrail and wrote the config; the stale sentence should be corrected in the task file by whoever owns it.",
    "The config carries two fields beyond the four DOOR-016 step 3 enumerates: `exclude: ['node_modules', 'dist', '.wrangler']` and `globals: true`. Both are copied from the named precedent `tests/harness/fulcrum-vitest.config.ts` and change no asserted behaviour (the four cases import `describe/expect/it/afterAll` explicitly); DOOR-016's `retry: 0` and `fileParallelism: false` are present verbatim."
  ],
  "concerns": [
    "Running `pnpm install --frozen-lockfile` at the repo root inside this worktree printed `Packages: -521` before `Done in 1.6s` and exit 0 — it pruned packages the previous attempt's install had left behind. All four gates and the repo gates were re-run after that prune and stayed green, but the install is not a no-op in a fresh worktree and a reviewer should not read its speed as a skipped step: the log shows `Lockfile is up to date, resolution step is skipped`, the `lefthook install` prepare step, and a pre-existing `@rocicorp/zero-sqlite3` `prebuild-install` `MODULE_NOT_FOUND` notice that ends in `Done`.",
    "DOOR-002-DEFAULT-DENY boots `wrangler dev` on the package's fixed port 8791, which is a shared machine resource. `fileParallelism: false` keeps two files from racing inside this lane, but a second checkout running this package concurrently (another sprint's worktree) can still lose the port. DOOR-016's pidfile-plus-process-group design is the real fix and is out of this task's scope.",
    "The include glob `tests/harness/harness-boot.test.ts` currently matches nothing (DOOR-016 has not written that file). That is intentional and harmless for a glob, but it means the config's second include line is unproven until DOOR-016 lands.",
    "`pnpm install` announced wrangler `update available 4.156.1`. The pin must stay `4.127.1` (packages/web resolves it and AC-3 forbids a range), so the notice is expected noise, not an action item."
  ],
  "findings": [
    "The reason the prior attempt blocked is reproducible and now proven: `pnpm -C packages/archive exec vitest run tests/sprint-01/door002-scaffold.e2e.test.ts -t <case>` walks up to the root `vitest.config.ts`, whose three lanes (`unit`, `integration`, `live`) name every other package but omit `packages/archive`. Adding a package-local config shadows the root one for that directory and is the minimal fix.",
    "`wrangler deploy --dry-run` truncates a long var value to 40 characters: `env.DOOR_URL (\"https://holocron-archive.justin-d51.w...\")`. The case matches the printed prefix against the configured value rather than asserting the full URL in the table, which is why AC-4's `/mcp` requirement is asserted on `wrangler.jsonc` and not on the table row.",
    "`wrangler dev` in this package logs `Your Worker has access to the following bindings` with `env.DB (holocron-archive) D1 Database`, `env.FILES (holocron-files) R2 Bucket`, `env.DOOR_URL` and `env.PUBLIC_DOCS_ORIGIN` — the same table the dry run prints, so a reviewer can cross-check the config without a deploy.",
    "`e2e_surface_check.py --governed --policy .spec/e2e-policy/archive-infra-surface.json` accepts the test file (`surface_ok=true`): `require_any` matches the `execFile('curl'` and `spawn` driver calls and `require_product_target_any` matches `holocron-archive`, `holocron-files` and `DOOR_URL`."
  ],
  "scope_impact": [
    {
      "target": "DOOR-002",
      "found": "Added `packages/archive/vitest.config.ts` (33 lines) — inside WRITE-ALLOWED. `git show --stat HEAD` lists exactly 1 file changed; the working tree is clean.",
      "change": "recorded in the implementer's original report"
    },
    {
      "target": "DOOR-002",
      "found": "No file outside WRITE-ALLOWED was touched. `pnpm-lock.yaml` was already committed by the prior attempt and is unchanged by this cycle (`pnpm install --frozen-lockfile` reports `Lockfile is up to date`).",
      "change": "recorded in the implementer's original report"
    }
  ],
  "feedback": [
    "The task file's AGENT INSTRUCTIONS paragraph and its GUARDRAILS now disagree about `packages/archive/vitest.config.ts`; a plan owner should delete the sentence saying the config does not exist, otherwise the next implementer reads the contract as self-contradictory.",
    "This re-dispatch worked because the scope fix arrived with the exact intent of the reserved file quoted in the orchestrator note (\"DOOR-016 step 3 specifies\"). Keeping that pointer in future re-dispatch prompts makes the RED unambiguous — the failure is \"the lane does not collect the file\", not \"the feature is wrong\"."
  ]
}
```
