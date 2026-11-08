# FIX-HIVE-005-1 — Refuse a second run of a topic an earlier run holds, and repair three fixtures the replay found stale

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: D (remediation)
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: FIX · PRIORITY: P0 · DEPENDS ON: none · PROPOSED-BY: mastra-planner
> TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

All twelve sprint tasks landed, then the four locked flows were replayed on the integrated trunk candidate (isolated checkout, `pnpm install --frozen-lockfile` preflight, hive on `kamino`). All four failed, from cross-task regressions no single task's review could see.

1. `FLOW-HIVE01-models-from-pool-only` (`models-from-pool.test.ts`, HIVE-005) starts only its decoy router and runs a topic without starting the world's hive. HIVE-008 later made that verb refuse a stopped hive, so it fails with `holo hive: hive_not_running: the hive on kamino is stopped, so the run was not started. Start it with: holo hive start` (174 s, world `r5a999d7eee51`). The product is right; the case is stale.
2. `FLOW-HIVE01-offline-run` and `FLOW-HIVE01-outbound-only` (`offline-run.test.ts`, HIVE-006) start their hive but assert no printed line, and their corpus cannot be admitted: `seedWorld()` writes 454, 214 and 400 characters, and `FIX-HIVE-006-1` grades an attested passage at `4 - 1 (no publication date) - 1 (under 500 characters)`, so each grades 2 against the floor of 3 and the run ends `failed|MISSION_NOT_COMPLETED` with no delivery (e.g. world `r00e6d2cefc83`).
3. `FLOW-HIVE01-lifecycle-independent` (`lifecycle.test.ts`, HIVE-008) seeds its waiting run with up to three fresh `holo hive run` calls on one topic. Attempt 2 died with `23505`: `mission_runs_active_subject_wip_one_uidx` is a partial unique index on `(template_key, goal)` for `status IN ('pending','running','suspended')`, and attempt 1 left a suspended run with that goal (`attempt 2 exited 1 (failed 23505)`, `attempt 3 exited 1 (failed 23505)`). A refused run makes its subject un-runnable, and the product shows a raw SQL error where a person needs a sentence.

**Cause.** `openPrivateHive()` never starts a unit by design; the seed wrote documents for retrieval, not admission; and `hostEnqueue()` creates a `hive_runs` row and a job without reading `mission_runs`, while the runtime admits one row per idempotency key.

**Why it matters.** This is the sprint's human gate: steps 7, 8, 9, 18, 20, 21 and 26 read a finished run and a waiting delivery on that database.

**Desired.** Each repaired case starts its world's hive and asserts the printed line; the seed becomes true prose of 500 to 2048 characters per document; `holo hive run` answers a named refusal instead of letting the index throw; and `seedWaitingDelivery()` closes a refused attempt's suspended run in its own private database with the runtime's own terminal status, so the retry is a genuine fresh run. The CLI names the collision and the three flows replay with every existing assertion kept; the mission runtime, the gate, the floors and the schema are untouched.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Decide the refusal in `hostEnqueue()` (`hive-run.ts`) after the topic is parsed and the sql client is open, **before** `createHiveRun()`. Below it, a refusal leaves a queued row and a job for a run the operator was told did not start.
- MUST: Match the index's predicate in one unlocked statement: `SELECT id::text AS id, status FROM mission_runs WHERE template_key = <template> AND goal = <trimmed topic> AND status IN ('pending','running','suspended') ORDER BY created_at DESC LIMIT 1`.
- MUST: Declare the template as `HIVE_RUN_TEMPLATE_KEY` in `hive-run.ts`, not by importing `HIVE_MISSION_TEMPLATE` from `hive/jobs.ts` (that loads the mission runtime and pg-boss into the CLI). A case proves the literals agree by reading both shipped files.
- MUST: Answer in the group's byte discipline: one single-line object on stdout with keys `error`, `rule`, `host`, `runId`, `status` in that order, built with `singleLine` from `./hive.ts`; one stderr line beginning `holo hive: run_already_active: `; exit 1. No count, no `failed` key, no address, port or key, no raw SQL.
- MUST: Carry `rule: WIP_ONE_EXCEEDED`, the name the same index already answers on the HTTP path (`http/missions.ts`, `missionRuleViolationCode`).
- MUST: Make the stderr line name topic, host, status and run id, say this run was not started and nothing was recorded, and close with the truth for that status: for `suspended`, that it never finishes by itself and must be closed in the hive's database; for `pending` or `running`, that it can be waited for with `holo hive run --wait <id>`.
- MUST: Leave the active run alone: no update, no delete, no lease write, no `mission_events` row. `hive_not_running` still wins for a stopped hive, and a first run is otherwise unchanged.
- MUST: Repair the corpus by moving the fixture, never the floor. `seedWorld()`'s documents keep their ids (`fixture-fts5-bm25`, `fixture-pgvector-hnsw`, `fixture-d1-row-limit`) and titles, each becoming true prose of 500 to 2048 characters: `writeDocumentCorpus()` chunks at 2048, so such a document is one passage whose text is its content and the digest check is exact.
- MUST: Start each repaired case's world hive with `holoHive(['start'], { home: world.home, timeoutMs: 300_000 })` and assert the printed `started hive on <host> (pid <n>, version <runId>-a)` line first.
- MUST: Make `seedWaitingDelivery()` able to retry: a refusal naming a suspended run closes it before the next attempt and is recorded on the attempt; a refusal naming `pending` or `running` fails by name.
- MUST: Put that close in one exported helper, `abandonMissionRun(world, missionRunId)` in `private-hive.ts`, used by both files: one `UPDATE mission_runs SET status = 'failed', completed_at = now(), updated_at = now(), error_code = 'HIVE_FIXTURE_ABANDONED', error_message = <one line naming the fixture>, lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL WHERE id = <id>::uuid AND status IN ('pending','running','suspended') RETURNING id::text, status`. `failed` is in `mission_runs_status_check` and `RUN_TERMINAL_STATUSES`, and the columns are `markStageRunFailure()`'s. It never deletes, rejects a non-UUID id, and throws `PRIVATE_HIVE_FIXTURE: ...` when no row moved.
- NEVER: Change the tier, `gradeAttestedArchive()`, `evaluateEvidenceGate()`, `EvidenceGateInputSchema`, the floors, the template or its version, the registry, the runtime, the stage graph, the schema or any migration. The corpus changes; the bar does not.
- NEVER: Add the code to `hive.ts`'s failure table (outside this task's write scope); `hive-run.ts` builds its own object and sentence beside `enqueue_failed`, `run_not_found` and `wait_timed_out`.
- NEVER: Weaken a case: nothing in the three repaired files is deleted, relaxed, retitled or skipped.
- NEVER: Touch `packages/platform/src/mission/**`, `src/research/**`, `src/hive/**`, `src/http/**`, `src/db/**`, any migration, `packages/archive/**`, `packages/web/**`, `.spec/e2e-policy/**`, or any harness file but `private-hive.ts`.
- STRICTLY: Every case runs on the real stack — a private world on the host named by `HOLO_HIVE_HOST`, the real `bin/holo`, the release's own `hive/main.ts`, the host's router roles, the world's Postgres. No mock, no stub, no skip, no hand-written `hive_runs`, `hive_artifacts` or `hive_delivery_outbox` row.

## SPECIFICATION

**Objective.** Refuse a second run of a topic an active earlier run holds, by name, before anything is recorded and without touching that run; make the seeded corpus attestable at the existing floor; and make the lifecycle fixture's retry a genuine fresh run.

**Exports.** `hive-run.ts` (MODIFIED): `HIVE_RUN_TEMPLATE_KEY`, `ActiveMissionRun { id: string; status: string }`, `readActiveMissionRun(sql, topic)`, `refuseRunAlreadyActive(io, active, context)`, one early return at the top of `hostEnqueue()`'s `try`. `private-hive.ts` (MODIFIED): the three `SEED_SOURCE` documents rewritten, and `abandonMissionRun(world, missionRunId): { id: string; status: string }`. `run-refusals.test.ts` (NEW): three cases. `models-from-pool.test.ts`, `offline-run.test.ts`, `lifecycle.test.ts` MODIFIED as above.

**Mechanism.** (1) The reader runs inside the existing `try`, above `createHiveRun()`, and `enqueueOnHost()` already relays a host refusal's streams and exit code. (2) The predicate is copied from the index. (3) The template literal is proven against `hive/jobs.ts` by reading both files. (4) The asserted line is what `holo hive start` prints for a world whose release is `<runId>-a`. (5) Documents of 500 to 2048 characters are single-passage, so each digest re-computes exactly and each is attested and graded 3, counted once per document. (6) The seed records each refusal code, closes only a suspended predecessor, and lets the next run be genuine. (7) Nothing else changes: no template bump, no registry entry, no runtime edit, no migration, no route, and `harness.test.ts` stays green.

## IMPLEMENTATION STEPS

1. `private-hive.ts`: rewrite the three documents, ids and titles unchanged; add `abandonMissionRun()` beside `seedWorld()`.
2. `hive-run.ts`: add the constant, interface, reader and refusal; call the reader above `createHiveRun()`; import `singleLine` from `./hive.ts`.
3. Write `run-refusals.test.ts` RED first: cases 1 and 3 use the default seed plus one `UPDATE sources SET content_hash = NULL WHERE url LIKE 'holocron://document/%'`; case 2 uses the untouched seed.
4. Add the start and its line assertion to `models-from-pool.test.ts` after `worlds.push(world)`; add the two line assertions to `offline-run.test.ts`.
5. Change `seedWaitingDelivery()`: `RunAttempt` gains `refusal` and `refusedRunId`; a suspended refusal closes the run and continues; any other refused status throws naming code and status.
6. Run the seven cases and the harness case, keep every output, then lint, typecheck and boundaries.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **unattestable_seeded_world** (cli): a private world from `openPrivateHive()`, its three source rows made unattestable by one `UPDATE sources SET content_hash = NULL`, its hive started with the line asserted. 3 sources with no `source_domain`, `normalized_text` or `content_hash`; at least 3 embedded passages; 0 run rows.
- **live_seeded_world** (cli): the same shape with the seed's bindings intact, so a run stays in flight; hive started, no run started. 3 sources each with a `content_hash`; at least 3 embedded passages.
- **replayed_flow_world** (cli): the world each repaired flow case builds — `openPrivateHive()`, or `openPrivateHive({ seed: false })` with its own corpus for `lifecycle.test.ts` — hive started with the line asserted, database on `fulcrum-hive-pg`, dead archive `http://127.0.0.1:9/mcp`; the default seed measures 500 to 2048 characters per document.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A second run of a topic whose earlier run is suspended is refused by name, records nothing, and leaves that run untouched [PRIMARY]

**GIVEN** `unattestable_seeded_world` with its hive started. **WHEN** the topic runs once and ends, then runs again, and the four counts and the mission row are read before and after. **THEN** the first ends `failed|MISSION_NOT_COMPLETED` at `suspended`, no artifact, no outbox row, no refusal; the second exits 1 with one single-line object whose keys are `error`, `rule`, `host`, `runId`, `status` and whose values are `run_already_active`, `WIP_ONE_EXCEEDED`, the host, that run's id and `suspended`, plus one stderr line beginning `holo hive: run_already_active:` naming topic, host, `suspended` and that id; `23505` is in neither stream; the counts are unchanged; the row is byte-identical.

| Field | Value |
|---|---|
| Primary | `true` |
| Test | `run-refusals.test.ts :: FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic'` |
| Positive example | object `run_already_active` / `WIP_ONE_EXCEEDED` / `kamino` / `0192f0c4-...` / `suspended`; counts `1/1/0/0` twice |
| RED input | at the trunk the second call creates a row and a job, meets the index, and ends `failed 23505` |

SCENARIO_SUMMARY: One run the gate refuses, then the same topic again: a named refusal instead of a SQL error, nothing recorded, and the run untouched.

### AC-2 — While the earlier run is pending or running, the same refusal reports its own status, and a first run is unchanged

**GIVEN** `live_seeded_world` with its hive started and no run started. **WHEN** `--enqueue` queues one run, `mission_runs` is polled until a row exists, the enqueue runs again while that row is `pending` or `running`, and both tables are read. **THEN** the first exits 0 with `host`, `localRunId`, `status: queued`; the second exits 1 with `run_already_active`, `rule: WIP_ONE_EXCEEDED`, that row's id and its own status, and one stderr line offering `--wait`; one row each; the first local run id unchanged.

| Field | Value |
|---|---|
| Primary | `false` |
| Test | `run-refusals.test.ts :: FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going'` |
| Positive example | polled `0192f0d1-.../running`; refusal at `status: running`; `hive_runs` 1, `mission_runs` 1 |
| RED input | the second enqueue answers `queued` with a new id; the collision appears later as `23505` |

SCENARIO_SUMMARY: The boundary from the other side: a live run is named as the holder with its real status, and a first run behaves as before.

### AC-3 — Once the earlier run is closed with the runtime's own terminal status, the same topic runs again

**GIVEN** `unattestable_seeded_world` after a suspended run and a refused second call. **WHEN** `abandonMissionRun()` closes that run and the topic enqueues again. **THEN** the close answers that id at `failed` with `error_code` `HIVE_FIXTURE_ABANDONED` and null lease columns; the row keeps its id and untouched columns; a second close throws `PRIVATE_HIVE_FIXTURE:` naming it; the third call exits 0 with a new `localRunId` at `status: queued`; `hive_runs` holds two rows; no refusal object appears.

| Field | Value |
|---|---|
| Primary | `false` |
| Test | `run-refusals.test.ts :: FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed'` |
| Positive example | close `{id: 0192f0c4-..., status: failed}`; third call `{localRunId: 0192f0e7-..., status: queued}`; `hive_runs` 2 |
| RED input | at the trunk no honest mechanism exists: the suspended row blocks the subject forever |

SCENARIO_SUMMARY: The fixture's retry proven on its own: the runtime's terminal status frees the subject and the closed row keeps its identity.

### AC-4 — Each repaired corpus flow starts its world's hive and passes on an attestable corpus, every assertion kept

**GIVEN** the seeded worlds of `models-from-pool.test.ts` and `offline-run.test.ts`, documents now 500 to 2048 characters. **WHEN** each case starts its world's hive, asserts the printed line, runs its topic and reads counts back. **THEN** each start prints `started hive on <HOST> (pid <N>, version <runId>-a)` and exits 0; models-from-pool passes with its decoy log holding only its arming line and `served_by` equal to its rows' machines; offline-run and outbound-only keep their byte string, artifact digest, `attempts` growth and socket samples; each document measures 500 to 2048 characters; no assertion is relaxed.

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `FLOW-HIVE01-models-from-pool-only` |
| Test | `models-from-pool.test.ts :: FLOW-HIVE01-models-from-pool-only` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t 'FLOW-HIVE01-models-from-pool-only'` |
| Positive example | `started hive on kamino (pid 42117, version r5a999d7eee51-a)`; decoy log one line; lengths `612, 743, 528` |
| RED input | the case fails with `hive_not_running` (world `r5a999d7eee51`); a started run ends `failed\|MISSION_NOT_COMPLETED` at grade 2 (world `r00e6d2cefc83`) |

SCENARIO_SUMMARY: The three repaired corpus flows, each starting the hive the way the gate does and each admitting its corpus at the gate's floor.

### AC-5 — The lifecycle fixture's retry is a genuine fresh run and the flow passes with its delivery identity intact

**GIVEN** `FLOW-HIVE01-lifecycle-independent`'s world: five-source corpus, hive started from release `<runId>-a`, `seedWaitingDelivery()` bounded to three attempts. **WHEN** the seed runs its attempts, `holo hive stop`, the release to `<runId>-b` and `holo hive start` run inside the case's sandbox, and the delivery is read back. **THEN** every attempt finishes with a delivery or is refused `run_already_active` and followed by `abandonMissionRun()`; no attempt output holds `23505`; the same `deliveryId` waits after the stop and the start; the unit reads `disabled` then `enabled`; no traced address outside loopback; every flow assertion unchanged.

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `FLOW-HIVE01-lifecycle-independent` |
| Test | `lifecycle.test.ts :: FLOW-HIVE01-lifecycle-independent` |
| Verify | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'FLOW-HIVE01-lifecycle-independent'` |
| Positive example | attempt 1 naming `run_already_active`, `attempt 2 exited 0 (finished)`; one identical 36-character `deliveryId` |
| RED input | the seed dies with `attempt 2 exited 1 (failed 23505)` and `attempt 3 exited 1 (failed 23505)` |

SCENARIO_SUMMARY: The lifecycle fixture repaired where the product's state machine allows: a suspended predecessor closed, and the retry a fresh run.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The second run exits 1 and its stdout parses to one object with the five keys and AC-1 values. | AC-1 | happy_path | AC-1 verify |
| TC-2 | That stderr is one line naming topic, host, `suspended` and the id, with no count, address or `failed` key, and no `23505`. | AC-1 | error_handling | AC-1 verify |
| TC-3 | The four counts are identical before and after the refusal. | AC-1 | boundary | AC-1 verify |
| TC-4 | That row's id, status, `error_code`, `error_message`, lease columns, `completed_at` and `updated_at` are byte-identical. | AC-1 | security | AC-1 verify |
| TC-5 | The first run was not refused: exit 1 as `failed\|MISSION_NOT_COMPLETED`, one row each, no artifact, no outbox row. | AC-1 | happy_path | AC-1 verify |
| TC-6 | With a pending or running predecessor the refusal reports that row's own status and id, one row each. | AC-2 | boundary | AC-2 verify |
| TC-7 | A first enqueue on a free subject is unchanged: exit 0, `queued`, one row, no refusal text. | AC-2 | happy_path | AC-2 verify |
| TC-8 | After the close the topic enqueues a fresh run: a different local run id, `hive_runs` 2, the closed row still `failed`. | AC-3 | happy_path | AC-3 verify |
| TC-9 | `abandonMissionRun()` throws `PRIVATE_HIVE_FIXTURE:` naming a run that is not active, moves nothing, deletes nothing. | AC-3 | error_handling | AC-3 verify |
| TC-10 | Each corpus flow case starts its world's hive and asserts the line; each document measures 500 to 2048 characters. | AC-4 | happy_path | AC-4 verify |
| TC-11 | offline-run and outbound-only pass with their assertions unchanged. | AC-4 | happy_path | both offline-run verifies |
| TC-12 | lifecycle passes; every attempt finishes or is refused by name and closed; no `23505`; one `deliveryId` across stop, release and start. | AC-5 | happy_path | AC-5 verify |
| TC-13 | The diff is a subset of WRITE-ALLOWED and no assertion was deleted. | all | security | `git diff --name-only <base>...HEAD` |

## READING LIST (canonical pattern first)

- `packages/platform/src/cli/commands/hive-run.ts` :1-506 — `hostEnqueue()`'s `try`, `createHiveRun()`, the refusals the verb owns, the operator side that relays a host refusal
- `packages/platform/src/cli/commands/hive.ts` :96-150, :222-320, :420-430 — the failure table's bytes and `runHere`'s `hive_not_running` decision
- `packages/platform/src/cli/commands/hive-lifecycle.ts` :236-250, :400-435 — `refuseNotRunning`, the printed start line, the `singleLine` import
- `packages/platform/src/http/missions.ts` :225-254 — where the same index already answers `WIP_ONE_EXCEEDED`
- `packages/platform/src/hive/migrations/0000_survivor.sql` :361-417, :959 — `mission_runs`, its status CHECK, the partial unique index
- `packages/platform/src/mission/runtime.ts` :86-95, :2935-3010, :3505-3580 — terminal statuses, the per-key insert, `markStageRunFailure()`'s columns
- `packages/platform/src/hive/jobs.ts` :84-90, :225-259 — `HIVE_MISSION_TEMPLATE`, the goal and idempotency key, the `markFailed` that leaves a row suspended
- `packages/platform/tests/integration/hive/harness/private-hive.ts` :190-280, :499-525, :735-859 — `openPrivateHive`, `seedWorld`, the three documents
- `lifecycle.test.ts` :489-560, :1116-1150; `models-from-pool.test.ts` :287-330; `offline-run.test.ts` :316-335, :430-450 — the repaired cases
- `graded-evidence.test.ts` :1041-1100; `FIX-HIVE-006-1.md` — the records-no-binding fixture and the attestation arithmetic

## GUARDRAILS

**WRITE-ALLOWED:** `packages/platform/src/cli/commands/hive-run.ts` (MODIFY); `packages/platform/tests/integration/hive/harness/private-hive.ts` (MODIFY — the three documents and `abandonMissionRun()`); `models-from-pool.test.ts` (MODIFY — the start and its line); `offline-run.test.ts` (MODIFY — two line assertions); `lifecycle.test.ts` (MODIFY — `seedWaitingDelivery()`); `run-refusals.test.ts` (NEW).

**WRITE-PROHIBITED:** `packages/platform/src/mission/**`, `src/research/**`, `src/hive/**`, `src/http/**`, `src/db/**`, any migration, `cli/commands/hive.ts` and its sibling verb modules, `tests/integration/hive/harness/**` except `private-hive.ts`, `packages/archive/**`, `packages/web/**`, `.spec/e2e-policy/**`.

**SUPERSEDES:** none. **EXCLUSIVE RESOURCES:** none — every case runs in its own private world under its own unit.

## CAPABILITY CHAIN

- **touches**: CAP-HOST-01
- **provide**: `run_already_active` with `rule`, the active run's id and status, one operator sentence, exit 1, decided before any row is created; plus `HIVE_RUN_TEMPLATE_KEY`, `ActiveMissionRun`, `readActiveMissionRun()`, `refuseRunAlreadyActive()`, `abandonMissionRun()`
- **provide**: a seeded corpus attestable at the existing floor: three documents of 500 to 2048 characters
- **consume**: the index's predicate and `WIP_ONE_EXCEEDED`; `singleLine`; `RUN_TERMINAL_STATUSES` and `markStageRunFailure()`'s columns; `openPrivateHive()`, `holoHive()`, `writeDocumentCorpus()`, `embedRun()`, `holo hive start`, the host's router roles
- **boundary_contract**: a first run is unchanged; the refusal fires only when the index would; the active run is read, never written; floors, tiers, gate and schema untouched

## DESIGN / CODE PATTERN

**References:** `hive.ts` :222-320 (object and sentence); `hive-lifecycle.ts` :236-250 (`refuseNotRunning`); `runtime.ts` :3505-3580 (terminal columns); `0000_survivor.sql` :959 (the predicate); TASK-HIVE-006.md.

**Interaction notes**

- ORDER: seed and `abandonMissionRun()` first, then the CLI refusal, then the new case and the three fixture edits, then the re-runs. RED first per case.
- Placement is the design: `createHiveRun()` is what makes a run real, so the check sits immediately above it.
- Why the CLI and not the runtime: the index is the database's, the runtime is write-prohibited here, and the operator's verb is where a person meets the collision. The seam is named in NOTES.
- Do not fix `23505` by deleting or reusing the suspended row: a fixture that deletes state proves nothing about a retry.

**Pattern:**

```ts
const active = await readActiveMissionRun(sql, topic.trim());
if (active !== null) return refuseRunAlreadyActive(io, active, { host: hostName(), topic });
const localRunId = await createHiveRun(sql, { topic });

io.out(singleLine({ error: 'run_already_active', rule: 'WIP_ONE_EXCEEDED', host, runId: active.id, status: active.status }));
io.err(`holo hive: run_already_active: an earlier run of ${topic} is ${active.status} on ${host} (run ${active.id}), so this run was not started and nothing was recorded. ${closingClause(active)}`);
return 1;

UPDATE mission_runs SET status = 'failed', completed_at = now(), updated_at = now(),
  error_code = 'HIVE_FIXTURE_ABANDONED', lease_owner = NULL, lease_token = NULL, lease_expires_at = NULL
WHERE id = $1::uuid AND status IN ('pending','running','suspended') RETURNING id::text, status
```

**Anti-pattern:** letting the index throw; refusing after `createHiveRun()`; writing the active run; deleting the suspended row; inventing a status the schema rejects; adding the code to the dispatcher's table; lowering a floor or the 500-character penalty so the seed fits; extending a document past 2048 characters; dropping an assertion; importing the mission runtime for one constant.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing case FIRST and capture RED under `.tmp/FIX-HIVE-005-1/cycle-1/red/` — the trunk's `failed 23505` for AC-1 and AC-2, the absent mechanism for AC-3, `hive_not_running` and grade-2 documents for AC-4, `attempt 2 exited 1 (failed 23505)` for AC-5. Then implement until GREEN. Each case runs in its own world and removes it through `close()`; afterwards check `fulcrum-hive.service`, the host's router roles and that nothing carrying the run id remains.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| AC-1 | AC-1 verify | exit 0: first run at `suspended`; second exits 1 with the object and one sentence; nothing created |
| AC-2 | AC-2 verify | exit 0: the live predecessor is refused with its own status |
| AC-3 | AC-3 verify | exit 0: the close frees the topic for a fresh run |
| flow: models-from-pool | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t 'FLOW-HIVE01-models-from-pool-only'` | exit 0 with assertions unchanged and its hive started |
| flow: offline-run | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t 'FLOW-HIVE01-offline-run'` | exit 0: finished run, `1\|waiting\|ARCHIVE_UNREACHABLE\|0`, `attempts` at least 2 |
| flow: outbound-only | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t 'FLOW-HIVE01-outbound-only'` | exit 0: at least 30 samples, no listening socket |
| flow: lifecycle | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'FLOW-HIVE01-lifecycle-independent'` | exit 0: the retry is a fresh run, one `deliveryId` across stop, release and start |
| regression (harness seed) | `PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/harness.test.ts -t 'HIVE-HARNESS-PRIVATE-WORLD case one'` | exit 0: three sources, at least three embedded passages, no leftovers |
| repository gate (typecheck) | `pnpm typecheck` | exit 0 |
| repository gate (boundaries) | `pnpm fallow:boundaries` | exit 0 |
| lint (files) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error` over the six files | exit 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: the hive's operator CLI, its run admission and the fixtures its locked flows run in are the platform's agent runtime; the mastra suite owns it.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/FIX-HIVE-005-1/cycle-N/` for all five ACs
- both refusal classes' streams, printed byte for byte, with `grep -c 23505` answering 0
- the before and after images of the suspended run and the four counts, printed
- the closed row's id, status, `error_code` and lease columns, printed
- the four replayed flows' own observation lines, printed
- no stub, no mock, no skipped test; no hand-written `hive_runs`, `hive_artifacts` or `hive_delivery_outbox` row

## REVIEW CRITERIA

- the refusal asserts before `createHiveRun()`, so no row and no job exist for a refused call
- the predicate matches the index exactly, trimmed, in one unlocked read
- the object is one line, five keys in order, no count, no `failed`; the stderr line names topic, status, host and id
- `hive_not_running` still wins for a stopped hive; the operator side is untouched; the active run is never written
- each document measures 500 to 2048 characters and states only true things; ids and titles unchanged
- `abandonMissionRun()` writes only `mission_runs`, only the terminal columns, only `failed`
- `seedWaitingDelivery()` closes only a suspended predecessor and no attempt can surface `23505`
- the diff is a subset of WRITE-ALLOWED and no assertion was removed, relaxed or retitled

## DEPENDENCIES

- **Depends on:** none — every task it builds on is on the trunk
- **Blocks:** nothing — it repairs fixtures and adds one refusal the checkpoint replays

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- Provenance: the sprint's planner designed this file and did not publish it through `publish-plan`, which requires the whole of `ROADMAP.md` byte-exactly in one message. The route is the sprint's own precedent (`FIX-HIVE-006-1`, `FIX-HIVE-008-1`): an implementer authors the file from this design, commits it, an independent reviewer approves that commit, and the orchestrator merges.
- Why the fixture failures are real and not a product bug: `openPrivateHive()` has never started a unit, HIVE-008 is right to refuse a run on a stopped hive, and a 400-character document is worth 2 on purpose. Both repairs move the fixtures toward the product.
- The open seam: `runtime.ts` :2935-3010 still inserts a second active row per subject and lets the database refuse it. Moving this refusal there would fix every caller at once and needs a task allowed to write `mission/**`; this task cannot, so it fixes the operator's verb and records the seam.
- Why `abandonMissionRun()` lives in the harness: two cases need it, other harness files are read-only here, and a private world's fixture state belongs there. Its code names the fixture as the actor.
- Why the seed stays under 2048 characters: a shorter document is one passage whose text is its content, so the digest check is exact; past it, attestation would test the chunker's join rather than the corpus.
- `harness.test.ts` is not edited and must stay green: three sources and at least three embedded passages stay true.
- Open owner questions: none. Withdrawn permissions needed: none.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"FIX-HIVE-005-1","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"unattestable_seeded_world":{"seed_method":"cli","records":["3 sources with no content_hash","at least 3 embedded passages"]},"live_seeded_world":{"seed_method":"cli","records":["3 sources with a content_hash","at least 3 embedded passages"]},"replayed_flow_world":{"seed_method":"cli","records":["documents of 500 to 2048 characters","nothing survives close()"]}},"guardrails":{"write_allowed":["packages/platform/src/cli/commands/hive-run.ts","packages/platform/tests/integration/hive/harness/private-hive.ts","packages/platform/tests/integration/hive/models-from-pool.test.ts","packages/platform/tests/integration/hive/offline-run.test.ts","packages/platform/tests/integration/hive/lifecycle.test.ts","packages/platform/tests/integration/hive/run-refusals.test.ts"],"write_prohibited":["packages/platform/src/mission/**","packages/platform/src/research/**","packages/platform/src/hive/**","packages/platform/src/http/**","packages/platform/src/db/**","packages/platform/src/cli/commands/hive.ts","packages/platform/tests/integration/hive/harness/**","packages/archive/**","packages/web/**",".spec/e2e-policy/**"]},"exclusive_resources":[],"verification_gates":[{"gate":"AC-1","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic'","expected":"first run at suspended; second exits 1 with the object and one sentence; nothing created"},{"gate":"AC-2","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going'","expected":"the live predecessor is refused with its own status"},{"gate":"AC-3","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed'","expected":"the close frees the topic for a fresh run"},{"gate":"flow: models-from-pool","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t 'FLOW-HIVE01-models-from-pool-only'","expected":"assertions unchanged, its hive started, the line asserted"},{"gate":"flow: offline-run","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t 'FLOW-HIVE01-offline-run'","expected":"finished run, waiting delivery, attempts at least 2"},{"gate":"flow: outbound-only","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t 'FLOW-HIVE01-outbound-only'","expected":"at least 30 samples, no listening socket"},{"gate":"flow: lifecycle","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'FLOW-HIVE01-lifecycle-independent'","expected":"the retry is a fresh run, one deliveryId across stop, release and start"},{"gate":"repository gate (typecheck)","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"pnpm typecheck","expected":"exit 0"},{"gate":"repository gate (boundaries)","phase":"task","owner_task_id":"FIX-HIVE-005-1","command":"pnpm fallow:boundaries","expected":"exit 0"}],"integration_obligations":[],"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"A second run of a topic whose earlier run is suspended is refused by name, records nothing, and leaves that run untouched; the first run ends failed|MISSION_NOT_COMPLETED at suspended; the second exits 1 with error run_already_active, rule WIP_ONE_EXCEEDED, host, that run id and status suspended, one stderr line naming topic, host, suspended and the id, no 23505, counts unchanged, row byte-identical.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/run-refusals.test.ts","test_function":"FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-refuses-a-second-run-of-a-suspended-topic'","red_input":"the second call creates a hive_runs row and a job, meets mission_runs_active_subject_wip_one_uidx, and ends failed 23505","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo over Herdr on the host named by HOLO_HIVE_HOST with a real hive process and the private survivor database","topology":"single-node","negative_control":{"would_fail_if":["the refusal is decided after createHiveRun","the second call is let through and the collision surfaces as 23505","the refusal writes the active run"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"a second run of a held topic refused by name before anything is recorded"},"cases":[{"start_ref":"unattestable_seeded_world","action":{"actor":"cli_user","steps":["start the world hive","run the topic once","read counts and the mission row","run it again","read counts and the row"]},"end_state":{"must_observe":["the first exits 1 at suspended","the second exits 1 with the object and one stderr line","counts and row unchanged"],"must_not_observe":["a second row in either table","native 23505 text"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"While the earlier run is pending or running the same refusal reports its own status and a first run is unchanged; the first enqueue exits 0 with host, localRunId and status queued, the second exits 1 with that id and status and one stderr line offering --wait, one row each.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/run-refusals.test.ts","test_function":"FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-refuses-while-the-earlier-run-is-still-going'","red_input":"the second enqueue answers queued with a new id; the collision appears later as 23505","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo over Herdr on the host named by HOLO_HIVE_HOST with a real hive process and the private survivor database","topology":"single-node","negative_control":{"would_fail_if":["a run in flight is not seen so the second enqueue is accepted","the refusal reports a status the row does not hold"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"the refusal tracking the active run with its own status"},"cases":[{"start_ref":"live_seeded_world","action":{"actor":"cli_user","steps":["start the world hive","enqueue once","poll mission_runs until a row exists","enqueue again while it is pending or running"]},"end_state":{"must_observe":["the first exits 0 as queued","the second exits 1 with that id and status","one row each"],"must_not_observe":["a second row in either table"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"Once the earlier run is closed with the runtime own terminal status the same topic runs again; the close answers that id at failed with error_code HIVE_FIXTURE_ABANDONED and null lease columns; the third call exits 0 with a new localRunId at queued; hive_runs holds two rows.","flow_ref":null,"test_file":"packages/platform/tests/integration/hive/run-refusals.test.ts","test_function":"FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/run-refusals.test.ts -t 'FIX-HIVE-005-1-frees-the-topic-when-the-earlier-run-is-closed'","red_input":"no honest mechanism exists: the suspended row blocks the subject forever","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo over Herdr on the host named by HOLO_HIVE_HOST with a real hive process and the private survivor database","topology":"single-node","negative_control":{"would_fail_if":["the fixture deletes the suspended row","the fixture writes a status the schema rejects","the topic is still refused after the close"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"the runtime own terminal status freeing the subject for a fresh run"},"cases":[{"start_ref":"unattestable_seeded_world","action":{"actor":"cli_user","steps":["start the world hive","run the topic once","run it again and keep the refused runId","call abandonMissionRun","enqueue the topic"]},"end_state":{"must_observe":["the close answers the id at failed","the row keeps its id","the topic enqueues with a new id and hive_runs holds two rows"],"must_not_observe":["a deleted mission_runs row","a status other than failed"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"Each repaired corpus flow starts its world hive and passes on an attestable corpus with every assertion kept; each start prints started hive on <HOST> (pid <N>, version <runId>-a) and exits 0; the decoy log holds only its arming line; each document measures 500 to 2048 characters.","flow_ref":"FLOW-HIVE01-models-from-pool-only","test_file":"packages/platform/tests/integration/hive/models-from-pool.test.ts","test_function":"FLOW-HIVE01-models-from-pool-only","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/models-from-pool.test.ts -t 'FLOW-HIVE01-models-from-pool-only'","red_input":"the case fails with hive_not_running (world r5a999d7eee51); a started run ends failed at grade 2 (world r00e6d2cefc83)","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo over Herdr on the host named by HOLO_HIVE_HOST with a real hive process and the private survivor database","topology":"single-node","negative_control":{"would_fail_if":["a case runs without starting its world hive","a document is under 500 characters and grades 2","a document is over 2048 characters"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"each repaired flow starting its own hive and passing on 500 to 2048 character documents"},"cases":[{"start_ref":"replayed_flow_world","action":{"actor":"cli_user","steps":["start the world hive and assert the printed line","measure each document length","run the case topic"]},"end_state":{"must_observe":["the start line is printed","the decoy log holds only its arming line","every document measures 500 to 2048 characters"],"must_not_observe":["hive_not_running from any run","a changed floor"]}}]},"maps_to_ac":null},{"id":"AC-5","type":"acceptance_criterion","primary":false,"description":"The lifecycle fixture retry is a genuine fresh run and the flow passes with its delivery identity intact; every attempt finishes or is refused run_already_active and followed by abandonMissionRun; no attempt output holds 23505; one deliveryId across stop, release and start.","flow_ref":"FLOW-HIVE01-lifecycle-independent","test_file":"packages/platform/tests/integration/hive/lifecycle.test.ts","test_function":"FLOW-HIVE01-lifecycle-independent","verify":"PLATFORM_IT=1 HOLO_HIVE_HOST=kamino pnpm vitest run --project integration packages/platform/tests/integration/hive/lifecycle.test.ts -t 'FLOW-HIVE01-lifecycle-independent'","red_input":"the seed dies with attempt 2 exited 1 (failed 23505) and attempt 3 exited 1 (failed 23505)","test_tier":"e2e","scenario":{"tier":"visible","test_tier":"e2e","verification_service":"real bin/holo and scripts/hive-release.sh inside the case sandbox-exec profile and tracing hc","topology":"single-node","negative_control":{"would_fail_if":["the seed retries straight into the suspended predecessor","the seed deletes the suspended row","the seed closes a run still pending or running"]},"evidence":{"forms":["db_query","stdout"],"required_capture":true},"build_proof":{"range":"the seed retry being a genuine fresh run with the delivery identity intact"},"cases":[{"start_ref":"replayed_flow_world","action":{"actor":"cli_user","steps":["start the hive from release <runId>-a","run seedWaitingDelivery","stop, release <runId>-b, start again"]},"end_state":{"must_observe":["every refused attempt is followed by abandonMissionRun","one attempt finishes with a 36-character delivery id","the same id waits after stop and start"],"must_not_observe":["23505 in any attempt output","a deleted mission_runs row"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","maps_to_ac":"AC-1","kind":"happy_path","description":"The second run exits 1 and its stdout parses to one object with the five keys and AC-1 values."},{"id":"TC-2","type":"test_criterion","maps_to_ac":"AC-1","kind":"error_handling","description":"That stderr is one line naming topic, host, suspended and the id, with no count, address or failed key, and no 23505."},{"id":"TC-3","type":"test_criterion","maps_to_ac":"AC-1","kind":"boundary","description":"The four counts are identical before and after the refusal."},{"id":"TC-4","type":"test_criterion","maps_to_ac":"AC-1","kind":"security","description":"That row id, status, error_code, error_message, lease columns, completed_at and updated_at are byte-identical."},{"id":"TC-5","type":"test_criterion","maps_to_ac":"AC-1","kind":"happy_path","description":"The first run was not refused and left one row each with no artifact and no outbox row."},{"id":"TC-6","type":"test_criterion","maps_to_ac":"AC-2","kind":"boundary","description":"With a pending or running predecessor the refusal reports that row own status and id, one row each."},{"id":"TC-7","type":"test_criterion","maps_to_ac":"AC-2","kind":"happy_path","description":"A first enqueue on a free subject is unchanged: queued, one row, no refusal text."},{"id":"TC-8","type":"test_criterion","maps_to_ac":"AC-3","kind":"happy_path","description":"After the close the topic enqueues a fresh run and hive_runs holds two rows."},{"id":"TC-9","type":"test_criterion","maps_to_ac":"AC-3","kind":"error_handling","description":"abandonMissionRun throws PRIVATE_HIVE_FIXTURE: naming a run that is not active, moves nothing, deletes nothing."},{"id":"TC-10","type":"test_criterion","maps_to_ac":"AC-4","kind":"happy_path","description":"Each corpus flow case starts its world hive and each document measures 500 to 2048 characters."},{"id":"TC-11","type":"test_criterion","maps_to_ac":"AC-4","kind":"happy_path","description":"offline-run and outbound-only pass with their assertions unchanged."},{"id":"TC-12","type":"test_criterion","maps_to_ac":"AC-5","kind":"happy_path","description":"lifecycle passes with one deliveryId across stop, release and start and no 23505."},{"id":"TC-13","type":"test_criterion","maps_to_ac":"all","kind":"security","description":"The diff is a subset of WRITE-ALLOWED and no assertion was deleted."}]}
-->
