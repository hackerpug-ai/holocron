# Gate Results: sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures

## VERIFIED — recomputed pass == claimed pass; 27/27 recomputed; 0 discrepancies

proof: .spec/prds/web-client/tasks/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/gate-verification.json

**Date:** 2026-09-14 · **Run:** 2026-09-14T06:29:10Z · **Executor:** /kb-run-human-tests v3.5 (cmux exec pane)
**Exec pane:** surface 425D6747-1484-450B-82C7-6BC16095D7A2 (qa surface 5144A550-AD92-4106-AE87-797E43886D09)
**UI driver:** none (all 27 steps are locked-flow terminal steps played by run_flow.py)
**Stack:** origin (holo service:up) on :4111 with HOLO_ORIGIN_REQUEST_LOG=1, DATABASE_URL=holocron_nonprod, HOLO_KEY_MCP=e2e-revoke-mcp-key; built vinext Worker via wrangler dev --local on :8788; seed (holo seed:e2e --reset) produced documents=19, document_assets=6 on holocron_nonprod.
**Production:** real Cloudflare account, real docs.holocrnlib.com zone, real tailnet MCP origin (production MCP key sourced from the holocron host's services/platform/config/secrets.yaml).

## Summary

27/27 steps passed — 0 failures, 0 wiring gaps, 0 blocked. Verdict: **pass** (verified, deterministic recompute).

## Per-Step Results

| # | Gate | Method | Result | Evidence |
|---|------|--------|--------|----------|
| 1 | Run `pnpm seed:e2e --reset --json`. This is a HARD PRECONDIT… | locked-flow | pass | step1.log (125s) |
| 2 | Start the origin (`HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=$H… | locked-flow | pass | step2.log (2s) |
| 3 | In a browser with no login, in a fresh private window, open … | locked-flow | pass | step3.log (2s) |
| 4 | Run `pnpm --filter @holocron/web exec playwright test packag… | locked-flow | pass | step4.log (2s) |
| 5 | Run `pnpm --filter @holocron/web exec playwright test packag… | locked-flow | pass | step5.log (2s) |
| 6 | With the Worker still on 127.0.0.1:8788, run `curl -sS http:… | locked-flow | pass | step6.log (2s) |
| 7 | Confirm the deviations sprints 03, 04 and 05 deferred here a… | locked-flow | pass | step7.log (2s) |
| 8 | Run `export HOLO_KEY_MCP=e2e-revoke-mcp-key` then `node pack… | locked-flow | pass | step8.log (2s) |
| 9 | Run `pnpm exec vitest run --project unit tests/unit/public-s… | locked-flow | pass | step9.log (2s) |
| 10 | Run `PLATFORM_IT=1 pnpm exec vitest run --project integratio… | locked-flow | pass | step10.log (2s) |
| 11 | Run `node packages/web/scripts/revoke-e2e-shared-document.mj… | locked-flow | pass | step11.log (2s) |
| 12 | Run `node packages/web/scripts/revoke-e2e-shared-document.mj… | locked-flow | pass | step12.log (115s) |
| 13 | Run `pnpm --filter @holocron/web exec playwright test packag… | locked-flow | pass | step13.log (122s) |
| 14 | Run `grep -c -- '--grep-invert=journeys/' scripts/lib/e2e-we… | locked-flow | pass | step14.log (123s) |
| 15 | Run `e2e_surface_check.py --governed` and `coldboot_check.py… | locked-flow | pass | step15.log (123s) |
| 16 | PRE-FLIGHT 1 of 5 — the deploy principal. Run `npx wrangler … | locked-flow | pass | step16.log (3s) |
| 17 | PRE-FLIGHT 2 of 5 — the production corpus actually has a fig… | locked-flow | pass | step17.log (70s) |
| 18 | PRE-FLIGHT 3 of 5 — the Access service token is accepted by … | locked-flow | pass | step18.log (1s) |
| 19 | PRE-FLIGHT 4 of 5 — create the Worker and attach its origin … | locked-flow | pass | step19.log (2s) |
| 20 | PRE-FLIGHT 5 of 5 — prove the whole thing on the preview add… | locked-flow | pass | step20.log (2s) |
| 21 | Start the gap-free poll in one terminal: `bash packages/web/… | locked-flow | pass | step21.log (3s) |
| 22 | **This is the sprint gate.** In a browser with no login, in … | locked-flow | pass | step22.log (2s) |
| 23 | Run `curl -sS "https://docs.holocrnlib.com/d/<gateToken>" | … | locked-flow | pass | step23.log (2s) |
| 24 | Run the four hostile paths plus a never-minted token against… | locked-flow | pass | step24.log (4s) |
| 25 | Close the loop no other step can: prove a link that did not … | locked-flow | pass | step25.log (83s) |
| 26 | Run `pnpm --filter @holocron/web exec playwright test packag… | locked-flow | pass | step26.log (3s) |
| 27 | Confirm the rollback is armed, without touching any network.… | locked-flow | pass | step27.log (3s) |

## RED proofs

All 16 locked flows carry genuine run_flow-captured RED stores (--expect red, cmd_sha-bound, non-zero exit). The three original local flows were captured this run per the amendment's D5 methods: links (revoked share-e2e-figures → "expected 12 statuses of 200"), token-path (revoked share-e2e-plain → "valid-public lands in a designed outcome"), j-cold-forward (pre-revoked share-e2e-long → journey rendering assertion failed; the journey self-restored the corpus).

## Failures during the run (all remediated, final state green)

1. Step 1 first attempt: red_proof stores for the 3 local flows absent → captured per D5 methods. Two invalid early captures were discarded (wrong-reason 401s before the origin carried the e2e MCP key); final captures verified against their documented causes.
2. Steps 17/25 first attempts: the exec pane's HOLO_KEY_MCP held the local e2e key → production tailnet MCP 401. Remediated by sourcing the production key from the holocron host's services/platform/config/secrets.yaml; both steps re-run green (70s / 84s real round-trips).

## Notes

- Production carries 0 figure-bearing shared documents; per the amended gate sentence (D2) the figure-rendering path is proven on the seeded legacy fixture (step 3) and production identity at step 22 via pinned token + prose fingerprint + x-holocron-cache attribution.
- Step 23's assertion re-point (FIX-GATE06-8) was necessary but not sufficient: the canonical + preview flows both genuinely passed this run.
- The prior run's real links-flow execution failure (2026-09-12, exit=1) did not recur: READ06-001's spec passed live in ~1s at every bound step.
