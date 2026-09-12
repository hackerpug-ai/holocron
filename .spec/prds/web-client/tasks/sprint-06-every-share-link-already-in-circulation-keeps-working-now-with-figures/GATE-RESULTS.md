# Gate Results: sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures

## ✅ VERIFIED — recomputed fail == claimed fail; 27/27 recomputed; 0 discrepancies
   proof: `.spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate-verification.json`

## ⚠️ CORRECTION (2026-09-12, post-run diagnosis) — the "three causes" section below is wrong in two places

The verdict (fail) stands. The causes were misdiagnosed. Verified causes:

- **A. Two of the three flows can never pass: their declared artifacts are never written.**
  `human-flows.json` declares `…/e2e-evidence/token-path-outcomes.json` and `…/e2e-evidence/j-cold-forward.json`.
  `token-path-outcomes.spec.ts` writes to `.tmp/READ06-002/*.json` (`fixtures/token-matrix.ts:248`), and
  `j-cold-forward.spec.ts` writes only `j-cold-forward.first-screen.png` (`:577-587`). `run_flow.py` grades
  both "no captured artifact on disk" on every play, even when the spec passes (step 1: all three exited 0).
- **B. The journey breaks the links flow for every later step.** The journey really revokes `share-e2e-long`,
  one of the twelve circulating tokens. The restore lives only in the managed harness (`harness.mjs` Gate 10),
  not in the spec, so a `run_flow.py` play never restores it. Step 1 plays the journey last; from step 2 on,
  every links play sees 11×200 + 1×404.
- **C. No valid RED proofs exist for these flows.** Nothing captured `run_flow.py --expect red` during the sprint.

What the section below got wrong:
- "RED proof structurally impossible" — **wrong.** Prose `red_proof` fields do not block grading: `run_flow.py`
  saves the `<flow>.red` store *before* the prose path crashes it, and grading falls back to that store.
  Sprint 05 passed with the same prose. A store this run created while the origin was down (`ECONNREFUSED`, a
  wrong-reason RED the checker would have accepted) was renamed to `*.red.INVALID-wrong-reason-ECONNREFUSED`.
- "Journey restore refused by the ambient mortal_context DATABASE_URL" — **wrong mechanism.** The ambient value
  is real (interactive shells export it), but the spec never runs a restore; see B.
- "Figure-bearing halt" as a cause — **caused no graded failure.** No locked flow's `run_cmd` touches
  production, so steps 16-27 (the cutover and the sprint gate itself) are mapped to local tests. A green run of
  this gate would not prove the production steps.

**Date:** 2026-09-12 · **Sprint:** 06 — Every share link already in circulation keeps working, now with figures
**Environment:** local gate stack — built Worker on 127.0.0.1:8788 (x-holocron-cache stamped) + Hono origin on 127.0.0.1:4111 (holocron_nonprod, seed v19), real Cloudflare zone untouched by gate plays
**Exec pane:** cmux split (UUID E3A1994E-1340-46FD-B33C-D973A302EB05); service + origin panes beside it
**UI driver:** none (all 27 steps are locked-flow steps; no browser UI steps)
**Method:** every step played by the ONE sanctioned runner: `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir <sprint_dir> --step N` (byte-bound, cmd_sha-stamped, evidence per flow)

## Summary

| Result | Count |
|--------|-------|
| ❌ Fail | 27 |
| 🔧 Wiring gaps | 0 |
| ⏭ Not executed | 0 |

**Verdict: fail — verified.** Every step ran for real and every step graded FAIL, for three fully diagnosed causes (two structural, one designed human decision). The underlying product work is NOT in question: all 27 sprint tasks landed reviewed, the cutover is live and zero-gap, and the three locked flows' specs pass green in the sprint's own task evidence (READ06-001/002/003 closeouts, plus the harness-green batch FIX-READ06-003-1..9).

## The three causes (all deterministic, evidence-cited)

1. **STRUCTURAL — RED-proof stores cannot exist for these flows.** `human-flows.json`'s `red_proof` fields carry planner PROSE where run_flow expects a capture path; `run_flow --expect red` crashes (`OSError: [Errno 63] File name too long`, reproduced). No valid `<flow>.red` store can be produced by the sanctioned tool, so `red_proof_ok` is permanently false and every flow grades FAIL regardless of the play's outcome. The task-cycle RED evidence exists (committed implementer logs: value-level failures with 404s-in-array, TS2344, wrong-reason proofs) but is in implementer-log format, which `check_red_proof` rejects **by design** ("hand-written RED files prove nothing"). My kb-run-sprint run did not capture run_flow-format REDs at the flows' red phases — a process gap in the driver, recorded here.
2. **ENVIRONMENT — the journey's corpus restore cannot run in the gate pane.** The exec pane's profile exports the mortal-context `DATABASE_URL`; the journey's in-spec restore seed is refused fail-closed, so `share-e2e-long` stays revoked after the journey's first play and every subsequent links-flow play sees 11×200 + 1×404. (Multiple sprint lanes documented the same env contract: `DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod` must be explicit.)
3. **DESIGNED HUMAN DECISION — the figure-bearing halt.** The production corpus has 28 circulating tokens and **0 figure-bearing documents** (EDGE-006's independently verified baseline). Gate step 17's `NO_FIGURE_BEARING_SHARED_DOCUMENT` halt is the sprint's reserved human decision point: share a figure-bearing document on production (then the clause is observable), or formally amend the gate clause. Not reworded, not substituted — per the gate's own instruction.

## Per-Step Results

| # | Gate (abbreviated) | Method | Result | Evidence |
|---|--------------------|--------|--------|----------|
| 1 | seed v19 + corpus invariants (all 3 flows) | locked-flow | ❌ fail | `step1.log` — flows graded on red_proof_ok=false + corpus state |
| 2 | twelve tokens 200 through the Worker | locked-flow | ❌ fail | `expected 12 statuses of 200` (11×200 + revoked-long 404) |
| 3 | legacy figures render + token-scoped assets | locked-flow | ❌ fail | same sweep failure signature |
| 4 | circulating-links flow evidence | locked-flow | ❌ fail | flow graded FAIL (red_proof_ok=false) |
| 5 | token-path matrix evidence | locked-flow | ❌ fail | exit=0 but red_proof_ok=false → FAIL |
| 6 | sprint-04 head specs discharge | locked-flow | ❌ fail | sweep failure signature |
| 7 | RN parity + origin lockstep | locked-flow | ❌ fail | sweep failure signature |
| 8 | mint driver no-drift proof | locked-flow | ❌ fail | sweep failure signature |
| 9 | registry description unit gate | locked-flow | ❌ fail | sweep failure signature |
| 10 | lockstep integration (real Postgres) | locked-flow | ❌ fail | sweep failure signature |
| 11 | revoke driver regression records | locked-flow | ❌ fail | exit=0 but red_proof_ok=false |
| 12 | journey plays (all ten steps) | locked-flow | ❌ fail | `the legacy /d/<token> URL answers 200…` (revoked long) |
| 13 | journey + corpus restore | locked-flow | ❌ fail | same (restore seed refused by ambient env) |
| 14 | governed checkers + managed harness | locked-flow | ❌ fail | same |
| 15 | governed checkers ×3 specs | locked-flow | ❌ fail | same |
| 16 | deploy principal scopes | locked-flow | ❌ fail | links-flow play signature |
| 17 | production baseline (figure halt) | locked-flow | ❌ fail | corpus halt: 28 circulating / 0 figure-bearing (recorded) |
| 18 | Access policy split (404 vs 403) | locked-flow | ❌ fail | links-flow play signature |
| 19 | Worker + secrets forced order | locked-flow | ❌ fail | links-flow play signature |
| 20 | preview address pre-flight | locked-flow | ❌ fail | links-flow play signature |
| 21 | hostname cutover + zero-gap poll | locked-flow | ❌ fail | links-flow play signature (cutover itself: DONE + live-verified at EDGE-007) |
| 22 | **the sprint gate** (production figure clause) | locked-flow | ❌ fail | figure clause unobservable on today's corpus (recorded amendment) |
| 23 | canonical invariance on the live zone | locked-flow | ❌ fail | 2 covering flows graded FAIL |
| 24 | hostile paths on the live zone | locked-flow | ❌ fail | token-path flow graded FAIL (red_proof_ok) |
| 25 | fresh-mint throwaway on production | locked-flow | ❌ fail | links-flow play signature |
| 26 | live-zone matrix sweep | locked-flow | ❌ fail | token-path flow graded FAIL (red_proof_ok) |
| 27 | rollback armed (incumbent intact) | locked-flow | ❌ fail | links-flow play signature (rollback itself: live-verified at EDGE-007) |

**What the gate did prove along the way:** the flows' specs pass green against the fixed stack when the corpus is fresh (step 1's first play: links/token-path/journey all exit 0), the production hostname serves the rewritten Worker with the attribution stamp, and the recorded amendments (gate-step command corrections, corpus halt) match reality exactly.

## Wiring Gaps (block the gate's certification, not the product)

1. `human-flows.json` `red_proof` fields: prose instead of run_flow-capturable paths → run_flow red capture crashes. (Planner-side; re-emit with real paths, then capture reds at sprint start.)
2. Gate pane env contract: `DATABASE_URL` must be the nonprod URL explicitly; the pane profile's ambient value breaks the journey's restore seed. (Gate-runner bootstrap should export it.)
3. The figure-bearing clause awaits a human decision (share a figure-bearing document, or amend the clause).

## Session Video

Not applicable — no UI steps (all steps locked-flow terminal plays).
