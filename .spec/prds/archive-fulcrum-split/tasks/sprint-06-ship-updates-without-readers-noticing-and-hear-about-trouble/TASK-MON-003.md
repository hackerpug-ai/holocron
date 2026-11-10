# MON-003 — A page that stops serving, serves the wrong thing, or a door that stops answering reaches the operator as one named message within five minutes

> Sprint: [`sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble`](./SPRINT.md) · Wave: C
> AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: cloudflare-workers-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=cloudflare-workers-planner | implementer=cloudflare-workers-implementer | reviewer=cloudflare-workers-reviewer

Proposed By: cloudflare-workers-planner

## BACKGROUND

**Problem.** No watch exists. A page that stops serving, a page that answers 200 with the wrong content and a door that stops answering all leave the operator's alert channel empty.

**Why it matters.** UC-ARCH-05 AC-3 and AC-4 (T-ARCH-021, T-ARCH-022): the operator is told within the five-minute receipt bound, by a probe from outside, with a message that says which thing broke. Gate steps 11 to 13 and 33 to 40 read it.

**Current.** `packages/monitor` has MON-001's scaffold and MON-002's harness; DPRB-001 provides `probeDoor`. `packages/archive/src/index.ts` lines 86-104 show the scheduled handler shape; `packages/web/wrangler.jsonc` lines 28-40 explain error 1042.

**Desired.** A scheduled handler that every minute probes the canary page and the door, writes one `probe_results` row per probe, opens an incident after two consecutive non-ok results on one target, sends one ntfy-compatible message named for the class, retries a refused POST on the next minute, and sends one `holocron: RECOVERED` when the target recovers.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Probe the canary page with a plain GET of `CANARY_URL`, `redirect: 'manual'`, no cache bypass and a 5 second abort. Class `ok` is HTTP 200 with the body containing `CANARY_MARKER`; class `wrong_content` is HTTP 200 without it; class `down` is anything else (no answer, timeout, 3xx, 4xx, 5xx).
- MUST: Probe the door with `probeDoor({ url: env.DOOR_PROBE_URL, key: env.DOOR_PROBE_KEY })` (DPRB-001); a verdict with `ok: false` is class `door`. Door verdicts are counted apart from page verdicts.
- MUST: Write exactly one `probe_results` row per probe with `target` `pages` or `door`, including a probe that itself failed. A missing secret writes class `unconfigured` and sends nothing.
- MUST: Open an incident after two consecutive non-ok results on one target, named for the second result's class. Send one message: `holocron: PAGES` for `down`, `holocron: WRONG CONTENT` for `wrong_content`, `holocron: DOOR` for `door`, `holocron: RECOVERED` on the first ok result after an open incident. The body names the host, the class, the status seen and the time of the first failure; a door message carries the verdict's `reason` and `detail`.
- MUST: Mark an incident notified only after the webhook answers 2xx; a refused POST is retried on the next minute and never dropped. Read the consecutive-failure count from the last `probe_results` rows in D1, never from module state.
- MUST: Keep the title table in `src/alert.ts` and the targets in `src/targets.ts`; a door verdict never feeds `holocron: PAGES` or `holocron: WRONG CONTENT`, and a page verdict never feeds `holocron: DOOR`.
- MUST: `page-alerts.test.ts` must not let a teardown fault replace a body error, and this task owns that repair: the `finally { await stack.teardown(); }` that replaces the body's assertion error is in `packages/monitor/tests/integration/page-alerts.test.ts`, which is WRITE-ALLOWED here, while the throwing `teardown()` sits in MON-002's harness, which this task may not write. Every case therefore runs its body and the stack's `teardown()` through one helper in that file, and the helper keeps the error the body threw, runs teardown in a `finally`, and rethrows the body's error with the teardown fault attached (the fault's message appended to it, and the fault itself as its `cause`); when the body passed, a teardown fault is thrown on its own. A case named `MON-TEARDOWN-KEEPS-BODY-ERROR` in the same file proves that contract with a throwing body and a throwing teardown and no deploy. Reason: U-MON-003-6 can only be closed when the assertion line a mutated run reaches survives teardown, instead of being replaced by 'teardown left resources behind'.
- NEVER: Judge a page by status alone: a 200 without the marker is `wrong_content`.
- NEVER: Module-level mutable state for the failure count or the incident: the Worker is rebuilt between cron invocations.
- NEVER: A host name for the research product, a service binding or a tunnel anywhere in the bundle: the monitor probes the canary page and the door only.
- NEVER: A secret value (webhook address, canary address, door key) in a log, an error message or a message body.
- NEVER: A call to `client.listTools()` in a Worker: it throws `EvalError` in workerd. The door probe is DPRB-001's module.
- STRICTLY: Name the cases `FLOW-ARCH05-health-alert-pages`, `FLOW-ARCH05-wrong-content-alert`, `MON-RECOVERED-ONCE`, `MON-WEBHOOK-RETRY`, `MON-NO-FULCRUM-HOST`, `MON-TITLES-NAMED-PER-CLASS` and `MON-DOOR-ONLY-ALERT` at the start of their `it()` titles, in `page-alerts.test.ts`.
- STRICTLY: The flows run on throwaway Workers from MON-002 and wait for the monitor's real cron. Never fire the cron by hand and never write a `probe_results` row from the test.
- STRICTLY: `DOOR_PROBE_URL` is the archive Worker's own `workers.dev` address (set by MON-001); Sprint 08 repoints this one var.

## SPECIFICATION

**Objective:** Run the monitor's scheduled handler so that a stopped page, a page that answers 200 without its marker and a broken door each raise one named message inside the five-minute receipt bound, and a single failed probe raises none.

**Success state:** `FLOW-ARCH05-health-alert-pages` passes: after a successful scheduled probe the target answers 503 and the sink holds exactly one `holocron: PAGES` message within 300 seconds; one failed probe followed by ok raises none. `FLOW-ARCH05-wrong-content-alert` passes: 200 without the marker raises one `holocron: WRONG CONTENT` and no `holocron: PAGES`. `MON-DOOR-ONLY-ALERT` passes: a door answering 500 raises one `holocron: DOOR` and no page message.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **monitor_stack_with_door** (cli): A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002): the pages stack below plus a run-scoped door Worker `hm-e2e-<run>-door` (the archive door deployed from this tree with the preview bindings), a read-only client `monitor-e2e-<run>` issued by `holo clients issue --scopes archive:read --env preview` and set as DOOR_PROBE_KEY, and DOOR_PROBE_URL pointing at the door Worker's /mcp. The test acts only after the monitor's own cron has written a `probe_results` row of class `ok` for both targets.
  - 1 `probe_results` row of class `ok` with target `pages`
  - 1 `probe_results` row of class `ok` with target `door`
  - 0 messages held by the sink
- **monitor_stack_pages_ok** (cli): A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are probed. The test acts only after the monitor's own cron has written a `probe_results` row of class `ok`.
  - 1 `probe_results` row of class `ok` written by the monitor's own cron
  - 0 messages held by the sink
  - target mode `ok`
- **monitor_source_tree** (cli): The packages/monitor tree as MON-001 and this task leave it, with its real wrangler.jsonc, built by the real wrangler bundler into a temporary folder.
  - 1 wrangler.jsonc
  - 1 emitted bundle
- **title_table** (cli): The exported title table of src/alert.ts, read as data.
  - 4 classes: `down`, `wrong_content`, `door`, `recovered`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A stopped page raises one PAGES message inside five minutes, and one failed probe raises none [PRIMARY]

**GIVEN** A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ...  
**WHEN** wait until the monitor's own cron has written a `probe_results` row of class `ok`; set the target to mode `down` (it answers HTTP 503) through its control route; read the sink every 10 seconds for up to 300 seconds, and `probe_results` from the monitor's D1  
**THEN** the sink holds exactly 1 message whose `Title` header is `holocron: PAGES`; that message was received at most 300 seconds after the first `down` probe; its body names the probed host and the status `503`; `probe_results` holds 2 consecutive rows of class `down` before the message time; the sink holds 0 messages titled `holocron: WRONG CONTENT`. In a further case (wait until the monitor's own cron has written a `probe_results` row of class `ok`; set the target to mode `down` and, as soon as 1 row of class `down` appears, set it back to mode `ok`): `probe_results` shows 1 row of class `down` followed by 2 rows of class `ok`; the sink holds 0 messages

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
| Positive example | with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds |
| RED input | today packages/monitor does not exist: `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts` finds no package, and no Worker is probing anything |

SCENARIO_SUMMARY: After the monitor's own cron records an ok probe, the throwaway page starts answering 503 and the sink receives one PAGES message within 300 seconds; a one-probe hiccup raises none.

### AC-2 — A 200 without the marker raises one WRONG CONTENT message, not the pages message [PRIMARY]

**GIVEN** A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ...  
**WHEN** wait until the monitor's own cron has written a `probe_results` row of class `ok`; set the target to mode `wrong` (HTTP 200, body without `holocron-canary-serving`); read the sink every 10 seconds for up to 300 seconds  
**THEN** the sink holds exactly 1 message whose `Title` header is `holocron: WRONG CONTENT`; that message was received at most 300 seconds after the first `wrong_content` probe; `probe_results` holds 2 consecutive rows of class `wrong_content` with `http_status` 200; the sink holds 0 messages titled `holocron: PAGES`. In a further case (keep the target in mode `ok` (HTTP 200 with the marker) for 4 scheduled probes; read the sink): `probe_results` holds 4 consecutive rows of class `ok`; the sink holds 0 messages

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-ARCH05-wrong-content-alert` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `FLOW-ARCH05-wrong-content-alert` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert` |
| Positive example | with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES` |
| RED input | today no monitor exists, and a page that answers 200 without its marker raises nothing anywhere |

SCENARIO_SUMMARY: After an ok probe, the throwaway page answers 200 without its marker and the sink receives one WRONG CONTENT message and no PAGES message; a page with the marker raises none.

### AC-3 — The first ok probe after an incident sends exactly one RECOVERED message

**GIVEN** A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ...  
**WHEN** wait for an `ok` probe; set the target to mode `down` until the `holocron: PAGES` message is in the sink; set the target to mode `ok` and read the sink for 200 seconds  
**THEN** the sink holds exactly 1 message titled `holocron: RECOVERED`; the `incidents` row has a non-null `closed_at`; 3 or more `ok` probes follow the incident

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `MON-RECOVERED-ONCE` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE` |
| Positive example | after 2 `down` probes and one `holocron: PAGES` message, setting the target back to `ok` produces exactly 1 message titled `holocron: RECOVERED` and no second one |
| RED input | today there is no monitor, so no recovery message exists |

SCENARIO_SUMMARY: After a PAGES message the target recovers and the sink receives exactly one RECOVERED message.

### AC-4 — A refused alert POST is retried on the next minute and delivered once

**GIVEN** A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ...  
**WHEN** set the sink to answer HTTP 500 to the next POST only; set the target to mode `down` until 2 `down` probes exist; read the sink for 300 seconds  
**THEN** the sink recorded 1 refused POST (500) followed by 1 accepted POST titled `holocron: PAGES`; the sink holds exactly 1 stored message; the incident row has a non-null `notified_at` only after the accepted POST

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `MON-WEBHOOK-RETRY` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY` |
| Positive example | when the sink answers HTTP 500 to the first alert POST, the incident stays unnotified and the next minute's POST delivers exactly 1 stored message |
| RED input | a monitor that marks an incident notified before the webhook answers 2xx loses the alert when the channel is briefly down |

SCENARIO_SUMMARY: The sink refuses the first alert POST with 500 and the next minute's POST delivers exactly one stored message.

### AC-5 — The monitor bundle names no Fulcrum host and holds no service binding

**GIVEN** The packages/monitor tree as MON-001 and this task leave it, with its real wrangler.jsonc, built by the real wrangler bundler into a temporary folder.  
**WHEN** run `wrangler deploy --dry-run --outdir <tmp>` for packages/monitor; search the emitted bundle and wrangler.jsonc for the Fulcrum host names  
**THEN** the bundle contains `CANARY_URL` and `DOOR_PROBE_URL`; 0 matches for `inference1|inference2|kamino|tail011a51|HOLO_HIVE_HOST` in the bundle and the config; `services` in wrangler.jsonc is absent or `[]`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `MON-NO-FULCRUM-HOST` |
| Tier | `integration` |
| Verification service | the real wrangler bundler (`wrangler deploy --dry-run --outdir`) over the real packages/monitor tree, plus the real wrangler.jsonc |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST` |
| Positive example | the bundle `wrangler deploy --dry-run` emits holds the strings `CANARY_URL` and `DOOR_PROBE_URL` and none of `inference1`, `inference2`, `kamino`, `tail011a51` or `HOLO_HIVE_HOST` |
| RED input | a bundle or config that names a Fulcrum host would let the monitor open a connection to the research product |

SCENARIO_SUMMARY: A real wrangler dry-run bundle and the real config hold the canary and door names and no Fulcrum host or service binding.

### AC-6 — Each failure class has its own title

**GIVEN** The exported title table of src/alert.ts, read as data.  
**WHEN** call the title lookup for each of the 4 classes `down`, `wrong_content`, `door`, `recovered`  
**THEN** the 4 results are `holocron: PAGES`, `holocron: WRONG CONTENT`, `holocron: DOOR`, `holocron: RECOVERED`; the 4 results are pairwise different

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `MON-TITLES-NAMED-PER-CLASS` |
| Tier | `unit` |
| Verification service | none: a pure function (title lookup); no I/O |
| Surface policy | `null` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS` |
| Positive example | the title table maps `down` to `holocron: PAGES`, `wrong_content` to `holocron: WRONG CONTENT`, `door` to `holocron: DOOR` and `recovered` to `holocron: RECOVERED`, four different strings |
| RED input | a table where `door` maps to `holocron: PAGES` makes a door-only failure read as the pages being down |
| Unit test justified | UNIT_TEST_JUSTIFIED: This task involves pure logic with zero I/O. A title lookup is a total function over four literals; unit tests justified because the door class has no visible flow here and its real end-to-end alert proof sits with the door probe. |

SCENARIO_SUMMARY: The title lookup returns four different titles for the four classes.

### AC-7 — A door-only failure raises one DOOR message and no page message

**GIVEN** A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002): the pages stack below plus a run-scoped door Worker `hm-e2e-<run>-door` (the archive door deployed from this tree with the preview bindings), a read-only client `monitor-e2e-<run>` issued by `holo clients issue --scopes archive:read --env preview` and ...  
**WHEN** wait until both targets (`pages` and `door`) have a `probe_results` row of class `ok` written by the monitor's own cron; upload and deploy a version of the run-scoped door Worker with a blank public address (`wrangler versions upload --var 'PUBLIC_DOCS_ORIGIN: '`, then `versions deploy <id>@100`); read the sink every 10 seconds for up to 300 seconds  
**THEN** the sink holds exactly 1 message whose `Title` header is `holocron: DOOR`; that message was received at most 300 seconds after the first failed door probe, and its body names `DOOR_HTTP` and `500`; `probe_results` holds 2 consecutive rows with target `door` and class `door`, and every row with target `pages` stays class `ok`; the sink holds 0 messages titled `holocron: PAGES` or `holocron: WRONG CONTENT`. In a further case (wait until both targets have a row of class `ok`; revoke the monitor's door client with `holo clients revoke monitor-e2e-<run> --env preview`): the sink holds exactly 1 message titled `holocron: DOOR` whose body names `DOOR_KEY_REFUSED`; the `pages` rows stay class `ok`

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/monitor/tests/integration/page-alerts.test.ts` |
| Test function | `MON-DOOR-ONLY-ALERT` |
| Tier | `e2e` |
| Verification service | real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand, plus a run-scoped copy of the archive door (Worker hm-e2e-<run>-door, the preview stack's real bindings) and a read-only client issued by the real `holo clients issue --env preview` |
| Surface policy | `.spec/e2e-policy/monitor-alert-surface.json` |
| Verify | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT` |
| Positive example | with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES` |
| RED input | today no monitor exists and nothing probes the door, so an MCP-only failure raises no message |

SCENARIO_SUMMARY: With the throwaway door answering 500 while the page stays ok, the sink receives one DOOR message naming the reason; revoking the monitor's client raises one DOOR message naming DOOR_KEY_REFUSED.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | the sink holds exactly 1 message whose `Title` header is `holocron: PAGES`. | AC-1 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| TC-2 | that message was received at most 300 seconds after the first `down` probe. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| TC-3 | its body names the probed host and the status `503`. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| TC-4 | `probe_results` holds 2 consecutive rows of class `down` before the message time. | AC-1 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` |
| TC-5 | the sink holds exactly 1 message whose `Title` header is `holocron: WRONG CONTENT`. | AC-2 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert` |
| TC-6 | that message was received at most 300 seconds after the first `wrong_content` probe. | AC-2 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert` |
| TC-7 | `probe_results` holds 2 consecutive rows of class `wrong_content` with `http_status` 200. | AC-2 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert` |
| TC-8 | the sink holds 0 messages titled `holocron: PAGES`. | AC-2 | error | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert` |
| TC-9 | the sink holds exactly 1 message titled `holocron: RECOVERED`. | AC-3 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE` |
| TC-10 | the `incidents` row has a non-null `closed_at`. | AC-3 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE` |
| TC-11 | 3 or more `ok` probes follow the incident. | AC-3 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE` |
| TC-12 | the sink recorded 1 refused POST (500) followed by 1 accepted POST titled `holocron: PAGES`. | AC-4 | error | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY` |
| TC-13 | the sink holds exactly 1 stored message. | AC-4 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY` |
| TC-14 | the incident row has a non-null `notified_at` only after the accepted POST. | AC-4 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY` |
| TC-15 | the bundle contains `CANARY_URL` and `DOOR_PROBE_URL`. | AC-5 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST` |
| TC-16 | 0 matches for `inference1\|inference2\|kamino\|tail011a51\|HOLO_HIVE_HOST` in the bundle and the config. | AC-5 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST` |
| TC-17 | `services` in wrangler.jsonc is absent or `[]`. | AC-5 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST` |
| TC-18 | the 4 results are `holocron: PAGES`, `holocron: WRONG CONTENT`, `holocron: DOOR`, `holocron: RECOVERED`. | AC-6 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS` |
| TC-19 | the 4 results are pairwise different. | AC-6 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS` |
| TC-20 | the sink holds exactly 1 message whose `Title` header is `holocron: DOOR`. | AC-7 | happy_path | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT` |
| TC-21 | that message was received at most 300 seconds after the first failed door probe, and its body names `DOOR_HTTP` and `500`. | AC-7 | error | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT` |
| TC-22 | `probe_results` holds 2 consecutive rows with target `door` and class `door`, and every row with target `pages` stays class `ok`. | AC-7 | edge_case | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT` |
| TC-23 | the sink holds 0 messages titled `holocron: PAGES` or `holocron: WRONG CONTENT`. | AC-7 | error | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/04-uc-arch.md :74-83 — UC-ARCH-05 acceptance criteria 3 and 4, verbatim
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :57-58 — T-ARCH-021 and T-ARCH-022: no manual cron, two consecutive failures, five-minute bound
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :97-102 — probe every minute, alert after two consecutive failures, five-minute receipt bound
- .spec/prds/archive-fulcrum-split/11-technical-requirements/02-system-components.md :25-25 — the holocron-monitor row: content marker, door check, heartbeat
- packages/web/wrangler.jsonc :28-40 — error 1042: a Worker fetch to a same-zone custom domain is refused, why the monitor needs global_fetch_strictly_public
- packages/archive/src/index.ts :86-104 — the scheduled handler shape this monitor copies
- packages/archive/wrangler.jsonc :10-24 — cron trigger declaration and account id

## GUARDRAILS

**WRITE-ALLOWED**

- packages/monitor/src/probe.ts (NEW)
- packages/monitor/src/incident.ts (NEW)
- packages/monitor/src/alert.ts (NEW)
- packages/monitor/src/targets.ts (NEW)
- packages/monitor/src/index.ts (NEW)
- packages/monitor/tests/integration/page-alerts.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/monitor/package.json, wrangler.jsonc, vitest configs and migrations - MON-001's
- packages/monitor/tests/integration/harness/** - MON-002's
- packages/monitor/src/door-probe.ts - DPRB-001's; this task imports from it
- packages/monitor/src/heartbeat.ts and scripts/status.mjs - MON-004's
- packages/archive/**, packages/web/** and packages/platform/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: CAP-DEPL-01
- **prd**: UC-ARCH-05 AC-3, UC-ARCH-05 AC-4, T-ARCH-021, T-ARCH-022, CHG-008, 00-planning-defaults.md (Five-minute receipt bound), 02-system-components.md (holocron-monitor row), 01-architecture-posture.md (stance 9), 08-technical-risks.md (risk 20), UC-ARCH-05 AC-3 second half (door-only)
- **provide**: probe-result-contract (class is one of `ok`, `down`, `wrong_content`, `door`, `unconfigured`; `down` is no answer, a timeout, a 3xx, 4xx or 5xx; `wrong_content` is HTTP 200 without the marker)
- **provide**: incident-alert-contract (ntfy-compatible POST with a `Title` header: `holocron: PAGES`, `holocron: WRONG CONTENT`, `holocron: DOOR`, `holocron: RECOVERED`; one message per incident transition)
- **provide**: targets-registry (src/targets.ts lists the two probed targets, `pages` and `door`; the door verdict comes from DPRB-001's probeDoor and is counted apart from the page verdicts)
- **consume**: monitor-worker-project (MON-001)
- **consume**: monitor-e2e-stack harness incl. door option (MON-002)
- **consume**: probeDoor({url,key,timeoutMs}) -> DoorVerdict (DPRB-001, packages/monitor/src/door-probe.ts)
- **boundary_contract**: the probe is a plain GET of the same address a reader opens, redirect manual, no cache bypass, 5 s abort; every probe writes exactly one probe_results row, including a probe that itself failed
- **boundary_contract**: the marker is compared with the rendered body, never with status alone; 200 without the marker is `wrong_content`
- **boundary_contract**: no module-level mutable state: the consecutive-failure count is read from the last probe_results rows in D1, because the Worker is rebuilt between cron invocations
- **boundary_contract**: an incident is marked notified only after the webhook answers 2xx; a refused POST is retried on the next minute and never dropped
- **boundary_contract**: the webhook address, the canary address and the door key are Worker secrets: never in vars, logs, error text or source
- **boundary_contract**: the monitor probes the canary page and the door only: no Fulcrum host, no service binding, no tunnel (the hive link stays one way)
- **boundary_contract**: DOOR_PROBE_URL is the archive Worker's own workers.dev address, https://holocron-archive.justin-d51.workers.dev/mcp, because mcp.holocrnlib.com stays behind Cloudflare Access until Sprint 08; Sprint 08 repoints this one var
- **boundary_contract**: a door verdict never feeds `holocron: PAGES` or `holocron: WRONG CONTENT`, and a page verdict never feeds `holocron: DOOR`; two consecutive `ok:false` door verdicts raise one `holocron: DOOR` message carrying the verdict's `reason` and `detail`; a refused key (DOOR_KEY_REFUSED) is a door alert
- **boundary_contract**: probe_results.target is `pages` or `door`; the canary marker is the var CANARY_MARKER = holocron-canary-serving

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/04-uc-arch.md (UC-ARCH-05 acceptance criteria 3 and 4, verbatim)
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-ARCH-021 and T-ARCH-022: no manual cron, two consecutive failures, five-minute bound)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (probe every minute, alert after two consecutive failures, five-minute receipt bound)

**Interaction notes**

- SCHEDULER: gate step 11 watches one real scheduled invocation with `wrangler tail`, which closes the open question of what fires the cron. The code dispatches on `controller.cron`: `* * * * *` runs the probe and incident evaluation; MON-004 adds the heartbeat branch.
- TIMING: detection is up to 60 seconds of the reader's cache (the canary page is cached 60 seconds per data centre), plus two one-minute probes, plus delivery: inside 300 seconds.
- ALERT SHAPE: an ntfy-compatible POST to the webhook address with a `Title` header and a text body. If the owner names another receiver (question 1), only `src/alert.ts` changes.
- PAGES-DOWN HONESTY: the pages that stop in `FLOW-ARCH05-health-alert-pages` are a throwaway target page, not the production reader (F4). Stopping production is an owner choice (question 6, default no).

**Pattern:**

```
export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runMinute(env)); // probe each target, write one row each, evaluate incidents from D1, send via sendAlert
  },
};
```

**Pattern source:** packages/archive/src/index.ts lines 86-104

**Anti-pattern:** A status-only check; a failure count in a module variable; one title for every class; marking an incident notified before the POST answers 2xx.

## AGENT INSTRUCTIONS (TDD Flow)

Read MON-002's harness and DPRB-001's `probeDoor`. Write `page-alerts.test.ts` first, then capture the RED for every named case ONCE, at the task's base commit `18145b910337ab5af38094ecd379554e434ef425`, in a worktree checked out at that commit that holds this task's test file and none of the five new `src/` files. At that start state the failure shape is fixed, and it is the absence of the behavior rather than an account fault: `packages/monitor/wrangler.jsonc` declares `main` `src/index.ts`, that file does not exist at that commit, so every deployed case exits non-zero at `deploying hm-e2e-<run>-monitor` with wrangler's 'The entry-point file ... was not found', before any probe, `probe_results` row, sink message or incident exists; `MON-TITLES-NAMED-PER-CLASS` exits non-zero first at its import of `packages/monitor/src/alert.ts`, and `MON-NO-FULCRUM-HOST` at `wrangler deploy --dry-run` on the same missing entry point. A run that exits non-zero on a Cloudflare account fault (a deploy refusal, a rate limit or an auth error, including codes 10429, 10007, 10000, 10013 and 9109), on a missing credential, on a fixture timeout, or in teardown is not a RED and must not be reported as one. AC-3's and AC-4's REDs are re-captured at that commit in this run, because their cycle-1 artifacts died on codes 10429 and 10007 before the monitor was exercised. Then write the probe, the incident rule, the alert and the entry, and turn every case GREEN with the locked commands. Never write the incident rule before every RED is on disk. That is the whole RED requirement: one capture per named case at the base commit, kept for the life of the task, and never a second one per cycle or per review, because at a green candidate the same command exits 0 and no RED exists to capture.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-ARCH05-health-alert-pages | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble --flow FLOW-ARCH05-health-alert-pages --expect red` | exit non-zero at base `18145b9`, at `deploying hm-e2e-<run>-monitor`, because the behavior is absent there: `packages/monitor/wrangler.jsonc` declares `main` `src/index.ts` and that file does not exist at that commit, so the monitor is never deployed and no probe, row, message or incident exists | a worktree at `18145b910337ab5af38094ecd379554e434ef425` holding this task's test file and none of the five new `src/` files, with the run_flow receipt's head `18145b9` |
| RED FLOW-ARCH05-wrong-content-alert | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-06-ship-updates-without-readers-noticing-and-hear-about-trouble --flow FLOW-ARCH05-wrong-content-alert --expect red` | exit non-zero at base `18145b9`, at `deploying hm-e2e-<run>-monitor`, because the behavior is absent there: the monitor's entry point `packages/monitor/src/index.ts` does not exist at that commit, so a 200 without the marker can raise nothing anywhere | the same base-commit worktree, with this task's test file written and none of the five new `src/` files, and the run_flow receipt's head `18145b9` |
| GREEN AC-1 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages` | exit 0 | with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds |
| GREEN AC-2 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert` | exit 0 | with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES` |
| GREEN AC-3 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE` | exit 0 | after 2 `down` probes and one `holocron: PAGES` message, setting the target back to `ok` produces exactly 1 message titled `holocron: RECOVERED` and no second one |
| GREEN AC-4 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY` | exit 0 | when the sink answers HTTP 500 to the first alert POST, the incident stays unnotified and the next minute's POST delivers exactly 1 stored message |
| GREEN AC-5 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST` | exit 0 | the bundle `wrangler deploy --dry-run` emits holds the strings `CANARY_URL` and `DOOR_PROBE_URL` and none of `inference1`, `inference2`, `kamino`, `tail011a51` or `HOLO_HIVE_HOST` |
| GREEN AC-6 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS` | exit 0 | the title table maps `down` to `holocron: PAGES`, `wrong_content` to `holocron: WRONG CONTENT`, `door` to `holocron: DOOR` and `recovered` to `holocron: RECOVERED`, four different strings |
| GREEN AC-7 | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT` | exit 0 | with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES` |
| GREEN MON-TEARDOWN-KEEPS-BODY-ERROR | `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TEARDOWN-KEEPS-BODY-ERROR` | exit 0 | a case whose body throws and whose teardown throws reports the body's own error with the teardown fault attached, so a mutated run's assertion line survives teardown |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/monitor/src/probe.ts packages/monitor/src/incident.ts packages/monitor/src/alert.ts packages/monitor/src/targets.ts packages/monitor/src/index.ts packages/monitor/tests/integration/page-alerts.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where packages/monitor and packages/archive import nothing from packages/platform or packages/web |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `cloudflare-workers-planner` / implementer `cloudflare-workers-implementer` / reviewer `cloudflare-workers-reviewer`
- Rationale: Edge fetch semantics, D1 state across stateless cron invocations and a webhook with retry are the Workers domain.

## EVIDENCE GATES

- RED logs captured ONCE per named case, at the task's base commit `18145b910337ab5af38094ecd379554e434ef425`, under `.tmp/MON-003/red-at-18145b9/`: `FLOW-ARCH05-health-alert-pages.red.log`, `FLOW-ARCH05-wrong-content-alert.red.log`, `MON-RECOVERED-ONCE.red.log`, `MON-WEBHOOK-RETRY.red.log`, `MON-NO-FULCRUM-HOST.red.log`, `MON-TITLES-NAMED-PER-CLASS.red.log` and `MON-DOOR-ONLY-ALERT.red.log`. Each holds that case's own locked command, exits non-zero, and fails for the one reason the start state gives: the monitor's entry point `packages/monitor/src/index.ts` is absent at that commit, so wrangler cannot deploy the monitor ('The entry-point file ... was not found') and no probe, `probe_results` row, message or incident exists. A run that exits non-zero on a Cloudflare account fault (codes 10429, 10007, 10000, 10013 or 9109), on a credential, on a fixture timeout or in teardown is not that case's RED.
- AC-3's `MON-RECOVERED-ONCE` RED and AC-4's `MON-WEBHOOK-RETRY` RED are re-captured at `18145b9` in this run, because the cycle-1 artifacts for those two failed deploying the run-scoped target on codes 10429 and 10007 before the monitor was exercised (review findings F-MON-003-8 and F-MON-003-9). Their proof rows cite the two new artifacts by path and quote each log's own head block (commit `18145b9`, the command, the non-zero exit), and the cycle-1 artifacts no longer stand as their RED.
- one capture per named case at the base commit is the whole RED requirement: no cycle, review, re-check or re-run asks for a second one, and none can be produced at a green candidate, where the same command exits 0
- GREEN logs under `.tmp/MON-003/cycle-N/`
- the GREEN logs hold the observations the scenarios name and hold no key, webhook address or token
- a mutation run, when one is taken, reports the case's own assertion line rather than a teardown error, and `MON-TEARDOWN-KEEPS-BODY-ERROR`'s log is the observed proof that a body error survives a throwing teardown (the closing evidence for U-MON-003-6)
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- Both flows ran on the real cron with a real sink; no manual cron route, no probe row written by the test
- A 200 without the marker reads `wrangler`-visible class `wrong_content`, not `down`
- A refused POST is retried and delivered once
- The bundle holds no Fulcrum host name
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MON-001 (the package, wrangler.jsonc, D1 migration and vitest config this code runs under), MON-002 (openMonitorStack and the target and sink Workers its tests import), DPRB-001 (the probeDoor function src/targets.ts imports to probe the door)
- **Blocks:** MON-004

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WAITS ON (open owner questions): 1 (the alert receiver) for the gate steps that read the real channel; 2 (the production drill window) and 3 (creating the canary document) for gate steps 33 to 40; 4 (adding the `monitor` and `promotion` clients) for the `door` target in production; 6 (production pages-down, default no) only if the owner says yes. The automated proofs run on throwaway Workers and wait on none of them.

FUSION: this task owns the door-only alert proof `MON-DOOR-ONLY-ALERT` (F5) and depends on DPRB-001 for `probeDoor`. The canary is RDR-001's (`node packages/web/scripts/canary-page.mjs create|break|restore|status`, marker `holocron-canary-serving`) (F3). The two page flows are both owned here and share one test file.

## Amendments

AMENDMENT 2 (2026-11-09) — the RED-evidence contract and the teardown-masking repair, not the task. Sources: the owner's directive of 2026-11-09 — "At most ONE more review cycle each. A review that returns only non-blocking findings is a PASS — land it and record the findings as follow-ups on the sprint record. Do not open a further cycle for advisories. If the next cycle returns a BLOCKING defect you cannot fix inside that same cycle, record the task blocked with the exact reason and move on."; the attempt-door decision `attempts_due:MON-003:start`; and the triage verdict `contract` for this route, whose target is the AC-3 and AC-4 RED-evidence requirement in this file, at AGENT INSTRUCTIONS line 321 and EVIDENCE GATES line 348 — it must name the commit a RED is captured at, the failure shape that counts, and that the capture is once per task rather than once per cycle, with the open teardown-masking repair behind U-MON-003-6 given an owner because it sits in MON-002's harness.

Why a refine and not a split: both blocking findings and the open uncertainty are satisfiable inside this one task, on one seam — the RED evidence, which is re-captured at an existing commit and changes no product code, and the test file's own teardown, which is WRITE-ALLOWED here. No smaller seam delivers the task's promise: the probe, the two-failure incident rule, the webhook POST and the scheduled entry exist only as one chain, and a half holding the evidence without the product would certify nothing.

What changed:

- AGENT INSTRUCTIONS names the commit a RED is captured at (`18145b910337ab5af38094ecd379554e434ef425`, the task's base), the failure shape that counts (the behavior is absent: `packages/monitor/wrangler.jsonc` declares `main` `src/index.ts`, that file does not exist at that commit, so the monitor cannot be deployed and no probe, row, message or incident exists), the shapes that do not count (Cloudflare account codes 10429, 10007, 10000, 10013 and 9109, a credential, a fixture timeout, a teardown fault), and that one capture per task at the base commit is the whole requirement — no cycle or review asks for another, and a green candidate cannot produce one.
- The two RED rows in the ORCHESTRATOR VERIFICATION PROTOCOL name that commit and that shape in their expected result, and their positive example is the base-commit worktree holding this task's test file and none of the five new `src/` files.
- EVIDENCE GATES replaces "RED and GREEN logs under `.tmp/MON-003/cycle-N/`" with one retained RED artifact per named case at the base commit (`FLOW-ARCH05-health-alert-pages`, `FLOW-ARCH05-wrong-content-alert`, `MON-RECOVERED-ONCE`, `MON-WEBHOOK-RETRY`, `MON-NO-FULCRUM-HOST`, `MON-TITLES-NAMED-PER-CLASS`, `MON-DOOR-ONLY-ALERT`), keeps GREEN logs per cycle, and states that no second RED is required or possible.
- AC-3's `MON-RECOVERED-ONCE` RED and AC-4's `MON-WEBHOOK-RETRY` RED are re-captured at that base commit in this run, and their proof rows cite the new artifacts instead of the cycle-1 ones that died on codes 10429 and 10007 before the monitor was exercised.
- CRITICAL CONSTRAINTS gains one MUST that gives the teardown-masking repair an owner inside this task: the `finally { await stack.teardown(); }` that replaces the body's assertion error is in `page-alerts.test.ts`, which is WRITE-ALLOWED here, while the throwing `teardown()` is MON-002's, so every case runs its body and the stack's `teardown()` through one helper in that file that keeps the body's error, runs teardown in a `finally`, and rethrows the body's error with the teardown fault attached (a fault alone when the body passed). U-MON-003-6 closes only when the assertion line a mutated run reaches survives teardown.
- ORCHESTRATOR VERIFICATION PROTOCOL gains one row, `GREEN MON-TEARDOWN-KEEPS-BODY-ERROR`, running that helper's own case in the same file: a body that throws plus a teardown that throws yields the body's error with the teardown fault attached. It needs no deploy, so the closing proof for U-MON-003-6 costs seconds instead of a twenty-minute mutation run.
- EVIDENCE GATES records that a mutation run, when one is taken, reports the case's own assertion line rather than a teardown error, and that the helper case's log is the observed proof.

Why this is satisfiable in one implementer run and one review: the RED work is minutes of capture at an existing commit and touches no product code; the teardown repair is one helper and one small case inside a file already WRITE-ALLOWED; and every other proof this task asks for already passes at the candidate.

What did NOT change: the objective and success state; AC-1 to AC-7 and TC-1 to TC-23 with every assertion, `verify` command, scenario, negative control, build proof, fixture, `red_input` and verification service in them; the two owned flows and the gate steps that read them; the real-service requirements; the existing CRITICAL CONSTRAINTS entries; the GUARDRAILS (WRITE-ALLOWED and WRITE-PROHIBITED) byte for byte; the review criteria; the dependencies; `exclusive_resources`; `integration_obligations`, byte for byte; and the REQUIREMENT-CONTRACT block, which gains no requirement, no obligation and no field.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MON-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "monitor_stack_with_door": {
   "description": "A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002): the pages stack below plus a run-scoped door Worker `hm-e2e-<run>-door` (the archive door deployed from this tree with the preview bindings), a read-only client `monitor-e2e-<run>` issued by `holo clients issue --scopes archive:read --env preview` and set as DOOR_PROBE_KEY, and DOOR_PROBE_URL pointing at the door Worker's /mcp. The test acts only after the monitor's own cron has written a `probe_results` row of class `ok` for both targets.",
   "seed_method": "cli",
   "records": [
    "1 `probe_results` row of class `ok` with target `pages`",
    "1 `probe_results` row of class `ok` with target `door`",
    "0 messages held by the sink"
   ]
  },
  "monitor_stack_pages_ok": {
   "description": "A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are probed. The test acts only after the monitor's own cron has written a `probe_results` row of class `ok`.",
   "seed_method": "cli",
   "records": [
    "1 `probe_results` row of class `ok` written by the monitor's own cron",
    "0 messages held by the sink",
    "target mode `ok`"
   ]
  },
  "monitor_source_tree": {
   "description": "The packages/monitor tree as MON-001 and this task leave it, with its real wrangler.jsonc, built by the real wrangler bundler into a temporary folder.",
   "seed_method": "cli",
   "records": [
    "1 wrangler.jsonc",
    "1 emitted bundle"
   ]
  },
  "title_table": {
   "description": "The exported title table of src/alert.ts, read as data.",
   "seed_method": "cli",
   "records": [
    "4 classes: `down`, `wrong_content`, `door`, `recovered`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ... WHEN wait until the monitor's own cron has written a `probe_results` row of class `ok`; set the target to mode `down` (it answers HTTP 503) through its control route; read the sink every 10 seconds for up to 300 seconds, and `probe_results` from the monitor's D1 THEN the sink holds exactly 1 message whose `Title` header is `holocron: PAGES`; that message was received at most 300 seconds after the first `down` probe; its body names the probed host and the status `503`; `probe_results` holds 2 consecutive rows of class `down` before the message time; the sink holds 0 messages titled `holocron: WRONG CONTENT`. In a further case (wait until the monitor's own cron has written a `probe_results` row of class `ok`; set the target to mode `down` and, as soon as 1 row of class `down` appears, set it back to mode `ok`): `probe_results` shows 1 row of class `down` followed by 2 rows of class `ok`; the sink holds 0 messages",
   "flow_ref": "FLOW-ARCH05-health-alert-pages",
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "FLOW-ARCH05-health-alert-pages",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "positive_example": "with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds",
   "red_input": "today packages/monitor does not exist: `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts` finds no package, and no Worker is probing anything",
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
      "the probe or the incident rule is a no-op, so the sink stays empty after two failed probes",
      "the alert title is hardcoded to one class, so a pages outage and a wrong-content page read the same",
      "the alert is sent after the first failure, so the single-hiccup case raises a message",
      "the incident state is kept in module memory and unchanged between cron invocations, so no incident ever opens"
     ],
     "red_input": "today packages/monitor does not exist: `pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts` finds no package, and no Worker is probing anything"
    },
    "evidence": {
     "forms": [
      "event_log",
      "api_response",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves two consecutive failed scheduled probes of the pages produce exactly one `holocron: PAGES` message inside the five-minute bound, and one failed probe produces none",
     "examples": [
      "a scheduled handler that classifies a fetch result and writes `probe_results`",
      "an incident rule reading the last rows from D1",
      "an HTTP POST to the webhook with a `Title` header"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "wait until the monitor's own cron has written a `probe_results` row of class `ok`",
        "set the target to mode `down` (it answers HTTP 503) through its control route",
        "read the sink every 10 seconds for up to 300 seconds, and `probe_results` from the monitor's D1"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink holds exactly 1 message whose `Title` header is `holocron: PAGES`",
        "that message was received at most 300 seconds after the first `down` probe",
        "its body names the probed host and the status `503`",
        "`probe_results` holds 2 consecutive rows of class `down` before the message time",
        "the sink holds 0 messages titled `holocron: WRONG CONTENT`"
       ],
       "must_not_observe": [
        "a message received before the second `down` probe",
        "a second `holocron: PAGES` message while the target stays down",
        "an empty sink"
       ]
      }
     },
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "wait until the monitor's own cron has written a `probe_results` row of class `ok`",
        "set the target to mode `down` and, as soon as 1 row of class `down` appears, set it back to mode `ok`",
        "wait 200 seconds, reading the sink every 10 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "`probe_results` shows 1 row of class `down` followed by 2 rows of class `ok`",
        "the sink holds 0 messages"
       ],
       "must_not_observe": [
        "1 or more messages in the sink where 0 are expected",
        "a `down` row counted as an incident"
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
   "primary": true,
   "description": "GIVEN A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ... WHEN wait until the monitor's own cron has written a `probe_results` row of class `ok`; set the target to mode `wrong` (HTTP 200, body without `holocron-canary-serving`); read the sink every 10 seconds for up to 300 seconds THEN the sink holds exactly 1 message whose `Title` header is `holocron: WRONG CONTENT`; that message was received at most 300 seconds after the first `wrong_content` probe; `probe_results` holds 2 consecutive rows of class `wrong_content` with `http_status` 200; the sink holds 0 messages titled `holocron: PAGES`. In a further case (keep the target in mode `ok` (HTTP 200 with the marker) for 4 scheduled probes; read the sink): `probe_results` holds 4 consecutive rows of class `ok`; the sink holds 0 messages",
   "flow_ref": "FLOW-ARCH05-wrong-content-alert",
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "FLOW-ARCH05-wrong-content-alert",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert",
   "positive_example": "with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES`",
   "red_input": "today no monitor exists, and a page that answers 200 without its marker raises nothing anywhere",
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
      "the probe compares only the HTTP status, so a 200 without the marker counts as healthy and the sink stays empty",
      "wrong content is reported with the pages-down title, so `holocron: PAGES` arrives instead of `holocron: WRONG CONTENT`",
      "the marker check is hardcoded to pass, so removing the marker changes nothing"
     ],
     "red_input": "today no monitor exists, and a page that answers 200 without its marker raises nothing anywhere"
    },
    "evidence": {
     "forms": [
      "event_log",
      "api_response",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an HTTP 200 without the marker is classed `wrong_content`, reported as `holocron: WRONG CONTENT` after two consecutive failures inside the bound, and distinguishable from a down page",
     "examples": [
      "a body check for the marker string after the status check",
      "a class column in `probe_results` with the value `wrong_content`",
      "a title table that maps each class to its own title"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "wait until the monitor's own cron has written a `probe_results` row of class `ok`",
        "set the target to mode `wrong` (HTTP 200, body without `holocron-canary-serving`)",
        "read the sink every 10 seconds for up to 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink holds exactly 1 message whose `Title` header is `holocron: WRONG CONTENT`",
        "that message was received at most 300 seconds after the first `wrong_content` probe",
        "`probe_results` holds 2 consecutive rows of class `wrong_content` with `http_status` 200",
        "the sink holds 0 messages titled `holocron: PAGES`"
       ],
       "must_not_observe": [
        "a message titled `holocron: PAGES`",
        "a message received before the second `wrong_content` probe",
        "an empty sink"
       ]
      }
     },
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "keep the target in mode `ok` (HTTP 200 with the marker) for 4 scheduled probes",
        "read the sink"
       ]
      },
      "end_state": {
       "must_observe": [
        "`probe_results` holds 4 consecutive rows of class `ok`",
        "the sink holds 0 messages"
       ],
       "must_not_observe": [
        "1 or more messages in the sink where 0 are expected",
        "a row of class `wrong_content`"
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
   "description": "GIVEN A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ... WHEN wait for an `ok` probe; set the target to mode `down` until the `holocron: PAGES` message is in the sink; set the target to mode `ok` and read the sink for 200 seconds THEN the sink holds exactly 1 message titled `holocron: RECOVERED`; the `incidents` row has a non-null `closed_at`; 3 or more `ok` probes follow the incident",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "MON-RECOVERED-ONCE",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE",
   "positive_example": "after 2 `down` probes and one `holocron: PAGES` message, setting the target back to `ok` produces exactly 1 message titled `holocron: RECOVERED` and no second one",
   "red_input": "today there is no monitor, so no recovery message exists",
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
      "the incident is never closed, so no recovery message is sent",
      "the recovery message is sent on every ok probe instead of once",
      "the recovery title is hardcoded empty"
     ],
     "red_input": "today there is no monitor, so no recovery message exists"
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
     "range": "anything that proves the first ok probe after an open incident sends one `holocron: RECOVERED` and closes the incident",
     "examples": [
      "an `incidents` row with `closed_at` set"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "wait for an `ok` probe",
        "set the target to mode `down` until the `holocron: PAGES` message is in the sink",
        "set the target to mode `ok` and read the sink for 200 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink holds exactly 1 message titled `holocron: RECOVERED`",
        "the `incidents` row has a non-null `closed_at`",
        "3 or more `ok` probes follow the incident"
       ],
       "must_not_observe": [
        "a second `holocron: RECOVERED` message",
        "an open incident left in D1, so 0 closed rows"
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
   "description": "GIVEN A run-scoped monitor stack built by `openMonitorStack()` (MON-002): the monitor Worker deployed from this tree with CANARY_URL set to the target Worker's `/d/canary` page, which answers HTTP 200 with the marker `holocron-canary-serving`, ALERT_WEBHOOK_URL set to the sink Worker, and DOOR_PROBE_URL unset so only the pages are ... WHEN set the sink to answer HTTP 500 to the next POST only; set the target to mode `down` until 2 `down` probes exist; read the sink for 300 seconds THEN the sink recorded 1 refused POST (500) followed by 1 accepted POST titled `holocron: PAGES`; the sink holds exactly 1 stored message; the incident row has a non-null `notified_at` only after the accepted POST",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "MON-WEBHOOK-RETRY",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY",
   "positive_example": "when the sink answers HTTP 500 to the first alert POST, the incident stays unnotified and the next minute's POST delivers exactly 1 stored message",
   "red_input": "a monitor that marks an incident notified before the webhook answers 2xx loses the alert when the channel is briefly down",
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
      "a failed webhook POST marks the incident notified, so the alert is dropped and the sink stays empty",
      "the retry sends a second message after the first succeeded"
     ],
     "red_input": "a monitor that marks an incident notified before the webhook answers 2xx loses the alert when the channel is briefly down"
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
     "range": "anything that proves an alert is retried on the next scheduled run until the webhook answers 2xx, and is delivered once",
     "examples": [
      "`notified_at` set only after a 2xx",
      "an unnotified incident re-sent on the next run"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_pages_ok",
      "action": {
       "actor": "operator",
       "steps": [
        "set the sink to answer HTTP 500 to the next POST only",
        "set the target to mode `down` until 2 `down` probes exist",
        "read the sink for 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink recorded 1 refused POST (500) followed by 1 accepted POST titled `holocron: PAGES`",
        "the sink holds exactly 1 stored message",
        "the incident row has a non-null `notified_at` only after the accepted POST"
       ],
       "must_not_observe": [
        "an empty sink after 300 seconds",
        "2 stored messages for 1 incident"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN The packages/monitor tree as MON-001 and this task leave it, with its real wrangler.jsonc, built by the real wrangler bundler into a temporary folder. WHEN run `wrangler deploy --dry-run --outdir <tmp>` for packages/monitor; search the emitted bundle and wrangler.jsonc for the Fulcrum host names THEN the bundle contains `CANARY_URL` and `DOOR_PROBE_URL`; 0 matches for `inference1|inference2|kamino|tail011a51|HOLO_HIVE_HOST` in the bundle and the config; `services` in wrangler.jsonc is absent or `[]`",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "MON-NO-FULCRUM-HOST",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST",
   "positive_example": "the bundle `wrangler deploy --dry-run` emits holds the strings `CANARY_URL` and `DOOR_PROBE_URL` and none of `inference1`, `inference2`, `kamino`, `tail011a51` or `HOLO_HIVE_HOST`",
   "red_input": "a bundle or config that names a Fulcrum host would let the monitor open a connection to the research product",
   "test_tier": "integration",
   "verification_service": "the real wrangler bundler (`wrangler deploy --dry-run --outdir`) over the real packages/monitor tree, plus the real wrangler.jsonc",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real wrangler bundler (`wrangler deploy --dry-run --outdir`) over the real packages/monitor tree, plus the real wrangler.jsonc",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a probe target for the research host is added, so the bundle names `inference1` and the test is removed from green",
      "the wrangler config gains a service binding to the hive, so the binding list is no longer empty"
     ],
     "red_input": "a bundle or config that names a Fulcrum host would let the monitor open a connection to the research product"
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
     "range": "anything that proves the monitor's probe targets are the canary page and the door only",
     "examples": [
      "a grep over the emitted bundle",
      "a read of `services` and `vars` in wrangler.jsonc"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_source_tree",
      "action": {
       "actor": "operator",
       "steps": [
        "run `wrangler deploy --dry-run --outdir <tmp>` for packages/monitor",
        "search the emitted bundle and wrangler.jsonc for the Fulcrum host names"
       ]
      },
      "end_state": {
       "must_observe": [
        "the bundle contains `CANARY_URL` and `DOOR_PROBE_URL`",
        "0 matches for `inference1|inference2|kamino|tail011a51|HOLO_HIVE_HOST` in the bundle and the config",
        "`services` in wrangler.jsonc is absent or `[]`"
       ],
       "must_not_observe": [
        "1 or more matches for `inference1` where 0 are expected",
        "a binding naming a host other than the canary and the door"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-6",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN The exported title table of src/alert.ts, read as data. WHEN call the title lookup for each of the 4 classes `down`, `wrong_content`, `door`, `recovered` THEN the 4 results are `holocron: PAGES`, `holocron: WRONG CONTENT`, `holocron: DOOR`, `holocron: RECOVERED`; the 4 results are pairwise different",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "MON-TITLES-NAMED-PER-CLASS",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS",
   "positive_example": "the title table maps `down` to `holocron: PAGES`, `wrong_content` to `holocron: WRONG CONTENT`, `door` to `holocron: DOOR` and `recovered` to `holocron: RECOVERED`, four different strings",
   "red_input": "a table where `door` maps to `holocron: PAGES` makes a door-only failure read as the pages being down",
   "test_tier": "unit",
   "verification_service": "none: a pure function (title lookup); no I/O",
   "unit_test_justified": "UNIT_TEST_JUSTIFIED: This task involves pure logic with zero I/O. A title lookup is a total function over four literals; unit tests justified because the door class has no visible flow here and its real end-to-end alert proof sits with the door probe.",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "unit",
    "verification_service": "none: a pure function (title lookup); no I/O",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "two classes share one title",
      "the door class is absent from the table",
      "the table is empty"
     ],
     "red_input": "a table where `door` maps to `holocron: PAGES` makes a door-only failure read as the pages being down"
    },
    "evidence": {
     "forms": [
      "stdout"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each failure class has its own title",
     "examples": [
      "a `Record<Class, string>` with four distinct values"
     ]
    },
    "cases": [
     {
      "start_ref": "title_table",
      "action": {
       "actor": "test",
       "steps": [
        "call the title lookup for each of the 4 classes `down`, `wrong_content`, `door`, `recovered`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the 4 results are `holocron: PAGES`, `holocron: WRONG CONTENT`, `holocron: DOOR`, `holocron: RECOVERED`",
        "the 4 results are pairwise different"
       ],
       "must_not_observe": [
        "an empty result",
        "two equal titles"
       ]
      }
     }
    ],
    "unit_test_justified": "UNIT_TEST_JUSTIFIED: This task involves pure logic with zero I/O. A title lookup is a total function over four literals; unit tests justified because the door class has no visible flow here and its real end-to-end alert proof sits with the door probe."
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-7",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN A run-scoped monitor stack from `openMonitorStack({ door: true })` (MON-002): the pages stack below plus a run-scoped door Worker `hm-e2e-<run>-door` (the archive door deployed from this tree with the preview bindings), a read-only client `monitor-e2e-<run>` issued by `holo clients issue --scopes archive:read --env preview` and ... WHEN wait until both targets (`pages` and `door`) have a `probe_results` row of class `ok` written by the monitor's own cron; upload and deploy a version of the run-scoped door Worker with a blank public address (`wrangler versions upload --var 'PUBLIC_DOCS_ORIGIN: '`, then `versions deploy <id>@100`); read the sink every 10 seconds for up to 300 seconds THEN the sink holds exactly 1 message whose `Title` header is `holocron: DOOR`; that message was received at most 300 seconds after the first failed door probe, and its body names `DOOR_HTTP` and `500`; `probe_results` holds 2 consecutive rows with target `door` and class `door`, and every row with target `pages` stays class `ok`; the sink holds 0 messages titled `holocron: PAGES` or `holocron: WRONG CONTENT`. In a further case (wait until both targets have a row of class `ok`; revoke the monitor's door client with `holo clients revoke monitor-e2e-<run> --env preview`): the sink holds exactly 1 message titled `holocron: DOOR` whose body names `DOOR_KEY_REFUSED`; the `pages` rows stay class `ok`",
   "flow_ref": null,
   "test_file": "packages/monitor/tests/integration/page-alerts.test.ts",
   "test_function": "MON-DOOR-ONLY-ALERT",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT",
   "positive_example": "with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES`",
   "red_input": "today no monitor exists and nothing probes the door, so an MCP-only failure raises no message",
   "test_tier": "e2e",
   "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand, plus a run-scoped copy of the archive door (Worker hm-e2e-<run>-door, the preview stack's real bindings) and a read-only client issued by the real `holo clients issue --env preview`",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/monitor-alert-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real Cloudflare Workers on the operator's account: a run-scoped holocron-monitor deployed with wrangler from this tree on its own per-minute cron and its own run-scoped D1 database, a run-scoped target Worker, and a run-scoped sink Worker whose recorded messages the test reads back over HTTP; nothing is fired by hand, plus a run-scoped copy of the archive door (Worker hm-e2e-<run>-door, the preview stack's real bindings) and a read-only client issued by the real `holo clients issue --env preview`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the door verdict is never read, so a broken door raises nothing and the sink stays empty",
      "a door failure is reported with the pages title, so `holocron: PAGES` arrives instead of `holocron: DOOR`",
      "the page and door failure counts are shared, so one failing page and one failing door open an incident without two consecutive failures of the same target",
      "the door probe is a no-op stub that always reports ok"
     ],
     "red_input": "today no monitor exists and nothing probes the door, so an MCP-only failure raises no message"
    },
    "evidence": {
     "forms": [
      "event_log",
      "api_response",
      "db_query"
     ],
     "examples": [],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves two consecutive failed door probes raise exactly one `holocron: DOOR` message inside the five-minute bound, and a healthy page does not hide or duplicate it",
     "examples": [
      "a `probe_results` row with target `door` and class `door`",
      "a sink message titled `holocron: DOOR`"
     ]
    },
    "cases": [
     {
      "start_ref": "monitor_stack_with_door",
      "action": {
       "actor": "operator",
       "steps": [
        "wait until both targets (`pages` and `door`) have a `probe_results` row of class `ok` written by the monitor's own cron",
        "upload and deploy a version of the run-scoped door Worker with a blank public address (`wrangler versions upload --var 'PUBLIC_DOCS_ORIGIN: '`, then `versions deploy <id>@100`)",
        "read the sink every 10 seconds for up to 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink holds exactly 1 message whose `Title` header is `holocron: DOOR`",
        "that message was received at most 300 seconds after the first failed door probe, and its body names `DOOR_HTTP` and `500`",
        "`probe_results` holds 2 consecutive rows with target `door` and class `door`, and every row with target `pages` stays class `ok`",
        "the sink holds 0 messages titled `holocron: PAGES` or `holocron: WRONG CONTENT`"
       ],
       "must_not_observe": [
        "a message titled `holocron: PAGES`",
        "a second `holocron: DOOR` message while the door stays broken",
        "an empty sink"
       ]
      }
     },
     {
      "start_ref": "monitor_stack_with_door",
      "action": {
       "actor": "operator",
       "steps": [
        "wait until both targets have a row of class `ok`",
        "revoke the monitor's door client with `holo clients revoke monitor-e2e-<run> --env preview`",
        "read the sink for up to 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "the sink holds exactly 1 message titled `holocron: DOOR` whose body names `DOOR_KEY_REFUSED`",
        "the `pages` rows stay class `ok`"
       ],
       "must_not_observe": [
        "a message titled `holocron: PAGES`",
        "an empty sink"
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
   "description": "the sink holds exactly 1 message whose `Title` header is `holocron: PAGES`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "positive_example": "with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "that message was received at most 300 seconds after the first `down` probe.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "positive_example": "with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "its body names the probed host and the status `503`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "positive_example": "with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`probe_results` holds 2 consecutive rows of class `down` before the message time.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages",
   "positive_example": "with the target answering 503 for two consecutive scheduled probes, the sink holds one message titled `holocron: PAGES` within 300 seconds"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "the sink holds exactly 1 message whose `Title` header is `holocron: WRONG CONTENT`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert",
   "positive_example": "with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "that message was received at most 300 seconds after the first `wrong_content` probe.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert",
   "positive_example": "with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`probe_results` holds 2 consecutive rows of class `wrong_content` with `http_status` 200.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert",
   "positive_example": "with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "the sink holds 0 messages titled `holocron: PAGES`.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert",
   "positive_example": "with the target answering 200 without the marker for two consecutive scheduled probes, the sink holds one message titled `holocron: WRONG CONTENT` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "the sink holds exactly 1 message titled `holocron: RECOVERED`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE",
   "positive_example": "after 2 `down` probes and one `holocron: PAGES` message, setting the target back to `ok` produces exactly 1 message titled `holocron: RECOVERED` and no second one"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "the `incidents` row has a non-null `closed_at`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE",
   "positive_example": "after 2 `down` probes and one `holocron: PAGES` message, setting the target back to `ok` produces exactly 1 message titled `holocron: RECOVERED` and no second one"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "3 or more `ok` probes follow the incident.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-RECOVERED-ONCE",
   "positive_example": "after 2 `down` probes and one `holocron: PAGES` message, setting the target back to `ok` produces exactly 1 message titled `holocron: RECOVERED` and no second one"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "the sink recorded 1 refused POST (500) followed by 1 accepted POST titled `holocron: PAGES`.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY",
   "positive_example": "when the sink answers HTTP 500 to the first alert POST, the incident stays unnotified and the next minute's POST delivers exactly 1 stored message"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "the sink holds exactly 1 stored message.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY",
   "positive_example": "when the sink answers HTTP 500 to the first alert POST, the incident stays unnotified and the next minute's POST delivers exactly 1 stored message"
  },
  {
   "id": "TC-14",
   "type": "test_criterion",
   "description": "the incident row has a non-null `notified_at` only after the accepted POST.",
   "maps_to_ac": "AC-4",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-WEBHOOK-RETRY",
   "positive_example": "when the sink answers HTTP 500 to the first alert POST, the incident stays unnotified and the next minute's POST delivers exactly 1 stored message"
  },
  {
   "id": "TC-15",
   "type": "test_criterion",
   "description": "the bundle contains `CANARY_URL` and `DOOR_PROBE_URL`.",
   "maps_to_ac": "AC-5",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST",
   "positive_example": "the bundle `wrangler deploy --dry-run` emits holds the strings `CANARY_URL` and `DOOR_PROBE_URL` and none of `inference1`, `inference2`, `kamino`, `tail011a51` or `HOLO_HIVE_HOST`"
  },
  {
   "id": "TC-16",
   "type": "test_criterion",
   "description": "0 matches for `inference1|inference2|kamino|tail011a51|HOLO_HIVE_HOST` in the bundle and the config.",
   "maps_to_ac": "AC-5",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST",
   "positive_example": "the bundle `wrangler deploy --dry-run` emits holds the strings `CANARY_URL` and `DOOR_PROBE_URL` and none of `inference1`, `inference2`, `kamino`, `tail011a51` or `HOLO_HIVE_HOST`"
  },
  {
   "id": "TC-17",
   "type": "test_criterion",
   "description": "`services` in wrangler.jsonc is absent or `[]`.",
   "maps_to_ac": "AC-5",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-NO-FULCRUM-HOST",
   "positive_example": "the bundle `wrangler deploy --dry-run` emits holds the strings `CANARY_URL` and `DOOR_PROBE_URL` and none of `inference1`, `inference2`, `kamino`, `tail011a51` or `HOLO_HIVE_HOST`"
  },
  {
   "id": "TC-18",
   "type": "test_criterion",
   "description": "the 4 results are `holocron: PAGES`, `holocron: WRONG CONTENT`, `holocron: DOOR`, `holocron: RECOVERED`.",
   "maps_to_ac": "AC-6",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS",
   "positive_example": "the title table maps `down` to `holocron: PAGES`, `wrong_content` to `holocron: WRONG CONTENT`, `door` to `holocron: DOOR` and `recovered` to `holocron: RECOVERED`, four different strings"
  },
  {
   "id": "TC-19",
   "type": "test_criterion",
   "description": "the 4 results are pairwise different.",
   "maps_to_ac": "AC-6",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-TITLES-NAMED-PER-CLASS",
   "positive_example": "the title table maps `down` to `holocron: PAGES`, `wrong_content` to `holocron: WRONG CONTENT`, `door` to `holocron: DOOR` and `recovered` to `holocron: RECOVERED`, four different strings"
  },
  {
   "id": "TC-20",
   "type": "test_criterion",
   "description": "the sink holds exactly 1 message whose `Title` header is `holocron: DOOR`.",
   "maps_to_ac": "AC-7",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT",
   "positive_example": "with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-21",
   "type": "test_criterion",
   "description": "that message was received at most 300 seconds after the first failed door probe, and its body names `DOOR_HTTP` and `500`.",
   "maps_to_ac": "AC-7",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT",
   "positive_example": "with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-22",
   "type": "test_criterion",
   "description": "`probe_results` holds 2 consecutive rows with target `door` and class `door`, and every row with target `pages` stays class `ok`.",
   "maps_to_ac": "AC-7",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT",
   "positive_example": "with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES`"
  },
  {
   "id": "TC-23",
   "type": "test_criterion",
   "description": "the sink holds 0 messages titled `holocron: PAGES` or `holocron: WRONG CONTENT`.",
   "maps_to_ac": "AC-7",
   "verify": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t MON-DOOR-ONLY-ALERT",
   "positive_example": "with the run-scoped door answering HTTP 500 for two consecutive scheduled probes while the target page stays ok, the sink holds exactly one message titled `holocron: DOOR` carrying `DOOR_HTTP` and none titled `holocron: PAGES`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/monitor/src/probe.ts (NEW)",
   "packages/monitor/src/incident.ts (NEW)",
   "packages/monitor/src/alert.ts (NEW)",
   "packages/monitor/src/targets.ts (NEW)",
   "packages/monitor/src/index.ts (NEW)",
   "packages/monitor/tests/integration/page-alerts.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/monitor/package.json, wrangler.jsonc, vitest configs and migrations - MON-001's",
   "packages/monitor/tests/integration/harness/** - MON-002's",
   "packages/monitor/src/door-probe.ts - DPRB-001's; this task imports from it",
   "packages/monitor/src/heartbeat.ts and scripts/status.mjs - MON-004's",
   "packages/archive/**, packages/web/** and packages/platform/** - read as the pattern, never changed"
  ]
 },
 "exclusive_resources": [],
 "integration_obligations": [
  {
   "id": "IO-FLOW-ARCH05-health-alert-pages",
   "owner_task_id": "MON-003",
   "flow_ref": "FLOW-ARCH05-health-alert-pages",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-ARCH05-health-alert-pages exits 0 on the trunk, with one `holocron: PAGES` message received within 300 seconds of the first failed probe and none after one failed probe.",
   "available_after": [
    "MON-002",
    "MON-003"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/monitor/src/**",
    "packages/monitor/tests/integration/page-alerts.test.ts",
    "packages/monitor/tests/integration/harness/**"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MON-003",
     "flow_ref": "FLOW-ARCH05-health-alert-pages",
     "command": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-health-alert-pages"
    }
   ]
  },
  {
   "id": "IO-FLOW-ARCH05-wrong-content-alert",
   "owner_task_id": "MON-003",
   "flow_ref": "FLOW-ARCH05-wrong-content-alert",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-ARCH05-wrong-content-alert exits 0 on the trunk, with one `holocron: WRONG CONTENT` message received within 300 seconds and no `holocron: PAGES` message.",
   "available_after": [
    "MON-003",
    "RDR-001"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/monitor/src/**",
    "packages/monitor/tests/integration/page-alerts.test.ts",
    "packages/web/scripts/canary-page.mjs"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MON-003",
     "flow_ref": "FLOW-ARCH05-wrong-content-alert",
     "command": "pnpm -C packages/monitor exec vitest run tests/integration/page-alerts.test.ts -t FLOW-ARCH05-wrong-content-alert"
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "MON-003",
  "commit_sha": "7b24e8e39e18cfb81e8650a92f843bcdbebbc713",
  "done": "This cycle did the two things AMENDMENT 2 asked for and nothing else. First, the teardown-masking repair now has an owner in page-alerts.test.ts: one helper, runCase(body, teardown), runs the body first, runs teardown in a finally whose own fault is captured rather than thrown, rethrows the body's error as the same object with the teardown fault appended to its message and set as its cause, and throws a teardown fault on its own when the body passed; every case that owns a resource (both page flows, MON-RECOVERED-ONCE, MON-WEBHOOK-RETRY, MON-NO-FULCRUM-HOST's temporary bundle directory, and both MON-DOOR-ONLY-ALERT stacks) runs through it, and MON-TEARDOWN-KEEPS-BODY-ERROR proves the contract with a throwing body plus a throwing teardown and no deploy. Second, all seven REDs were re-captured once at the task's base commit 18145b910337ab5af38094ecd379554e434ef425 in a detached worktree at that commit holding this task's test file and none of the five new src files: both flows through run_flow.py --expect red (receipts head=18145b9, @@GATE-EXIT=1@@) and the five named cases through their own locked vitest commands, each exiting 1 at 'deploying hm-e2e-<run>-monitor' with wrangler's 'The entry-point file at .../packages/monitor/src/index.ts was not found' (MON-TITLES at its ERR_MODULE_NOT_FOUND import of src/alert.ts, MON-NO-FULCRUM-HOST at 'wrangler deploy --dry-run exited 1' on the same missing entry point). Then every case was turned GREEN on the real account, one run at a time: FLOW-ARCH05-health-alert-pages (one failed probe -> 0 messages; stopped page -> one holocron: PAGES at 60 198 ms naming the host and 503, two consecutive down rows before it, no repeat after the quiet window), FLOW-ARCH05-wrong-content-alert (one holocron: WRONG CONTENT at 61 565 ms, two wrong_content rows with http_status 200, 0 PAGES), MON-RECOVERED-ONCE (1 RECOVERED, closed_at set, 3 ok probes after), MON-WEBHOOK-RETRY (refused then accepted, notified_at after the accepted POST), MON-NO-FULCRUM-HOST (bundle has CANARY_URL and DOOR_PROBE_URL, 0 Fulcrum matches, services []), MON-TITLES-NAMED-PER-CLASS (4 distinct titles), MON-DOOR-ONLY-ALERT (one holocron: DOOR carrying DOOR_HTTP/500 at 61 037 ms with pages ok, and one carrying DOOR_KEY_REFUSED after the real client revoke), and MON-TEARDOWN-KEEPS-BODY-ERROR. Biome, root typecheck and fallow:boundaries pass at the committed tree, and git diff --name-only is empty with the task's whole contribution since base being exactly the six WRITE-ALLOWED paths.",
  "deviations": [
    "RED capture used `git worktree add --detach <scratch> 18145b9` instead of `git archive | tar -x`, so the run_flow receipt's head names 18145b9 exactly rather than an unknown tree; node_modules was symlinked from the candidate worktree.",
    "The first FLOW-ARCH05-wrong-content-alert RED attempt died on Cloudflare code 10007 at deployTarget (an account fault, not a RED); it was discarded and re-captured, and only the clean capture is retained.",
    "Three GREEN attempts failed on Cloudflare account faults and were re-run: MON-WEBHOOK-RETRY and MON-DOOR-ONLY-ALERT on the 10000/9109 auth lockout, FLOW-ARCH05-health-alert-pages on a 10000 auth error during the token-refresh window. The failed logs are retained as *.attempt1-cloudflare-*.log and are not counted as greens.",
    "The scratch worktree directory was removed by the environment's scratch cleanup before I could remove it; its git metadata directory .git/worktrees/-mon-003-red-18145b9 is stale and needs `git worktree prune`, which the subagent git guard blocks me from running.",
    "I deleted leftover hm-e2e-* Workers and D1 databases from this task's earlier cycles and from this cycle's failed attempts (account hygiene: nothing billable survives a failure)."
  ],
  "concerns": [
    "The Cloudflare OAuth token locks out (9109 'Max auth failures reached', 10000 'Authentication error', 10429 rate limit) under bursty API use; the e2e cases must be run one at a time, and a run started inside a token-refresh window fails on an account fault rather than on the product.",
    "Leftover read-only preview clients named monitor-e2e-* from earlier cycles remain in the archive preview client table; revoking them is MON-002's teardown's job, not this task's.",
    "MON-TEARDOWN-KEEPS-BODY-ERROR is a unit-tier case living in the e2e file because the contract puts the helper there; it needs no deploy and costs milliseconds."
  ],
  "findings": [
    "The helper's contract was observed in a real run, not only in its own case: the discarded MON-DOOR-ONLY-ALERT attempt-1 log reports the body's own 'reading probe_results ... failed: Authentication error [code: 10000]' with 'teardown also failed: teardown left resources behind: ...' appended, i.e. a throwing teardown no longer replaces the body's error (U-MON-003-6).",
    "The monitor's own cron delivered every alert inside the five-minute bound on the real account: 60 198 ms (PAGES), 61 565 ms (WRONG CONTENT), 61 037 ms (DOOR), with the recovery and retry paths following on the next minute."
  ],
  "scope_impact": [],
  "feedback": [
    "The RED contract as amended is satisfiable in minutes: seven captures at 18145b9 cost about four minutes of wall clock because the monitor deploy fails before any probe runs.",
    "The e2e lane's real cost is the cron propagation wait, not the assertions; serializing the cases is mandatory on this account."
  ]
}
```
