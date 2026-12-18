# FIX-MOVE-014-GATE: Rebind gate-move-014-vectors-remote evidence_artifacts in TASK-MOVE-014.md to committed provenance

================================================================================
TASK: FIX-MOVE-014-GATE - Rebind gate-move-014-vectors-remote evidence_artifacts in TASK-MOVE-014.md to committed provenance
================================================================================

TASK_TYPE:  FIX
PRIORITY:   P0
POINTS:     2
AGENT:      planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

> Proposed By: mastra-planner
> Sprint: oc-move-known-worked
> Effort: 2 (Narrow two-file contract and unit-regression repair: edits only `gate-move-014-vectors-remote.evidence_artifacts` in `TASK-MOVE-014.md` and adds red-first contract/git-tracking regression tests in `migrate-vectors-local-fleet.test.ts`; live Cloudflare checkpoint rerun happens post-landing via `sprint_handoff.py integration-run`.)
> Covers: UC-MIGR-01/AC-5

RUNTIME_COMMANDS:
  test: pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts
  typecheck: pnpm -C packages/platform run typecheck
  lint: pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts
  verify: pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE"

--------------------------------------------------------------------------------
OUTCOME
--------------------------------------------------------------------------------

`gate-move-014-vectors-remote.evidence_artifacts` in `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` binds solely the three git-tracked committed provenance files `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]` while preserving the live command, all assertions, no-Postgres condition, `MOVE-014` handoff, locked flows, and all 32 acceptance steps — unblocking automatic `reproject` on landing and a clean passing `integration-run` for `IO-FLOW-MIGR01-vectors-remote-before-switch`.

--------------------------------------------------------------------------------
CRITICAL CONSTRAINTS (Never tier — read before acting)
--------------------------------------------------------------------------------

- UNIT_TEST_JUSTIFIED: This repair changes ONLY `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md`'s `gate-move-014-vectors-remote.evidence_artifacts` JSON array and adds deterministic contract + real `git ls-files` provenance regression tests in `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`; no product CLI or Cloudflare/Postgres code changes, and live Cloudflare verification runs post-landing via `sprint_handoff.py integration-run --obligation IO-FLOW-MIGR01-vectors-remote-before-switch`.
- NEVER edit anything in `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` other than `gate-move-014-vectors-remote.evidence_artifacts` (lines 319-321); preserve `command` (`./bin/holo migrate vectors --env rehearsal`), all 3 `expected` lines, both `setup` lines (including `Unset DATABASE_URL` / `CLOUDFLARE_API_TOKEN`), `observation_source`, `positive_example`, `flow_ref`, `owner_bindings`, `available_after`, `build_identity`, all 33 `recheck_paths`, all 10 `requirements` (`AC-1..AC-3`, `TC-1..TC-7`), and `## Handoff` (`commit_sha: 5b8ec3b9edaa836d9479772b98aaf81ffa844e08`) byte-identical.
- NEVER switch `gate.command` to `pnpm vitest ...`, switch `owner_bindings` to `flow_ref`, weaken any assertion, or add a duplicate `IO-FLOW-MIGR01-vectors-remote-before-switch` obligation anywhere.
- NEVER edit `packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts`, `packages/platform/src/**`, `packages/archive/**`, `.spec/state.json`, `.spec/tasks/oc-move-known-worked/human-flows.json`, `.spec/outcomes/oc-move-known-worked/human-flows.json`, or `.spec/tasks/oc-move-known-worked/SPRINT.md`.
- NEVER commit `.kb-run-sprint/` files or `kb-prd-state/v1` `state.json` on the task branch, and NEVER fetch Doppler secrets, contact Cloudflare, or SSH to `holocron` during per-task implementation or review.

--------------------------------------------------------------------------------
DONE WHEN
--------------------------------------------------------------------------------

- [ ] Red-first tests `FIX-MOVE-014-GATE provenance` and `FIX-MOVE-014-GATE preservation` in `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts` are watched FAIL (exit 1) against the unmodified `TASK-MOVE-014.md` before editing `TASK-MOVE-014.md`, then pass GREEN (exit 0) after the edit.
- [ ] `git diff -- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` replaces ONLY `gate-move-014-vectors-remote.evidence_artifacts` (`[".tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json"]` -> `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]`) with every other line of `TASK-MOVE-014.md` (including `## Handoff`) byte-identical.
- [ ] `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` exits 0 with all existing `vectorVerdict` cases, both new `FIX-MOVE-014-GATE` suites, and all 39 `migrate-flow-evidence-paths.test.ts` cases passing.
- [ ] `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, and `pnpm fallow:boundaries` (or `npx --yes fallow@3.20.0 dead-code --boundary-violations` if `fallow` is not on PATH) exit 0.
- [ ] `git diff --name-only` contains ONLY `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` and `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`.

--------------------------------------------------------------------------------
CONTEXT
--------------------------------------------------------------------------------

Current state: Completed task `MOVE-014` landed at `0d180e6b412790fc637d52998f2f1266b3644702` (`5b8ec3b9edaa836d9479772b98aaf81ffa844e08`, handoff completed at `03cc534867b07c54c1d069b6800a93100347afd8`). When `integration-run` executed `IO-FLOW-MIGR01-vectors-remote-before-switch` in attempt `run-20261218T022250948535Z-30b3a428` and again in refreshed attempt `run-20261218T025222681978Z-7608a40f` (on `24952d88310ef5bb9b13cd090ae936f3e1c1ddc0`, `identity_sha256: 7b39ea4da1383a8dad9b137df9781f8b055f36e98f25c751c885ee2fe3a4a2d2`), the live gate command `./bin/holo migrate vectors --env rehearsal` succeeded with exit 0 and printed `vectors: 220 of 220 passages, missing 0, extra 0` and `made by: cf-bge-large-en-v1.5 (Workers AI) — 200 of 200 documents embedded in that space, none in any other`, with zero `local-fleet` output (byte-identical gate log `8c5400e321a50ddcb57e1bf47ee070656dfd201e01678f36863613784588ddc4`). However, `_run_gate` in `tools/gate-evidence/integration_checkpoint.py` failed the attempt with `unwritten_outputs: [".tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json"]` because `emitVectorsReport` (`packages/platform/src/cli/commands/migrate.ts:1001-1011`) prints to stdout only and never writes a `.tmp/...json` file (that JSON artifact is written only by the Vitest flow harness in `load-reembed.test.ts`).

Gap: Per engineering-manager rulings `q-01-04` and `q-01-06` (row E2), `integration_checkpoint.py:930-964, 2068-2157` classifies committed tracked unchanged files in `evidence_artifacts` as `provenance_artifacts` (Issue #117), satisfying `fresh` on exit 0 alongside the always-retained `gate-gate-move-014-vectors-remote.log`. Because completed `MOVE-014` cannot take a direct `revise` ask once `state.integration` is enrolled, this dedicated `FIX` task carries `integration_repair` for `(IO-FLOW-MIGR01-vectors-remote-before-switch, run-20261218T025222681978Z-7608a40f)`, updates `gate-move-014-vectors-remote.evidence_artifacts` to `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]` under independent review, and lets `transition-landed` automatically run `reproject` so the subsequent `integration-run` certifies the exact same live gate cleanly.

--------------------------------------------------------------------------------
ACCEPTANCE CRITERIA (TDD Beads — ordered happy-path first)
--------------------------------------------------------------------------------

AC-1: Rebind gate-move-014-vectors-remote.evidence_artifacts in TASK-MOVE-014.md to git-tracked committed provenance [PRIMARY]
  GIVEN: The repository checkout containing `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` (whose `gate-move-014-vectors-remote.evidence_artifacts` initially lists the untracked output `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`, causing `integration-run` attempt `run-20261218T022250948535Z-30b3a428` to fail despite exit 0) and the three committed CLI/loader source files `bin/holo`, `packages/platform/src/cli/commands/migrate.ts`, and `packages/platform/src/migrate/load/reembed.ts`.
  WHEN:  `FIX-MOVE-014-GATE provenance` parses `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md`'s `REQUIREMENT-CONTRACT v1` and checks every `gate-move-014-vectors-remote.evidence_artifacts` entry against the filesystem, `recheck_paths`, and real `git ls-files --error-unmatch`.
  THEN:  `gate-move-014-vectors-remote.evidence_artifacts` equals exactly `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]`, every entry exists as a regular file on disk, appears in `obligation.recheck_paths`, and passes real `git ls-files --error-unmatch`, zero `.tmp/` entries remain, and the negative control proves real `git ls-files --error-unmatch` rejects `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`.

  TEST_TIER:             unit
  VERIFICATION_SERVICE:  Real .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md REQUIREMENT-CONTRACT v1 bytes on disk and real git ls-files provenance checks against this checkout under Vitest unit lane
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts
  TEST_FUNCTION:         FIX-MOVE-014-GATE provenance
  VERIFY:                pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE provenance"
  SCENARIO_SUMMARY:      Real TASK-MOVE-014.md contract + real git ls-files on checkout -> parse gate-move-014-vectors-remote.evidence_artifacts -> exact 3 git-tracked provenance paths with zero .tmp/ paths and non-vacuous untracked negative control.

AC-2: Preserve MOVE-014 gate command, assertions, no-Postgres condition, handoff, locked flows, and all 32 acceptance steps
  GIVEN: `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` (with completed `MOVE-014` contract and `## Handoff`), `.spec/tasks/oc-move-known-worked/human-flows.json` (6 locked flows), and `.spec/tasks/oc-move-known-worked/SPRINT.md` (`integration_schedule` version `1` and 32 numbered acceptance steps).
  WHEN:  `FIX-MOVE-014-GATE preservation` parses `TASK-MOVE-014.md`, `human-flows.json`, and `SPRINT.md` from disk after the repair.
  THEN:  `gate-move-014-vectors-remote` binds the 3 committed provenance files while preserving `command: "./bin/holo migrate vectors --env rehearsal"`, all 3 `expected` stdout assertions, both `setup` lines (including `Unset DATABASE_URL` and `CLOUDFLARE_API_TOKEN`), `flow_ref`, `owner_bindings`, all 10 `MOVE-014` requirements, and `## Handoff` (`commit_sha: "5b8ec3b9edaa836d9479772b98aaf81ffa844e08"`), while `human-flows.json` retains all 6 locked flows and `SPRINT.md` retains `integration_schedule` version `1` and all 32 numbered acceptance steps.

  TEST_TIER:             unit
  VERIFICATION_SERVICE:  Real .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md, SPRINT.md, and human-flows.json files read from this checkout under Vitest unit lane
  TDD_STATE:             none
  TEST_FILE:             packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts
  TEST_FUNCTION:         FIX-MOVE-014-GATE preservation
  VERIFY:                pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE preservation"
  SCENARIO_SUMMARY:      Real TASK-MOVE-014.md, human-flows.json, and SPRINT.md on disk -> verify repaired evidence_artifacts + preserved gate command/assertions/setup/handoff/6 flows/32 gate steps -> all invariants pass and zero .tmp/ path or vitest command substitution exists.

Each AC's complete scenario lives once, in the REQUIREMENT-CONTRACT block at the end of this file.

--------------------------------------------------------------------------------
TEST CRITERIA
--------------------------------------------------------------------------------

- TC-1: `FIX-MOVE-014-GATE provenance` verifies `gate-move-014-vectors-remote.evidence_artifacts` equals `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]`, rejects any `.tmp/` path, confirms each entry is an existing git-tracked regular file covered by `recheck_paths`, and proves via negative control that real `git ls-files --error-unmatch` rejects the retired `.tmp` JSON path.
- TC-2: `FIX-MOVE-014-GATE preservation` verifies `TASK-MOVE-014.md` keeps `command: "./bin/holo migrate vectors --env rehearsal"`, all 3 `expected` assertions, no-Postgres `setup`, `flow_ref`, `owner_bindings`, 10 `requirements`, 33 `recheck_paths`, and `MOVE-014` `## Handoff` (`commit_sha: "5b8ec3b9edaa836d9479772b98aaf81ffa844e08"`), while `human-flows.json` keeps all 6 locked flows and `SPRINT.md` keeps `integration_schedule` version `1` and all 32 acceptance steps.
- TC-3: Existing `vectorVerdict` precedence, `formatMadeByLine` `1,886` comma formatting, and static no-Postgres/no-local-fleet checks in `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts` remain intact and green.

--------------------------------------------------------------------------------
VERIFICATION HOSTS (where each check runs)
--------------------------------------------------------------------------------

- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE provenance"`: portable (local filesystem + local `git ls-files`; no Cloudflare token and no Postgres); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-1 / TC-1
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE preservation"`: portable (local filesystem reads of `TASK-MOVE-014.md`, `human-flows.json`, and `SPRINT.md`); runs on linux-or-macos-task-worker; stage: this task; enforced by: AC-2 / TC-2
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "vectorVerdict"` and `packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts`: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: TC-3 / runtime_commands.test
- `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, and `pnpm fallow:boundaries`: portable; runs on linux-or-macos-task-worker; stage: this task; enforced by: runtime_commands.typecheck / runtime_commands.lint / always
- `sprint_handoff.py integration-run --repo /home/user/Projects/holocron --sprint oc-move-known-worked --obligation IO-FLOW-MIGR01-vectors-remote-before-switch --preflight "pnpm install --frozen-lockfile --prefer-offline --ignore-scripts"` (with `DATABASE_URL` and `PG*` unset and `CLOUDFLARE_API_TOKEN` from Doppler `holocron/dev`): runs post-landing after `transition-landed` automatically runs `reproject`; enforced by: IO-FLOW-MIGR01-vectors-remote-before-switch

--------------------------------------------------------------------------------
SCOPE (file-level write permissions)
--------------------------------------------------------------------------------

writeAllowed:
- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (MODIFY)
- packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (MODIFY)

writeProhibited:
- packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts — Standing 39-case static pin and evidence-path guard must remain untouched and pass as-is.
- packages/platform/src/** — Product CLI and migration loader code are already verified by MOVE-014 and must not be modified by this gate-binding repair.
- packages/archive/** — Archive D1 schema, migrations, and Workers AI embedding worker are untouched by this repair.
- .spec/state.json — Outcome state is owned by the runner and outcome-state CLI.
- .spec/tasks/oc-move-known-worked/human-flows.json — Locked flow manifest is read-only and must remain byte-identical.
- .spec/outcomes/oc-move-known-worked/human-flows.json — Outcome locked flow manifest is read-only and must remain byte-identical.
- .spec/tasks/oc-move-known-worked/SPRINT.md — Sprint index and all 32 Human Testing Gate steps are updated only by planner publication, never by the implementer.
- Any file not explicitly listed above

--------------------------------------------------------------------------------
BOUNDARIES
--------------------------------------------------------------------------------

Always:
- Follow strict RED -> GREEN -> REFACTOR TDD: add both new `describe` blocks in `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts` FIRST, run both AC-1 and AC-2 verify commands and observe real exit-1 RED failures against the unmodified `TASK-MOVE-014.md`, THEN edit only `evidence_artifacts` in `TASK-MOVE-014.md` and observe exit-0 GREEN.
- Inspect `git diff -- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` before committing and confirm ONLY lines 319-321 (`evidence_artifacts`) changed (1 line removed, 3 lines added; zero formatting churn elsewhere in the contract or `## Handoff`).
- Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` and confirm all 39 cases still pass with the file unchanged (`sha256 bc17e14946680d88fad1cac44a1d442c9ad381cb2abebb7b12b1bf2e176b0fa7`).
- Run `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, and `pnpm fallow:boundaries` (if `fallow` is absent from PATH, run CI's `npx --yes fallow@3.20.0 dead-code --boundary-violations` per `MOVE-014` handoff) and verify zero errors before committing.

Ask First:
- Changing any field of `IO-FLOW-MIGR01-vectors-remote-before-switch` or `gate-move-014-vectors-remote` other than `evidence_artifacts`.
- Touching any file outside the two `writeAllowed` paths.

--------------------------------------------------------------------------------
DELIVERABLE
--------------------------------------------------------------------------------

- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (MODIFY): Replaces ONLY `gate-move-014-vectors-remote.evidence_artifacts` (lines 319-321) from `[".tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json"]` to `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]`, leaving every other contract field, requirement, markdown line, and `## Handoff` byte-identical.
- packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (MODIFY): Adds two red-first `describe` blocks (`FIX-MOVE-014-GATE provenance` and `FIX-MOVE-014-GATE preservation`) asserting the repaired `evidence_artifacts` binding, real `git ls-files --error-unmatch` tracking (with an untracked `.tmp/...json` negative control), `recheck_paths` coverage, preserved `TASK-MOVE-014.md` gate/handoff fields, locked `human-flows.json` (6 flows), and `SPRINT.md` (`integration_schedule` version `1` and all 32 numbered acceptance steps), while keeping all existing `vectorVerdict` / `formatMadeByLine` / static `reembed.ts` tests untouched.

--------------------------------------------------------------------------------
CODING STANDARDS
--------------------------------------------------------------------------------

- Strict TypeScript with zero `any`, zero `@ts-ignore`, and zero `@ts-expect-error`. Use explicit interfaces/types (or `unknown` narrowed cleanly) for the parsed `REQUIREMENT-CONTRACT v1` JSON and `## Handoff` JSON.
- Invoke Git via `spawnSync('git', ['ls-files', '--error-unmatch', '--', ...paths], { cwd: REPO_ROOT, encoding: 'utf8' })` from `node:child_process` (no shell interpolation, no `execSync` string concatenation, works in shallow clones and linked worktrees).
- Resolve repository root relative to `HERE = dirname(fileURLToPath(import.meta.url))` (`const REPO_ROOT = resolve(HERE, '../../../..');`, matching `migrate-flow-evidence-paths.test.ts:9`).
- Parse `REQUIREMENT-CONTRACT v1` using the canonical delimiter regex `/<!--\s*REQUIREMENT-CONTRACT v1\s*-->\s*<!--\s*(\{[\s\S]*?\})\s*-->/` and assert exactly one match before `JSON.parse`.
- Format with Biome (`pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts` exits 0).

--------------------------------------------------------------------------------
AGENT INSTRUCTIONS AND EVIDENCE GATES
--------------------------------------------------------------------------------

Follow `docs/kanban/TASK-TEMPLATE.md` § AGENT INSTRUCTIONS and § EVIDENCE GATES in the Brain checkout, plus these task-specific steps:

1. **RED phase (before editing `TASK-MOVE-014.md`):**
   - Read `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` lines 258-340 and 718-738, and `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts` lines 1-252.
   - Add `describe('FIX-MOVE-014-GATE provenance', ...)` and `describe('FIX-MOVE-014-GATE preservation', ...)` to `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts` without modifying any existing `vectorVerdict` test.
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE provenance"` and `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE preservation"` and capture real exit-1 RED failure output proving both fail against the current `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json` entry.
2. **GREEN phase (minimal contract edit):**
   - Edit ONLY lines 319-321 of `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md`:
     replace:
     ```json
               "evidence_artifacts": [
                 ".tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json"
               ],
     ```
     with:
     ```json
               "evidence_artifacts": [
                 "bin/holo",
                 "packages/platform/src/cli/commands/migrate.ts",
                 "packages/platform/src/migrate/load/reembed.ts"
               ],
     ```
   - Re-run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE provenance"`, `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "FIX-MOVE-014-GATE preservation"`, and `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t "vectorVerdict"` and capture real exit-0 GREEN output.
3. **Final verification (all offline, no credentials):**
   - Run `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts`.
   - Run `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, and `pnpm fallow:boundaries` (falling back to `npx --yes fallow@3.20.0 dead-code --boundary-violations` if `fallow` is not on PATH).
   - Confirm `git diff --name-only` contains ONLY `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` and `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, and commit with a clear conventional commit message (e.g. `fix(migrate): bind MOVE-014 vectors gate to committed provenance (FIX-MOVE-014-GATE)`).

--------------------------------------------------------------------------------
READING LIST (max 5 files — canonical pattern first)
--------------------------------------------------------------------------------

1. .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md [PRIMARY PATTERN]
   - Lines: 258-340, 718-738
   - Focus: Exact `IO-FLOW-MIGR01-vectors-remote-before-switch` / `gate-move-014-vectors-remote` JSON block (`evidence_artifacts` at lines 319-321 to replace) and the completed `## Handoff` section that must stay byte-identical.
2. packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts
   - Lines: 1-252
   - Focus: Existing `UNIT_TEST_JUSTIFIED` header, `HERE`/`resolve` path convention, and existing `vectorVerdict` / `formatMadeByLine` / static `reembed.ts` checks to preserve untouched.
3. .spec/tasks/oc-move-known-worked/SPRINT.md
   - Lines: 1-11, 71-105
   - Focus: Frontmatter `integration_schedule` version `1` and the 32 numbered Human Testing Gate steps (`<!-- TESTING-GATE-START -->`..`<!-- TESTING-GATE-END -->`, step 19 no-Postgres check, step 32 First contact).
4. .spec/tasks/oc-move-known-worked/human-flows.json
   - Lines: 1-106
   - Focus: All 6 locked flow definitions (including `FLOW-MIGR01-vectors-remote-before-switch`) that remain read-only.
5. packages/platform/src/cli/commands/migrate.ts
   - Lines: 1001-1045
   - Focus: `emitVectorsReport` and `runVectors` confirming `./bin/holo migrate vectors --env rehearsal` writes to stdout only and produces no `.tmp/...json` output file.

--------------------------------------------------------------------------------
OUT OF SCOPE
--------------------------------------------------------------------------------

- Running `sprint_handoff.py integration-run`, touching live Cloudflare D1/Vectorize/Workers AI resources, fetching Doppler secrets, or connecting to `holocron@holocron` (the orchestrator runs `integration-run` after this task lands and `transition-landed` runs `reproject`).
- Modifying any runtime code under `packages/platform/src/**`, `packages/archive/**`, or `bin/holo`.
- Modifying `packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts`, `packages/platform/tests/integration/migrate/load-reembed.test.ts`, `.spec/tasks/oc-move-known-worked/human-flows.json`, `.spec/tasks/oc-move-known-worked/SPRINT.md`, or `.spec/state.json`.
- Addressing `~/known-answers-approval.txt` (`q-01-03`) or any unrelated historical baseline proof finding.

--------------------------------------------------------------------------------
REVIEW CRITERIA
--------------------------------------------------------------------------------

Must pass:
- `git diff --name-only` contains ONLY `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` and `packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, with zero changes to `.kb-run-sprint/` or `state.json`.
- `git diff -- .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` alters ONLY `gate-move-014-vectors-remote.evidence_artifacts` (replacing `[".tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json"]` with `["bin/holo", "packages/platform/src/cli/commands/migrate.ts", "packages/platform/src/migrate/load/reembed.ts"]`), leaving `command`, `expected`, `setup`, `owner_bindings`, `flow_ref`, `recheck_paths`, all 10 `requirements`, and `## Handoff` verbatim.
- Mutation check: temporarily restoring `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json` in `TASK-MOVE-014.md` fails both `FIX-MOVE-014-GATE provenance` and `FIX-MOVE-014-GATE preservation`, and real `git ls-files --error-unmatch` is exercised (not mocked) with a non-vacuous negative control for the untracked `.tmp` path.
- `pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts` exits 0 (including all 39 unmodified pin-oracle cases and all 4 existing `vectorVerdict` cases).
- `pnpm typecheck`, `pnpm -C packages/platform run typecheck`, `pnpm biome check packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts`, and `pnpm fallow:boundaries` exit 0.

Should verify:
- Every declared provenance path (`bin/holo`, `packages/platform/src/cli/commands/migrate.ts`, `packages/platform/src/migrate/load/reembed.ts`) is a tracked regular file in Git and appears in `IO-FLOW-MIGR01-vectors-remote-before-switch.recheck_paths`, so `integration_checkpoint.py:_committed_artifacts` classifies all 3 as `provenance_artifacts` with `unwritten_outputs: []`.
- Zero `any`, `@ts-ignore`, `@ts-expect-error`, or shell-interpolated child processes appear in `migrate-vectors-local-fleet.test.ts`.
- `TASK-MOVE-014.md` still parses cleanly through `REQUIREMENT-CONTRACT v1` with zero duplicate keys or JSON formatting drift.

--------------------------------------------------------------------------------
DEPENDENCIES
--------------------------------------------------------------------------------

- **Depends on:** MOVE-014 (completed TASK-MOVE-014.md gate contract and migrate-vectors-local-fleet.test.ts destination-only provenance test file that this repair updates and guards)

## Amendments

- **2026-12-18 (`q-01-06` / `ask-revise-fix-move-014-gate-rebind`, `manager_ruling:58cb64de7f3829dd68cf507d9aebcf378109341b941fa68cc7027a394591a0bf:FIX-MOVE-014-GATE`):** Rebound `integration_repair.finding_attempt_id` for `IO-FLOW-MIGR01-vectors-remote-before-switch` from `run-20261218T022250948535Z-30b3a428` to refreshed current failed attempt `run-20261218T025222681978Z-7608a40f` (completed `2026-12-18T02:53:31.139943+00:00` on `24952d88310ef5bb9b13cd090ae936f3e1c1ddc0`, `contract_sha256: 22414e03fb4314583eccd2500aa0b64af44f91a768a957ec95df8cba43a97519`, `identity_sha256: 7b39ea4da1383a8dad9b137df9781f8b055f36e98f25c751c885ee2fe3a4a2d2`, reproducing the exact same `exit_code: 0` / `unwritten_outputs` evidence-binding failure and byte-identical gate log `8c5400e321a50ddcb57e1bf47ee070656dfd201e01678f36863613784588ddc4`). All requirements (`AC-1..AC-2`, `TC-1..TC-3`), write permissions, tests, verify commands, gate bindings, `MOVE-014` handoff, locked flows, and all 32 acceptance steps remain unchanged.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "fixtures": {},
  "guardrails": {
    "write_allowed": [
      ".spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (MODIFY)",
      "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts (MODIFY)"
    ],
    "write_prohibited": [
      "packages/platform/tests/unit/migrate-flow-evidence-paths.test.ts (Standing 39-case static pin and evidence-path guard must remain untouched and pass as-is.)",
      "packages/platform/src/** (Product CLI and migration loader code are already verified by MOVE-014 and must not be modified by this gate-binding repair.)",
      "packages/archive/** (Archive D1 schema, migrations, and Workers AI embedding worker are untouched by this repair.)",
      ".spec/state.json (Outcome state is owned by the runner and outcome-state CLI.)",
      ".spec/tasks/oc-move-known-worked/human-flows.json (Locked flow manifest is read-only and must remain byte-identical.)",
      ".spec/outcomes/oc-move-known-worked/human-flows.json (Outcome locked flow manifest is read-only and must remain byte-identical.)",
      ".spec/tasks/oc-move-known-worked/SPRINT.md (Sprint index and all 32 Human Testing Gate steps are updated only by planner publication, never by the implementer.)"
    ]
  },
  "integration_repair": {
    "obligation_id": "IO-FLOW-MIGR01-vectors-remote-before-switch",
    "finding_attempt_id": "run-20261218T025222681978Z-7608a40f"
  },
  "requirements": [
    {
      "description": "GIVEN .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md whose gate-move-014-vectors-remote currently declares untracked .tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json as evidence_artifacts WHEN FIX-MOVE-014-GATE provenance parses TASK-MOVE-014.md's REQUIREMENT-CONTRACT v1 and verifies every declared evidence_artifacts path on disk and via real git ls-files --error-unmatch THEN gate-move-014-vectors-remote.evidence_artifacts equals exactly [\"bin/holo\", \"packages/platform/src/cli/commands/migrate.ts\", \"packages/platform/src/migrate/load/reembed.ts\"], each entry is a real git-tracked regular file covered by obligation.recheck_paths, no .tmp/ path remains, and the negative control confirms real git ls-files --error-unmatch rejects the retired untracked .tmp JSON path.",
      "flow_ref": null,
      "given": "The repository checkout containing `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` (whose `gate-move-014-vectors-remote.evidence_artifacts` initially lists the untracked output `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`, causing `integration-run` attempt `run-20261218T022250948535Z-30b3a428` to fail despite exit 0) and the three committed CLI/loader source files `bin/holo`, `packages/platform/src/cli/commands/migrate.ts`, and `packages/platform/src/migrate/load/reembed.ts`.",
      "id": "AC-1",
      "maps_to_ac": null,
      "name": "Rebind gate-move-014-vectors-remote.evidence_artifacts in TASK-MOVE-014.md to git-tracked committed provenance",
      "positive_example": "`gate-move-014-vectors-remote.evidence_artifacts` equals `[\"bin/holo\", \"packages/platform/src/cli/commands/migrate.ts\", \"packages/platform/src/migrate/load/reembed.ts\"]`, every entry exists as a regular file covered by `recheck_paths`, `git ls-files --error-unmatch` exits 0 for all 3 entries, and `git ls-files --error-unmatch` exits 1 for `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`.",
      "primary": true,
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-GATE provenance"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"FIX-MOVE-014-GATE provenance\""
          ],
          "range": "Real contract JSON parsing of TASK-MOVE-014.md and real git ls-files --error-unmatch provenance verification against this checkout"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Extract and parse the single REQUIREMENT-CONTRACT v1 JSON block from .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md and resolve obligation IO-FLOW-MIGR01-vectors-remote-before-switch and gate gate-move-014-vectors-remote.",
                "Assert gate.evidence_artifacts equals ['bin/holo', 'packages/platform/src/cli/commands/migrate.ts', 'packages/platform/src/migrate/load/reembed.ts'] with zero .tmp/ paths, verify every entry exists on disk as a regular file and appears in obligation.recheck_paths, run real git ls-files --error-unmatch on all 3 paths, and run a negative-control git ls-files --error-unmatch on '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json'."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No '.tmp/' path or '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json' entry remains in gate-move-014-vectors-remote.evidence_artifacts.",
                "Empty evidence_artifacts (0 entries), missing files, glob patterns, or untracked paths never pass."
              ],
              "must_observe": [
                "gate-move-014-vectors-remote.evidence_artifacts has length 3 and exact entries [\"bin/holo\", \"packages/platform/src/cli/commands/migrate.ts\", \"packages/platform/src/migrate/load/reembed.ts\"].",
                "Real git ls-files --error-unmatch exits 0 and reports all 3 paths ('bin/holo', 'packages/platform/src/cli/commands/migrate.ts', 'packages/platform/src/migrate/load/reembed.ts'), each exists as a regular file on disk, and all 3 appear in obligation.recheck_paths.",
                "Negative control: real git ls-files --error-unmatch on '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json' exits nonzero (1), proving untracked outputs cannot pass as committed provenance."
              ]
            },
            "start_state": {
              "description": "Repository checkout where .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md initially declares untracked '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json' in gate-move-014-vectors-remote.evidence_artifacts while the 3 committed provenance files exist tracked in Git.",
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
        "given": "Repository checkout containing .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md and the three git-tracked CLI/loader source files.",
        "id": "FIX-MOVE-014-GATE/AC-1",
        "negative_control": {
          "would_fail_if": [
            "Leave '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json' in gate-move-014-vectors-remote.evidence_artifacts: both the exact provenance array assertion and the real git ls-files --error-unmatch check fail.",
            "Replace evidence_artifacts with an empty list, missing file, or untracked path: length, statSync, and git ls-files --error-unmatch assertions fail.",
            "Stub or omit the git ls-files call: the negative control checking that '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json' is rejected by git ls-files fails."
          ]
        },
        "primary": true,
        "test_tier": "unit",
        "then": "gate-move-014-vectors-remote.evidence_artifacts equals [\"bin/holo\", \"packages/platform/src/cli/commands/migrate.ts\", \"packages/platform/src/migrate/load/reembed.ts\"], all 3 pass real git ls-files --error-unmatch and exist on disk and in recheck_paths, no .tmp/ path remains, and the untracked .tmp negative control fails git ls-files.",
        "tier": "visible",
        "unit_test_justified": true,
        "verification_service": "Real .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md REQUIREMENT-CONTRACT v1 bytes on disk and real git ls-files provenance checks against this checkout under Vitest unit lane",
        "when": "FIX-MOVE-014-GATE provenance parses TASK-MOVE-014.md's REQUIREMENT-CONTRACT v1 and checks each declared evidence_artifacts path against the filesystem, recheck_paths, and real git ls-files."
      },
      "test_file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
      "test_function": "FIX-MOVE-014-GATE provenance",
      "test_tier": "unit",
      "then": "`gate-move-014-vectors-remote.evidence_artifacts` equals exactly `[\"bin/holo\", \"packages/platform/src/cli/commands/migrate.ts\", \"packages/platform/src/migrate/load/reembed.ts\"]`, every entry exists as a regular file on disk, appears in `obligation.recheck_paths`, and passes real `git ls-files --error-unmatch`, zero `.tmp/` entries remain, and the negative control proves real `git ls-files --error-unmatch` rejects `.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json`.",
      "type": "acceptance_criterion",
      "verification_service": "Real .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md REQUIREMENT-CONTRACT v1 bytes on disk and real git ls-files provenance checks against this checkout under Vitest unit lane",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"FIX-MOVE-014-GATE provenance\"",
      "when": "`FIX-MOVE-014-GATE provenance` parses `.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md`'s `REQUIREMENT-CONTRACT v1` and checks every `gate-move-014-vectors-remote.evidence_artifacts` entry against the filesystem, `recheck_paths`, and real `git ls-files --error-unmatch`."
    },
    {
      "description": "GIVEN .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md, SPRINT.md, and human-flows.json in this checkout WHEN FIX-MOVE-014-GATE preservation validates the post-repair TASK-MOVE-014.md gate binding, handoff, requirements, locked human-flows.json, and all 32 Human Testing Gate steps in SPRINT.md THEN gate-move-014-vectors-remote binds the 3 committed provenance files while preserving command './bin/holo migrate vectors --env rehearsal', all 3 expected stdout assertions, no-Postgres setup, flow_ref, owner_bindings, all 10 requirements, MOVE-014 ## Handoff (commit_sha 5b8ec3b9edaa836d9479772b98aaf81ffa844e08), all 6 locked flows in human-flows.json, integration_schedule version 1, and all 32 numbered acceptance steps in SPRINT.md.",
      "flow_ref": null,
      "given": "`.spec/tasks/oc-move-known-worked/TASK-MOVE-014.md` (with completed `MOVE-014` contract and `## Handoff`), `.spec/tasks/oc-move-known-worked/human-flows.json` (6 locked flows), and `.spec/tasks/oc-move-known-worked/SPRINT.md` (`integration_schedule` version `1` and 32 numbered acceptance steps).",
      "id": "AC-2",
      "maps_to_ac": null,
      "name": "Preserve MOVE-014 gate command, assertions, no-Postgres condition, handoff, locked flows, and all 32 acceptance steps",
      "positive_example": "`gate-move-014-vectors-remote` binds the 3 committed provenance files while retaining `command: \"./bin/holo migrate vectors --env rehearsal\"`, all 3 `expected` lines, `Unset DATABASE_URL` setup, `owner_bindings`, `MOVE-014` `## Handoff` (`commit_sha: \"5b8ec3b9edaa836d9479772b98aaf81ffa844e08\"`), 6 locked flows in `human-flows.json`, and 32 numbered gate steps in `SPRINT.md`.",
      "primary": false,
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-GATE preservation"
      },
      "scenario": {
        "build_proof": {
          "examples": [
            "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"FIX-MOVE-014-GATE preservation\""
          ],
          "range": "Real disk reads of TASK-MOVE-014.md, SPRINT.md, and human-flows.json verifying repaired gate evidence_artifacts alongside untouched command, expected, setup, handoff, locked flows, and 32 acceptance steps"
        },
        "cases": [
          {
            "action": {
              "actor": "operator",
              "steps": [
                "Parse .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md REQUIREMENT-CONTRACT v1 and ## Handoff JSON, asserting repaired evidence_artifacts (no .tmp/ entry) plus unchanged command, kind, phase, owner_task_id, expected, setup, flow_ref, owner_bindings, available_after, build_identity, 10 requirements, 33 recheck_paths, and MOVE-014 handoff commit_sha.",
                "Parse .spec/tasks/oc-move-known-worked/human-flows.json and .spec/tasks/oc-move-known-worked/SPRINT.md, asserting all 6 locked flows (including FLOW-MIGR01-vectors-remote-before-switch), integration_schedule version 1, and all 32 numbered gate steps (1..32, step 19 no-Postgres command, step 32 First contact)."
              ]
            },
            "end_state": {
              "must_not_observe": [
                "No '.tmp/' entry remains in gate-move-014-vectors-remote.evidence_artifacts and no 'pnpm vitest' substitution appears in gate.command.",
                "None of the 32 gate steps, 6 locked flows, 10 MOVE-014 requirements, or MOVE-014 ## Handoff fields is removed, empty, or blank."
              ],
              "must_observe": [
                "gate-move-014-vectors-remote keeps command './bin/holo migrate vectors --env rehearsal', kind 'runtime_command', phase 'post-integration', owner_task_id 'MOVE-014', 3 exact expected lines, setup naming 'Unset DATABASE_URL' and 'CLOUDFLARE_API_TOKEN', and 3 committed provenance evidence_artifacts.",
                "TASK-MOVE-014.md keeps 10 requirements (AC-1..AC-3, TC-1..TC-7), 33 recheck_paths, and ## Handoff JSON with task 'MOVE-014' and commit_sha '5b8ec3b9edaa836d9479772b98aaf81ffa844e08'.",
                "human-flows.json keeps 6 locked flows including FLOW-MIGR01-vectors-remote-before-switch, and SPRINT.md keeps integration_schedule version '1' and 32 numbered gate steps (1..32) with step 19 running 'env -u DATABASE_URL ./bin/holo migrate vectors --env rehearsal' and step 32 starting '**First contact:**'."
              ]
            },
            "start_state": {
              "description": "Repository checkout holding .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (completed MOVE-014 contract and handoff), human-flows.json (6 locked flows), and SPRINT.md (integration_schedule version 1 and 32 acceptance steps).",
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
        "given": "Repository checkout containing TASK-MOVE-014.md, human-flows.json, and SPRINT.md.",
        "id": "FIX-MOVE-014-GATE/AC-2",
        "negative_control": {
          "would_fail_if": [
            "Leave '.tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json' in gate-move-014-vectors-remote.evidence_artifacts or change gate.command away from './bin/holo migrate vectors --env rehearsal': the post-repair invariant assertion fails.",
            "Remove or weaken any of the 3 expected assertions, the Unset DATABASE_URL setup instruction, owner_bindings, MOVE-014's ## Handoff commit_sha, any of the 6 locked flows, or any of the 32 SPRINT.md acceptance steps: the preservation assertions fail."
          ]
        },
        "primary": false,
        "test_tier": "unit",
        "then": "TASK-MOVE-014.md binds the 3 committed provenance files while preserving command, expected, no-Postgres setup, flow_ref, owner_bindings, 10 requirements, and MOVE-014 ## Handoff; human-flows.json keeps all 6 locked flows; SPRINT.md keeps integration_schedule version 1 and all 32 acceptance steps.",
        "tier": "visible",
        "unit_test_justified": true,
        "verification_service": "Real .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md, SPRINT.md, and human-flows.json files read from this checkout under Vitest unit lane",
        "when": "FIX-MOVE-014-GATE preservation inspects TASK-MOVE-014.md, human-flows.json, and SPRINT.md from disk."
      },
      "test_file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
      "test_function": "FIX-MOVE-014-GATE preservation",
      "test_tier": "unit",
      "then": "`gate-move-014-vectors-remote` binds the 3 committed provenance files while preserving `command: \"./bin/holo migrate vectors --env rehearsal\"`, all 3 `expected` stdout assertions, both `setup` lines (including `Unset DATABASE_URL` and `CLOUDFLARE_API_TOKEN`), `flow_ref`, `owner_bindings`, all 10 `MOVE-014` requirements, and `## Handoff` (`commit_sha: \"5b8ec3b9edaa836d9479772b98aaf81ffa844e08\"`), while `human-flows.json` retains all 6 locked flows and `SPRINT.md` retains `integration_schedule` version `1` and all 32 numbered acceptance steps.",
      "type": "acceptance_criterion",
      "verification_service": "Real .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md, SPRINT.md, and human-flows.json files read from this checkout under Vitest unit lane",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"FIX-MOVE-014-GATE preservation\"",
      "when": "`FIX-MOVE-014-GATE preservation` parses `TASK-MOVE-014.md`, `human-flows.json`, and `SPRINT.md` from disk after the repair."
    },
    {
      "description": "FIX-MOVE-014-GATE provenance test verifies gate-move-014-vectors-remote.evidence_artifacts equals [bin/holo, packages/platform/src/cli/commands/migrate.ts, packages/platform/src/migrate/load/reembed.ts], rejects any .tmp/ path, confirms each entry is an existing git-tracked regular file covered by recheck_paths, and proves via negative control that real git ls-files --error-unmatch rejects the retired .tmp JSON path.",
      "id": "TC-1",
      "maps_to_ac": "AC-1",
      "positive_example": "`FIX-MOVE-014-GATE provenance` fails RED before editing `TASK-MOVE-014.md` (reporting the `.tmp/...json` mismatch) and passes GREEN after replacing `evidence_artifacts` with the 3 tracked provenance files.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-GATE provenance"
      },
      "test_file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
      "test_function": "FIX-MOVE-014-GATE provenance",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"FIX-MOVE-014-GATE provenance\""
    },
    {
      "description": "FIX-MOVE-014-GATE preservation test verifies TASK-MOVE-014.md keeps command './bin/holo migrate vectors --env rehearsal', all 3 expected assertions, no-Postgres setup, flow_ref, owner_bindings, 10 requirements, 33 recheck_paths, and MOVE-014 ## Handoff (commit_sha 5b8ec3b9edaa836d9479772b98aaf81ffa844e08), while human-flows.json keeps all 6 locked flows and SPRINT.md keeps integration_schedule version 1 and all 32 acceptance steps.",
      "id": "TC-2",
      "maps_to_ac": "AC-2",
      "positive_example": "`FIX-MOVE-014-GATE preservation` fails RED before editing `TASK-MOVE-014.md` and passes GREEN once only `gate-move-014-vectors-remote.evidence_artifacts` is updated with every preserved field intact.",
      "proof": {
        "file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
        "kind": "test",
        "name": "FIX-MOVE-014-GATE preservation"
      },
      "test_file": "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts",
      "test_function": "FIX-MOVE-014-GATE preservation",
      "test_tier": "unit",
      "type": "test_criterion",
      "verify": "pnpm vitest run --project unit packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts -t \"FIX-MOVE-014-GATE preservation\""
    },
    {
      "description": "Existing vectorVerdict precedence, formatMadeByLine 1,886 comma formatting, and static no-Postgres/no-local-fleet checks in packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts remain intact and green.",
      "id": "TC-3",
      "maps_to_ac": "AC-2",
      "positive_example": "All 4 existing `vectorVerdict` unit cases in `migrate-vectors-local-fleet.test.ts` exit 0 with 0 skipped.",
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
    }
  ],
  "supersedes": [
    "packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts"
  ],
  "task_id": "FIX-MOVE-014-GATE",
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
  "task": "FIX-MOVE-014-GATE",
  "commit_sha": "c1c2293d33ffd40cfea121630e59f873b3642f04",
  "done": "Rebound gate-move-014-vectors-remote.evidence_artifacts in .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md (lines 319-321) from the unwritten untracked .tmp/oc-move-known-worked/e2e-evidence/FLOW-MIGR01-vectors-remote-before-switch.json path to the three git-tracked committed provenance files [\"bin/holo\", \"packages/platform/src/cli/commands/migrate.ts\", \"packages/platform/src/migrate/load/reembed.ts\"] while keeping every other line of TASK-MOVE-014.md (including command, expected assertions, no-Postgres setup, owner_bindings, flow_ref, 33 recheck_paths, 10 requirements, and MOVE-014 ## Handoff) byte-identical. Added strict red-first regression suites FIX-MOVE-014-GATE provenance (using real git ls-files --error-unmatch with an untracked .tmp negative control) and FIX-MOVE-014-GATE preservation (verifying TASK-MOVE-014.md, human-flows.json's 6 locked flows, and SPRINT.md's integration_schedule version 1 and 32 acceptance steps) to packages/platform/tests/unit/migrate-vectors-local-fleet.test.ts; all 45 unit tests (6 in migrate-vectors-local-fleet.test.ts and 39 in untouched migrate-flow-evidence-paths.test.ts), Biome, root and platform typechecks, and fallow boundaries passed.",
  "deviations": [
    "TC-3 (vectorVerdict) is a standing preservation check already passing on trunk; its pre-edit baseline receipt is stored at implementer-cycle-1/red/tc-3-vector-verdict.log (exit 0) while all new/repaired behavior requirements (AC-1, AC-2, TC-1, TC-2) carry exit-1 behavioral RED receipts captured before editing .spec/tasks/oc-move-known-worked/TASK-MOVE-014.md."
  ],
  "concerns": [],
  "findings": [
    "The host PATH lacked a preinstalled fallow binary for lefthook repo-boundaries and pnpm fallow:boundaries; prepending the cached npx fallow@3.20.0 bin directory (/home/user/.npm/_npx/45ad2e1284f5718d/node_modules/fallow/bin) allowed both pnpm fallow:boundaries and the real lefthook pre-commit hook to pass without bypassing hooks."
  ],
  "scope_impact": [],
  "feedback": []
}
```
