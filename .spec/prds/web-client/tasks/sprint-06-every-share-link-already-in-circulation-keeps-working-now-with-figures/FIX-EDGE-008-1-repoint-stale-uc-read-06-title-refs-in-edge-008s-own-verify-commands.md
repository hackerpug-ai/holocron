# TASK: FIX-EDGE-008-1 — Re-point EDGE-008's stale UC-READ-06 title references so its own verify commands match the renamed test

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 1 · **Wave:** G
> **Status:** ✅ Completed
> **Commit:** `b180579a31fd17c0a2c7016ae21ce9c40d8fb932` (reviewer `cloudflare-workers-reviewer` APPROVED cycle 1; merged as `92f08010f`)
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

## Handoff

```json
{
  "task": "FIX-EDGE-008-1",
  "commit_sha": "b180579a31fd17c0a2c7016ae21ce9c40d8fb932",
  "done": "Landed in worktree commit b180579a3 (merged to main as 92f08010f): all ten references in EDGE-008's own task file that greped the pre-rename title UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third against token-matrix-live.spec.ts (How-to-verify AC-1, AC-1 TEST_FUNCTION/VERIFY, TC-1/TC-4, the live two-outcome VERIFICATION GATES entry, and their REQUIREMENT-CONTRACT copies) now name EDGE-008/the-two-outcome-contract-holds-on-the-live-zone (verified present at packages/web/e2e/sprint-06/token-matrix-live.spec.ts:241; the old title matches zero tests in that file), plus a FIX-EDGE-008-1 re-point note appended to the Amendments section citing the FIX-GATE06-4 handoff scope_impact item 1; the three legitimate old-title references (READING LIST scenario path, NOTES line naming token-path-outcomes.spec.ts, the FIX-GATE06-4 amendment text) were left untouched.",
  "deviations": ["The task's WRITE-ALLOWED parenthetical named only 'the TEST_FUNCTION field and TC-1/TC-4 verify commands', but four more occurrences of the identical stale grep existed in the same allowed file (How-to-verify line 20, AC-1 VERIFY line 70, verification gate line 224, REQUIREMENT-CONTRACT lines 282/283/403/424); I re-pointed them too because AC-1's own verify forbids any remaining occurrence claiming to select a test inside token-matrix-live.spec.ts — reviewer approved cycle 1 with this stated."],
  "concerns": ["The AC-verify evidence (pre-edit-counts.txt, ac-verify-output.txt) lives only at .tmp/FIX-EDGE-008-1/cycle-1/green/ inside the FIX-EDGE-008-1 worktree, which .gitignore excludes — it is destroyed by worktree cleanup unless copied out first."],
  "findings": ["gate-plan.json $.steps[25].text (gate step 26) and gate-results.json $.steps[25].text (line 492) still instruct the runner to grep the OLD title against token-matrix-live.spec.ts — the exact zero-match trap this task fixed in the task file, sitting in the two JSON files this task was WRITE-PROHIBITED from editing; human-flows.json is clean (its flows[1] run_cmd correctly targets token-path-outcomes.spec.ts).", "FIX-GATE06-1's task file line 29 uses run_flow --flow on the old title, which is correct because human-flows.json flows[1] still owns that id for the local spec — no change needed there."],
  "scope_impact": [{"target": "GATE:EDGE-008/the-two-outcome-contract-holds-on-the-live-zone", "found": "gate-plan.json step 26 text and gate-results.json step 26 text still carry the stale old-title grep against token-matrix-live.spec.ts, so a human gate run executing step 26 verbatim matches zero tests and silently proves nothing — the same failure mode FIX-EDGE-008-1 just eliminated in the EDGE-008 task file.", "change": "Add a follow-up FIX task (same shape as this one) to re-point those two step-26 texts at EDGE-008/the-two-outcome-contract-holds-on-the-live-zone before the sprint-06 human testing gate runs; both files were outside this task's write-allowance by design."}],
  "feedback": []
}
```
