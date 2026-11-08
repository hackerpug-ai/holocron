# FIX-HIVE-005-2 — Name an unaskable unit instead of a stopped hive, and make the refusal's printed remedy wait on the run it means

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: D (remediation)
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: FIX · PRIORITY: P0 · DEPENDS ON: none · PROPOSED-BY: mastra-planner
> TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

An adversarial review of the sprint's own merged code reproduced two owner-visible defects on `kamino`, read-only, against a hive that was `{state:idle, pid:1488693, version:s03prep-6ab0c8ff}`. Both are in the operator CLI, both are small, and neither is caught by any case the sprint shipped.

1. **A running hive reads as stopped when `systemctl` cannot be asked.** `readUnit()` (`hive.ts` :211-222) decides `enabled` from `systemctl --user is-enabled <unit>`'s *stdout* alone (`enabled.stdout.trim() !== 'enabled'`) and ignores the exit status, so four different situations collapse to `enabled: false`: the unit genuinely `disabled`; the unit `not-found`; no `systemctl` on the host; and the user manager unreachable. Running that same command with `env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS` printed exit 0 and `{state:stopped, pid:null, waiting:2, registeredJobs:[hive.deliver,hive.research-run]}` — an object that contradicts itself, because the hive was idle with a pid one call earlier. Both callers then act on the lie: `holo hive run` is refused `hive_not_running` (`hive.ts` :426-428), and `holo hive stop` prints `hive already stopped; nothing changed` exit 0 (`hive-lifecycle.ts` :405-412) while the unit keeps running under `Restart=always`.

   **Measured on `kamino` (systemd 255, this trunk), which is why the fix can be exact:**

   | Situation | `is-enabled` stdout | stderr | exit |
   |---|---|---|---|
   | unit enabled | `enabled` | — | 0 |
   | unit disabled | `disabled` | — | 1 |
   | unit not found | `not-found` | — | 4 |
   | user manager unreachable (`env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS`) | *(empty)* | `Failed to connect to bus: No medium found` | 1 |
   | no `systemctl` on the host | *(empty)* | spawn error (`ENOENT`) | 127 |

   So **"answered" is a non-empty stdout** and **"cannot ask" is an empty stdout** — the exit status alone cannot tell `disabled` (1) from an unreachable manager (1), which is the trap a careless fix falls into.

2. **The refusal's prescribed remedy does not work.** `readActiveMissionRun()` (`hive-run.ts` :225-249) returns the `mission_runs.id`, and `closingClause()` tells the operator to run `holo hive run --wait ${active.id}` for a `pending` or `running` run. But `--wait` resolves against `hive_runs.local_run_id` (`hive-run.ts` :184-196), which is a different id — the runtime stores the local run id as `mission_runs.idempotency_key` (`hive/jobs.ts` :236 passes `idempotencyKey: localRunId`). Reproduced on `kamino`: mission run `01a1b8af-e526-7b5c-98ee-1bb163a44d9f` carries `idempotency_key 220fdbdf-0cf4-48f7-a62a-73a91c6e89ad`; `--wait 01a1b8af-…` answers `{error: run_not_found}` exit 1, while `--wait 220fdbdf-…` answers `{status: finished, deliveryId: …}` exit 0. `run-refusals.test.ts` :429-431 only asserts the sentence *contains* an id and never runs it, so the gate passed on a sentence nobody had executed.

**Desired.** "Cannot ask" becomes a named refusal at the one place the answer is decided, with a genuinely `disabled`/`not-found` unit still reporting a stopped hive and a stopped run; and the refusal's remedy prints the id `--wait` actually accepts, with a case that executes the printed sentence so the gate can no longer pass on a remedy that does not work. The mission runtime, the gate's floors, the schema and every migration are untouched.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Decide "cannot ask" in exactly one function in `hive.ts`: `readUnitAnswer(home): HiveUnitAnswer`, whose contract is `{kind:'answered', unit}` for a non-empty `is-enabled` stdout and `{kind:'unreadable', name}` for an empty one **or** a `spawnSync` error. `readUnit(home)` becomes its one-line wrapper (an unreadable answer is `{name, enabled:false, mainPid:0}`), so `hive-lifecycle.ts`'s three call sites keep compiling untouched.
- MUST: Make the test of "answered" the stdout, never the exit status. Measured: `disabled` exits 1 and an unreachable user manager exits 1; only the empty stdout separates them.
- MUST: Change **both** in-scope callers to the new answer: `runHere()` in `hive.ts` :420-430 (before `hive_not_running`, before any module is loaded) and `status()` in `hive-read.ts` :228 (before a single count is read). `hive_not_running` still wins for a unit that genuinely answered `disabled` or `not-found`.
- MUST: Answer in the group's byte discipline: one single-line object on stdout with keys `error`, `host`, `unit` in that order, built by the existing `singleLine`; one stderr line beginning `holo hive: hive_unit_unreadable: `; exit 1. No count, no `state`, no `pid`, no `failed` key, no address, port or key.
- MUST: Name the refusal `hive_unit_unreadable`, a new `HiveFailureCode` in `hive.ts` with `EXIT_CODES: 1`, `failureObject` `{error, host, unit}`, and this sentence exactly: `the systemd user manager on <host> could not say whether <unit> is enabled, so the hive's state is unknown and no counts are shown. Check it there with: systemctl --user is-enabled <unit>`. `HiveFailureFields` gains `unit?: string`. Do **not** reuse `hive_answer_unreadable`: its remedy is "ship this release to it", which is the wrong advice for an unreachable bus or a host with no `systemctl`.
- MUST: Leave the `run_already_active` object at its five keys (`error`, `rule`, `host`, `runId`, `status`) with `runId` still the **mission** run id: that is the holder whose subject blocks the topic, and `abandonMissionRun()` closes it by that id. Only the sentence's remedy changes.
- MUST: Resolve the remedy id from the row itself: select `idempotency_key` beside `id` and `status` in `readActiveMissionRun()` and carry it as `ActiveMissionRun.localRunId`. `closingClause()` prints `Wait for it with: holo hive run --wait <localRunId>` for `pending`/`running`, and — only when the key is not a UUID (`UUID_PATTERN`, already in the file) — `Watch it with: holo hive status --json`, so no sentence prescribes a `--wait` that would be refused as `usage`.
- MUST: Add one case that executes the remedy it printed: capture the sentence from the refusal's stderr, run the printed `holo hive run --wait <id>` **verbatim** under a 15 s process bound, and assert it is never answered `run_not_found` (at the trunk it answers exactly that, in under a second). Follow it with the same id under `--within 2` and assert the returned object's `localRunId` is that id and holds no `run_not_found`.
- MUST: Keep every existing assertion. `run-refusals.test.ts` :429-431's `toContain('holo hive run --wait <id>')` is *strengthened*, not replaced: the printed id must equal the first enqueue's `localRunId` and must differ from the mission row's id.
- NEVER: Weaken, delete, retitle, relax or skip a case in `run-refusals.test.ts`, `hive-commands.test.ts`, `lifecycle.test.ts` or `harness/private-hive.ts`.
- NEVER: Change the mission runtime (`src/mission/**`), the gate or its floors, `src/research/**`, `src/hive/**`, `src/http/**`, `src/db/**`, any migration, the schema, `scripts/hive-release.sh`, `packages/archive/**`, `packages/web/**` or `.spec/e2e-policy/**`.
- NEVER: Write `packages/platform/src/cli/commands/hive-lifecycle.ts`. Its `stop()` still decides from `enabled` alone and is **out of this task's write scope**: record it as the named seam in NOTES, do not fix it, and do not assert its current behaviour as correct.
- STRICTLY: Every case runs on the real stack — a private world on the host named by `HOLO_HIVE_HOST`, the real `bin/holo`, the release's own `bin/holo` on the host for the unaskable read, the host's real `systemd --user`, the world's Postgres. No mock, no stub, no skip, no hand-written `hive_runs`, `mission_runs`, `hive_artifacts` or `hive_delivery_outbox` row.

## SPECIFICATION

**Objective.** Make "the unit's state could not be read" a named refusal at the single place it is decided, and make the refusal's printed remedy wait on the run it names.

**Exports.** `hive.ts` (MODIFIED): `HiveFailureCode` gains `'hive_unit_unreadable'`; `HiveFailureFields` gains `unit?: string`; `HiveUnitAnswer`, `readUnitAnswer(home)`, `readUnit(home)` as its wrapper; `runHere()` asks `readUnitAnswer` and refuses. `hive-read.ts` (MODIFIED): `status()` asks `readUnitAnswer` and refuses before reading a count. `hive-run.ts` (MODIFIED): `ActiveMissionRun` gains `localRunId`; `readActiveMissionRun()` selects `idempotency_key`; `closingClause()` prints it. `hive-commands.test.ts` and `run-refusals.test.ts` (MODIFIED): three new cases.

**Mechanism.** (1) `is-enabled` prints a state word on stdout for every question systemd can hear and prints nothing when it cannot be asked, so the empty stdout — not the exit status — is the discriminator. (2) `readUnit` keeps its shape so the write-prohibited lifecycle module still compiles; the decision moves to its one caller-facing function. (3) A refusal returned from `runHere()` precedes module load, `createHiveRun()` and any job, so nothing is recorded. (4) `mission_runs.idempotency_key` is the local run id the runtime was handed, which is the key `hive_runs.local_run_id` and `--wait` share. (5) The case executes the printed sentence, so a sentence that does not work fails the gate.

## IMPLEMENTATION STEPS

1. **RED first.** Add the three cases and capture RED under `.tmp/FIX-HIVE-005-2/cycle-1/red/` before touching a product file: the unaskable status read answering exit 0 with `state: stopped`; the unaskable enqueue answering `hive_not_running`; the printed remedy id answering `run_not_found`.
2. `hive.ts`: add the code to `HiveFailureCode`, `EXIT_CODES`, `failureObject` and `failureSentence`; add `unit?: string`; add `HiveUnitAnswer` + `readUnitAnswer()`; make `readUnit()` its wrapper; switch `runHere()`'s check.
3. `hive-read.ts`: switch `status()`'s `readUnit(io.home)` to `readUnitAnswer(io.home)` and return `refuse(io, 'hive_unit_unreadable', { host: io.host, unit: answer.name })` before any query.
4. `hive-run.ts`: carry `localRunId` on `ActiveMissionRun`, select it in the reader, and print it in `closingClause()`.
5. `hive-commands.test.ts`: two cases (`FIX-HIVE-005-2-status-…`, `FIX-HIVE-005-2-run-…`), each with its own control read; the first builds its own started world inside the case body.
6. `run-refusals.test.ts`: one case (`FIX-HIVE-005-2-the-remedy-…`) on the file's existing `live_seeded_world` shape, extending the `--wait` assertion.
7. Run the three new cases plus the two regression cases, keep every output, then `pnpm typecheck`, `pnpm fallow:boundaries` and biome over the touched files.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **unaskable_unit_world** (cli): `openPrivateHive({ seed: false })` built inside the case, its hive started with `holoHive(['start'], { home, timeoutMs: 300_000 })` and that line asserted; the readable read proven first (exit 0, `state: idle`, `pid` > 0, `version` `<runId>-a`), then the same read on the host under `env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS`. Removed by its own `close()` in a `finally`. 0 run rows, 0 outbox rows.
- **never_started_world** (cli): the suite's own `openPrivateHive({ seed: false })` shared world — no unit installed, so `is-enabled` answers `not-found` — used by the run case as its control. 0 run rows throughout.
- **live_seeded_world** (cli): the shape `FIX-HIVE-005-1` established — `openPrivateHive()` with its hive started and its printed line asserted. Reused by the remedy case; its first enqueue's `localRunId` is the id the sentence must print.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A status read that cannot ask the unit is a named refusal, not a stopped hive [PRIMARY]

**GIVEN** `unaskable_unit_world`, its hive started and its readable status read asserted (`state: idle`, a pid, `<runId>-a`). **WHEN** the same release's `holo hive status --json` runs on the host with `env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS`, and the operator's own read runs again after it. **THEN** the unaskable read exits 1 with one single-line object `{"error": "hive_unit_unreadable", "host": "<HOST>", "unit": "fulcrum-hive.<runId>.service"}` and one stderr line beginning `holo hive: hive_unit_unreadable:` that names the host, the unit and the `systemctl --user is-enabled <unit>` remedy; the object holds no `state`, `pid`, `activeRuns`, `waiting`, `router` or count key; the readable read is byte-for-byte what it was (exit 0, `idle`, the same pid).

| Field | Value |
|---|---|
| Primary | `true` |
| Test | `hive-commands.test.ts :: FIX-HIVE-005-2-status-names-an-unaskable-unit-instead-of-a-stopped-hive` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'FIX-HIVE-005-2-status-names-an-unaskable-unit-instead-of-a-stopped-hive'` |
| Positive example | stdout `{"error": "hive_unit_unreadable", "host": "kamino", "unit": "fulcrum-hive.r5a999d7eee51.service"}`, exit 1; the readable read `{state: idle, pid: 42117, waiting: 0}` exit 0 |
| RED input | at `bc975124` the unaskable read exits 0 with `{state: "stopped", pid: null, waiting: 0, activeRuns: 0, registeredJobs: ["hive.deliver", "hive.research-run"]}` — a self-contradicting object, one call after the same hive read `idle` with pid 1488693 |

SCENARIO_SUMMARY: One live hive read twice: idle with a pid through the operator's path, and a named refusal when the user manager will not say — never "stopped".

### AC-2 — A run refused for an unaskable unit is named as such, and a genuinely stopped hive still answers `hive_not_running`

**GIVEN** `never_started_world` (its unit `not-found`, nothing ever recorded). **WHEN** `holo hive status --json` and `holo hive run --enqueue <topic>` run with the manager readable, and then the same enqueue runs on the host with `env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS`. **THEN** the readable status exits 0 at `state: stopped` with `pid: null` (a `not-found` unit is an answer, not a refusal); the readable enqueue exits 1 with the single line `{"error": "hive_not_running", "host": "<HOST>"}`; the unaskable enqueue exits 1 with `{"error": "hive_unit_unreadable", "host": "<HOST>", "unit": "fulcrum-hive.<runId>.service"}` and one stderr line; `hive_runs` and `mission_runs` both hold 0 rows afterwards.

| Field | Value |
|---|---|
| Primary | `false` |
| Test | `hive-commands.test.ts :: FIX-HIVE-005-2-run-names-an-unaskable-unit-instead-of-a-stopped-hive` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'FIX-HIVE-005-2-run-names-an-unaskable-unit-instead-of-a-stopped-hive'` |
| Positive example | readable status `{state: stopped, pid: null}` exit 0; readable run `{"error": "hive_not_running", "host": "kamino"}` exit 1; unaskable run `{"error": "hive_unit_unreadable", …}` exit 1; counts `0\|0` |
| RED input | at `bc975124` the unaskable enqueue answers the same bytes as a genuinely stopped hive — `{"error": "hive_not_running", "host": "kamino"}` exit 1 — so a person is told to start a hive that may already be running |

SCENARIO_SUMMARY: The two refusals told apart: `not-found`/`disabled` keep `hive_not_running`, and only "could not ask" is `hive_unit_unreadable`, with nothing recorded either way.

### AC-3 — A genuinely disabled unit still reads as a stopped hive and does not become a refusal

**GIVEN** the lifecycle flow's world after its real `holo hive stop`. **WHEN** the unit is read with `systemctl --user is-enabled` and the hive with `holo hive status --json`. **THEN** `is-enabled` prints `disabled`, `status` exits 0 at `state: stopped` with `pid: null`, and no `hive_unit_unreadable` appears in either stream — the existing case must stay green, unchanged, with every assertion it already makes.

| Field | Value |
|---|---|
| Primary | `false` |
| Test | `lifecycle.test.ts :: HIVE-LIFECYCLE-STOP-HOLDS — a real start, a stop that disables and holds 20 s, the idempotent second stop, and a start that re-enables` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'HIVE-LIFECYCLE-STOP-HOLDS'` |
| Positive example | `is-enabled` `disabled`; `status` `{state: stopped, pid: null}` exit 0; the stop line `stopped hive on kamino; the unit is disabled until holo hive start` |
| RED input | the trunk is green here and must stay green: this is the guard that goes red for the plausible wrong fix that decides from the exit status alone (a `disabled` unit exits 1 exactly like an unreachable manager), or that turns every unreadable answer into a refusal without keeping the wrapper's `enabled:false` |

SCENARIO_SUMMARY: The regression bar for the discriminator: a state systemd *can* report is still an answer, and a stopped hive still reads stopped.

### AC-4 — The remedy the refusal prints is the id `--wait` accepts, and executing the printed sentence proves it

**GIVEN** `live_seeded_world` with its hive started, one `--enqueue` accepted (`localRunId` kept) and its mission run live. **WHEN** the same topic is enqueued again and the refusal's stderr is read back and executed. **THEN** the sentence closes `Wait for it with: holo hive run --wait <id>` where `<id>` is the first enqueue's `localRunId` and is not the mission run's id; that printed command, run verbatim, is never answered `run_not_found` (it is still waiting when its 15 s bound ends); the same id under `--within 2` answers an object whose `localRunId` is that id with no `run_not_found`; the refusal's own five-key object is unchanged, and `hive_runs` still holds one row.

| Field | Value |
|---|---|
| Primary | `false` |
| Test | `run-refusals.test.ts :: FIX-HIVE-005-2-the-remedy-the-refusal-prints-waits-on-the-run-it-means` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-2-the-remedy-the-refusal-prints-waits-on-the-run-it-means'` |
| Positive example | printed `Wait for it with: holo hive run --wait 220fdbdf-0cf4-48f7-a62a-73a91c6e89ad`; `--within 2` answers `{host: kamino, localRunId: 220fdbdf-…, status: queued}` exit 0 |
| RED input | at `bc975124` the sentence prints the mission id `01a1b8af-e526-7b5c-98ee-1bb163a44d9f`; executing it answers `{error: run_not_found, …}` exit 1 within a second, while `--wait 220fdbdf-0cf4-48f7-a62a-73a91c6e89ad` answers the run |

SCENARIO_SUMMARY: The remedy read as an operator reads it, then run as an operator would run it: the id resolves, and the gate can no longer pass on a sentence nobody executed.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The unaskable status read exits 1 and its stdout parses to exactly `error`, `host`, `unit` in that order. | AC-1 | error_handling | AC-1 verify |
| TC-2 | That stderr is one line beginning `holo hive: hive_unit_unreadable: `, names the host, the unit and `systemctl --user is-enabled`, and holds no count, `state`, `pid` or `failed` key. | AC-1 | error_handling | AC-1 verify |
| TC-3 | The readable read of the same live hive is unchanged: exit 0, `state: idle`, `pid` > 0, `version` `<runId>-a`, and the same bytes after the unaskable read. | AC-1 | boundary | AC-1 verify |
| TC-4 | A `not-found` unit is still an answer: `status --json` exits 0 at `state: stopped`, `pid: null`. | AC-2 | happy_path | AC-2 verify |
| TC-5 | A readable stopped hive still refuses a run with `{"error": "hive_not_running", "host": …}` exit 1. | AC-2 | boundary | AC-2 verify |
| TC-6 | The unaskable enqueue exits 1 with `hive_unit_unreadable`, one stderr line, and leaves `hive_runs` and `mission_runs` at 0 rows. | AC-2 | security | AC-2 verify |
| TC-7 | After a real stop the unit reads `disabled` and `status` still exits 0 at `state: stopped`, with no `hive_unit_unreadable`. | AC-3 | happy_path | AC-3 verify |
| TC-8 | The printed remedy names the first enqueue's `localRunId` and not the mission run's id. | AC-4 | happy_path | AC-4 verify |
| TC-9 | The printed sentence, run verbatim, is never answered `run_not_found` and is still waiting when its bound ends. | AC-4 | boundary | AC-4 verify |
| TC-10 | The same id under `--within 2` answers that `localRunId` with no `run_not_found`. | AC-4 | boundary | AC-4 verify |
| TC-11 | The refusal's five-key object and the one-row count are unchanged by the new sentence. | AC-4 | security | AC-4 verify |
| TC-12 | The diff is a subset of WRITE-ALLOWED and no assertion in the four test files was deleted, relaxed or retitled. | all | security | `git diff --name-only bc9751244df64f1a77e012902e356d25a08d96cd...HEAD` and `git diff bc9751244df64f1a77e012902e356d25a08d96cd...HEAD -- packages/platform/tests` |

## READING LIST (canonical pattern first)

- `packages/platform/src/cli/commands/hive.ts` :90-150, :186-222, :225-320, :420-430 — the failure table's three exhaustiveness switches, `HiveUnit`, `readUnit`, `refuse`, `runHere`
- `packages/platform/src/cli/commands/hive-read.ts` :190-260 — `host()`, `isUndefinedTable()`, `status()`'s `readUnit` call and `stateOf()`
- `packages/platform/src/cli/commands/hive-run.ts` :120-260, :366-420, :470-500 — `parseInvocation`, `readRunState`, `readActiveMissionRun`, `closingClause`, `refuseRunAlreadyActive`, `hostWait`, `enqueueOnHost`
- `packages/platform/src/hive/jobs.ts` :10-20, :230-245 — `idempotencyKey: localRunId`, the line that makes `mission_runs.idempotency_key` the wait id
- `packages/platform/src/hive/migrations/0000_survivor.sql` :361-417, :959, :963 — `mission_runs`, the WIP-one index, the idempotency index
- `packages/platform/tests/integration/hive/hive-commands.test.ts` :130-232, :283-345, :444-490 — the shared world, `hostHome()`, `observe`, the existing stopped-hive run refusal
- `packages/platform/tests/integration/hive/run-refusals.test.ts` :100-200, :380-450 — `startWorld()`, `hiveRuns()`, `missionRuns()`, `waitForLiveMissionRun`, the `--wait` assertion this task strengthens
- `packages/platform/tests/integration/hive/lifecycle.test.ts` :640-660, :1515-1580 — `isEnabled()`, the stop-holds case
- `packages/platform/tests/integration/hive/harness/private-hive.ts` :87-130, :300-320, :430-475 — `HostExecOptions`, `runHost` (`bash -s`), `release()`
- `packages/platform/src/cli/commands/hive-host.ts` :106-140 — the exact env a host-side verb runs with (`HOLO_HIVE_HOST=local`, `HOLO_HIVE_HOST_NAME`, `HOLO_HIVE_HOME`)

## GUARDRAILS

**WRITE-ALLOWED:** `packages/platform/src/cli/commands/hive.ts` (MODIFY); `packages/platform/src/cli/commands/hive-run.ts` (MODIFY); `packages/platform/src/cli/commands/hive-read.ts` (MODIFY); `packages/platform/tests/integration/hive/hive-commands.test.ts` (MODIFY — two cases); `packages/platform/tests/integration/hive/run-refusals.test.ts` (MODIFY — one case and the strengthened `--wait` assertion). Allowed but expected unchanged: `packages/platform/tests/integration/hive/lifecycle.test.ts`, `packages/platform/tests/integration/hive/harness/private-hive.ts` — touching either is a deviation the handoff must state and justify.

**WRITE-PROHIBITED:** `packages/platform/src/cli/commands/hive-lifecycle.ts` (the named seam below), `packages/platform/src/cli/commands/hive-host.ts`, `src/mission/**`, `src/research/**`, `src/hive/**`, `src/http/**`, `src/db/**`, any migration, `scripts/hive-release.sh`, `tests/integration/hive/harness/holo-hive.ts`, `packages/archive/**`, `packages/web/**`, `.spec/e2e-policy/**`.

**SUPERSEDES:** none. **EXCLUSIVE RESOURCES:** none — every case runs in its own private world under its own unit.

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `hive_unit_unreadable` — `{error, host, unit}`, one operator sentence naming the `systemctl --user is-enabled` remedy, exit 1, decided in `readUnitAnswer()` and raised by both in-scope callers before a count is read or a row is created
- **provide**: a remedy that resolves — `ActiveMissionRun.localRunId`, the id `holo hive run --wait` accepts
- **consume**: `spawnSync` against the host's real `systemctl --user`; `singleLine`, `refuse` and the failure table's three switches; `UUID_PATTERN`; `mission_runs.idempotency_key`; `openPrivateHive()`, `holoHive()`, `hostExec`, `hostPsql`, `holo hive start`
- **boundary_contract**: `disabled` and `not-found` keep answering stopped and `hive_not_running`; an unaskable manager never invents a state and never records a run; the refusal's object and the mission runtime are untouched

## DESIGN / CODE PATTERN

**References:** `hive.ts` :225-320 (object and sentence), :314-320 (`refuse`); `hive-lifecycle.ts` :236-250 (`refuseNotRunning`); `hive-read.ts` :228-252 (`stateOf`); `hive-run.ts` :225-249 (`readActiveMissionRun`); `0000_survivor.sql` :963 (the idempotency index).

**Interaction notes**

- COUNTS BEFORE STATE: the refusal returns from `status()` before the three count queries, so an unreadable unit never produces a half-read object.
- ORDER: RED for all three cases first, then `hive.ts` (the decision), then `hive-read.ts` and `runHere` (the two callers), then `closingClause()`.
- Why the wrapper stays: `hive-lifecycle.ts` is write-prohibited here and calls `readUnit` three times; moving the decision to `readUnitAnswer` fixes the two in-scope callers without a compile break or a silent behaviour change elsewhere.
- Do not decide `enabled` from the exit status: measured on `kamino`, `disabled` and an unreachable manager both exit 1.

**Pattern:**

```ts
// hive.ts — one decision, two callers ask it.
export type HiveUnitAnswer =
  | { readonly kind: 'answered'; readonly unit: HiveUnit }
  | { readonly kind: 'unreadable'; readonly name: string };

export function readUnitAnswer(home: string): HiveUnitAnswer {
  const name = hiveUnitName(home);
  const enabled = spawnSync('systemctl', ['--user', 'is-enabled', name], { encoding: 'utf8' });
  const state = (enabled.stdout ?? '').trim();
  // systemd prints a state word on stdout for every question it can hear — `enabled`,
  // `disabled`, `not-found`, `masked`, `static` — and prints nothing when it cannot be
  // asked at all: no `systemctl` here (spawn error), or no user manager to talk to
  // (`Failed to connect to bus`, empty stdout). The exit status cannot tell those apart:
  // a `disabled` unit and an unreachable manager both exit 1.
  if (enabled.error !== undefined || state === '') return { kind: 'unreadable', name };
  if (state !== 'enabled') return { kind: 'answered', unit: { name, enabled: false, mainPid: 0 } };
  const shown = spawnSync('systemctl', ['--user', 'show', '-p', 'MainPID', '--value', name], { encoding: 'utf8' });
  const pid = Number((shown.stdout ?? '').trim());
  return { kind: 'answered', unit: { name, enabled: true, mainPid: Number.isInteger(pid) && pid > 0 ? pid : 0 } };
}

export function readUnit(home: string): HiveUnit {
  const answer = readUnitAnswer(home);
  return answer.kind === 'answered' ? answer.unit : { name: answer.name, enabled: false, mainPid: 0 };
}

// hive.ts runHere() and hive-read.ts status() — the same two lines, before any work.
const answer = readUnitAnswer(io.home);
if (answer.kind === 'unreadable') return refuse(io, 'hive_unit_unreadable', { host: io.host, unit: answer.name });

// hive.ts failureSentence()
case 'hive_unit_unreadable':
  return `the systemd user manager on ${host} could not say whether ${fields.unit ?? ''} is enabled, so the hive's state is unknown and no counts are shown. Check it there with: systemctl --user is-enabled ${fields.unit ?? ''}`;

// hive-run.ts — the id `--wait` actually resolves.
interface ActiveMissionRun { readonly id: string; readonly status: string; readonly localRunId: string }
function closingClause(active: ActiveMissionRun): string {
  if (active.status === 'suspended') return `A suspended run never finishes by itself, …`;
  if (!UUID_PATTERN.test(active.localRunId)) return 'Watch it with: holo hive status --json';
  return `Wait for it with: holo hive run --wait ${active.localRunId}`;
}
```

**Anti-pattern:** deciding from `enabled.status`/exit code; reusing `hive_answer_unreadable` (its remedy is "ship this release"); answering `stopped`/`state: 'stopped'` when the manager is silent; refusing after the counts are read; leaving `runHere` or `status` on `readUnit`; printing the mission id as the `--wait` id; adding `localRunId` to the five-key refusal object; editing `hive-lifecycle.ts`, the runtime, the gateway floors or a migration; asserting the current `stop` behaviour as correct; deleting or relaxing a case to make the new sentence fit.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing case FIRST and capture RED under `.tmp/FIX-HIVE-005-2/cycle-1/red/` — exit 0 with `state: stopped` from the unaskable status read (AC-1), `hive_not_running` from the unaskable enqueue (AC-2), and `run_not_found` from executing the printed remedy (AC-4). AC-3 has no new case: record the lifecycle case's GREEN before and after the change, unmodified. Then implement until GREEN, re-running each case on its own. Every case builds or reuses a private world and removes it through `close()`; afterwards check `fulcrum-hive.service`, the host's router roles and that nothing carrying the run id remains.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | AC-1 verify | exit 0: `hive_unit_unreadable`, three keys in order, one sentence, and the live hive still reads `idle` |
| AC-2 | AC-2 verify | exit 0: `not-found` still `stopped`, readable run still `hive_not_running`, unaskable run `hive_unit_unreadable`, counts `0\|0` |
| AC-3 | AC-3 verify | exit 0: `disabled` after a real stop, `status` `stopped` exit 0, no refusal |
| AC-4 | AC-4 verify | exit 0: the printed id is the first `localRunId`, verbatim run never answers `run_not_found`, `--within 2` resolves it |
| regression: status/deliveries | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'HIVE007-status-deliveries-read'` | exit 0: nine keys in order, `state: stopped`, the never-started world unchanged |
| regression: stopped-hive run | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'HIVE007-transport-safe'` | exit 0: `hive_not_running` bytes unchanged |
| regression: refusals | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts` | exit 0: all four cases, the earlier three unmodified |
| repository gate (typecheck) | `pnpm typecheck` | exit 0 |
| repository gate (boundaries) | `pnpm fallow:boundaries` | exit 0 |
| lint (files) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error` over the five touched files | exit 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: the hive's operator CLI, its failure table and the fixtures its locked flows run in are the platform's agent runtime; the mastra suite owns it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/FIX-HIVE-005-2/cycle-N/` for AC-1, AC-2 and AC-4, plus AC-3's before/after of the unmodified lifecycle case
- the unaskable read's and enqueue's streams printed byte for byte, with the readable controls' bytes beside them
- `systemctl --user is-enabled <unit>` printed on the host for all three states the fix must distinguish (`enabled`, `disabled`, and the empty stdout under `env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS`)
- the refusal's sentence and the executed command's own output, printed together
- `hive_runs`/`mission_runs` counts before and after each refusal
- no stub, no mock, no skipped test; no hand-written `hive_runs`, `mission_runs`, `hive_artifacts` or `hive_delivery_outbox` row

## REVIEW CRITERIA

- the "cannot ask" decision exists once, in `readUnitAnswer()`, and is decided by the stdout, never the exit status
- `readUnit()` keeps its shape and its `enabled:false` answer, so the write-prohibited lifecycle callers are unchanged and still compile
- both in-scope callers refuse before reading a count or creating a row; `hive_not_running` still wins for `disabled` and `not-found`
- the object is one line, three keys in order, no count and no state; the sentence names host, unit and the `systemctl --user is-enabled` remedy; exit 1
- `hive_answer_unreadable` is untouched, and `hive_unit_unreadable` is not folded into it
- `closingClause()` prints `mission_runs.idempotency_key`, and the guard never prints a `--wait` that `parseInvocation` would refuse
- the refusal object still has its five keys with `runId` the mission id; `abandonMissionRun()` still closes that id
- the new case executes the printed sentence and fails when the printed id is the mission id
- the diff is a subset of WRITE-ALLOWED and no assertion was removed, relaxed or retitled

## DEPENDENCIES

- **Depends on:** none — every file it builds on is on the trunk at `bc975124`
- **Blocks:** nothing — it repairs the checkpoint's own tooling and the sprint's read path

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- Provenance: the sprint's planner designed this file and did not publish it through `publish-plan`, which requires the whole of `ROADMAP.md` byte-exactly in one message. The route is the sprint's own precedent (`FIX-HIVE-005-1`, `FIX-HIVE-006-1`, `FIX-HIVE-008-1`): an implementer authors the file from this design, commits it, an independent reviewer approves that commit, and the orchestrator merges.
- Why the discriminator is the stdout: measured on `kamino` (systemd 255) for this trunk, `is-enabled` prints `enabled`/`disabled`/`not-found`/`static`/`masked` on stdout and exits 0/1/4; with `XDG_RUNTIME_DIR` and `DBUS_SESSION_BUS_ADDRESS` removed it prints nothing and exits 1 — the same code a genuinely disabled unit answers. An exit-status test would either keep the defect or turn a stopped hive into a refusal.
- **The named seam this task cannot close:** `hive-lifecycle.ts` :405-412's `stop()` still prints `hive already stopped; nothing changed` exit 0 when the manager is silent, because that module is outside this task's write scope. The one-line change that closes it is `const current = readUnitAnswer(io.home); if (current.kind === 'unreadable') return refuse(io, 'hive_unit_unreadable', { host: io.host, unit: current.name });` at the top of `stop()`, plus the same in `start()` and `lifecycleOf()`. Record it in the handoff as an open obligation with that change named; do not write it here.
- Why the refusal object keeps the mission id: it is the row whose subject holds the topic and the id `abandonMissionRun()` closes for a `suspended` predecessor; the local id is what `--wait` resolves. Printing both would be a six-key object and would churn an existing assertion for no operator gain.
- A `MainPID` read that fails still answers `mainPid: 0` (state `down`) rather than a refusal: that is a different, smaller misreport and not this defect; naming it here keeps the fix from growing.
- Open owner questions: none. Withdrawn permissions needed: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"FIX-HIVE-005-2","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"unaskable_unit_world":{"seed_method":"cli","records":["private world with no run rows","its hive started and the printed line asserted","the user manager unaskable under env -u XDG_RUNTIME_DIR -u DBUS_SESSION_BUS_ADDRESS","nothing survives close()"]},"never_started_world":{"seed_method":"cli","records":["the suite's shared world with no unit installed","0 run rows and 0 mission rows"]},"live_seeded_world":{"seed_method":"cli","records":["hive started with its printed line asserted","one enqueue accepted with its localRunId kept","its mission run live"]}},"guardrails":{"write_allowed":["packages/platform/src/cli/commands/hive.ts","packages/platform/src/cli/commands/hive-run.ts","packages/platform/src/cli/commands/hive-read.ts","packages/platform/tests/integration/hive/hive-commands.test.ts","packages/platform/tests/integration/hive/run-refusals.test.ts","packages/platform/tests/integration/hive/lifecycle.test.ts","packages/platform/tests/integration/hive/harness/private-hive.ts"],"write_prohibited":["packages/platform/src/cli/commands/hive-lifecycle.ts","packages/platform/src/cli/commands/hive-host.ts","packages/platform/src/mission/**","packages/platform/src/research/**","packages/platform/src/hive/**","packages/platform/src/http/**","packages/platform/src/db/**","packages/platform/tests/integration/hive/harness/holo-hive.ts","scripts/hive-release.sh","packages/archive/**","packages/web/**",".spec/e2e-policy/**"]},"exclusive_resources":[],"verification_gates":[{"gate":"AC-1","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'FIX-HIVE-005-2-status-names-an-unaskable-unit-instead-of-a-stopped-hive'","expected":"exit 0: hive_unit_unreadable with three keys in order and one sentence; the same live hive still reads idle with its pid"},{"gate":"AC-2","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'FIX-HIVE-005-2-run-names-an-unaskable-unit-instead-of-a-stopped-hive'","expected":"exit 0: a not-found unit still reads stopped; a readable stopped hive still answers hive_not_running; the unaskable enqueue answers hive_unit_unreadable and records nothing"},{"gate":"AC-3","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'HIVE-LIFECYCLE-STOP-HOLDS'","expected":"exit 0 unmodified: the unit reads disabled after a real stop and status still answers stopped exit 0"},{"gate":"AC-4","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-2-the-remedy-the-refusal-prints-waits-on-the-run-it-means'","expected":"exit 0: the printed id is the first localRunId, the verbatim sentence is never answered run_not_found, and --within 2 resolves it"},{"gate":"regression: status/deliveries","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'HIVE007-status-deliveries-read'","expected":"exit 0: nine keys in order and state stopped on the never-started world"},{"gate":"regression: stopped-hive run","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'HIVE007-transport-safe'","expected":"exit 0: the hive_not_running bytes unchanged"},{"gate":"regression: refusals","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts","expected":"exit 0: all four cases, the earlier three unmodified"},{"gate":"repository gate (typecheck)","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"pnpm typecheck","expected":"exit 0"},{"gate":"repository gate (boundaries)","phase":"task","owner_task_id":"FIX-HIVE-005-2","command":"pnpm fallow:boundaries","expected":"exit 0"}],"integration_obligations":[],"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"A status read that cannot ask the unit is a named refusal, not a stopped hive: exit 1 with one single-line object of error hive_unit_unreadable, host and unit, one stderr line naming the host, the unit and the systemctl --user is-enabled remedy, no state, pid, count or router key; the readable read of the same live hive is unchanged at state idle with its pid.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/hive-commands.test.ts","test_function":"FIX-HIVE-005-2-status-names-an-unaskable-unit-instead-of-a-stopped-hive","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'FIX-HIVE-005-2-status-names-an-unaskable-unit-instead-of-a-stopped-hive'","red_input":"at bc975124 the unaskable read exits 0 with state stopped, pid null and registeredJobs hive.deliver, hive.research-run, one call after the same hive read idle with pid 1488693","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo on the host named by HOLO_HIVE_HOST, the release's own bin/holo on that host and its real systemd --user","topology":"single-node","negative_control":{"would_fail_if":["the decision is taken from the exit status rather than the stdout","the refusal is decided after the counts are read","an unreadable manager is still reported as state stopped"]},"evidence":{"forms":["stdout","stderr"],"required_capture":true},"build_proof":{"range":"one live hive read twice: idle with a pid, then a named refusal"},"cases":[{"start_ref":"unaskable_unit_world","action":{"actor":"cli_user","steps":["start the world hive and assert its line","read status --json through the operator path","read the same release's status --json on the host with XDG_RUNTIME_DIR and DBUS_SESSION_BUS_ADDRESS removed","read status --json through the operator path again"]},"end_state":{"must_observe":["the first read exits 0 at state idle with a pid and version <runId>-a","the unaskable read exits 1 with error hive_unit_unreadable, host and unit","its stderr is one line naming the host, the unit and systemctl --user is-enabled","the last read is byte-identical to the first"],"must_not_observe":["state stopped from the unaskable read","any count key in the refusal","a pid or router key in the refusal"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"A run refused for an unaskable unit is named as such, and a genuinely stopped hive still answers hive_not_running: a not-found unit still reads stopped at exit 0, a readable stopped hive refuses the enqueue with hive_not_running, the unaskable enqueue answers hive_unit_unreadable, and hive_runs and mission_runs both hold zero rows.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/hive-commands.test.ts","test_function":"FIX-HIVE-005-2-run-names-an-unaskable-unit-instead-of-a-stopped-hive","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/hive-commands.test.ts -t 'FIX-HIVE-005-2-run-names-an-unaskable-unit-instead-of-a-stopped-hive'","red_input":"at bc975124 the unaskable enqueue answers the same bytes as a genuinely stopped hive, error hive_not_running exit 1, telling a person to start a hive that may already be running","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo on the host named by HOLO_HIVE_HOST, the release's own bin/holo on that host and its real systemd --user","topology":"single-node","negative_control":{"would_fail_if":["a not-found unit becomes a refusal","a disabled unit stops answering hive_not_running","the unaskable refusal is decided after a row is created"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"the two refusals told apart on one stopped world with nothing recorded"},"cases":[{"start_ref":"never_started_world","action":{"actor":"cli_user","steps":["read status --json with the manager readable","enqueue the topic with the manager readable","enqueue the topic on the host with XDG_RUNTIME_DIR and DBUS_SESSION_BUS_ADDRESS removed","read both tables"]},"end_state":{"must_observe":["status exits 0 at state stopped with pid null","the readable enqueue exits 1 with error hive_not_running and host","the unaskable enqueue exits 1 with error hive_unit_unreadable, host and unit","hive_runs and mission_runs hold 0 rows"],"must_not_observe":["hive_unit_unreadable from a readable manager","a hive_runs or mission_runs row","a count key in either refusal"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"A genuinely disabled unit still reads as a stopped hive and does not become a refusal: after a real stop is-enabled prints disabled, status exits 0 at state stopped with pid null, and no hive_unit_unreadable appears; the existing case stays green unchanged with every assertion it already makes.","flow_ref":"FLOW-HIVE01-lifecycle-independent","test_file":"packages/platform/tests/integration/hive/lifecycle.test.ts","test_function":"HIVE-LIFECYCLE-STOP-HOLDS","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'HIVE-LIFECYCLE-STOP-HOLDS'","red_input":"the trunk is green here and must stay green; it goes red for a fix that decides from the exit status alone, since a disabled unit exits 1 exactly like an unreachable manager, or that refuses every unreadable answer without keeping the wrapper answering enabled false","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo over Herdr on the host named by HOLO_HIVE_HOST with a real hive process and the host's real systemd --user","topology":"single-node","negative_control":{"would_fail_if":["a disabled unit is reported as a refusal","the stop case is relaxed to accommodate the new code"]},"evidence":{"forms":["stdout","db_query"],"required_capture":true},"build_proof":{"range":"the regression bar for the discriminator on a state systemd can report"},"cases":[{"start_ref":"replayed_flow_world","action":{"actor":"cli_user","steps":["start the hive","stop it","read systemctl --user is-enabled","read status --json"]},"end_state":{"must_observe":["is-enabled prints disabled","status exits 0 at state stopped with pid null"],"must_not_observe":["hive_unit_unreadable after a real stop","a changed assertion in the case"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"The remedy the refusal prints is the id --wait accepts and executing the printed sentence proves it: the sentence names the first enqueue's localRunId and not the mission run id, the verbatim command is never answered run_not_found and is still waiting when its bound ends, the same id under --within 2 answers that localRunId with no run_not_found, and the five-key object and one-row count are unchanged.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/run-refusals.test.ts","test_function":"FIX-HIVE-005-2-the-remedy-the-refusal-prints-waits-on-the-run-it-means","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-2-the-remedy-the-refusal-prints-waits-on-the-run-it-means'","red_input":"at bc975124 the sentence prints the mission id 01a1b8af-e526-7b5c-98ee-1bb163a44d9f and executing it answers error run_not_found exit 1 within a second, while --wait on the row's idempotency_key 220fdbdf-0cf4-48f7-a62a-73a91c6e89ad answers the run","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo over Herdr on the host named by HOLO_HIVE_HOST with a real hive process and the private survivor database","topology":"single-node","negative_control":{"would_fail_if":["the sentence prints the mission run id","the printed sentence is only inspected and never run","--wait resolves an id the printed id does not equal"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"a printed remedy read as an operator reads it and run as an operator runs it"},"cases":[{"start_ref":"live_seeded_world","action":{"actor":"cli_user","steps":["start the world hive and assert its line","enqueue the topic once and keep its localRunId","wait for the live mission row","enqueue again and read the refusal","capture the printed --wait sentence","run the printed sentence verbatim under a 15 s bound","run the same id with --within 2"]},"end_state":{"must_observe":["the printed id equals the first localRunId and differs from the mission id","the verbatim run is never answered run_not_found","the --within 2 answer holds localRunId and no run_not_found","the refusal object still has its five keys and hive_runs holds one row"],"must_not_observe":["run_not_found from the printed id","a second hive_runs row from the refusal","a changed assertion in the earlier three cases"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","maps_to_ac":"AC-1","kind":"error_handling","description":"The unaskable status read exits 1 and its stdout parses to exactly error, host and unit in that order."},{"id":"TC-2","type":"test_criterion","maps_to_ac":"AC-1","kind":"error_handling","description":"That stderr is one line beginning holo hive: hive_unit_unreadable: and names the host, the unit and systemctl --user is-enabled, with no count, state, pid or failed key."},{"id":"TC-3","type":"test_criterion","maps_to_ac":"AC-1","kind":"boundary","description":"The readable read of the same live hive is unchanged at exit 0, state idle, a pid and version <runId>-a, and identical after the unaskable read."},{"id":"TC-4","type":"test_criterion","maps_to_ac":"AC-2","kind":"happy_path","description":"A not-found unit is still an answer: status --json exits 0 at state stopped with pid null."},{"id":"TC-5","type":"test_criterion","maps_to_ac":"AC-2","kind":"boundary","description":"A readable stopped hive still refuses a run with error hive_not_running and host, exit 1."},{"id":"TC-6","type":"test_criterion","maps_to_ac":"AC-2","kind":"security","description":"The unaskable enqueue exits 1 with hive_unit_unreadable and one stderr line, leaving hive_runs and mission_runs at zero rows."},{"id":"TC-7","type":"test_criterion","maps_to_ac":"AC-3","kind":"happy_path","description":"After a real stop the unit reads disabled and status still exits 0 at state stopped, with no hive_unit_unreadable."},{"id":"TC-8","type":"test_criterion","maps_to_ac":"AC-4","kind":"happy_path","description":"The printed remedy names the first enqueue's localRunId and not the mission run id."},{"id":"TC-9","type":"test_criterion","maps_to_ac":"AC-4","kind":"boundary","description":"The printed sentence, run verbatim, is never answered run_not_found and is still waiting when its bound ends."},{"id":"TC-10","type":"test_criterion","maps_to_ac":"AC-4","kind":"boundary","description":"The same id under --within 2 answers that localRunId with no run_not_found."},{"id":"TC-11","type":"test_criterion","maps_to_ac":"AC-4","kind":"security","description":"The refusal's five-key object and the one-row hive_runs count are unchanged by the new sentence."},{"id":"TC-12","type":"test_criterion","maps_to_ac":"all","kind":"security","description":"The diff is a subset of WRITE-ALLOWED and no assertion in the four test files was deleted, relaxed or retitled."}]}
-->
