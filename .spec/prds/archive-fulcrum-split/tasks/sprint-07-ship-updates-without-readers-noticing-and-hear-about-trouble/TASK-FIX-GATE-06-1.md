# FIX-GATE-06-1 — The J-OPERATE poll carries the page's own expected text, and both drill logs print the lines their gate steps quote

> Sprint: [`sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Sequence: 2 · Wave: D (remediation)
> Repo: holocron
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 2 · TYPE: FIX · PRIORITY: P1
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** Two defects stand between the sprint's human gate and a literal reading of two of its steps:

- **F-021 (MEDIUM).** `packages/archive/tests/sprint-06/j-operate.e2e.test.ts:354` does `delete env.POLL_EXPECT` before spawning the product's own poller, and `parseSample` (`:294`) accepts only `<utc-iso> <status>`. The drill therefore watches the page's *status* only — including through leg 3, the leg that puts the page into exactly the state a status check cannot see (HTTP 200, wrong body). A regression that served the wrong document would read as a passing sample, and the drill's own deliberate wrong-content window is an exclusion rather than evidence.
- **F-020 (MEDIUM).** Gate step 14 quotes `poll: 0 failed of <N>`, `promotion: refused` and `hive: stopped then started`; step 37 quotes `target page stopped (503)` and `single failed probe: 0 messages`. `grep` finds none of the five in either test: the lines are printed as `[MON-005] leg 1 — the promotion refused: PROMOTION REFUSED: …`, `[MON-005] J-OPERATE — <N> samples, 0 non-200; …` and `FLOW-ARCH05-health-alert-pages (stopped page) observations: …`. A stranger running step 14 or 37 verbatim sees `1 passed` and no matching line, and cannot tell "the run is fine, the doc drifted" from "the run skipped the evidence".

**Why it matters.** Step 14 is the rehearsal the operator runs *before* the production legs touch anything real, and step 37 is the pages-down half of the same gate. A step whose quoted observation does not exist is unfalsifiable by typo; a poll that cannot see the wrong bytes it induces is the weak-oracle half of the gate's own headline claim ("the reader never showed different content"). Both are gate blockers, neither changes product behaviour, and both live inside two test files.

**Current.** `packages/web/scripts/poll-circulating-token.sh:55` already implements the notion this fix needs: with `POLL_EXPECT` set, a sample that answers `200` without the expected text prints `<utc-iso> 200 content-mismatch` — "a 200 with the wrong content is a failed open, not a good one". `packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts` and `rdr-003-web-promotion.e2e.test.ts` already run the poller *with* an expectation and count the mismatch; MON-005 is the one caller that deletes it. `packages/monitor/src/probe.ts:78` and `tests/integration/harness/workers/target.ts:40` both name the page's marker `holocron-canary-serving`, and `probe_results.http_status` (`packages/monitor/migrations/0001_probe_state.sql:21`) already records the status the probe saw.

**A second layer F-020 does not name, measured while implementing.** The archive lane runs Vitest's default reporter, and that reporter prints a *passing* test's console output only under a verbose reporter. Measured in this checkout: a probe case whose body calls `console.log`, `console.info` and `console.warn` reaches the log with **none of the three**, while `process.stdout.write` is printed — under a pipe and under a pty alike. So every `[MON-005]` observation in the drill is invisible in a captured run today, and gate step 14's other quoted half ("one `holocron: WRONG CONTENT` and one `holocron: DOOR` message each inside 300 seconds") is carried by two `console.log` lines that never appear. `promotion-gate.e2e.test.ts:675-687` records and solves exactly this with its own `observe()` helper; this fix follows that pattern, and the monitor lane needs no such change because `packages/monitor/vitest.config.ts` already sets `reporters: ['verbose']` for precisely this reason.

**Desired.** The drill's poll carries the target page's expected text, counts a 200-with-the-wrong-text as a failed sample, and asserts that this drill's own wrong-content window is the *only* place a mismatch appears; the drill's observations reach its log through a channel the lane does not intercept; and both drills print the exact lines their gate steps quote, from the numbers the run computed.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: the J-OPERATE poll runs the product's own poller (`packages/web/scripts/poll-circulating-token.sh`) **with** `POLL_EXPECT` set to the target page's expected text (`holocron-canary-serving`, the marker MON-002's target Worker and `packages/monitor/src/probe.ts` both carry), so a sample that answers 200 without it prints `200 content-mismatch` and is counted as a failed open.
- MUST: `parseSample` accepts the poller's documented grammar with the optional suffix — `<utc-iso> <status>[ content-mismatch]` — and a sample carries both its status and whether its body was the page.
- MUST: before the poll starts, read the same `/d/canary` address once and assert it answers 200 carrying the expected text, so a harness marker that drifted from this file's expectation fails loudly instead of turning the poll blind again.
- MUST: keep the drill's failure contract exactly as MON-005 AC-2 states it — `status !== 200` samples are `0` for the whole drill — and add the content half as an assertion: at least one `content-mismatch` sample, every one of them inside leg 3's own window `[leg3At, page put back ok + the poller's request ceiling]`, and exactly `0` outside it.
- MUST: print, once, after the journey completes and only after the assertions of every leg it names have held: `poll: <F> failed of <N>` where `F` is the number of samples the run counted as failed opens and `N` is the number of samples it counted, `promotion: refused`, and `hive: stopped then started`. Each line carries what the run observed; none is a canned string.
- MUST: in the archive lane, write every observation line (the existing `[MON-005]` lines and the new ones) through `process.stdout.write`, never `console.log`: that lane's default reporter drops a passing test's console output, so a `console.log` line cannot satisfy "its log shows …". The monitor lane keeps `console.log`, whose lane already sets `reporters: ['verbose']`.
- MUST: print `poll content: <M> content-mismatch of <N>` beside the poll line, from the same counted samples, so the operator sees the poll was sighted and where the mismatches sat.
- MUST: in `FLOW-ARCH05-health-alert-pages`, print `target page stopped (<status>)` from the `probe_results` row's own `http_status`, and `single failed probe: <count> messages` from the sink read the case already asserts, at the moments those values hold.
- MUST: keep every existing `[MON-005] …` line and every existing `report(…)` block; the five new lines are additional.
- NEVER: change, weaken, rename or delete an existing assertion, a `-t` selection, a timeout or a promise line; no `expect.any`, no skipped case, no case renamed.
- NEVER: edit `SPRINT.md`, `human-flows.json`, the gate plan or any gate step text.
- NEVER: print a line before the state it names is observed, or a count the run did not compute. A print reached only after an assertion threw is not evidence, so the summary block sits behind those assertions.
- NEVER: mock, stub or re-implement the poller, the monitor Worker, the hive or the target Worker: the poller stays a spawned bash process against the real `/d/<token>` address.
- STRICTLY: the three write-allowed paths below, and nothing else.
- STRICTLY: `-t J-OPERATE` still selects exactly one case in the archive file, and `-t FLOW-ARCH05-health-alert-pages` exactly one in the monitor file.

## SPECIFICATION

**Objective:** Make the two gate steps (14 and 37) reproducible verbatim: each drill's log carries the lines its step quotes, printed from what the run observed, and the J-OPERATE poll can fail on a 200 with the wrong bytes.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` ends `1 passed` on the real run-scoped Workers and the private hive on `kamino`, its log holding `poll: 0 failed of <N>` (with `N` the sample count it computed), `promotion: refused`, `hive: stopped then started`, and `poll content: <M> content-mismatch of <N>` where `M` is at least 1 and every mismatch lies inside leg 3's window; `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` ends `1 passed`, its log holding `target page stopped (503)` and `single failed probe: 0 messages`; and every assertion either case had before this fix is still there, unedited.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **operate_drill_stack** (cli): Unchanged from MON-005. A run-scoped monitor stack from MON-002's `openMonitorStack({ door: true })` — a throwaway canary target (`hm-e2e-<run>-target`, `ok`/`wrong`/`down`), a throwaway alert sink, the monitor Worker on its own every-minute cron, the monitor's D1 and a run-scoped archive door on the preview bindings — plus a private hive world from Sprint 03's HIVE-004 harness on `kamino`, and the product's own poller spawned at the T-ARCH-019 cadence of one sample every ten seconds.
  - 1 `probe_results` row of class `ok` per target before either case acts
  - 1 running private hive on `kamino`
  - 0 messages in the sink
- **monitor_stack_pages_ok** (cli): Unchanged from MON-003. A run-scoped monitor stack from `openMonitorStack()`: the monitor Worker deployed from this tree with `CANARY_URL` set to the target's `/d/canary` page (which answers 200 carrying `holocron-canary-serving` in mode `ok`, 200 without it in mode `wrong`, 503 in mode `down`), `ALERT_WEBHOOK_URL` set to the sink, `DOOR_PROBE_URL` unset.
  - 1 `probe_results` row of class `ok` written by the monitor's own cron
  - 0 messages held by the sink

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The drift's poll sees the wrong content it induces, and nowhere else [PRIMARY]

**GIVEN** the J-OPERATE drill on `operate_drill_stack`, with the target page in mode `ok` and read once before the poll starts, so the sample expectation is the text the page actually carries  
**WHEN** the poll is spawned with `POLL_EXPECT` set to that text and runs through all four legs, leg 3 setting the page to mode `wrong` (HTTP 200, no marker) until its message arrives and then back to `ok`  
**THEN** the run records at least one `content-mismatch` sample, every `content-mismatch` sample's timestamp lies inside `[leg3At, the moment the page was put back plus the poller's own 5 s request ceiling]`, exactly `0` lie outside that window, and `status !== 200` samples stay `0` for the whole drill — so a 200 with the wrong bytes is a failed open the drill could have caught, and the drill's own wrong-content window is positive evidence rather than an exclusion

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `J-OPERATE` |
| Test file | `packages/archive/tests/sprint-06/j-operate.e2e.test.ts` |
| Test function | `J-OPERATE` (existing case; assertions added, none changed) |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account (a run-scoped monitor, target page, sink and door Worker), the real poller spawned exactly as a gate step spawns it against the run-scoped target's `/d/canary` over https, the real `promote-archive.mjs`, and the real `holo hive stop|start` against a private hive on `kamino` |
| Surface policy | `.spec/e2e-policy/operate-journey-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| Positive example | leg 3 serves the page without its marker and the now-sighted poll records `… 200 content-mismatch` samples for the length of that leg, all of them inside its window |
| RED input | at the task's start state `delete env.POLL_EXPECT` leaves the poller unable to emit the suffix at all, so the same drill records `0` content-mismatch samples and the wrong-content half of its own journey is invisible |

SCENARIO_SUMMARY: The drill's poll runs with the page's expected text and counts a 200 without it as a failed open, bounded to leg 3's own wrong-content window.

### AC-2 — Gate step 14's three lines are printed from what the run observed [PRIMARY]

**GIVEN** the same drill run, after every leg's assertions have held and the poll has stopped  
**WHEN** the case prints its summary through the lane's un-interceptable channel (`process.stdout.write`, because this lane's default reporter drops a passing case's console output)  
**THEN** the log holds `poll: <F> failed of <N>` with `F` equal to the number of failed-open samples it counted and `N` equal to the number of samples it counted (and `F = 0`, `N ≥ 60` on a good drill), `promotion: refused`, and `hive: stopped then started` — the exact strings gate step 14 quotes

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `J-OPERATE` |
| Test file | `packages/archive/tests/sprint-06/j-operate.e2e.test.ts` |
| Test function | `J-OPERATE` |
| Tier | `e2e` |
| Verification service | as AC-1 |
| Surface policy | `.spec/e2e-policy/operate-journey-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| Positive example | the run's own log shows `poll: 0 failed of <N>`, `promotion: refused` and `hive: stopped then started` beside the untouched `[MON-005]` lines |
| RED input | at the task's start state the three strings appear nowhere in the file (`grep -c` → `0` each), **and** even the `[MON-005]` lines it does print never reach a captured log, because the archive lane's default reporter drops a passing test's console output — so a `console.log` print would not have made the step pass either |

SCENARIO_SUMMARY: The drill prints the three observation lines gate step 14 quotes, each from the value it observed.

### AC-3 — Gate step 37's two lines are printed from what the case observed [PRIMARY]

**GIVEN** the `FLOW-ARCH05-health-alert-pages` case on `monitor_stack_pages_ok`, in the half where one failed probe must raise nothing and in the half where the page stops serving  
**WHEN** the case prints its observations  
**THEN** the log holds `single failed probe: 0 messages` after the sink read that asserts zero messages, and `target page stopped (503)` from the `probe_results` row's own `http_status` once the monitor's own probe saw the page stop — the exact strings gate step 37 quotes

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-ARCH05-health-alert-pages` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `FLOW-ARCH05-health-alert-pages` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| Positive example | the case's own log holds `target page stopped (503)` and `single failed probe: 0 messages` beside its untouched `… observations:` blocks |
| RED input | at the task's start state neither string appears in the file (`grep -c` → `0` each) |

SCENARIO_SUMMARY: The monitor case prints the two observation lines gate step 37 quotes, each from the value it observed.

### AC-4 — Neither drill lost an assertion, and each filter still selects one case

**GIVEN** the two edited files at the candidate  
**WHEN** each file's targeted command runs and its diff is read  
**THEN** both end `1 passed | 1 skipped` with the same case titles as before, `-t J-OPERATE` still selects exactly the journey case (not the control) and `-t FLOW-ARCH05-health-alert-pages` exactly the pages case, no existing assertion text was changed or removed, and no case is skipped for a reason other than the filter

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | both files above |
| Test function | `J-OPERATE`, `FLOW-ARCH05-health-alert-pages` |
| Tier | `e2e` |
| Verification service | as AC-1 and AC-3: the same two real runs |
| Surface policy | `.spec/e2e-policy/operate-journey-surface.json`, `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `git diff -U0 packages/archive/tests/sprint-06/j-operate.e2e.test.ts packages/monitor/tests/integration/page-alerts.test.ts` |
| Positive example | the diff adds the expectation, the two-sided sample check and the five print lines, and changes no assertion |
| RED input | green at the start state — this AC guards the fix itself against being bought with a softened assertion |

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The poll is spawned with `POLL_EXPECT` set to the target page's expected text, and a sample that answers 200 without it is parsed as `content-mismatch` and counted. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-2 | At least one `content-mismatch` sample is recorded, and every one of them lies inside leg 3's window. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-3 | Zero `content-mismatch` samples lie outside leg 3's window. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-4 | `status !== 200` samples are `0` for the whole drill, as MON-005 AC-2 states. | AC-1 | regression | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-5 | The log holds `poll: <F> failed of <N>` with `F` and `N` equal to the counts the run computed and reported. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-6 | The log holds `promotion: refused`. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-7 | The log holds `hive: stopped then started`. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-8 | The log holds `poll content: <M> content-mismatch of <N>` with `M ≥ 1`. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` |
| TC-9 | The monitor log holds `target page stopped (503)`, from the row's own `http_status`. | AC-3 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| TC-10 | The monitor log holds `single failed probe: 0 messages`. | AC-3 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| TC-11 | Both targeted commands end `1 passed` and `-t` selects exactly one case each. | AC-4 | regression | both commands above |
| TC-12 | No existing assertion is changed, removed or weakened, and no case is skipped beyond the filter. | AC-4 | regression | `git diff -U0 packages/archive/tests/sprint-06/j-operate.e2e.test.ts packages/monitor/tests/integration/page-alerts.test.ts` |
| TC-13 | `pnpm typecheck` and `pnpm fallow:boundaries` exit 0 at the candidate. | AC-4 | regression | `pnpm typecheck && pnpm fallow:boundaries` |

## READING LIST (canonical pattern first)

- `packages/web/scripts/poll-circulating-token.sh` :1-61 — the poller's grammar, `POLL_EXPECT`, and the `content-mismatch` suffix this fix stops deleting
- `packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts` :130 — the sibling case that already runs the poller *with* an expectation and counts the mismatch
- `packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts` :419, :491 — a reader poll whose `0 failed` claim includes content mismatches because the expectation is set
- `packages/archive/tests/sprint-06/j-operate.e2e.test.ts` :92-157 (`POLLER`, `POLL_LOG_PATH`, the cadence constants), :284-311 (`Sample`, `parseSample`), :328-420 (`startPoll`), :1078-1495 (the journey)
- `packages/monitor/tests/integration/harness/workers/target.ts` :12-22, :120-140 — the three page answers and the marker
- `packages/monitor/src/probe.ts` :78, :99 — the monitor's own marker default
- `packages/monitor/tests/integration/page-alerts.test.ts` :208-372 — the case both print lines go in, and `probeRowEvidence`'s `http_status` read
- `packages/monitor/migrations/0001_probe_state.sql` :21-30 — `probe_results.http_status`, the column the 503 line is derived from
- `.spec/prds/archive-fulcrum-split/tasks/sprint-06-…/SPRINT.md` :46, :69 — the two locked gate steps, quoted verbatim
- `.kb-run-sprint/sprint-06-…/red-hat-report.md` F-020 and F-021, and `red-hat-evidence/review-test-quality.md` TQ-03 and TQ-04 — the findings and TQ-04's stated fix
- `AGENTS.md` § THE SUPREME RULE — a printed observation must be observed, never canned

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/tests/sprint-06/j-operate.e2e.test.ts (MODIFY — the expectation, the two-sided sample parse and the summary block; no assertion changes)
- packages/monitor/tests/integration/page-alerts.test.ts (MODIFY — two print lines inside `FLOW-ARCH05-health-alert-pages`; no assertion changes)
- .spec/prds/archive-fulcrum-split/tasks/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/TASK-FIX-GATE-06-1.md (NEW — this file)

**WRITE-PROHIBITED**

- .spec/prds/archive-fulcrum-split/tasks/sprint-06-…/SPRINT.md, human-flows.json, gate-plan.json and gate-results.json — the gate text is the contract this fix makes true
- packages/web/scripts/poll-circulating-token.sh — the poller already implements the notion; this fix stops deleting it
- packages/monitor/tests/integration/harness/** — MON-002's target, sink and stack; the marker is read as a value, not exported from here
- packages/monitor/src/** — MON-003's probe and alert code; unchanged
- packages/archive/tests/sprint-06/ files other than j-operate.e2e.test.ts
- packages/archive/src/**, packages/archive/scripts/**, packages/platform/** and packages/web/** — read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05, J-OPERATE, T-ARCH-019, T-ARCH-020, T-ARCH-021, T-ARCH-022, CHG-019, CHG-020
- **provide**: a J-OPERATE poll that fails on a 200 with the wrong body, with its own induced window asserted as evidence
- **provide**: the two gate steps' quoted lines, printed from observed values, so steps 14 and 37 are runnable by a stranger verbatim
- **consume**: the poller's `POLL_EXPECT`/`content-mismatch` contract (packages/web/scripts/poll-circulating-token.sh)
- **consume**: MON-002's target page marker and MON-003's `probe_results.http_status`
- **boundary_contract**: no gate step, flow definition, timeout or promise line changes; no assertion is softened
- **boundary_contract**: every printed line is reached only after the state it names was observed

## DESIGN / CODE PATTERN

**References**

- `packages/archive/tests/sprint-06/rdr-003-web-promotion.e2e.test.ts` — a reader poll that counts content mismatches as failed opens
- `packages/monitor/tests/integration/page-alerts.test.ts`'s own `report(…)` blocks — an observation line is derived from the values the case just read

**Interaction notes**

- CADENCE: the poller stamps a sample *after* its request returns, so the last mismatch of leg 3 can be stamped up to one request (the poller's own `curl --max-time 5`) after the page was put back `ok`. The window's end carries exactly that ceiling, named in the test.
- WHY NOT SPLIT FURTHER: the poll change and leg 3's window assertion are one behavioural change (a mismatch count with no bound would fail the drill's own induced window; a bound with no expectation would count nothing), so they are one AC.
- SECOND READER: the poll file is read back through `pollFileLines()` and compared with the in-process lines, so the operator's file and the test's count cannot diverge.

**Pattern:**

```ts
  // The expectation is the page's own text: a 200 without it is a failed open.
  env.POLL_EXPECT = CANARY_MARKER;
  …

  const failures = samples.filter((sample) => sample.status !== 200);
  const mismatches = samples.filter((sample) => sample.mismatch);
  const outside = mismatches.filter(
    (sample) => sample.at < leg3At || sample.at > wrongRestoredAt + POLL_REQUEST_CEILING_MS
  );
  …
  console.log(`poll: ${failures.length} failed of ${samples.length}`);
  console.log(`poll content: ${mismatches.length} content-mismatch of ${samples.length}`);
```

**Pattern source:** `packages/archive/tests/sprint-06/rdr-002-poll-content.e2e.test.ts:130` — the poller run with an expectation, its `content-mismatch` lines counted.

**Anti-pattern:** keeping `delete env.POLL_EXPECT` and printing `poll: 0 failed of <N>` over it; counting a mismatch as a *status* failure (it would fail the drill's own leg 3); printing the three lines before the poll has stopped; a hard-coded `<N>`; a window widened to the whole drill so any mismatch "passes".

## AGENT INSTRUCTIONS (TDD Flow)

1. **RED.** At the start state, run both targeted commands and keep their logs. The archive run ends `1 passed` and its log holds none of `poll: 0 failed of`, `promotion: refused`, `hive: stopped then started`; the monitor run ends `1 passed` and its log holds neither `target page stopped (503)` nor `single failed probe: 0 messages`. Record the five `grep -c` results beside the logs. A run that fails on a Cloudflare account fault, a credential, a fixture timeout or in teardown is not RED.
2. **F-021 first.** Set `POLL_EXPECT` in `startPoll` from the marker, accept the optional suffix in `parseSample`, read the page once before the poll starts and assert it carries the marker, then bound the mismatches to leg 3's window. Re-run the archive command: it must still pass, now with at least one counted mismatch.
3. **F-020.** Add the two monitor print lines at the moments their values hold, then the archive summary block after the journey's assertions. Re-run both commands.
4. **Gates.** Both targeted commands, `pnpm typecheck`, `pnpm fallow:boundaries`, and `git diff -U0` over the two files to show no assertion moved.
5. **Report** the six exit codes, the five grep results before and after, and the printed lines quoted from the logs.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED archive | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` at the start state | `1 passed`, and `grep -c` finds `0` of `poll: 0 failed of`, `promotion: refused`, `hive: stopped then started` | the start-state log with the drill's own `[MON-005]` lines and no summary line |
| RED monitor | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` at the start state | `1 passed`, and `grep -c` finds `0` of `target page stopped (503)` and `single failed probe: 0 messages` | the start-state log with its two `… observations:` blocks |
| GREEN AC-1/AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE` | exit 0, `1 passed`, the log holding the four summary lines and at least one counted mismatch inside leg 3's window | `poll: 0 failed of <N>`, `poll content: <M> content-mismatch of <N>`, `promotion: refused`, `hive: stopped then started` |
| GREEN AC-3 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` | exit 0, `1 passed`, the log holding both quoted lines | `target page stopped (503)`, `single failed probe: 0 messages` |
| GREEN AC-4 | `git diff -U0 packages/archive/tests/sprint-06/j-operate.e2e.test.ts packages/monitor/tests/integration/page-alerts.test.ts` | additions only around the poll, the window and the prints; no assertion line changed | the diff shows the expectation set, the suffix parsed and five new `console.log` lines |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where both edited files compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | both packages keep importing nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the three listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: both files are Workers end-to-end proofs — a spawned poller against a Worker, a Worker cron writing D1 rows — and the defect is an observation contract, not a UI or data-layer one.

## EVIDENCE GATES

- the two RED logs and the two GREEN logs, captured before any log is reformatted, under `.kb-run-sprint/sprint-06-…/FIX-GATE-06-1/evidence/{red,green}/`
- the five `grep -c` results at the start state, saved beside the RED logs, and the same five at the candidate, saved beside the GREEN logs
- the archive lane writes its observations through `process.stdout.write` (the `observe()` helper), so the GREEN log carries them; the monitor lane's log carries its two lines through its `verbose` reporter
- the GREEN archive log holds `poll: 0 failed of <N>`, `poll content: <M> content-mismatch of <N>` with `M ≥ 1`, `promotion: refused`, `hive: stopped then started`, and the sample lines that carry `content-mismatch`
- the GREEN monitor log holds `target page stopped (503)` and `single failed probe: 0 messages`
- each log shows the real services: the run-scoped Worker names (`hm-e2e-<run>-…`), the monitor's own cron-written probe rows, the private hive's `stopped hive on kamino` / `started hive on kamino` lines
- no stub, no mock, no skipped case, no canned observation anywhere in the diff

## REVIEW CRITERIA

- The poll runs with `POLL_EXPECT` and a 200 without the page's text is counted, not ignored; no `delete env.POLL_EXPECT` remains
- The mismatch count is bounded to leg 3's window and the bound is named and justified, not tuned to the run
- `status !== 200` stays 0 for the whole drill and that assertion is untouched
- The five printed lines are derived from values the tests computed, and each is reached only after the state it names was observed
- No gate step, flow definition, timeout or promise line changed; no assertion changed or removed
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MON-005 (the drill, its fixture and its negative control), MON-003 (the monitor case), MON-002 (the target page and its marker), and `packages/web/scripts/poll-circulating-token.sh` (RDR-002's expectation contract)
- **Blocks:** this sprint's human gate steps 14 and 37, and therefore the sprint's closure
- **Supersedes:** nothing — MON-005 AC-2 and MON-003 AC-1 stay valid verbatim; this task makes their evidence readable and their poll sighted

## CODING STANDARDS

- AGENTS.md (§ THE SUPREME RULE — real services, no stubs)
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

NO NEW GATE STEP, NO GATE EDIT: step 14 stays `exercises: MON-005, MON-002, MON-003, SHIP-001, HUPD-001` and step 37 stays `exercises: MON-003`; this fix makes the lines they quote exist. `SPRINT.md`, `human-flows.json` and the gate plan are untouched on purpose.

WHY `poll: <F> failed of <N>` COUNTS NON-200 SAMPLES: MON-005 AC-2's own failure contract is "0 with a status other than 200", and the drill's induced wrong-content window necessarily produces content mismatches. The content half is therefore asserted and printed *separately* — `poll content: <M> content-mismatch of <N>`, bounded to leg 3 — so the operator reads both numbers and neither is a canned zero. Counting the mismatches into `F` would make the drill fail on the state its own leg 3 creates, which is the same blind-poll trade read backwards.

TWO RUNS, ONE RECEIPT EACH: each AC's command is the same experiment the gate step runs, so the four logs are two RED and two GREEN captures of exactly those commands — not four different experiments.

COST: the archive case builds four Workers, a D1 database, a door client and a private hive on `kamino` before it starts, then holds the poll to the contract's 60-sample floor; about 25 minutes. The monitor case waits on a real every-minute cron; about 6 minutes. Both are run with `-t` and neither is shortened by lowering a floor.

SECOND LAYER OF F-020, FOUND WHILE IMPLEMENTING: the archive lane's default reporter drops a passing test's console output, so `console.log` cannot satisfy "its log shows …" at all — measured with a probe case in this checkout (`console.log`, `console.info` and `console.warn` all absent from the captured log, `process.stdout.write` present, under a pipe and under a pty), and already recorded and solved by `promotion-gate.e2e.test.ts:675-687`'s `observe()`. The drill's fifteen `console.log` sites now go through this file's own `observe()`, so the `[MON-005]` lines gate step 14 also quotes — the WRONG CONTENT and DOOR receipts — reach the log too. Nothing about their text changed. The monitor lane is untouched by this: `packages/monitor/vitest.config.ts` sets `reporters: ['verbose']` for exactly this reason, and the monitor GREEN log shows the two new lines beside the existing `… observations:` blocks.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "FIX-GATE-06-1",
 "task_type": "FIX",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "operate_drill_stack": {
   "description": "Unchanged from MON-005. A run-scoped monitor stack from openMonitorStack({ door: true }) (MON-002): a throwaway canary target hm-e2e-<run>-target answering ok/wrong/down, a throwaway alert sink, the monitor Worker on its own every-minute cron with its own D1, and a run-scoped archive door on the preview bindings; plus a private hive world from Sprint 03's HIVE-004 harness on kamino; plus the product's own poller spawned at the T-ARCH-019 cadence.",
   "seed_method": "cli",
   "records": [
    "1 `probe_results` row of class `ok` per target before either case acts",
    "1 running private hive on `kamino`",
    "0 messages in the sink"
   ]
  },
  "monitor_stack_pages_ok": {
   "description": "Unchanged from MON-003. A run-scoped monitor stack from openMonitorStack(): the monitor Worker deployed from this tree with CANARY_URL set to the target's /d/canary page, ALERT_WEBHOOK_URL set to the sink Worker, DOOR_PROBE_URL unset.",
   "seed_method": "cli",
   "records": [
    "1 `probe_results` row of class `ok` written by the monitor's own cron",
    "0 messages held by the sink"
   ]
  }
 },
 "guardrails": {
  "write_allowed": [
   "packages/archive/tests/sprint-06/j-operate.e2e.test.ts (the expectation, the two-sided sample parse and the summary block; no assertion changes)",
   "packages/monitor/tests/integration/page-alerts.test.ts (two print lines inside FLOW-ARCH05-health-alert-pages; no assertion changes)",
   ".spec/prds/archive-fulcrum-split/tasks/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/TASK-FIX-GATE-06-1.md (this file)"
  ],
  "write_prohibited": [
   ".spec/prds/archive-fulcrum-split/tasks/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/SPRINT.md",
   ".spec/prds/archive-fulcrum-split/tasks/sprint-07-ship-updates-without-readers-noticing-and-hear-about-trouble/human-flows.json",
   "packages/web/scripts/poll-circulating-token.sh",
   "packages/monitor/tests/integration/harness",
   "packages/monitor/src",
   "packages/archive/tests/sprint-06 files other than j-operate.e2e.test.ts",
   "packages/archive/src",
   "packages/archive/scripts",
   "packages/platform",
   "packages/web"
  ]
 },
 "exclusive_resources": [],
 "verification_gates": [
  {
   "gate": "AC-1",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE",
   "expected": "1 passed: at least one content-mismatch sample inside leg 3's window, none outside, and 0 samples with a status other than 200"
  },
  {
   "gate": "AC-2",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE",
   "expected": "1 passed: the log holds `poll: <F> failed of <N>` from the run's own counts, `promotion: refused` and `hive: stopped then started`"
  },
  {
   "gate": "AC-3",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "expected": "1 passed: the log holds `target page stopped (503)` and `single failed probe: 0 messages`"
  },
  {
   "gate": "AC-4",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "git diff -U0 packages/archive/tests/sprint-06/j-operate.e2e.test.ts packages/monitor/tests/integration/page-alerts.test.ts",
   "expected": "additions only around the poll, leg 3's window and the print lines; no assertion changed or removed"
  },
  {
   "gate": "repository gate (typecheck)",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "pnpm typecheck",
   "expected": "exit 0"
  },
  {
   "gate": "repository gate (boundaries)",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "pnpm fallow:boundaries",
   "expected": "exit 0"
  },
  {
   "gate": "scope",
   "phase": "task",
   "owner_task_id": "FIX-GATE-06-1",
   "command": "git diff --name-only",
   "expected": "a subset of the write-allowed paths"
  }
 ],
 "integration_obligations": [],
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the J-OPERATE drill with the target page in mode ok and read once before the poll starts WHEN the poll is spawned with POLL_EXPECT set to that page's text and runs through all four legs, leg 3 serving 200 without the marker until its message arrives THEN at least one content-mismatch sample is recorded, every one of them inside [leg3At, put-back + the poller's 5 s request ceiling], none outside, and 0 samples carry a status other than 200",
   "flow_ref": "J-OPERATE",
   "test_file": "packages/archive/tests/sprint-06/j-operate.e2e.test.ts",
   "test_function": "J-OPERATE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE",
   "positive_example": "leg 3 serves the page without its marker and the sighted poll records `… 200 content-mismatch` samples for the length of that leg, all inside its window",
   "red_input": "at the start state delete env.POLL_EXPECT leaves the poller unable to emit the suffix, so the same drill records 0 content-mismatch samples",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account (a run-scoped monitor, target page, sink and door Worker), the real poller spawned exactly as a gate step spawns it against the run-scoped target's /d/canary over https, the real promote-archive.mjs, and the real holo hive stop|start against a private hive on kamino",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operate-journey-surface.json",
   "evidence": [
    "the sample lines carrying `content-mismatch`, inside leg 3's window",
    "the counted mismatch total and the window bound the log reports",
    "the RED log's absence of any content-mismatch sample"
   ],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "as above",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "POLL_EXPECT stays deleted, so a 200 with the wrong body counts as a pass",
      "the poller is re-implemented in the test instead of spawned",
      "the mismatch bound is widened to the whole drill, so any mismatch passes",
      "the expectation is set to a text the page never carries, so the poll cannot pass"
     ]
    },
    "evidence": {
     "forms": ["stdout", "api_response"],
     "examples": ["the `200 content-mismatch` sample lines", "the counted totals"],
     "required_capture": true
    },
    "build_proof": {
     "range": "a 200 without the page's own text is a failed open the drill counts",
     "examples": ["startPoll sets POLL_EXPECT; parseSample accepts and flags the suffix"]
    },
    "cases": [
     {
      "start_ref": "operate_drill_stack",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the target's /d/canary once and assert it carries the expected text",
        "spawn the poller with POLL_EXPECT set to that text",
        "run legs 1 to 4, leg 3 putting the page into mode `wrong` and back"
       ]
      },
      "end_state": {
       "must_observe": ["at least one content-mismatch sample inside leg 3's window", "0 samples with a status other than 200"],
       "must_not_observe": ["a content-mismatch sample outside leg 3's window", "a `delete env.POLL_EXPECT` in the test"]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the same drill after every leg's assertions held and the poll stopped WHEN the case prints its summary THEN the log holds `poll: <F> failed of <N>` with F and N the counts the run computed, `promotion: refused`, `hive: stopped then started` and `poll content: <M> content-mismatch of <N>` with M at least 1",
   "flow_ref": "J-OPERATE",
   "test_file": "packages/archive/tests/sprint-06/j-operate.e2e.test.ts",
   "test_function": "J-OPERATE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-06/j-operate.e2e.test.ts -t J-OPERATE",
   "positive_example": "the run's own log shows `poll: 0 failed of <N>`, `promotion: refused` and `hive: stopped then started`",
   "red_input": "at the start state the three strings appear nowhere in the file (grep -c 0 each)",
   "test_tier": "e2e",
   "verification_service": "as AC-1",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operate-journey-surface.json",
   "evidence": ["the four printed lines quoted from the GREEN log"],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "as above",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a printed line is a canned string printed before its leg's assertions",
      "the sample count is hard-coded",
      "the summary prints before the poll has stopped"
     ]
    },
    "evidence": {"forms": ["stdout"], "examples": ["the four summary lines"], "required_capture": true},
    "build_proof": {"range": "each line is reached only after the state it names was observed", "examples": ["the summary block sits after the poll's own assertions"]},
    "cases": [
     {
      "start_ref": "operate_drill_stack",
      "action": {"actor": "api_client", "steps": ["run the journey", "grep the log for the three quoted lines"]},
      "end_state": {"must_observe": ["`poll: <F> failed of <N>`", "`promotion: refused`", "`hive: stopped then started`"], "must_not_observe": ["a quoted line absent from the log"]}
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the FLOW-ARCH05-health-alert-pages case on monitor_stack_pages_ok WHEN the case prints its observations THEN the log holds `single failed probe: 0 messages` from the sink read that asserts zero messages and `target page stopped (503)` from the probe_results row's own http_status",
   "flow_ref": "FLOW-ARCH05-health-alert-pages",
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "FLOW-ARCH05-health-alert-pages",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "positive_example": "the case's own log holds both quoted lines beside its untouched observations blocks",
   "red_input": "at the start state neither string appears in the file (grep -c 0 each)",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor on its own per-minute cron with its own run-scoped D1, a run-scoped target Worker and a run-scoped sink Worker read back over HTTP",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/monitor-alert-surface.json",
   "evidence": ["the two printed lines quoted from the GREEN log", "the probe row's http_status the 503 line came from"],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "as above",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": ["the 503 is a literal printed before the probe saw it", "the message count is hard-coded", "a new assertion replaces an existing one"]
    },
    "evidence": {"forms": ["stdout", "api_response"], "examples": ["the two printed lines"], "required_capture": true},
    "build_proof": {"range": "both lines come from values the case already read", "examples": ["probeRowEvidence's http_status read"]},
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {"actor": "api_client", "steps": ["run the case", "grep the log for the two quoted lines"]},
      "end_state": {"must_observe": ["`target page stopped (503)`", "`single failed probe: 0 messages`"], "must_not_observe": ["a quoted line absent from the log"]}
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the two edited files at the candidate WHEN each targeted command runs and the diff is read THEN both end 1 passed with unchanged case titles, each -t selects exactly one case, no existing assertion changed or was removed, and no case is skipped beyond the filter",
   "flow_ref": null,
   "test_file": "both files above",
   "test_function": "J-OPERATE, FLOW-ARCH05-health-alert-pages",
   "verify": "git diff -U0 packages/archive/tests/sprint-06/j-operate.e2e.test.ts packages/monitor/tests/integration/page-alerts.test.ts",
   "positive_example": "the diff adds the expectation, the two-sided sample check and the print lines and changes no assertion",
   "red_input": "green at the start state - this AC guards the fix against being bought with a softened assertion",
   "test_tier": "e2e",
   "verification_service": "as AC-1 and AC-3: the same two real runs",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operate-journey-surface.json",
   "evidence": ["both GREEN logs ending 1 passed", "the diff showing no assertion change"],
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "as above",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": ["an assertion is deleted to make the line print", "a case is renamed so the filter selects a different one", "a case is skipped"]
    },
    "evidence": {"forms": ["stdout", "diff"], "examples": ["the diff and the two run summaries"], "required_capture": true},
    "build_proof": {"range": "the fix adds observations and never removes one", "examples": ["git diff -U0 over both files"]},
    "cases": [
     {
      "start_ref": "operate_drill_stack",
      "action": {"actor": "api_client", "steps": ["run both targeted commands", "read the diff"]},
      "end_state": {"must_observe": ["1 passed in each run"], "must_not_observe": ["a changed assertion", "a skipped case"]}
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  }
 ]
}
-->
