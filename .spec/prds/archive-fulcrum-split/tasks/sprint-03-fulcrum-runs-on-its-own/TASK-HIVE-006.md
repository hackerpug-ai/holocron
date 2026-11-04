# HIVE-006 — A research run finishes on the host's survivor database with the archive unreachable and waits there, committed, for delivery

> Sprint: [`sprint-03-fulcrum-runs-on-its-own`](./SPRINT.md) · Wave: C
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Assignee: mastra-implementer
> Priority: P0
> Repo: holocron
> Repo Root: /Users/justinrich/Projects/holocron

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Fulcrum's only finished-document path, `publishDocumentForRun` (`mission/document-publish.ts` 35-60), writes straight into the archive's `documents` table, and today's composition root (`index.ts` 93-180) listens on `0.0.0.0:4111`. With the archive unreachable there is no finished research to keep and nothing that waits for delivery, and a hive built on today's root would accept connections.

**Why it matters.** UC-HIVE-01 AC-1 and AC-2: research finishes with the archive unreachable, commits locally with its outbox entry, survives a restart, and the hive starts every exchange itself. Gate steps 15, 16 and 28 bind FLOW-HIVE01-offline-run and step 19 binds FLOW-HIVE01-outbound-only. DLV-001 registers its `hive.deliver` job in this task's allowlist.

**Current.** `holo fulcrum` (`holo.ts` 8193-8304) runs `runMissionTemplate` in-process for the evidence-research template; its retrieve stage uses `rrfHybridSearch`, which reads only `passages` and `sources` (`rrf.ts` 107-233). `jobs-registry.ts` 46-190 registers 16 device jobs the hive must not start.

**Desired.** A hive process with no listener that runs research jobs from its own allowlist on its own database, and a `holo hive run` host side that creates the run, waits for it, and leaves one committed report and one waiting outbox entry per finished run.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Open no listening socket in the hive process, not even on loopback: `hive/main.ts` starts Mastra on the hive database and the pg-boss queue, starts every entry of `hive/jobs.ts`, and never calls `serve` or `startService()`.
- MUST: Commit a finished run in one transaction (`sql.begin`): the `hive_artifacts` report row (non-empty `bytes`, `sha256` of those bytes), the `hive_runs` terminal status and one `hive_delivery_outbox` row with a new `deliveryId`, every other outbox column at its default.
- MUST: Start each run's mission with `runMissionTemplate({ templateKey: 'evidence-research', idempotencyKey: <localRunId>, … })`, so the mission run is found from the local run id (HIVE-005 and HIVE-007 read model-call rows through it).
- MUST: Read the run topic in `hive-run.ts` as JSON from stdin, never from the command line; refuse a hive whose state is `stopped` with `hive_not_running` (exit 1) and record nothing; print the result object with `JSON.stringify(x, null, 2)`.
- NEVER: Call `publishDocumentForRun` or write the archive's `documents` table from the hive.
- NEVER: Register a job of `jobs-registry.ts` in the hive; `hive/jobs.ts` is the hive's whole allowlist.
- NEVER: Import the delivery client from `hive/main.ts`, or put a host path in any delivery field.
- NEVER: Insert or update a `hive_*`, `mission_runs` or `inference_telemetry` row from a test; runs are made only through `holo hive run`.
- STRICTLY: Write one `hive_boots` row per boot (version from `<home>/current`, sorted registered job names, sorted mission template names), and stop every job after its current step on SIGTERM.
- STRICTLY: Name the cases `FLOW-HIVE01-offline-run` and `FLOW-HIVE01-outbound-only` at the start of their `it()` titles, run them only through `holoHive()` on a world from `openPrivateHive()`, and fail closed when `PLATFORM_IT` is not `1`; never skip.

## SPECIFICATION

**Objective:** Make a hive process that runs research on the host's survivor database with the archive unreachable, commits each finished run locally with one waiting outbox entry, survives a restart, and accepts no connection.

**Success state:** `FLOW-HIVE01-offline-run` passes: `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` prints `"status":"finished"`, deliveries reads `"waiting": 1` with `ARCHIVE_UNREACHABLE`, one report artifact matches its `sha256`, and after `kill -9` launchd's new process shows the same `deliveryId` with `attempts` of at least 2. `FLOW-HIVE01-outbound-only` passes: at least 30 one-second samples during a full run and until its first delivery attempt show 0 listening sockets for the hive pid, an established socket to the router, and the host's listener list unchanged.

## IMPLEMENTATION STEPS

1. Write `packages/platform/src/hive/jobs.ts`: the allowlist as an array of `{ name, handler }`, holding `hive.research-run` (its handler loads the `hive_runs` row, marks it `running`, calls `runMissionTemplate` with `idempotencyKey` = the local run id and the topic as goal, renders the commit stage's report as Markdown, and calls `commitFinishedRun`; on a mission error it marks the run `failed` with the error code). DLV-001 appends `hive.deliver`.
2. Write `packages/platform/src/hive/commit-run.ts`: `createHiveRun(sql, { topic })` inserts `hive_runs` (status `queued`) and returns `localRunId`; `commitFinishedRun(sql, { localRunId, report })` runs the one transaction in CRITICAL CONSTRAINTS with kind `report`, `content_type` `text/markdown; charset=utf-8`, and returns `deliveryId`.
3. Write `packages/platform/src/hive/main.ts`: read `<HOLO_HIVE_HOME>/hive.env`, set `DATABASE_URL`, start the pg-boss queue on it (`startQueueBackend`), register and start every `jobs.ts` entry, write the `hive_boots` row, and on SIGTERM stop the jobs after their current step and exit 0. It imports no HTTP server module of its own and never calls `serve`.
4. Write `packages/platform/src/cli/commands/hive-run.ts` (loaded by HIVE-007's dispatcher on the host): read `{ topic }` from stdin, refuse `hive_not_running` when the hive is stopped, `createHiveRun`, enqueue `hive.research-run`, write `holo hive: run <localRunId> started on <host>; waiting for it to finish (Ctrl-C stops the waiting, not the run)` to stderr, poll the run until it is terminal, and print `{"host","localRunId","status","deliveryId"}`; a failed run adds `error` and `role`, exits 1, and its stderr line ends ` The run stopped.`
5. Write `packages/platform/tests/integration/hive/offline-run.test.ts` with the two flow cases on `offline_hive_world`: the offline-run case runs a topic, reads deliveries within 60 s, reads the artifact and telemetry rows with `hostPsql`, kills the pid, waits for a new pid and reads deliveries again; the outbound-only case records `netstat -an -p tcp | grep LISTEN`, samples `lsof -nP -a -p <pid> -iTCP` every second through the run until the delivery reads `attempts` 1 or more, and records the listeners again.
6. Run both cases and the lint, typecheck and boundaries gates, and keep their output.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **offline_hive_world** (cli): A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit.
  - 3 rows in `sources`
  - at least 3 embedded rows in `passages`
  - 0 rows in `hive_runs`
  - 0 rows in `hive_delivery_outbox`
  - no `documents`, `etl_stage` or `convex_id_map` table

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A run finishes with the archive unreachable, commits locally, and its delivery waits across a restart [PRIMARY]

**GIVEN** a private hive world on `inference1` with three ingested sources and the dead archive address (`offline_hive_world`)  
**WHEN** the hive starts, `holo hive run` runs one topic, deliveries is read, the hive is killed with `kill -9` and launchd restarts it, and deliveries is read again  
**THEN** the run prints `"status":"finished"`, deliveries reads `"waiting": 1` with `ARCHIVE_UNREACHABLE`, one report artifact matches its `sha256`, and after the restart the same `deliveryId` waits with `attempts` of at least 2 and no second outbox row

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-HIVE01-offline-run` |
| Test file | `packages/platform/tests/integration/hive/offline-run.test.ts` |
| Test function | `FLOW-HIVE01-offline-run` |
| Tier | `e2e` |
| Verification service | real hive process on `inference1` under a private launchd label, its private survivor database on the real Postgres 18 cluster, the real fleet through the host's keyed router, and a disposable archive address `http://127.0.0.1:9/mcp` that refuses connections; driven by the real `bin/holo` over SSH |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-offline-run"` |
| Positive example | `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` prints `"status":"finished"`; deliveries then reads `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, the same `deliveryId` before and after the restart |
| RED input | today `holo hive run` answers `unknown command: hive`; no hive table, run or outbox entry exists anywhere |

SCENARIO_SUMMARY: A real run on the real host, committed locally with the archive dead, read through the operator CLI before and after a real kill and launchd restart.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

### AC-2 — The hive accepts no connection while it runs and dials out only [PRIMARY]

**GIVEN** the same private hive world (`offline_hive_world`)  
**WHEN** the host's listeners are recorded, a topic runs, the hive pid's TCP sockets are sampled every second until its delivery reads `attempts` 1 or more, and the listeners are recorded again  
**THEN** at least 30 samples each show `0` LISTEN sockets for the hive pid, one sample shows an ESTABLISHED socket to the router, and the host's listener list is the same after as before, port for port

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-HIVE01-outbound-only` |
| Test file | `packages/platform/tests/integration/hive/offline-run.test.ts` |
| Test function | `FLOW-HIVE01-outbound-only` |
| Tier | `e2e` |
| Verification service | real hive process on `inference1` and that host's real sockets read with `lsof` and `netstat` during a full run, with the real fleet and the dead archive address |
| Surface policy | `.spec/e2e-policy/hive-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-outbound-only"` |
| Positive example | during `holo hive run 'How does pgvector HNSW trade recall for speed?'` and until its delivery reads `attempts` 1, `lsof -nP -a -p <hive pid> -iTCP -sTCP:LISTEN` counts `0` at every one-second sample |
| RED input | today the platform's composition root listens on `0.0.0.0:4111` (`index.ts` 93-180), and no hive process exists to sample |

SCENARIO_SUMMARY: Real `lsof` and `netstat` samples of the hive process on `inference1` during a full run and its first delivery attempt.

The complete scenario lives in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify | Positive example |
|---|---|---|---|---|---|
| TC-1 | `holo hive run` prints `"status":"finished"` for a topic run with the archive address dead. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-offline-run"` | `{"host": "inference1", "localRunId": "…", "status": "finished", "deliveryId": "…"}` |
| TC-2 | `holo hive deliveries --json` reads `"waiting": 1` with reason `ARCHIVE_UNREACHABLE` after the run finishes. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-offline-run"` | within 60 s the delivery's `reason` is `ARCHIVE_UNREACHABLE` |
| TC-3 | The waiting delivery keeps its `deliveryId` after the hive process is killed and launchd restarts it. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-offline-run"` | the `deliveryId` read before `kill -9` equals the one read after the new pid appears |
| TC-4 | The hive pid owns 0 listening TCP sockets at every sample during a run. | AC-2 | security | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-outbound-only"` | `lsof -nP -a -p <pid> -iTCP -sTCP:LISTEN | wc -l` prints `0` at each of 41 samples |
| TC-5 | The host's LISTEN line count after the run equals the count before it. | AC-2 | boundary | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-outbound-only"` | `netstat -an -p tcp | grep -c LISTEN` prints `17` before and after |

## READING LIST (canonical pattern first)

- `packages/platform/src/index.ts` :93-180 - today's composition root listens on 0.0.0.0:4111; the hive keeps the queue and Mastra and drops `serve`
- `packages/platform/src/cli/holo.ts` :8193-8304 - `holo fulcrum` runs evidence-research in-process; the hive run worker reuses `runMissionTemplate` the same way
- `packages/platform/src/mission/runtime.ts` :868-946 - retrieve uses `rrfHybridSearch`, which reads only passages and sources
- `packages/platform/src/mission/runtime.ts` :1156-1164 - the commit stage returns the gate output; nothing is stored locally today
- `packages/platform/src/search/rrf.ts` :107-233 - the survivor-safe hybrid search (no `documents` join)
- `packages/platform/src/mission/document-publish.ts` :35-60 - writes straight into the archive's `documents` table: never on the hive path
- `packages/platform/src/queue/jobs-registry.ts` :46-190 - the 16 migrated jobs the hive must not register; the hive registers its own allowlist
- `packages/platform/src/db/schema/outbox.ts` :12-31 - the old queue outbox is bookkeeping, not the delivery outbox
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md` :143-161 - Fulcrum survivor: finished research commits locally with its outbox entry
- `.spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md` :36-51 - artifacts, outbox and local run identity in the hive's database
- `.spec/scenarios/UC-HIVE-01/FLOW-HIVE01-offline-run.scenario.md` :1-15 - the locked flow
- `.spec/scenarios/UC-HIVE-01/FLOW-HIVE01-outbound-only.scenario.md` :1-15 - the locked edge flow

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/hive/main.ts (NEW)
- packages/platform/src/hive/jobs.ts (NEW)
- packages/platform/src/hive/commit-run.ts (NEW)
- packages/platform/src/cli/commands/hive-run.ts (NEW)
- packages/platform/tests/integration/hive/offline-run.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/mission/** - the hive reuses the mission runtime as it is
- packages/platform/src/queue/jobs-registry.ts - the device's job list is not the hive's
- packages/platform/src/index.ts - the device's composition root stays
- packages/archive/**
- packages/web/**

**SUPERSEDES**

- none

**EXCLUSIVE RESOURCES**

- `fleet-load:inference1`
- `fleet-load:inference2`

## CAPABILITY CHAIN

- **touches**: CAP-DELIV-01
- **touches**: CAP-CUT-01
- **touches**: CAP-HOST-01
- **provide**: `packages/platform/src/hive/main.ts`: the hive process. It opens no listener; runs Mastra on the hive database and the local pg-boss queue; at boot starts every entry of the allowlist in `hive/jobs.ts` and writes one `hive_boots` row (version, registered job names, mission template names); on SIGTERM stops every entry after its current step. It imports nothing from the delivery client.
- **provide**: `packages/platform/src/hive/jobs.ts`: the hive's job allowlist, holding `hive.research-run`; DLV-001 adds its own `hive.deliver` entry here
- **provide**: `packages/platform/src/hive/commit-run.ts`: `createHiveRun(sql, { topic })` (one `hive_runs` row, status `queued`, returns `localRunId`) and `commitFinishedRun(sql, { localRunId, report })` (one transaction: the `hive_artifacts` report row, the `hive_runs` terminal status and one `hive_delivery_outbox` row with a new `deliveryId`, every other outbox column at its default)
- **provide**: `holo hive run` host side (`packages/platform/src/cli/commands/hive-run.ts`): reads the topic as JSON from stdin, never from the command line; refuses on a hive whose state is `stopped` with `hive_not_running` (exit 1) and records nothing; otherwise writes `holo hive: run <localRunId> started on <host>; waiting for it to finish (Ctrl-C stops the waiting, not the run)` to stderr, waits, and prints `{"host","localRunId","status","deliveryId"}` (pretty JSON); a failed run adds `error` and `role`, exits 1, and its stderr line ends ` The run stopped.`
- **consume**: the survivor migrations and hive tables (HIVE-001)
- **consume**: the `holo hive` dispatcher, transport and failure table (HIVE-007)
- **consume**: `holo hive start`, which boots the process (HIVE-008), at run time only
- **consume**: the delivery loop's first attempt and its `ARCHIVE_UNREACHABLE` reason (DLV-001), at run time only
- **consume**: role routing and per-call `served_by` (HIVE-005)
- **boundary_contract**: one outbox row per finished run; its `deliveryId` never changes across retries or restarts
- **boundary_contract**: no delivery field holds a host path
- **boundary_contract**: the run needs no archive, no device service and no Langfuse to finish
- **boundary_contract**: the hive opens no listening socket, not even on loopback

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Fulcrum survivor; What the database holds)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (artifacts, outbox, local run identity)
- HIVE-001 task file (the hive tables)
- ~/Projects/brain/.rosetta/docs/mastra/README.md

**Interaction notes**

- ORDER: commit-run with its one transaction, jobs.ts, main.ts, hive-run.ts, then the two cases.
- RED: before the task, `holo hive run` answers `unknown command: hive`. Save it under `.tmp/HIVE-006/cycle-1/red/`.
- The flow cases need `holo hive start` (HIVE-008), the dispatcher (HIVE-007) and DLV-001's first attempt at run time; until those land, report both flow ACs deferred to their integration obligations.
- The first delivery attempt is DLV-001's: it must come within 30 s of the commit, and the outbound-only sampling runs until `attempts` reads 1 or more (fusion F1).
- frontend-designer's CLI table governs `hive-run.ts`'s lines and exit codes; HIVE-007's dispatcher owns the envelope.

**Pattern:**

```ts
// commit-run.ts — one transaction for the report, the run status and the outbox entry
export async function commitFinishedRun(sql: Sql, { localRunId, report }: { localRunId: string; report: string }) {
  const bytes = Buffer.from(report, 'utf8');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return sql.begin(async (tx) => {
    await tx`INSERT INTO hive_artifacts (local_run_id, kind, content_type, bytes, sha256) VALUES (${localRunId}, 'report', 'text/markdown; charset=utf-8', ${bytes}, ${sha256})`;
    await tx`UPDATE hive_runs SET status = 'finished', finished_at = now() WHERE local_run_id = ${localRunId}`;
    const [row] = await tx`INSERT INTO hive_delivery_outbox (delivery_id, local_run_id) VALUES (gen_random_uuid(), ${localRunId}) RETURNING delivery_id`;
    return row.delivery_id as string;
  });
}
```

**Pattern source:** packages/platform/src/cli/holo.ts:8193-8304 (how `holo fulcrum` runs the evidence-research template in-process)

**Anti-pattern:** Booting `startService()` in the hive; committing the report and the outbox entry in two transactions; holding the outbox in memory; registering `jobs-registry.ts`; passing the topic on the SSH command line; a test that inserts a run or a delivery by SQL.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing flow case FIRST and capture RED under `.tmp/HIVE-006/cycle-1/red/`, then implement until GREEN. Both cases run real research on the real fleet on `inference1` and take minutes; run them one at a time. Until HIVE-007, HIVE-008 and DLV-001 land, prove `commitFinishedRun` and the process by running `main.ts` from a shipped release in a private world, and report the flow ACs deferred to their obligations rather than stubbing a verb.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-offline-run"` | exit 0: finished run, `"waiting": 1` with `ARCHIVE_UNREACHABLE`, the same `deliveryId` after `kill -9` | `holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` prints `"status":"finished"`; deliveries then reads `"waiting": 1` with reason `ARCHIVE_UNREACHABLE`, the same `deliveryId` before and after the restart |
| AC-2 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t "FLOW-HIVE01-outbound-only"` | exit 0: at least 30 samples with 0 LISTEN sockets and an unchanged host listener list | during `holo hive run 'How does pgvector HNSW trade recall for speed?'` and until its delivery reads `attempts` 1, `lsof -nP -a -p <hive pid> -iTCP -sTCP:LISTEN` counts `0` at every one-second sample |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/main.ts packages/platform/src/hive/jobs.ts packages/platform/src/hive/commit-run.ts packages/platform/src/cli/commands/hive-run.ts packages/platform/tests/integration/hive/offline-run.test.ts` | exit 0 | a clean run on the files this task wrote exits 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 | a clean run on the files this task wrote exits 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a clean run on the files this task wrote exits 0 |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The hive process is a Mastra runtime with a local pg-boss queue and a run worker that commits finished research locally; the mastra implementer owns the hive's process, its jobs and its commit.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/HIVE-006/cycle-N/`
- the run output, deliveries before and after `kill -9`, and the artifact's `sha256` check
- the `lsof` samples and the two `netstat` listener lists
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- the hive process opens no listener and imports no HTTP server boot
- the report, the run status and the outbox entry commit in one transaction
- the hive registers only `hive/jobs.ts` entries and writes a `hive_boots` row
- the topic travels on stdin and a stopped hive refuses `hive_not_running`
- no test writes a hive, mission or telemetry row by SQL
- git diff --name-only is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** HIVE-001 (the `hive_runs`, `hive_artifacts` and `hive_delivery_outbox` tables it commits into), HIVE-004 (the private hive world module its test imports)
- **Blocks:** DLV-001, HIVE-008

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- Added for HIVE-005 and HIVE-007: each mission starts with `idempotencyKey` = the local run id, which is how a run's model-call rows (`inference_telemetry.run_id` = the mission run's id) are found from its delivery.
- Fusion F1: outbound-only is this task's PRIMARY, and its sampling continues until the delivery reads `attempts` 1 or more.
- Fusion F3: DLV-001 depends on this task for `hive/jobs.ts` and `commitFinishedRun`, and appends `hive.deliver` to the allowlist.
- OPEN owner questions this task waits on: the window for interrupting the machines (research runs load both minis).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "HIVE-006", "repo": "holocron", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"offline_hive_world": {"description": "A private hive world on `inference1` built by the HIVE-004 harness: home `~/fulcrum-it/<run>` holding a release of the candidate tree, a private database `fulcrum_it_<run>` in the hive's Postgres cluster built only by the survivor migrations, the private launch job label `fulcrum-hive.<run>`, and a `hive.env` naming that database and the dead archive address `http://127.0.0.1:9/mcp`. Three sources and their passages were written into it through the reusable ingestion path (`writeDocumentCorpus`, run on the host from the shipped tree) with embeddings from the host router's embedding model group: a note on SQLite FTS5 bm25 ranking, one on pgvector HNSW recall, one on the Cloudflare D1 row-size limit.", "seed_method": "cli", "records": ["3 rows in `sources`", "at least 3 embedded rows in `passages`", "0 rows in `hive_runs`", "0 rows in `hive_delivery_outbox`", "no `documents`, `etl_stage` or `convex_id_map` table"]}}, "guardrails": {"write_allowed": ["packages/platform/src/hive/main.ts (NEW)", "packages/platform/src/hive/jobs.ts (NEW)", "packages/platform/src/hive/commit-run.ts (NEW)", "packages/platform/src/cli/commands/hive-run.ts (NEW)", "packages/platform/tests/integration/hive/offline-run.test.ts (NEW)"], "write_prohibited": ["packages/platform/src/mission/** - the hive reuses the mission runtime as it is", "packages/platform/src/queue/jobs-registry.ts - the device's job list is not the hive's", "packages/platform/src/index.ts - the device's composition root stays", "packages/archive/**", "packages/web/**"]}, "exclusive_resources": ["fleet-load:inference1", "fleet-load:inference2"], "verification_gates": [{"gate": "AC-1", "phase": "task", "owner_task_id": "HIVE-006", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\"", "expected": "exit 0: finished run, `\"waiting\": 1` with `ARCHIVE_UNREACHABLE`, the same `deliveryId` after `kill -9`", "positive_example": "`holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` prints `\"status\":\"finished\"`; deliveries then reads `\"waiting\": 1` with reason `ARCHIVE_UNREACHABLE`, the same `deliveryId` before and after the restart"}, {"gate": "AC-2", "phase": "task", "owner_task_id": "HIVE-006", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-outbound-only\"", "expected": "exit 0: at least 30 samples with 0 LISTEN sockets and an unchanged host listener list", "positive_example": "during `holo hive run 'How does pgvector HNSW trade recall for speed?'` and until its delivery reads `attempts` 1, `lsof -nP -a -p <hive pid> -iTCP -sTCP:LISTEN` counts `0` at every one-second sample"}, {"gate": "lint (root)", "phase": "task", "owner_task_id": "HIVE-006", "command": "pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/hive/main.ts packages/platform/src/hive/jobs.ts packages/platform/src/hive/commit-run.ts packages/platform/src/cli/commands/hive-run.ts packages/platform/tests/integration/hive/offline-run.test.ts", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "typecheck (root)", "phase": "task", "owner_task_id": "HIVE-006", "command": "pnpm typecheck", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}, {"gate": "boundaries (root)", "phase": "task", "owner_task_id": "HIVE-006", "command": "pnpm fallow:boundaries", "expected": "exit 0", "positive_example": "a clean run on the files this task wrote exits 0"}], "integration_obligations": [{"id": "IO-FLOW-HIVE01-offline-run", "owner_task_id": "HIVE-006", "flow_ref": "FLOW-HIVE01-offline-run", "phase": "post-integration", "mandatory": true, "completion_rule": "Passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\"` exits 0 on the trunk, with the run finished, `\"waiting\": 1` and the same `deliveryId` after the restart.", "available_after": ["holocron:DLV-001", "holocron:HIVE-005", "holocron:HIVE-006", "holocron:HIVE-007", "holocron:HIVE-008", "models:ROLE-001"], "required_by": [], "recheck_on": [], "recheck_paths": ["packages/platform/src/hive/main.ts", "packages/platform/src/hive/jobs.ts", "packages/platform/src/hive/commit-run.ts", "packages/platform/src/cli/commands/hive-run.ts", "packages/platform/tests/integration/hive/offline-run.test.ts"], "build_identity": {"kind": "interpreted-source"}, "verification_gates": [], "requirements": [], "owner_bindings": [{"owner_task_id": "HIVE-006", "flow_ref": "FLOW-HIVE01-offline-run", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\""}]}, {"id": "IO-FLOW-HIVE01-outbound-only", "owner_task_id": "HIVE-006", "flow_ref": "FLOW-HIVE01-outbound-only", "phase": "post-integration", "mandatory": true, "completion_rule": "Passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-outbound-only\"` exits 0 on the trunk, with at least 30 samples of 0 listening sockets for the hive pid.", "available_after": ["holocron:DLV-001", "holocron:HIVE-006", "holocron:HIVE-007", "holocron:HIVE-008"], "required_by": [], "recheck_on": [], "recheck_paths": ["packages/platform/src/hive/main.ts", "packages/platform/src/hive/jobs.ts", "packages/platform/tests/integration/hive/offline-run.test.ts"], "build_identity": {"kind": "interpreted-source"}, "verification_gates": [], "requirements": [], "owner_bindings": [{"owner_task_id": "HIVE-006", "flow_ref": "FLOW-HIVE01-outbound-only", "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-outbound-only\""}]}], "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN a private hive world on `inference1` with three ingested sources and the dead archive address (`offline_hive_world`) WHEN the hive starts, `holo hive run` runs one topic, deliveries is read, the hive is killed with `kill -9` and launchd restarts it, and deliveries is read again THEN the run prints `\"status\":\"finished\"`, deliveries reads `\"waiting\": 1` with `ARCHIVE_UNREACHABLE`, one report artifact matches its `sha256`, and after the restart the same `deliveryId` waits with `attempts` of at least 2 and no second outbox row", "flow_ref": "FLOW-HIVE01-offline-run", "test_file": "packages/platform/tests/integration/hive/offline-run.test.ts", "test_function": "FLOW-HIVE01-offline-run", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\"", "positive_example": "`holo hive run 'What limits does SQLite FTS5 place on bm25 ranking?'` prints `\"status\":\"finished\"`; deliveries then reads `\"waiting\": 1` with reason `ARCHIVE_UNREACHABLE`, the same `deliveryId` before and after the restart", "red_input": "today `holo hive run` answers `unknown command: hive`; no hive table, run or outbox entry exists anywhere", "test_tier": "e2e", "verification_service": "real hive process on `inference1` under a private launchd label, its private survivor database on the real Postgres 18 cluster, the real fleet through the host's keyed router, and a disposable archive address `http://127.0.0.1:9/mcp` that refuses connections; driven by the real `bin/holo` over SSH", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real hive process on `inference1` under a private launchd label, its private survivor database on the real Postgres 18 cluster, the real fleet through the host's keyed router, and a disposable archive address `http://127.0.0.1:9/mcp` that refuses connections; driven by the real `bin/holo` over SSH", "topology": "single-node", "negative_control": {"would_fail_if": ["the run publishes through `publishDocumentForRun`, so it fails on the survivor database with `relation \"documents\" does not exist`", "the report and the outbox entry commit in two transactions, so a kill between them leaves a report with no delivery", "the outbox entry is held in memory, so after the restart deliveries reads `\"waiting\": 0`", "a canned or skipped fleet is used, so the run has no `inference_telemetry` rows", "the commit is a no-op stub, so `hive_artifacts` is empty"]}, "evidence": {"forms": ["stdout", "db_query", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves a run finished on the real fleet with the archive unreachable commits its result and one delivery entry locally, and both survive a restart of the hive process", "examples": ["a hive run worker that commits `hive_artifacts` and `hive_delivery_outbox` in one `sql.begin`"]}, "cases": [{"start_ref": "offline_hive_world", "action": {"actor": "cli_user", "steps": ["`holoHive(['start'])`", "`holoHive(['run','What limits does SQLite FTS5 place on bm25 ranking?'])`", "`holoHive(['deliveries','--json'])` within 60 seconds"]}, "end_state": {"must_observe": ["run output `\"status\":\"finished\"` with a 36-character `localRunId` and `deliveryId`", "`\"waiting\": 1` and that delivery's `reason` is `ARCHIVE_UNREACHABLE`", "`hive_artifacts` holds 1 row of kind `report` with non-empty `bytes` and a `sha256` that matches them", "the run has at least 3 `inference_telemetry` rows with status `success`"], "must_not_observe": ["`\"waiting\": 0`", "`relation \"documents\" does not exist`", "a `file_path` or `/Users/` value in any delivery field", "0 telemetry rows"]}}, {"start_ref": "offline_hive_world", "action": {"actor": "cli_user", "steps": ["after case 1, kill the hive process with `kill -9 <pid>` over SSH", "wait until `holoHive(['status','--json'])` reads a new `pid`", "`holoHive(['deliveries','--json'])`"]}, "end_state": {"must_observe": ["a different `pid` is running with no `holo hive start` issued", "`\"waiting\": 1` with the same `deliveryId` and `localRunId` as case 1", "`attempts` is at least 2 and `reason` is `ARCHIVE_UNREACHABLE`"], "must_not_observe": ["`\"waiting\": 0`", "a second outbox row", "a different `deliveryId`"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the same private hive world (`offline_hive_world`) WHEN the host's listeners are recorded, a topic runs, the hive pid's TCP sockets are sampled every second until its delivery reads `attempts` 1 or more, and the listeners are recorded again THEN at least 30 samples each show `0` LISTEN sockets for the hive pid, one sample shows an ESTABLISHED socket to the router, and the host's listener list is the same after as before, port for port", "flow_ref": "FLOW-HIVE01-outbound-only", "test_file": "packages/platform/tests/integration/hive/offline-run.test.ts", "test_function": "FLOW-HIVE01-outbound-only", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-outbound-only\"", "positive_example": "during `holo hive run 'How does pgvector HNSW trade recall for speed?'` and until its delivery reads `attempts` 1, `lsof -nP -a -p <hive pid> -iTCP -sTCP:LISTEN` counts `0` at every one-second sample", "red_input": "today the platform's composition root listens on `0.0.0.0:4111` (`index.ts` 93-180), and no hive process exists to sample", "test_tier": "e2e", "verification_service": "real hive process on `inference1` and that host's real sockets read with `lsof` and `netstat` during a full run, with the real fleet and the dead archive address", "surface_policy": ".spec/e2e-policy/hive-surface.json", "scenario": {"tier": "visible", "test_tier": "e2e", "verification_service": "real hive process on `inference1` and that host's real sockets read with `lsof` and `netstat` during a full run, with the real fleet and the dead archive address", "topology": "single-node", "negative_control": {"would_fail_if": ["the hive boots the platform's `startService()`, so it listens on `0.0.0.0:4111`", "a Hono status route is added to the hive, so a loopback listener appears during the run", "the sampler reads the operator Mac instead of the host, so it sees no hive sockets at all (empty samples fail)", "the sampler is a stub returning an empty list, so 0 samples are read"]}, "evidence": {"forms": ["stdout", "event_log"], "examples": [], "required_capture": true}, "build_proof": {"range": "anything that proves the hive process accepts no connection from anywhere while it runs, and only dials out", "examples": ["a hive entrypoint that starts the queue and workers and never calls `serve`"]}, "cases": [{"start_ref": "offline_hive_world", "action": {"actor": "cli_user", "steps": ["record `netstat -an -p tcp | grep LISTEN` on the host", "`holoHive(['start'])` and read the hive `pid`", "start `holoHive(['run','How does pgvector HNSW trade recall for speed?'])` and sample `lsof -nP -a -p <pid> -iTCP` every second until the run finishes and `holoHive(['deliveries','--json'])` reads `attempts` 1 or more for its delivery", "record `netstat` listeners again"]}, "end_state": {"must_observe": ["at least 30 samples, each with `0` LISTEN sockets for the hive `pid`", "at least one sample shows an ESTABLISHED socket from the hive `pid` to `127.0.0.1:<router port>`", "the last sample was taken after that delivery read `attempts` `1` or more", "the `netstat` LISTEN line count after the run `==` the count before it, port for port"], "must_not_observe": ["a `LISTEN` line for the hive `pid`", "0 samples", "a new listening port during the run"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`holo hive run` prints `\"status\":\"finished\"` for a topic run with the archive address dead.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\"", "positive_example": "`{\"host\": \"inference1\", \"localRunId\": \"…\", \"status\": \"finished\", \"deliveryId\": \"…\"}`"}, {"id": "TC-2", "type": "test_criterion", "description": "`holo hive deliveries --json` reads `\"waiting\": 1` with reason `ARCHIVE_UNREACHABLE` after the run finishes.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\"", "positive_example": "within 60 s the delivery's `reason` is `ARCHIVE_UNREACHABLE`"}, {"id": "TC-3", "type": "test_criterion", "description": "The waiting delivery keeps its `deliveryId` after the hive process is killed and launchd restarts it.", "maps_to_ac": "AC-1", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-offline-run\"", "positive_example": "the `deliveryId` read before `kill -9` equals the one read after the new pid appears"}, {"id": "TC-4", "type": "test_criterion", "description": "The hive pid owns 0 listening TCP sockets at every sample during a run.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-outbound-only\"", "positive_example": "`lsof -nP -a -p <pid> -iTCP -sTCP:LISTEN | wc -l` prints `0` at each of 41 samples"}, {"id": "TC-5", "type": "test_criterion", "description": "The host's LISTEN line count after the run equals the count before it.", "maps_to_ac": "AC-2", "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/hive/offline-run.test.ts -t \"FLOW-HIVE01-outbound-only\"", "positive_example": "`netstat -an -p tcp | grep -c LISTEN` prints `17` before and after"}]}
-->
