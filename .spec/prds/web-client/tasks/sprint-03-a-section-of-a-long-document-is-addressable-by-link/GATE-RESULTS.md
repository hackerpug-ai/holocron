# Gate Results: sprint-03-a-section-of-a-long-document-is-addressable-by-link

## ✅ VERIFIED — recomputed pass == claimed pass; 22/22 steps recomputed; 0 discrepancies

proof: `gate-verification.json` (`{"verified":true,"claimed_verdict":"pass","recomputed_verdict":"pass","steps_planned":22,"steps_recomputed":22,"discrepancies":[]}`)

- **Date:** 2026-09-08 (run_id 2026-09-08T15:13:54Z)
- **Sprint:** 03 — A section of a long document is addressable by link (UC-READ-04)
- **Gate:** A recipient copies the anchor beside `Latency under batch load` on the seeded long document, opens the copied URL in a second browser with no history, and lands with that heading scrolled into the first screen.
- **Exec pane:** tmux:gates03 (visible), driver-executed locked flows via `run_flow.py`
- **Environment:** real Hono origin `:4111` (`holocron_nonprod`, fresh reseed: `documents: 18`, `seed_version: 16`, trunk code), real built vinext Worker `:8788` (wrangler-local workerd, `.dev.vars` → origin 4111), real seeded Postgres. The operator's launchd `holocron-mastra` standing service was temporarily unloaded for the run and restored after.

## Method

All 22 gate steps are covered by the two LOCKED flows in `human-flows.json`; each flow was played
by `run_flow.py` (the same literal governed command, `cmd_sha`-bound) against the live stack, with
per-step `@@GATE-META cmd_sha@@`-stamped logs and `.exit` files under
`.gate-evidence/2026-09-08T15:13:54Z/`. The verdict was RECOMPUTED deterministically by
`verify-gate-evidence.sh` (D2 cmd fidelity; D3-flow evidence: exit 0 + artifact_fresh + surface_ok
+ coldboot_ok + red_proof_ok, every flow's evidence `cmd_sha` == the locked run_cmd, evidence
timestamped inside this run's window) — zero discrepancies.

RED-before-GREEN lineage at gate level (machine-captured by `run_flow --expect red` against a
genuine pre-sprint stack — scratch worktree at `5872c540`, pre-sprint origin + worker on
`:4121`/`:8791`, watched failing exit 1):

| Flow | RED proof | GREEN playback |
|---|---|---|
| UC-READ-04/a-section-of-a-long-document-is-addressable-and-handable-to-a-third-pe | `.tmp/sprint-03-a-section-…/e2e-evidence/FLOW-READ04-DEEP-LINK.red.log` | exit 0; artifact `FLOW-READ04-DEEP-LINK.png` fresh (FIX-GATE-001 wrote the declared path) |
| UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are | `.tmp/sprint-03/e2e-evidence/UC-READ-04__a-phone-reader….red.log` | exit 0; artifact `.tmp/e2e-web/run-artifacts/READ04-006/uc-read-04-phone-progress-390x844-webkit.png` fresh |

Supporting machine checks: `gate_evidence_check.py` → `e2e.overall=PASS gate.overall=PASS
tasks.all_completed=True` (14/14 tasks landed).

## Recorded deviation the operator will see

Gate step 21's console snippet prints `.typeset`'s width as `<a number at most 360>`; the live
value is **382**. The 360 literal predates sprint-02's DESIGN-006, which deliberately bought the
phone measure back to ~382px (`tokens.css:138-148` documents the 45-character-floor rationale).
READ04-006's Amendment 1 keeps the real behavior and asserts the rail-vs-prose-measure-track
relationship exactly. All other step-21 sub-assertions (rail spans the viewport, starts left of
the prose, outline `display:none` at 390px) hold as printed.
