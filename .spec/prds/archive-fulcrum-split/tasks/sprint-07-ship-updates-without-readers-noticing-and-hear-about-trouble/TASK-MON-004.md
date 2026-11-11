# MON-004 — The monitor sends its own daily sign of life, and a silent or unconfigured monitor says so

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: D
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** A dead monitor looks exactly like a healthy one: both are quiet. A monitor that was deployed without its secrets also looks fine.

**Why it matters.** CAP-DEPL-01's failure mode: a dead monitor shows as daily heartbeat silence, which is itself an alert. OBL-ARCH-05-6 asks for the sign of life to come from the watch, not from a person. Gate steps 6, 9, 27 and the first-contact step read `status`.

**Current.** MON-003 provides the scheduled entry `src/index.ts`, `src/alert.ts` and the probe tables. There is no heartbeat and no `status` command.

**Desired.** A heartbeat branch in the scheduled handler that posts `holocron-monitor alive` daily at 15:00 UTC with real counts, and `pnpm -C packages/monitor run status`, which prints `monitor alive`, `monitor SILENT` or `monitor UNCONFIGURED` and exits 0 or 1.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: When `controller.cron` equals `env.HEARTBEAT_CRON`, post a message titled `holocron-monitor alive` whose body holds `probes 24h: <N>` and `failed: <N>` counted from `probe_results`, write a `heartbeats` row with `expected_every_s` = `HEARTBEAT_EVERY_MINUTES` x 60, and delete rows older than 14 days.
- MUST: `scripts/status.mjs` reads the monitor's D1 with `wrangler d1 execute holocron-monitor --remote` and prints the lines `pages ok|<class>`, `door ok|<class>`, `last probe <N>s ago`, and `heartbeat <UTC time> (<H> h ago)` or `heartbeat none yet (first at 15:00 UTC)`. `--since <duration>` adds `probes since <duration>: <N> (failed <N>)`.
- MUST: Print `monitor alive` and exit 0 when the last probe is at most 120 seconds old and no heartbeat is overdue; print `monitor SILENT` with the last heartbeat time and exit 1 when the last heartbeat is older than twice its `expected_every_s`; print `monitor UNCONFIGURED (missing: <names>)` and exit 1 when the latest probe rows have class `unconfigured`.
- MUST: Document the monitor's deploy, secrets and status command in `AGENTS.md`: a Package map row for `packages/monitor` and the secret names `ALERT_WEBHOOK_URL`, `CANARY_URL`, `DOOR_PROBE_KEY` (names only).
- NEVER: A heartbeat sent by a person or by a test: the monitor's own cron sends it.
- NEVER: Silence computed from the clock of the machine running `status` alone: it compares the last heartbeat row with its own `expected_every_s`.
- NEVER: A secret value in `AGENTS.md` or in the status output.
- NEVER: A new cron string: the heartbeat uses the `0 15 * * *` schedule MON-001 declared.
- STRICTLY: Name the cases `MON-HEARTBEAT-FROM-MONITOR`, `MON-SILENCE-VISIBLE` and `MON-STATUS-UNCONFIGURED` at the start of their `it()` titles, in `heartbeat.test.ts`.
- STRICTLY: The run-scoped monitors use `HEARTBEAT_EVERY_MINUTES` `3` and a heartbeat cron of the same cadence, so the proofs finish in minutes; production keeps 1440.

## SPECIFICATION

**Objective:** Make the monitor send its own daily sign of life and make a silent or unconfigured monitor say so.

**Success state:** `MON-HEARTBEAT-FROM-MONITOR` passes: with `HEARTBEAT_EVERY_MINUTES` 3 the sink receives `holocron-monitor alive` with `probes 24h: <N>`, N at least 3, sent by the monitor's cron. `MON-SILENCE-VISIBLE` passes: after the cron triggers are removed `status` exits 1 with `monitor SILENT`. `MON-STATUS-UNCONFIGURED` passes: a monitor with no secrets writes 2 `unconfigured` rows, sends nothing and `status` exits 1.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **monitor_stack_pages_ok** (cli): A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are probed. The test acts only after the monitor's own cron has written a `probe_results` row of class `ok`.
  - 1 `probe_results` row of class `ok` written by the monitor's own cron
  - 0 messages held by the sink
  - target mode `ok`
- **monitor_stack_unconfigured** (cli): A run-scoped monitor Worker deployed by `openMonitorStack({ secrets: false })` with its D1 migrated and no secrets set, probing nothing it can reach.
  - 0 secrets on the Worker
  - 1 migrated D1 database

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The monitor's own cron posts the daily sign of life with real counts [PRIMARY]

**GIVEN** A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ...  
**WHEN** leave the stack healthy for 5 minutes without any test action; read the sink and the `heartbeats` table  
**THEN** the sink holds at least 1 message titled `holocron-monitor alive`; its body contains `probes 24h: ` followed by a number of at least 3; the `heartbeats` table holds a row whose `expected_every_s` is 180

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/heartbeat.test.ts` |
| Test function | `MON-HEARTBEAT-FROM-MONITOR` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR` |
| Positive example | with HEARTBEAT_EVERY_MINUTES set to 3 on the run-scoped monitor, the sink receives a message titled `holocron-monitor alive` carrying `probes 24h: <N>` with N at least 1, sent by the monitor's own cron |
| RED input | today no monitor exists, so no sign of life is ever sent |

SCENARIO_SUMMARY: With a 3-minute heartbeat the sink receives the monitor's own `holocron-monitor alive` message with real probe counts.

### AC-2 — A monitor whose cron stopped reads SILENT in the status command

**GIVEN** A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ...  
**WHEN** wait for 1 heartbeat message; run `node scripts/status.mjs` against the run-scoped monitor and note its exit code; remove the monitor's cron triggers with wrangler; wait 7 minutes and run status again  
**THEN** the first status prints `monitor alive` and exits 0; the second status prints `monitor SILENT` with `last heartbeat` and exits 1

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/heartbeat.test.ts` |
| Test function | `MON-SILENCE-VISIBLE` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE` |
| Positive example | after the monitor's cron triggers are removed, `status` exits 1 with `monitor SILENT` once the last heartbeat is older than twice its expected interval, and exits 0 with `monitor alive` before that |
| RED input | a dead monitor and a healthy monitor both look quiet unless the last heartbeat time is compared with its expected interval |

SCENARIO_SUMMARY: Status reads alive after a heartbeat, then SILENT with exit 1 after the cron triggers are removed and twice the interval passes.

### AC-3 — A monitor with no secrets says which are missing and sends nothing

**GIVEN** A run-scoped monitor Worker deployed by `openMonitorStack({ secrets: false })` with its D1 migrated and no secrets set, probing nothing it can reach.  
**WHEN** deploy the run-scoped monitor with no secrets; wait for 2 scheduled runs; run status  
**THEN** `probe_results` holds 2 rows of class `unconfigured`; status prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` and exits 1

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/heartbeat.test.ts` |
| Test function | `MON-STATUS-UNCONFIGURED` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED` |
| Positive example | a run-scoped monitor deployed without secrets writes `unconfigured` probe rows, sends nothing, and `status` prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` with exit 1 |
| RED input | a monitor that cannot reach its channel must not look healthy |

SCENARIO_SUMMARY: A monitor deployed with no secrets records unconfigured rows, sends nothing, and status names the three missing secrets.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | the sink holds at least 1 message titled `holocron-monitor alive`. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR` |
| TC-2 | its body contains `probes 24h: ` followed by a number of at least 3. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR` |
| TC-3 | the `heartbeats` table holds a row whose `expected_every_s` is 180. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR` |
| TC-4 | the first status prints `monitor alive` and exits 0. | AC-2 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE` |
| TC-5 | the second status prints `monitor SILENT` with `last heartbeat` and exits 1. | AC-2 | error | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE` |
| TC-6 | `probe_results` holds 2 rows of class `unconfigured`. | AC-3 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED` |
| TC-7 | status prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` and exits 1. | AC-3 | error | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :93-106 — CAP-DEPL-01 failure modes: dead monitor means daily heartbeat silence is itself an alert
- .spec/prds/archive-fulcrum-split/ROADMAP.md :829-831 — OBL-ARCH-05-6: the sign of life comes from the watch, not from a person
- packages/archive/scripts/check-deploy-migrations.mjs :1-85 — a wrangler-driven operator script with exit codes; the pattern status.mjs follows
- packages/archive/src/index.ts :86-104 — the scheduled handler shape

## GUARDRAILS

**WRITE-ALLOWED**

- packages/monitor/src/heartbeat.ts (NEW)
- packages/monitor/src/index.ts (MODIFY)
- packages/monitor/scripts/status.mjs (NEW)
- AGENTS.md (MODIFY)
- packages/monitor/tests/integration/heartbeat.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/monitor/src/probe.ts, incident.ts, alert.ts and targets.ts - MON-003's
- packages/monitor/package.json, wrangler.jsonc, vitest configs and migrations - MON-001's
- packages/monitor/tests/integration/harness/** - MON-002's

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: 09-capability-chains.md (CAP-DEPL-01 failure modes), OBL-ARCH-05-6, 02-system-components.md (holocron-monitor row: daily heartbeat)
- **provide**: heartbeat-contract (a message titled `holocron-monitor alive` with `probes 24h: <N>` and `failed: <N>`, sent daily at 15:00 UTC by the cron `0 15 * * *`)
- **provide**: status command (`pnpm -C packages/monitor run status` with `--since <duration>`; exit 0 alive, 1 SILENT or UNCONFIGURED)
- **consume**: incident-alert-contract (MON-003 src/alert.ts sendAlert)
- **consume**: monitor-worker-entry (MON-003 src/index.ts scheduled dispatcher)
- **boundary_contract**: the heartbeat is posted by the monitor's scheduled handler on its own cron, never by a person or a test
- **boundary_contract**: silence is computed from the last heartbeats row and its expected_every_s, so a stopped cron is visible without a second watcher
- **boundary_contract**: rows older than 14 days are deleted by the heartbeat run so the monitor's D1 does not grow without bound

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DEPL-01 failure modes: dead monitor means daily heartbeat silence is itself an alert)
- .spec/prds/archive-fulcrum-split/ROADMAP.md (OBL-ARCH-05-6: the sign of life comes from the watch, not from a person)
- packages/archive/scripts/check-deploy-migrations.mjs (a wrangler-driven operator script with exit codes; the pattern status.mjs follows)

**Interaction notes**

- DISPATCH: MON-003's `index.ts` dispatches `* * * * *`; this task adds the branch for `env.HEARTBEAT_CRON`. Compare the cron string to the var, not to a literal, so the run-scoped monitors can run the heartbeat every 3 minutes.
- FIRST CONTACT: the sprint's last step runs `status` the day after the drill, on the operator's own machine, and expects a heartbeat under 26 hours old. OBL-ARCH-05-6 (the daily message arriving on schedule) is deferred in the roadmap's own Promise Map because a single sitting cannot show it; the step shows it after a day.

**Pattern:**

```
if (controller.cron === env.HEARTBEAT_CRON) return runHeartbeat(env); // counts from probe_results, then sendAlert('alive')
return runMinute(env);
```

**Pattern source:** packages/archive/src/index.ts lines 86-104; packages/archive/scripts/check-deploy-migrations.mjs

**Anti-pattern:** A heartbeat on a literal cron string; silence judged by the operator's clock only; an unconfigured monitor that reports alive.

## AGENT INSTRUCTIONS (TDD Flow)

Read MON-003's `index.ts` and `alert.ts` as it left them. Write `heartbeat.test.ts` first and run each case: they fail because there is no heartbeat branch and no `status` command. Save the RED output under `.tmp/MON-004/cycle-1/red/`, then write the branch and the command and turn them GREEN, saving under `.tmp/MON-004/cycle-1/green/`.

## TEST EXECUTION (change-aware)

Owner-authorized amendment, 2026-11-09. Policy: `brain/docs/CHANGE-AWARE-TESTING.md`. This repository's strategy: `docs/change-aware-testing.md`. What this task must prove is unchanged — the objective, AC-1 to AC-3, TC-1 to TC-7 and every assertion in them, the real-Worker verification services, the guardrails, the review criteria, the dependency on MON-003 and the gate steps. What this amendment governs is how much is run for each of them.

### Focused proof — one named case per AC, and the narrowest form this runner offers

| Case | Command | Proves |
|---|---|---|
| `MON-HEARTBEAT-FROM-MONITOR` | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR` | AC-1, TC-1, TC-2, TC-3 |
| `MON-SILENCE-VISIBLE` | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE` | AC-2, TC-4, TC-5 |
| `MON-STATUS-UNCONFIGURED` | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED` | AC-3, TC-6, TC-7 |

These commands are kept exactly as the AC table and the contract block state them, because they are already the strategy's preferred shape — a named case in one file — applied to the config that owns the file. `heartbeat.test.ts` is collected by the monitor's own node lane, `packages/monitor/vitest.config.ts` (`pnpm -C packages/monitor test:e2e`, `include: ['tests/integration/**/*.test.ts']`), not by any workspace project: `vitest.workspace.ts`'s `integration` lane includes `packages/platform/tests/integration/**` and root `tests/integration/**` only, and its `unit` lane includes neither, so `npx vitest run --project <lane> <file> -t <case>` would select nothing here. Running one `-t` token at a time is what keeps this from being a whole-file command: the file covers three ACs, and each token runs one of them. The workerd lane (`pnpm -C packages/monitor test:workerd`, `tests/integration/workerd/**`) does not collect this file and is not a substitute for any case.

### Affected regression — selected for the real diff, never assumed

`docs/change-aware-testing.md` measured `vitest related` on `packages/platform` paths only. Nothing below claims a selection or a saving that was not measured.

| Changed path | Selection attempt | Decision |
|---|---|---|
| `packages/monitor/src/heartbeat.ts` (NEW), `packages/monitor/src/index.ts` (MODIFY) | `pnpm -C packages/monitor exec vitest related --run src/heartbeat.ts src/index.ts` | **BLOCKED.** The strategy never exercised `related` against `packages/monitor/**`, so its mapping for these two files is unmeasured, and a zero selection is not "unaffected". Enclosing suite: `pnpm -C packages/monitor test:e2e`. |
| `packages/monitor/scripts/status.mjs` (NEW) | none can see it | **BLOCKED.** The cases spawn it by path (`node scripts/status.mjs`), so the module graph cannot reach it. The measured precedent is exact: `vitest related` on `packages/platform/src/cli/commands/hive.ts` answered "No test files found, exiting with code 0", and a zero-test exit 0 is never a pass. Enclosing suite: `pnpm -C packages/monitor test:e2e`. |
| `packages/monitor/tests/integration/heartbeat.test.ts` (NEW) | itself | **Executed.** A new case has no usable pass: RED, then GREEN, both run for real. |
| `AGENTS.md` (MODIFY) | none | Classified by effect rather than excluded by suffix: it is operator documentation and agent guidance, not a runtime input, so it selects no test. Its own contract — the three secret names and no values — is read in review against the scope gate. |

The affected regression is therefore the monitor's smallest enclosing suite with established coverage, `pnpm -C packages/monitor test:e2e`, run once on the final candidate after the last source edit of a cycle — not once per AC, and not again after a repair that changed nothing in the diff. If the final diff touches a shared input from the strategy's section 3, selection widens to that input's consumers, which here are both monitor lanes: `pnpm -C packages/monitor test:e2e` and `pnpm -C packages/monitor test:workerd` (the workerd lane builds `env` from `wrangler.jsonc`). Every such input — `package.json`, `wrangler.jsonc`, the vitest configs, the migrations — is WRITE-PROHIBITED in this task, so a diff that touches one has already failed the scope gate before it reaches this step.

### Schedule — no obligation hosts it

This task's `integration_obligations` is `[]`. There is no `available_after`, `required_by`, `recheck_on` or `recheck_paths` field to carry the affected-regression schedule, and this amendment does not invent an obligation to hold one. The schedule is the `AFFECTED regression` row of the ORCHESTRATOR VERIFICATION PROTOCOL below: it runs after the last source edit of a cycle, because it must see the final diff, and before that cycle's GREEN evidence is handed to review. Its invalidation input is the final `git diff`, so any source edit, repair or rebase re-arms it.

### Freshness — nothing here is reused

Each of the three cases deploys a run-scoped monitor to the operator's Cloudflare account with `wrangler`, reads a run-scoped sink over HTTP and reads a run-scoped D1. That is service-backed proof, so `docs/change-aware-testing.md` section 5 expires it without a source change: every cycle and every gate receipt runs it fresh, no earlier green is cited, and no retained artifact is edited to suggest it ran later. The gate receipt is exact-candidate, so a run from any other commit or tree satisfies nothing here. The RED and GREEN logs under `.tmp/MON-004/cycle-N/` each record their own command, exit and subject commit.

### Reporting

Each cycle's result and each gate result reports counts separately: **executed** (the named cases run this cycle), **reused** (none — no proof here is reusable), **unaffected** (with what established it; it supplies no new pass), **failed**, and **blocked** (the area and the reason — here the narrow `related` selection for the two source files and for `scripts/status.mjs`). No estimated saving is claimed: elapsed time and selected and executed counts only.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| GREEN AC-1 | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR` | exit 0 | with HEARTBEAT_EVERY_MINUTES set to 3 on the run-scoped monitor, the sink receives a message titled `holocron-monitor alive` carrying `probes 24h: <N>` with N at least 1, sent by the monitor's own cron |
| GREEN AC-2 | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE` | exit 0 | after the monitor's cron triggers are removed, `status` exits 1 with `monitor SILENT` once the last heartbeat is older than twice its expected interval, and exits 0 with `monitor alive` before that |
| GREEN AC-3 | `pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED` | exit 0 | a run-scoped monitor deployed without secrets writes `unconfigured` probe rows, sends nothing, and `status` prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` with exit 1 |
| AFFECTED regression (monitor `src` + `scripts/status.mjs`) | `pnpm -C packages/monitor test:e2e` | exit 0, and the log reports executed / reused / unaffected / failed / blocked | the monitor's whole node lane green on the final candidate: scope is every `packages/monitor/tests/integration/**` file, because the narrow selection is BLOCKED — `vitest related` is unmeasured for `src/heartbeat.ts` and `src/index.ts`, and `scripts/status.mjs` is path-spawned, so the module graph cannot see it (measured precedent: `packages/platform/src/cli/commands/hive.ts` answered "No test files found, exiting with code 0"). No `integration_obligations` entry hosts this schedule because the field is `[]`, so this row is the named fallback and no obligation was invented |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/monitor/src/heartbeat.ts packages/monitor/src/index.ts packages/monitor/scripts/status.mjs packages/monitor/tests/integration/heartbeat.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Scheduled-handler dispatch and an operator script over D1 in the Workers domain.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MON-004/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- The heartbeat was sent by the monitor's cron, with counts that match `probe_results`
- A monitor with its cron removed reads SILENT through the status command
- An unconfigured monitor never reads alive
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MON-003 (src/alert.ts sendAlert and the src/index.ts scheduled dispatcher this adds the heartbeat branch to)
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON (open owner questions): 1 (the alert receiver) for the real heartbeat message in gate steps and the first-contact step; question 2 (the drill window) for gate steps that read `status` after the drill. The automated proofs wait on none.

The first-contact step has no locked flow: it is the operator's own look at this machine, stopping before any write.

## Amendments

AMENDMENT 1 (2026-11-09) — test-execution scope only. Source: the owner's authorization recorded in `.spec/prds/archive-fulcrum-split/tasks/change-aware-replan-authorization.json` — "Yes — pause development and using kb-sprint-tasks-plan replan all open sprints/tasks following this guidance" — applied through `brain/docs/CHANGE-AWARE-TESTING.md` and this repository's own strategy, `docs/change-aware-testing.md`.

What changed:

- Added `## TEST EXECUTION (change-aware)`: the focused named-case proof (kept exactly as it was), the affected-regression selection with its measured limits, the schedule statement, the freshness rule and the reporting shape.
- Added one row to the ORCHESTRATOR VERIFICATION PROTOCOL table, `AFFECTED regression (monitor src + scripts/status.mjs)` running `pnpm -C packages/monitor test:e2e`, with its scope and the BLOCKED narrow selection it replaces.
- Recorded that the affected-regression schedule has no integration-obligation host, because `integration_obligations` is `[]`. No obligation was invented or added.
- Named the two source files and `packages/monitor/scripts/status.mjs` BLOCKED for narrow selection rather than unaffected.
- Recorded that every proof here is fresh per execution and exact-candidate, and that cycle and gate results report executed / reused / unaffected / failed / blocked separately.

What did not change: the objective; AC-1 to AC-3, TC-1 to TC-7 and every assertion in them; the real-Cloudflare verification services; the FIXTURES; the CRITICAL CONSTRAINTS; the GUARDRAILS (WRITE-ALLOWED and WRITE-PROHIBITED byte for byte); the review criteria; the dependency on MON-003; the REQUIREMENT-CONTRACT block; every `verify` command; and `SPRINT.md` and `human-flows.json`, which are untouched.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MON-004",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "monitor_stack_pages_ok": {
   "description": "A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are probed. The test acts only after the monitor's own cron has written a `probe_results` row of class `ok`.",
   "seed_method": "cli",
   "records": [
    "1 `probe_results` row of class `ok` written by the monitor's own cron",
    "0 messages held by the sink",
    "target mode `ok`"
   ]
  },
  "monitor_stack_unconfigured": {
   "description": "A run-scoped monitor Worker deployed by `openMonitorStack({ secrets: false })` with its D1 migrated and no secrets set, probing nothing it can reach.",
   "seed_method": "cli",
   "records": [
    "0 secrets on the Worker",
    "1 migrated D1 database"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ... WHEN leave the stack healthy for 5 minutes without any test action; read the sink and the `heartbeats` table THEN the sink holds at least 1 message titled `holocron-monitor alive`; its body contains `probes 24h: ` followed by a number of at least 3; the `heartbeats` table holds a row whose `expected_every_s` is 180",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/heartbeat.test.ts",
   "test_function": "MON-HEARTBEAT-FROM-MONITOR",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR",
   "positive_example": "with HEARTBEAT_EVERY_MINUTES set to 3 on the run-scoped monitor, the sink receives a message titled `holocron-monitor alive` carrying `probes 24h: <N>` with N at least 1, sent by the monitor's own cron",
   "red_input": "today no monitor exists, so no sign of life is ever sent",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/monitor-alert-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the heartbeat is sent by the test instead of the monitor, so the sink holds a message the monitor never sent",
      "the heartbeat branch is a no-op, so the sink stays empty past 3 minutes",
      "the heartbeat counts are hardcoded to 0"
     ],
     "red_input": "today no monitor exists, so no sign of life is ever sent"
    },
    "evidence": {
     "forms": [
      "event_log",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the scheduled handler itself posts a daily sign of life with real counts from probe_results",
     "examples": [
      "a `heartbeats` row written by the scheduled handler",
      "a body line `probes 24h: <N>`"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "leave the stack healthy for 5 minutes without any test action",
        "read the sink and the `heartbeats` table"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink holds at least 1 message titled `holocron-monitor alive`",
        "its body contains `probes 24h: ` followed by a number of at least 3",
        "the `heartbeats` table holds a row whose `expected_every_s` is 180"
       ],
       "must_not_observe": [
        "a heartbeat posted by the test process",
        "an empty sink after 5 minutes"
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
   "description": "GIVEN A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ... WHEN wait for 1 heartbeat message; run `node scripts/status.mjs` against the run-scoped monitor and note its exit code; remove the monitor's cron triggers with wrangler; wait 7 minutes and run status again THEN the first status prints `monitor alive` and exits 0; the second status prints `monitor SILENT` with `last heartbeat` and exits 1",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/heartbeat.test.ts",
   "test_function": "MON-SILENCE-VISIBLE",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE",
   "positive_example": "after the monitor's cron triggers are removed, `status` exits 1 with `monitor SILENT` once the last heartbeat is older than twice its expected interval, and exits 0 with `monitor alive` before that",
   "red_input": "a dead monitor and a healthy monitor both look quiet unless the last heartbeat time is compared with its expected interval",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/monitor-alert-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "status reads the clock of the test instead of the heartbeat row, so a dead monitor looks alive",
      "silence is never computed, so status exits 0 forever",
      "status ignores `expected_every_s` and is a no-op that prints a hardcoded line"
     ],
     "red_input": "a dead monitor and a healthy monitor both look quiet unless the last heartbeat time is compared with its expected interval"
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
     "range": "anything that proves a monitor whose cron stopped is reported SILENT by the status command",
     "examples": [
      "status reading `heartbeats.at` and `expected_every_s`"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "wait for 1 heartbeat message",
        "run `node scripts/status.mjs` against the run-scoped monitor and note its exit code",
        "remove the monitor's cron triggers with wrangler",
        "wait 7 minutes and run status again"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first status prints `monitor alive` and exits 0",
        "the second status prints `monitor SILENT` with `last heartbeat` and exits 1"
       ],
       "must_not_observe": [
        "`monitor alive` in the second status",
        "an exit code of 0 in the second status"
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
   "description": "GIVEN A run-scoped monitor Worker deployed by `openMonitorStack({ secrets: false })` with its D1 migrated and no secrets set, probing nothing it can reach. WHEN deploy the run-scoped monitor with no secrets; wait for 2 scheduled runs; run status THEN `probe_results` holds 2 rows of class `unconfigured`; status prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` and exits 1",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/heartbeat.test.ts",
   "test_function": "MON-STATUS-UNCONFIGURED",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED",
   "positive_example": "a run-scoped monitor deployed without secrets writes `unconfigured` probe rows, sends nothing, and `status` prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` with exit 1",
   "red_input": "a monitor that cannot reach its channel must not look healthy",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/monitor-alert-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a missing secret is treated as a healthy probe, so status says alive",
      "a missing secret throws before any row is written, so status finds no rows",
      "the status text omits the secret names"
     ],
     "red_input": "a monitor that cannot reach its channel must not look healthy"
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
     "range": "anything that proves a monitor without its secrets records `unconfigured` and says which secrets are missing",
     "examples": [
      "`probe_results` rows of class `unconfigured`"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_unconfigured",
      "action": {
       "actor": "operator",
       "steps": [
        "deploy the run-scoped monitor with no secrets",
        "wait for 2 scheduled runs",
        "run status"
       ]
      },
      "end_state": {
       "must_observe": [
        "`probe_results` holds 2 rows of class `unconfigured`",
        "status prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` and exits 1"
       ],
       "must_not_observe": [
        "`monitor alive`",
        "an exit code of 0"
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
   "description": "the sink holds at least 1 message titled `holocron-monitor alive`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR",
   "positive_example": "with HEARTBEAT_EVERY_MINUTES set to 3 on the run-scoped monitor, the sink receives a message titled `holocron-monitor alive` carrying `probes 24h: <N>` with N at least 1, sent by the monitor's own cron"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "its body contains `probes 24h: ` followed by a number of at least 3.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR",
   "positive_example": "with HEARTBEAT_EVERY_MINUTES set to 3 on the run-scoped monitor, the sink receives a message titled `holocron-monitor alive` carrying `probes 24h: <N>` with N at least 1, sent by the monitor's own cron"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "the `heartbeats` table holds a row whose `expected_every_s` is 180.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-HEARTBEAT-FROM-MONITOR",
   "positive_example": "with HEARTBEAT_EVERY_MINUTES set to 3 on the run-scoped monitor, the sink receives a message titled `holocron-monitor alive` carrying `probes 24h: <N>` with N at least 1, sent by the monitor's own cron"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "the first status prints `monitor alive` and exits 0.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE",
   "positive_example": "after the monitor's cron triggers are removed, `status` exits 1 with `monitor SILENT` once the last heartbeat is older than twice its expected interval, and exits 0 with `monitor alive` before that"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "the second status prints `monitor SILENT` with `last heartbeat` and exits 1.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-SILENCE-VISIBLE",
   "positive_example": "after the monitor's cron triggers are removed, `status` exits 1 with `monitor SILENT` once the last heartbeat is older than twice its expected interval, and exits 0 with `monitor alive` before that"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`probe_results` holds 2 rows of class `unconfigured`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED",
   "positive_example": "a run-scoped monitor deployed without secrets writes `unconfigured` probe rows, sends nothing, and `status` prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` with exit 1"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "status prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` and exits 1.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/heartbeat.test.ts -t MON-STATUS-UNCONFIGURED",
   "positive_example": "a run-scoped monitor deployed without secrets writes `unconfigured` probe rows, sends nothing, and `status` prints `monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)` with exit 1"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/monitor/src/heartbeat.ts (NEW)",
   "packages/monitor/src/index.ts (MODIFY)",
   "packages/monitor/scripts/status.mjs (NEW)",
   "AGENTS.md (MODIFY)",
   "packages/monitor/tests/integration/heartbeat.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/monitor/src/probe.ts, incident.ts, alert.ts and targets.ts - MON-003's",
   "packages/monitor/package.json, wrangler.jsonc, vitest configs and migrations - MON-001's",
   "packages/monitor/tests/integration/harness/** - MON-002's"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": []
}
-->

## Handoff

```json
{
  "task": "MON-004",
  "commit_sha": "54c57b7e76bbfb02116d1706a297cc6c690b77bf",
  "done": "Finished the gates the expired token had blocked, at the committed candidate f593534ea, one case at a time against real Workers on the operator's account. `MON-HEARTBEAT-FROM-MONITOR` exit 0: the sink held two `holocron-monitor alive/accepted` messages, the newest carried `probes 24h: 6` and `failed: 0`, the `heartbeats` row carried `expected_every_s=180` and `probes_24h=6`, the row's `at` (17:18:09.770Z) sat 615 ms before the message's arrival (17:18:10.385Z), and the cadence check held (`heartbeats_before_window=2`, `heartbeats_after_window=2` over 130 s, `pages_probes=5`). `MON-SILENCE-VISIBLE` exit 0: `alive_exit=0 alive_verdict=monitor alive`, then after the cron triggers were removed `silent_exit=1 silent_verdict=monitor SILENT (last heartbeat 2026-11-10T17:33:05.742Z, 0 h ago)` with `heartbeats_rows=2 expected_every_s=180`. `MON-STATUS-SINCE` exit 0: `status_exit=0`, `status_verdict=monitor alive`, `status_window_line=probes since 30m: 2 (failed 0)`, and the count sat between the rows the status could see (`probe_rows_in_30m_at_status=1`) and the rows that exist (`probe_rows_in_30m_now=2`) — the fresh-read bounds were load-bearing. `MON-STATUS-UNCONFIGURED` exit 0: `probe_rows_after_deploy=4`, `unconfigured_rows=4`, `unconfigured_targets=[\"pages\",\"door\"]`, `other_class_rows=0`, `sink_messages=0`, `status_exit=1`, `status_verdict=monitor UNCONFIGURED (missing: ALERT_WEBHOOK_URL, CANARY_URL, DOOR_PROBE_KEY)`. Two account faults were retried and are not product verdicts: one `spawnSync … EACCES` while reading probe rows, and one `Authentication error [code: 10000]` / `Max auth failures reached [code: 9109]` during a teardown, which left resources that I then deleted. The account is clean (0 `hm-e2e` Workers, 0 `hm-e2e` D1 databases), biome, root typecheck and fallow:boundaries exit 0 at f593534ea, and `git diff --name-only main...HEAD` is exactly the five WRITE-ALLOWED paths.",
  "deviations": [
    "The RED paths for AC-1, AC-2, AC-3 and TC-1..TC-7 are `implementer-cycle-1/red/…` (the task's start state, where the heartbeat branch and the status command did not exist); only `MON-STATUS-SINCE` has a cycle-2 RED, because its behavior was absent at the pre-fix candidate rather than at the task's start.",
    "AC-3's \"2 rows\" is asserted as one row per target per run with no other class, plus the two targets' counts differing by at most the one run in flight; two runs produce four rows.",
    "AC-1's cadence assertion is a row-count check (a window shorter than one heartbeat period adds no row, and heartbeats < page probes), not a boundary check; a boundary assertion was written first and removed unrun because the measured first tick lands ~45 s into its minute.",
    "AC-1 reads the NEWEST heartbeat message and pairs it with the row closest in time to its arrival; taking the first message paired a two-probe heartbeat with a later row and failed once a second heartbeat had landed.",
    "The `--since` window read moved out of the verdict's try, so a future failure of that one aggregate is a stderr diagnostic and a missing line rather than a false SILENT.",
    "Two account faults were retried and are not counted as verdicts: `spawnSync /Users/justinrich/.nvm/versions/node/v24.14.0/bin/node EACCES` while reading probe rows, and `Authentication error [code: 10000]` / `Max auth failures reached [code: 9109]` during a teardown. The resources that teardown left behind were deleted by hand once auth returned."
  ],
  "concerns": [
    "The operator's OAuth token expires on a fixed clock and cannot be refreshed non-interactively; this task lost two runs to expiry and one to a 9109 lockout. A `CLOUDFLARE_API_TOKEN` in the environment, or a documented `wrangler login` step before the lane, would make it resumable.",
    "A monitor whose webhook is set but broken still reads `monitor alive`, because the heartbeat row is written before the message is sent. That is deliberate (the row records that the cron ran) but it is a gap the contract does not close.",
    "The first heartbeat tick of a freshly deployed Worker is not punctual (measured 45-50 s into its minute), so any future assertion about cron punctuality will be flaky; cadence must be judged by counts over a window.",
    "`status` reads the Worker's secret list with `wrangler secret list --name`, which needs the Worker to exist; a monitor that was never deployed reports `monitor SILENT (last heartbeat unknown: …)` rather than a fourth verdict, because the contract names only three."
  ],
  "findings": [
    "The `--since` fix is proven twice: on a real local D1 with the package's own migration the fixed query returns `{probes: 3, failed: 1}` while the old unbound query returns `Wrong number of parameter bindings for SQL query`, and on the real account `status --since 30m` prints `probes since 30m: 2 (failed 0)` with exit 0.",
    "The status's window count can exceed a snapshot taken just before it ran (measured: 1 row at the snapshot, 2 counted by the status), which is why the case's bounds read the rows again after the status instead of trusting the pre-status snapshot.",
    "The heartbeat's newest message and the newest `heartbeats` row are the same invocation: measured 615 ms apart (17:18:09.770Z row, 17:18:10.385Z arrival).",
    "A Cloudflare auth burst produces `10000 Authentication error` and then `9109 Max auth failures reached`; the lockout clears in about five minutes and the same commands then succeed.",
    "The run-scoped monitor with `DOOR_PROBE_URL` removed records `door unconfigured` every minute and still reads `monitor alive`, which is the fixture the AC-2 GIVEN describes."
  ],
  "scope_impact": [],
  "feedback": [
    "The lane's cost is cron propagation plus the silence window: AC-1 12 min, AC-2 17 min, MON-STATUS-SINCE 10 min, MON-STATUS-UNCONFIGURED 13 min on the final candidate. Serializing the cases is mandatory on this account.",
    "A credential that survives a multi-hour run (a `CLOUDFLARE_API_TOKEN`) would remove the single largest source of lost runs in this task.",
    "The harness's `openMonitorStack()` still has no `secrets: false` and no cron/var override; both fixtures in this task build their own deploy, and a future task will hit the same wall."
  ]
}
```
