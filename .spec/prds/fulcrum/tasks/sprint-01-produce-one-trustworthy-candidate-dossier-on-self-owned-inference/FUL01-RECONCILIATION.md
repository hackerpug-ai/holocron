# Fulcrum sprint 01: reconciliation of pending tasks

| | |
|---|---|
| Run | FUL01-RECONCILE, 2026-09-12 (cycle 2: shared-database collision owned) |
| Branch | `task/FUL01-RECONCILE` |
| Evidence base | HEAD `ad73d75aa`; read-only queries against `holocron_nonprod`; gate rerun `.gate-evidence/2026-09-12T20:07:27Z/`; web-client FIX-GATE06-5 as planned on main at `c5e6b095f` |
| Tests run | None. "Met" verdicts come from code, git history, and the red-hat verdicts already in each task file. |

## Summary

`holo fulcrum '<goal>'` still runs the old seven-stage evidence-research path. That path writes no candidate, claim, admission decision, or belief score. The sprint-01 pieces mostly exist, but in the wrong places:

- **Two tasks already landed.** FUL-PLAT-002 and FUL-PLAT-005 merged on 2026-08-28, but the tracker still lists them as Pending.
- **Later sprints built the rest for other commands.** Sprints 02–04 built scoring, dossier rendering, and header-truthful model identity. They wired those into `holo fulcrum:rescore`, `holo fulcrum:brief`, and `holo mission:cycle`, not into `holo fulcrum`.
- **Other work keeps erasing the database the gate runs on.** Two things empty tables in the shared `holocron_nonprod`:
  - web-client `holo seed:e2e --reset`, which recurred at 21:16:47Z on 2026-09-12;
  - Fulcrum's own mission-engine integration suites.

This plan does five things:

1. **Cuts eight tasks to their unfinished part.** Each task file now carries a *Reconciliation amendment*.
2. **Keeps four tasks as written.** Each file has a *Reconciliation note* listing the spec repairs it needs.
3. **Supersedes one task.** FUL-INFRA-002 carries a *SUPERSEDED-BY* note.
4. **Adds four fix tasks** for gaps no task owned:
   - [FUL-FIX-005](./FUL-FIX-005-ingest-a-pinned-public-record-corpus-with-origin-provenance-and-embedded-passages.md): corpus ingest.
   - [FUL-FIX-006](./FUL-FIX-006-retire-a-failed-mission-run-idempotency-key-through-a-supported-operator-command.md): retiring failed runs.
   - [FUL-FIX-022](./FUL-FIX-022-move-the-passed-sprint-03-second-mission-gate-and-the-fulcrum-alias-red-test-off-canned-claims.md): moving sprint 03's passed gate off canned claims.
   - [FUL-FIX-023](./FUL-FIX-023-run-the-mission-engine-red-suites-on-a-private-postgres-cluster-instead-of-truncating-the-shared-database.md): stopping Fulcrum's suites from truncating the shared database.
5. **Names the external owner of the seed reset.** That is web-client sprint-06 task **FIX-GATE06-5**. Its landing is a hard prerequisite for the corpus-ingest pre-step and the gate rerun.

The work runs as sixteen tasks in twelve waves (RC0–RC11). Waves RC4 through RC10 edit files that sprint 04's pending FUL-PLAT-024 and FUL-PLAT-027 also edit, so those waves wait for that work to merge.

## Status legend

| Code | Meaning | What changed in the task file |
|---|---|---|
| (a) | Still needed as written | *Reconciliation note*: spec repairs where the spec cannot be built as written |
| (b) | Partly landed | *Reconciliation amendment*: landed evidence, remaining delta, new Scope list, amended ACs |
| (c) | Fully superseded | *SUPERSEDED-BY* line under the status line, plus supersession evidence |

Status lines were not edited; they are runner-owned.

## Tracker drift

FUL-PLAT-002 (merge `a70ca3346`, GREEN `e0568005b`) and FUL-PLAT-005 (merge `cb7623876`, GREEN `ea5156f90`) are ancestors of `main`, yet `SPRINT.md` lists both as Pending and both files say Backlog. Before dispatch, the runner should record those landing commits, then dispatch only the amended deltas.

## Task summary

| Task | Status | Landed evidence | Gate steps | Sprint-04 overlap | Wave |
|---|---|---|---|---|---|
| FUL-INFRA-002 | (c) | ADR-007; `843c73f05` | — | none | — |
| FUL-FIX-023 | new | — | 1, 3 (shared-database safety) | none | RC0 |
| FUL-PLAT-002 | (b) | `e0568005b`, merge `a70ca3346` | 1, 2 | none | RC1 |
| FUL-PLAT-003 | (a) | none | 1, 2 (trust only) | none | RC1 |
| FUL-FIX-005 | new | — | 1, 2 | `holo.ts` | RC1 |
| FUL-PLAT-004 | (b) | `b576c156b` (FUL-PLAT-019) | 2 | none | RC2 |
| FUL-FIX-006 | new | — | 1, 3 | `holo.ts` | RC2 |
| FUL-PLAT-005 | (b) | `ea5156f90`, merge `cb7623876`; `85c4a1862`; `e5eeca40e` | 1, 2 | `holo.ts`; migration number | RC3 |
| FUL-PLAT-006 | (a) | none | 1, 2 | `runtime.ts` | RC4 |
| FUL-PLAT-007 | (b) | `6e10a652e`, `98b5b8fdb`, `a0325cc83`, `92adafcbf`, `843c73f05` | 2 | `runtime.ts`; router rebind | RC5 |
| FUL-PLAT-008 | (a) | none (sprint-15 scaffolding `11ea14d23`) | 1, 4 | `runtime.ts`, `registry.ts` | RC6 |
| FUL-PLAT-009 | (b) | `4ed144997`, `11ea14d23` | 1, 3, 4 | `runtime.ts`, `admission-writer.ts` | RC7 |
| FUL-PLAT-010 | (b) | `758af6dc3` (FUL-PLAT-016), `100f826d2` (FUL-PLAT-020) | 2 | none | RC8 |
| FUL-FIX-022 | new | — | 5 (unblocks) | none | RC8 |
| FUL-PLAT-011 | (b) | `d4ae96bd4`, `283bfdb6f` (publish seam) | 2 | none | RC9 |
| FUL-PLAT-012 | (b) | `e5eeca40e` (FUL-PLAT-021), `f41a75a53` | 1, 3, 4, 5 | `holo.ts`, `runtime.ts` | RC10 |
| FUL-INFRA-003 | (a) | none | dark; re-proves 1, 2, 4, 5 | `holo.ts`; router rebind | RC11 |

External prerequisite, not a sprint-01 task: **FIX-GATE06-5** (web-client sprint 06, planned at `c5e6b095f`, implementation in progress).

## Gate failures and owners

Each row is one cause, not one symptom. The five 2026-09-12 failures split into these causes.

| Step | Failure | Root cause | Closed by |
|---|---|---|---|
| 1, 2, 3 | Corpus, runs, and ledger rows vanish between setup and the gate | Web-client `holo seed:e2e --reset` truncates every public table outside an 11-entry exclusion list in the shared `holocron_nonprod` (`db/seed-e2e.ts:989-1012`). It recurred at 21:16:47Z on 2026-09-12. | **FIX-GATE06-5** (web-client sprint 06; hard prerequisite) |
| 1, 3 | Fulcrum's own integration lane empties mission tables in the shared database | `truncateMissionTables()` (`tests/integration/mission-red.helpers.ts:680-692`), reached by 16 suites that every task's `pnpm test:integration` runs | **FUL-FIX-023** |
| 1 | `MISSION_RETRIEVE_EMPTY` | `rrfHybridSearch` reads only `passages` (`search/rrf.ts:106-133`), which the reset above emptied. No supported path can refill it with admissible evidence; see [Corpus prerequisite](#corpus-prerequisite). | **FUL-FIX-005** + gate pre-step |
| 1 | Nothing would be admitted even with passages | Corpus sources carry `holocron://document/<id>` URLs and no domain (`etl/corpus-write.ts:72-73`), so admission records `domain_unclassified` (`fulcrum/gate/admission.ts:124-127`). The active mission is a test fixture, not dev-revenue. | FUL-FIX-005, FUL-PLAT-006, **FUL-PLAT-005** + gate pre-step |
| 1 | A bare run suspends without `--components` | The old research gate (sprint 03 `gate-results.json`, amendments) | FUL-PLAT-008 |
| 1 | No candidate or admission written | The commit stage is a pass-through (`mission/runtime.ts:1156-1164`) | FUL-PLAT-009 (wires FUL-PLAT-002, 003, 004) |
| 1 | `template=`, `admission=`, `candidate_id=` never printed; status is `completed` | `holo.ts:8229-8233`; `mission_runs` CHECK has no `committed` (`0018_mission_run_status_suspended.sql:20`) | FUL-PLAT-012 |
| 1 | A rerun replays a failed default-key run | Terminal replay (`runtime.ts:4226-4227`) | **FUL-FIX-006** + gate pre-step |
| 2 | No candidate-keyed dossier; literals missing | Mission-keyed renderer (`fulcrum/dossier-regenerator.ts:172-310,374`) | FUL-PLAT-010 |
| 2 | No `Belief score` | No per-cycle score writer | FUL-PLAT-004, FUL-PLAT-009 |
| 2 | One model for both roles; no serving backend | Stage rows copy manifest strings (`runtime.ts:3188-3189,3239-3241`); chat calls hit coder groups (`fleet/manifest.json:5-26`) | **FUL-PLAT-007** |
| 2 | No `Embedding dimensions` | Checked in memory only (`inference/telemetry.ts:1022-1026`) | FUL-PLAT-007 (value), FUL-PLAT-010 (render) |
| 2 | No https source URL | Same corpus URL cause as step 1 | FUL-FIX-005 |
| 3 | First response has no `runId` | Catch payload lacks it (`holo.ts:8242-8250`); `{ ...result, ...dossier }` overwrites it (`holo.ts:8227`) | FUL-PLAT-012 |
| 3 | Replay lacks `candidateId`, `dossierPath` | `buildMissionPayload` (`runtime.ts:2492-2521`) | FUL-PLAT-009 |
| 3 | A failed `fulcrum-human-gate-01` run replays | Terminal replay | **FUL-FIX-006** + gate pre-step |
| 4 | `unknown flag: --budget-usd` | No parser case (`holo.ts:1460`) | FUL-PLAT-012 |
| 4 | A cost cap cannot fire on local inference | Cost is summed from the cloud-escape `budget_ledger` (`runtime.ts:3272-3282`); the template cap is `cost: 0` | FUL-PLAT-008 (spec repair) |
| 4 | No candidate effects on a budget stop | — | FUL-PLAT-009 |
| 5 | `FULCRUM_CORPUS_ONLY` exists nowhere; the parse error is masked | Strict parse (`runtime.ts:4416`); `missionErrorPayload` (`holo.ts:1510-1530`) | FUL-PLAT-012 (AC-3 moved from FUL-PLAT-006) |
| 5 | The refusal would break sprint 03's passed gate | `bin/fulcrum-second-mission-gate.sh:50` and `mission-engine-red.test.ts:4073` pass `--claims` | **FUL-FIX-022** |

**Previously unowned, now owned.** Bold owners in the table closed a gap no task owned:

- The web-client seed reset: FIX-GATE06-5 (web-client, external).
- Fulcrum's mission-table truncation: FUL-FIX-023.
- Corpus ingest with provenance: FUL-FIX-005.
- Retiring a failed run: FUL-FIX-006.
- `--claims` consumers: FUL-FIX-022.
- Re-activating a mission: FUL-PLAT-005 amendment.
- Coder-group routing: FUL-PLAT-007 amendment. Its original writeProhibited excluded the runtime files.
- Wiring the Fulcrum gate chain into the cycle: FUL-PLAT-009 amendment. Neither FUL-PLAT-008 nor FUL-PLAT-009 consumed FUL-PLAT-002 or FUL-PLAT-003.

**Not owned by this plan.** Two items remain; neither causes a gate failure, and both are listed with their limits in [Risks and assumptions](#risks-and-assumptions):
- the laptop in the router's embed group;
- TRUNCATE statements in integration suites outside the mission-table path.

## Shared-database collision

`holocron_nonprod` is the only database the mission runtime accepts (`db/connection.ts:123-141`). Web-client lanes, sprint-04 sessions, and this sprint all use it. Two independent sources erase tables in it.

| Source | What it erases | Evidence | Owner | Prerequisite for |
|---|---|---|---|---|
| Web-client `holo seed:e2e --reset` | Every public table outside an 11-entry exclusion list: `mission_*`, `fulcrum_binding_*`, `passages`, `sources`, `claims` | `db/seed-e2e.ts:989-1012`; incident 21:16:47Z on 2026-09-12 | **FIX-GATE06-5** (web-client sprint 06) | Corpus-ingest pre-step and gate rerun |
| Fulcrum's mission-engine integration suites | Every mission table, before each test | `truncateMissionTables()` (`tests/integration/mission-red.helpers.ts:680-692`); 16 call sites in 12 files plus `resetMissionState()` (`pipes-4-red.helpers.ts:93-95`) in 4 more | **FUL-FIX-023** (this sprint, RC0) | RC1 onward and the gate rerun |

**The exclusion list.** The list at `db/seed-e2e.ts:995-1007` has 11 entries:
- `drizzle_migrations`;
- `data_plane_ponr`;
- `candidates`;
- the eight tables migration 0043 guards against TRUNCATE: `belief_scores`, `weight_versions`, `weight_components`, `domain_tier_versions`, `domain_tiers`, `touches`, `probes`, and `claim_evidence_bindings`.

`candidates` is excluded but not TRUNCATE-guarded. That is why, after each reset, `candidates` and `belief_scores` keep their rows while `claims` and `sources` are emptied.

**Live state after the recurrence** (read-only query):

| Table | Rows |
|---|---|
| `mission_runs` | 0 |
| The four `fulcrum_binding_*` tables | 0 |
| `passages` | 0 |
| `sources` | 0 |
| `candidates` | 1,083 |
| `belief_scores` | 583 |

**What FIX-GATE06-5 changes** (task file on main at `c5e6b095f`):
- The reset truncates only the tables the e2e seed writes, plus their foreign-key children, computed from `pg_constraint`.
- It adds a guard test at `packages/platform/tests/integration/seed-e2e-reset-scope.test.ts`, run against a private cluster.
- This plan does not duplicate that work and does not edit `seed-e2e.ts`.

**What FUL-FIX-023 changes:**
- `ensureRedTestEnvironment()` starts a private Postgres 18 cluster, with a database named `holocron_nonprod`, through `startPostgresCluster` (`cutover/isolated-lifecycle.ts:166-251`).
- `truncateMissionTables()` refuses any database the test process did not create.
- The fix sits in the shared helper, so all 16 suites move at once. Moving only `mission-engine-red.test.ts` would leave 15 other suites truncating the shared database on every `pnpm test:integration`.
- Sprint 04's `createFulcrumTestContext` does not fit: it creates `holocron_fulcrum_s04_*` databases on the shared cluster (`tests/harness/fulcrum-fixtures.ts:86-94`), and these suites need the name `holocron_nonprod`.

## Per-task reconciliation

Full deltas and amended ACs live in each task file. This section is the index.

### FUL-INFRA-002

- **Status:** (c) superseded.
- **Evidence:**
  - ADR-007 (`09-technical-requirements/00-architecture-decisions.md:23,117-125`) makes Fulcrum a client of the fleet's packaged loopback router, pinned to inference1 and inference2.
  - FIX-FUL-PLAT-028-1 (`843c73f05`) put that router on `127.0.0.1:4545`. It serves `divergent` and `convergent` from the two minis (`~/.fleet/.run/laptop/router.yaml:80-106`), matching `deploy/fleet/fulcrum-roles.json:5-12`.
  - The `:4547` image router exists only on the unmerged `archive/kb-run-sprint/sprint-01/FUL-INFRA-002-pre-monorepo` (`e7fe64b7b`).
- **Delta:** none. The "request fleet role names, not coder groups" guarantee moved to FUL-PLAT-007.

### FUL-PLAT-002

- **Status:** (b) landed under its own id; 2 points remain.
- **Evidence:** AC-1–AC-3 hold in code (`fulcrum/gate/admission.ts:120-143`, `admission-writer.ts:159-166`).
- **Delta:** two test fixes, both in the test file only.
  - AC-4 must test `gradeByRecencyWindow` (`gate/grade.ts:48-56`, called at `admission.ts:133`).
  - AC-5 must follow imports; `gate/verify-quote.ts:11` reaches `research/quote-match.ts`.
- **Gate:** 1, 2 (via FUL-PLAT-009). **Conflict:** none; FUL-PLAT-024 edits `admission-writer.ts`, this delta does not.

### FUL-PLAT-003

- **Status:** (a) still needed.
- **Evidence:** no Scope file exists; only review commits name it.
- **Repairs before dispatch:**
  - Carry `provenance_group` at INSERT; `claim_evidence_bindings` is append-only (`0041_fulcrum_ledger.sql:258`).
  - `sources.self_sourced` is boolean (`0041:174`).
  - Use the landed dev-revenue components.
- **Gate:** no literal. **Conflict:** none.

### FUL-PLAT-004

- **Status:** (b) arithmetic landed as FUL-PLAT-019.
- **Evidence:** `computeComponentBreakdown`, `fulcrum/rescore.ts:73-104`, `b576c156b`.
- **Delta:**
  - A per-cycle writer on the caller's transaction.
  - Record UNKNOWN instead of omitting it (`rescore.ts:234`).
  - Fixtures from the dev-revenue contract.
  - Keep weighted `disconfirmation_total` (`rescore.ts:237`).
- **Gate:** 2. **Conflict:** none.

### FUL-PLAT-005

- **Status:** (b) landed under its own id.
- **Delta:**
  - Ship `missions/dev-revenue/contract.json`. None exists, and `holocron_nonprod` has 0 dev-revenue ladder rows.
  - Record an append-only activation on every apply. A no-op re-apply writes 0 rows (`contract-compile.ts:340-356`), so the resolver (`holo.ts:1532-1563`) keeps returning the newest fixture mission.
  - AC-4: accept `rubric_json` as the location.
  - AC-5: moved to FUL-PLAT-008.
- **Gate:** 1, 2, and the apply pre-step. **Conflict:** `holo.ts` import (FUL-PLAT-024, FUL-PLAT-027); migration number `0050`.

### FUL-PLAT-006

- **Status:** (a) still needed.
- **Evidence:**
  - The retrieve executor writes no `sources` row (`runtime.ts:868-945`).
  - The quote still verifies against its own 280-character slice (`runtime.ts:367-386`, from `5182f06d9`).
- **Changes:**
  - Fixtures come from FUL-FIX-005.
  - Bind the ingested provenance source rather than inserting another.
  - Count rows per run.
  - AC-3 moved to FUL-PLAT-012.
  - AC-4 restated.
- **Gate:** 1, 2. **Conflict:** `runtime.ts` (FUL-PLAT-024).

### FUL-PLAT-007

- **Status:** (b) attestation landed for `holo mission:cycle` only.
- **Evidence:** `fulcrum/model-client.ts:130` and `fulcrum/cycle-attribution.ts:43`, used only from `mission/cycle.ts:489-661`.
- **Delta:** on the fulcrum path,
  - route chat stages through those exports;
  - persist served model and node on stage rows;
  - enforce real distinctness;
  - fail closed without identity headers;
  - persist the measured query-embedding length.
- **Gate:** 2. **Conflict:** `runtime.ts` (FUL-PLAT-024); the AC-2 router rebind conflicts in time with FUL-INFRA-013.

### FUL-PLAT-008

- **Status:** (a) still needed; the template still has 7 stages (`templates/evidence-research.ts:49-106`).
- **Repairs:**
  - Resolve the MAP/gate order.
  - Meter local cost and accept a per-run cap; today's cap cannot fire.
  - Own the registry grant relaxation (`registry.ts:953-956`).
  - Stop using `evaluateEvidenceGate` as the admission record.
  - Commit without `--components`.
- **Gate:** 1, 4. **Conflict:** `runtime.ts`, `registry.ts` (FUL-PLAT-024).

### FUL-PLAT-009

- **Status:** (b) idempotency and atomic finalize landed in sprint 15.
- **Delta:**
  - The commit writes candidate, claims, admission, provenance, score, and relations in one transaction.
  - `candidateId` and `dossierPath` go on the commit and the replay.
  - Add the SIGKILL test.
  - AC-4 narrowed; AC-2's uniqueness half dropped.
- **Gate:** 1, 3, 4. **Conflict:** `runtime.ts`, `admission-writer.ts` (FUL-PLAT-024).

### FUL-PLAT-010

- **Status:** (b) a mission-level renderer landed in sprints 02 and 03.
- **Delta:**
  - An additive `{candidateId}.md` with the step-2 literals in an injection-safe header.
  - UNKNOWN and prior rendered per the landed contract.
  - `FULCRUM_DOSSIER_NOT_COMMITTED` for an unscored candidate.
  - Byte-stable output.
  - Sprint-02 dossier and brief surfaces unchanged.
- **Gate:** 2. **Conflict:** none.

### FUL-PLAT-011

- **Status:** (b) publish seam and fail-closed embed helper exist.
- **Delta:**
  - Publish the candidate dossier under the cycle run, with inline 1024-dim passages.
  - Set `self_sourced = true`.
  - Use a refused-connect fixture instead of stopping minis.
  - Assert on role-only telemetry.
- **Gate:** 2 (exercised). **Conflict:** none; it follows FUL-FIX-005 on `corpus-write.ts`.

### FUL-PLAT-012

- **Status:** (b) FUL-PLAT-021 gave `holo fulcrum` a partial surface.
- **Delta:**
  - Print the literals from the run's own commit.
  - Fix the `runId` overwrite.
  - Add `--budget-usd`.
  - Add the runtime corpus-only guard for both `holo fulcrum` and `mission resume`.
  - Add `holo fulcrum dossier`.
- **Gate:** 1, 3, 4, 5. **Conflict:** `holo.ts` (FUL-PLAT-024, FUL-PLAT-027); `runtime.ts` (FUL-PLAT-024).

### FUL-INFRA-003

- **Status:** (a) still needed.
- **Changes:**
  - Retarget `:4547` to `:4545`.
  - Use the landed error codes.
  - Build AC-3 on sprint 04's exclusive router binding fixture.
  - Build AC-4 on sprint 02's FUL-INFRA-009 stop/restore playback.
  - AC-6 counts executed tests.
- **Gate:** dark. **Conflict:** `holo.ts`; router timing with FUL-INFRA-013.

### FUL-FIX-005 (new)

`holo fulcrum:corpus-ingest --manifest` reuses sprint 04's pinned-capture manifest schema. It writes provenance `sources` rows plus 1024-dim embedded passages in one transaction, and ships a dev-revenue corpus of US federal public-record captures.

- **Gate:** 1, 2; also a pre-step, which requires FIX-GATE06-5.
- **Conflict:** one `holo.ts` case.

### FUL-FIX-006 (new, unchanged in cycle 2)

`holo mission retire <runId>` re-keys a `failed` run's idempotency key and appends an audit event. It refuses every other status.

The two stale rows from 2026-09-12 are already gone, erased by the reset. The task still closes a real gap: the runtime replays any terminal run, so every failed gate attempt recreates the trap.

- **Gate:** 1, 3; also a pre-step.
- **Conflict:** one `holo.ts` branch.

### FUL-FIX-022 (new)

Moves `bin/fulcrum-second-mission-gate.sh` and the `fulcrum-alias-uses-existing-template` test case from `--claims` to ingested corpora, so FUL-PLAT-012's refusal cannot regress sprint 03.

- **Runs after FUL-FIX-023.** Both edit `mission-engine-red.test.ts`, and the migrated case then runs on its own private cluster, so it ingests its corpus there first.
- **Gate:** 5.
- **Conflict:** none.

### FUL-FIX-023 (new, cycle 2)

Moves every `truncateMissionTables()` caller to a private Postgres 18 cluster that the test process starts for itself (database `holocron_nonprod`), and makes the helper refuse any other target.

- **Proof:** `packages/platform/tests/integration/mission-red-private-cluster.test.ts` runs the real suites as child processes with `DATABASE_URL` pointed at a stand-in cluster that holds a real sentinel run. It asserts the sentinel survives, no previously passing test fails, and clusters are torn down after an interrupt.
- **Gate:** protects steps 1 and 3; hard prerequisite of the rerun.
- **Conflict:** none; `tests/harness/**` stays read-only.

## Corpus prerequisite

**Decision: a task (FUL-FIX-005) plus an operator pre-step, and the pre-step waits for FIX-GATE06-5.**

### Why the corpus is empty

Web-client `holo seed:e2e --reset` runs against the same `holocron_nonprod` and truncates every public table outside its 11-entry exclusion list (see [Shared-database collision](#shared-database-collision)). The 19 `documents` left are E2E seed fixtures without passages.

Until FIX-GATE06-5 lands, any corpus ingested for the gate can be erased again by the next web-client lane.

### Why no existing supported path is enough

| Supported path | Why it cannot seed an admissible corpus |
|---|---|
| `holo etl:vectors` | Needs a succeeded `etl_runs` row (`etl/latest-run.ts:41-43`); `holocron_nonprod` has none. It regenerates passages from a cutover export, not a research corpus. |
| MCP `store_document` → `ingestDocument` → `writeDocumentCorpus`, then `holo embed:run` | Produces passages, but the source row has `url = holocron://document/<id>`, a document-id-salted hash, and no `normalized_text`, `source_domain`, or `retrieved_at` (`etl/corpus-write.ts:72-73,121-133`). Admission then records `domain_unclassified`, and step 2 has no https URL. |
| `holo evidence:seed` | Development fixture seed for the evidence ledger. It is not the real corpus. |
| `holo fulcrum:binding-pack import` (sprint 04) | Writes provenance `sources` rows from a sha256-pinned manifest, but marks them self-sourced and writes no passages (`fulcrum/binding-capture.ts:215-245`). |

### What FUL-FIX-005 adds

- **Command:** `holo fulcrum:corpus-ingest --manifest <file>`. It reuses `BindingImportManifestSchema` (`fulcrum/binding-contract.ts:169-187`).
- **Writes, in one transaction:** documents, provenance sources (https url, verified registrable domain, capture-time `retrieved_at`, full text, bound hash), and passages embedded at 1024 dimensions.
- **Shipped corpus:** a pinned dev-revenue manifest of US federal public-record pages (sec.gov, irs.gov). Those pages are public domain.

### Freshness

Admission ages evidence from `retrieved_at` (`fulcrum/gate/admission.ts:128`). The grade is `round2(tier × (1 − age/window))` (`gate/grade.ts:48-56`). Under dev-revenue's demand component (90-day window, floor 0.3), a sec.gov capture (tier 1.0) admits only while it is at most 63 days old. Recapture older artifacts before a rerun.

### Operator pre-step

After FIX-GATE06-5, FUL-FIX-005, and FUL-PLAT-005 are on `main`, apply dev-revenue, then ingest the manifest in the same sitting as the gate. See [Gate rerun pre-steps](#gate-rerun-pre-steps).

## Stale mission runs

| Run id | Idempotency key | Status on 2026-09-12 20:08Z | Now |
|---|---|---|---|
| `01a0973c-3ab3-79f6-bedf-d99f3bd4c2e2` | `fulcrum:Assess whether usage-based AI support automation can sustain 70% gross margin:default` | failed, `MISSION_RETRIEVE_EMPTY` | gone (21:16:47Z reset) |
| `01a0973c-a1b2-7d39-bacc-f6780cc4bb1c` | `fulcrum-human-gate-01` | failed, `MISSION_RETRIEVE_EMPTY` | gone (21:16:47Z reset) |

- **Why a failed run blocks a rerun.** Gate steps 1 and 3 run without `--fresh`. `createMissionRun` returns the existing run for the key (`runtime.ts:2795-2830`), and a terminal run comes back as a replay (`runtime.ts:4226-4227`). Any failed attempt under a gate key recreates this trap.
- **Supported way today: none.**
  - No CLI command, API, or runtime function cancels, retires, or re-keys a run. `holo mission` has only `template:register`, `run`, `resume`, `status`, `runner:status`, and `seed` (`holo.ts:8259-9024`).
  - Hand-written SQL is not a supported path.
  - A web-client seed reset erased these two rows, but only by wiping the shared database; that is the collision above, not a cleanup method.
- **Plan.** FUL-FIX-006 adds `holo mission retire <runId>`. Before the rerun, retire every failed run under the two gate keys (pre-step 8). An empty lookup needs no action.

## Execution waves

Implementer and reviewer per task. A wave starts only after its dependencies merge.

| Wave | Tasks (parallel within a wave) | Agents | Depends on | Waits for sprint 04 or other PRDs |
|---|---|---|---|---|
| RC0 | FUL-FIX-023 | mastra-implementer → mastra-reviewer + test-quality-reviewer | — | no; lands first because every later task runs `pnpm test:integration` |
| RC1 | FUL-PLAT-002 (delta), FUL-PLAT-003, FUL-FIX-005 | mastra-implementer → mastra-reviewer (add test-quality-reviewer for FUL-PLAT-002) | FUL-FIX-023 | FUL-FIX-005's `holo.ts` case: land before FUL-PLAT-024 starts, or rebase after FUL-PLAT-027 |
| RC2 | FUL-PLAT-004 (delta), FUL-FIX-006 | mastra-implementer → mastra-reviewer | FUL-PLAT-003; FUL-FIX-005 | FUL-FIX-006: same as RC1 |
| RC3 | FUL-PLAT-005 (delta) | mastra-implementer → mastra-reviewer | FUL-FIX-006 (`holo.ts` merge order) | Same as RC1; coordinate migration number with FUL-PLAT-024 |
| RC4 | FUL-PLAT-006 | mastra-implementer → mastra-reviewer | FUL-FIX-005, FUL-PLAT-005 | **Yes:** FUL-PLAT-024 merged |
| RC5 | FUL-PLAT-007 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-006 (`runtime.ts` order) | **Yes:** FUL-PLAT-024; never alongside FUL-INFRA-013 |
| RC6 | FUL-PLAT-008 | mastra-implementer → mastra-reviewer | FUL-PLAT-004, 005, 006, 007 | **Yes:** FUL-PLAT-024 |
| RC7 | FUL-PLAT-009 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-002, 003, 004, 008 | **Yes:** FUL-PLAT-024 |
| RC8 | FUL-PLAT-010 (delta), FUL-FIX-022 | mastra-implementer → mastra-reviewer; devops-engineer → mastra-reviewer | FUL-PLAT-004, 007, 009; FUL-FIX-005, FUL-FIX-023, FUL-PLAT-009 | FUL-FIX-022 AC-1 uses the shared database: after FIX-GATE06-5 |
| RC9 | FUL-PLAT-011 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-003, 010; FUL-FIX-005 | no |
| RC10 | FUL-PLAT-012 (delta) | mastra-implementer → mastra-reviewer | FUL-PLAT-006, 008, 009, 010, 011; FUL-FIX-022 | **Yes:** FUL-PLAT-024 and FUL-PLAT-027 merged |
| RC11 | FUL-INFRA-003 | devops-engineer → mastra-reviewer | all of the above | not during FUL-INFRA-013 |
| Gate | Pre-steps below, then the unchanged five steps (`kb-run-human-tests`) | — | RC11, FUL-FIX-023, **web-client FIX-GATE06-5 on main** | not during FUL-INFRA-013 |

FUL-INFRA-002 is not dispatched.

## Sprint-04 conflicts

Sprint 04 is in progress in another session. At `ad73d75aa`:

- FUL-PLAT-022 is `in_progress`; its status line is uncommitted in the main checkout.
- FUL-PLAT-023, FUL-PLAT-024, FUL-PLAT-027, and FUL-INFRA-013 are Backlog.

Sprint-04 sessions also write to the shared database. The 21:16:47Z reset erased a concurrent sprint-04 session's state, and FIX-GATE06-5 and FUL-FIX-023 protect both sprints.

| Shared resource | Sprint-01 writers | Sprint-04 writers | Resolution |
|---|---|---|---|
| `packages/platform/src/mission/runtime.ts` | FUL-PLAT-006, 007, 008, 009, 012 | FUL-PLAT-024 | RC4 starts after FUL-PLAT-024 merges |
| `packages/platform/src/mission/registry.ts` | FUL-PLAT-008 | FUL-PLAT-024 | Same |
| `packages/platform/src/fulcrum/admission-writer.ts` | FUL-PLAT-009 (transaction type only, if needed) | FUL-PLAT-024 | Same |
| `packages/platform/src/cli/holo.ts` | FUL-FIX-005, FUL-FIX-006, FUL-PLAT-005, FUL-PLAT-012, FUL-INFRA-003 | FUL-PLAT-024, FUL-PLAT-027 | RC1–RC3 are additive and land before FUL-PLAT-024 starts or rebase after FUL-PLAT-027; FUL-PLAT-012 waits for FUL-PLAT-027 |
| Migration numbers | FUL-PLAT-005 (`0050`) | FUL-PLAT-024 names `0048_fulcrum_kill_question_outcomes.sql`, but `0048_documents_updated_at.sql` and `0049_…` exist | Assign numbers at merge time |
| `tests/harness/**` | none (FUL-FIX-023 and FUL-PLAT-007 AC-2 import only) | FUL-INFRA-012 (landed) | No conflict |
| Router on `127.0.0.1:4545` (runtime, not a file) | FUL-PLAT-007 AC-2, FUL-INFRA-003, the gate rerun | FUL-INFRA-013 rebinds roles during its proof | Never run concurrently |
| `binding-measure.ts`, `fulcrum-binding-measure.ts` | none | FUL-PLAT-022, 023 | No conflict |

## Gate rerun pre-steps

Run these after RC11 lands. The five gate steps in `SPRINT.md` stay unchanged.

### Pre-steps

1. **Hard prerequisite: confirm both shared-database fixes are on `main`.**
   ```bash
   cd /Users/justinrich/Projects/holocron
   git log --oneline -1 main -- packages/platform/tests/integration/seed-e2e-reset-scope.test.ts
   git log --oneline -1 main -- packages/platform/tests/integration/mission-red-private-cluster.test.ts
   PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/seed-e2e-reset-scope.test.ts
   ```
   Expect a commit line from each `git log`, then exit 0 from the FIX-GATE06-5 guard test, which runs on a private cluster. If either `git log` prints nothing, stop: do not ingest the corpus or run the gate.
2. Point the CLI at the Fulcrum database. Do not source `.env`; it names `mortal_context`.
   ```bash
   export DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod
   ```
3. Confirm the services. Expect `accepting connections`, then a list that includes `divergent`, `convergent`, and `qwen3-embedding`:
   ```bash
   pg_isready -h 127.0.0.1 -p 5432
   curl -s http://127.0.0.1:4545/v1/models | jq -r '.data[].id'
   ```
4. Belt-and-braces: confirm no lane that resets or rebinds shared state is mid-run. Expect no output. This check backs up pre-step 1; it does not replace it.
   ```bash
   pgrep -fl 'seed:e2e|role-swap.test.ts|pnpm test:integration'
   ```
   - `seed:e2e` is web-client seeding.
   - `role-swap.test.ts` is sprint-04 FUL-INFRA-013.
   - `pnpm test:integration` includes integration suites whose TRUNCATE statements are outside FUL-FIX-023's scope.
5. Make dev-revenue the active mission. Expect stdout containing `mission=dev-revenue contract_version=`:
   ```bash
   bin/holo fulcrum:mission-apply packages/platform/src/fulcrum/missions/dev-revenue
   ```
6. Ingest the gate corpus. Expect exit 0:
   ```bash
   bin/holo fulcrum:corpus-ingest --manifest packages/platform/src/fulcrum/missions/dev-revenue/corpus/manifest.json
   ```
7. Check the corpus. Expect a count above 0, then a count of at least 1:
   ```bash
   psql "$DATABASE_URL" -Atc "select count(*) from passages where embedding is not null"
   psql "$DATABASE_URL" -Atc "select count(*) from sources where url like 'https://%' and source_domain in ('sec.gov','irs.gov') and retrieved_at > now() - interval '60 days'"
   ```
   If the second count is 0, the captures are too old to admit; recapture them before continuing.
8. Retire stale failed runs under the two gate keys. Expect `retired: true` for each id the query prints; an empty result needs no action.
   ```bash
   psql "$DATABASE_URL" -Atc "select id from mission_runs where template_key='evidence-research' and status='failed' and idempotency_key in ('fulcrum-human-gate-01','fulcrum:Assess whether usage-based AI support automation can sustain 70% gross margin:default')" \
     | while read -r id; do bin/holo mission retire "$id" --json; done
   ```

### Step-by-step

Run gate steps 1–5 exactly as written in [SPRINT.md](./SPRINT.md#test-steps), in the same sitting as the pre-steps.

## Risks and assumptions

- **Evidence limits.** Evidence is HEAD `ad73d75aa` plus read-only queries on 2026-09-12. No tests were re-run, so the "met" verdicts for FUL-PLAT-002 and FUL-PLAT-005 rest on code reading, merge history, and red-hat notes.
- **Gate text.** The five gate steps stay unchanged, and the plan targets them as written.
- **Mission.** dev-revenue is the intended mission for the gate goal; the FUL-PLAT-006, 008, and 009 fixtures all name it.
- **Licensing.** Captured sec.gov, irs.gov, nih.gov, cdc.gov, and health.gov pages are US federal government works, so committing their text is permitted.
- **Contract JSON.** Amended task files still carry their original REQUIREMENT-CONTRACT JSON. The amendment section governs; regenerate the contract before any `validate_scenario` audit.
- **Sprint-04 dependency.** Waves RC4–RC10 assume sprint-04 FUL-PLAT-024 and FUL-PLAT-027 land. If sprint 04 stalls, the orchestrator must negotiate file locks instead of waiting.
- **Seed reset.** Owned by web-client FIX-GATE06-5, planned at `c5e6b095f` with implementation in progress. Until it lands, integration tests that write to the shared database (FUL-FIX-005, FUL-FIX-006, FUL-FIX-022 AC-1) can lose rows mid-run to a web-client reset. Rerun them instead of debugging a vanished row. The corpus-ingest pre-step and the gate rerun do not start before it lands.
- **Mission-table truncation.** Owned by FUL-FIX-023 in RC0. RC1 tasks start only after it merges, because their `pnpm test:integration` runs reach `truncateMissionTables()`.
- **Laptop in embed group (not owned by this plan).** The live router's `qwen3-embedding` group includes the laptop (`127.0.0.1:8003`), contrary to ADR-007. This fleet-config issue fails no gate literal.
- **TRUNCATE outside the mission-table path (not audited).** Other integration suites contain TRUNCATE statements this plan did not audit, for example `sprint14-etl-and-blob.test.ts`, `sprint29-cutover-etl.test.ts`, and `observability-signals.test.ts`. FUL-FIX-023 covers only `truncateMissionTables()`. Pre-step 4 keeps full integration runs out of the gate window.

## Flow coverage check

Sprint 01 has no `human-flows.json`, so it does not use locked flows and the check does not apply. The run, verbatim:

```text
$ python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py \
    --sprint .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference \
    --sprint-file .spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference/SPRINT.md
HUMAN_FLOWS_REQUIRED: --sprint requires --human-flows
exit=2
```

## Files changed by this reconciliation

- `FUL01-RECONCILIATION.md` (this file).
- New tasks: FUL-FIX-005, FUL-FIX-006, FUL-FIX-022, FUL-FIX-023 (cycle 2).
- Reconciliation amendments, with a replaced Scope list: FUL-PLAT-002, 004, 005, 007, 009, 010, 011, 012.
- Reconciliation notes, with the original Scope kept: FUL-PLAT-003, 006, 008, FUL-INFRA-003.
- SUPERSEDED-BY: FUL-INFRA-002.
- `SPRINT.md`: a Reconciliation section, four new task rows, and a waves pointer. No existing status cell changed.
- Cycle 2 corrections:
  - the exclusion list has 11 entries (FUL-FIX-005, FUL-FIX-006, this file);
  - FIX-GATE06-5 named as owner and prerequisite;
  - FUL-FIX-022 sequenced after FUL-FIX-023;
  - stale reset wording removed from the FUL-PLAT-005 amendment.
