# Gate Results: sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive

## ✅ VERIFIED — recomputed pass == claimed pass; 8/8 recomputed; 0 discrepancies
proof: /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/gate-verification.json

**Date:** 2026-09-16 · **Runner:** cmux exec pane `surface:176 (6FA0A0FA-B1A4-48AE-BC50-DFFA7FF561C4)` in workspace 4, beside the qa agent
**Services:** private postgresql@18+pgvector cluster on 127.0.0.1:5544 (db holocron_nonprod, NEVER shared :5432), real Hono origin on 14112 (pidfile /tmp/s08-origin.pid), real held harness stack on 8788 (seed gate documents=19 document_assets=6; E2E_SEED_MODE=empty boot for step 4's world)
**UI driver:** none (all 8 steps are locked-flow terminal steps; flows drive the real browser via their locked run_cmds)

## Summary

✅ 8/8 steps passed — verdict **pass** (verified).

Every step played its locked human flow(s) via `run_flow.py --step N` in the visible exec pane;
D3-flow recomputed each flow's declared artifact fresh with exit_code=0, surface_ok, coldboot_ok,
red_proof_ok, and byte-exact cmd_sha binding to the planner's locked run_cmd.

## Per-Step Results

| # | Gate (abbreviated) | Method | Result | Evidence |
|---|---|---|---|---|
| 1 | BFF taxonomy lane + flow replays (both flows) | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step1.log |
| 2 | Real-zone auth_failed mapping (403 text/html) | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step2.log |
| 3 | Empty-archive seed lever (0/0 via --no-documents) | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step3.log |
| 4 | Flow-2 leg A — empty archive, device UP | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step4.log |
| 5 | Flow-2 leg B — 19-doc corpus, origin SIGTERMed mid-run | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step5.log |
| 6 | Flow-1 core — named on both destinations, in-place retry | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step6.log |
| 7 | Governed surface policy over both flow specs | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step7.log |
| 8 | The gate sentence — asleep banner, retry in place, no empty-copy | locked-flow | ✅ pass | .gate-evidence/2026-09-16T05:58:29Z/step8.log |

## Execution Notes (choreography, all environment-level — no command paraphrase)

- Flow-2's run-B leg reads run A's persisted empty-world artifact; the prerequisite capture
  (E2E_SEED_MODE=empty boot + ' run A' grep, per the spec's own remedy text) ran once before the
  plays: .gate-evidence/2026-09-16T05:58:29Z/prereq-capture.log
- Step 4's world declaration traveled in the exec pane's exported E2E_SEED_MODE=empty (the locked
  command bytes are unchanged; cmd_sha 868376e2… verified byte-identical to gate-plan.json).
- The origin was booted with HOLO_ORIGIN_REQUEST_LOG=1 + HOLO_ORIGIN_REQUEST_LOG_PATH (the harness's
  Gate 7.5 attach verifier refuses without the request-log channel) — recorded as an unroutable
  revise note in sprint state; SPRINT.md steps 4-6 prose should gain these two env vars.
- First plays of steps 1 and 4 failed on world/provisioning order before the choreography above was
  established; their logs were overwritten by the passing plays, and the passing plays are what the
  verifier recomputed.

## Failures

None.

## Wiring Gaps (block production, not the gate)

- SPRINT.md steps 4-6 terminal-1 recipe omits HOLO_ORIGIN_REQUEST_LOG/PATH (stacks fail-closed
  without them) — planner-owned prose fix, recorded in sprint state.
- SPRINT.md step 7 prose names `empty-archive`; the merged literal is `empty-state-empty-archive`
  (the policy amendment already carries the correct literal).
- SPRINT.md 'Before' section says the asleep copy is 25 chars; the literal is 23.
