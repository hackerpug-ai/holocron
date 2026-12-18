# MOVE-014: Verify migration vectors from destination Cloudflare D1 and Vectorize alone without local Postgres

================================================================================
TASK: MOVE-014 - Verify migration vectors from destination Cloudflare D1 and Vectorize alone without local Postgres
================================================================================

TASK_TYPE:  FEATURE
PRIORITY:   P0
POINTS:     5
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-move-known-worked
> Effort: 2 (Changing CompletenessReport, vectorVerdict, verifyVectorCompleteness and the CLI output contract affects rebuild-index.ts and five unit/integration test suites, and full Cloudflare D1/Vectorize/Workers AI replay runs post-integration.)
> Covers: UC-MIGR-01/AC-5

RUNTIME_COMMANDS:
  test: pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts
  typecheck: pnpm -C packages/platform run typecheck
  lint: pnpm biome check packages/platform/src/migrate/load/reembed.ts packages/platform/src/cli/commands/migrate.ts packages/platform/src/migrate/load/rebuild-index.ts packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/integration/migrate/load-reembed.test.ts packages/platform/tests/integration/migrate/delta-time.test.ts packages/platform/tests/integration/migrate/known-answers.test.ts
  verify: PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`env -u DATABASE_URL ./bin/holo migrate vectors --env rehearsal` verifies passage-ID equality, settled Vectorize state, namespace presence, and complete remote Workers AI embedding provenance from destination Cloudflare D1 and Vectorize alone — printing `vectors: P of P passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) — <embedded> of <total> documents embedded in that space, none in any other` with no `local-fleet` line, no Postgres dependency, and all callers and tests updated.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- NEVER import `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or read `DATABASE_URL` or any `PG*` env var inside `packages/platform/src/migrate/load/reembed.ts`; `holo migrate vectors` must read ONLY the destination Cloudflare D1 and Vectorize index.
- NEVER print any `local-fleet` or `embedding window:` line in human output or emit any `local_fleet_*` key in `--json` output; emit `made by: ${space.spaceId} (Workers AI) — ${formatCount(embeddedDocuments)} of ${formatCount(documents)} documents embedded in that space, none in any other` ONLY when `documents > 0`, `embeddedDocuments === documents`, `incompleteJobs === 0`, `otherSpaceJobs === 0`, and `unattributedCompleteJobs === 0`.
- NEVER weaken real passage-ID equality (`missing`, `extra` sorted ID arrays), settle gating (`VectorObservation.settled` required; `settled: false` exits 1 with `reason: 'index_unsettled'` and `UNSETTLED_RECHECK`), account-bound Vectorize reads (`vectorizeReadPlan` / `vectorizeReadEnv`), or `--env`/`--config`/`HOLO_MIGRATE_EXPECTED_TARGET` target guards.
- NEVER treat an empty archive (`documents === 0`), missing `embedding_state` namespace, pending/failed/unqueued jobs, superseded or `last_error IS NOT NULL` jobs, or any job with a foreign or NULL `embedding_space_id` as complete; all must yield `complete: false` and exit 1 with explicit `reason` and accurate `made by:` line.
- NEVER fetch live credentials, contact remote Cloudflare/Postgres services, touch production snapshots, or weaken `cliEnv`/`runHolo` pinning checked by `packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` during per-task implementation or verification.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] `packages/platform/src/migrate/load/reembed.ts` has zero `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL` imports/references, exports `readEmbeddingProvenance` and `formatMadeByLine`, and passes real local-D1 integration tests (`load-reembed.test.ts -t "FIX-RH-02-LOCAL"`) with `DATABASE_URL` unset and `PGHOST=192.0.2.1`.
- [ ] `vectorVerdict`, `vectorReport`, `verifyRemoteVectors`, `vectorsReportJson`, and `emitVectorsReport` pass all unit checks in `migrate-vector-settle.test.ts` and `migrate-vectors-local-fleet.test.ts`, enforcing precedence `index_unsettled` > `missing_vectors` > `extra_vectors` > `embedding_space_mismatch` > `embedding_jobs_incomplete` > `missing_namespace`, formatting 1,886 documents with commas, and emitting zero `local-fleet` / `local_fleet_*` output.
- [ ] `packages/platform/src/migrate/load/rebuild-index.ts` and `packages/platform/src/cli/commands/migrate.ts` drop `databaseUrl`/`localFleetEmbeddingCalls` cleanly while preserving `rebuildIntoNewIndex`'s exact ID-equality `exitCode` (`missing.length === 0 && extra.length === 0`), and `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, and `pnpm fallow:boundaries` exit 0.
- [ ] `known-answers.test.ts` and `delta-time.test.ts` pass `FIX-RH-03-LOCAL` and `FIX-RH-05-LOCAL pinned launch`, checking the anchored `made by: cf-bge-large-en-v1.5 (Workers AI) — <n> of <n> documents embedded in that space, none in any other` line, rejecting incomplete/wrong-space/local-fleet output, and running `migrate vectors` with `DATABASE_URL`/`DATABASE_URL_OWNER`/`PG*` scrubbed.
- [ ] `LOAD-EMBED-NO-FLEET-IMPORT`, `load-reembed.test.ts -t "FIX-RH-05-LOCAL pinned launch"`, `migrate-flow-evidence-paths.test.ts`, and `pnpm biome check` on all 8 touched files exit 0.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: On trunk (`main`, with `FIX-RH-05` landed at `721237ed48373279c7f5ba2a3b12ea1bc21456f4` and `FIX-RH-04` covered by completed `FIX-RH-04B`), `packages/platform/src/migrate/load/reembed.ts` imports `postgres` and `resolveDatabaseUrl`, calls `localFleetFigure` inside `verifyVectorCompleteness` to query Postgres `inference_telemetry` via `DATABASE_URL`, and prints `embedding window:` and `local-fleet embedding calls: 0` (also serialized as `local_fleet_*` by `migrate.ts` and `rebuild-index.ts`, and checked by `migrate-vector-settle.test.ts`, `migrate-vectors-local-fleet.test.ts`, `load-reembed.test.ts`, `delta-time.test.ts`, and `known-answers.test.ts`). When run under gate step 19 (`env -u DATABASE_URL ./bin/holo migrate vectors --env rehearsal`), `verifyVectorCompleteness` fails or reads an operator-machine Postgres database that lacks `inference_telemetry`.

Gap: Gate step 19 requires `env -u DATABASE_URL ./bin/holo migrate vectors --env rehearsal` to read ONLY destination Cloudflare D1 and Vectorize, prove exact passage IDs, settled index state, namespace presence, and complete remote Workers AI embedding in `cf-bge-large-en-v1.5` with none in any other space, print `made by: cf-bge-large-en-v1.5 (Workers AI) — <embedded> of <total> documents embedded in that space, none in any other`, print no `local-fleet` line, and keep `rebuild-index.ts` and all 5 affected test files green.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: Verify destination-only vector completeness and remote embedding provenance from real local D1 without Postgres [PRIMARY]
  GIVEN: A run-owned local D1 migrated with archive migrations 0001-0003 and loaded with the 40-document corpus via `importExport` and `enqueueEmbeddingBackfill`, running with `DATABASE_URL` unset and `PGHOST=192.0.2.1` so no local Postgres can be reached.
  WHEN:  `readEmbeddingProvenance` reads destination D1 across unqueued, pending, partially complete, fully complete `cf-bge-large-en-v1.5`, foreign-space (`openai-text-embedding-3-small`), NULL-space, error/superseded-revision, missing-namespace, and 0-document states, feeding `verifyRemoteVectors`, `vectorsReportJson`, and `emitVectorsReport`, while the candidate `bin/holo migrate vectors` CLI enforces `--env`/`--config`/`HOLO_MIGRATE_EXPECTED_TARGET` guards.
  THEN:  Only the settled, exact-ID, namespace-present state where all 40 documents have complete current-revision `cf-bge-large-en-v1.5` jobs with null `last_error` and zero foreign/unattributed jobs returns `complete: true`, `exitCode: 0`, `reason: null`, and `made by: cf-bge-large-en-v1.5 (Workers AI) — 40 of 40 documents embedded in that space, none in any other` with zero `local-fleet`, `embedding window:`, or `local_fleet_*` output; every negative control returns `complete: false` and `exitCode: 1` with its exact reason token and never prints `none in any other` when foreign or unattributed spaces exist.

  TEST_TIER:             integration
  VERIFICATION_SERVICE:  Real local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003) loaded via importExport and enqueueEmbeddingBackfill, plus real candidate bin/holo CLI under Bun with DATABASE_URL unset and PGHOST=192.0.2.1
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/integration/migrate/load-reembed.test.ts
  TEST_FUNCTION:         FIX-RH-02-LOCAL
  VERIFY:                PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"
  SCENARIO_SUMMARY:      Real local D1 with 40 imported documents and no Postgres -> destination-only provenance read and report verdict across clean and broken job/space/namespace/settle/ID states -> clean exits 0 with exact `made by:` line and no `local-fleet` output; every broken control exits 1.

AC-2: Update affected migration callers to validate destination-only `made by:` provenance without `DATABASE_URL`
  GIVEN: The candidate `known-answers.test.ts` and `delta-time.test.ts` callers whose `isCleanVectors` / `pollCleanVectors` helpers gate rehearsal readiness on `holo migrate vectors --env rehearsal` output and launch `bin/holo` under isolated homes.
  WHEN:  `FIX-RH-03-LOCAL` runs in `known-answers.test.ts` and `delta-time.test.ts` against clean, prose-only, count-mismatch, incomplete-document, foreign-space, and legacy `local-fleet` outputs plus hostile-parent environment checks.
  THEN:  `isCleanVectors` and `pollCleanVectors` advance ONLY on exit 0 with both anchored `vectors: <P> of <P> passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) — <D> of <D> documents embedded in that space, none in any other` (with `<D> >= 1` and matching numerator/denominator) and zero `local-fleet` text; incomplete, foreign-space, prose, and legacy `local-fleet` outputs are rejected; and the `migrate vectors` poll environment leaves `DATABASE_URL`, `DATABASE_URL_OWNER`, and `PG*` absent while preserving all CLI pinning and approval refusals.

  TEST_TIER:             integration
  VERIFICATION_SERVICE:  Candidate bin/holo running this checkout's CLI under Bun in isolated run-owned HOME directories plus real pollCleanVectors/isCleanVectors controls
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/integration/migrate/known-answers.test.ts
  TEST_FUNCTION:         FIX-RH-03-LOCAL
  VERIFY:                PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FIX-RH-03-LOCAL"
  SCENARIO_SUMMARY:      Affected callers (`known-answers.test.ts`, `delta-time.test.ts`) -> `FIX-RH-03-LOCAL` vector-readiness and env-scrubbing checks -> accept only clean destination-only `made by:` output without `DATABASE_URL` and reject incomplete/foreign-space/local-fleet output.

AC-3: Keep loader modules free of local-fleet and Postgres imports while preserving pinned CLI launch guards
  GIVEN: The workspace source tree under `packages/platform/src/migrate/load` beside the positive-control directory `packages/platform/src/etl`.
  WHEN:  `LOAD-EMBED-NO-FLEET-IMPORT` runs real ripgrep across `packages/platform/src/migrate/load` and `packages/platform/src/etl`, and `FIX-RH-05-LOCAL pinned launch` invokes candidate `bin/holo` under a poisoned parent environment.
  THEN:  Ripgrep finds 0 matches for `inference/(embed|resolve-model|telemetry)` under `packages/platform/src/migrate/load` and at least 1 match under `packages/platform/src/etl`, `reembed.ts` contains zero `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL` references, and candidate CLI pinning blocks every poisoned override (`BUN_BIN`, `HOLO_CLI`, `HOLO_PRIMARY_ROOT`, `HOLO_REPO_ROOT`, `HOLO_MIGRATIONS_DIR`, `PG*`).

  TEST_TIER:             integration
  VERIFICATION_SERVICE:  Real ripgrep over the repository tree plus candidate bin/holo under Bun in isolated temp HOME
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/integration/migrate/load-reembed.test.ts
  TEST_FUNCTION:         LOAD-EMBED-NO-FLEET-IMPORT
  VERIFY:                PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"
  SCENARIO_SUMMARY:      Real repository source tree and candidate `bin/holo` -> `LOAD-EMBED-NO-FLEET-IMPORT` ripgrep + control and `FIX-RH-05-LOCAL pinned launch` -> zero fleet/Postgres imports in `reembed.ts`, positive control match in `etl`, and intact CLI pinning.

Each AC's complete scenario lives once, in the REQUIREMENT-CONTRACT block at the end of this file.

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

- TC-1: Local D1 integration test proves readEmbeddingProvenance + verifyRemoteVectors + vectorsReportJson return exit 0 with exact `made by:` line on clean 40-doc state and exit 1 on all bounded negative controls (0 jobs, partial/pending/failed jobs, foreign space, NULL space, non-null last_error, superseded revision, missing namespace, 0 documents) with DATABASE_URL unset and PGHOST=192.0.2.1.
- TC-2: Unit tests for vectorReport, verifyRemoteVectors, vectorsReportJson and emitVectorsReport prove settled:false still refuses equal IDs with reason `index_unsettled` and UNSETTLED_RECHECK, clean settled reports format 1,886 documents with commas (`1,886 of 1,886`), and neither human nor JSON format emits `local-fleet`, `embedding window:`, or `local_fleet_*`.
- TC-3: Unit tests for resolveVectorsTarget confirm `--config` private-stack and HOLO_MIGRATE_EXPECTED_TARGET guards remain closed and single-read after removing local-fleet dependencies.
- TC-4: Unit tests in migrate-vectors-local-fleet.test.ts prove deterministic vectorVerdict precedence (`index_unsettled` > `missing_vectors` > `extra_vectors` > `embedding_space_mismatch` > `embedding_jobs_incomplete` > `missing_namespace`), comma-formatted `1,886 of 1,886` output, and static absence of postgres/resolveDatabaseUrl/inference_telemetry/DATABASE_URL in reembed.ts.
- TC-5: delta-time.test.ts FIX-RH-03-LOCAL proves isCleanVectors/pollCleanVectors accept destination-only `made by:` output, reject incomplete/foreign-space/local-fleet output, and scrub DATABASE_URL, DATABASE_URL_OWNER and PG* from the migrate vectors poll environment.
- TC-6: known-answers.test.ts preserves FIX-RH-05-LOCAL pinned launch under poisoned BUN_BIN, HOLO_CLI, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR and PG* overrides.
- TC-7: load-reembed.test.ts preserves FIX-RH-05-LOCAL pinned launch under poisoned BUN_BIN, HOLO_CLI, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR and PG* overrides.

--------------------------------------------------------------------------------
VERIFICATION HOSTS (where each check runs)
--------------------------------------------------------------------------------

- PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL": portable (uses local wrangler d1 --local and candidate bin/holo; no Cloudflare token and no Postgres); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-1 / TC-1
- PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FIX-RH-03-LOCAL" and delta-time.test.ts -t "FIX-RH-03-LOCAL": portable (local CLI refusals and pollCleanVectors controls; no Cloudflare token and no Postgres); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-2 / TC-5
- PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT" and FIX-RH-05-LOCAL pinned launch in load-reembed.test.ts and known-answers.test.ts: portable (local ripgrep and local bin/holo under isolated temp HOME); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-3 / TC-6 / TC-7
- pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: TC-2 / TC-3 / TC-4 / runtime_commands.test
- pnpm typecheck, pnpm -C packages/platform run typecheck, pnpm fallow:boundaries, and pnpm biome check on the 8 write_allowed files: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: runtime_commands.typecheck / runtime_commands.lint / always
- PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FLOW-MIGR01-vectors-remote-before-switch": CLOUDFLARE_API_TOKEN and ephemeral private Cloudflare D1, R2, Vectorize, and Workers AI stack (no Postgres); runs on integration-replay-host-with-cloudflare-token; stage: post-integration; enforced by: IO-FLOW-MIGR01-vectors-remote-before-switch
- env -u DATABASE_URL ./bin/holo migrate vectors --env rehearsal: CLOUDFLARE_API_TOKEN from Doppler holocron/dev and rehearsed holocron-archive-rehearsal stack after gate steps 11-18; runs on operator-shell; stage: gate step 19; enforced by: GS-19

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/load/reembed.ts (MODIFY)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/src/migrate/load/rebuild-index.ts (MODIFY)
- packages/platform/tests/unit/migrate-vector-settle.test.ts (MODIFY)
- packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (MODIFY)
- packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY)
- packages/platform/tests/integration/migrate/delta-time.test.ts (MODIFY)
- packages/platform/tests/integration/migrate/known-answers.test.ts (MODIFY)

writeProhibited:
- .spec/state.json — Outcome state is owned by the runner and outcome-state CLI.
- .spec/outcomes/oc-move-known-worked/human-flows.json — Locked flow manifest is updated via planner x-proof-files, never edited by implementer.
- packages/archive/** — Archive D1 schema and Workers AI embedding worker already stamp embedding_jobs.embedding_space_id = 'cf-bge-large-en-v1.5' and need no change.
- packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts — Standing 39-case static pin and evidence-path guard must remain untouched and pass as-is.
- packages/platform/src/inference/** — Local inference/telemetry modules are never imported or changed by migration vector verification.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Follow red-green TDD: update/write the failing tests first against the destination-only provenance contract, observe RED before editing `reembed.ts`/`migrate.ts`/`rebuild-index.ts`, then implement to GREEN.
- Keep `packages/platform/src/migrate/load/reembed.ts` free of any import from `packages/archive/src/**` (read archive constants as data via `readEmbeddingSpace`) so `pnpm fallow:boundaries` exits 0.
- Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` and keep all 39 cases green; never weaken `cliEnv`, `hostedEnv`, or `runHolo` pinning.
- Run `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm fallow:boundaries`, and `pnpm biome check` on all 8 touched files before claiming done; also confirm zero new errors in the 8 touched files under `pnpm -C packages/platform run typecheck:all`.
- Keep all hosted Cloudflare replay assertions inside `FLOW-MIGR01-vectors-remote-before-switch` / `FLOW-MIGR01-parity-searches` / `MOVE-008` updated for destination-only `made by:` output and unset `DATABASE_URL`, while running only offline local/unit selectors during per-task verification.

Ask First:
- Changing any D1 table or migration under `packages/archive/migrations/` (not needed: `documents.revision`, `embedding_jobs.embedding_space_id`, `embedding_jobs.last_error`, and `embedding_state` already exist in migrations 0001 and 0003).
- Changing the exact gate step 19 human strings `vectors: P of P passages, missing 0, extra 0` or `made by: cf-bge-large-en-v1.5 (Workers AI) — <embedded> of <total> documents embedded in that space, none in any other`.
- Changing any exit-code contract (`0` complete, `1` checked and incomplete, `2` refused/malformed, `4` could not check).

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/load/reembed.ts (MODIFY): Removes `postgres`, `resolveDatabaseUrl`, `LOCAL_FLEET_LINE`, `LOCAL_FLEET_EMBED_ROLE`, `embeddingWindowStart`, `countLocalFleetEmbeddingCalls`, `localFleetFigure`, and `databaseUrl`; adds destination-D1 `readEmbeddingProvenance(api, databaseId, space)` and `formatMadeByLine(spaceId, provenance)`; updates `VectorVerdictReason`, `VectorVerdictInput`, `VectorVerdict`, `VectorObservation`, `VectorReportFacts`, `RemoteVectorEvidence`, `CompletenessOptions`, `CompletenessReport`, `vectorVerdict`, `vectorReport`, `verifyRemoteVectors`, and `verifyVectorCompleteness` to judge completeness solely from destination D1 + Vectorize.
- packages/platform/src/cli/commands/migrate.ts (MODIFY): Updates `vectorsReportJson` to serialize destination provenance fields (`documents`, `embedded_documents`, `incomplete_jobs`, `other_space_documents`, `other_space_jobs`, `other_spaces`, `unattributed_complete_jobs`, `jobs_by_space`, `made_by`) with zero `local_fleet_*` keys, updates `runVectors` doc comment, and removes `local_fleet_embedding_calls` from `runReembed`.
- packages/platform/src/migrate/load/rebuild-index.ts (MODIFY): Drops `databaseUrl` from `RebuildOptions` and `verifyVectorCompleteness` call and drops `localFleetEmbeddingCalls` from `RebuildReport` while preserving `rebuildIntoNewIndex`'s exact ID-equality `exitCode` (`missing.length === 0 && extra.length === 0`) and withdrawn status.
- packages/platform/tests/unit/migrate-vector-settle.test.ts (MODIFY): Updates unit fixtures/assertions from `localFleetEmbeddingCalls` / `embeddingWindowStart` to destination provenance (`made by: cf-bge-large-en-v1.5 (Workers AI) — ...`, 1,886 comma formatting, foreign/null space, incomplete jobs, missing namespace, 0 documents, zero `local-fleet`/`local_fleet_*`) while preserving settle, single-emission, account-bound Vectorize, `--config`, artifact-path, and Worker-export tests.
- packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (MODIFY): Replaces retired local-fleet/window unit cases with exhaustive `vectorVerdict` failure-precedence and `formatMadeByLine` unit tests plus a static assertion that `reembed.ts` has no `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL` reference.
- packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY): Replaces `FIX-RH-02-LOCAL` Postgres telemetry test with real local-D1 destination provenance tests (happy path + all bounded negative controls with `DATABASE_URL` unset and `PGHOST=192.0.2.1`), updates `FLOW-MIGR01-vectors-remote-before-switch` and `LOAD-005-REPORT-WINDOW` to drop `telemetryWorld`/`DATABASE_URL` and assert `made by:` with zero `local-fleet` output, and preserves `LOAD-EMBED-NO-FLEET-IMPORT`, rank/config checks, and `FIX-RH-05-LOCAL pinned launch`.
- packages/platform/tests/integration/migrate/delta-time.test.ts (MODIFY): Updates `isCleanVectors`, `pollCleanVectors`, and `FIX-RH-03-LOCAL` to require the anchored `made by: cf-bge-large-en-v1.5 (Workers AI) — <D> of <D> documents embedded in that space, none in any other` line with zero `local-fleet` text and to scrub `DATABASE_URL`/`DATABASE_URL_OWNER`/`PG*` from the `migrate vectors` poll environment.
- packages/platform/tests/integration/migrate/known-answers.test.ts (MODIFY): Updates `isCleanVectors`, `pollCleanVectors`, and `FIX-RH-03-LOCAL` to require the anchored `made by: cf-bge-large-en-v1.5 (Workers AI) — <D> of <D> documents embedded in that space, none in any other` line with zero `local-fleet` text and removes `DATABASE_URL` from the `migrate vectors` call while preserving `FIX-RH-05-LOCAL pinned launch`.

--------------------------------------------------------------------------------
READING LIST
--------------------------------------------------------------------------------

1. packages/platform/src/migrate/load/reembed.ts [PRIMARY PATTERN]
   - Lines: 80-165,400-470,1115-1540
   - Focus: Existing `verifyVectorCompleteness`, `verifyRemoteVectors`, `vectorReport`, `vectorVerdict`, `readNamespace`, `waitForVectorizeSettled`, and the `localFleetFigure`/`postgres` code to replace with destination-D1 `readEmbeddingProvenance`.
2. packages/platform/src/cli/commands/migrate.ts
   - Lines: 940-1075,1215-1248
   - Focus: `vectorsReportJson`, `emitVectorsReport`, `runVectors`, `resolveVectorsTarget` guards, and `runReembed` caller of `rebuildIntoNewIndex`.
3. packages/archive/migrations/0003_embedding_and_research.sql
   - Lines: 18-47
   - Focus: Exact destination D1 columns `embedding_jobs.embedding_space_id`, `embedding_jobs.last_error`, `documents.revision`, and `embedding_state` (`vector_namespace`), alongside camelCase `documentId`/`documentRevision` from `0001_door_v1.sql`.
4. packages/archive/src/embedding/worker.ts
   - Lines: 316-444
   - Focus: How `closeComplete` stamps `status = 'complete'`, `embedding_space_id = COALESCE(embedding_space_id, EMBEDDING_SPACE_ID)` and `last_error` (`NULL` vs `DOCUMENT_MISSING` / `SUPERSEDED_BY_REVISION`).
5. AGENTS.md
   - Lines: 1-120
   - Focus: Project coding standards, package boundaries, network continuity, and secret-handling rules.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Editing `packages/archive` D1 migrations, Workers AI embedding worker, or MCP door tools.
- Running live Cloudflare stacks, fetching Doppler credentials, connecting over SSH to `holocron`, or taking production snapshots during task implementation or review.
- Fixing unrelated legacy baseline proof findings for `FLOW-MIGR01-inventory-before-move`, `FLOW-MIGR01-counts-side-by-side`, or `FLOW-MIGR01-share-links-carried`.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- `reembed.ts` contains zero `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL` references and imports nothing from `packages/archive/src/**` (`pnpm fallow:boundaries` exits 0).
- Exact gate step 19 human lines (`vectors: P of P passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) — <formatted embedded> of <formatted total> documents embedded in that space, none in any other`) and JSON provenance fields come from the single `vectorReport` constructor, with zero `local-fleet`, `embedding window:`, or `local_fleet_*` output.
- Provenance query in `readEmbeddingProvenance` verifies current-revision document coverage (`documents.id = embedding_jobs.documentId AND documents.revision = embedding_jobs.documentRevision AND status = 'complete' AND embedding_space_id = space.spaceId AND last_error IS NULL`), flags any non-complete job, any foreign `embedding_space_id`, any NULL/blank `embedding_space_id` on a complete job, missing `vector_namespace`, or empty 0-document archive as `complete: false` / exit 1.
- Real ID equality (`missing`/`extra` sorted arrays), required `VectorObservation.settled` gating (`index_unsettled` precedence and `UNSETTLED_RECHECK`), account-bound Vectorize reads (`vectorizeReadPlan`/`vectorizeReadEnv`), `--env`/`--config`/`HOLO_MIGRATE_EXPECTED_TARGET` guards, and `rebuildIntoNewIndex`'s ID-equality exit code remain intact.
- All offline unit and local-D1/CLI integration checks (`migrate-vector-settle.test.ts`, `migrate-vectors-local-fleet.test.ts`, `migrate-flow-evidence-paths.test.ts`, `load-reembed.test.ts` `FIX-RH-02-LOCAL`/`LOAD-EMBED-NO-FLEET-IMPORT`/`FIX-RH-05-LOCAL pinned launch`, `known-answers.test.ts` `FIX-RH-03-LOCAL`/`FIX-RH-05-LOCAL pinned launch`, `delta-time.test.ts` `FIX-RH-03-LOCAL`), `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, and `pnpm biome check` pass with zero stubs or fake passes.

Should verify:
- `formatCount` formats 1,886 as `1,886` in `made by:` while `vectors:` keeps unformatted integers (`11895 of 11895 passages, missing 0, extra 0`) per gate step 19.
- `isCleanVectors` in both `known-answers.test.ts` and `delta-time.test.ts` rejects mismatched document counts (`3 of 4`), `0 of 0`, foreign spaces, and stray `local-fleet` lines using a single backreferenced regex plus negative check.
- `FLOW-MIGR01-vectors-remote-before-switch` and `LOAD-005-REPORT-WINDOW` in `load-reembed.test.ts` no longer import or spin up Postgres `telemetryWorld` and leave `DATABASE_URL` unset when invoking `bin/holo migrate vectors`.
- No unused imports or helpers remain (such as `bindFixtureDatabase` if no longer referenced in `delta-time.test.ts`, or `postgres` in `load-reembed.test.ts`).
- Zero new type errors appear in the 8 touched files under `pnpm -C packages/platform run typecheck:all`.

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS AND EVIDENCE GATES
--------------------------------------------------------------------------------

The TDD flow and the evidence gates are the same for every task: follow docs/kanban/TASK-TEMPLATE.md § AGENT INSTRUCTIONS and § EVIDENCE GATES in the Brain checkout.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** None
- Already landed, needed and on the trunk: LOAD-005, FIX-RH-02, FIX-RH-05

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/load/reembed.ts (MODIFY)",
      "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
      "packages/platform/src/migrate/load/rebuild-index.ts (MODIFY)",
      "packages/platform/tests/unit/migrate-vector-settle.test.ts (MODIFY)",
      "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (MODIFY)",
      "packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY)",
      "packages/platform/tests/integration/migrate/delta-time.test.ts (MODIFY)",
      "packages/platform/tests/integration/migrate/known-answers.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      ".spec/state.json (Outcome state is owned by the runner and outcome-state CLI.)",
      ".spec/outcomes/oc-move-known-worked/human-flows.json (Locked flow manifest is updated via planner x-proof-files, never edited by implementer.)",
      "packages/archive/** (Archive D1 schema and Workers AI embedding worker already stamp embedding_jobs.embedding_space_id = 'cf-bge-large-en-v1.5' and need no change.)",
      "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (Standing 39-case static pin and evidence-path guard must remain untouched and pass as-is.)",
      "packages/platform/src/inference/** (Local inference/telemetry modules are never imported or changed by migration vector verification.)"
    ]
  },
  "integration_obligations": [
    {
      "available_after": [
        "MOVE-014"
      ],
      "build_identity": {
        "kind": "interpreted-source"
      },
      "completion_rule": "The destination-only remote vectors flow is integrated when post-integration replay runs FLOW-MIGR01-vectors-remote-before-switch on a private Cloudflare stack and ./bin/holo migrate vectors --env rehearsal with DATABASE_URL unset prints `vectors: P of P passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 <embedded> of <total> documents embedded in that space, none in any other`, with zero `local-fleet` output and exit 0.",
      "flow_ref": "FLOW-MIGR01-vectors-remote-before-switch",
      "id": "IO-FLOW-MIGR01-vectors-remote-before-switch",
      "mandatory": true,
      "owner_bindings": [
        {
          "gate_ref": "gate-move-014-vectors-remote",
          "owner_task_id": "MOVE-014"
        }
      ],
      "owner_task_id": "MOVE-014",
      "phase": "post-integration",
      "recheck_on": [],
      "recheck_paths": [
        "packages/platform/src/migrate/load/reembed.ts",
        "packages/platform/src/cli/commands/migrate.ts",
        "packages/platform/src/migrate/load/rebuild-index.ts",
        "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
        "packages/platform/tests/integration/migrate/load-reembed.test.ts",
        "packages/platform/tests/integration/migrate/delta-time.test.ts",
        "packages/platform/tests/integration/migrate/known-answers.test.ts",
        "packages/archive/wrangler.jsonc",
        "packages/archive/scripts/check-deploy-migrations.mjs",
        "packages/platform/src/migrate/load/cf-api.ts",
        "packages/platform/src/migrate/load/reset.ts",
        "packages/platform/tests/integration/migrate/harness/private-stack.ts",
        "packages/platform/tests/integration/migrate/load-foundation.test.ts",
        "packages/platform/src/migrate/load/d1-import.ts",
        "packages/platform/src/migrate/stage-list.ts",
        "packages/platform/tests/integration/migrate/load-d1-import.test.ts",
        "packages/platform/src/migrate/load/r2-upload.ts",
        "packages/platform/tests/integration/migrate/load-r2-upload.test.ts",
        "packages/platform/src/migrate/export.ts",
        "packages/platform/src/migrate/transform.ts",
        "packages/platform/src/migrate/rehearse.ts",
        "packages/platform/tests/integration/migrate/export.test.ts",
        "packages/platform/src/migrate/bundle.ts",
        "packages/platform/src/migrate/stages.ts",
        "packages/platform/src/migrate/destination.ts",
        "packages/platform/tests/integration/migrate/copy-contract.test.ts",
        "bin/holo",
        "packages/archive/src/embedding/space.ts",
        "packages/archive/src/embedding/worker.ts",
        "packages/archive/migrations/0001_door_v1.sql",
        "packages/archive/migrations/0003_embedding_and_research.sql",
        "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts"
      ],
      "required_by": [],
      "requirements": [],
      "verification_gates": [
        {
          "command": "./bin/holo migrate vectors --env rehearsal",
          "evidence_artifacts": [
            "bin/holo",
            "packages/platform/src/cli/commands/migrate.ts",
            "packages/platform/src/migrate/load/reembed.ts"
          ],
          "expected": [
            "stdout prints `vectors: <P> of <P> passages, missing 0, extra 0` matching the archive passage count",
            "stdout prints `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 <D> of <D> documents embedded in that space, none in any other` matching the formatted document count",
            "stdout contains no `local-fleet` line and no `embedding window:` line and process exits 0"
          ],
          "id": "gate-move-014-vectors-remote",
          "kind": "runtime_command",
          "observation_source": "Candidate ./bin/holo CLI reading only Cloudflare D1 (holocron-archive-rehearsal) and Vectorize (holocron-archive-passages-rehearsal) with DATABASE_URL unset, corroborated by serial replay of FLOW-MIGR01-vectors-remote-before-switch",
          "owner_task_id": "MOVE-014",
          "phase": "post-integration",
          "positive_example": "With DATABASE_URL unset on a rehearsed archive whose embedding jobs are all complete in cf-bge-large-en-v1.5, `./bin/holo migrate vectors --env rehearsal` prints `vectors: 11895 of 11895 passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 1,886 of 1,886 documents embedded in that space, none in any other`, prints no `local-fleet` line, and exits 0.",
          "setup": [
            "Unset DATABASE_URL in the operator shell so no local Postgres database is named and export CLOUDFLARE_API_TOKEN from Doppler holocron/dev.",
            "Complete rehearsal copy and wait until every embedding_jobs row in holocron-archive-rehearsal is complete in cf-bge-large-en-v1.5 (gate steps 11-18), or run serial replay of FLOW-MIGR01-vectors-remote-before-switch in packages/platform/tests/integration/migrate/load-reembed.test.ts against a private Cloudflare stack."
          ]
        }
      ]
    }
  ],
  "requirements": [
    {
      "description": "GIVEN a run-owned local D1 migrated with archive migrations 0001-0003 and loaded with the 40-document corpus via importExport and enqueueEmbeddingBackfill with DATABASE_URL unset and PGHOST=192.0.2.1 WHEN readEmbeddingProvenance reads destination D1 across unqueued, pending, partially complete, fully complete cf-bge-large-en-v1.5, foreign-space, NULL-space, error/superseded-revision, missing-namespace, and 0-document states feeding verifyRemoteVectors, vectorsReportJson, and emitVectorsReport, while candidate bin/holo migrate vectors enforces --env/--config/HOLO_MIGRATE_EXPECTED_TARGET guards THEN only the settled, exact-ID, namespace-present state where all 40 documents have complete current-revision cf-bge-large-en-v1.5 jobs with null last_error and zero foreign/unattributed jobs returns complete: true, exitCode: 0, reason: null, and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 40 of 40 documents embedded in that space, none in any other` with zero local-fleet or local_fleet_* output; every negative control returns complete: false and exitCode: 1 with its exact reason token.",
      "flow_ref": null,
      "given": "A run-owned local D1 migrated with archive migrations 0001-0003 and loaded with the 40-document corpus via `importExport` and `enqueueEmbeddingBackfill`, running with `DATABASE_URL` unset and `PGHOST=192.0.2.1` so no local Postgres can be reached.",
      "id": "AC-1",
      "maps_to_ac": null,
      "name": "Verify destination-only vector completeness and remote embedding provenance from real local D1 without Postgres",
      "positive_example": "With all 40 local-D1 documents holding complete current-revision jobs in `cf-bge-large-en-v1.5`, null `last_error`, `vector_namespace` set, matching settled passage IDs, and `DATABASE_URL` unset, `verifyRemoteVectors` returns `complete: true`, `exitCode: 0`, `reason: null`, and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 40 of 40 documents embedded in that space, none in any other` with zero `local-fleet` lines or `local_fleet_*` JSON keys.",
      "primary": true,
      "proof": {
        "file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
        "kind": "test",
        "name": "FIX-RH-02-LOCAL"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FIX-RH-02-LOCAL\""
          ],
          "range": "Real local D1 schema and SQL provenance evaluation plus real candidate bin/holo CLI guards without any Postgres database or Cloudflare credentials"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Run readEmbeddingProvenance and verifyRemoteVectors before backfill (0 jobs), after enqueueEmbeddingBackfill (40 pending), at 39 of 40 complete, and after all 40 jobs are complete in cf-bge-large-en-v1.5 with embedding_state.vector_namespace set.",
                "Mutate real local D1 rows one negative control at a time: foreign embedding_space_id 'openai-text-embedding-3-small', NULL embedding_space_id on a complete job, non-null last_error / bumped documents.revision, missing vector_namespace, and 0-document archive.",
                "Run candidate bin/holo migrate vectors CLI refusal and --config/HOLO_MIGRATE_EXPECTED_TARGET checks with DATABASE_URL unset."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No `local-fleet` line, no `embedding window:` line, and no `local_fleet_*` JSON key appears in any report.",
                "No Postgres connection attempt or `DATABASE_URL` error occurs when `DATABASE_URL` is empty or unset.",
                "No negative control prints `none in any other` when a foreign or unattributed space exists, and none exits 0."
              ],
              "must_observe": [
                "Clean 40-document state returns `complete: true`, `exitCode: 0`, `reason: null`, `documents: 40`, `embeddedDocuments: 40`, `otherSpaceJobs: 0`, and line `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 40 of 40 documents embedded in that space, none in any other`.",
                "Before backfill (0 jobs), pending (40 pending), partial (39 of 40 complete), non-null `last_error`, bumped revision, and 0-document archive each return `complete: false`, `exitCode: 1`, and `reason: \"embedding_jobs_incomplete\"`.",
                "Foreign space `'openai-text-embedding-3-small'` and NULL `embedding_space_id` on a complete job each return `complete: false`, `exitCode: 1`, and `reason: \"embedding_space_mismatch\"` naming the unexpected space.",
                "Missing `vector_namespace` returns `complete: false`, `exitCode: 1`, and `reason: \"missing_namespace\"`, and `--config` target-mismatch checks still exit 2."
              ]
            },
            "start_state": {
              "description": "A run-owned local D1 with archive migrations 0001-0003 applied via pinned wrangler, 40 documents and their passages imported through importExport, DATABASE_URL unset, and PGHOST set to 192.0.2.1.",
              "seed_method": "cli"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout"
          ],
          "required_capture": true
        },
        "given": "A run-owned local D1 migrated with archive migrations 0001-0003 and loaded with the 40-document corpus via importExport and enqueueEmbeddingBackfill, running with DATABASE_URL unset and PGHOST=192.0.2.1.",
        "id": "MOVE-014/AC-1",
        "negative_control": {
          "would_fail_if": [
            "Omit the `embedding_space_id = ?` or `last_error IS NULL` filter in `readEmbeddingProvenance`: the foreign-space or error-job control would falsely return `complete: true` and fail.",
            "Hardcode `complete: true` or omit the `documents > 0` / `namespace !== null` check: the 0-document or missing-namespace control fails.",
            "Leave `localFleetFigure` or `DATABASE_URL` lookup wired in `reembed.ts`: running with `DATABASE_URL` unset and `PGHOST=192.0.2.1` throws instead of returning destination provenance."
          ]
        },
        "primary": true,
        "test_tier": "integration",
        "then": "Clean state exits 0 with `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 40 of 40 documents embedded in that space, none in any other` and no local-fleet output; every negative control exits 1 with its exact reason token and never touches Postgres.",
        "tier": "visible",
        "verification_service": "Real local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003) loaded via importExport and enqueueEmbeddingBackfill, plus real candidate bin/holo CLI under Bun with DATABASE_URL unset and PGHOST=192.0.2.1",
        "when": "readEmbeddingProvenance reads destination D1 across unqueued, pending, partial, clean cf-bge-large-en-v1.5, foreign-space, NULL-space, error/superseded-revision, missing-namespace, and 0-document states feeding verifyRemoteVectors and vectorsReportJson, while candidate bin/holo migrate vectors checks --env/--config guards."
      },
      "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
      "test_function": "FIX-RH-02-LOCAL",
      "test_tier": "integration",
      "then": "Only the settled, exact-ID, namespace-present state where all 40 documents have complete current-revision `cf-bge-large-en-v1.5` jobs with null `last_error` and zero foreign/unattributed jobs returns `complete: true`, `exitCode: 0`, `reason: null`, and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 40 of 40 documents embedded in that space, none in any other` with zero `local-fleet`, `embedding window:`, or `local_fleet_*` output; every negative control returns `complete: false` and `exitCode: 1` with its exact reason token and never prints `none in any other` when foreign or unattributed spaces exist.",
      "type": "acceptance_criterion",
      "verification_service": "Real local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003) loaded via importExport and enqueueEmbeddingBackfill, plus real candidate bin/holo CLI under Bun with DATABASE_URL unset and PGHOST=192.0.2.1",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FIX-RH-02-LOCAL\"",
      "when": "`readEmbeddingProvenance` reads destination D1 across unqueued, pending, partially complete, fully complete `cf-bge-large-en-v1.5`, foreign-space (`openai-text-embedding-3-small`), NULL-space, error/superseded-revision, missing-namespace, and 0-document states, feeding `verifyRemoteVectors`, `vectorsReportJson`, and `emitVectorsReport`, while the candidate `bin/holo migrate vectors` CLI enforces `--env`/`--config`/`HOLO_MIGRATE_EXPECTED_TARGET` guards."
    },
    {
      "description": "GIVEN known-answers.test.ts and delta-time.test.ts whose isCleanVectors/pollCleanVectors helpers gate rehearsal readiness on holo migrate vectors output WHEN FIX-RH-03-LOCAL runs against clean, prose, count-mismatch, incomplete-document, foreign-space, and legacy local-fleet outputs plus hostile-parent environment checks THEN isCleanVectors/pollCleanVectors accept only exit 0 with anchored `vectors: P of P passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 D of D documents embedded in that space, none in any other` (D >= 1) and zero `local-fleet` text, reject all broken controls, and keep DATABASE_URL, DATABASE_URL_OWNER and PG* absent from the migrate vectors poll env.",
      "flow_ref": null,
      "given": "The candidate `known-answers.test.ts` and `delta-time.test.ts` callers whose `isCleanVectors` / `pollCleanVectors` helpers gate rehearsal readiness on `holo migrate vectors --env rehearsal` output and launch `bin/holo` under isolated homes.",
      "id": "AC-2",
      "maps_to_ac": null,
      "name": "Update affected migration callers to validate destination-only `made by:` provenance without `DATABASE_URL`",
      "positive_example": "All `FIX-RH-03-LOCAL` cases pass: `isCleanVectors` returns `true` for exit 0 with `vectors: 13 of 13 passages, missing 0, extra 0` + `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 4 of 4 documents embedded in that space, none in any other`, returns `false` for `3 of 4`, foreign space, prose, or `local-fleet` lines, and CLI refusals/pinning stay green.",
      "primary": false,
      "proof": {
        "file": "packages/platform/tests/integration/migrate/known-answers.test.ts",
        "kind": "test",
        "name": "FIX-RH-03-LOCAL"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FIX-RH-03-LOCAL\"",
            "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/delta-time.test.ts -t \"FIX-RH-03-LOCAL\""
          ],
          "range": "Real candidate bin/holo refusal/pinning executions and real pollCleanVectors/isCleanVectors state machine across positive and negative answers"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FIX-RH-03-LOCAL\"`.",
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/delta-time.test.ts -t \"FIX-RH-03-LOCAL\"`."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No `local-fleet embedding calls: 0` requirement remains in `isCleanVectors`, and no `DATABASE_URL` binding is passed to `holo migrate vectors`.",
                "No pinned CLI launch exits 127 or reads an approval record outside the isolated run-owned home."
              ],
              "must_observe": [
                "Every `FIX-RH-03-LOCAL` case in `known-answers.test.ts` (10 cases) and `delta-time.test.ts` (9 cases) passes with 0 failed.",
                "`isCleanVectors` returns `true` for exit 0 with `vectors: 13 of 13 passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 4 of 4 documents embedded in that space, none in any other`.",
                "`isCleanVectors` returns `false` for `3 of 4 documents embedded`, foreign space output, `0 of 0`, prose-only output, or any output containing `local-fleet`.",
                "The vectors poll environment in `delta-time.test.ts` has `DATABASE_URL`, `DATABASE_URL_OWNER`, and all `PG*` keys undefined even under a hostile parent."
              ]
            },
            "start_state": {
              "description": "Isolated run-owned HOME directories (approved and empty) and hostile parent env carrying poisoned HOLO_CLI, BUN_BIN, DATABASE_URL, and PGHOST=192.0.2.1.",
              "seed_method": "cli"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout"
          ],
          "required_capture": true
        },
        "given": "known-answers.test.ts and delta-time.test.ts with isolated run-owned HOME directories and hostile parent env variables.",
        "id": "MOVE-014/AC-2",
        "negative_control": {
          "would_fail_if": [
            "Leave `VECTORS_FLEET_CLEAN = /^local-fleet embedding calls: 0$/m` unchanged: clean destination-only `made by:` output fails `isCleanVectors`.",
            "Omit the backreferenced document-count or no-local-fleet guard in `isCleanVectors`: the `3 of 4` or stray `local-fleet` control falsely passes.",
            "Keep `bindFixtureDatabase` passing `DATABASE_URL` into the `migrate vectors` poll env: the vectors-poll env-scrubbing assertion fails."
          ]
        },
        "primary": false,
        "test_tier": "integration",
        "then": "Only exit 0 carrying both anchored `vectors: 13 of 13 passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 4 of 4 documents embedded in that space, none in any other` with zero `local-fleet` text is accepted; incomplete, wrong-space, prose, and local-fleet answers are rejected; and DATABASE_URL/DATABASE_URL_OWNER/PG* stay absent from the vectors poll env.",
        "tier": "visible",
        "verification_service": "Candidate bin/holo running this checkout's CLI under Bun in isolated run-owned HOME directories plus real pollCleanVectors/isCleanVectors controls",
        "when": "FIX-RH-03-LOCAL runs the candidate CLI refusal/pinning checks and pollCleanVectors/isCleanVectors acceptance and rejection controls."
      },
      "test_file": "packages/platform/tests/integration/migrate/known-answers.test.ts",
      "test_function": "FIX-RH-03-LOCAL",
      "test_tier": "integration",
      "then": "`isCleanVectors` and `pollCleanVectors` advance ONLY on exit 0 with both anchored `vectors: <P> of <P> passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 <D> of <D> documents embedded in that space, none in any other` (with `<D> >= 1` and matching numerator/denominator) and zero `local-fleet` text; incomplete, foreign-space, prose, and legacy `local-fleet` outputs are rejected; and the `migrate vectors` poll environment leaves `DATABASE_URL`, `DATABASE_URL_OWNER`, and `PG*` absent while preserving all CLI pinning and approval refusals.",
      "type": "acceptance_criterion",
      "verification_service": "Candidate bin/holo running this checkout's CLI under Bun in isolated run-owned HOME directories plus real pollCleanVectors/isCleanVectors controls",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FIX-RH-03-LOCAL\"",
      "when": "`FIX-RH-03-LOCAL` runs in `known-answers.test.ts` and `delta-time.test.ts` against clean, prose-only, count-mismatch, incomplete-document, foreign-space, and legacy `local-fleet` outputs plus hostile-parent environment checks."
    },
    {
      "description": "GIVEN packages/platform/src/migrate/load beside positive control packages/platform/src/etl WHEN LOAD-EMBED-NO-FLEET-IMPORT runs real ripgrep and FIX-RH-05-LOCAL pinned launch runs candidate bin/holo under poisoned parent env THEN ripgrep finds 0 lines matching inference/(embed|resolve-model|telemetry) under migrate/load and >= 1 line under etl, reembed.ts has 0 references to postgres/resolveDatabaseUrl/inference_telemetry/DATABASE_URL, and poisoned overrides are never invoked.",
      "flow_ref": null,
      "given": "The workspace source tree under `packages/platform/src/migrate/load` beside the positive-control directory `packages/platform/src/etl`.",
      "id": "AC-3",
      "maps_to_ac": null,
      "name": "Keep loader modules free of local-fleet and Postgres imports while preserving pinned CLI launch guards",
      "positive_example": "`rg` over `packages/platform/src/migrate/load` exits 1 with 0 lines for `inference/(embed|resolve-model|telemetry)`, `rg` over `packages/platform/src/etl` exits 0 with >= 1 control match, and `reembed.ts` has 0 lines matching `postgres|resolveDatabaseUrl|inference_telemetry|DATABASE_URL`.",
      "primary": false,
      "proof": {
        "file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
        "kind": "test",
        "name": "LOAD-EMBED-NO-FLEET-IMPORT"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"LOAD-EMBED-NO-FLEET-IMPORT\""
          ],
          "range": "Real ripgrep scan against the workspace source tree with a non-empty positive control directory"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"LOAD-EMBED-NO-FLEET-IMPORT\"`."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No import from `postgres`, `db/connection`, or `inference/telemetry` exists in `reembed.ts`.",
                "Control scan over `packages/platform/src/etl` never returns 0 empty matches."
              ],
              "must_observe": [
                "Ripgrep over `packages/platform/src/migrate/load` finds 0 matches for `inference/(embed|resolve-model|telemetry)`.",
                "Control ripgrep over `packages/platform/src/etl` finds at least 1 match so the pattern is proven non-vacuous.",
                "`packages/platform/src/migrate/load/reembed.ts` contains 0 references to `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL`."
              ]
            },
            "start_state": {
              "description": "Checked-out repository tree containing packages/platform/src/migrate/load/reembed.ts and packages/platform/src/etl.",
              "seed_method": "cli"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout"
          ],
          "required_capture": true
        },
        "given": "Repository tree containing packages/platform/src/migrate/load/reembed.ts and control directory packages/platform/src/etl.",
        "id": "MOVE-014/AC-3",
        "negative_control": {
          "would_fail_if": [
            "Leave `import postgres from 'postgres'` or `resolveDatabaseUrl` in `reembed.ts`: the no-Postgres check fails.",
            "Use a broken or empty ripgrep pattern: the positive control scan over `packages/platform/src/etl` finds 0 lines and fails."
          ]
        },
        "primary": false,
        "test_tier": "integration",
        "then": "Zero matches in packages/platform/src/migrate/load, >= 1 control match in packages/platform/src/etl, and zero postgres/resolveDatabaseUrl/inference_telemetry/DATABASE_URL matches in reembed.ts.",
        "tier": "visible",
        "verification_service": "Real ripgrep over the repository tree plus candidate bin/holo under Bun in isolated temp HOME",
        "when": "LOAD-EMBED-NO-FLEET-IMPORT searches migrate/load and etl with real ripgrep and verifies reembed.ts contains no Postgres or local-fleet telemetry dependency."
      },
      "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
      "test_function": "LOAD-EMBED-NO-FLEET-IMPORT",
      "test_tier": "integration",
      "then": "Ripgrep finds 0 matches for `inference/(embed|resolve-model|telemetry)` under `packages/platform/src/migrate/load` and at least 1 match under `packages/platform/src/etl`, `reembed.ts` contains zero `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL` references, and candidate CLI pinning blocks every poisoned override (`BUN_BIN`, `HOLO_CLI`, `HOLO_PRIMARY_ROOT`, `HOLO_REPO_ROOT`, `HOLO_MIGRATIONS_DIR`, `PG*`).",
      "type": "acceptance_criterion",
      "verification_service": "Real ripgrep over the repository tree plus candidate bin/holo under Bun in isolated temp HOME",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"LOAD-EMBED-NO-FLEET-IMPORT\"",
      "when": "`LOAD-EMBED-NO-FLEET-IMPORT` runs real ripgrep across `packages/platform/src/migrate/load` and `packages/platform/src/etl`, and `FIX-RH-05-LOCAL pinned launch` invokes candidate `bin/holo` under a poisoned parent environment."
    },
    {
      "description": "Local D1 integration test proves readEmbeddingProvenance + verifyRemoteVectors + vectorsReportJson return exit 0 with exact `made by:` line on clean 40-doc state and exit 1 on all bounded negative controls (0 jobs, partial/pending/failed jobs, foreign space, NULL space, non-null last_error, superseded revision, missing namespace, 0 documents) with DATABASE_URL unset and PGHOST=192.0.2.1.",
      "id": "TC-1",
      "maps_to_ac": "AC-1",
      "positive_example": "All 4 `FIX-RH-02-LOCAL` tests pass with clean 40-of-40 provenance, all negative controls exiting 1, rank preservation, and `--config` target refusals exiting 2.",
      "proof": {
        "file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
        "kind": "test",
        "name": "FIX-RH-02-LOCAL"
      },
      "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
      "test_function": "FIX-RH-02-LOCAL",
      "test_tier": "integration",
      "type": "test_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FIX-RH-02-LOCAL\""
    },
    {
      "description": "Unit tests for vectorReport, verifyRemoteVectors, vectorsReportJson and emitVectorsReport prove settled:false still refuses equal IDs with reason `index_unsettled` and UNSETTLED_RECHECK, clean settled reports format 1,886 documents with commas (`1,886 of 1,886`), and neither human nor JSON format emits `local-fleet`, `embedding window:`, or `local_fleet_*`.",
      "id": "TC-2",
      "maps_to_ac": "AC-1",
      "positive_example": "`vectorReport` settled case outputs `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 1,886 of 1,886 documents embedded in that space, none in any other`, `complete: true`, `exitCode: 0`, and unsettled/missing/extra/provenance-failure cases exit 1 with exact `reason`.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "kind": "test",
        "name": "vectorReport"
      },
      "test_file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
      "test_function": "vectorReport",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"vectorReport\""
    },
    {
      "description": "Unit tests for resolveVectorsTarget confirm `--config` private-stack and HOLO_MIGRATE_EXPECTED_TARGET guards remain closed and single-read after removing local-fleet dependencies.",
      "id": "TC-3",
      "maps_to_ac": "AC-1",
      "positive_example": "All 9 `resolveVectorsTarget` cases pass, admitting the run's exact 5 identities once and refusing foreign account, mismatched D1/bucket/index, shared stack reuse, or absent expected-target binding.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "kind": "test",
        "name": "resolveVectorsTarget"
      },
      "test_file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
      "test_function": "resolveVectorsTarget",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"resolveVectorsTarget\""
    },
    {
      "description": "Unit tests in migrate-vectors-local-fleet.test.ts prove deterministic vectorVerdict precedence (`index_unsettled` > `missing_vectors` > `extra_vectors` > `embedding_space_mismatch` > `embedding_jobs_incomplete` > `missing_namespace`), comma-formatted `1,886 of 1,886` output, and static absence of postgres/resolveDatabaseUrl/inference_telemetry/DATABASE_URL in reembed.ts.",
      "id": "TC-4",
      "maps_to_ac": "AC-1",
      "positive_example": "`vectorVerdict` returns `complete: true, exitCode: 0, reason: null` for clean settled provenance and exact `reason` tokens with `exitCode: 1` for every negative case.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
        "kind": "test",
        "name": "vectorVerdict"
      },
      "test_file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
      "test_function": "vectorVerdict",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"vectorVerdict\""
    },
    {
      "description": "delta-time.test.ts FIX-RH-03-LOCAL proves isCleanVectors/pollCleanVectors accept destination-only `made by:` output, reject incomplete/foreign-space/local-fleet output, and scrub DATABASE_URL, DATABASE_URL_OWNER and PG* from the migrate vectors poll environment.",
      "id": "TC-5",
      "maps_to_ac": "AC-2",
      "positive_example": "All 9 `FIX-RH-03-LOCAL` cases in `delta-time.test.ts` pass, accepting clean destination-only `made by:` output and verifying `DATABASE_URL`/`DATABASE_URL_OWNER`/`PG*` are undefined in the vectors poll env.",
      "proof": {
        "file": "packages/platform/tests/integration/migrate/delta-time.test.ts",
        "kind": "test",
        "name": "FIX-RH-03-LOCAL"
      },
      "test_file": "packages/platform/tests/integration/migrate/delta-time.test.ts",
      "test_function": "FIX-RH-03-LOCAL",
      "test_tier": "integration",
      "type": "test_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/delta-time.test.ts -t \"FIX-RH-03-LOCAL\""
    },
    {
      "description": "known-answers.test.ts preserves FIX-RH-05-LOCAL pinned launch under poisoned BUN_BIN, HOLO_CLI, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR and PG* overrides.",
      "id": "TC-6",
      "maps_to_ac": "AC-2",
      "positive_example": "`FIX-RH-05-LOCAL pinned launch` in `known-answers.test.ts` exits 0 with the poisoned interpreter marker never created.",
      "proof": {
        "file": "packages/platform/tests/integration/migrate/known-answers.test.ts",
        "kind": "test",
        "name": "FIX-RH-05-LOCAL pinned launch"
      },
      "test_file": "packages/platform/tests/integration/migrate/known-answers.test.ts",
      "test_function": "FIX-RH-05-LOCAL pinned launch",
      "test_tier": "integration",
      "type": "test_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FIX-RH-05-LOCAL pinned launch\""
    },
    {
      "description": "load-reembed.test.ts preserves FIX-RH-05-LOCAL pinned launch under poisoned BUN_BIN, HOLO_CLI, HOLO_PRIMARY_ROOT, HOLO_REPO_ROOT, HOLO_MIGRATIONS_DIR and PG* overrides.",
      "id": "TC-7",
      "maps_to_ac": "AC-3",
      "positive_example": "`FIX-RH-05-LOCAL pinned launch` in `load-reembed.test.ts` exits 0 with `--env production` exiting 2 and the poisoned interpreter marker never created.",
      "proof": {
        "file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
        "kind": "test",
        "name": "FIX-RH-05-LOCAL pinned launch"
      },
      "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
      "test_function": "FIX-RH-05-LOCAL pinned launch",
      "test_tier": "integration",
      "type": "test_criterion",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FIX-RH-05-LOCAL pinned launch\""
    }
  ],
  "supersedes": [
    "packages/platform/tests/unit/migrate-vector-settle.test.ts",
    "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
    "packages/platform/tests/integration/migrate/load-reembed.test.ts",
    "packages/platform/tests/integration/migrate/delta-time.test.ts",
    "packages/platform/tests/integration/migrate/known-answers.test.ts",
    "packages/platform/src/migrate/load/reembed.ts",
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/src/migrate/load/rebuild-index.ts",
    "packages/platform/tests/unit/migrate-vector-settle.test.ts",
    "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
    "packages/platform/tests/integration/migrate/load-reembed.test.ts",
    "packages/platform/tests/integration/migrate/delta-time.test.ts",
    "packages/platform/tests/integration/migrate/known-answers.test.ts"
  ],
  "task_id": "MOVE-014",
  "task_type": "FEATURE",
  "verification_policy": {
    "requires_red_evidence": true,
    "requires_seeded_evidence": true,
    "requires_tests": true
  },
  "version": "1"
}
-->

## Handoff

```json
{
  "task": "MOVE-014",
  "commit_sha": "5b8ec3b9edaa836d9479772b98aaf81ffa844e08",
  "done": "Replaced local-fleet Postgres inference_telemetry verification in holo migrate vectors with destination-only Cloudflare D1 and Vectorize provenance verification. Removed postgres, resolveDatabaseUrl, inference_telemetry, localFleetFigure, and embeddingWindowStart from packages/platform/src/migrate/load/reembed.ts; added readEmbeddingProvenance and formatMadeByLine; updated VectorVerdictReason, vectorVerdict, vectorReport, verifyRemoteVectors, verifyVectorCompleteness, vectorsReportJson (migrate.ts), and rebuildIntoNewIndex (rebuild-index.ts); and updated all five unit and integration test suites to enforce the destination-only made by: provenance contract with DATABASE_URL unset while preserving settle gating, exact ID equality, account-bound Vectorize reads, --config target guards, and FIX-RH-05 CLI launch pinning.",
  "deviations": [
    "TC-3 (resolveVectorsTarget), TC-6 (known-answers.test.ts FIX-RH-05-LOCAL pinned launch), and TC-7 (load-reembed.test.ts FIX-RH-05-LOCAL pinned launch) are standing preservation checks already passing on trunk; their pre-edit baseline receipts are stored under implementer-cycle-1/red/ with exit 0 while all seven new/modified behavior requirements (AC-1, AC-2, AC-3, TC-1, TC-2, TC-4, TC-5) carry exit-1 behavioral RED receipts captured before production edits."
  ],
  "concerns": [
    "Hosted Cloudflare replay (FLOW-MIGR01-vectors-remote-before-switch and LOAD-005-REPORT-WINDOW in packages/platform/tests/integration/migrate/load-reembed.test.ts) was updated for destination-only provenance and typechecked/linted, and remains pending post-integration replay on a host with CLOUDFLARE_API_TOKEN per VERIFICATION HOSTS."
  ],
  "findings": [
    "The host PATH did not include a preinstalled fallow binary required by package.json fallow:boundaries and lefthook.yml repo-boundaries; running CI's documented npx --yes fallow@3.20.0 dead-code --boundary-violations (from .github/workflows/ci-fast.yml:48) provided the real fallow@3.20.0 binary so both pnpm fallow:boundaries and the real lefthook pre-commit hook executed and passed without bypassing hooks.",
    "In packages/platform/tests/integration/migrate/known-answers.test.ts:1229, wrapping hostedEnv(runHome) in a custom helper triggered migrate-flow-evidence-paths.test.ts static env-tracing; scrubbing DATABASE_URL and DATABASE_URL_OWNER inside cliEnv (matching load-reembed.test.ts) kept all 39 cases in migrate-flow-evidence-paths.test.ts green."
  ],
  "scope_impact": [],
  "feedback": []
}
```
