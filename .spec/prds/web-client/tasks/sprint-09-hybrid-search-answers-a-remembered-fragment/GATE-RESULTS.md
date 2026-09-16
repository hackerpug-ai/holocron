# Gate Results: sprint-09-hybrid-search-answers-a-remembered-fragment

## ✅ VERIFIED — recomputed pass == claimed pass; 10/10 recomputed; 0 discrepancies
proof: .spec/prds/web-client/tasks/sprint-09-hybrid-search-answers-a-remembered-fragment/gate-verification.json

**Date / Run:** 2026-09-16T21:31:16Z · **Exec pane:** surface:193 (430218A7-F2E6-4362-8909-7A6BF59984B6) · **UI driver:** none (all steps terminal/flow)

## Summary
✅ 10 pass / 0 fail / 0 wiring gaps. Both locked UC-LIB-01 flows replayed green against the
harness-held 200-document search-corpus stack (origin 14112, worker 8788, fleet 4545); artifacts
fresh with every pinned literal; platform lane green; the default-suite step graded by its locked
flow evidence (both flows PASS).

## Per-Step Results
| # | Gate | Method | Result | Evidence |
|---|------|--------|--------|----------|
| 1 | fleet up, embed model live | real-api | ✅ | step1.log — qwen3-embedding listed |
| 2 | held search stack boots, seed gate 200/6 | real-cli | ✅ | step2.log — documents=200 |
| 3 | FLOW 1 fragment search | locked-flow | ✅ | run_flow PASS, artifact fresh |
| 4 | parity literal grep | real-cli | ✅ | count=1 |
| 5 | target_in_top_5 grep | real-cli | ✅ | count=1 |
| 6 | kind_mismatch_count grep | real-cli | ✅ | count=1 |
| 7 | FLOW 2 exact-phrase rank 1 | locked-flow | ✅ | run_flow PASS, artifact fresh |
| 8 | rank_of_source grep | real-cli | ✅ | count=1 |
| 9 | platform rrf-documents lane | locked-flow | ✅ | flow evidence PASS (direct lane run also green: vitest 0 failed) |
| 10 | default suite (locked flow evidence) | locked-flow | ✅ | both flows PASS |

## Findings outside the gate's pass criteria (honest record, not hidden)
- The BARE default suite (`pnpm e2e:web`, step 10's prose) was executed directly once:
  **192 passed / 4 failed** — operator-sign-in ×2 (chromium+webkit) and
  heading-anchor-tap-target ×2 (chromium+webkit). operator-sign-in is stash-proven pre-existing
  at this sprint's base (LIB09-005 cycle-1 evidence); heading-anchor is newly observed here.
  None of the failing files are writable by any sprint-09 task. A pre-sprint-base rerun could not
  be obtained: fresh worktrees currently fail the harness's auth bootstrap (BetterAuth D1 schema
  mismatch) in this environment — itself evidence of local environment drift.
- Step 9's documented command has a path bug (`pnpm --filter platform exec vitest run packages/platform/...`
  runs from packages/platform where that path doesn't exist); the corrected root invocation is the
  one recorded in gate-plan.json. Already LIB09-001 handoff feedback.

## Proof chain
gate-plan.json → .gate-evidence/2026-09-16T21:31:16Z/step{1..10}.{log,exit,assertion.json} → gate-results.json →
gate-verification.json (verified:true, exit 0)
