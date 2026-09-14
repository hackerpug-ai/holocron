# TASK: FIX-GATE06-6 — Re-point gate-plan.json and gate-results.json step 26 at the renamed live two-outcome test

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 1 · **Wave:** G
> **Status:** ✅ Completed
> **Commit:** `24bfb238cccafeaa4f23b5d48a157215b01a6e9c` (reviewer `cloudflare-workers-reviewer` APPROVED cycle 1; merged as `6d9cf6e22`)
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

## Handoff

```json
{
  "task": "FIX-GATE06-6",
  "commit_sha": "24bfb238cccafeaa4f23b5d48a157215b01a6e9c",
  "done": "Landed two one-line title substitutions re-pointing gate step 26's human instruction at the renamed live two-outcome test: gate-plan.json:340 and gate-results.json:492 now --grep EDGE-008/the-two-outcome-contract-holds-on-the-live-zone against packages/web/e2e/sprint-06/token-matrix-live.spec.ts instead of the pre-rename UC-READ-06 title. Approved by cloudflare-workers-reviewer cycle 1 and merged to main as 6d9cf6e22. AC-1/AC-2 evidence saved under .tmp/FIX-GATE06-6/cycle-1/green/ (ac1-verify.log, ac2-json-diff.log); JSON-level diff vs parent 842c720a8 confirmed steps[25].text was the only changed field in either file.",
  "deviations": [],
  "concerns": [
    "Step 26 is now internally inconsistent: its text selects the live-zone test but its machine assertion gate-plan.json:347 still lists flow id UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third, which after the GATE06-AMEND D1 rename resolves to the LOCAL-spec flow — so run_flow --step 26 will grade a different flow than the one the text instructs the human to run, and the text-level fix alone cannot turn step 26 green.",
    "gate-results.json step 26 still carries the stale failing-run fields (result: fail, evidence, failure) from the 2026-09-12 gate run — expected, since the next /kb-run-human-tests regenerates gate-results from the plan, but anyone reading it before that run sees a FAIL that predates both this fix and the EDGE-008 rename."
  ],
  "findings": [
    "human-flows.json now contains BOTH ids: UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third runs the local packages/web/e2e/sprint-06/token-path-outcomes.spec.ts, and EDGE-008/the-two-outcome-contract-holds-on-the-live-zone runs token-matrix-live.spec.ts — so the old id is still live and a blanket find-and-replace of it would break the legitimately-local steps 5 and 15.",
    "The old flow id also appears in gate-plan.json assertion.flow_ids for steps 1, 11, 23, and 24, whose texts name neither spec file — I did not classify those against live vs local, so they need a sweep before the next gate run.",
    "Step 26's text ends mid-word ('per-case status/content-type c') — pre-existing truncation inherited from the parent commit, cosmetic only and deliberately left alone."
  ],
  "scope_impact": [
    {
      "target": "GATE:EDGE-008/the-two-outcome-contract-holds-on-the-live-zone",
      "found": "Step 26's machine-graded assertion (gate-plan.json:347) still names UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third, so run_flow grades the local-spec flow while the text now instructs the live-zone grep — a new FIX-GATE06 task is needed (one-field change, exactly the shape FIX-GATE06-6 had but in assertion.flow_ids instead of text).",
      "change": "Add a follow-up task to set gate-plan.json $.steps[25].assertion.flow_ids to [\"EDGE-008/the-two-outcome-contract-holds-on-the-live-zone\"], leaving steps 5/15 (legitimately local) untouched."
    },
    {
      "target": "ROADMAP",
      "found": "Steps 1, 11, 23, and 24 of gate-plan.json also assert the UC-READ-06 two-outcome flow id, and no step-level audit has confirmed each still points at the flow its text describes after the D1 rename split the old id into local (UC-READ-06) and live (EDGE-008) flows.",
      "change": "Schedule a one-pass gate-plan audit that maps every flow_id-bearing step to the spec file its text targets and flags text/assertion divergences before the next sprint-06 human gate run."
    }
  ],
  "feedback": []
}
```
