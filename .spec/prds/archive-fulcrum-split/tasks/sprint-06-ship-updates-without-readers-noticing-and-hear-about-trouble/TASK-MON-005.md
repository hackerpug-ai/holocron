# MON-005 — One scripted rehearsal proves a refused archive upload, a hive stop and start, a wrong-content page and a door-only break against real throwaway Workers

> Sprint: [`sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: A
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P1
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** Nothing runs the whole sequence UC-ARCH-05 describes. A refused archive upload, a Fulcrum stop and start, a wrong-content page and a door-only break have each a proof, and none shows them holding together while a reader polls.

**Why it matters.** J-OPERATE covers UC-ARCH-05. Gate step 14 runs this proof as a rehearsal on throwaway Workers before the production legs touch anything real, and the journey obligation makes it a post-integration check.

**Current.** The monitor, the harness, the promotion command, the door probe and `holo hive` all arrive from other tasks. `packages/archive/tests/sprint-06/` does not exist yet.

**Desired.** One test file, `j-operate.e2e.test.ts`, with the journey `J-OPERATE` and a negative control for its own observer, that runs on a run-scoped monitor stack, a run-scoped door Worker and Sprint 03's private hive on `kamino`.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Run the journey on run-scoped Workers from `openMonitorStack({ door: true })` (MON-002) and the Sprint 03 private hive world on `kamino`, never on production.
- MUST: Start a poll of the target's `/d/canary` page every 10 seconds before the first leg and keep it running to the last; every sample is recorded as `<UTC time> <status>`.
- MUST: Leg 1: run the promote command (SHIP-001) against the run-scoped door Worker with `--var 'PUBLIC_DOCS_ORIGIN: '` and read `PROMOTION REFUSED`. Leg 2: `holo hive stop`, `scripts/hive-release.sh`, `holo hive start` on the private hive. Leg 3: set the target to mode `wrong`, wait for the message, set it back. Leg 4: deploy a version of the run-scoped door Worker with a blank public address, wait for the message, roll it back.
- MUST: Assert the poll file holds at least 60 lines and none with a status other than 200, exactly one `holocron: WRONG CONTENT` and one `holocron: DOOR` message, each received within 300 seconds of its break, none titled `holocron: PAGES`, and exactly two `holocron: RECOVERED` messages.
- MUST: Also carry the task-local proof `OPERATE-POLLER-NEGATIVE-CONTROL`: with the target in mode `down` for 30 seconds the poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered.
- NEVER: A stubbed poll, a fixed result file or a skipped leg: the journey fails closed if any dependency is missing.
- NEVER: A call to the production canary, door or website: this proof breaks only run-scoped Workers.
- NEVER: A manual cron route or a direct write to the monitor's tables.
- NEVER: Naming or reading a holdout scenario.
- STRICTLY: Name the journey case `J-OPERATE` at the start of its `it()` title and the control `OPERATE-POLLER-NEGATIVE-CONTROL`; the vitest filter `-t J-OPERATE` must not select the control.
- STRICTLY: Fail closed when `PLATFORM_IT` is not `1`, when `kamino` does not answer through `hc exec`, or when wrangler is not logged in.
- STRICTLY: Delete every run-scoped Worker, database and client on every terminal path.

## SPECIFICATION

**Objective:** Own the post-integration proof of J-OPERATE: one scripted rehearsal that holds a page poll at zero failures through a refused archive upload and a Fulcrum stop and start, and that raises exactly one correctly named message per break.

**Success state:** `J-OPERATE` passes on the trunk: the poll holds at least 60 samples with 0 failures, `PROMOTION REFUSED` is printed, the private hive stops and starts, the sink holds one `holocron: WRONG CONTENT`, one `holocron: DOOR` and two `holocron: RECOVERED` messages and none titled `holocron: PAGES`. `OPERATE-POLLER-NEGATIVE-CONTROL` passes on its own.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **operate_drill_stack** (cli): A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002) with the monitor probing the target's `/d/canary` page and a run-scoped door Worker (the archive door deployed from this tree under `hm-e2e-<run>-door` with the preview bindings), a private hive on kamino from the Sprint 03 harness, and the sink as the alert channel. The test acts only after a successful scheduled probe of both targets.
  - 1 `probe_results` row of class `ok` per target
  - 1 running private hive
  - 0 messages in the sink

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The drill's poll records a 503 when the page is down [PRIMARY]

**GIVEN** A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002) with the monitor probing the target's `/d/canary` page and a run-scoped door Worker (the archive door deployed from this tree under `hm-e2e-<run>-door` with the preview bindings), a private hive on kamino from the Sprint 03 harness, and the sink as the ...  
**WHEN** start the poll against the target; set the target to mode `down` for 30 seconds, then back to `ok`; stop the poll and count lines by status  
**THEN** at least 2 poll lines carry status `503`; the lines before and after the break carry status `200`; consecutive lines are 10 seconds apart, give or take 2 seconds

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-06/j-operate.e2e.test.ts` |
| Test function | `OPERATE-POLLER-NEGATIVE-CONTROL` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account (a run-scoped monitor, target page, sink and door Worker), the real promote command, a real MCP client, and the real `holo hive stop|start` against a private hive on kamino built by the Sprint 03 harness |
| Surface policy | `.spec/e2e-policy/operate-journey-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL` |
| Positive example | with the target set to mode `down` for 30 seconds the drill's poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered |
| RED input | a drill whose observer cannot fail proves nothing: the zero-failure count must be able to turn non-zero |

SCENARIO_SUMMARY: The poll runs against the throwaway target while the test sets mode `down` for 30 seconds and counts the 503 lines it recorded.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-2 — J-OPERATE: a refused promotion, a hive stop/release/start, a wrong-content page and a door-only break hold the poll at zero failures and raise exactly one correctly named message per break [JOURNEY]

**GIVEN** A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002) with the monitor probing the target's `/d/canary` page and a run-scoped door Worker (the archive door deployed from this tree under `hm-e2e-<run>-door` with the preview bindings), a private hive on kamino from the Sprint 03 harness, and the sink as the alert channel; the poll has been running every 10 seconds since before the first leg and records `<UTC time> <status>` per sample  
**WHEN** the drill runs its four legs in order: (1) the promote command (SHIP-001) against the run-scoped door Worker with `--var 'PUBLIC_DOCS_ORIGIN: '` and the operator reads `PROMOTION REFUSED`; (2) `holo hive stop`, `scripts/hive-release.sh`, `holo hive start` on the private hive; (3) the target is set to mode `wrong`, waits for the message and is set back; (4) a version of the run-scoped door Worker with a blank public address is deployed, waits for the message and is rolled back  
**THEN** the poll file holds at least 60 lines and 0 with a status other than 200; the sink holds exactly one `holocron: WRONG CONTENT` and one `holocron: DOOR`, each received within 300 seconds of its break, exactly two `holocron: RECOVERED`, and none titled `holocron: PAGES`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `J-OPERATE` |
| Test file | `packages/archive/tests/sprint-06/j-operate.e2e.test.ts` |
| Test function | `J-OPERATE` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account (a run-scoped monitor, target page, sink and door Worker), the real promote command, a real MCP client, and the real `holo hive stop|start` against a private hive on kamino built by the Sprint 03 harness |
| Surface policy | `.spec/e2e-policy/operate-journey-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| Positive example | the four legs run in order; the poll records 0 non-200 lines and the sink holds one WRONG CONTENT, one DOOR and two RECOVERED messages, none PAGES |
| RED input | today there is no monitor, no promote command and no `holo hive`, so the journey fails at its first leg |

SCENARIO_SUMMARY: The poll runs through a refused promotion, a hive stop/release/start, a wrong-content page and a door-only break; the sink must hold exactly one correctly named message per break.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | at least 2 poll lines carry status `503`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL` |
| TC-2 | the lines before and after the break carry status `200`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL` |
| TC-3 | consecutive lines are 10 seconds apart, give or take 2 seconds. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL` |
| TC-4 | the poll file holds at least 60 lines and 0 with a status other than 200. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-5 | a refused promotion prints `PROMOTION REFUSED` and raises no message. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-6 | a hive stop/release/start raises no message. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-7 | the wrong-content leg raises exactly one `holocron: WRONG CONTENT` within 300 seconds. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-8 | the door-only break raises exactly one `holocron: DOOR` within 300 seconds. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-9 | exactly two `holocron: RECOVERED` and none titled `holocron: PAGES`. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |

## READING LIST (canonical pattern first)

- .spec/scenarios/journeys/J-OPERATE.scenario.md :1-18 — the journey's promise
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :55-58 — T-ARCH-019 to T-ARCH-022
- .spec/prds/archive-fulcrum-split/tasks/sprint-03-fulcrum-runs-on-its-own/TASK-HIVE-008.md :1-60 — holo hive start and stop and the private hive world (host now kamino through Herdr)
- packages/web/scripts/poll-circulating-token.sh :1-34 — the existing poller and its output grammar

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/sprint-06/j-operate.e2e.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/monitor/**, packages/web/** and packages/platform/** - other tasks' code; this task imports and runs it
- packages/archive/scripts/** and packages/archive/src/** - SHIP-001's and Sprint 02's
- packages/archive/tests/sprint-06/ files other than j-operate.e2e.test.ts

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05, J-OPERATE, T-ARCH-019, T-ARCH-020, T-ARCH-021, T-ARCH-022
- **provide**: J-OPERATE post-integration proof (tests/sprint-06/j-operate.e2e.test.ts); the operator runs it as the rehearsal step before touching production
- **consume**: holo hive start|stop (sprint-03 HIVE-008) and the private hive harness (sprint-03 HIVE-004)
- **consume**: openMonitorStack (MON-002)
- **consume**: promote command (SHIP-001)
- **consume**: monitor Worker (MON-003, MON-004)
- **consume**: probeDoor (DPRB-001)
- **consume**: check:candidate-door (DPRB-002)
- **boundary_contract**: the rehearsal runs on run-scoped Workers and a private hive: it never breaks production; the production break is the human gate

## DESIGN / CODE PATTERN

**References**

- .spec/scenarios/journeys/J-OPERATE.scenario.md (the journey's promise)
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-ARCH-019 to T-ARCH-022)
- .spec/prds/archive-fulcrum-split/tasks/sprint-03-fulcrum-runs-on-its-own/TASK-HIVE-008.md (holo hive start and stop and the private hive world (host now kamino through Herdr))

**Interaction notes**

- OBLIGATION: this task owns the journey obligation IO-J-OPERATE. It becomes due when every task in `available_after` has landed; until then the review reports the journey DEFERRED.
- HIVE: the private hive world and `holoHive()` come from Sprint 03 (HIVE-004), on host `kamino` through Herdr (`hc exec --on kamino`). This task consumes them as a harness, not as a dependency.
- TIME: the run takes about 25 minutes. Set the test timeout to 40 minutes.

**Pattern:**

```
const stack = await openMonitorStack({ door: true });
const poll = startPoll(stack.target.url + '/d/canary', { everySeconds: 10 });
// legs: refused promotion, hive stop/release/start, wrong content, door break
const lines = await poll.stop();
```

**Pattern source:** packages/archive/tests/sprint-01/door018-reference-flow.e2e.test.ts lines 1-60; packages/web/scripts/poll-circulating-token.sh

**Anti-pattern:** A journey that seeds the sink with the expected messages; a poll that never records a status; a drill that breaks production.

## AGENT INSTRUCTIONS (TDD Flow)

Read the other Sprint 06 tasks' handoffs first. Write `j-operate.e2e.test.ts` with the control case first and capture its RED. Then capture the journey's RED with `run_flow.py --expect red` once the pieces it needs exist, and turn both GREEN with the locked commands. Never replace a missing piece with a stand-in: report the task blocked with the failing leg instead.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED J-OPERATE | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble --flow J-OPERATE --expect red` | exit non-zero: today there is no monitor, no promote command and no `holo hive` | the trunk before the pieces the journey needs have landed, with the test written |
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL` | exit 0 | with the target set to mode `down` for 30 seconds the drill's poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered |
| GREEN J-OPERATE | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` | exit 0 once every task in available_after has landed | the poll file holds 0 non-200 lines and the sink holds one WRONG CONTENT, one DOOR and two RECOVERED messages |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/tests/sprint-06/j-operate.e2e.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |
| affected regression (when `IO-J-OPERATE` is re-armed) | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE`, then the selections named under **Affected regression (change-aware selection)** for the inputs the change touched | exit 0 for the obligation command; every selection reported **executed** or **BLOCKED** with its enclosing suite named, and no zero-test exit counted as a pass | the re-armed obligation passes, the monitor suites run, and the promotion-command and canary areas are reported BLOCKED with their fallbacks named instead of `unaffected` |

**Affected regression (change-aware selection).** The per-AC and per-TC commands on this page and in the contract block stay the proof of each named behaviour; none of them is replaced by a broader command, and none is ever widened to its whole file. This section plans the other half of the policy — what runs after a change to an input this proof depends on — and it is scheduled on the obligation this task already owns, `IO-J-OPERATE`, through that obligation's existing `recheck_on` and `recheck_paths`. No second obligation and no new field is added.

**When the obligation is re-armed, in this order:** (1) the obligation's own locked command, `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE`; (2) the selections below, for the inputs the change actually touched. Nothing in this table replaces step 1 or any per-AC command.

| Changed input | Selection and what runs | How it is reported |
|---|---|---|
| `packages/monitor/src/**` (the monitor source tree) | No root vitest project includes the monitor's suites, and the project strategy (`docs/change-aware-testing.md` §1, §2) measured no `related` mapping for this package, so a `related` result here would be an unmeasured selection and none of it is drawn as an exclusion. The enclosing suites run: `pnpm -C packages/monitor test:e2e` (its own `vitest.config.ts`) and `pnpm -C packages/monitor test:workerd` (its `vitest.workers.config.ts`). | The suites are **executed**; the selection is **BLOCKED** (unmeasured for this package), never `unaffected`. |
| `packages/archive/scripts/promote-archive.mjs` (the promotion command) | A test spawns this script by path, which the module graph does not follow: the strategy's measured precedent `packages/platform/src/cli/commands/hive.ts` returned `No test files found, exiting with code 0`, and a zero-test exit 0 is never a pass. The enclosing proof that actually runs the command is this file's own journey case, so step 1 above is also the fallback. | **BLOCKED** for selection, with step 1's exit and observation recorded as the executed proof. |
| `packages/web/scripts/canary-page.mjs` (the canary script) | Its coverage lives in the Playwright web e2e lane, which is not a vitest project; the hosted workflow cannot be claimed from this workstation (strategy §6: the GitHub remote is unreachable). The fallback is `.github/workflows/e2e-web.yml`, run by dispatch once a push path exists. | **BLOCKED**, with the workflow named and the reason stated; never `unaffected`. |
| `packages/archive/tests/sprint-06/j-operate.e2e.test.ts`, `packages/archive/vitest.config.ts`, `packages/archive/package.json` | This file covers two cases, so both named cases rerun — `-t OPERATE-POLLER-NEGATIVE-CONTROL` (AC-1, TC-1 to TC-3) and `-t J-OPERATE` (AC-2, TC-4 to TC-9) — and never the file as a whole. | **Executed**, fresh. |
| A shared runner or binding input: `vitest.workspace.ts`, the root `package.json`, `pnpm-lock.yaml`, `lefthook.yml`, `packages/archive/wrangler.jsonc`, `packages/monitor/wrangler.jsonc` | The strategy's §3 rule applies: a change to one of these runs its consumers, not one file. Run the rows above for the package whose input changed. | **Executed** for what ran; **BLOCKED** for any area that could not run, with its reason. |

**What this schedule uses, and what it does not claim.** The selector form the strategy verifies is `npx vitest related --run --project <lane> <changed source files…>`, and its three measured results are the only ones this plan relies on: `packages/platform/src/fleet/manifest.ts` selected 108 files and 477 tests (a central module selects nearly the whole suite, so the enclosing lane is the honest choice there), while `packages/platform/src/migrate/counts.ts` and `packages/platform/src/cli/commands/hive.ts` both printed `No test files found, exiting with code 0`. None of this task's changed inputs was measured, so no row claims a saving and no area is called `unaffected`; `unaffected` supplies no new pass. A selection that returns zero tests is reported **BLOCKED** with its reason.

**Freshness.** Every `PLATFORM_IT=1` lane and every human-gate step is fresh per execution, and a gate receipt is exact-candidate. This journey deploys run-scoped Workers and a private hive on `kamino`, so nothing it observes survives the run: no earlier green is cited for `J-OPERATE`, `OPERATE-POLLER-NEGATIVE-CONTROL` or any regression run in this table — not from an earlier cycle of this task and not from another lane's proof. `reused` is not available to this task.

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: The journey crosses the monitor, the promotion command and the hive on real Workers; it is a Workers-domain end-to-end proof.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/MON-005/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- no stub, no mock, no skipped test and no fake success anywhere in the diff
- the affected-regression run reports `executed`, `reused`, `unaffected`, `failed` and `blocked` counts separately; a selection that returns no tests is recorded `BLOCKED` with its reason, and no saving is claimed that was not measured
- the `J-OPERATE` and `OPERATE-POLLER-NEGATIVE-CONTROL` runs, and every regression run, are fresh: the journey deploys run-scoped Workers and a private hive, so no earlier green is cited

## REVIEW CRITERIA

- Every leg ran against real run-scoped Workers and the real private hive, with no recorded or injected result
- The negative control makes the poll record a 503
- The sink counts are exact: one WRONG CONTENT, one DOOR, two RECOVERED, no PAGES
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** none
- **Blocks:** none

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON (open owner questions): question 2, the production drill window, for the production steps that follow this rehearsal (this proof itself touches no production); question 1, the alert receiver, for the same steps only.

FUSION: the hive host is `kamino` through Herdr (F1). The rehearsal is gate step 14, which is why this task is not dark (F6). HUPD-001 and this task stay two records: HUPD-001 owns the one core flow on Sprint 03's private world; this task owns the journey across every leg (F7).

The production pages-down leg is not part of this journey (F4): pages-down is proven by FLOW-ARCH05-health-alert-pages on throwaway Workers.

## Amendments

AMENDMENT 1 (2026-11-09) — the test-execution scope and its affected-regression schedule, not the task. Authorization: the owner's plan amendment, in their own words "pause development and using kb-sprint-tasks-plan replan all open sprints/tasks following this guidance", recorded as `kb-plan-amendment/v1` `test_execution_amendment` in `.spec/prds/archive-fulcrum-split/tasks/change-aware-replan-authorization.json` for this sprint's `MON-004` and `MON-005`; the policy applied is `~/Projects/brain/docs/CHANGE-AWARE-TESTING.md` with this repository's `docs/change-aware-testing.md`.

What changed: (a) the ORCHESTRATOR VERIFICATION PROTOCOL table gains one row, "affected regression (when `IO-J-OPERATE` is re-armed)", which runs the obligation's own locked command first and then the selections for the inputs a change touched — the per-AC and per-TC commands are untouched; (b) a new section inside that protocol, "Affected regression (change-aware selection)", records the strategy's measured selection behaviour, names the fallback that runs for each input this proof consumes, and marks the monitor-source, promotion-command and canary areas BLOCKED for selection with their enclosing suites named instead of `unaffected`; (c) `IO-J-OPERATE`, the obligation this task already owns, carries the schedule: `recheck_on` gains `MON-001` (the owner of `packages/monitor/wrangler.jsonc` and the monitor's deploy unit — a shared binding and runner input under strategy §3, and the only owner of an input in this regression set that `available_after` does not already name), and `recheck_paths` gains `packages/monitor/vitest.config.ts`, `packages/monitor/vitest.workers.config.ts`, `packages/monitor/package.json`, `packages/monitor/wrangler.jsonc`, `packages/archive/vitest.config.ts` and `packages/archive/package.json` — the configs and package manifests whose change moves the runner or the bindings that both the named cases and the fallback suites run under; (d) EVIDENCE GATES gains the report shape (executed, reused, unaffected, failed, blocked; no unmeasured saving; no zero-test pass) and the freshness rule for the journey's run-scoped Workers and private hive.

What did NOT change: the objective and success state, AC-1 and AC-2 with TC-1 to TC-9 and every assertion in them, the scenarios with their negative controls and build proofs, the fixtures, the real-service requirement (real throwaway Cloudflare Workers, the real promote command, a real MCP client, and the real `holo hive stop|start` against the private hive on `kamino`), the guardrails, the review criteria, the `J-OPERATE` journey and its flow ref, the obligation's requirement IDs, verify command, expected observation, `required_by`, `available_after` and `owner_bindings`, and every human-gate step in `SPRINT.md` and `human-flows.json` (steps 14 and 15–42 keep their wording). No new obligation and no new field exists, and no code change is implied.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MON-005",
 "task_type": "FEATURE",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "operate_drill_stack": {
   "description": "A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002) with the monitor probing the target's `/d/canary` page and a run-scoped door Worker (the archive door deployed from this tree under `hm-e2e-<run>-door` with the preview bindings), a private hive on kamino from the Sprint 03 harness, and the sink as the alert channel. The test acts only after a successful scheduled probe of both targets.",
   "seed_method": "cli",
   "records": [
    "1 `probe_results` row of class `ok` per target",
    "1 running private hive",
    "0 messages in the sink"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002) with the monitor probing the target's `/d/canary` page and a run-scoped door Worker (the archive door deployed from this tree under `hm-e2e-<run>-door` with the preview bindings), a private hive on kamino from the Sprint 03 harness, and the sink as the ... WHEN start the poll against the target; set the target to mode `down` for 30 seconds, then back to `ok`; stop the poll and count lines by status THEN at least 2 poll lines carry status `503`; the lines before and after the break carry status `200`; consecutive lines are 10 seconds apart, give or take 2 seconds",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-06/j-operate.e2e.test.ts",
   "test_function": "OPERATE-POLLER-NEGATIVE-CONTROL",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL",
   "positive_example": "with the target set to mode `down` for 30 seconds the drill's poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered",
   "red_input": "a drill whose observer cannot fail proves nothing: the zero-failure count must be able to turn non-zero",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account (a run-scoped monitor, target page, sink and door Worker), the real promote command, a real MCP client, and the real `holo hive stop|start` against a private hive on kamino built by the Sprint 03 harness",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operate-journey-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account (a run-scoped monitor, target page, sink and door Worker), the real promote command, a real MCP client, and the real `holo hive stop|start` against a private hive on kamino built by the Sprint 03 harness",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the poll never records a status, so every drill passes with a count of 0 failures",
      "the poll swallows non-200 answers",
      "the poll interval is not 10 seconds, so the T-ARCH-019 cadence is not honoured",
      "the poll file is empty or hardcoded to 200 lines"
     ],
     "red_input": "a drill whose observer cannot fail proves nothing: the zero-failure count must be able to turn non-zero"
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the drill's 10-second poll records a 503 when the page is down",
     "examples": [
      "a poll file with lines `<UTC time> 503`"
     ]
    },
    "cases": [
     {
      "start_ref": "operate_drill_stack",
      "action": {
       "actor": "operator",
       "steps": [
        "start the poll against the target",
        "set the target to mode `down` for 30 seconds, then back to `ok`",
        "stop the poll and count lines by status"
       ]
      },
      "end_state": {
       "must_observe": [
        "at least 2 poll lines carry status `503`",
        "the lines before and after the break carry status `200`",
        "consecutive lines are 10 seconds apart, give or take 2 seconds"
       ],
       "must_not_observe": [
        "a poll file with 0 lines of status 503",
        "an empty poll file"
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
   "description": "at least 2 poll lines carry status `503`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL",
   "positive_example": "with the target set to mode `down` for 30 seconds the drill's poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "the lines before and after the break carry status `200`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL",
   "positive_example": "with the target set to mode `down` for 30 seconds the drill's poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "consecutive lines are 10 seconds apart, give or take 2 seconds.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t OPERATE-POLLER-NEGATIVE-CONTROL",
   "positive_example": "with the target set to mode `down` for 30 seconds the drill's poll records at least 2 lines with status 503, so a zero-failure result can only mean the page answered"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/sprint-06/j-operate.e2e.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/monitor/**, packages/web/** and packages/platform/** - other tasks' code; this task imports and runs it",
   "packages/archive/scripts/** and packages/archive/src/** - SHIP-001's and Sprint 02's",
   "packages/archive/tests/sprint-06/ files other than j-operate.e2e.test.ts"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": [
  {
   "id": "IO-J-OPERATE",
   "owner_task_id": "MON-005",
   "flow_ref": "J-OPERATE",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for J-OPERATE exits 0 on the trunk, with the poll holding 0 failures and one `holocron: WRONG CONTENT`, one `holocron: DOOR` and two `holocron: RECOVERED` messages in the sink.",
   "available_after": [
    "DPRB-001",
    "DPRB-002",
    "HUPD-001",
    "MON-002",
    "MON-003",
    "MON-004",
    "MON-005",
    "RDR-001",
    "RDR-002",
    "RDR-003",
    "SHIP-001",
    "SHIP-002"
   ],
   "required_by": [],
   "recheck_on": [
    "MON-001"
   ],
   "recheck_paths": [
    "packages/monitor/src/**",
    "packages/monitor/vitest.config.ts",
    "packages/monitor/vitest.workers.config.ts",
    "packages/monitor/package.json",
    "packages/monitor/wrangler.jsonc",
    "packages/archive/scripts/promote-archive.mjs",
    "packages/archive/vitest.config.ts",
    "packages/archive/package.json",
    "packages/archive/tests/sprint-06/j-operate.e2e.test.ts",
    "packages/web/scripts/canary-page.mjs"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MON-005",
     "flow_ref": "J-OPERATE",
     "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE"
    }
   ],
   "trigger": "every task in available_after has landed on the trunk, so the monitor, the promotion command, the door probe and the hive commands can run together",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE",
   "expected": "the poll file holds 0 samples with a status other than 200, and the sink holds one `holocron: WRONG CONTENT`, one `holocron: DOOR` and two `holocron: RECOVERED` messages and none titled `holocron: PAGES`",
   "evidence_artifacts": [
    ".tmp/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble/e2e-evidence/J-OPERATE.json"
   ],
   "completion_boundary": "before Sprint 06 is called done and before Sprint 07 starts"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "MON-005",
  "commit_sha": "bf4be8cc111b376f8bc76b909e6b745de97e48f5",
  "done": "Owned the J-OPERATE end-to-end drill in packages/archive/tests/sprint-06/j-operate.e2e.test.ts and drove both of its cases green against real services. The file already existed from an earlier attempt; this cycle found and fixed two real defects in it. First, leg 4's recovery wait compared ledger timestamps with a 10-second tolerance, so leg 3's `holocron: RECOVERED` satisfied it and the drill reported a recovery it never observed — every wait is now floored on the sink's monotonic message id. Second, the four legs finish in about seven minutes, so the poll recorded 43 samples where the criterion requires 60 — the poll is now held open until the floor is met, so the zero-failure claim covers the ten-minute window the criterion names. I also widened the fixture's first-probe wait to fifteen minutes after isolating a Cloudflare cron-activation delay (a Worker deployed with `* * * * *` took ten minutes to receive its first invocation while older Workers in the same account fired every minute), and made the fixture's failure message name the probe rows the monitor's cron wrote. Both greens ran on real run-scoped Workers (`hm-e2e-<run>-target|sink|monitor|door`), the real `promote-archive.mjs`, a real MCP client, and the real `holo hive stop|release|start` against a private hive on `kamino`. J-OPERATE recorded 60 poll samples, all 200, and the sink held exactly one `holocron: WRONG CONTENT` (62.1 s after its break), one `holocron: DOOR` (121.9 s), two `holocron: RECOVERED` and no `holocron: PAGES`. Every run-scoped Worker, D1 database and client was deleted; the real hive on kamino is left running and idle.",
  "deviations": [
    "Did not run the protocol's `RED J-OPERATE` gate (`run_flow.py --flow J-OPERATE --expect red`): that gate requires the run to fail, and every piece the journey needs has now landed, so it can no longer fail honestly. The RED was captured instead in a scratch copy of the base tree (2f5b32f9) with the current test file copied in, where `packages/monitor/src/index.ts` and `packages/archive/scripts/promote-archive.mjs` do not exist and the journey fails at its first leg — exactly the contract's RED input.",
    "The test file was not authored from scratch this cycle: it arrived from an earlier attempt, and this cycle's work was the two defect fixes plus the fixture-wait widening, each proven by a fresh green."
  ],
  "concerns": [
    "The promote command uploads the run-scoped door through `packages/archive/wrangler.jsonc`'s `env.preview`, which carries `triggers.crons: ['* * * * *']`. The run-scoped door therefore runs the archive's every-minute recovery sweep against the preview D1 for the life of the run, which MON-002's own door copy deliberately avoids by generating a trigger-free config. Nothing reaches production, but the sweep is a real side effect of the promotion path that this task cannot remove without editing SHIP-001's script.",
    "Cloudflare's cron activation for a newly deployed Worker took about ten minutes during this session, so the fixture can take fifteen minutes and the whole J-OPERATE case about twenty-three. The drill's 40-minute timeout still holds, but a slower activation would not.",
    "The operator's wrangler OAuth token expired mid-session (13:19 UTC) and refreshed only on retry; two runs were lost to `code 10000` / `code 10007` API faults before the token came back. The greens cited here were run on a token refreshed at 14:23 UTC."
  ],
  "findings": [
    "21 stale `hm-e2e-*` Workers, one stale `hm-e2e-*` D1 database and three stale private hive worlds on kamino (`r3c82ba62ebb5`, `rdbcfb0b73de7`, `rf22ad5f38fcb`, two with active systemd units) were left behind by earlier attempts. All were removed; the account now holds no `hm-e2e-*` Worker or database and kamino holds only `fulcrum-hive.service`.",
    "`wrangler tail` on `holocron-archive-preview` showed its cron firing every minute while a freshly deployed Worker with the same `* * * * *` schedule received no invocation for ten minutes, which is how the activation delay was isolated from a product fault.",
    "The monitor's `schedules` API entry is present immediately after deploy, so a registered-but-silent cron is not evidence that the trigger was dropped."
  ],
  "scope_impact": [],
  "feedback": [
    "The contract's 'about 25 minutes' budget and its 60-sample floor disagree with the monitor's actual detection time: two consecutive one-minute failures detect a break in about two minutes, so the four legs finish in seven. Either the floor should be expressed as a duration the legs must span, or the drill should be specified to hold the observation window open — this cycle chose the latter and documented it in the code."
  ]
}
```
