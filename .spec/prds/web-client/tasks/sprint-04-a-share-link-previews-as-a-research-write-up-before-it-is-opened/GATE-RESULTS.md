# Gate Results: sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened

## ✅ VERIFIED — recomputed pass == claimed pass; 18/18 recomputed; 0 discrepancies
proof: /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/gate-verification.json (method: verify-gate-evidence.sh:recompute@b7a58510f9bd)

**Date:** 2026-09-09 · **Sprint:** sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened
**Gate:** A crawler fetching the seeded share URL receives an `og:image` whose URL returns HTTP 200 with a content-type beginning `image/` and a non-zero body length.
**Environment:** origin `bun packages/platform/src/index.ts` on 127.0.0.1:4111 (holocron_nonprod, seed v17) · Worker `pnpm --filter @holocron/web build:worker && dev:worker` on 127.0.0.1:8788 (built from trunk)

**Exec pane:** surface:394 (682CD3D4-AB25-40A1-A661-05DA0303BB95)
**UI driver:** none (all steps locked-flow terminal playbacks)

## Summary

✅ 18/18 passed — verdict **pass** — **verified: True**

Every step is a locked-flow playback (`run_flow.py --step N` per human-flows.json, v3.5): the flow's
real run_cmd ran against the live stack, and its pass was recomputed from machine evidence
(exit 0 + artifact_fresh + surface_ok + coldboot_ok + red_proof_ok + cmd_sha fidelity). Step 1's
first attempt raced the fresh pane's shell init and timed out; its log is the successful replay.

## Per-Step Results

| # | Gate | Method | Result | Evidence |
|---|------|--------|--------|----------|
| 1 | From the repo root run `pnpm seed:e2e --json` — it exits 0, reports `"documents": 18` and … | locked-flow | ✅ pass | run_flow: 2 flow(s) PASS, evidence chain green; `step1.log` |
| 2 | Run `psql "$DATABASE_URL" -tAc "SELECT title FROM documents WHERE share_token IN ('share-e… | locked-flow | ✅ pass | run_flow: 2 flow(s) PASS, evidence chain green; `step2.log` |
| 3 | Run `curl -s -H 'Accept: application/json' http://127.0.0.1:4111/article/share-e2e-figures… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step3.log` |
| 4 | Prove the incumbent HTML branch stayed byte-frozen through that projection change: run `cu… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step4.log` |
| 5 | Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step5.log` |
| 6 | Run `grep -o 'property="og:description" content="[^"]*"' /tmp/fig-head.html | sed 's/.*con… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step6.log` |
| 7 | Run `OG=$(grep -o 'property="og:image" content="[^"]*"' /tmp/fig-head.html | sed 's/.*cont… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step7.log` |
| 8 | Run `grep -o 'property="og:url" content="[^"]*"' /tmp/fig-head.html` — it prints `property… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step8.log` |
| 9 | Prove the head is derived, not hardcoded: run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+ht… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step9.log` |
| 10 | Prove the card's hero is an asset the page itself serves, chosen by the same rewrite pass … | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step10.log` |
| 11 | Run `curl -s -D - -o /dev/null "$OG" | grep -i -e '^cache-control:' -e '^cloudflare-cdn-ca… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step11.log` |
| 12 | Cold cache for the image route, mirroring Sprint 02's step-27 procedure: stop the Worker, … | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step12.log` |
| 13 | Open `/tmp/fig-card.png` in Preview — you see a 1200x630 card with a DARK background field… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step13.log` |
| 14 | Run `curl -s -A 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)' http://127.0.… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step14.log` |
| 15 | Run `OGP=$(grep -o 'property="og:image" content="[^"]*"' /tmp/plain-head.html | sed 's/.*c… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step15.log` |
| 16 | Open `/tmp/plain-card.png` in Preview — you see the no-hero composition: the same dark fie… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step16.log` |
| 17 | Play back the locked core flow: `pnpm --filter @holocron/web exec playwright test packages… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step17.log` |
| 18 | Play back the locked edge flow: `pnpm --filter @holocron/web exec playwright test packages… | locked-flow | ✅ pass | run_flow: 1 flow(s) PASS, evidence chain green; `step18.log` |

## Failures

None.

## Wiring Gaps

None. (Full-package biome lint debt exists in files outside this sprint's scopes — pre-existing, tracked, not a gate gap.)
