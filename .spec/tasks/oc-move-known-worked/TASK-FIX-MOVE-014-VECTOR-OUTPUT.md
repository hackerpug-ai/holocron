# FIX-MOVE-014-VECTOR-OUTPUT: Fix vectors summary counts, unreadable-check exit 4 classification, and local-D1 provenance filter controls

================================================================================
TASK: FIX-MOVE-014-VECTOR-OUTPUT - Fix vectors summary counts, unreadable-check exit 4 classification, and local-D1 provenance filter controls
================================================================================

TASK_TYPE:  FIX
TYPE:       FIX
PRIORITY:   P0
POINTS:     3
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-move-known-worked
> Effort: 2 (Scoped four-file repair across `reembed.ts`, `migrate.ts`, `migrate-vector-settle.test.ts`, and `load-reembed.test.ts`: fixes the inverted unequal-count `vectors:` human summary, classifies thrown unreadable D1/index failures in `runVectors` as exit 4 without altering other subcommands or exit 0/1/2 paths, and hardens real local-D1 foreign/NULL provenance controls proven by disposable SQL mutation M1; all verification runs offline with no hosted credentials.)
> Covers: UC-MIGR-01/AC-5

RUNTIME_COMMANDS:
  test: pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts
  typecheck: pnpm -C packages/platform run typecheck
  lint: pnpm biome check packages/platform/src/migrate/load/reembed.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/integration/migrate/load-reembed.test.ts
  verify: PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`vectorReport` in `packages/platform/src/migrate/load/reembed.ts` prints observed vectors before total passages (`vectors: <vectors> of <passages> passages, missing <M>, extra <E>`) whenever vector and passage totals differ while leaving equal-count text (`vectors: 11895 of 11895 passages, missing 0, extra 0`), JSON fields, and `vectorVerdict` precedence intact; `runVectors` in `packages/platform/src/cli/commands/migrate.ts` classifies thrown unreadable D1/index/parse check failures (`CF_API_SQL`, `CF_API_REQUEST`, `SyntaxError`, unclassified check errors) as `MIGRATE_EXIT.couldNotCheck` (`4`) while preserving explicitly typed `MigrateError` exits, preflight/target refusal exit `2`, completed incomplete comparison exit `1`, and clean exit `0`; and `FIX-RH-02-LOCAL` in `packages/platform/tests/integration/migrate/load-reembed.test.ts` asserts `embeddedDocuments === 39` and exact `39 of 40 documents embedded in that space` on the foreign-space and NULL-space real local-D1 controls so removing `AND j.embedding_space_id = ?` fails the test, with the production SQL filter kept verbatim.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- UNIT_TEST_JUSTIFIED: AC-1 runs real local Cloudflare D1 integration (`FIX-RH-02-LOCAL` in `packages/platform/tests/integration/migrate/load-reembed.test.ts`, migrated via pinned `wrangler d1 migrations apply --local` with 40 real PRD documents and 139 passages, `DATABASE_URL` unset and `PGHOST=192.0.2.1`). AC-2 (`FIX-MOVE-014-VECTOR-OUTPUT summary counts`) and AC-3 (`FIX-MOVE-014-VECTOR-OUTPUT exit classification`) run in the Vitest unit lane (`packages/platform/tests/unit/migrate-vector-settle.test.ts`) because `vectorReport`/`verifyRemoteVectors`/`emitVectorsReport` are pure decision/formatting boundaries and a subprocess `bin/holo migrate vectors` invocation against D1 REST would require live Cloudflare credentials; AC-3 exercises both real `runMigrateGroup` dispatch against a loopback `127.0.0.1` HTTP 400 D1 server inside `withoutCloudCredentials` and the narrow exported `runVectors` boundary.
- NEVER change `EMBEDDING_PROVENANCE_SUMMARY_SQL` (`AND j.embedding_space_id = ?` at `packages/platform/src/migrate/load/reembed.ts:806`) or its `[space.spaceId, space.spaceId, space.spaceId]` bind parameters (`reembed.ts:871`) in the final committed code. Apply the independent reviewer's exact disposable Probe M1 SQL mutation ONLY transiently to observe `FIX-RH-02-LOCAL` fail RED, then restore both lines verbatim and confirm zero SQL diff before committing.
- NEVER alter equal-count `vectors:` text (`vectors: 11895 of 11895 passages, missing 0, extra 0` — unformatted integers), `formatMadeByLine` (`1,886 of 1,886` comma formatting), `vectorsReportJson` field names/values (`passages`, `vectors`, `missing`, `extra`, `documents`, `embedded_documents`, `made_by`, `reason`, `complete`, `exit_code`), or `vectorVerdict` failure precedence (`index_unsettled` > `missing_vectors` > `extra_vectors` > `embedding_space_mismatch` > `embedding_jobs_incomplete` > `missing_namespace`).
- NEVER alter `runMigrateGroup`'s fallback exit code for other subcommands, add a second stage or subcommand registry (`packages/platform/AGENTS.md` Single migrate registry — keep `MIGRATE_SUBCOMMANDS` single-source), or weaken refusal exit `2`, completed incomplete exit `1`, clean exit `0`, or explicitly typed `isMigrateFailure(error)` exit codes in `runVectors`.
- NEVER edit historical `FIX-RH-05` (`721237ed48373279c7f5ba2a3b12ea1bc21456f4`) pinned CLI launch code (`cliEnv`, `runHolo`, `FIX-RH-05-LOCAL pinned launch`), `packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts`, `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, `packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`, `packages/platform/src/migrate/parity.ts` (separate F-003 scope), `packages/archive/**`, prior task Markdown (`TASK-MOVE-014.md`, `TASK-FIX-MOVE-014-GATE.md`, `TASK-FIX-RH-05.md`), `SPRINT.md`, `human-flows.json`, `.spec/state.json`, or any of the 32 Human Testing Gate steps.
- NEVER fetch Doppler secrets, contact hosted Cloudflare or Postgres services, SSH to `holocron`, import Postgres/local-fleet telemetry in `reembed.ts`, or commit `.kb-run-sprint/` files or `kb-prd-state/v1` `state.json`.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Focused red-first unit check `FIX-MOVE-014-VECTOR-OUTPUT summary counts` in `packages/platform/tests/unit/migrate-vector-settle.test.ts` fails RED against unmodified `reembed.ts` (observing reversed `vectors: 2 of 1 passages`), then passes GREEN after fixing `reembed.ts:1158-1160` (`vectors: 1 of 2 passages, missing 1, extra 0`, `vectors: 3 of 2 passages, missing 0, extra 1`, `vectors: 0 of 11895 passages, missing 11895, extra 0`, unchanged equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0`, and matching JSON counts).
- [ ] Focused red-first exit-classification check `FIX-MOVE-014-VECTOR-OUTPUT exit classification` in `packages/platform/tests/unit/migrate-vector-settle.test.ts` fails RED against unmodified `migrate.ts` (observing real `runMigrateGroup` returning `1` on a loopback `127.0.0.1` HTTP 400 D1 `CF_API_SQL` response), then passes GREEN returning `4` with `CF_API_SQL` on stderr and empty stdout, while `runVectors` classifies all unreadable/untyped check errors (`CF_API_SQL`, `CF_API_REQUEST`, `CF_API_AUTH`, `CF_API_UNAVAILABLE`, `SyntaxError`, unclassified `Error`) as exit `4` and preserves typed `MigrateError`/`isMigrateFailure` exits (`1`/`2`/`3`/`4`), preflight/target refusal exit `2`, completed incomplete exit `1`, and clean exit `0`.
- [ ] Real local-D1 integration test `FIX-RH-02-LOCAL` in `packages/platform/tests/integration/migrate/load-reembed.test.ts` asserts `embeddedDocuments === 39` (`CORPUS_SIZE - 1`) and `made by: cf-bge-large-en-v1.5 (Workers AI) — 39 of 40 documents embedded in that space` in both foreign-space and NULL-space controls (plus `138 of 139` / `140 of 139` on `missingVector` / `extraVector`), is demonstrated FAILING (exit `1`) under the exact disposable Probe M1 SQL mutation (`reembed.ts:806,871`), and passes GREEN (exit `0`, `4 passed | 4 skipped`) after restoring `reembed.ts:806,871` verbatim.
- [ ] All standing offline checks pass unmodified: `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`, `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-05-LOCAL pinned launch"`, `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"`, `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check` on all 4 touched files, and `pnpm fallow:boundaries` (or `npx --yes fallow@3.20.0 dead-code --boundary-violations`).
- [ ] `git diff --name-only` contains ONLY the 4 `writeAllowed` files (`reembed.ts`, `migrate.ts`, `migrate-vector-settle.test.ts`, `load-reembed.test.ts`), and `git diff -- packages/platform/src/migrate/load/reembed.ts` touches ONLY `vectorReport`'s `summary` line (`EMBEDDING_PROVENANCE_SUMMARY_SQL` and `readEmbeddingProvenance` have zero diff).

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Red-hat cycle-1 integrated review (`.kb-run-sprint/oc-move-known-worked/cycle-1/red-hat-report.md`, `HEAD` `d7755659f96e1a39b5fe119a0dab9768b4498b07`, after landed `FIX-RH-05` `721237ed48373279c7f5ba2a3b12ea1bc21456f4`, `MOVE-014` `0d180e6b412790fc637d52998f2f1266b3644702`, and `FIX-MOVE-014-GATE` `0b8c252ffcdf4e74d5c3543e39d00969cb522674`, with `IO-FLOW-MIGR01-vectors-remote-before-switch` passing at `run-20261218T034731198403Z-77203269`) identified three required-fix / required-proof items scoped to the `MOVE-014` vectors output, error-classification, and local-D1 provenance oracle:

1. **F-001 (`red_hat:c6bdc370fb7421fa6c3ddbe74681943b1c6e35a6f7f9e78cc27b95cfd3dee099:F-001` / `MASTRA-001`):** `vectorReport` (`packages/platform/src/migrate/load/reembed.ts:1158-1160`) formats `` `vectors: ${String(facts.passageIds.length)} of ${String(facts.indexIds.length)} passages, ...` ``, reversing vector and passage totals whenever `indexIds.length !== passageIds.length` (reproduced in `redhat-vector-count-reproduction.log`: 2 passages and 1 vector emitted `vectors: 2 of 1 passages, missing 1, extra 0` beside JSON `{"vectors":1,"passages":2,"exit_code":1}`). Equal-count runs hid the defect, and `migrate-vector-settle.test.ts:357-387` did not assert on the `vectors:` summary line.
2. **F-002 (`red_hat:c6bdc370fb7421fa6c3ddbe74681943b1c6e35a6f7f9e78cc27b95cfd3dee099:F-002` / `MASTRA-002`):** `runVectors` (`packages/platform/src/cli/commands/migrate.ts:1074-1082`) catches thrown errors and maps ONLY `CF_API_AUTH` and `CF_API_UNAVAILABLE` to `MIGRATE_EXIT.couldNotCheck` (`4`), defaulting all other untyped thrown errors — including `CfApiError(..., 'CF_API_SQL')` from D1 query failures, `CfApiError(..., 'CF_API_REQUEST')` from `listVectorIdsForAccount` / `runWranglerWithRetry` failures, and `SyntaxError` from malformed JSON in `collectVectorIds` — to `MIGRATE_EXIT.notDone` (`1`). Every actual completed negative comparison already returns normally via `return report.exitCode` (`1`) at line 1073; classifying thrown read errors as `1` contradicts `migrate.ts:1026-1031` and causes `pollCleanVectors` (`known-answers.test.ts:680`, `delta-time.test.ts:557`) to spin on broken D1/Vectorize reads instead of failing fast.
3. **F-004 (`red_hat:c6bdc370fb7421fa6c3ddbe74681943b1c6e35a6f7f9e78cc27b95cfd3dee099:F-004` / `TQ-002`):** In `packages/platform/tests/integration/migrate/load-reembed.test.ts:1849-1880` (`FIX-RH-02-LOCAL`), Control 5 (foreign space `'openai-text-embedding-3-small'`) and Control 6 (`NULL` `embedding_space_id`) reject the archive via `otherSpaceJobs`/`unattributedCompleteJobs` but omit assertions on `embeddedDocuments` (`39`) and `39 of 40 documents embedded in that space`. Independent Probe M1 (`review-probes.md:51-113`, `probe-m1-provenance-sql.log`) removed `AND j.embedding_space_id = ?` (`reembed.ts:806`) and its first bind (`reembed.ts:871`), producing false `embeddedDocuments: 40` / `40 of 40`, yet all 4 `FIX-RH-02-LOCAL` cases still exited 0.

Gap: Close F-001, F-002, and F-004 in one tightly scoped four-file FIX task with red-first unit/loopback checks and disposable M1 mutation proof on real local D1, without modifying `EMBEDDING_PROVENANCE_SUMMARY_SQL`, `FIX-RH-05`, `TASK-MOVE-014.md`, `TASK-FIX-MOVE-014-GATE.md`, `SPRINT.md`, `human-flows.json`, the 32 gate steps, or `packages/archive/**`.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: Tighten real local-D1 foreign-space and NULL-space provenance controls and unequal-count verification without altering production SQL [PRIMARY]
  GIVEN: A run-owned local Cloudflare D1 migrated with archive migrations `0001`-`0003` via pinned `wrangler d1 migrations apply --local` and loaded with 40 real PRD documents (139 passages) via `importExport` and `enqueueEmbeddingBackfill`, running with `DATABASE_URL` unset and `PGHOST=192.0.2.1`, while `EMBEDDING_PROVENANCE_SUMMARY_SQL` retains `AND j.embedding_space_id = ?` (`reembed.ts:806`) and all three `space.spaceId` bind parameters (`reembed.ts:871`).
  WHEN:  `FIX-RH-02-LOCAL` executes Control 4b (`missingVector` with 138 of 139 vectors, `extraVector` with 140 of 139 vectors), Control 5 (1 of 40 complete jobs set to `'openai-text-embedding-3-small'`), and Control 6 (1 of 40 complete jobs set to `embedding_space_id = NULL`), and is also exercised against the exact disposable Probe M1 SQL mutation (removing `AND j.embedding_space_id = ?` at `reembed.ts:806` and its first bind at `reembed.ts:871`) before restoring both lines verbatim.
  THEN:  With production SQL intact, `FIX-RH-02-LOCAL` exits 0 (`4 passed | 4 skipped`): Control 5 and Control 6 each assert `provenance.embeddedDocuments === 39`, `report.embeddedDocuments === 39`, `json.embedded_documents === 39`, `report.madeBy` and `human` containing `made by: cf-bge-large-en-v1.5 (Workers AI) — 39 of 40 documents embedded in that space`, and `json.made_by === report.madeBy`, while `missingVector` emits `vectors: 138 of 139 passages, missing 1, extra 0` (`json.vectors === 138`, `json.passages === 139`) and `extraVector` emits `vectors: 140 of 139 passages, missing 0, extra 1` (`json.vectors === 140`, `json.passages === 139`) beside clean `vectors: 139 of 139 passages, missing 0, extra 0`; under the disposable M1 SQL mutation, `FIX-RH-02-LOCAL` FAILS with exit 1 rejecting the false `40` (`40 of 40`) count before `reembed.ts:806,871` are restored verbatim.

  TEST_TIER:             integration
  VERIFICATION_SERVICE:  Real local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003) and loaded with 40 real PRD documents (139 passages) via importExport and enqueueEmbeddingBackfill with DATABASE_URL unset and PGHOST=192.0.2.1
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/integration/migrate/load-reembed.test.ts
  TEST_FUNCTION:         FIX-RH-02-LOCAL
  VERIFY:                PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"
  SCENARIO_SUMMARY:      Real local D1 (40 docs, 139 passages, no Postgres) -> tightened foreign/NULL controls assert embeddedDocuments=39 and exact 39-of-40 made-by text plus 138/139 and 140/139 vector lines -> disposable M1 SQL mutation fails exit 1; restored production SQL passes exit 0.

AC-2: Render observed vectors before total passages in unequal-count human summaries while leaving equal-count output, JSON values, and verdict precedence intact
  GIVEN: `vectorReport`, `verifyRemoteVectors`, `vectorsReportJson`, and `emitVectorsReport` receiving settled and unsettled observations with unequal vector/passage totals (1 vector for 2 passages, 3 vectors for 2 passages, 0 vectors for 11,895 passages) alongside equal-count settled (11,895 of 11,895) and equal-count swapped (2 of 2 with 1 missing and 1 extra) controls.
  WHEN:  `FIX-MOVE-014-VECTOR-OUTPUT summary counts` (and tightened `missingOne`/`extraOne` cases in `vectorReport`) runs RED before editing `reembed.ts:1158-1160` and GREEN after changing `summary` to interpolate `facts.indexIds.length` before `facts.passageIds.length`.
  THEN:  RED run fails against unmodified `reembed.ts` (which emits reversed `vectors: 2 of 1 passages, missing 1, extra 0` and `vectors: 2 of 3 passages, missing 0, extra 1`); GREEN run exits 0 emitting unformatted `vectors: 1 of 2 passages, missing 1, extra 0` (JSON `vectors: 1, passages: 2, exit_code: 1`), `vectors: 3 of 2 passages, missing 0, extra 1` (JSON `vectors: 3, passages: 2, exit_code: 1`), `vectors: 0 of 11895 passages, missing 11895, extra 0` (JSON `vectors: 0, passages: 11895, exit_code: 1`), and unchanged equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0` (`exit_code: 0`) with single-emission `emitVectorsReport`, intact `vectorVerdict` precedence, and zero `local-fleet`/`local_fleet_*` output.

  TEST_TIER:             unit
  VERIFICATION_SERVICE:  Real vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport exports in packages/platform/src/migrate/load/reembed.ts and packages/platform/src/cli/commands/migrate.ts under Vitest unit lane
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/unit/migrate-vector-settle.test.ts
  TEST_FUNCTION:         FIX-MOVE-014-VECTOR-OUTPUT summary counts
  VERIFY:                pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT summary counts"
  SCENARIO_SUMMARY:      Real vectorReport/verifyRemoteVectors/emitVectorsReport with unequal (1/2, 3/2, 0/11895) and equal (11895/11895) counts -> red-first check catches reversed 2-of-1 output -> fixed summary renders vectors before passages while preserving equal-count text, JSON fields, and precedence.

AC-3: Classify thrown unreadable D1/index failures in holo migrate vectors as exit 4 while preserving typed exits, exit 2 refusals, exit 1 incomplete reports, and exit 0 clean reports
  GIVEN: A run-owned isolated private `--config` and matching `HOLO_MIGRATE_EXPECTED_TARGET` inside `withoutCloudCredentials` (no hosted credentials or outbound network), paired with a loopback `127.0.0.1` HTTP server returning D1 HTTP 400 SQL errors (`CF_API_SQL`) and the narrow exported `runVectors(context, deps)` boundary registered in `MIGRATE_SUBCOMMANDS`.
  WHEN:  `FIX-MOVE-014-VECTOR-OUTPUT exit classification` dispatches real `runMigrateGroup(['vectors', '--env', 'rehearsal', '--config', ...])` against the loopback HTTP 400 D1 server (plus `--env production`, mismatched `--config`, and missing credentials) and exercises `runVectors` across `CfApiError` (`CF_API_SQL`, `CF_API_REQUEST`, `CF_API_AUTH`, `CF_API_UNAVAILABLE`), `SyntaxError`, untyped `Error`, explicitly typed `MigrateError`/`isMigrateFailure` (`1`, `2`, `3`, `4`), preflight refusals (`2`), completed incomplete comparisons (`1`), and clean settled comparisons (`0`).
  THEN:  RED run fails against unmodified `migrate.ts` (real `runMigrateGroup` returns `1` on loopback D1 HTTP 400 `CF_API_SQL`); GREEN run exits 0 proving real `runMigrateGroup` returns `4` (`MIGRATE_EXIT.couldNotCheck`) with `CF_API_SQL` on stderr and empty stdout, `runVectors` classifies every non-`MigrateFailure` thrown check failure as `MigrateError` with `exitCode === 4` and zero stdout, preserves exact `error.exitCode` (`1`, `2`, `3`, `4`) for every `isMigrateFailure(error)`, returns `2` on preflight/target refusals without running checks, returns `1` with emitted report on completed incomplete comparisons, and returns `0` with emitted report on clean settled comparisons, leaving `runMigrateGroup`'s fallback for other subcommands and `MIGRATE_SUBCOMMANDS` single-registry intact.

  TEST_TIER:             unit
  VERIFICATION_SERVICE:  Real runMigrateGroup CLI dispatch over a local 127.0.0.1 loopback HTTP D1 server inside withoutCloudCredentials plus narrow exported runVectors boundary in packages/platform/src/cli/commands/migrate.ts under Vitest unit lane
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/unit/migrate-vector-settle.test.ts
  TEST_FUNCTION:         FIX-MOVE-014-VECTOR-OUTPUT exit classification
  VERIFY:                pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT exit classification"
  SCENARIO_SUMMARY:      Real runMigrateGroup loopback HTTP 400 D1 error + narrow runVectors boundary -> red-first check catches exit 1 on CF_API_SQL -> fixed runVectors returns/throws exit 4 on all unreadable/untyped check failures while preserving typed exits, refusal 2, incomplete 1, and clean 0.

Each AC's complete scenario lives once, in the REQUIREMENT-CONTRACT block at the end of this file.

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

- TC-1: `FIX-RH-02-LOCAL` in `packages/platform/tests/integration/migrate/load-reembed.test.ts` asserts `provenance.embeddedDocuments === 39`, `report.embeddedDocuments === 39`, `json.embedded_documents === 39`, and exact `made by: cf-bge-large-en-v1.5 (Workers AI) — 39 of 40 documents embedded in that space` in both foreign-space (`openai-text-embedding-3-small`) and NULL-space controls, asserts `vectors: 138 of 139 passages, missing 1, extra 0` / `vectors: 140 of 139 passages, missing 0, extra 1` in `missingVector` / `extraVector`, FAILS exit 1 under disposable Probe M1 SQL mutation (`reembed.ts:806,871`), and PASSES exit 0 after restoring the SQL filter verbatim.
- TC-2: `FIX-MOVE-014-VECTOR-OUTPUT summary counts` in `packages/platform/tests/unit/migrate-vector-settle.test.ts` fails RED on unmodified `reembed.ts` (reversed `2 of 1 passages`), then passes GREEN asserting `vectors: 1 of 2 passages, missing 1, extra 0`, `vectors: 3 of 2 passages, missing 0, extra 1`, `vectors: 0 of 11895 passages, missing 11895, extra 0`, equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0`, matching JSON counts, single-emission `emitVectorsReport`, and intact `vectorVerdict` precedence.
- TC-3: Existing `vectorReport` unit cases in `packages/platform/tests/unit/migrate-vector-settle.test.ts` (including tightened `missingOne` and `extraOne` plus settled `11895 of 11895` / `1,886 of 1,886`, unsettled timeout, multi-space incomplete provenance, and `emitVectorsReport` checks) pass GREEN with zero regressions.
- TC-4: `FIX-MOVE-014-VECTOR-OUTPUT exit classification` in `packages/platform/tests/unit/migrate-vector-settle.test.ts` fails RED on unmodified `migrate.ts` (real `runMigrateGroup` returns `1` on loopback `127.0.0.1` HTTP 400 D1 `CF_API_SQL`), then passes GREEN proving exit `4` on loopback `CF_API_SQL` and missing credentials (`CF_API_AUTH`), exit `2` on refusals, and via `runVectors(context, deps)` exit `4` on `CF_API_SQL`/`CF_API_REQUEST`/`CF_API_AUTH`/`CF_API_UNAVAILABLE`/`SyntaxError`/untyped `Error` (with zero stdout), preserved exits (`1`/`2`/`3`/`4`) for `MigrateError`/`isMigrateFailure`, exit `2` on refusals, exit `1` on completed incomplete comparisons, and exit `0` on clean settled comparisons.
- TC-5: Historical `FIX-RH-05-LOCAL pinned launch` (and `LOAD-EMBED-NO-FLEET-IMPORT`) in `packages/platform/tests/integration/migrate/load-reembed.test.ts` remain untouched and pass GREEN, confirming zero drift to `FIX-RH-05` (`721237ed48373279c7f5ba2a3b12ea1bc21456f4`) pinned CLI launch controls or `reembed.ts` imports.

--------------------------------------------------------------------------------
VERIFICATION HOSTS (where each check runs)
--------------------------------------------------------------------------------

- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT summary counts"`: portable (offline unit lane, zero credentials); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-2 / TC-2
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT exit classification"`: portable (offline unit lane + local `127.0.0.1` loopback HTTP server inside `withoutCloudCredentials`, zero credentials); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-3 / TC-4
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "vectorReport"`: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: TC-3
- `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"`: portable (real local Cloudflare D1 via pinned `wrangler d1 migrations apply --local`, `DATABASE_URL` unset, `PGHOST=192.0.2.1`, zero hosted credentials); runs on linux-or-macos-task-worker; stage: this task (plus transient disposable M1 SQL mutation check and post-restore rerun); enforced by: AC-1 / TC-1
- `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-05-LOCAL pinned launch"` and `-t "LOAD-EMBED-NO-FLEET-IMPORT"`: portable (local temp HOME + ripgrep); runs on linux-or-macos-task-worker; stage: this task; enforced by: TC-5
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: runtime_commands.test
- `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check` on all 4 touched files, and `pnpm fallow:boundaries`: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: runtime_commands.typecheck / runtime_commands.lint / always
- Note: `IO-FLOW-MIGR01-vectors-remote-before-switch` already passed at `run-20261218T034731198403Z-77203269` (`gate-move-014-vectors-remote`, `./bin/holo migrate vectors --env rehearsal`). Because this task edits `reembed.ts` and `migrate.ts` (both in `recheck_paths`), any post-landing recheck is owned by the orchestrator outside this task; no hosted credentials or Cloudflare/SSH calls are authorized during implementation or review.

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/load/reembed.ts (MODIFY)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/tests/unit/migrate-vector-settle.test.ts (MODIFY)
- packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY)

writeProhibited:
- packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts — Historical FIX-RH-05 standing 39-case pin analyzer (sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7) must remain untouched and pass as-is.
- packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts — Completed MOVE-014 and FIX-MOVE-014-GATE unit/contract suite must remain untouched and pass as-is.
- packages/platform/tests/unit/migrate-known-answer-judgment.test.ts — Single migrate registry verification suite must remain untouched and pass as-is.
- packages/platform/src/migrate/parity.ts — Parity mismatch count formatting is tracked separately under F-003 and is outside this task.
- packages/platform/src/inference/** — Local inference/telemetry modules are never imported or changed by migration vector verification.
- packages/archive/** — Archive D1 migrations, Workers AI embedding worker, and runtime must remain untouched.
- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md — Prior completed task contract and handoff must remain byte-identical.
- .spec/tasks/oc-move-known-worked/TASK-FIX-MOVE-014-GATE.md — Prior completed task contract and handoff must remain byte-identical.
- .spec/tasks/oc-move-known-worked/TASK-FIX-RH-05.md — Historical landed FIX-RH-05 task contract (721237ed48373279c7f5ba2a3b12ea1bc21456f4) must remain byte-identical.
- .spec/tasks/oc-move-known-worked/SPRINT.md — Sprint index and all 32 Human Testing Gate steps are updated only by planner publication, never by the implementer.
- .spec/tasks/oc-move-known-worked/human-flows.json — Locked flow manifest is read-only and must remain byte-identical.
- .spec/outcomes/oc-move-known-worked/human-flows.json — Outcome locked flow manifest is read-only and must remain byte-identical.
- .spec/state.json — Outcome state is owned by the runner and outcome-state CLI.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Follow strict RED -> GREEN -> REFACTOR TDD for all three findings:
  1. Add `FIX-MOVE-014-VECTOR-OUTPUT summary counts` and tighten `missingOne`/`extraOne` in `migrate-vector-settle.test.ts`, then run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT summary counts"` and observe real exit-1 RED failure (`vectors: 2 of 1 passages`) BEFORE editing `reembed.ts`.
  2. Add `FIX-MOVE-014-VECTOR-OUTPUT exit classification` in `migrate-vector-settle.test.ts` (including real `runMigrateGroup` loopback `127.0.0.1` HTTP 400 D1 `CF_API_SQL` dispatch inside `withoutCloudCredentials`), then run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT exit classification"` and observe real exit-1 RED failure (`expected 1 to be 4`) BEFORE editing `migrate.ts`.
  3. Tighten Controls 5 and 6 (and `missingVector`/`extraVector` summary lines) in `FIX-RH-02-LOCAL` (`load-reembed.test.ts`), confirm GREEN on unmodified production SQL, then apply the exact disposable Probe M1 SQL mutation in `reembed.ts` (delete `AND j.embedding_space_id = ?` at line 806 and its first `space.spaceId` bind at line 871), run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"` and capture real exit-1 FAIL rejecting `40` (`40 of 40`), THEN restore both lines verbatim and re-run `FIX-RH-02-LOCAL` to observe exit-0 GREEN.
- Inspect `git diff -- packages/platform/src/migrate/load/reembed.ts` before committing and confirm ONLY `vectorReport`'s `summary` line (`facts.indexIds.length` before `facts.passageIds.length`) changed, with zero diff in `EMBEDDING_PROVENANCE_SUMMARY_SQL`, `readEmbeddingProvenance`, `formatMadeByLine`, or `vectorVerdict`.
- Obey `packages/platform/AGENTS.md` § Review rules (`Single migrate registry`): keep `MIGRATE_SUBCOMMANDS` in `packages/platform/src/cli/commands/migrate.ts` as the single subcommand registry and verify `migrate-known-answer-judgment.test.ts` exits 0.
- Keep `packages/platform/tests/unit/migrate-vector-settle.test.ts` using namespace imports (`import * as migrateModule`, `import * as reembedModule`) — never named imports of newly exported symbols — and keep `withoutCloudCredentials` refusing every non-loopback host (`127.0.0.1` / `localhost` / `[::1]` only) and restoring `globalThis.fetch`, `process.env`, `process.stdout.write`, `process.stderr.write`, and temp directories inside `finally`.
- Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` (39/39), `migrate-vectors-local-fleet.test.ts` (6/6), `migrate-known-answer-judgment.test.ts` (3/3), `load-reembed.test.ts -t "FIX-RH-05-LOCAL pinned launch"`, `load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"`, `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check` on all 4 touched files, and `pnpm fallow:boundaries` (falling back to `npx --yes fallow@3.20.0 dead-code --boundary-violations` if `fallow` is not on PATH) before committing.

Ask First:
- Changing any SQL predicate or bind parameter in `EMBEDDING_PROVENANCE_SUMMARY_SQL` or `readEmbeddingProvenance` in committed code.
- Changing `runMigrateGroup`'s catch fallback for any subcommand other than `vectors`.
- Touching any file outside the four `writeAllowed` paths.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/load/reembed.ts (MODIFY): Updates `vectorReport` (`lines 1158-1160`) to interpolate `facts.indexIds.length` before `facts.passageIds.length` (`vectors: ${String(facts.indexIds.length)} of ${String(facts.passageIds.length)} passages, missing ${String(observation.missing.length)}, extra ${String(observation.extra.length)}`), leaving equal-count text (`11895 of 11895`), all JSON/report values, `vectorVerdict` precedence, `formatMadeByLine`, `EMBEDDING_PROVENANCE_SUMMARY_SQL`, and `readEmbeddingProvenance` untouched.
- packages/platform/src/cli/commands/migrate.ts (MODIFY): Updates `runVectors` (`lines 1033-1083`) so any thrown error in `runVectors` that is not `isMigrateFailure(error)` is classified as `MIGRATE_EXIT.couldNotCheck` (`4`) instead of defaulting to `MIGRATE_EXIT.notDone` (`1`), while preserving `error.exitCode` for every `isMigrateFailure(error)`, preflight/target refusal exit `2`, completed incomplete comparison exit `1`, and clean comparison exit `0`; exports `VectorsCommandDeps` and `runVectors(context, deps = {})` (keeping `MIGRATE_SUBCOMMANDS`'s `vectors` entry calling `runVectors` with default production deps and leaving `runMigrateGroup` and all other subcommands untouched).
- packages/platform/tests/unit/migrate-vector-settle.test.ts (MODIFY): Tightens `missingOne` and `extraOne` in `vectorReport` (`lines 357-387`) to assert exact `vectors: 1 of 2 passages, missing 1, extra 0` / `vectors: 3 of 2 passages, missing 0, extra 1` and JSON counts, adds `describe('FIX-MOVE-014-VECTOR-OUTPUT summary counts', ...)` covering unequal (`1/2`, `3/2`, `0/11895`), equal (`11895/11895`), and swapped (`2/2`) reports through `vectorReport`/`verifyRemoteVectors`/`vectorsReportJson`/`emitVectorsReport`, and adds `describe('FIX-MOVE-014-VECTOR-OUTPUT exit classification', ...)` testing both real `runMigrateGroup` loopback `127.0.0.1` HTTP 400 D1 `CF_API_SQL` / refusal / missing-credential dispatch inside `withoutCloudCredentials` and the narrow `runVectors(context, deps)` exit-code matrix (`4`, preserved typed `1`/`2`/`3`/`4`, `2`, `1`, `0`).
- packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY): Tightens `FIX-RH-02-LOCAL` Controls 5 and 6 (`lines 1849-1880`) to assert `provenance.embeddedDocuments === CORPUS_SIZE - 1` (`39`), `report.embeddedDocuments === CORPUS_SIZE - 1`, `json.embedded_documents === CORPUS_SIZE - 1`, `report.madeBy` and `human` containing `made by: ${space.spaceId} (Workers AI) — ${String(CORPUS_SIZE - 1)} of ${String(CORPUS_SIZE)} documents embedded in that space`, and `json.made_by === report.madeBy`, and tightens `missingVector`/`extraVector` (`lines 1839-1848`) to assert `vectors: 138 of 139 passages, missing 1, extra 0` / `vectors: 140 of 139 passages, missing 0, extra 1` and matching JSON `vectors`/`passages`, leaving `FIX-RH-05-LOCAL pinned launch`, `cliEnv`, `runHolo`, `LOAD-EMBED-NO-FLEET-IMPORT`, and all hosted flows untouched.

--------------------------------------------------------------------------------
CODING STANDARDS
--------------------------------------------------------------------------------

- Strict TypeScript with zero `any`, zero `@ts-ignore`, and zero `@ts-expect-error`. Type `VectorsCommandDeps` with explicit readonly properties (`env`, `resolveTarget`, `readSpace`, `verify`, `emit`, `writeStderr`) and narrow caught values via `isMigrateFailure` / `instanceof Error`.
- Keep `packages/platform/src/migrate/load/reembed.ts` free of any import from `packages/archive/src/**` and free of `postgres`, `resolveDatabaseUrl`, `inference_telemetry`, or `DATABASE_URL` (`pnpm fallow:boundaries` and `migrate-vectors-local-fleet.test.ts` must exit 0).
- Keep `packages/platform/tests/unit/migrate-vector-settle.test.ts` importing `migrate.ts` and `reembed.ts` as namespaces (`import * as migrateModule`, `import * as reembedModule`), using `CfApiError` from `../../src/migrate/load/cf-api.ts` and `MigrateError` from `../../src/migrate/source.ts`, and scoping any loopback `fetch` rewrite strictly to `https://api.cloudflare.com/client/v4` -> `http://127.0.0.1:<port>` inside `try/finally` while continuing to throw on every other non-loopback host.
- Format all 4 touched files with Biome (`pnpm biome check ...` exits 0) and confirm zero new type errors in the 4 touched files under `pnpm -C packages/platform run typecheck:all`.

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS AND EVIDENCE GATES
--------------------------------------------------------------------------------

Follow `docs/kanban/TASK-TEMPLATE.md` § AGENT INSTRUCTIONS and § EVIDENCE GATES in the Brain checkout, plus these task-specific steps:

1. **RED phase — F-001 (unequal `vectors:` summary counts):**
   - Read `packages/platform/src/migrate/load/reembed.ts:1142-1212` and `packages/platform/tests/unit/migrate-vector-settle.test.ts:355-390`.
   - Update `missingOne` and `extraOne` in `migrate-vector-settle.test.ts` and add `describe('FIX-MOVE-014-VECTOR-OUTPUT summary counts', ...)` asserting exact `vectors: 1 of 2 passages, missing 1, extra 0`, `vectors: 3 of 2 passages, missing 0, extra 1`, `vectors: 0 of 11895 passages, missing 11895, extra 0`, equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0`, swapped `vectors: 2 of 2 passages, missing 1, extra 1`, JSON `vectors`/`passages`/`exit_code`, and `emitVectorsReport` single-emission.
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT summary counts"` BEFORE editing `reembed.ts` and capture real exit-1 RED failure showing reversed `vectors: 2 of 1 passages`.
2. **RED phase — F-002 (unreadable D1/index exit 4 classification):**
   - Read `packages/platform/src/cli/commands/migrate.ts:329-360,1014-1084,1377-1414` and `packages/platform/tests/unit/migrate-vector-settle.test.ts:650-775`.
   - Add `describe('FIX-MOVE-014-VECTOR-OUTPUT exit classification', ...)` to `migrate-vector-settle.test.ts` containing:
     - Case A (real end-to-end `runMigrateGroup` loopback proof): start a `node:http` server on `127.0.0.1:0` that checks the request path starts with `/accounts/<run-account>/d1/database/<run-db-id>/query` and answers HTTP 400 `{ success: false, errors: [{ code: 7500, message: 'no such column: embedding_space_id' }], messages: [], result: [] }`; inside `withoutCloudCredentials` with a temp isolated `--config` + matching `HOLO_MIGRATE_EXPECTED_TARGET` + dummy `CLOUDFLARE_API_TOKEN` and `globalThis.fetch` rewriting only `https://api.cloudflare.com/client/v4` to that loopback base (still rejecting any other non-loopback host), run `migrateModule.runMigrateGroup(['vectors', '--env', 'rehearsal', '--config', configPath])` capturing stdout/stderr; assert exit `4`, stderr containing `CF_API_SQL` and `no such column: embedding_space_id`, stdout `''`, and server observed the D1 query; also verify `--env production` exits `2`, mismatched `--config` exits `2`, and missing credentials (`CLOUDFLARE_API_TOKEN` absent, empty temp `HOME`) exits `4` with `CF_API_AUTH`.
     - Case B (narrow `runVectors` boundary matrix): invoke `migrateModule.runVectors` with real isolated `--config` + matching `HOLO_MIGRATE_EXPECTED_TARGET` and injected `verify`/`emit`/`writeStderr` across `CfApiError(..., 'CF_API_SQL')`, `CfApiError(..., 'CF_API_REQUEST')`, `CfApiError(..., 'CF_API_AUTH')`, `CfApiError(..., 'CF_API_UNAVAILABLE')`, `SyntaxError`, generic `Error` (all throw `MigrateError` with `exitCode === 4` and zero stdout), explicit `MigrateError` with exits `1`, `2`, `3`, `4` and a custom `Error` with `exitCode: 2` (exact `exitCode` preserved), preflight refusals (`--env production`, missing `--env`, mismatched `--config` -> return `2` with `verify` called `0` times), completed incomplete `vectorReport` (`1` missing vector -> return `1` emitting `vectors: 1 of 2 passages, missing 1, extra 0` / JSON `vectors: 1, passages: 2, exit_code: 1`), and clean settled `vectorReport` (return `0`).
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t "FIX-MOVE-014-VECTOR-OUTPUT exit classification"` BEFORE editing `migrate.ts` and capture real exit-1 RED failure showing real `runMigrateGroup` returned `1` instead of `4` on loopback D1 `CF_API_SQL`.
3. **GREEN phase — F-001 & F-002 production fixes:**
   - In `packages/platform/src/migrate/load/reembed.ts:1158-1160`, change `${String(facts.passageIds.length)} of ${String(facts.indexIds.length)}` to `${String(facts.indexIds.length)} of ${String(facts.passageIds.length)}` (leave everything else in `reembed.ts` untouched).
   - In `packages/platform/src/cli/commands/migrate.ts:1033-1083`, export `VectorsCommandDeps` and `runVectors(context: MigrateContext, deps: VectorsCommandDeps = {})`, update its `catch (error)` to `throw new MigrateError(message, isMigrateFailure(error) ? error.exitCode : MIGRATE_EXIT.couldNotCheck);` (leaving `MIGRATE_SUBCOMMANDS`'s `vectors` entry bound to `runVectors` and `runMigrateGroup` untouched).
   - Re-run both focused unit selectors (`FIX-MOVE-014-VECTOR-OUTPUT summary counts` and `FIX-MOVE-014-VECTOR-OUTPUT exit classification`) and the entire `migrate-vector-settle.test.ts` file and capture exit-0 GREEN output.
4. **Tighten & M1-mutation-prove F-004 (`FIX-RH-02-LOCAL` on real local D1):**
   - Read `packages/platform/tests/integration/migrate/load-reembed.test.ts:1833-1888` and `packages/platform/src/migrate/load/reembed.ts:798-880`.
   - Tighten `missingVector` and `extraVector` (`lines 1839-1848`) to assert `vectors: 138 of 139 passages, missing 1, extra 0` (`json.vectors === 138`, `json.passages === 139`) and `vectors: 140 of 139 passages, missing 0, extra 1` (`json.vectors === 140`, `json.passages === 139`), and tighten Control 5 (`foreignSpace`) and Control 6 (`nullSpace`) (`lines 1849-1880`) to assert `provenance.embeddedDocuments === CORPUS_SIZE - 1`, `report.embeddedDocuments === CORPUS_SIZE - 1`, `json.embedded_documents === CORPUS_SIZE - 1`, `report.madeBy` and `human` containing `made by: ${space.spaceId} (Workers AI) — ${String(CORPUS_SIZE - 1)} of ${String(CORPUS_SIZE)} documents embedded in that space`, and `json.made_by === report.madeBy`.
   - **Disposable Probe M1 red proof:** Temporarily remove ONLY `AND j.embedding_space_id = ?` at `reembed.ts:806` and its first `space.spaceId` bind at `reembed.ts:871` (`[space.spaceId, space.spaceId, space.spaceId]` -> `[space.spaceId, space.spaceId]`), run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"`, and capture real exit-1 FAIL rejecting `40` (`40 of 40`) where `39` (`39 of 40`) is asserted.
   - **Restore verbatim:** Immediately restore both lines in `reembed.ts:806,871`, verify `git diff -- packages/platform/src/migrate/load/reembed.ts` shows ONLY line 1159 changed (zero diff in `EMBEDDING_PROVENANCE_SUMMARY_SQL` / `readEmbeddingProvenance`), and re-run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-02-LOCAL"` to capture real exit-0 GREEN (`4 passed | 4 skipped`).
5. **Final verification (all offline, no credentials):**
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`.
   - Run `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "FIX-RH-05-LOCAL pinned launch"` and `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t "LOAD-EMBED-NO-FLEET-IMPORT"`.
   - Run `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/src/migrate/load/reembed.ts packages/platform/src/cli/commands/migrate.ts packages/platform/tests/unit/migrate-vector-settle.test.ts packages/platform/tests/integration/migrate/load-reembed.test.ts`, and `pnpm fallow:boundaries` (or `npx --yes fallow@3.20.0 dead-code --boundary-violations`).
   - Confirm `git diff --name-only` contains ONLY the 4 `writeAllowed` paths, and commit with a clear conventional commit message (e.g. `fix(migrate): report vectors before passages, exit 4 on unreadable vector checks, and assert local-D1 space filter (FIX-MOVE-014-VECTOR-OUTPUT)`).

--------------------------------------------------------------------------------
READING LIST (max 5 files — canonical pattern first)
--------------------------------------------------------------------------------

1. packages/platform/src/migrate/load/reembed.ts [PRIMARY PATTERN]
   - Lines: 798-960, 1058-1212
   - Focus: `EMBEDDING_PROVENANCE_SUMMARY_SQL` (`line 806`) and `readEmbeddingProvenance` (`line 871`) to keep verbatim in committed code (and mutate only transiently for Probe M1), plus `vectorReport` (`lines 1158-1160`) where `facts.indexIds.length` and `facts.passageIds.length` are reversed.
2. packages/platform/src/cli/commands/migrate.ts
   - Lines: 329-360, 947-1084, 1377-1414
   - Focus: `MIGRATE_SUBCOMMANDS` (`vectors` entry at line 354), `vectorsReportJson`, `emitVectorsReport`, `runVectors`'s `catch` classification (`lines 1074-1082`), and `runMigrateGroup` (`lines 1383-1414`).
3. packages/platform/tests/unit/migrate-vector-settle.test.ts
   - Lines: 70-188, 355-390, 650-775
   - Focus: Namespace-import convention, `missingOne`/`extraOne` assertions to tighten, and existing `withoutCloudCredentials` / `withLoopbackApi` (`127.0.0.1` loopback HTTP) technique to reuse for real `runMigrateGroup` D1 failure testing.
4. packages/platform/tests/integration/migrate/load-reembed.test.ts
   - Lines: 1625-1895, 2451-2519
   - Focus: `FIX-RH-02-LOCAL` real local-D1 Controls 4b/5/6 to tighten (`lines 1839-1880`) and historical `FIX-RH-05-LOCAL pinned launch` (`lines 2451-2519`) to keep untouched.
5. packages/platform/src/migrate/load/cf-api.ts
   - Lines: 59-61, 108-121, 680-752, 825-835
   - Focus: `API_BASE`, `CfApiError` (`CF_API_AUTH`, `CF_API_REQUEST`, `CF_API_SQL`, `CF_API_UNAVAILABLE`), `collectVectorIds` `JSON.parse` (`SyntaxError`), and non-retryable HTTP 400 `CF_API_SQL` throwing path.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Fixing `packages/platform/src/migrate/parity.ts` count formatting (`F-003` — tracked separately).
- Running live Cloudflare Workers/Vectorize/D1/R2 commands, `sprint_handoff.py integration-run`, fetching Doppler secrets, or connecting to `holocron@holocron`.
- Modifying `packages/archive/**`, `bin/holo`, `packages/platform/src/migrate/load/rebuild-index.ts`, `packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts`, `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, `packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`, `known-answers.test.ts`, or `delta-time.test.ts`.
- Editing any prior task Markdown (`TASK-MOVE-014.md`, `TASK-FIX-MOVE-014-GATE.md`, `TASK-FIX-RH-05.md`), `SPRINT.md`, `human-flows.json`, `.spec/state.json`, or any of the 32 Human Testing Gate steps.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- `git diff --name-only` contains ONLY `packages/platform/src/migrate/load/reembed.ts`, `packages/platform/src/cli/commands/migrate.ts`, `packages/platform/tests/unit/migrate-vector-settle.test.ts`, and `packages/platform/tests/integration/migrate/load-reembed.test.ts`, with zero changes to `.spec/`, `packages/archive/`, `bin/holo`, `migrate-flow-evidence-paths.test.ts`, `migrate-vectors-local-fleet.test.ts`, `.kb-run-sprint/`, or `state.json`.
- `git diff -- packages/platform/src/migrate/load/reembed.ts` changes ONLY `vectorReport`'s `summary` interpolation (`facts.indexIds.length` before `facts.passageIds.length`), leaving `EMBEDDING_PROVENANCE_SUMMARY_SQL` (`line 806`), `readEmbeddingProvenance` (`line 871`), `formatMadeByLine`, `vectorVerdict`, and equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0` intact.
- Independent review mutation probe 1 (F-001): reverting `reembed.ts:1158-1160` to `${String(facts.passageIds.length)} of ${String(facts.indexIds.length)}` fails `FIX-MOVE-014-VECTOR-OUTPUT summary counts`, `vectorReport` (`missingOne`/`extraOne`), and `FIX-RH-02-LOCAL` (`missingVector`/`extraVector`).
- Independent review mutation probe 2 (F-002): reverting `migrate.ts:1074-1082` to default untyped errors to `MIGRATE_EXIT.notDone` (`1`) fails `FIX-MOVE-014-VECTOR-OUTPUT exit classification` on both real loopback `runMigrateGroup` (`CF_API_SQL`) and `runVectors` (`CF_API_SQL`, `CF_API_REQUEST`, `SyntaxError`).
- Independent review mutation probe 3 (F-004 / Probe M1): temporarily removing `AND j.embedding_space_id = ?` (`reembed.ts:806`) and its first `space.spaceId` bind (`reembed.ts:871`) fails `FIX-RH-02-LOCAL` on real local D1 (rejecting false `40` / `40 of 40`), and restoring both lines returns `FIX-RH-02-LOCAL` to exit `0` (`4 passed | 4 skipped`).
- All offline unit and local integration checks (`migrate-vector-settle.test.ts`, `migrate-vectors-local-fleet.test.ts`, `migrate-flow-evidence-paths.test.ts` 39/39, `migrate-known-answer-judgment.test.ts`, `load-reembed.test.ts` `FIX-RH-02-LOCAL` / `FIX-RH-05-LOCAL pinned launch` / `LOAD-EMBED-NO-FLEET-IMPORT`), `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check` on all 4 touched files, and `pnpm fallow:boundaries` exit 0.

Should verify:
- `packages/platform/AGENTS.md` § Review rules (`Single migrate registry`): `MIGRATE_SUBCOMMANDS` remains the single subcommand registry, `migrateUsageLines` reads only `MIGRATE_SUBCOMMANDS`, and `runMigrateGroup`'s catch fallback for non-`vectors` subcommands is unchanged.
- `runVectors`'s catch path preserves `error.exitCode` for every `isMigrateFailure(error)` (`1`, `2`, `3`, `4`) and emits zero stdout when throwing exit `4`.
- `migrate-vector-settle.test.ts` keeps namespace imports, restores `globalThis.fetch`/`process.env`/`stdout`/`stderr` in `finally`, and never permits non-loopback network requests.
- Zero `any`, `@ts-ignore`, `@ts-expect-error`, or Postgres/local-fleet imports appear in `reembed.ts`, `migrate.ts`, or the new test blocks.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** MOVE-014 (destination-only vectors report, CLI exit handling, and local-D1 provenance controls that this fix repairs), FIX-MOVE-014-GATE (committed provenance gate binding already landed on TASK-MOVE-014.md that must remain preserved)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "fixtures": {},
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/load/reembed.ts (MODIFY)",
      "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
      "packages/platform/tests/unit/migrate-vector-settle.test.ts (MODIFY)",
      "packages/platform/tests/integration/migrate/load-reembed.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (Historical FIX-RH-05 standing 39-case pin analyzer must remain untouched and pass as-is.)",
      "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (Completed MOVE-014 and FIX-MOVE-014-GATE unit/contract suite must remain untouched and pass as-is.)",
      "packages/platform/tests/unit/migrate-known-answer-judgment.test.ts (Single migrate registry verification suite must remain untouched and pass as-is.)",
      "packages/platform/src/migrate/parity.ts (Parity mismatch count formatting is tracked separately under F-003 and is outside this task.)",
      "packages/platform/src/inference/** (Local inference/telemetry modules are never imported or changed by migration vector verification.)",
      "packages/archive/** (Archive D1 migrations, Workers AI embedding worker, and runtime must remain untouched.)",
      ".spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (Prior completed task contract and handoff must remain byte-identical.)",
      ".spec/tasks/oc-move-known-worked/TASK-FIX-MOVE-014-GATE.md (Prior completed task contract and handoff must remain byte-identical.)",
      ".spec/tasks/oc-move-known-worked/TASK-FIX-RH-05.md (Historical landed FIX-RH-05 task contract at 721237ed48373279c7f5ba2a3b12ea1bc21456f4 must remain byte-identical.)",
      ".spec/tasks/oc-move-known-worked/SPRINT.md (Sprint index and all 32 Human Testing Gate steps are updated only by planner publication, never by the implementer.)",
      ".spec/tasks/oc-move-known-worked/human-flows.json (Locked flow manifest is read-only and must remain byte-identical.)",
      ".spec/outcomes/oc-move-known-worked/human-flows.json (Outcome locked flow manifest is read-only and must remain byte-identical.)",
      ".spec/state.json (Outcome state is owned by the runner and outcome-state CLI.)"
    ]
  },
  "requirements": [
    {
      "description": "GIVEN a run-owned local Cloudflare D1 migrated with archive migrations 0001-0003 via pinned wrangler and loaded with 40 real PRD documents (139 passages) via importExport and enqueueEmbeddingBackfill with DATABASE_URL unset and PGHOST=192.0.2.1 while EMBEDDING_PROVENANCE_SUMMARY_SQL keeps AND j.embedding_space_id = ? and all three space.spaceId bind parameters WHEN FIX-RH-02-LOCAL executes Control 4b (missingVector 138/139, extraVector 140/139), Control 5 (foreign space 'openai-text-embedding-3-small'), and Control 6 (NULL embedding_space_id) and is challenged by the exact disposable Probe M1 SQL mutation THEN unmodified production SQL passes exit 0 asserting embeddedDocuments === 39 and exact 'made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 39 of 40 documents embedded in that space' in both foreign-space and NULL-space controls plus 'vectors: 138 of 139 passages, missing 1, extra 0' and 'vectors: 140 of 139 passages, missing 0, extra 1' beside clean 'vectors: 139 of 139 passages, missing 0, extra 0', while removing AND j.embedding_space_id = ? and its first bind fails FIX-RH-02-LOCAL with exit 1 before restoration.",
      "flow_ref": null,
      "given": "A run-owned local Cloudflare D1 migrated with archive migrations `0001`-`0003` via pinned `wrangler d1 migrations apply --local` and loaded with 40 real PRD documents (139 passages) via `importExport` and `enqueueEmbeddingBackfill`, running with `DATABASE_URL` unset and `PGHOST=192.0.2.1`, while `EMBEDDING_PROVENANCE_SUMMARY_SQL` retains `AND j.embedding_space_id = ?` (`reembed.ts:806`) and all three `space.spaceId` bind parameters (`reembed.ts:871`).",
      "id": "AC-1",
      "maps_to_ac": null,
      "name": "Tighten real local-D1 foreign-space and NULL-space provenance controls and unequal-count verification without altering production SQL",
      "positive_example": "On real local D1 with 40 documents (139 passages), Control 5 (`openai-text-embedding-3-small`) and Control 6 (`NULL` space) each assert `provenance.embeddedDocuments === 39`, `report.embeddedDocuments === 39`, `json.embedded_documents === 39`, and `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 39 of 40 documents embedded in that space`; `missingVector` asserts `vectors: 138 of 139 passages, missing 1, extra 0`; `extraVector` asserts `vectors: 140 of 139 passages, missing 0, extra 1`; disposable Probe M1 SQL mutation fails `FIX-RH-02-LOCAL` (exit 1); restored production SQL passes `FIX-RH-02-LOCAL` (exit 0).",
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
          "range": "Real local Cloudflare D1 migrated with 0001-0003 and seeded with 40 real PRD documents (139 passages), verified green on production SQL and red under disposable Probe M1 SQL mutation"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Run FIX-RH-02-LOCAL against real local D1 loaded with 40 documents (139 passages) through Control 4b (missingVector 138/139, extraVector 140/139), Control 5 (1 job updated to 'openai-text-embedding-3-small'), and Control 6 (1 job updated to embedding_space_id = NULL) with DATABASE_URL unset and PGHOST=192.0.2.1.",
                "Temporarily apply the exact disposable Probe M1 SQL mutation (remove AND j.embedding_space_id = ? at reembed.ts:806 and its first space.spaceId bind at reembed.ts:871), run FIX-RH-02-LOCAL to confirm exit 1 failure, restore both lines verbatim, and re-run FIX-RH-02-LOCAL to confirm exit 0."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "Control 5 (foreign space) and Control 6 (NULL space) never accept embeddedDocuments === 40 or '40 of 40 documents embedded in that space', never print 'none in any other', and never exit 0.",
                "No 'local-fleet' line, no 'embedding window:' line, no 'local_fleet_*' JSON key, and no inverted 'vectors: 139 of 138 passages' or 'vectors: 139 of 140 passages' summary appears."
              ],
              "must_observe": [
                "Control 5 ('openai-text-embedding-3-small') and Control 6 (NULL embedding_space_id) each observe provenance.embeddedDocuments === 39, report.embeddedDocuments === 39, json.embedded_documents === 39, report.madeBy and human containing 'made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 39 of 40 documents embedded in that space', json.made_by === report.madeBy, reason === 'embedding_space_mismatch', and exitCode === 1.",
                "Control 4b observes 'vectors: 138 of 139 passages, missing 1, extra 0' (json.vectors === 138, json.passages === 139) for missingVector and 'vectors: 140 of 139 passages, missing 0, extra 1' (json.vectors === 140, json.passages === 139) for extraVector beside clean 'vectors: 139 of 139 passages, missing 0, extra 0' (exitCode === 0).",
                "Disposable Probe M1 SQL mutation fails FIX-RH-02-LOCAL with exit 1 rejecting false 40 (40 of 40), and restoring reembed.ts:806,871 verbatim returns FIX-RH-02-LOCAL to 4 passed | 4 skipped (exit 0)."
              ]
            },
            "start_state": {
              "description": "Run-owned local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003), loaded with 40 real PRD documents and 139 passages via importExport and enqueueEmbeddingBackfill, with DATABASE_URL unset and PGHOST=192.0.2.1.",
              "seed_method": "migration_fixture"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout",
            "db_query"
          ],
          "required_capture": true
        },
        "given": "Real local Cloudflare D1 migrated with 0001-0003 and loaded with 40 real PRD documents (139 passages) with DATABASE_URL unset and PGHOST=192.0.2.1.",
        "id": "FIX-MOVE-014-VECTOR-OUTPUT/AC-1",
        "negative_control": {
          "would_fail_if": [
            "Remove AND j.embedding_space_id = ? at reembed.ts:806 and its matching first bind at reembed.ts:871 (Probe M1): embeddedDocuments becomes 40 and madeBy prints '40 of 40 documents embedded in that space', failing Control 5 and Control 6 in FIX-RH-02-LOCAL.",
            "Omit embeddedDocuments or '39 of 40' assertions in Control 5 or Control 6: Probe M1 survives with exit 0 instead of failing.",
            "Leave vectorReport interpolating passageIds.length before indexIds.length: Control 4b missingVector emits '139 of 138' and extraVector emits '139 of 140', failing the unequal-count assertions."
          ]
        },
        "primary": true,
        "test_tier": "integration",
        "then": "Control 5 and Control 6 assert embeddedDocuments === 39 and '39 of 40 documents embedded in that space' on real local D1, Control 4b asserts 138/139 and 140/139 vector lines beside clean 139/139, disposable Probe M1 SQL mutation fails exit 1, and restored production SQL passes exit 0.",
        "tier": "visible",
        "verification_service": "Real local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003) and loaded with 40 real PRD documents (139 passages) via importExport and enqueueEmbeddingBackfill with DATABASE_URL unset and PGHOST=192.0.2.1",
        "when": "FIX-RH-02-LOCAL evaluates real local D1 Controls 4b, 5, and 6 on intact production SQL and against the disposable Probe M1 SQL mutation."
      },
      "test_file": "packages/platform/tests/integration/migrate/load-reembed.test.ts",
      "test_function": "FIX-RH-02-LOCAL",
      "test_tier": "integration",
      "then": "With production SQL intact, `FIX-RH-02-LOCAL` exits 0 (`4 passed | 4 skipped`): Control 5 and Control 6 each assert `provenance.embeddedDocuments === 39`, `report.embeddedDocuments === 39`, `json.embedded_documents === 39`, `report.madeBy` and `human` containing `made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 39 of 40 documents embedded in that space`, and `json.made_by === report.madeBy`, while `missingVector` emits `vectors: 138 of 139 passages, missing 1, extra 0` (`json.vectors === 138`, `json.passages === 139`) and `extraVector` emits `vectors: 140 of 139 passages, missing 0, extra 1` (`json.vectors === 140`, `json.passages === 139`) beside clean `vectors: 139 of 139 passages, missing 0, extra 0`; under the disposable M1 SQL mutation, `FIX-RH-02-LOCAL` FAILS with exit 1 rejecting the false `40` (`40 of 40`) count before `reembed.ts:806,871` are restored verbatim.",
      "type": "acceptance_criterion",
      "verification_service": "Real local Cloudflare D1 migrated via pinned wrangler d1 migrations apply --local (0001-0003) and loaded with 40 real PRD documents (139 passages) via importExport and enqueueEmbeddingBackfill with DATABASE_URL unset and PGHOST=192.0.2.1",
      "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/load-reembed.test.ts -t \"FIX-RH-02-LOCAL\"",
      "when": "`FIX-RH-02-LOCAL` executes Control 4b (`missingVector` with 138 of 139 vectors, `extraVector` with 140 of 139 vectors), Control 5 (1 of 40 complete jobs set to `'openai-text-embedding-3-small'`), and Control 6 (1 of 40 complete jobs set to `embedding_space_id = NULL`), and is also exercised against the exact disposable Probe M1 SQL mutation (removing `AND j.embedding_space_id = ?` at `reembed.ts:806` and its first bind at `reembed.ts:871`) before restoring both lines verbatim."
    },
    {
      "description": "GIVEN vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport receiving unequal vector/passage totals (1/2, 3/2, 0/11895) alongside equal-count settled (11895/11895) and swapped (2/2) controls WHEN FIX-MOVE-014-VECTOR-OUTPUT summary counts runs RED before editing reembed.ts:1158-1160 and GREEN after rendering facts.indexIds.length before facts.passageIds.length THEN RED fails observing reversed 'vectors: 2 of 1 passages' and GREEN passes emitting exact unformatted 'vectors: 1 of 2 passages, missing 1, extra 0', 'vectors: 3 of 2 passages, missing 0, extra 1', 'vectors: 0 of 11895 passages, missing 11895, extra 0', and unchanged equal-count 'vectors: 11895 of 11895 passages, missing 0, extra 0' with exact matching JSON counts, single-emission emitVectorsReport, intact vectorVerdict precedence, and zero local-fleet output.",
      "flow_ref": null,
      "given": "`vectorReport`, `verifyRemoteVectors`, `vectorsReportJson`, and `emitVectorsReport` receiving settled and unsettled observations with unequal vector/passage totals (1 vector for 2 passages, 3 vectors for 2 passages, 0 vectors for 11,895 passages) alongside equal-count settled (11,895 of 11,895) and equal-count swapped (2 of 2 with 1 missing and 1 extra) controls.",
      "id": "AC-2",
      "maps_to_ac": null,
      "name": "Render observed vectors before total passages in unequal-count human summaries while leaving equal-count output, JSON values, and verdict precedence intact",
      "positive_example": "`vectorReport` and `verifyRemoteVectors` emit `vectors: 1 of 2 passages, missing 1, extra 0` (`vectors: 1, passages: 2, exit_code: 1`), `vectors: 3 of 2 passages, missing 0, extra 1` (`vectors: 3, passages: 2, exit_code: 1`), `vectors: 0 of 11895 passages, missing 11895, extra 0` (`vectors: 0, passages: 11895, exit_code: 1`), and unchanged equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0` (`exit_code: 0`).",
      "primary": false,
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-VECTOR-OUTPUT summary counts"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"FIX-MOVE-014-VECTOR-OUTPUT summary counts\""
          ],
          "range": "Direct Vitest unit verification of vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport on unequal (1/2, 3/2, 0/11895), equal (11895/11895), and swapped (2/2) vector/passage counts"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Call vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport with 1 vector for 2 passages (missing 1), 3 vectors for 2 passages (extra 1), 0 vectors for 11895 passages (missing 11895), 2 swapped vectors for 2 passages (missing 1, extra 1), and 11895 settled vectors for 11895 passages.",
                "Assert exact human summary lines emitted once, exact JSON vectors/passages/missing/extra/reason/exit_code parity, and unchanged equal-count gate step 19 lines."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No reversed human summary such as 'vectors: 2 of 1 passages', 'vectors: 2 of 3 passages', or 'vectors: 11895 of 0 passages' appears.",
                "No comma formatting in the 'vectors:' line (never '11,895 of 11,895'), no 'local-fleet' or 'local_fleet_*' output, and no duplicate line emission (0 extra copies)."
              ],
              "must_observe": [
                "Missing-1 case emits 'vectors: 1 of 2 passages, missing 1, extra 0' and JSON { vectors: 1, passages: 2, exit_code: 1, reason: 'missing_vectors' }.",
                "Extra-1 case emits 'vectors: 3 of 2 passages, missing 0, extra 1' and JSON { vectors: 3, passages: 2, exit_code: 1, reason: 'extra_vectors' }.",
                "In-progress 0-of-11895 case emits unformatted 'vectors: 0 of 11895 passages, missing 11895, extra 0' and JSON { vectors: 0, passages: 11895, exit_code: 1 }, while clean 11895-of-11895 emits unchanged 'vectors: 11895 of 11895 passages, missing 0, extra 0' and exit_code: 0."
              ]
            },
            "start_state": {
              "description": "Production vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport exports invoked with unequal (1/2, 3/2, 0/11895) and equal (11895/11895) passage/index ID sets where base reembed.ts:1158-1160 initially reverses passageIds.length and indexIds.length.",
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
        "given": "Real vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport exports with unequal and equal vector/passage sets.",
        "id": "FIX-MOVE-014-VECTOR-OUTPUT/AC-2",
        "negative_control": {
          "would_fail_if": [
            "Leave reembed.ts:1158-1160 unchanged (passageIds.length before indexIds.length): unequal-count cases print 'vectors: 2 of 1 passages', 'vectors: 2 of 3 passages', and 'vectors: 11895 of 0 passages', failing immediately.",
            "Swap report.vectors and report.passages or format integers with commas in the vectors summary line: JSON field assertions and unformatted '0 of 11895' / '11895 of 11895' assertions fail."
          ]
        },
        "primary": false,
        "test_tier": "unit",
        "then": "Unequal-count reports render observed vectors before total passages with matching JSON values while equal-count output, single-emission output, and vectorVerdict precedence stay unchanged.",
        "tier": "visible",
        "unit_test_justified": true,
        "verification_service": "Real vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport exports in packages/platform/src/migrate/load/reembed.ts and packages/platform/src/cli/commands/migrate.ts under Vitest unit lane",
        "when": "FIX-MOVE-014-VECTOR-OUTPUT summary counts evaluates unequal and equal vector/passage observations through vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport."
      },
      "test_file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
      "test_function": "FIX-MOVE-014-VECTOR-OUTPUT summary counts",
      "test_tier": "unit",
      "then": "RED run fails against unmodified `reembed.ts` (which emits reversed `vectors: 2 of 1 passages, missing 1, extra 0` and `vectors: 2 of 3 passages, missing 0, extra 1`); GREEN run exits 0 emitting unformatted `vectors: 1 of 2 passages, missing 1, extra 0` (JSON `vectors: 1, passages: 2, exit_code: 1`), `vectors: 3 of 2 passages, missing 0, extra 1` (JSON `vectors: 3, passages: 2, exit_code: 1`), `vectors: 0 of 11895 passages, missing 11895, extra 0` (JSON `vectors: 0, passages: 11895, exit_code: 1`), and unchanged equal-count `vectors: 11895 of 11895 passages, missing 0, extra 0` (`exit_code: 0`) with single-emission `emitVectorsReport`, intact `vectorVerdict` precedence, and zero `local-fleet`/`local_fleet_*` output.",
      "type": "acceptance_criterion",
      "verification_service": "Real vectorReport, verifyRemoteVectors, vectorsReportJson, and emitVectorsReport exports in packages/platform/src/migrate/load/reembed.ts and packages/platform/src/cli/commands/migrate.ts under Vitest unit lane",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"FIX-MOVE-014-VECTOR-OUTPUT summary counts\"",
      "when": "`FIX-MOVE-014-VECTOR-OUTPUT summary counts` (and tightened `missingOne`/`extraOne` cases in `vectorReport`) runs RED before editing `reembed.ts:1158-1160` and GREEN after changing `summary` to interpolate `facts.indexIds.length` before `facts.passageIds.length`."
    },
    {
      "description": "GIVEN a run-owned isolated private --config and matching HOLO_MIGRATE_EXPECTED_TARGET inside withoutCloudCredentials paired with a loopback 127.0.0.1 HTTP 400 D1 server and the narrow exported runVectors(context, deps) boundary WHEN FIX-MOVE-014-VECTOR-OUTPUT exit classification dispatches real runMigrateGroup(['vectors', '--env', 'rehearsal', '--config', ...]) and exercises runVectors across CF_API_SQL, CF_API_REQUEST, CF_API_AUTH, CF_API_UNAVAILABLE, SyntaxError, untyped Error, explicitly typed MigrateError/isMigrateFailure (1/2/3/4), preflight refusals (2), completed incomplete comparison (1), and clean settled comparison (0) THEN RED fails on unmodified migrate.ts returning 1 on loopback CF_API_SQL and GREEN passes returning 4 with stderr detail and empty stdout, classifying all non-MigrateFailure thrown errors as exit 4 while preserving typed exits, refusal exit 2, completed incomplete exit 1, clean exit 0, and single MIGRATE_SUBCOMMANDS registry.",
      "flow_ref": null,
      "given": "A run-owned isolated private `--config` and matching `HOLO_MIGRATE_EXPECTED_TARGET` inside `withoutCloudCredentials` (no hosted credentials or outbound network), paired with a loopback `127.0.0.1` HTTP server returning D1 HTTP 400 SQL errors (`CF_API_SQL`) and the narrow exported `runVectors(context, deps)` boundary registered in `MIGRATE_SUBCOMMANDS`.",
      "id": "AC-3",
      "maps_to_ac": null,
      "name": "Classify thrown unreadable D1/index failures in holo migrate vectors as exit 4 while preserving typed exits, exit 2 refusals, exit 1 incomplete reports, and exit 0 clean reports",
      "positive_example": "Real `runMigrateGroup(['vectors', '--env', 'rehearsal', '--config', ...])` against loopback HTTP 400 D1 (`CF_API_SQL`) returns `4` with `CF_API_SQL` on stderr and empty stdout; `runVectors` throws `MigrateError` exit `4` on `CF_API_SQL`, `CF_API_REQUEST`, `CF_API_AUTH`, `CF_API_UNAVAILABLE`, `SyntaxError`, and generic `Error`, preserves exact `error.exitCode` (`1`/`2`/`3`/`4`) for `MigrateError`/`isMigrateFailure`, returns `2` on refusals, returns `1` on completed incomplete comparisons, and returns `0` on clean settled comparisons.",
      "primary": false,
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-VECTOR-OUTPUT exit classification"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"FIX-MOVE-014-VECTOR-OUTPUT exit classification\""
          ],
          "range": "Real runMigrateGroup dispatch over a local 127.0.0.1 loopback HTTP 400 D1 server inside withoutCloudCredentials plus direct runVectors(context, deps) classification matrix across exits 0, 1, 2, 3, and 4"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Start a local 127.0.0.1 HTTP server answering HTTP 400 D1 SQL error ('no such column: embedding_space_id') and dispatch real runMigrateGroup(['vectors', '--env', 'rehearsal', '--config', configPath]) inside withoutCloudCredentials with a valid private --config and matching HOLO_MIGRATE_EXPECTED_TARGET, plus preflight refusals (--env production, mismatched --config) and missing credentials (CF_API_AUTH).",
                "Invoke exported runVectors(context, deps) across CfApiError ('CF_API_SQL', 'CF_API_REQUEST', 'CF_API_AUTH', 'CF_API_UNAVAILABLE'), SyntaxError, generic Error, explicit MigrateError (exits 1, 2, 3, 4) and custom isMigrateFailure ({ exitCode: 2 }), preflight refusals (exit 2, verify called 0 times), completed incomplete vectorReport (exit 1 with corrected 'vectors: 1 of 2 passages, missing 1, extra 0'), and clean settled vectorReport (exit 0)."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No thrown unreadable D1/index/parse failure ('CF_API_SQL', 'CF_API_REQUEST', 'SyntaxError', untyped Error) ever returns exit 1 (notDone) or writes any report lines to stdout (0 stdout bytes).",
                "No outbound non-loopback network request occurs, no second subcommand registry is introduced, and no refusal (--env production / mismatched --config) calls verify (0 calls)."
              ],
              "must_observe": [
                "Real runMigrateGroup against loopback HTTP 400 D1 returns exit 4 (MIGRATE_EXIT.couldNotCheck), writes 'CF_API_SQL' and 'no such column: embedding_space_id' to stderr, writes '' to stdout, and hits '/accounts/<run-account>/d1/database/<run-db-id>/query'.",
                "runVectors throws MigrateError with exitCode === 4 and empty stdout for CF_API_SQL, CF_API_REQUEST, CF_API_AUTH, CF_API_UNAVAILABLE, SyntaxError, and untyped Error, while preserving exact exitCode (1, 2, 3, 4) for every isMigrateFailure(error).",
                "Preflight/target refusals return exit 2 with 0 verify calls, actual completed incomplete comparison returns exit 1 emitting 'vectors: 1 of 2 passages, missing 1, extra 0' (JSON vectors: 1, passages: 2, exit_code: 1), and clean settled comparison returns exit 0."
              ]
            },
            "start_state": {
              "description": "Isolated temp private --config with matching HOLO_MIGRATE_EXPECTED_TARGET inside withoutCloudCredentials and a loopback 127.0.0.1 HTTP server returning D1 HTTP 400 SQL errors, where base migrate.ts:1074-1082 initially maps CF_API_SQL, CF_API_REQUEST, and SyntaxError to exit 1.",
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
        "given": "Isolated private --config + HOLO_MIGRATE_EXPECTED_TARGET inside withoutCloudCredentials, local 127.0.0.1 loopback HTTP 400 D1 server, and exported runVectors boundary.",
        "id": "FIX-MOVE-014-VECTOR-OUTPUT/AC-3",
        "negative_control": {
          "would_fail_if": [
            "Leave migrate.ts:1074-1082 unchanged (defaulting non-CF_API_AUTH/CF_API_UNAVAILABLE errors to MIGRATE_EXIT.notDone = 1): real runMigrateGroup returns 1 on loopback CF_API_SQL and runVectors throws exit 1 on CF_API_SQL, CF_API_REQUEST, and SyntaxError, failing immediately.",
            "Drop the isMigrateFailure(error) guard in runVectors catch: explicitly typed MigrateError exits (1, 2, 3) are overwritten with 4, failing the typed-error preservation assertions.",
            "Convert completed incomplete vectorReport returns into exit 4 or suppress preflight refusals: the completed incomplete exit 1 and refusal exit 2 assertions fail."
          ]
        },
        "primary": false,
        "test_tier": "unit",
        "then": "Unreadable D1/index/parse errors in vectors return/throw exit 4 with empty stdout while typed exits (1/2/3/4), preflight refusals (2), completed incomplete comparisons (1), and clean settled comparisons (0) remain intact.",
        "tier": "visible",
        "unit_test_justified": true,
        "verification_service": "Real runMigrateGroup CLI dispatch over a local 127.0.0.1 loopback HTTP D1 server inside withoutCloudCredentials plus narrow exported runVectors boundary in packages/platform/src/cli/commands/migrate.ts under Vitest unit lane",
        "when": "FIX-MOVE-014-VECTOR-OUTPUT exit classification exercises real runMigrateGroup loopback D1 failures and runVectors across exits 0, 1, 2, 3, and 4."
      },
      "test_file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
      "test_function": "FIX-MOVE-014-VECTOR-OUTPUT exit classification",
      "test_tier": "unit",
      "then": "RED run fails against unmodified `migrate.ts` (real `runMigrateGroup` returns `1` on loopback D1 HTTP 400 `CF_API_SQL`); GREEN run exits 0 proving real `runMigrateGroup` returns `4` (`MIGRATE_EXIT.couldNotCheck`) with `CF_API_SQL` on stderr and empty stdout, `runVectors` classifies every non-`MigrateFailure` thrown check failure as `MigrateError` with `exitCode === 4` and zero stdout, preserves exact `error.exitCode` (`1`, `2`, `3`, `4`) for every `isMigrateFailure(error)`, returns `2` on preflight/target refusals without running checks, returns `1` with emitted report on completed incomplete comparisons, and returns `0` with emitted report on clean settled comparisons, leaving `runMigrateGroup`'s fallback for other subcommands and `MIGRATE_SUBCOMMANDS` single-registry intact.",
      "type": "acceptance_criterion",
      "verification_service": "Real runMigrateGroup CLI dispatch over a local 127.0.0.1 loopback HTTP D1 server inside withoutCloudCredentials plus narrow exported runVectors boundary in packages/platform/src/cli/commands/migrate.ts under Vitest unit lane",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"FIX-MOVE-014-VECTOR-OUTPUT exit classification\"",
      "when": "`FIX-MOVE-014-VECTOR-OUTPUT exit classification` dispatches real `runMigrateGroup(['vectors', '--env', 'rehearsal', '--config', ...])` against the loopback HTTP 400 D1 server (plus `--env production`, mismatched `--config`, and missing credentials) and exercises `runVectors` across `CfApiError` (`CF_API_SQL`, `CF_API_REQUEST`, `CF_API_AUTH`, `CF_API_UNAVAILABLE`), `SyntaxError`, untyped `Error`, explicitly typed `MigrateError`/`isMigrateFailure` (`1`, `2`, `3`, `4`), preflight refusals (`2`), completed incomplete comparisons (`1`), and clean settled comparisons (`0`)."
    },
    {
      "description": "FIX-RH-02-LOCAL in packages/platform/tests/integration/migrate/load-reembed.test.ts asserts provenance.embeddedDocuments === 39, report.embeddedDocuments === 39, json.embedded_documents === 39, and exact 'made by: cf-bge-large-en-v1.5 (Workers AI) \u2014 39 of 40 documents embedded in that space' in both foreign-space and NULL-space controls, asserts 'vectors: 138 of 139 passages, missing 1, extra 0' and 'vectors: 140 of 139 passages, missing 0, extra 1' in missingVector and extraVector, fails exit 1 under disposable Probe M1 SQL mutation (reembed.ts:806,871), and passes exit 0 after restoring the SQL filter verbatim.",
      "id": "TC-1",
      "maps_to_ac": "AC-1",
      "positive_example": "With Probe M1 applied transiently to `reembed.ts:806,871`, `FIX-RH-02-LOCAL` fails exit 1 rejecting `40` (`40 of 40`) in Control 5/6; once restored verbatim, `FIX-RH-02-LOCAL` passes exit 0 (`4 passed | 4 skipped`).",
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
      "description": "FIX-MOVE-014-VECTOR-OUTPUT summary counts in packages/platform/tests/unit/migrate-vector-settle.test.ts fails RED on unmodified reembed.ts (reversed '2 of 1 passages') and passes GREEN asserting exact unformatted 'vectors: 1 of 2 passages, missing 1, extra 0', 'vectors: 3 of 2 passages, missing 0, extra 1', 'vectors: 0 of 11895 passages, missing 11895, extra 0', unchanged equal-count 'vectors: 11895 of 11895 passages, missing 0, extra 0', matching JSON counts, single-emission emitVectorsReport, and intact vectorVerdict precedence.",
      "id": "TC-2",
      "maps_to_ac": "AC-2",
      "positive_example": "Focused unit selector fails RED before editing `reembed.ts:1158-1160` and passes GREEN after swapping `indexIds.length` before `passageIds.length`.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-VECTOR-OUTPUT summary counts"
      },
      "test_file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
      "test_function": "FIX-MOVE-014-VECTOR-OUTPUT summary counts",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"FIX-MOVE-014-VECTOR-OUTPUT summary counts\""
    },
    {
      "description": "Existing vectorReport unit cases in packages/platform/tests/unit/migrate-vector-settle.test.ts (including tightened missingOne and extraOne plus settled 11895 of 11895 / 1,886 of 1,886, unsettled timeout, multi-space incomplete provenance, and emitVectorsReport checks) pass GREEN with zero regressions.",
      "id": "TC-3",
      "maps_to_ac": "AC-2",
      "positive_example": "All `vectorReport` cases in `migrate-vector-settle.test.ts` pass exit 0 with exact unequal and equal summary lines.",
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
      "description": "FIX-MOVE-014-VECTOR-OUTPUT exit classification in packages/platform/tests/unit/migrate-vector-settle.test.ts fails RED on unmodified migrate.ts (real runMigrateGroup returns 1 on loopback 127.0.0.1 HTTP 400 D1 CF_API_SQL) and passes GREEN proving exit 4 on loopback CF_API_SQL and missing credentials, exit 2 on refusals, and via runVectors(context, deps) exit 4 on CF_API_SQL/CF_API_REQUEST/CF_API_AUTH/CF_API_UNAVAILABLE/SyntaxError/untyped Error with zero stdout, preserved exits (1/2/3/4) for MigrateError/isMigrateFailure, exit 2 on refusals, exit 1 on completed incomplete comparisons, and exit 0 on clean settled comparisons.",
      "id": "TC-4",
      "maps_to_ac": "AC-3",
      "positive_example": "Loopback D1 HTTP 400 check fails RED (`expected 1 to be 4`) before editing `migrate.ts:1074-1082` and passes GREEN (`exit 4`) afterward alongside the full `runVectors` exit-code matrix.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-VECTOR-OUTPUT exit classification"
      },
      "test_file": "packages/platform/tests/unit/migrate-vector-settle.test.ts",
      "test_function": "FIX-MOVE-014-VECTOR-OUTPUT exit classification",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vector-settle.test.ts -t \"FIX-MOVE-014-VECTOR-OUTPUT exit classification\""
    },
    {
      "description": "Historical FIX-RH-05-LOCAL pinned launch (and LOAD-EMBED-NO-FLEET-IMPORT) in packages/platform/tests/integration/migrate/load-reembed.test.ts remain untouched and pass GREEN, confirming zero drift to FIX-RH-05 (721237ed48373279c7f5ba2a3b12ea1bc21456f4) pinned CLI launch controls or reembed.ts imports.",
      "id": "TC-5",
      "maps_to_ac": "AC-1",
      "positive_example": "`FIX-RH-05-LOCAL pinned launch` in `load-reembed.test.ts` exits 0 with zero edits to `cliEnv`, `runHolo`, or the poisoned-parent check.",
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
    "packages/platform/tests/integration/migrate/load-reembed.test.ts"
  ],
  "task_id": "FIX-MOVE-014-VECTOR-OUTPUT",
  "task_type": "FIX",
  "tdd_mode": "red_first",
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
  "task": "FIX-MOVE-014-VECTOR-OUTPUT",
  "commit_sha": "e87cbfeb3154e590d1c4b39fb359c97027fa7ae8",
  "done": "Fixed F-001 in packages/platform/src/migrate/load/reembed.ts so vectorReport renders observed vectors before total passages while preserving equal-count formatting, JSON fields, formatMadeByLine, vectorVerdict precedence, and verbatim EMBEDDING_PROVENANCE_SUMMARY_SQL; fixed F-002 in packages/platform/src/cli/commands/migrate.ts by exporting narrow VectorsCommandDeps ({ verify, emit, writeStderr }) and runVectors while keeping real process.env, resolveVectorsTarget, readEmbeddingSpace, MIGRATE_SUBCOMMANDS, and runMigrateGroup intact and classifying non-MigrateFailure thrown check failures as MIGRATE_EXIT.couldNotCheck (4) while preserving typed exits (1/2/3/4), preflight refusals (2), completed incomplete reports (1), and clean reports (0); and closed F-004 by tightening FIX-RH-02-LOCAL in packages/platform/tests/integration/migrate/load-reembed.test.ts to assert embeddedDocuments === 39 and exact 39-of-40 made-by text on foreign-space and NULL-space real local-D1 controls plus 138/139 and 140/139 unequal summary lines, verified RED under disposable Probe M1 SQL mutation and GREEN after verbatim restoration alongside all standing offline unit, integration, typecheck, Biome, and Fallow boundary checks.",
  "deviations": [
    "Narrowed exported VectorsCommandDeps in packages/platform/src/cli/commands/migrate.ts:1034-1038 to { verify, emit, writeStderr } per orchestrator review guidance so real process.env, resolveVectorsTarget, and readEmbeddingSpace stay live in runVectors."
  ],
  "concerns": [],
  "findings": [
    "fallow is not on the default shell PATH in this worker container (pnpm fallow:boundaries exited 127 with sh: 1: fallow: not found); running with cached /home/user/.npm/_npx/45ad2e1284f5718d/node_modules/.bin on PATH allowed the Lefthook repo-boundaries pre-commit hook and fallow dead-code --boundary-violations to pass with 0 issues."
  ],
  "scope_impact": [],
  "feedback": []
}
```
