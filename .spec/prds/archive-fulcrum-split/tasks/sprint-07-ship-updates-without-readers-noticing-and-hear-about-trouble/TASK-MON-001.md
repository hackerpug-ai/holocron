# MON-001 — holocron-monitor exists as its own deploy unit with its own database, cron schedules and deploy command

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** `packages/monitor` does not exist, so nothing probes the public pages or the agent door and a break raises no message anywhere.

**Why it matters.** UC-ARCH-05 AC-3 and AC-4 and OBL-ARCH-05-5 (no archive deploy can kill the watch) are only true if the monitor is its own Worker project with its own database and its own deploy command. Gate steps 5 to 12 deploy it and read its status.

**Current.** `test -d packages/monitor` fails. The archive Worker (`packages/archive/wrangler.jsonc`) shows the cron, account id and D1 declaration shape; `packages/web/wrangler.jsonc` lines 28-40 explain error 1042, the refusal a Worker gets when it fetches a custom domain in its own zone.

**Desired.** A pnpm workspace member `@holocron/monitor` with its own `wrangler.jsonc`, a new D1 database `holocron-monitor`, two cron schedules, a migration that builds `probe_results`, `incidents` and `heartbeats`, a deploy script that names nothing of the archive, and the node and workerd test configs every later monitor task runs under.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Create `packages/monitor` as the pnpm workspace member `@holocron/monitor`. Its `wrangler.jsonc` sets `name` `holocron-monitor`, `main` `src/index.ts`, `compatibility_date` `2026-07-22`, `workers_dev` `false`, and `account_id` copied verbatim from `packages/archive/wrangler.jsonc`.
- MUST: Set `compatibility_flags` to `["global_fetch_strictly_public"]`, so a probe of `docs.holocrnlib.com` leaves by the public path and never meets error 1042.
- MUST: Set `triggers.crons` to `["* * * * *", "0 15 * * *"]`, and the vars `DOOR_PROBE_URL` `https://holocron-archive.justin-d51.workers.dev/mcp`, `CANARY_MARKER` `holocron-canary-serving`, `HEARTBEAT_CRON` `0 15 * * *` and `HEARTBEAT_EVERY_MINUTES` `1440`.
- MUST: Bind a new D1 database `holocron-monitor` as `DB` with `migrations_dir` `migrations`. `migrations/0001_probe_state.sql` creates `probe_results(id, at, target, class, http_status, detail)`, `incidents(id, target, class, opened_at, notified_at, closed_at)` and `heartbeats(id, at, expected_every_s, probes_24h, failed_24h)`, each with an index on its time column.
- MUST: Pin `@modelcontextprotocol/sdk` `1.30.0` and `zod` `4.4.3` (the archive's exact pins), `wrangler` `4.127.1`, `vitest` `^4.1.0` and `@cloudflare/vitest-pool-workers` `0.23.0`.
- MUST: Make `vitest.config.ts` (node) include `tests/integration/**/*.test.ts`, exclude `tests/integration/workerd/**`, set retry `0`, file parallelism off, `testTimeout` `600000` and `hookTimeout` `300000`. Make `vitest.workers.config.ts` include `tests/integration/workerd/**/*.test.ts`.
- MUST: Declare every script the sprint uses in `package.json` up front: `deploy` = `wrangler d1 migrations apply DB --remote && wrangler deploy`, `status` = `node scripts/status.mjs`, `test:e2e` = `vitest run`, `test:workerd` = `vitest run -c vitest.workers.config.ts`.
- NEVER: A `services` binding, a `routes` entry or a `kv_namespaces` entry in `wrangler.jsonc`: the monitor probes from outside and holds no path into the archive or the hive.
- NEVER: The text `holocron-archive` or a path into `packages/archive` inside the `deploy` script.
- NEVER: A secret value in `vars`, in a file or in a log. `ALERT_WEBHOOK_URL`, `CANARY_URL` and `DOOR_PROBE_KEY` are Worker secrets set by hand in the gate (steps 7 and 8).
- NEVER: An edit to `packages/archive/**`, `packages/web/**` or `packages/platform/**`.
- STRICTLY: `wrangler d1 create holocron-monitor` is a real production change on the operator's Cloudflare account. Run it once, write the returned id into `wrangler.jsonc`, and record the id in the handoff.
- STRICTLY: Name the one case `MON-SCAFFOLD-INDEPENDENT` at the start of its `it()` title and fail closed when `wrangler` is not logged in; never skip.
- STRICTLY: Do not add `src/index.ts` content beyond what the bundle needs to resolve: MON-003 owns the scheduled entry. If the file must exist for `wrangler` to resolve `main`, leave MON-003 to create it and do not run a dry-run bundle in this task's proof.

## SPECIFICATION

**Objective:** Create the `holocron-monitor` Worker project as its own deploy unit, with its own database, its two cron schedules, its test configs and a deploy command that does not touch the archive.

**Success state:** `MON-SCAFFOLD-INDEPENDENT` passes: `wrangler.jsonc` lists the crons `* * * * *` and `0 15 * * *`, the database `holocron-monitor` (not `holocron-archive`), `workers_dev` `false`, the flag `global_fetch_strictly_public` and `CANARY_MARKER` `holocron-canary-serving`; the local migration creates 3 tables; the `deploy` script names no archive path.

## WHY REQUIRED

FLOW-ARCH05-health-alert-pages, FLOW-ARCH05-wrong-content-alert and the heartbeat proof cannot run without a Worker project to deploy: packages/monitor is absent today, and OBL-ARCH-05-5 (no archive deploy can kill the watch) is only true if the monitor has its own wrangler project, database and deploy command.

## IMPLEMENTATION STEPS

1. Create packages/monitor as a pnpm workspace member `@holocron/monitor` (the packages/* glob already matches) with dependencies @modelcontextprotocol/sdk 1.30.0 and zod 4.4.3 (the archive's exact pins), devDependencies wrangler 4.127.1 (the archive pin), vitest ^4.1.0, @cloudflare/vitest-pool-workers 0.23.0 and typescript, a vitest.config.ts that includes tests/integration/**/*.test.ts, excludes tests/integration/workerd/**, pins retry 0 and fileParallelism false, a vitest.workers.config.ts that includes tests/integration/workerd/**/*.test.ts, and sets testTimeout 600000 and hookTimeout 300000 (the flows wait on real cron).
2. Write wrangler.jsonc: name holocron-monitor; main src/index.ts; compatibility_date 2026-07-22; compatibility_flags ["global_fetch_strictly_public"] so probes reach docs.holocrnlib.com by the public path and never meet error 1042; the account_id copied verbatim from packages/archive/wrangler.jsonc; workers_dev false; no routes, no services, no kv; triggers.crons ["* * * * *", "0 15 * * *"]; vars DOOR_PROBE_URL = https://holocron-archive.justin-d51.workers.dev/mcp (the archive Worker's own address, because mcp.holocrnlib.com stays behind Cloudflare Access until Sprint 09, which repoints this var) and CANARY_MARKER = "holocron-canary-serving" and HEARTBEAT_CRON = "0 15 * * *" and HEARTBEAT_EVERY_MINUTES = "1440"; a D1 binding DB to a new database `holocron-monitor` created with `wrangler d1 create holocron-monitor`.
3. Write migrations/0001_probe_state.sql: probe_results(id, at, target, class, http_status, detail), incidents(id, target, class, opened_at, notified_at, closed_at) and heartbeats(id, at, expected_every_s, probes_24h, failed_24h), each with an index on at.
4. Write package.json with every script this sprint uses declared up front so no later task rewrites it: `deploy` = `wrangler d1 migrations apply DB --remote && wrangler deploy`; `status` = `node scripts/status.mjs`; `test:e2e` = `vitest run`; `test:workerd` = `vitest run -c vitest.workers.config.ts`. The deploy script names no archive path.
5. Write tsconfig.json extending nothing outside packages/monitor and run `pnpm install` so pnpm-lock.yaml gains the new member only.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **monitor_package_tree** (cli): The packages/monitor tree as this task leaves it: its real wrangler.jsonc, package.json and migrations/0001_probe_state.sql, with a run-scoped local D1 directory created by the test.
  - 1 wrangler.jsonc
  - 1 package.json
  - 1 migration file

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The monitor is its own deploy unit with its own database and two cron schedules [PRIMARY]

**GIVEN** The packages/monitor tree as this task leaves it: its real wrangler.jsonc, package.json and migrations/0001_probe_state.sql, with a run-scoped local D1 directory created by the test.  
**WHEN** read wrangler.jsonc and package.json; run `wrangler d1 migrations apply DB --local` in packages/monitor with a run-scoped `--persist-to`; list tables with `wrangler d1 execute DB --local --command "select name from sqlite_master where type='table'"`  
**THEN** `triggers.crons` equals `["* * * * *","0 15 * * *"]`; the D1 database name is `holocron-monitor` and differs from `holocron-archive`; `workers_dev` is `false`, `compatibility_flags` contains `global_fetch_strictly_public`, and `vars.CANARY_MARKER` is `holocron-canary-serving`; the table list contains `probe_results`, `incidents` and `heartbeats` (3 tables)

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/scaffold.test.ts` |
| Test function | `MON-SCAFFOLD-INDEPENDENT` |
| Tier | `integration` |
| Verification service | the real wrangler CLI: a local D1 migration run and a read of the real wrangler.jsonc and package.json in packages/monitor |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT` |
| Positive example | wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats` |
| RED input | today `test -d packages/monitor` fails and no monitor project, database or deploy command exists |

SCENARIO_SUMMARY: The test reads the monitor's config, runs the real local D1 migration with wrangler and finds two crons, its own database and three tables.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## VERIFICATION CHECKLIST

- scaffold.test.ts reads wrangler.jsonc and finds the two crons, workers_dev false, the flag global_fetch_strictly_public, no `services`, and a D1 database name that differs from `holocron-archive`
- scaffold.test.ts applies the migration to a real local D1 with `wrangler d1 migrations apply DB --local` and lists the three tables with `wrangler d1 execute DB --local`
- package.json `deploy` does not contain the text `holocron-archive` or `../archive`

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `triggers.crons` equals `["* * * * *","0 15 * * *"]`. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT` |
| TC-2 | the D1 database name is `holocron-monitor` and differs from `holocron-archive`. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT` |
| TC-3 | `workers_dev` is `false`, `compatibility_flags` contains `global_fetch_strictly_public`, and `vars.CANARY_MARKER` is `holocron-canary-serving`. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT` |
| TC-4 | the table list contains `probe_results`, `incidents` and `heartbeats` (3 tables). | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT` |

## READING LIST (canonical pattern first)

- packages/archive/wrangler.jsonc :10-24 — cron trigger declaration, account id and D1 binding shape
- packages/web/wrangler.jsonc :28-40 — error 1042 and why the monitor needs global_fetch_strictly_public
- packages/archive/vitest.workers.config.ts :1-67 — the workerd test lane this task copies for the monitor
- packages/archive/package.json :1-25 — the exact dependency pins and script style
- .spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md :25-25 — the holocron-monitor row
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :93-106 — CAP-DEPL-01: a separate Worker no archive deploy can kill

## GUARDRAILS

**WRITE-ALLOWED**

- packages/monitor/package.json (NEW)
- packages/monitor/wrangler.jsonc (NEW)
- packages/monitor/tsconfig.json (NEW)
- packages/monitor/vitest.config.ts (NEW)
- packages/monitor/vitest.workers.config.ts (NEW)
- packages/monitor/migrations/0001_probe_state.sql (NEW)
- pnpm-lock.yaml (MODIFY)
- packages/monitor/tests/integration/scaffold.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/** - the archive's Worker; read as the pattern, never changed
- packages/web/** and packages/platform/** - read as the pattern, never changed
- packages/monitor/src/** - MON-003 and MON-004 write the Worker's code

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05, CAP-DEPL-01

## DESIGN / CODE PATTERN

**References**

- packages/archive/wrangler.jsonc (cron trigger declaration, account id and D1 binding shape)
- packages/web/wrangler.jsonc (error 1042 and why the monitor needs global_fetch_strictly_public)
- packages/archive/vitest.workers.config.ts (the workerd test lane this task copies for the monitor)

**Interaction notes**

- ACCOUNT: copy `account_id` from `packages/archive/wrangler.jsonc` line 12 verbatim, never re-derive it.
- ERROR 1042: `packages/web/wrangler.jsonc` lines 28-40 record that a same-zone `fetch` is refused with `error code: 1042`. The monitor's two targets are `docs.holocrnlib.com` (custom domain in the account's zone) and a `workers.dev` address; the flag keeps both on the public path. Never reach the reader through a service binding: the probe would stop coming from outside.
- ADDRESS OF THE DOOR: `mcp.holocrnlib.com` stays behind Cloudflare Access until Sprint 09, so `DOOR_PROBE_URL` is the archive Worker's own `workers.dev` address. Sprint 09 repoints this one var.
- SECRETS: `ALERT_WEBHOOK_URL`, `CANARY_URL` and `DOOR_PROBE_KEY` are set with `wrangler secret put` and never appear in the config.

**Pattern:**

```
{
  "name": "holocron-monitor",
  "main": "src/index.ts",
  "compatibility_date": "2026-07-22",
  "compatibility_flags": ["global_fetch_strictly_public"],
  "workers_dev": false,
  "triggers": { "crons": ["* * * * *", "0 15 * * *"] },
  "d1_databases": [{ "binding": "DB", "database_name": "holocron-monitor", "database_id": "<from wrangler d1 create>", "migrations_dir": "migrations" }]
}
```

**Pattern source:** packages/archive/wrangler.jsonc lines 10-24; packages/web/wrangler.jsonc lines 28-40

**Anti-pattern:** A shared database with the archive; a `services` binding to the archive; a deploy script that calls the archive's deploy; a probe fetch through a service binding.

## AGENT INSTRUCTIONS (TDD Flow)

Read `packages/archive/wrangler.jsonc` and `packages/archive/vitest.workers.config.ts` as Sprint 01 left them. Write `scaffold.test.ts` first and run its verify command: it fails because `packages/monitor` does not exist. Save the RED output under `.tmp/MON-001/cycle-1/red/`, then create the project and turn it GREEN, saving under `.tmp/MON-001/cycle-1/green/`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT` | exit 0 | wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/monitor/package.json packages/monitor/vitest.config.ts packages/monitor/vitest.workers.config.ts packages/monitor/tests/integration/scaffold.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Owns wrangler config, cron triggers, D1 migrations and the independent-deploy boundary for a new Worker.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MON-001/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The deploy script and the config name nothing of the archive, and the database differs from `holocron-archive`
- `MON-SCAFFOLD-INDEPENDENT` ran the real local D1 migration with `wrangler`, not a hand-built table
- No secret value appears in a file, a var or a log
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** MON-002, MON-003, DPRB-001

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON: no open owner question. Creating the `holocron-monitor` database is a Cloudflare change inside this sprint's scope.

SIZE: the write list holds six non-test paths; the lockfile, `tsconfig.json` and the second vitest config are mechanical. An INFRA record carries no split check, so the reason is recorded here.

FUSION: DPRB-001 depends on this task for the SDK pins and both vitest configs (F8). The `canary:set` and `probe:door` scripts of the first plan are gone: the canary command is RDR-001's (F3), and the door probe is a module (DPRB-001).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MON-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "monitor_package_tree": {
   "description": "The packages/monitor tree as this task leaves it: its real wrangler.jsonc, package.json and migrations/0001_probe_state.sql, with a run-scoped local D1 directory created by the test.",
   "seed_method": "cli",
   "records": [
    "1 wrangler.jsonc",
    "1 package.json",
    "1 migration file"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN The packages/monitor tree as this task leaves it: its real wrangler.jsonc, package.json and migrations/0001_probe_state.sql, with a run-scoped local D1 directory created by the test. WHEN read wrangler.jsonc and package.json; run `wrangler d1 migrations apply DB --local` in packages/monitor with a run-scoped `--persist-to`; list tables with `wrangler d1 execute DB --local --command \"select name from sqlite_master where type='table'\"` THEN `triggers.crons` equals `[\"* * * * *\",\"0 15 * * *\"]`; the D1 database name is `holocron-monitor` and differs from `holocron-archive`; `workers_dev` is `false`, `compatibility_flags` contains `global_fetch_strictly_public`, and `vars.CANARY_MARKER` is `holocron-canary-serving`; the table list contains `probe_results`, `incidents` and `heartbeats` (3 tables)",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/scaffold.test.ts",
   "test_function": "MON-SCAFFOLD-INDEPENDENT",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT",
   "positive_example": "wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats`",
   "red_input": "today `test -d packages/monitor` fails and no monitor project, database or deploy command exists",
   "test_tier": "integration",
   "verification_service": "the real wrangler CLI: a local D1 migration run and a read of the real wrangler.jsonc and package.json in packages/monitor",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real wrangler CLI: a local D1 migration run and a read of the real wrangler.jsonc and package.json in packages/monitor",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the monitor reuses the archive's D1 database name, so a bad archive migration could lock the monitor's tables",
      "the deploy script calls the archive deploy, so one deploy moves both",
      "a cron is removed, so the heartbeat never fires",
      "the migration is empty, so no tables exist"
     ],
     "red_input": "today `test -d packages/monitor` fails and no monitor project, database or deploy command exists"
    },
    "evidence": {
     "forms": [
      "stdout",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the monitor is a separate Worker project with its own database, two cron schedules and a migration that builds its three tables",
     "examples": [
      "a config read plus `wrangler d1 execute --local` over `sqlite_master`"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_package_tree",
      "action": {
       "actor": "operator",
       "steps": [
        "read wrangler.jsonc and package.json",
        "run `wrangler d1 migrations apply DB --local` in packages/monitor with a run-scoped `--persist-to`",
        "list tables with `wrangler d1 execute DB --local --command \"select name from sqlite_master where type='table'\"`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`triggers.crons` equals `[\"* * * * *\",\"0 15 * * *\"]`",
        "the D1 database name is `holocron-monitor` and differs from `holocron-archive`",
        "`workers_dev` is `false`, `compatibility_flags` contains `global_fetch_strictly_public`, and `vars.CANARY_MARKER` is `holocron-canary-serving`",
        "the table list contains `probe_results`, `incidents` and `heartbeats` (3 tables)"
       ],
       "must_not_observe": [
        "a `services` entry",
        "no tables after the migration",
        "the text `holocron-archive` inside the `deploy` script"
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
   "description": "`triggers.crons` equals `[\"* * * * *\",\"0 15 * * *\"]`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT",
   "positive_example": "wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "the D1 database name is `holocron-monitor` and differs from `holocron-archive`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT",
   "positive_example": "wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`workers_dev` is `false`, `compatibility_flags` contains `global_fetch_strictly_public`, and `vars.CANARY_MARKER` is `holocron-canary-serving`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT",
   "positive_example": "wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "the table list contains `probe_results`, `incidents` and `heartbeats` (3 tables).",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/scaffold.test.ts -t MON-SCAFFOLD-INDEPENDENT",
   "positive_example": "wrangler.jsonc declares crons `* * * * *` and `0 15 * * *`, database `holocron-monitor`, `workers_dev` false, and the local migration creates `probe_results`, `incidents` and `heartbeats`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/monitor/package.json (NEW)",
   "packages/monitor/wrangler.jsonc (NEW)",
   "packages/monitor/tsconfig.json (NEW)",
   "packages/monitor/vitest.config.ts (NEW)",
   "packages/monitor/vitest.workers.config.ts (NEW)",
   "packages/monitor/migrations/0001_probe_state.sql (NEW)",
   "pnpm-lock.yaml (MODIFY)",
   "packages/monitor/tests/integration/scaffold.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/** - the archive's Worker; read as the pattern, never changed",
   "packages/web/** and packages/platform/** - read as the pattern, never changed",
   "packages/monitor/src/** - MON-003 and MON-004 write the Worker's code"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "MON-001",
  "commit_sha": "33bbb50a9f3a705699abe083227f5db7a2624461",
  "done": "Created `packages/monitor` as the pnpm workspace member `@holocron/monitor` and its own Cloudflare Worker deploy unit. `wrangler.jsonc` names `holocron-monitor`, keeps `main` at `src/index.ts` (MON-003 owns that file), pins `compatibility_date` 2026-07-22, carries `compatibility_flags: [\"global_fetch_strictly_public\"]` so probes to docs.holocrnlib.com leave by the public path instead of meeting error 1042, copies the archive's `account_id` verbatim, sets `workers_dev: false` with no routes/services/kv, declares crons `[\"* * * * *\", \"0 15 * * *\"]`, binds D1 as `DB` to a NEW database `holocron-monitor` (created once with `wrangler d1 create`, id `1a02f7fe-268a-4476-910c-5576d571e486`), and carries the four non-secret vars. `migrations/0001_probe_state.sql` builds `probe_results`, `incidents` and `heartbeats`, each with an index on its time column. `package.json` declares `deploy` (`wrangler d1 migrations apply DB --remote && wrangler deploy`, naming no archive path), `status`, `test:e2e`, `test:workerd`, with the archive's exact SDK/zod pins plus wrangler 4.127.1, vitest ^4.1.0 and @cloudflare/vitest-pool-workers 0.23.0. Both vitest lanes are in place (node lane: include tests/integration, exclude workerd, retry 0, no file parallelism, 600s/300s; workerd lane: include tests/integration/workerd). `MON-SCAFFOLD-INDEPENDENT` reads the real config with wrangler's own parser, fails closed when wrangler is not logged in, applies the migration to a run-scoped local D1 and reads the schema back with `wrangler d1 execute --json`; it passes against the committed tree.",
  "deviations": [
    "`pnpm-lock.yaml` gained only the `packages/monitor` importer, keyed in by hand rather than as a side effect of `pnpm install`. A plain `pnpm install` with pnpm 9.15.4 also re-resolved ~211 unrelated snapshot lines of `expo`/`react` peer variants, which is outside this task's scope; `pnpm install --frozen-lockfile` then exits 0 against the hand-keyed file, which proves the importer matches every workspace `package.json` and references only snapshots already in the lockfile.",
    "`wrangler.jsonc`'s `vars` are asserted as a superset of AC-1's THEN: `DOOR_PROBE_URL`, `HEARTBEAT_CRON` and `HEARTBEAT_EVERY_MINUTES` are also checked, because the CRITICAL CONSTRAINTS require them and no AC line covers them. The account-id equality and the 'no services/routes/kv_namespaces' NOT-observations are checked for the same reason.",
    "The case also asserts one index per table on its time column (a CRITICAL CONSTRAINT, not an AC line), using `pragma_index_list` filtered to `origin = 'c'` so primary-key autoindexes cannot satisfy it.",
    "The RED was captured against the true start state, where `pnpm -C packages/monitor exec …` fails with ENOENT on `packages/monitor` itself — the greenfield failure the task describes. The task's AGENT INSTRUCTIONS phrase it as 'write scaffold.test.ts first … it fails because packages/monitor does not exist', which cannot hold literally (the test file cannot exist before its package)."
  ],
  "concerns": [
    "`workers_dev: false` with no `routes` means this Worker publishes no hostname at all — it is reachable only by its cron triggers. That is what the task requires, but if a later task expects an HTTP surface for the monitor, a route must be added deliberately.",
    "The `holocron-monitor` D1 database now exists in production (region WNAM) with no tables until someone runs `pnpm deploy` from `packages/monitor`; that same command deploys the Worker, which is MON-003's code and does not exist yet.",
    "`packages/monitor/node_modules/.mf` appeared in the worktree during typecheck/gate runs. It is git-ignored and uncommitted, but it is a local artifact nothing in this package declares.",
    "The case parses `packages/archive/wrangler.jsonc` at run time to compare account ids; if the archive's config were ever left unparseable, this case would fail for a reason unrelated to the monitor.",
    "The lockfile is not stable under a plain `pnpm install` on pnpm 9.15.4 — any future task that adds an importer will face the same ~211-line unrelated re-resolution unless it key-keys the importer or the trunk lockfile is refreshed deliberately."
  ],
  "findings": [
    "`wrangler d1 migrations apply --local` and `wrangler d1 execute --local` do not resolve `main`, so the scaffold is fully verifiable before `src/index.ts` exists — the task's uncertainty about `main` was unfounded.",
    "`wrangler d1 execute --json` prints a pure JSON document on stdout; without `--json` the payload is buried under banner lines.",
    "A local D1 always contains `d1_migrations`, `sqlite_sequence` and `_cf_METADATA` next to the migration's own tables, so '3 tables' has to be asserted on the non-bookkeeping set rather than on the raw `sqlite_master` list.",
    "A `join pragma_index_list(m.name)` over all of `sqlite_master` is refused with `not authorized: SQLITE_AUTH` in local D1 once it reaches `_cf_METADATA`/`d1_migrations`; restricting `m.name in (...)` makes the pragma join work. MON-002+ schema queries should keep that restriction.",
    "`wrangler` on PATH is 4.81.0 while the repo pins 4.127.1; the case resolves the package's own pinned `bin/wrangler.js` and spawns it with `process.execPath`, so every assertion comes from 4.127.1 and the witnesses show `⛅️ wrangler 4.127.1`.",
    "`unstable_readConfig` from `wrangler` parses a JSONC config without touching the network and normalizes `services`, `routes` and `kv_namespaces` to `[]`, which makes the NOT-observations cheap to assert.",
    "The trunk `pnpm-lock.yaml` is not stable under a plain `pnpm install` with pnpm 9.15.4: adding any importer re-resolves unrelated `expo`/`react` peer snapshot variants."
  ],
  "scope_impact": [],
  "feedback": [
    "All four TCs share one verify command and one test function, so every proof row points at the same log. The log's observations block is what makes per-TC separation visible; a reviewer will not see four distinct artifacts.",
    "STRICTLY 'do not run a dry-run bundle in this task's proof' combined with `main: src/index.ts` and `packages/monitor/src/**` in WRITE-PROHIBITED is sound but worth stating louder: the project intentionally has no entry point at the end of MON-001, so `wrangler deploy` cannot succeed from this commit.",
    "Naming the secret names (`ALERT_WEBHOOK_URL`, `CANARY_URL`, `DOOR_PROBE_KEY`) in the task file is useful; a note that they must be *absent* from `wrangler.jsonc` rather than merely unset would remove any doubt for the reviewer.",
    "The `deploy` script runs `wrangler d1 migrations apply DB --remote` before `wrangler deploy`; because `workers_dev` is false and there are no routes, the deploy in the gate will publish nothing reachable — the gate should deploy with that expectation stated."
  ]
}
```
