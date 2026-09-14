# TASK: FIX-GATE06-8 — Audit every gate-plan step's assertion.flow_ids against human-flows.json and re-point D1-rename divergences

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** planner · **Type:** CONFIG · **Points:** 2 · **Wave:** H
> **Status:** ✅ Completed
> **Commit:** `0cc5fcabeb171ae351bd2342631c53872da289c7` (reviewer `cloudflare-workers-reviewer` APPROVED cycle 1, re-anchored at amended tip; merged as `4cd862c58`)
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

## Handoff

```json
{
  "task": "FIX-GATE06-8",
  "commit_sha": "0cc5fcabeb171ae351bd2342631c53872da289c7",
  "done": "Audited all 27 gate-plan steps' assertion.flow_ids against human-flows.json at f32cbd276 and re-pointed the 11 divergent ones (16-22, 23, 24, 25, 27) from the pre-D1 LOCAL UC-READ-06 ids to the EDGE-PROD / EDGE-008 / READ06-CANON / MCP-005 flows whose gate_steps actually bind them, with multi-flow steps asserting the full binding set; steps 1-15 and 26 verified correct as-is (5/11 keep the LOCAL token-path id, 15 keeps journeys/j-cold-forward, 26 confirmed as FIX-GATE06-7 left it). The full per-step evidence table and four exit-0 verifies (audit coverage, existence+binding sweep, JSON-level diff vs f32cbd276 showing only flow_ids changed, coverage closure) are committed under .tmp/FIX-GATE06-8/cycle-1/green/audit.md. Landed as 7389808b6 (re-points) plus 0cc5fcabe (post-review amendment classifying step 23 'assertion re-pointed; live pass required at gate'), merged to main as 4cd862c58.",
  "deviations": [],
  "concerns": [
    "No green evidence exists for any newly-asserted flow — the live-zone flows carry only RED proofs and the EDGE-PROD/MCP-005 flows have no evidence at all in this snapshot, so every one of the 11 re-pointed steps needs a genuine passing run at the gate (id re-alignment alone makes nothing green) — .tmp/FIX-GATE06-8/cycle-1/green/audit.md:67.",
    "13 of the 16 declared red_proof capture paths in human-flows.json are missing on disk, so red_proof_ok stays false for those flows at the gate run until a run_flow --expect red capture is produced per flow; note this supersedes half of gate-results' structural hypothesis (a) — current human-flows.json red_proof fields are all paths already, not prose.",
    "The links flow's step-23 failure was a REAL execution failure (exit=1 fresh=True, gate-results.json:434) whose remaining root-cause candidates — the exec pane's ambient mortal_context DATABASE_URL starving the journey's corpus restore, and 0 figure-bearing shared documents in production — are unresolved, outside this task's write-allowance, and will resurface at steps 1-10 where the same flow is asserted."
  ],
  "findings": [
    "F-1 — step 15's text names all three LOCAL spec files (circulating-links, token-path-outcomes, j-cold-forward) but only journeys/j-cold-forward binds step 15 in gate_steps; the links/token-path surface evidence is graded at steps 4 and 5 instead — .tmp/FIX-GATE06-8/cycle-1/green/audit.md:83.",
    "F-2 — step 23's stored text shows only the canonical half of the step because all 27 gate-plan texts are truncated at exactly 280 chars (generator unknown; grading keys off literal_cmd, not text) — .tmp/FIX-GATE06-8/cycle-1/green/audit.md:90."
  ],
  "scope_impact": [
    {"target": "GATE:UC-READ-06/links-already-in-circulation-resolve-unchanged-after-the-rewrite", "found": "This flow genuinely fails execution (exit=1 fresh=True at the recorded 2026-09-12 run) and is asserted at nine gate steps (1,2,3,4,6,7,8,9,10) that will stay red even with perfect wiring", "change": "The sprint-06 gate run must treat this flow as execution work (env/corpus fixes), not id wiring; whoever owns the gate run should budget a real debugging cycle for it before expecting steps 1-10 green"},
    {"target": "ROADMAP", "found": "13 of 16 declared red_proof capture paths are missing on disk, and gate-results records a NO_FIGURE_BEARING_SHARED_DOCUMENT halt — production has 0 figure-bearing shared documents while the gate expects to render figures", "change": "Schedule a run_flow --expect red capture sweep for the 13 uncovered flows plus the human decision on the figure-bearing corpus clause (share a figure-bearing document on production or formally amend the gate clause) — both are prerequisites for any green verdict, neither is writable from a gate-plan task"},
    {"target": "ROADMAP", "found": "Gate-plan step texts are generator-truncated at exactly 280 chars, hiding half the semantics of multi-part steps (visible at steps 15 and 23)", "change": "If any future task grades or prints step text, first decide whether to fix the truncating generator or re-emit full texts; text edits were explicitly out of this sweep's contract"}
  ],
  "feedback": [
    "The FIX-GATE06-6 handoff's four flagged steps were half right (only 23 and 24 of 1, 11, 23, 24 were actually divergent) while the full sweep found eleven — handoff flags work best as leads to verify, not as scope, and the binding-set rule (a step may only assert flows whose gate_steps contain it) is cheap enough to sweep exhaustively every time."
  ]
}
```
