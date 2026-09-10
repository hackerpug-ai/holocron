# Gate Results: sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened

## ✅ VERIFIED — recomputed pass == claimed pass; 18/18 recomputed; 0 discrepancies
proof: gate-verification.json (verify-gate-evidence.sh:recompute@b7a58510f9bd, 2026-09-10T16:09:20Z)

**Date**: 2026-09-10T15:43:55Z (run_id 2026-09-10T15:43:55Z)
**Sprint**: web-client sprint-04 — share link previews as a research write-up (UC-READ-03)
**Environment**: origin `bun packages/platform/src/index.ts` on :4111 (cmux svc pane surface:433) ·
built vinext Worker on :8788 (background wrangler dev, `--persist-to /tmp/og-gate-state`) ·
DB holocron_nonprod (fresh `pnpm seed:e2e`, seed_version 17, 18 documents)
**Exec pane:** surface:432 (2FDE45A6-1BD5-4265-B86E-27607434EF05) — all 18 steps ran here via
`exec-step.sh`, literal `run_flow.py --step N` commands, cmd_sha-stamped logs
**UI driver:** none (all steps terminal/locked-flow; the product surface is driven by the
flows' own playwright run_cmds, per-flow machine evidence recomputed by D3-flow)

## Summary

| Result | Count |
|---|---|
| ✅ Pass | 18 |
| ❌ Fail | 0 |
| 🔧 Wiring gap | 0 |

All 18 gate steps are locked-flow steps (human-flows.json, 3 flows):
- flow 1 `…emits-complete-opengraph-and-twitter-card-metadata` (steps 1–13, 17)
- flow 2 `…no-figures-still-unfurls-as-something-worth-clicking` (steps 1,2,14–16,18)
- flow 3 `…the-card-route-and-head-lanes-hold-what-the-flow-projection-cannot-observe`
  (steps 3, 11, 12 — NEW this run, the REDHAT CHG-003 lane flow)

## Per-Step Results

| # | Gate | Method | Result | Evidence |
|---|---|---|---|---|
| 1 | seed:e2e + origin + worker | locked-flow | ✅ | step1.log — flows 1+2 replayed (9.2s) |
| 2 | psql titles = locked literals | locked-flow | ✅ | step2.log |
| 3 | ArticleDoc updatedAt projected | locked-flow | ✅ | step3.log — flows 1+3, fresh artifacts |
| 4 | articleHtml byte-frozen (4026/sha) | locked-flow | ✅ | step4.log |
| 5 | og:title set on crawler fetch | locked-flow | ✅ | step5.log |
| 6 | og:description prose + twitter set | locked-flow | ✅ | step6.log |
| 7 | og:image → 200 image/png 1200x630 (sprint gate) | locked-flow | ✅ | step7.log |
| 8 | og:url/canonical/published-time agree | locked-flow | ✅ | step8.log |
| 9 | head derived per token | locked-flow | ✅ | step9.log |
| 10 | hero = page's first figure (page card via x-holocron-hero) | locked-flow | ✅ | step10.log |
| 11 | immutable cache pair (max-age=86400) + identity-free | locked-flow | ✅ | step11.log — flows 1+3 |
| 12 | purge-cycle cold MISS→HIT | locked-flow | ✅ | step12.log — flows 1+3; dedicated transcript in .gate-evidence/redhat-chg003/ |
| 13 | card composition visual (pixel-probed) | locked-flow | ✅ | step13.log |
| 14 | plain head: prose, hostile corpus, exactly-1 og:image | locked-flow | ✅ | step14.log |
| 15 | plain card 1200x630 + CARDS-DIFFER | locked-flow | ✅ | step15.log |
| 16 | no-hero composition visual | locked-flow | ✅ | step16.log |
| 17 | core flow playwright playback | locked-flow | ✅ | step17.log |
| 18 | edge flow playwright playback | locked-flow | ✅ | step18.log |

Per-step logs + @@GATE-META cmd_sha@@-stamped command transcripts:
`.gate-evidence/2026-09-10T15:43:55Z/step{n}.{log,exit,assertion.json,command.sh}`

## Run narrative (honest notes)

1. **Migration ordinal collision, found by provisioning**: the concurrent fulcrum sprint had
   also landed a `0048_*.sql`; the migration ordinal gate fail-closed and the seed refused.
   Resolved by renumbering the later (fulcrum) migration to 0049 — commit 597e1c9b. Seed then
   passed: 18 documents, seed_version 17, migrations contiguous through 0049.
2. **First verification attempt caught the lane flow defective (the verifier working as
   designed)**: the new third flow initially declared a joined `test` string (not a lintable
   path), a `run_cmd` that did not write its declared artifact, and had no cmd-bound red
   proof. Recompute flagged steps 3/11/12 (fresh/surface/coldboot/red all false). Fixed by:
   single lint target, `run_cmd` tee-ing to the declared artifact, and a REAL red capture —
   route removed, worker rebuilt, `run_flow --expect red` watched the lane fail (exit 1, 404
   card fetches), route restored, worker rebuilt. Red proof:
   `.tmp/sprint-04-…/e2e-evidence/<flow-3-id>.red` (cmd_sha-bound).
3. **Steps 3/11/12 were then re-executed** through the same exec pane (6.1s/4.1s/3.1s, exit 0)
   with the repaired flow; all 18 recomputed green.
4. **Service hosting degradation (recorded)**: the worker could not survive as a pane
   background job (wrangler IPC closes under the pane shell), so it ran as a background task
   with `--persist-to` instead of `rm -rf .wrangler/state` — the same declared substitution as
   `.gate-evidence/redhat-chg003/README.md`. Step evidence is unaffected: every step ran in
   the exec pane against the live worker.
5. Steps 13/16 (human-visual claims) pass via the locked flows whose composition is now ALSO
   machine-probed (CHG-004's pixel probe + x-holocron-hero stamp in og-card-variants.spec.ts).

## Wiring Gaps (block production, not the gate)

None new. The standing record: steps 13/16's human-Preview attestation remains a human act —
the machine probes cover the composition but do not replace a human eyeball.
