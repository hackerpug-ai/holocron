# TASK: FIX-GATE06-AMEND-1 — Spell out the D5 holdout row's LIVE_ORIGIN export (close the handoff's "Same export" anaphora finding)

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 1 · **Wave:** G
> **Status:** ⬜ Pending
> **Priority:** P2 · **Assignee:** planner · **Proposed by:** GATE06-AMEND handoff (scope_impact item 1; reviewer cycle-6 LOW item 1)
> **TDD_MODE:** n/a (documentation-only) · **RED_GREEN_REQUIRED:** no

## What this does

GATE06-AMENDMENT.md's D5 red-proof ledger has two adjacent rows for EDGE-008 flows. Cycle 6's R5 fix
changed the TWO-OUTCOME row's export to `GATE06_LIVE_ORIGIN=https://holocron-web.justin-d51.workers.dev`.
The next row — `EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` — still says
"Same export", but its referent silently flipped with that edit. The holdout row's own failure mode
("fail against the real 403") and FIX-GATE06-4 AC-2's own documented RED (`FIX-GATE06-4-*.md:126`,
origin-docs) both say the holdout flow's RED export is `https://origin-docs.holocrnlib.com`, not the
workers.dev preview. One locked flow should carry one documented RED, spelled out in its own row.

**Depends on:** none
**Depended on by:** the human testing gate run (a D5 row whose export reads wrong sends the gate's
RED-replay verification at the wrong origin)

## WRITE-ALLOWED

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` (MODIFY — the D5 holdout row only, plus a one-line cycle-6 handoff note recording the change)

**WRITE-PROHIBITED:** everything else, including FIX-GATE06-3/FIX-GATE06-4 task files and every file
under `packages/`.

## Acceptance criteria

**AC-1** — In GATE06-AMENDMENT.md's D5 red-proof ledger, the row for
`EDGE-008/the-reachable-surface-holdout-and-the-named-zone-edge-exception` no longer says "Same
export": it spells out `Export GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com` (matching
FIX-GATE06-4 AC-2's documented RED) and keeps its existing failure-mode description (the hostile-path
sweep's expected shapes fail against the real 403). The adjacent TWO-OUTCOME row's workers.dev export
is unchanged.
**Verify:** `grep -n 'Same export' .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` prints nothing, and
`grep -c 'GATE06_LIVE_ORIGIN=https://origin-docs.holocrnlib.com' .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` is ≥ 1 with at least one hit in the D5 holdout row.

**AC-2** — The amendment document records the change: a short note (one to three lines) stating the
holdout row's export was spelled out at cycle-6 handoff to resolve the anaphora the cycle-6 R5 edit
created, citing the handoff finding. No other section's meaning changes.
**Verify:** `git diff main...HEAD -- .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/GATE06-AMENDMENT.md` shows only the D5 row edit and the note; the note names the handoff.

## TEST CRITERIA

| ID | Given | When | Then |
|----|-------|------|------|
| TC-1 | The amendment doc as merged at `898c0cc4` | AC-1's verify commands run | "Same export" count = 0; origin-docs export present in the D5 holdout row |
| TC-2 | The cycle-6 handoff JSON (this task's Proposed by) | AC-2's verify runs | the note cites the handoff finding verbatim in substance |

## CRITICAL CONSTRAINTS

- Documentation only: no code, no test files, no `packages/` paths.
- Do not renumber or reword any other D5 row; the TWO-OUTCOME row's workers.dev export is the
  cycle-6 R5-correct value and must survive untouched.
