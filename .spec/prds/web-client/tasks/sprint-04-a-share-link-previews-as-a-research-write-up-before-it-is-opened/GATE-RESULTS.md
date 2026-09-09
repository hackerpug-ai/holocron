# Gate Results: sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened

## ✅ VERIFIED — recomputed pass == claimed pass; 18/18 recomputed; 0 discrepancies
proof: `.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/gate-verification.json` (method `verify-gate-evidence.sh:recompute@b7a58510f9bd`, written 2026-09-09T18:24:55Z)

**Date:** 2026-09-09 · **Run:** `2026-09-09T18:23:07Z` · **Trunk head under test:** `29333cbe` (evidence-refresh commit on post-FUL-PLAT-025 trunk)
**Gate:** A crawler fetching the seeded share URL receives an `og:image` whose URL returns HTTP 200 with a content-type beginning `image/` and a non-zero body length.

**Exec pane:** surface (16E3DB17-1253-49FC-AB93-8F41A6D048B2) (cmux, split of workspace:3; warm-up send before step 1 to avoid the fresh-pane first-send race)
**UI driver:** playwright-chromium (via locked-flow playback — `run_flow.py --step N` runs each flow's locked playwright spec)
**Services:** this sprint's own gate services — origin `bun packages/platform/src/index.ts` on :4111 (pid 39084), worker `dev:worker` on :8788 (pid 71005); step 12's cold-cache procedure restarts the worker under the flow's control.

## Summary

18/18 steps executed · 18 passed · 0 failed · 0 wiring gaps — **verdict: pass** (survived deterministic recompute).

## Per-Step Results

| # | Gate step (abridged) | Method | Result | Evidence |
|---|---|---|---|---|
| 1 | From the repo root run `pnpm seed:e2e --json` — it exits 0, … | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step1.log` |
| 2 | Run `psql "$DATABASE_URL" -tAc "SELECT title FROM documents … | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step2.log` |
| 3 | Run `curl -s -H 'Accept: application/json' http://127.0.0.1:… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step3.log` |
| 4 | Prove the incumbent HTML branch stayed byte-frozen through t… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step4.log` |
| 5 | Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.sl… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step5.log` |
| 6 | Run `grep -o 'property="og:description" content="[^"]*"' /tm… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step6.log` |
| 7 | Run `OG=$(grep -o 'property="og:image" content="[^"]*"' /tmp… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step7.log` |
| 8 | Run `grep -o 'property="og:url" content="[^"]*"' /tmp/fig-he… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step8.log` |
| 9 | Prove the head is derived, not hardcoded: run `curl -s -A 'S… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step9.log` |
| 10 | Prove the card's hero is an asset the page itself serves, ch… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step10.log` |
| 11 | Run `curl -s -D - -o /dev/null "$OG" | grep -i -e '^cache-co… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step11.log` |
| 12 | Cold cache for the image route, mirroring Sprint 02's step-2… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step12.log` |
| 13 | Open `/tmp/fig-card.png` in Preview — you see a 1200x630 car… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step13.log` |
| 14 | Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.sl… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step14.log` |
| 15 | Run `OGP=$(grep -o 'property="og:image" content="[^"]*"' /tm… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step15.log` |
| 16 | Open `/tmp/plain-card.png` in Preview — you see the no-hero … | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step16.log` |
| 17 | Play back the locked core flow: `pnpm --filter @holocron/web… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step17.log` |
| 18 | Play back the locked edge flow: `pnpm --filter @holocron/web… | locked-flow | ✅ pass | `~/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/.gate-evidence/2026-09-09T18:23:07Z/step18.log` |

## Flow artifacts (written this run)

- `.tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/` — FLOW-READ03-OG-METADATA / FLOW-READ03-NO-FIGURE evidence + card PNG captures, fingerprint-refreshed on every step play.

## Failures

None.

## Wiring Gaps

None.
