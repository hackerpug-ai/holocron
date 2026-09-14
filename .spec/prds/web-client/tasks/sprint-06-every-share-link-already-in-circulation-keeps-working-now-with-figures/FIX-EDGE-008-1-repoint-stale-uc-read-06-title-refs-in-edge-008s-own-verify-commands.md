# TASK: FIX-EDGE-008-1 — Re-point EDGE-008's stale UC-READ-06 title references so its own verify commands match the renamed test

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 1 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P1 · **Assignee:** planner · **Proposed by:** FIX-GATE06-4 handoff (scope_impact item 1)
> **TDD_MODE:** n/a (documentation-only) · **RED_GREEN_REQUIRED:** no

## What this does

FIX-GATE06-4 (landed `b3fcbbeed`, merged `e9b383f0d`) renamed the live two-outcome test title from
`UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` to
`EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` inside
`packages/web/e2e/sprint-06/token-matrix-live.spec.ts`. EDGE-008's own task file predates that rename:
its REQUIREMENT-CONTRACT `test_function` field for AC-1 and its TC-1/TC-4 verify commands
(`EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md` around lines 194 and 197)
still grep `--grep "UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third"` — as written
they now match ZERO tests in that file. Re-running EDGE-008's verify commands verbatim silently
proves nothing. (The locked flow itself is safe: READ06-002's local `token-path-outcomes.spec.ts`
still owns the old title; FIX-GATE06-4's Amendments section in this same file documents the split.)

**Depends on:** none
**Depended on by:** the human testing gate run (EDGE-008's AC/TC verify commands must be runnable as written)

## WRITE-ALLOWED

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md` (MODIFY — the stale TEST_FUNCTION field and TC-1/TC-4 verify commands only, plus a one-line note recording the re-point)

**WRITE-PROHIBITED:** everything else — every file under `packages/`, every other task file, the
renamed test itself, `human-flows.json`, `gate-plan.json`.

## Acceptance criteria

**AC-1** — Every verify command and TEST_FUNCTION reference in the EDGE-008 task file that
selected a test by title inside `token-matrix-live.spec.ts` now names
`EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` (or is explicitly marked superseded-by
FIX-GATE06-4 with the new title stated). References to the OLD title that belong to
READ06-002's local `token-path-outcomes.spec.ts` (which still owns `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` in that OTHER file) are NOT touched.
**Verify:** `grep -c 'EDGE-008/the-two-outcome-contract-holds-on-the-live-zone' .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md` is ≥ 1; and for each remaining `UC-READ-06/the-token-path` occurrence in that file, the surrounding text names `token-path-outcomes.spec.ts` (READ06-002's file) or is marked superseded — no occurrence still claims to select a test inside `token-matrix-live.spec.ts`.

**AC-2** — A short note (one to three lines) in the task file records the re-point, citing the
FIX-GATE06-4 handoff scope_impact finding.
**Verify:** `grep -c 'FIX-GATE06-4' .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/EDGE-008-live-zone-token-matrix-contract-sweep-post-cutover-plus-the.md` increased vs its pre-edit value, with the new note among the matches.

## TEST CRITERIA

| ID | Given | When | Then |
|----|-------|------|------|
| TC-1 | The EDGE-008 task file as merged at `e9b383f0d` | AC-1's verify commands run | new title present in the verify commands; no occurrence still points the old title at token-matrix-live.spec.ts |
| TC-2 | The FIX-GATE06-4 handoff JSON | AC-2's verify runs | the note cites the handoff finding |

## CRITICAL CONSTRAINTS

- Documentation only: no code, no test files, no `packages/` paths, no `human-flows.json` /
  `gate-plan.json` edits.
- The rename itself is LAND and CORRECT — do not undo it or rename anything back. The two-outcome
  live test's locked-flow identity is `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`;
  READ06-002's local spec keeps `UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`.
