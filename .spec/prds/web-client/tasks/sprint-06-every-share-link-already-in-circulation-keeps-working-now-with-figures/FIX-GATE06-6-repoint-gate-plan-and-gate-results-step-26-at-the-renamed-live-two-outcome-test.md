# TASK: FIX-GATE06-6 — Re-point gate-plan.json and gate-results.json step 26 at the renamed live two-outcome test

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 1 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** planner · **Proposed by:** FIX-EDGE-008-1 handoff (scope_impact item 1)
> **TDD_MODE:** n/a (gate-plan text only) · **RED_GREEN_REQUIRED:** no

## What this does

FIX-GATE06-4 renamed the live two-outcome test to
`EDGE-008/the-two-outcome-contract-holds-on-the-live-zone` inside
`packages/web/e2e/sprint-06/token-matrix-live.spec.ts`, and FIX-EDGE-008-1 re-pointed EDGE-008's task
file. But the gate runner's own artifacts still carry the ZERO-MATCH trap:
`gate-plan.json` `$.steps[25].text` (gate step 26) and `gate-results.json` `$.steps[25].text`
(line ~492) still instruct the runner to grep the OLD title
(`UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third`) against
`token-matrix-live.spec.ts`. A human gate run executing step 26 verbatim matches zero tests and
silently proves nothing — the same failure mode that made sprint-06's first gate run fail 0/27.
`human-flows.json` is clean (its two-outcome flow already targets the right file/title).

Re-point BOTH step-26 texts at `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`. The next
`/kb-run-human-tests` run regenerates `gate-results.json` from the plan; until then both texts must
at least name a test that exists in the file they target.

**Depends on:** none
**Depended on by:** the sprint-06 human testing gate run (step 26 must select the live two-outcome test)

## WRITE-ALLOWED

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate-plan.json` (MODIFY — the step-26 `text` field only)
- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate-results.json` (MODIFY — the step-26 `text` field only)

**WRITE-PROHIBITED:** everything else — `human-flows.json`, every task file, every file under
`packages/`, every other gate step.

## Acceptance criteria

**AC-1** — Both step-26 `text` fields (gate-plan.json `$.steps[25]` and gate-results.json
`$.steps[25]`) select the test by the NEW title `EDGE-008/the-two-outcome-contract-holds-on-the-live-zone`
in `packages/web/e2e/sprint-06/token-matrix-live.spec.ts`. No other step's text changes.
**Verify:** `python3 -c "import json;d=json.load(open('.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate-plan.json'));t=d['steps'][25]['text'];assert 'EDGE-008/the-two-outcome-contract-holds-on-the-live-zone' in t and 'UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third' not in t, t"` exits 0, and the same command against gate-results.json exits 0. Both files still parse as JSON.

**AC-2** — The rest of both files is byte-identical to the parent commit's versions (only the two
step-26 text fields changed).
**Verify:** `git diff HEAD~1 -- <gate-plan.json> <gate-results.json>` (after staging) shows exactly
two changed regions, both inside step-26 text fields; or run a JSON-level diff of every other step's
text against the parent and confirm zero differences.

## TEST CRITERIA

| ID | Given | When | Then |
|----|-------|------|------|
| TC-1 | The two gate JSONs as merged at `92f08010f` | AC-1's python asserts run | both exit 0: new title present, old title absent, JSON parses |
| TC-2 | The parent commit's gate JSONs | AC-2's diff inspection | only the two step-26 text fields differ |

## CRITICAL CONSTRAINTS

- Text-only change inside two JSON `text` fields. Do not touch step ordering, step ids, expected
  results, artifact paths, or any other step. Do not "improve" any wording beyond the title
  substitution that makes step 26 select a real test.
- The OLD title still belongs to READ06-002's local `token-path-outcomes.spec.ts`; if step 26's text
  mentions that file/title anywhere, that mention refers to the OTHER file — leave any such mention
  intact and only fix the selection that targets `token-matrix-live.spec.ts`.
