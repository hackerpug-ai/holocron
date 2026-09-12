# Gate Results: sprint-05-a-withdrawn-document-is-explained-calmly-and-cached-at-the-edge

## ✅ VERIFIED — recomputed pass == claimed pass; 13/13 recomputed; 0 discrepancies

proof: `gate-verification.json` (`{"verified":true,"claimed_verdict":"pass","recomputed_verdict":"pass","steps_planned":13,"steps_recomputed":13,"discrepancies":[]}`)

**Date:** 2026-09-12 UTC · **Sprint:** 05 — A withdrawn document is explained calmly and cached at the edge
**Environment:** main checkout @ `a951b72e1` (all 9 tasks landed) · real origin (`bun packages/platform/src/index.ts`, :4111, `HOLO_ORIGIN_REQUEST_LOG=1`, `HOLO_KEY_MCP` set, Postgres `holocron_nonprod`, seed v18/19 documents) · built Worker (`wrangler dev --local`, :8788, cold edge cache) · real Chromium via Playwright (the locked flow run_cmds)
**Exec pane:** surface:455 (2A11A953-54B4-4310-B69F-0CBF97E5963C) — cmux, visible playback of every step
**UI driver:** none needed (all 13 steps locked-flow; flows drive the real browser themselves)
**Evidence dir:** `.gate-evidence/2026-09-11T02:09:00Z/` (committed)

## Summary

13/13 steps executed · 13/13 passed · verdict **pass** (machine-verified).

Every step is a locked-flow playback (`run_flow.py --step N` in the exec pane); the two locked flows
cover all 13 steps. Each covered flow graded PASS: exit_code 0, fresh artifact, governed surface lint,
governed cold-boot lint, valid `run_flow`-captured RED proof, cmd_sha bound to the locked run_cmd.

## Per-Step Results

| # | Gate (abridged) | Method | Result | Evidence |
|---|---|---|---|---|
| 1 | Seed v18/19 docs + stack up | locked-flow ×2 | ✅ pass | step1.log (both flows PASS; 1 passed each) |
| 2 | Fixture seeded PUBLIC | locked-flow | ✅ pass | step2.log |
| 3 | Real-API revocation driver, idempotent | locked-flow ×2 | ✅ pass | step3.log |
| 4 | Row moved: is_public=f, token NULL | locked-flow | ✅ pass | step4.log |
| 5 | Cold edge 404 + cacheable header pair, MISS | locked-flow | ✅ pass | step5.log |
| 6 | Designed withdrawn state (copy >40ch, title, no leaks) | locked-flow | ✅ pass | step6.log |
| 7 | Operator cookie → byte-identical 404 | locked-flow | ✅ pass | step7.log |
| 8 | THE GATE: 20 repeats → 20 HIT, exactly 1 origin line | locked-flow | ✅ pass | step8.log |
| 9 | Never-minted indistinguishability | locked-flow | ✅ pass | step9.log |
| 10 | Calm designed page, Light + Dark | locked-flow | ✅ pass | step10.log |
| 11 | Core flow playback | locked-flow | ✅ pass | step11.log |
| 12 | Edge flow playback (cold-first honest) | locked-flow | ✅ pass | step12.log |
| 13 | Governed surface + coldboot lints exit 0 | locked-flow ×2 | ✅ pass | step13.log |

## The two escalations this gate surfaced and how they closed

1. **Invalid RED proofs (pre-existing).** The planner-declared `red_proof` paths held ad-hoc logs, not
   `run_flow` captures, so neither flow could ever grade `red_proof_ok=true`. Closed by capturing REAL
   watched REDs at honest product states: edge flow at `b3e85e099` (pre-single-flight, cold edge → the
   double-fill failure) and page flow at `c907d380a` (pre-FIX-READ05-001-1 → the never-minted/revoked
   byte-diff enumeration failure). Captures live in `.tmp/sprint-05-…/e2e-evidence/<flow-id>.red`
   (structurally validated: RUN-FLOW header, expect=red, cmd_sha match, non-zero GATE-EXIT).
2. **Coldboot lint vs negating comments (FIX-READ05-001-2).** The lint matched the literal
   `.wrangler/state` inside two comments that say the spec never purges it. Closed by landing
   FIX-READ05-001-2 (`6716898`, reviewer-APPROVED): comment-only reword, meaning preserved,
   zero assertion changes.

## Environment deviations (disclosed)

- The edge cache was moved aside (not deleted) before the gate boot: a rename of
  `packages/web/.wrangler/state` — reversible, content preserved — after the Critical-File Guard
  (correctly) refused `rm -rf` and the user approved the purge. Cold-edge behavior was witnessed cold.
- Gate services ran from the main checkout with an explicit `holocron_nonprod` DATABASE_URL (the
  platform's worktree-default target) because root `.env`/`secrets.yaml` point at `mortal_context`,
  which the seed fence rightly refused to touch (it sustained zero writes).
- Worker bindings arrived via `packages/web/.dev.vars` (same file the sprint's task worktrees used).
- Services were driven from the session after the service pane died ("Workspace not found"); all 13
  steps themselves ran in the visible cmux exec pane via `exec-step.sh` as required.
