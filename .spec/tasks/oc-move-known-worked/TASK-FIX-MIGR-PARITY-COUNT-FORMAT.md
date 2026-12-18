# FIX-MIGR-PARITY-COUNT-FORMAT: Format parity mismatch summary counts with formatCount to match gate steps 10 and 27

================================================================================
TASK: FIX-MIGR-PARITY-COUNT-FORMAT - Format parity mismatch summary counts with formatCount to match gate steps 10 and 27
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P1
POINTS:     2
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-move-known-worked
> Effort: 1 (Narrow two-file product and unit-regression fix: routes only the report-table count-mismatch clauses in `parityReasons` inside `packages/platform/src/migrate/parity.ts` through the already-imported `formatCount` from `export.ts` and pins Gate Steps 10 and 27 plus >=1,000 table-row count-mismatch boundaries with offline red-first unit tests in `packages/platform/tests/unit/migrate-parity-identity.test.ts`.)
> Covers: UC-MIGR-01/AC-3

RUNTIME_COMMANDS:
  test: pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts packages/platform/tests/unit/migrate-count-format.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts
  typecheck: pnpm -C packages/platform run typecheck
  lint: pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts
  verify: pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT"

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

The three count-mismatch clauses in `parityReasons` (`packages/platform/src/migrate/parity.ts:96, 112, 126`) that share the report table format their source and destination counts through the existing `formatCount` helper (`packages/platform/src/migrate/export.ts`) so `move: not done` lines and `parityJson(report).reasons` match `countTableLines` and Gate Steps 10 (`documents differ: source 1,886, destination 0`) and 27 (`file objects differ: source 1,155, destination 1,154`), while keeping the existing creation-writer, share-identity, vector-ID, and known-answer clauses, comparison order, exit codes, `parityJson` schema and numeric count fields, and all 32 locked gate steps untouched.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- UNIT_TEST_JUSTIFIED: `parityReasons`, `countTableLines`, `verdictLine`, `parityLines`, `parityJson`, and `formatCount` are pure deterministic functions with zero I/O, zero network, and zero database state; live end-to-end parity against Postgres, D1, R2, and Vectorize is covered by the locked flows in `packages/platform/tests/integration/migrate/counts.test.ts` and `share-links.test.ts` plus the 32-step Human Testing Gate. Adding red-first production-scale (`1,886` / `1,155` / `1,154` / `11,895` / `1,200`) unit cases in `packages/platform/tests/unit/migrate-parity-identity.test.ts` directly exercises the real `formatCount` formatter from `packages/platform/src/migrate/export.ts` with zero mocks or stubs.
- NEVER invent a second count formatter or edit `packages/platform/src/migrate/export.ts`; reuse the already-imported `formatCount` (`packages/platform/src/migrate/parity.ts:29`), and NEVER add a second stage or subcommand registry alongside `STAGES` or `MIGRATE_SUBCOMMANDS` (`packages/platform/AGENTS.md`).
- NEVER alter the existing creation-writer clause (`parity.ts:131-137`), share-identity clause (`parity.ts:98-105`), vector-ID clause (`parity.ts:114-120`), or known-answer clauses (`parity.ts:139-149`); NEVER alter comparison order (`COUNT_TYPES` table order -> `creationWriter` -> `searches`), `done` boolean semantics (`reasons.length === 0`), CLI exit codes (`0` done, `1` not done, `2` refused, `4` couldNotCheck), or `parityJson`'s JSON schema and numeric count fields (`parityJson` uses `report.reasons`, so count-mismatch text in `parityJson(report).reasons` matches the new comma-formatted human text while `counts[].source`/`destination`, `left_on_old_system[].count`, `creation_writer`, `share_links`, and `vectors` stay raw JSON numbers with identical keys).
- NEVER edit `packages/archive/**`, unrelated product modules (`packages/platform/src/migrate/export.ts`, `counts.ts`, `share-links.ts`, `known-answers.ts`, `packages/platform/src/cli/commands/migrate.ts`), unrelated flow/integration tests (`packages/platform/tests/integration/migrate/**`), standing unit test files (`migrate-count-format.test.ts`, `migrate-flow-evidence-paths.test.ts`, `migrate-known-answer-judgment.test.ts`, `migrate-vector-settle.test.ts`, `migrate-vectors-local-fleet.test.ts`), previous or sibling task Markdown (`TASK-MOVE-014.md`, `TASK-FIX-RH-05.md`, `TASK-FIX-MOVE-014-GATE.md`, `TASK-FIX-MOVE-014-VECTOR-OUTPUT.md`), `SPRINT.md`, `human-flows.json`, `.spec/outcomes/oc-move-known-worked/human-flows.json`, or `.spec/state.json`.
- NEVER commit `.kb-run-sprint/` files or `kb-prd-state/v1` `state.json` on the task branch, and NEVER run chargeable or remote operations (no Doppler secret fetches, no Cloudflare API calls, no SSH to `holocron`).

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Red-first tests `FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` and `FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches` in `packages/platform/tests/unit/migrate-parity-identity.test.ts` are watched FAIL (exit 1) against unmodified `packages/platform/src/migrate/parity.ts` (reproducing ungrouped `source 1886, destination 0`, `source 1155, destination 1154`, `source 1200, destination 1199`, and `source 11895, destination 11894`), then pass GREEN (exit 0) after editing only `packages/platform/src/migrate/parity.ts`.
- [ ] `parityReasons` in `packages/platform/src/migrate/parity.ts` formats ONLY the three report-table count-mismatch clauses (`share tokens` at line 96, `search vectors` at line 112, and `!row.same` rows including `documents` and `file objects` at line 126) via the existing `formatCount` from `./export.ts`, emitting exact `documents differ: source 1,886, destination 0` and `file objects differ: source 1,155, destination 1,154` in both human output and `parityJson(report).reasons`, while leaving `parityJson`'s schema and numeric count fields plus the creation-writer, share-identity, vector-ID, and known-answer clauses untouched.
- [ ] `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts packages/platform/tests/unit/migrate-count-format.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts` exits 0 with all 5 standing `search vectors — equal counts are not the same ids` cases, both new `FIX-MIGR-PARITY-COUNT-FORMAT` suites, all 5 `migrate-count-format.test.ts` cases, all 39 `migrate-flow-evidence-paths.test.ts` cases, and all 3 `migrate-known-answer-judgment.test.ts` cases passing.
- [ ] `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts`, and `pnpm fallow:boundaries` (or `npx --yes fallow@3.20.0 dead-code --boundary-violations` if `fallow` is not on PATH) exit 0.
- [ ] `git diff --name-only` contains ONLY `packages/platform/src/migrate/parity.ts` and `packages/platform/tests/unit/migrate-parity-identity.test.ts`.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: On candidate base `d7755659f96e1a39b5fe119a0dab9768b4498b07` (with historical `FIX-RH-05` landed at `721237ed48373279c7f5ba2a3b12ea1bc21456f4`, `MOVE-014` at `0d180e6b412790fc637d52998f2f1266b3644702`, and `FIX-MOVE-014-GATE` at `0b8c252ffcdf4e74d5c3543e39d00969cb522674`), the integrated Red-Hat review (`.kb-run-sprint/oc-move-known-worked/cycle-1/red-hat-report.md`, `sha256: c6bdc370fb7421fa6c3ddbe74681943b1c6e35a6f7f9e78cc27b95cfd3dee099`, finding `F-003` / `CHG-003`, sourced from `test-quality-reviewer` `TQ-006`) reproduced a formatting discrepancy in `packages/platform/src/migrate/parity.ts` (evidence `.kb-run-sprint/oc-move-known-worked/cycle-1/review-evidence-integrated/redhat-parity-format-reproduction.log`, `sha256: c7cfc74bad23830ea6695652b0e0710caedbbc18f88b8894274427c7bfc6980f`). Although `parity.ts:29` already imports `formatCount` from `./export.ts` and uses it in `countTableLines` (`parity.ts:160-161`), `parityReasons` (`parity.ts:96, 112, 126`) calls `String(row.source)` and `String(row.destination)` directly, emitting ungrouped `documents differ: source 1886, destination 0` and `file objects differ: source 1155, destination 1154` beside a comma-grouped table. Existing tests (`packages/platform/tests/integration/migrate/counts.test.ts` at 200 docs / 3 file objects and `packages/platform/tests/unit/migrate-parity-identity.test.ts` at 200 vectors) never exercised `>= 1,000` counts.

Gap: Accepted Human Testing Gate Step 10 (`.spec/tasks/oc-move-known-worked/SPRINT.md`) requires `move: not done — documents differ: source 1,886, destination 0` and Step 27 requires `move: not done — file objects differ: source 1,155, destination 1,154`. Current sprint task paths, host `holocron`, historical landing `721237ed48373279c7f5ba2a3b12ea1bc21456f4`, `human-flows.json`, and all 32 acceptance steps are fixed — no gate step wording changes. This additive FIX task switches ONLY the three report-table count-mismatch clauses in `parityReasons` (`parity.ts:96, 112, 126`) to the existing `formatCount` helper (leaving creation-writer, share-identity, vector-ID, and known-answer clauses untouched), keeps `parityJson`'s schema and numeric count fields identical while its `reasons` array mirrors the new human count-mismatch text from `report.reasons`, and adds red-first unit tests in `packages/platform/tests/unit/migrate-parity-identity.test.ts`.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: Format parity mismatch summary counts with formatCount so Gate Steps 10 and 27 verdicts agree with the table [PRIMARY]
  GIVEN: Production-scale `CountSides` and `KnownAnswerRun` fixtures modeled directly on Gate Step 10 (empty rehearsal archive beside the 1,886-document / 1,869-source / 11,895-passage / 0-attachment / 1,155-file-object / 72-share-token / 11,895-vector snapshot with 137 conversations, 1,171 chat messages, 164 citations left on the old system and 0 of 27 known-answer searches found) and Gate Step 27 (post-rehearsal archive with one deleted R2 file object leaving `file objects` at 1,155 source vs 1,154 destination while every other row and all 27 searches match).
  WHEN:  `FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` executes the real `parityReasons`, `countTableLines`, `verdictLine`, `parityLines`, `parityJson`, and `formatCount` (zero mocks) on both fixtures.
  THEN:  Gate Step 10 emits `documents differ: source 1,886, destination 0` as `reasons[0]` and a final `parityLines` verdict starting `move: not done — documents differ: source 1,886, destination 0` (with `sources`, `passages`, `file objects`, `share tokens`, `search vectors`, and `known-answer searches not passed` following in `COUNT_TYPES` order, every count agreeing with `countTableLines` via `formatCount`, and zero ungrouped `1886`/`1869`/`11895`/`1155` tokens); Gate Step 27 emits exact `['file objects differ: source 1,155, destination 1,154']` and exact final line `move: not done — file objects differ: source 1,155, destination 1,154` (zero ungrouped `1155`/`1154` tokens); and `parityJson(report)` carries the identical comma-formatted strings in `reasons` (`[...report.reasons]`) while preserving the exact JSON schema and raw integer count fields (`1886`, `0`, `1155`, `1154`) with `move: 'not done'`.

  TEST_TIER:             unit
  VERIFICATION_SERVICE:  Real packages/platform/src/migrate/parity.ts and packages/platform/src/migrate/export.ts (formatCount) pure functions executed under Vitest unit lane
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/unit/migrate-parity-identity.test.ts
  TEST_FUNCTION:         FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27
  VERIFY:                pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27"
  SCENARIO_SUMMARY:      Real parityReasons/countTableLines/verdictLine/parityLines/parityJson/formatCount on Gate Step 10 (1,886 vs 0) and Step 27 (1,155 vs 1,154) fixtures -> exact comma-grouped summary lines agreeing with table cells and parityJson.reasons, unchanged JSON schema and raw integer counts, and zero ungrouped numbers.

AC-2: Format the remaining report-table count-mismatch branches (share tokens and search vectors) with formatCount while preserving untouched clauses, small counts, JSON schema/numbers, and move: done
  GIVEN: `CountSides` and `KnownAnswerRun` fixtures covering the other two `parityReasons` count-mismatch branches that share the report table (`share tokens` 1,200 vs 1,199 at `parity.ts:96`; `search vectors` 11,895 vs 11,894 at `parity.ts:112`) alongside preservation fixtures for sub-1,000 table mismatches (`documents` 200 vs 0, `file objects` 3 vs 2, `search vectors` 200 vs 199), untouched non-table clauses (creation-writer `withWriter: 1` of `documents: 1886` keeping `creation writer recorded on 1 of 1886 imported documents (must be 0)`, equal-count share-identity `1 share link changed (listed above)`, equal-count vector-ID `search vectors differ: 1 passages have no vector, 1 vectors have no passage`, null and failed known-answer searches), and a fully matching production-scale rehearsal (`move: done`).
  WHEN:  `FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches` executes the real `parityReasons`, `countTableLines`, `verdictLine`, `parityLines`, `parityJson`, `vectorRow`, and `formatCount` across each fixture.
  THEN:  `share tokens` count mismatch emits `share tokens differ: source 1,200, destination 1,199` and `search vectors` count mismatch emits `search vectors differ: source 11,895, destination 11,894` in `parityReasons`, `verdictLine`, and `parityJson(report).reasons` (agreeing with `countTableLines` via `formatCount`, zero ungrouped `1200`/`1199`/`11895`/`11894` tokens); sub-1,000 clauses stay comma-free (`source 200, destination 0`, `source 3, destination 2`, `source 200, destination 199`); the existing creation-writer, share-identity, vector-ID, and known-answer clauses keep their exact untouched text and table-then-writer-then-searches order; `parityJson(report)` preserves its exact JSON key schema and raw integer count fields; and the matching production-scale rehearsal returns `reasons: []`, `done: true`, `verdictLine([]) === 'move: done'`, and `parityJson(report).move === 'done'`.

  TEST_TIER:             unit
  VERIFICATION_SERVICE:  Real packages/platform/src/migrate/parity.ts, export.ts (formatCount), and counts.ts (vectorRow) pure functions executed under Vitest unit lane
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/unit/migrate-parity-identity.test.ts
  TEST_FUNCTION:         FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches
  VERIFY:                pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches"
  SCENARIO_SUMMARY:      Real parityReasons/countTableLines/verdictLine/parityJson on >=1,000 share-token and search-vector count-mismatch rows plus preservation of untouched creation-writer, share-identity, vector-ID, and known-answer clauses, sub-1,000 counts, JSON schema/integers, and move: done.

Each AC's complete scenario lives once, in the REQUIREMENT-CONTRACT block at the end of this file.

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

- TC-1: `FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` fails RED before editing `packages/platform/src/migrate/parity.ts` (observing ungrouped `source 1886, destination 0` and `source 1155, destination 1154`) and passes GREEN after switching `parityReasons`'s table count-mismatch clauses to `formatCount`, proving Gate Step 10 (`documents differ: source 1,886, destination 0` in full `COUNT_TYPES` order), Gate Step 27 (`file objects differ: source 1,155, destination 1,154` as sole clause), table-to-summary count agreement via real `formatCount`, matching `parityJson(report).reasons`, and unchanged `parityJson` schema and numeric counts.
- TC-2: `FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches` fails RED before editing `packages/platform/src/migrate/parity.ts` (observing ungrouped `source 1200, destination 1199` and `source 11895, destination 11894`) and passes GREEN once the `share tokens` (`parity.ts:96`) and `search vectors` (`parity.ts:112`) count-mismatch clauses call `formatCount` (matching `countTableLines` and `parityJson(report).reasons`), while proving the existing creation-writer (`parity.ts:131-137`), share-identity (`parity.ts:98-105`), vector-ID (`parity.ts:114-120`), and known-answer (`parity.ts:139-149`) clauses remain untouched, sub-1,000 clauses stay comma-free, `parityJson` keeps its exact schema and raw numeric count fields, and clean production-scale `move: done` stays intact.
- TC-3: All 5 standing unit cases in `search vectors — equal counts are not the same ids` inside `packages/platform/tests/unit/migrate-parity-identity.test.ts` remain unmodified and exit 0 with 0 skipped.

--------------------------------------------------------------------------------
VERIFICATION HOSTS (where each check runs)
--------------------------------------------------------------------------------

- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27"`: portable (pure unit test over real `parity.ts` and `formatCount`; no Postgres, no Cloudflare token, no SSH); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-1 / TC-1
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches"`: portable (pure unit test over real `parity.ts`, `counts.ts`, and `formatCount`); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-2 / TC-2
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "search vectors — equal counts are not the same ids"`: portable (standing 5-case vector-identity unit suite); runs on linux-or-macos-task-worker; stage: this task; enforced by: TC-3
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts packages/platform/tests/unit/migrate-count-format.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`: portable (all relevant existing local migrate unit tests — `migrate-parity-identity.test.ts`, `migrate-count-format.test.ts`, 39-case `migrate-flow-evidence-paths.test.ts`, and `migrate-known-answer-judgment.test.ts` per `packages/platform/AGENTS.md` `Single migrate registry` rule); runs on linux-or-macos-task-worker; stage: this task; enforced by: runtime_commands.test
- `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts`, and `pnpm fallow:boundaries`: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: runtime_commands.typecheck / runtime_commands.lint / always
- Standing integration suites (`packages/platform/tests/integration/migrate/counts.test.ts`, `share-links.test.ts`, `load-reembed.test.ts`, `known-answers.test.ts`, `delta-time.test.ts`, `inventory.test.ts`) and live Human Testing Gate Steps 10 and 27: out of this offline task's execution scope (live Cloudflare/Postgres/fleet/SSH acceptance remains due at the Product Verification Gate; existing fixture counts `200`/`0` and `3`/`2` remain byte-identical under `formatCount`).

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- packages/platform/src/migrate/parity.ts (MODIFY)
- packages/platform/tests/unit/migrate-parity-identity.test.ts (MODIFY)

writeProhibited:
- packages/platform/src/migrate/export.ts — Existing `formatCount` integer formatter is the source of truth and must remain untouched.
- packages/platform/src/migrate/counts.ts — Row computation, vector identity detail, and share-link detail are outside this formatting fix.
- packages/platform/src/migrate/share-links.ts — Share-link comparison and 8-char token shortening are already verified and untouched.
- packages/platform/src/migrate/known-answers.ts — Known-answer search execution and thresholds are untouched.
- packages/platform/src/cli/commands/migrate.ts — CLI dispatch, `MIGRATE_SUBCOMMANDS` registry, and exit codes are untouched.
- packages/archive/** — Archive D1 schema, migrations, R2 bucket, and Workers AI embedding worker are untouched by this parity formatter fix.
- packages/platform/tests/unit/migrate-count-format.test.ts — Standing unit pin for `formatCount` must remain untouched and pass as-is.
- packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts — Standing 39-case static pin and evidence-path guard (`sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7`) must remain untouched and pass as-is.
- packages/platform/tests/unit/migrate-known-answer-judgment.test.ts — Standing registry and known-answer judgment unit guard must remain untouched and pass as-is.
- packages/platform/tests/unit/migrate-vector-settle.test.ts — Standing vector settlement unit suite is unrelated and must remain untouched.
- packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts — Standing `MOVE-014` and `FIX-MOVE-014-GATE` unit suite is unrelated and must remain untouched.
- packages/platform/tests/integration/migrate/** — Locked flow and integration suites (`counts.test.ts`, `share-links.test.ts`, `load-reembed.test.ts`, `known-answers.test.ts`, `delta-time.test.ts`, `inventory.test.ts`) are outside this task's write scope.
- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md — Completed `MOVE-014` task contract and handoff must remain byte-identical.
- .spec/tasks/oc-move-known-worked/TASK-FIX-RH-05.md — Historical `FIX-RH-05` task contract and landing `721237ed48373279c7f5ba2a3b12ea1bc21456f4` must remain untouched.
- .spec/tasks/oc-move-known-worked/TASK-FIX-MOVE-014-GATE.md — Completed `FIX-MOVE-014-GATE` task contract and handoff must remain byte-identical.
- .spec/tasks/oc-move-known-worked/TASK-FIX-MOVE-014-VECTOR-OUTPUT.md — Sibling task contract is outside this task's scope and must remain untouched.
- .spec/tasks/oc-move-known-worked/SPRINT.md — Sprint index and all 32 accepted Human Testing Gate steps are updated only by planner publication, never by the implementer.
- .spec/tasks/oc-move-known-worked/human-flows.json — Locked 6-flow manifest is read-only and must remain byte-identical.
- .spec/outcomes/oc-move-known-worked/human-flows.json — Outcome locked flow manifest is read-only and must remain byte-identical.
- .spec/state.json — Outcome state is owned by the runner and outcome-state CLI.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Follow strict RED -> GREEN -> REFACTOR TDD: add both new `describe` blocks in `packages/platform/tests/unit/migrate-parity-identity.test.ts` FIRST, run both AC-1 and AC-2 verify commands against unmodified `packages/platform/src/migrate/parity.ts` and capture real exit-1 RED output (confirming ungrouped `1886`, `1155`, `1154`, `1200`, `1199`, `11895`, `11894`), THEN update ONLY the three report-table count-mismatch clauses in `parityReasons` (`parity.ts:96, 112, 126`) to call `formatCount` and capture real exit-0 GREEN output.
- Keep the existing creation-writer (`parity.ts:131-137`), share-identity (`parity.ts:98-105`), vector-ID (`parity.ts:114-120`), and known-answer (`parity.ts:139-149`) clauses and `parityJson`'s JSON schema and numeric fields untouched, and keep all 5 standing tests in `describe('search vectors — equal counts are not the same ids', ...)` inside `packages/platform/tests/unit/migrate-parity-identity.test.ts` intact without weakening or deleting any assertion.
- Run all four standing unit checks (`migrate-parity-identity.test.ts`, `migrate-count-format.test.ts`, `migrate-flow-evidence-paths.test.ts`, `migrate-known-answer-judgment.test.ts`), confirm `migrate-flow-evidence-paths.test.ts` stays unchanged (`sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7`), and verify `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts`, and `pnpm fallow:boundaries` (or `npx --yes fallow@3.20.0 dead-code --boundary-violations` if `fallow` is absent from PATH) exit 0.
- Confirm `git diff --name-only` contains ONLY `packages/platform/src/migrate/parity.ts` and `packages/platform/tests/unit/migrate-parity-identity.test.ts` before committing.

Ask First:
- Changing any clause in `parityReasons` other than the three report-table count-mismatch branches (`parity.ts:96, 112, 126`).
- Touching any file outside the two `writeAllowed` paths.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- packages/platform/src/migrate/parity.ts (MODIFY): Updates ONLY the three report-table count-mismatch clauses in `parityReasons` (`share tokens` at line 96, `search vectors` at line 112, and `!row.same` rows including `documents`, `sources`, `passages`, `attachments`, and `file objects` at line 126) to format `row.source` and `row.destination` via the already-imported `formatCount` from `./export.ts` (optionally via a small private helper `countMismatchClause(row: CountRow)`). Because `parityJson` serializes `reasons: [...report.reasons]`, `parityJson(report).reasons` automatically carries the new comma-formatted count-mismatch text while the JSON schema and all numeric count fields stay identical. Creation-writer (`lines 131-137`), share-identity (`lines 98-105`), vector-ID (`lines 114-120`), known-answer (`lines 139-149`), `countTableLines`, `creationWriterLine`, `parityLines`, `parityJson`, and `checkParity` stay untouched.
- packages/platform/tests/unit/migrate-parity-identity.test.ts (MODIFY): Keeps the existing `PASSED_SEARCHES` / `sides` fixtures and all 5 standing `search vectors — equal counts are not the same ids` tests intact, and adds two red-first `describe` blocks (`FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` and `FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches`) exercising real `parityReasons`, `countTableLines`, `verdictLine`, `parityLines`, `parityJson`, `vectorRow`, and `formatCount` across realistic Gate Step 10 (`1,886` vs `0`), Gate Step 27 (`1,155` vs `1,154`), `>= 1,000` `share tokens` (`1,200` vs `1,199`) and `search vectors` (`11,895` vs `11,894`) count mismatches, sub-1,000 counts, untouched creation-writer/share-identity/vector-ID/known-answer clauses, `parityJson` schema/numeric count preservation alongside formatted `reasons`, and matching rehearsal (`move: done`) fixtures.

--------------------------------------------------------------------------------
CODING STANDARDS
--------------------------------------------------------------------------------

- Strict TypeScript with zero `any`, zero `@ts-ignore`, and zero `@ts-expect-error`; use the existing exported types (`CountRow`, `CountSides`, `LeftBehindCount`, `VectorIdentity`, `KnownAnswerRun`, `ParityReport`) cleanly.
- Reuse the single canonical `formatCount` imported from `packages/platform/src/migrate/export.ts` (`parity.ts:29`); do NOT duplicate `toLocaleString('en-US')` or invent a second formatter.
- Keep unit tests completely real and unmocked: import and call the real functions from `../../src/migrate/parity.ts`, `../../src/migrate/counts.ts`, and `../../src/migrate/export.ts` with zero `vi.mock` or `vi.spyOn` stubs.
- Preserve Biome formatting (`pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts` exits 0) and keep `packages/platform/AGENTS.md` `Single migrate registry` untouched.

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS AND EVIDENCE GATES
--------------------------------------------------------------------------------

Follow `docs/kanban/TASK-TEMPLATE.md` § AGENT INSTRUCTIONS and § EVIDENCE GATES in the Brain checkout, plus these task-specific steps:

1. **RED phase (before editing `packages/platform/src/migrate/parity.ts`):**
   - Read `packages/platform/src/migrate/parity.ts` lines 26-36 and 81-288, `packages/platform/tests/unit/migrate-parity-identity.test.ts` lines 1-177, and `packages/platform/src/migrate/export.ts` lines 175-178.
   - Add `describe('FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27', ...)` and `describe('FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches', ...)` to `packages/platform/tests/unit/migrate-parity-identity.test.ts` reusing the existing `PASSED_SEARCHES` and `CountSides` fixture shapes and leaving all 5 existing `search vectors — equal counts are not the same ids` tests intact.
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27"` and `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches"` against unmodified `parity.ts` and capture real exit-1 RED failure logs showing ungrouped `source 1886, destination 0`, `source 1155, destination 1154`, `source 1200, destination 1199`, and `source 11895, destination 11894`.
2. **GREEN phase (minimal formatting fix in `parity.ts`):**
   - In `packages/platform/src/migrate/parity.ts`, replace `String(row.source)` / `String(row.destination)` ONLY in the three report-table count-mismatch branches of `parityReasons` (`share tokens` at line 96, `search vectors` at line 112, and `!row.same` at line 126 — optionally via a shared private helper `countMismatchClause(row: CountRow)`) with `formatCount(row.source)` / `formatCount(row.destination)`.
   - Leave lines 98-105 (`shareLinks` identity), 114-120 (`vectors` identity), 131-137 (`creationWriter`), 139-149 (`searches` clauses), `countTableLines`, `leftBehindLine`, `creationWriterLine`, `shareChangeLines`, `verdictLine`, `parityLines`, `parityJson`, and `checkParity` completely untouched.
   - Re-run both `FIX-MIGR-PARITY-COUNT-FORMAT` verify commands and the standing `search vectors — equal counts are not the same ids` command and capture real exit-0 GREEN output.
3. **Final verification (all offline, no credentials):**
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts packages/platform/tests/unit/migrate-count-format.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts`.
   - Run `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts`, and `pnpm fallow:boundaries` (falling back to `npx --yes fallow@3.20.0 dead-code --boundary-violations` if `fallow` is not on PATH).
   - Confirm `git diff --name-only` contains ONLY `packages/platform/src/migrate/parity.ts` and `packages/platform/tests/unit/migrate-parity-identity.test.ts`, and commit with a descriptive conventional commit message (e.g. `fix(migrate): format parity mismatch summary counts with formatCount (FIX-MIGR-PARITY-COUNT-FORMAT)`).

--------------------------------------------------------------------------------
READING LIST (max 5 files — canonical pattern first)
--------------------------------------------------------------------------------

1. packages/platform/src/migrate/parity.ts [PRIMARY PATTERN]
   - Lines: 26-36, 81-288
   - Focus: Existing `formatCount` import (`line 29`), `countTableLines` (`lines 155-174`), the three report-table count-mismatch clauses in `parityReasons` (`lines 96, 112, 126`) to update, the untouched creation-writer/share-identity/vector-ID/known-answer clauses (`lines 98-105, 114-120, 131-149`), and `parityJson` (`lines 252-288`, where `reasons: [...report.reasons]` mirrors the new human count-mismatch text while schema and numeric count fields stay identical).
2. packages/platform/tests/unit/migrate-parity-identity.test.ts
   - Lines: 1-177
   - Focus: Existing `UNIT_TEST_JUSTIFIED` rationale, `PASSED_SEARCHES` and `sides` helpers, and the 5 standing `search vectors — equal counts are not the same ids` cases to preserve intact.
3. packages/platform/src/migrate/export.ts
   - Lines: 175-178
   - Focus: Canonical `formatCount` implementation (`value.toLocaleString('en-US')`) — read-only source of truth.
4. packages/platform/tests/unit/migrate-count-format.test.ts
   - Lines: 1-42
   - Focus: Standing unit pin confirming `formatCount` behavior (`0`, `999`, `1,000`, `1,234,567`, `-1`) — read-only.
5. .spec/tasks/oc-move-known-worked/SPRINT.md
   - Lines: 85, 102
   - Focus: Locked Gate Step 10 (`move: not done — documents differ: source 1,886, destination 0`) and Gate Step 27 (`move: not done — file objects differ: source 1,155, destination 1,154`) literal expected observations — read-only.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Reformatting `parityReasons`'s creation-writer (`parity.ts:131-137`), share-identity (`parity.ts:98-105`), vector-ID (`parity.ts:114-120`), or known-answer (`parity.ts:139-149`) clauses, or changing `parityJson`'s JSON schema or numeric count field types.
- Modifying `packages/archive/**`, `packages/platform/src/migrate/export.ts`, `counts.ts`, `share-links.ts`, `known-answers.ts`, `packages/platform/src/cli/commands/migrate.ts`, or any other runtime file outside `packages/platform/src/migrate/parity.ts`.
- Modifying any unrelated unit test (`migrate-count-format.test.ts`, `migrate-flow-evidence-paths.test.ts`, `migrate-known-answer-judgment.test.ts`, `migrate-vector-settle.test.ts`, `migrate-vectors-local-fleet.test.ts`) or any integration/flow test under `packages/platform/tests/integration/migrate/**`.
- Modifying any previous or sibling task file (`TASK-MOVE-014.md`, `TASK-FIX-RH-05.md`, `TASK-FIX-MOVE-014-GATE.md`, `TASK-FIX-MOVE-014-VECTOR-OUTPUT.md`), `SPRINT.md`, `human-flows.json`, `.spec/outcomes/oc-move-known-worked/human-flows.json`, or `.spec/state.json`.
- Addressing sibling Red-Hat findings `F-001`, `F-002`, or `F-004`, or running chargeable/remote checks (Doppler, Cloudflare D1/R2/Vectorize, home inference fleet, or SSH to `holocron`).

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- `git diff --name-only` contains ONLY `packages/platform/src/migrate/parity.ts` and `packages/platform/tests/unit/migrate-parity-identity.test.ts`, and `git diff -- packages/platform/src/migrate/parity.ts` changes ONLY the three report-table count-mismatch clauses (`lines 96, 112, 126`, optionally via one shared helper), leaving creation-writer (`lines 131-137`), share-identity (`lines 98-105`), vector-ID (`lines 114-120`), known-answer (`lines 139-149`), and `parityJson` untouched.
- Independent mutation probe 1 (AC-1 / Gate Steps 10 & 27): temporarily reverting `formatCount` back to `String(...)` in `parityReasons`'s `!row.same` branch (`parity.ts:126` or its shared helper) fails `FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` (exit 1) on both `source 1,886, destination 0` and `source 1,155, destination 1,154`.
- Independent mutation probe 2 (AC-2 / remaining report-table count branches): temporarily reverting `formatCount` back to `String(...)` in `share tokens` (`parity.ts:96`) or `search vectors` (`parity.ts:112`) fails `FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches` (exit 1), confirming both remaining table-row count-mismatch clauses are non-vacuously tested.
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts packages/platform/tests/unit/migrate-count-format.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts packages/platform/tests/unit/migrate-known-answer-judgment.test.ts` exits 0 with 0 skipped and `migrate-flow-evidence-paths.test.ts` unchanged (`sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7`).
- `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/src/migrate/parity.ts packages/platform/tests/unit/migrate-parity-identity.test.ts`, and `pnpm fallow:boundaries` exit 0.

Should verify:
- `parity.ts` reuses the existing `formatCount` import from `./export.ts` with zero duplicated `toLocaleString` calls, zero mocks/stubs in `migrate-parity-identity.test.ts`, and zero `any`/`@ts-ignore`/`@ts-expect-error`.
- `parityJson(report).reasons` matches the new comma-formatted count-mismatch human text (since `parityJson` reads `report.reasons`) while `parityJson`'s key schema and raw integer count fields (`counts[].source`, `counts[].destination`, `left_on_old_system[].count`, `creation_writer`, `share_links`, `vectors`) remain unchanged.
- `packages/platform/AGENTS.md` `Single migrate registry` rule remains clean (`src/migrate/stage-list.ts`, `src/migrate/stages.ts`, and `src/cli/commands/migrate.ts` untouched, and `migrate-known-answer-judgment.test.ts` green).

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** MOVE-014 (completed sprint baseline on trunk whose destination-only migration runner and unit test harness remain intact)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "fixtures": {},
  "guardrails": {
    "write_allowed": [
      "packages/platform/src/migrate/parity.ts (MODIFY)",
      "packages/platform/tests/unit/migrate-parity-identity.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/src/migrate/export.ts (Existing formatCount integer formatter is the source of truth and must remain untouched.)",
      "packages/platform/src/migrate/counts.ts (Row computation, vector identity detail, and share-link detail are outside this formatting fix.)",
      "packages/platform/src/migrate/share-links.ts (Share-link comparison and 8-char token shortening are already verified and untouched.)",
      "packages/platform/src/migrate/known-answers.ts (Known-answer search execution and thresholds are untouched.)",
      "packages/platform/src/cli/commands/migrate.ts (CLI dispatch, MIGRATE_SUBCOMMANDS registry, and exit codes are untouched.)",
      "packages/archive/** (Archive D1 schema, migrations, R2 bucket, and Workers AI embedding worker are untouched by this parity formatter fix.)",
      "packages/platform/tests/unit/migrate-count-format.test.ts (Standing unit pin for formatCount must remain untouched and pass as-is.)",
      "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (Standing 39-case static pin and evidence-path guard must remain untouched and pass as-is.)",
      "packages/platform/tests/unit/migrate-known-answer-judgment.test.ts (Standing registry and known-answer judgment unit guard must remain untouched and pass as-is.)",
      "packages/platform/tests/unit/migrate-vector-settle.test.ts (Standing vector settlement unit suite is unrelated and must remain untouched.)",
      "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (Standing MOVE-014 and FIX-MOVE-014-GATE unit suite is unrelated and must remain untouched.)",
      "packages/platform/tests/integration/migrate/** (Locked flow and integration suites are outside this task's write scope.)",
      ".spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (Completed MOVE-014 task contract and handoff must remain byte-identical.)",
      ".spec/tasks/oc-move-known-worked/TASK-FIX-RH-05.md (Historical FIX-RH-05 task contract and landing 721237ed48373279c7f5ba2a3b12ea1bc21456f4 must remain untouched.)",
      ".spec/tasks/oc-move-known-worked/TASK-FIX-MOVE-014-GATE.md (Completed FIX-MOVE-014-GATE task contract and handoff must remain byte-identical.)",
      ".spec/tasks/oc-move-known-worked/TASK-FIX-MOVE-014-VECTOR-OUTPUT.md (Sibling task contract is outside this task's scope and must remain untouched.)",
      ".spec/tasks/oc-move-known-worked/SPRINT.md (Sprint index and all 32 accepted Human Testing Gate steps are updated only by planner publication, never by the implementer.)",
      ".spec/tasks/oc-move-known-worked/human-flows.json (Locked 6-flow manifest is read-only and must remain byte-identical.)",
      ".spec/outcomes/oc-move-known-worked/human-flows.json (Outcome locked flow manifest is read-only and must remain byte-identical.)",
      ".spec/state.json (Outcome state is owned by the runner and outcome-state CLI.)"
    ]
  },
  "requirements": [
    {
      "description": "GIVEN production-scale CountSides and KnownAnswerRun fixtures modeled directly on Gate Step 10 (documents 1,886 vs 0, sources 1,869 vs 0, passages 11,895 vs 0, attachments 0 vs 0, file objects 1,155 vs 0, share tokens 72 vs 0, search vectors 11,895 vs 0, 0 of 27 searches found) and Gate Step 27 (one deleted R2 file object leaving file objects 1,155 vs 1,154 with all other rows and 27 searches matching) WHEN FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27 runs real parityReasons, countTableLines, verdictLine, parityLines, parityJson, and formatCount THEN Gate Step 10 emits 'documents differ: source 1,886, destination 0' first and a final verdict starting 'move: not done — documents differ: source 1,886, destination 0' with all differing rows formatted identically to countTableLines in COUNT_TYPES order, Gate Step 27 emits exact ['file objects differ: source 1,155, destination 1,154'] and exact final line 'move: not done — file objects differ: source 1,155, destination 1,154', zero ungrouped count tokens appear, and parityJson(report) carries those exact formatted count-mismatch strings in reasons while keeping its exact JSON schema and raw integer count fields with move: 'not done'.",
      "flow_ref": null,
      "given": "Production-scale `CountSides` and `KnownAnswerRun` fixtures modeled directly on Gate Step 10 (empty rehearsal archive beside the 1,886-document / 1,869-source / 11,895-passage / 0-attachment / 1,155-file-object / 72-share-token / 11,895-vector snapshot with 137 conversations, 1,171 chat messages, 164 citations left on the old system and 0 of 27 known-answer searches found) and Gate Step 27 (post-rehearsal archive with one deleted R2 file object leaving `file objects` at 1,155 source vs 1,154 destination while every other row and all 27 searches match).",
      "id": "AC-1",
      "maps_to_ac": null,
      "name": "Format parity mismatch summary counts with formatCount so Gate Steps 10 and 27 verdicts agree with the table",
      "positive_example": "Gate Step 10 emits `reasons[0] === 'documents differ: source 1,886, destination 0'` and final line starting `move: not done — documents differ: source 1,886, destination 0` matching `countTableLines` and `parityJson(report).reasons`, Gate Step 27 emits `reasons === ['file objects differ: source 1,155, destination 1,154']` and final line `move: not done — file objects differ: source 1,155, destination 1,154`, and `parityJson(report)` keeps its exact JSON schema and raw integer counts (`1886`, `0`, `1155`, `1154`).",
      "primary": true,
      "proof": {
        "file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
        "kind": "test",
        "name": "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27\""
          ],
          "range": "Real parityReasons, countTableLines, verdictLine, parityLines, parityJson, and formatCount execution on production-scale Gate Step 10 (1,886 vs 0) and Gate Step 27 (1,155 vs 1,154) fixtures"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Call real parityReasons, countTableLines, verdictLine, parityLines, parityJson, and formatCount from packages/platform/src/migrate/parity.ts and packages/platform/src/migrate/export.ts on the Gate Step 10 CountSides and failed KnownAnswerRun fixture.",
                "Assert countTableLines and parityReasons agree on every formatted count in COUNT_TYPES order, assert parityLines(report).at(-1) starts with 'move: not done — documents differ: source 1,886, destination 0', and assert parityJson(report).reasons equals report.reasons while the JSON schema and raw integer count fields stay unchanged."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No ungrouped count token ('source 1886', 'source 1869', 'source 11895', or 'source 1155') appears in parityReasons, verdictLine, parityLines, or parityJson(report).reasons.",
                "No 'attachments differ' clause (0 vs 0 matches), no 'move: done' string, and no empty reasons array appears."
              ],
              "must_observe": [
                "parityReasons(step10Counts, step10Searches)[0] equals 'documents differ: source 1,886, destination 0' and formatCount(1886) equals '1,886'.",
                "parityReasons emits the remaining differing rows in COUNT_TYPES order: 'sources differ: source 1,869, destination 0', 'passages differ: source 11,895, destination 0', 'file objects differ: source 1,155, destination 0', 'share tokens differ: source 72, destination 0', 'search vectors differ: source 11,895, destination 0', followed by 'known-answer searches not passed: 0 of 27 found their document on the new archive'.",
                "verdictLine(reasons) and parityLines(report).at(-1) both start with 'move: not done — documents differ: source 1,886, destination 0', agreeing with countTableLines cells ('1,886', '1,869', '11,895', '1,155', '72', '0').",
                "parityJson(report).move equals 'not done', parityJson(report).reasons equals report.reasons (starting with 'documents differ: source 1,886, destination 0'), and parityJson(report) preserves its exact top-level schema and raw integer counts (documents source: 1886, destination: 0; file objects source: 1155, destination: 0)."
              ]
            },
            "start_state": {
              "description": "Production-scale CountSides fixture modeled on Gate Step 10 (documents 1886 vs 0, sources 1869 vs 0, passages 11895 vs 0, attachments 0 vs 0, file objects 1155 vs 0, share tokens 72 vs 0, search vectors 11895 vs 0; leftOnOldSystem chat history 137 conversations and 1,171 chat messages plus citations 164; creationWriter 0 of 0; failed KnownAnswerRun with 0 of 27 found) against packages/platform/src/migrate/parity.ts.",
              "seed_method": "migration_fixture"
            }
          },
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Call real parityReasons, countTableLines, verdictLine, parityLines, parityJson, and formatCount on the Gate Step 27 CountSides and passing 27-of-27 KnownAnswerRun fixture.",
                "Assert countTableLines renders 'file objects' with '1,155', '1,154', and 'differs', assert parityReasons returns exact single clause ['file objects differ: source 1,155, destination 1,154'], assert parityLines(report).at(-1) equals 'move: not done — file objects differ: source 1,155, destination 1,154', and assert parityJson(report).reasons matches while the JSON schema and numeric count fields stay identical."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No ungrouped count token ('source 1155' or 'destination 1154') appears in parityReasons, verdictLine, parityLines, or parityJson(report).reasons.",
                "No 'move: done' verdict, no extra mismatch reason for any matching row, and no empty reasons array appears."
              ],
              "must_observe": [
                "parityReasons(step27Counts, passedSearches) equals ['file objects differ: source 1,155, destination 1,154'], matching formatCount(1155) === '1,155' and formatCount(1154) === '1,154'.",
                "verdictLine(reasons) and parityLines(report).at(-1) equal 'move: not done — file objects differ: source 1,155, destination 1,154', agreeing with countTableLines' 'file objects' row ('1,155', '1,154', 'differs').",
                "parityJson(report).move equals 'not done', parityJson(report).reasons equals ['file objects differ: source 1,155, destination 1,154'], and parityJson(report) preserves its exact JSON schema and raw numeric file objects source: 1155 and destination: 1154."
              ]
            },
            "start_state": {
              "description": "Production-scale CountSides fixture modeled on Gate Step 27 (all rows matching at 1886 documents, 1869 sources, 11895 passages, 0 attachments, 72 identical share tokens, 11895 matching search vectors, 0 of 1886 creation writers, and passing 27-of-27 known-answer searches, except file objects at source 1155 vs destination 1154 with same: false) against packages/platform/src/migrate/parity.ts.",
              "seed_method": "migration_fixture"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout"
          ],
          "required_capture": true
        },
        "given": "Production-scale CountSides and KnownAnswerRun fixtures modeled directly on Gate Steps 10 and 27 against real parity.ts and export.ts formatCount.",
        "id": "FIX-MIGR-PARITY-COUNT-FORMAT/AC-1",
        "negative_control": {
          "would_fail_if": [
            "Leave String(row.source) / String(row.destination) unchanged in parity.ts:126: both Gate Step 10 ('source 1886, destination 0') and Gate Step 27 ('source 1155, destination 1154') fail RED immediately in human output and parityJson.reasons.",
            "Hardcode a single literal string or omit formatCount on destination counts: Step 27 ('destination 1,154') or Step 10's remaining rows ('1,869', '11,895', '1,155') fail.",
            "Stub parityJson count fields as formatted strings instead of numbers, alter parityJson schema keys, or drop COUNT_TYPES ordering: JSON schema, numeric count, and exact ordered-array assertions fail."
          ]
        },
        "primary": true,
        "test_tier": "unit",
        "then": "Gate Step 10 emits 'documents differ: source 1,886, destination 0' first and a verdict starting 'move: not done — documents differ: source 1,886, destination 0', Gate Step 27 emits exact ['file objects differ: source 1,155, destination 1,154'] and 'move: not done — file objects differ: source 1,155, destination 1,154', table and summary counts agree via formatCount, zero ungrouped tokens appear, and parityJson carries the same formatted strings in reasons while preserving its exact JSON schema and numeric count fields.",
        "tier": "visible",
        "unit_test_justified": true,
        "verification_service": "Real packages/platform/src/migrate/parity.ts and packages/platform/src/migrate/export.ts (formatCount) pure functions executed under Vitest unit lane",
        "when": "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27 executes real parityReasons, countTableLines, verdictLine, parityLines, parityJson, and formatCount on the Gate Step 10 and Step 27 fixtures."
      },
      "test_file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
      "test_function": "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27",
      "test_tier": "unit",
      "then": "Gate Step 10 emits `documents differ: source 1,886, destination 0` as `reasons[0]` and a final `parityLines` verdict starting `move: not done — documents differ: source 1,886, destination 0` (with `sources`, `passages`, `file objects`, `share tokens`, `search vectors`, and `known-answer searches not passed` following in `COUNT_TYPES` order, every count agreeing with `countTableLines` via `formatCount`, and zero ungrouped `1886`/`1869`/`11895`/`1155` tokens); Gate Step 27 emits exact `['file objects differ: source 1,155, destination 1,154']` and exact final line `move: not done — file objects differ: source 1,155, destination 1,154` (zero ungrouped `1155`/`1154` tokens); and `parityJson(report)` carries the identical comma-formatted strings in `reasons` (`[...report.reasons]`) while preserving the exact JSON schema and raw integer count fields (`1886`, `0`, `1155`, `1154`) with `move: 'not done'`.",
      "type": "acceptance_criterion",
      "verification_service": "Real packages/platform/src/migrate/parity.ts and packages/platform/src/migrate/export.ts (formatCount) pure functions executed under Vitest unit lane",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27\"",
      "when": "`FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` executes the real `parityReasons`, `countTableLines`, `verdictLine`, `parityLines`, `parityJson`, and `formatCount` (zero mocks) on both fixtures."
    },
    {
      "description": "GIVEN CountSides and KnownAnswerRun fixtures covering the remaining two report-table count-mismatch branches in parityReasons (share tokens 1,200 vs 1,199 at parity.ts:96; search vectors 11,895 vs 11,894 at parity.ts:112) plus preservation fixtures for sub-1,000 table mismatches (200 vs 0, 3 vs 2, 200 vs 199), untouched non-table clauses (creation-writer 1 of 1886, equal-count share-identity 1 link changed, equal-count vector-ID 1 missing / 1 extra, null and failed 26-of-27 known-answer searches), and a fully matching production-scale rehearsal WHEN FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches runs real parityReasons, countTableLines, verdictLine, parityLines, parityJson, vectorRow, and formatCount THEN share tokens and search vectors count mismatches format with formatCount matching countTableLines and parityJson(report).reasons with zero ungrouped tokens, while sub-1,000 clauses stay comma-free, the existing creation-writer, share-identity, vector-ID, and known-answer clauses stay completely untouched in text and order, parityJson keeps its exact JSON schema and raw numeric count fields, and the matching rehearsal yields reasons: [], done: true, and 'move: done'.",
      "flow_ref": null,
      "given": "`CountSides` and `KnownAnswerRun` fixtures covering the other two `parityReasons` count-mismatch branches that share the report table (`share tokens` 1,200 vs 1,199 at `parity.ts:96`; `search vectors` 11,895 vs 11,894 at `parity.ts:112`) alongside preservation fixtures for sub-1,000 table mismatches (`documents` 200 vs 0, `file objects` 3 vs 2, `search vectors` 200 vs 199), untouched non-table clauses (creation-writer `withWriter: 1` of `documents: 1886` keeping `creation writer recorded on 1 of 1886 imported documents (must be 0)`, equal-count share-identity `1 share link changed (listed above)`, equal-count vector-ID `search vectors differ: 1 passages have no vector, 1 vectors have no passage`, null and failed known-answer searches), and a fully matching production-scale rehearsal (`move: done`).",
      "id": "AC-2",
      "maps_to_ac": null,
      "name": "Format the remaining report-table count-mismatch branches (share tokens and search vectors) with formatCount while preserving untouched clauses, small counts, JSON schema/numbers, and move: done",
      "positive_example": "`share tokens differ: source 1,200, destination 1,199` and `search vectors differ: source 11,895, destination 11,894` match `countTableLines` and `parityJson(report).reasons`; sub-1,000 clauses stay `source 200, destination 0` and `source 3, destination 2`; existing creation-writer (`creation writer recorded on 1 of 1886 imported documents (must be 0)`), share-identity, vector-ID, and known-answer clauses stay untouched; `parityJson` keeps its exact schema and raw integers; and the matching rehearsal returns `reasons: []` and `move: done`.",
      "primary": false,
      "proof": {
        "file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
        "kind": "test",
        "name": "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches\""
          ],
          "range": "Real parityReasons, countTableLines, verdictLine, parityLines, parityJson, vectorRow, and formatCount execution across share-token and search-vector table count-mismatch branches plus preservation of untouched clauses, JSON schema/numbers, and move: done"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Call real parityReasons, countTableLines, verdictLine, parityLines, parityJson, and formatCount on the share-token count mismatch (1200 vs 1199) and search-vector count mismatch (11895 vs 11894) fixtures.",
                "Assert both table count-mismatch clauses format counts via formatCount in exact agreement with countTableLines, verdictLine, and parityJson(report).reasons while parityJson preserves its exact JSON schema and raw integer count fields."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No ungrouped count token ('1200', '1199', '11895', or '11894') appears in parityReasons, verdictLine, parityLines, or parityJson(report).reasons.",
                "No empty reasons array and no 'move: done' verdict appears while either count-mismatch check fails."
              ],
              "must_observe": [
                "share tokens count mismatch emits ['share tokens differ: source 1,200, destination 1,199'] in both parityReasons and parityJson(report).reasons, verdictLine 'move: not done — share tokens differ: source 1,200, destination 1,199', matching countTableLines ('1,200', '1,199', 'differs'), with raw integer parityJson counts (source: 1200, destination: 1199).",
                "search vectors count mismatch emits ['search vectors differ: source 11,895, destination 11,894'] in both parityReasons and parityJson(report).reasons, verdictLine 'move: not done — search vectors differ: source 11,895, destination 11,894', matching countTableLines ('11,895', '11,894', 'differs'), with raw integer parityJson counts (source: 11895, destination: 11894)."
              ]
            },
            "start_state": {
              "description": "Production-scale CountSides fixtures exercising the other two report-table count-mismatch branches in parityReasons: share tokens 1200 vs 1199 (parity.ts:96) and search vectors 11895 vs 11894 (parity.ts:112) against packages/platform/src/migrate/parity.ts.",
              "seed_method": "migration_fixture"
            }
          },
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Call real parityReasons, verdictLine, parityLines, parityJson, and vectorRow on the sub-1,000 table-mismatch, creation-writer (withWriter 1 of 1886), equal-count share-link identity (72 vs 72, 1 changed), equal-count vector-ID mismatch (11895 vs 11895, 1 missing, 1 extra), null/failed known-answer, and matching production-scale rehearsal fixtures.",
                "Assert comma-free sub-1,000 clauses, completely untouched creation-writer, share-identity, vector-ID, and known-answer wording and ordering, exact parityJson key schema and raw numeric count fields, and clean 'move: done' when every check passes."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No spurious comma appears in sub-1,000 counts ('200', '199', '3', '2', '0'), and none of the creation-writer, share-identity, vector-ID, or known-answer clauses changes wording or order.",
                "No 'move: not done' clause appears on the matching production-scale rehearsal, and no non-empty reasons array appears when move is 'done'."
              ],
              "must_observe": [
                "Sub-1,000 mismatches emit exact comma-free clauses 'documents differ: source 200, destination 0', 'file objects differ: source 3, destination 2', and 'search vectors differ: source 200, destination 199' in parityReasons and parityJson(report).reasons.",
                "Untouched clauses emit exact existing wording in table-then-writer-then-searches order: 'creation writer recorded on 1 of 1886 imported documents (must be 0)', '1 share link changed (listed above)', 'search vectors differ: 1 passages have no vector, 1 vectors have no passage', 'known-answer searches not run — pass --searches <file>', and 'known-answer searches not passed: 26 of 27 found their document on the new archive'.",
                "Matching production-scale rehearsal returns reasons: [], done: true, verdictLine([]) === 'move: done', parityLines(report).at(-1) === 'move: done', and parityJson(report) with exact top-level keys (move, reasons, source, destination, counts, left_on_old_system, creation_writer, share_links, vectors, searches), move: 'done', reasons: [], and raw integer counts."
              ]
            },
            "start_state": {
              "description": "CountSides and KnownAnswerRun fixtures covering sub-1,000 table mismatches (documents 200 vs 0, file objects 3 vs 2, search vectors 200 vs 199), untouched creation-writer mismatch (withWriter 1 of 1886), equal-count share-link identity failure (72 vs 72, 1 changed, matches: false), equal-count vector-ID mismatch (11895 vs 11895, 1 missing, 1 extra), null searches, failed searches (26 of 27 found), and a fully matching production-scale rehearsal (1886 documents, 1155 file objects, 11895 passages/vectors, 72 identical links, 0 creation writers, passing searches).",
              "seed_method": "migration_fixture"
            }
          }
        ],
        "evidence": {
          "forms": [
            "stdout"
          ],
          "required_capture": true
        },
        "given": "CountSides and KnownAnswerRun fixtures for the remaining report-table count-mismatch branches (share tokens, search vectors) and preservation of untouched non-table clauses, small counts, JSON schema/numbers, and move: done against real parity.ts.",
        "id": "FIX-MIGR-PARITY-COUNT-FORMAT/AC-2",
        "negative_control": {
          "would_fail_if": [
            "Leave String(row.source) / String(row.destination) unchanged in share tokens (parity.ts:96) or search vectors (parity.ts:112): the >=1,000 table-row branch assertions fail RED immediately in both parityReasons and parityJson.reasons.",
            "Modify creation-writer (parity.ts:131-137), share-identity (parity.ts:98-105), vector-ID (parity.ts:114-120), or known-answer (parity.ts:139-149) wording or reorder parityReasons clauses: untouched-clause preservation assertions fail.",
            "Return a non-empty reasons array on the matching production-scale rehearsal, change parityJson schema keys, or stringify numeric count fields: clean 'move: done' and JSON schema/integer assertions fail."
          ]
        },
        "primary": false,
        "test_tier": "unit",
        "then": "Share tokens and search vectors count-mismatch clauses format via formatCount in parityReasons, verdictLine, and parityJson.reasons with zero ungrouped tokens, while sub-1,000 counts, untouched creation-writer, share-identity, vector-ID, and known-answer clauses, clause ordering, parityJson schema and numeric fields, and clean 'move: done' stay preserved.",
        "tier": "visible",
        "unit_test_justified": true,
        "verification_service": "Real packages/platform/src/migrate/parity.ts, export.ts (formatCount), and counts.ts (vectorRow) pure functions executed under Vitest unit lane",
        "when": "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches runs real parityReasons, countTableLines, verdictLine, parityLines, parityJson, vectorRow, and formatCount across all fixtures."
      },
      "test_file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
      "test_function": "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches",
      "test_tier": "unit",
      "then": "`share tokens` count mismatch emits `share tokens differ: source 1,200, destination 1,199` and `search vectors` count mismatch emits `search vectors differ: source 11,895, destination 11,894` in `parityReasons`, `verdictLine`, and `parityJson(report).reasons` (agreeing with `countTableLines` via `formatCount`, zero ungrouped `1200`/`1199`/`11895`/`11894` tokens); sub-1,000 clauses stay comma-free (`source 200, destination 0`, `source 3, destination 2`, `source 200, destination 199`); the existing creation-writer, share-identity, vector-ID, and known-answer clauses keep their exact untouched text and table-then-writer-then-searches order; `parityJson(report)` preserves its exact JSON key schema and raw integer count fields; and the matching production-scale rehearsal returns `reasons: []`, `done: true`, `verdictLine([]) === 'move: done'`, and `parityJson(report).move === 'done'`.",
      "type": "acceptance_criterion",
      "verification_service": "Real packages/platform/src/migrate/parity.ts, export.ts (formatCount), and counts.ts (vectorRow) pure functions executed under Vitest unit lane",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches\"",
      "when": "`FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches` executes the real `parityReasons`, `countTableLines`, `verdictLine`, `parityLines`, `parityJson`, `vectorRow`, and `formatCount` across each fixture."
    },
    {
      "description": "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27 fails RED before editing parity.ts (observing ungrouped source 1886, destination 0 and source 1155, destination 1154) and passes GREEN after switching parityReasons's table count-mismatch clauses to formatCount, proving Gate Step 10 (documents differ: source 1,886, destination 0 in full COUNT_TYPES order), Gate Step 27 (file objects differ: source 1,155, destination 1,154 as sole clause), table-to-summary count agreement via real formatCount, matching parityJson(report).reasons, and unchanged parityJson schema and numeric counts.",
      "id": "TC-1",
      "maps_to_ac": "AC-1",
      "positive_example": "`FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27` fails RED before editing `parity.ts` (reporting ungrouped `1886`/`1155`/`1154`) and passes GREEN after formatting table count-mismatch clauses with `formatCount` in both human output and `parityJson(report).reasons`.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
        "kind": "test",
        "name": "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27"
      },
      "test_file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
      "test_function": "FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"FIX-MIGR-PARITY-COUNT-FORMAT gate steps 10 and 27\""
    },
    {
      "description": "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches fails RED before editing parity.ts (observing ungrouped source 1200, destination 1199 and source 11895, destination 11894) and passes GREEN once the share tokens (parity.ts:96) and search vectors (parity.ts:112) count-mismatch clauses call formatCount (matching countTableLines and parityJson(report).reasons), while proving the existing creation-writer, share-identity, vector-ID, and known-answer clauses remain untouched, sub-1,000 clauses stay comma-free, parityJson keeps its exact schema and raw numeric count fields, and clean production-scale move: done stays intact.",
      "id": "TC-2",
      "maps_to_ac": "AC-2",
      "positive_example": "`FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches` fails RED before editing `parity.ts` and passes GREEN once `share tokens` and `search vectors` count-mismatch clauses use `formatCount` with untouched creation-writer, share-identity, vector-ID, and known-answer clauses and identical `parityJson` schema/numeric counts.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
        "kind": "test",
        "name": "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches"
      },
      "test_file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
      "test_function": "FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"FIX-MIGR-PARITY-COUNT-FORMAT table mismatch branches\""
    },
    {
      "description": "All 5 standing unit cases in search vectors — equal counts are not the same ids inside packages/platform/tests/unit/migrate-parity-identity.test.ts remain unmodified and exit 0 with 0 skipped.",
      "id": "TC-3",
      "maps_to_ac": "AC-2",
      "positive_example": "All 5 standing `search vectors — equal counts are not the same ids` unit cases in `migrate-parity-identity.test.ts` exit 0 with 0 skipped.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
        "kind": "test",
        "name": "search vectors — equal counts are not the same ids"
      },
      "test_file": "packages/platform/tests/unit/migrate-parity-identity.test.ts",
      "test_function": "search vectors — equal counts are not the same ids",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-parity-identity.test.ts -t \"search vectors — equal counts are not the same ids\""
    }
  ],
  "supersedes": [
    "packages/platform/tests/unit/migrate-parity-identity.test.ts"
  ],
  "task_id": "FIX-MIGR-PARITY-COUNT-FORMAT",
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
  "task": "FIX-MIGR-PARITY-COUNT-FORMAT",
  "commit_sha": "6eeeebe44cc4af819a90e4a9c8a003a650c72c0c",
  "done": "Updated the three report-table count-mismatch clauses in parityReasons (packages/platform/src/migrate/parity.ts:96, 112, 126) to format source and destination counts via the already-imported formatCount helper from export.ts while leaving creation-writer, share-identity, vector-ID, known-answer clauses, comparison order, and parityJson schema and raw numeric count fields untouched. Added red-first, table-driven unit tests in packages/platform/tests/unit/migrate-parity-identity.test.ts reusing sides and PASSED_SEARCHES to verify Gate Steps 10 and 27, >=1,000 share-token and search-vector count mismatches, comma-free sub-1,000 counts, untouched clause preservation and ordering, parityJson schema/integers, and matching production-scale move: done; verified all four migrate unit suites (59/59 passed), Biome, root and platform typecheck, and fallow boundaries.",
  "deviations": [],
  "concerns": [],
  "findings": [
    "fallow is not on the default container PATH; running npx --yes fallow@3.20.0 populated /home/user/.npm/_npx/45ad2e1284f5718d/node_modules/.bin/fallow so the lefthook repo-boundaries pre-commit hook ran and passed without bypassing hooks."
  ],
  "scope_impact": [],
  "feedback": []
}
```
