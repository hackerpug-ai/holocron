# Retired plan artifacts

Files here were once written into this sprint folder but are not part of the plan: no row in
`../SPRINT.md`, no row in `../../../ROADMAP.md`, no reference in `../human-flows.json`, and no
requirement contract. They are kept for provenance and must not be scheduled, dispatched, or
revised.

## FIX-MOVE-005-WINDOW (retired 2026-11-09)

**Why.** The contract proposed a fix that is already in the trunk, and its work is already
covered by MOVE-005:

- The exact change it asks for — `WINDOW_COLUMN` becoming a per-table `WINDOW_COLUMNS` map
  (`documents` → `updated_at`; `document_assets`, `sources`, `passages`, `file_objects` →
  `created_at`) plus an optional `ExportOptions.bundleDir` — is committed at `d135b1c6f`
  ("fix(MOVE-005): window each moving table on the column that says when it changed") and is an
  ancestor of `main` through merge `7740ae3ff`.
- `packages/platform/src/migrate/export.ts` in the trunk already carries `WINDOW_COLUMNS` with the
  written reason per table and the resolved `options.bundleDir` (lines 77-90, 299-300).
- MOVE-005's published contract already owns the row-window behavior with its own proven case
  (`--since` / `--until` narrowing every moving table), and MOVE-008 consumes that window.

**Provenance.** The file was added by `8712d8f67` ("spec(FIX-MOVE-005-WINDOW): publish the
implementer's fix contract"), and the same contract was also carried on the fix branch at
`d135b1c6f`. It was registered as a pending row in the PRD's `state.json` but never in `SPRINT.md`
and never in this run's tracker, so no publisher could revise it: a revise ask reserves one
`TASK-*.md` file and requires the task to be present in sprint state.

**Disposition.** The PRD state row was pruned with
`prd_state.py seed-tasks --prune` and the file moved here in the same commit. MOVE-005's own
contract and code remain the single place that behavior is planned and proven.
