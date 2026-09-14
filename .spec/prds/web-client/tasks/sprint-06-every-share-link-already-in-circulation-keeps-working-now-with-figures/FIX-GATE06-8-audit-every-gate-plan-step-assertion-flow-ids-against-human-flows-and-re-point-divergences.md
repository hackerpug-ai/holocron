# TASK: FIX-GATE06-8 — Audit every gate-plan step's assertion.flow_ids against human-flows.json and re-point D1-rename divergences

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 2 · **Wave:** H
> **Status:** ⬜ Pending
> **Priority:** P0 · **Assignee:** planner · **Proposed by:** FIX-GATE06-6 handoff (scope_impact item 2)
> **TDD_MODE:** n/a (gate-plan assertion sweep) · **RED_GREEN_REQUIRED:** no

## What this does

The GATE06-AMEND D1 rename split one flow id into two: the old
`UC-READ-06/the-token-path-has-exactly-two-outcomes-and-no-third` now runs the LOCAL spec
(`token-path-outcomes.spec.ts`), while the live-zone flows carry EDGE-008 ids. Step 26's
text/assertion divergence is being fixed by FIX-GATE06-7 (its `assertion.flow_ids`, not its text).
But NO step-level audit has confirmed the remaining flow-id-bearing steps — the handoff names steps
1, 11, 23, and 24 — still assert the flow(s) their own text describes, and that every asserted id
exists in `human-flows.json` with that step's number in its `gate_steps`. Any stale id makes the
grader (`verify-gate-evidence.sh:557`) grade the WRONG flow's evidence: false FAILs, or worse, a
PASS graded against evidence that does not exercise the step.

**The audit (must run against the FIX-GATE06-7-corrected plan):** for every step in
`gate-plan.json` that carries `assertion.flow_ids`:
1. every named id exists in `human-flows.json`;
2. that step's number is in the flow's `gate_steps`;
3. the flow's `run_cmd`/spec file is the file the step's own `text` targets (or, where the text names
   no file, the flow is the one whose gate_steps bind it — record which rule you applied per step).

Re-point any divergent `assertion.flow_ids` to the correct live id(s). Steps 5 and 15 legitimately
assert the LOCAL `UC-READ-06/...` id — do NOT touch them unless the audit proves their text targets
the live spec. Where a step's text is wrong rather than its assertion, do NOT fix the text here —
report it in `findings` (text edits beyond this sweep's contract are a separate decision).

**Depends on:** FIX-GATE06-7 (its step-26 correction must be in the audited plan)
**Depended on by:** the sprint-06 human testing gate run

## WRITE-ALLOWED

- `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate-plan.json` (MODIFY — `assertion.flow_ids` fields of audited steps ONLY; no text changes)

**WRITE-PROHIBITED:** everything else — `gate-results.json`, `human-flows.json`, every task file,
every file under `packages/`, every step's `text`.

## Acceptance criteria

**AC-1** — A complete per-step audit table exists (committed under
`.tmp/FIX-GATE06-8/cycle-1/green/audit.md` and summarized in the commit message): every
flow_ids-bearing step, the ids it asserted before, the ids it asserts after (or "unchanged"), and the
evidence (human-flows.json gate_steps + the step text's target) for each decision.
**Verify:** the file exists and covers every step index that has a non-empty `assertion.flow_ids` in gate-plan.json.

**AC-2** — After the edits, for EVERY gate-plan step with `assertion.flow_ids`: each named id exists
in `human-flows.json` AND that step's number is in the id's `gate_steps`. No step's `text` changed vs
its state after FIX-GATE06-7.
**Verify:** a python one-liner iterating all steps asserting both properties exits 0 (report the exact command), plus a JSON-level diff vs the FIX-GATE06-7 commit showing only `assertion.flow_ids` fields under the audited steps changed.

## TEST CRITERIA

| ID | Given | When | Then |
|----|-------|------|------|
| TC-1 | gate-plan.json at the FIX-GATE06-7 commit | the audit runs | every divergence classified with evidence; audit.md written |
| TC-2 | the corrected gate-plan.json | AC-2's sweep | every asserted id exists and binds the asserting step; only flow_ids fields changed |

## CRITICAL CONSTRAINTS

- `gate-results.json` and `human-flows.json` are WRITE-PROHIBITED.
- Steps 5 and 15 keep the LOCAL id unless the audit evidence proves otherwise — the D1 rename made
  that id correct for the local spec, not stale.
- Only `assertion.flow_ids` may change. A step whose TEXT is wrong is a `findings` item, not an edit.
- Keep valid JSON and the file's formatting.
