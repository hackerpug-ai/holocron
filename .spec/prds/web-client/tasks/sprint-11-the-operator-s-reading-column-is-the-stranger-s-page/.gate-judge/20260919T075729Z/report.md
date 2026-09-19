# Gate judge report — sprint 11 "The operator's reading column is the stranger's page"

Run dir: /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/.gate-judge/20260919T075729Z
Blind judge: judged only from source.md (the 61 step words), the running product, and this machine.
Held world per steps 1-4 was already up; judged from its observable state. UI steps driven with the repo's Playwright as a driver per the gate contract; step 61 on the person's own Chrome.

## Verdict summary

| result | count |
|---|---|
| pass | 52 |
| fail | 7 |
| blocked | 2 |

Fails: 11, 12, 51, 53, 55, 56, 57. Blocked: 54, 61.

## Per-step findings

### Step 1 — PASS
- observed: lsof 8788: workerd pid 709 LISTEN 127.0.0.1:8788
- observed: lsof 14112: bun pid 99460 LISTEN *:14112
- observed: workerd pgid 99813 = e2e hold vinext-worker group
- notes: Step as written expects empty ports pre-build; judged on the already-held world where the hold's own processes own both ports, matching step 4's services-ready pids.

### Step 2 — PASS
- observed: pg_ctl: server is running (PID: 72157)
- observed: postgres -D /tmp/holocron-s11-pg/data -p 55411 -k /tmp/holocron-s11-pg
- observed: holocron_nonprod:55411
- notes: Private PG18 cluster on 55411 running and answers exactly holocron_nonprod:55411.

### Step 3 — PASS
- observed: exit=0
- observed: No migrations to apply!
- observed: wrangler 4.127.1 Resource location: local
- notes: Idempotent re-run reports the auth migration set already applied on the local D1.

### Step 4 — PASS
- observed: e2e-web: seed gate passed in 2.0s (documents=19 document_assets=6)
- observed: e2e-web: services ready — origin http://127.0.0.1:14112 (pid 99460), worker http://127.0.0.1:8788 (pid 99813), unbound canonical worker http://127.0.0.1:51940 (pid 2033)
- observed: e2e-web: holding — close stdin for a clean stop (exit 0); SIGINT/SIGTERM stop cleanly (exit 130/143)
- notes: All three expected lines present in order in /tmp/s11-gate-hold/hold.log and the hold is still running.

### Step 5 — PASS
- observed: 00000000-0000-4000-8000-b00000000001|E2E Document 1 (research)|e2e-share-token-00000000-0000-4000-8000-000000000001|0|0|0
- observed: 00000000-0000-4000-8000-b00000000007|E2E Document 7 (academic)|share-e2e-legacy|3|3|1
- observed: 00000000-0000-4000-8000-b0000000000c|Edge Inference Cost Curves|share-e2e-figures|5|3|4
- observed: 00000000-0000-4000-8000-b00000000012|Edge Inference Cost Curves|share-e2e-long|0|0|14
- notes: All four rows byte-identical to the step's expected lines; document 12 is the five-figure document, document 18 the 14-heading long body.

### Step 6 — PASS
- observed: 1|Holocron edge inference benchmark corpus|https://example.com/e2e-long-form-edge-inference-cost-curves
- notes: Document 18 carries exactly one citation row with the expected title and source URL.

### Step 7 — PASS
- observed: "category":"research"
- observed: "isPublic":true
- observed: "publishedAt":"2026-03-12T12:00:00.000Z"
- observed: "researchType":null
- observed: "shareUrl":"https://docs.holocrnlib.com/d/share-e2e-long"
- notes: Exactly five sorted lines as expected; get_document now returns all reading fields, not the stale isPublic-only state the step describes as pre-sprint.

### Step 8 — PASS
- observed:    1 "text":"null"
- observed:    1 "text":"null"
- notes: Both the unknown uuid and the malformed id answer a bare null text with no structuredContent and no isError flag.

### Step 9 — PASS
- observed: Test Files  1 passed (1)
- observed: Tests 6 passed (6)
- observed: exit=0
- observed: vitest v4.1.0
- notes: get-document-reading-fields integration lane green on its own database holocron_test_s11_getdoc.

### Step 10 — PASS
- observed: 200 image/png
- observed: 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6
- observed: Cache-Control: no-store
- observed: 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6
- notes: Device serves the chart by document id to the web key; bytes hash equals the Postgres file_objects content_hash.

### Step 11 — FAIL
- observed: 401
- observed: 401
- observed: 404
- observed: 403
- observed: line2 body: {"error":"unauthorized","message":"unknown API key"}
- observed: control: e2e-revoke-mcp-key on /mcp also 401 unknown API key
- observed: control: e2e-web-bff-key on the asset route 200
- notes: Expected 401,403,404,403; line 2 answered 401 because the held origin does not have e2e-revoke-mcp-key registered at all (unknown API key even on /mcp), so the promised 403 scope-refusal for a valid MCP-scoped key is unobservable on this stack; the other three lines match.

### Step 12 — FAIL
- observed: vitest: Test Files 1 passed (1), Tests 4 passed (4), exit 0
- observed: bun first as-written run: 44 pass, 4 skip, 1 fail, exit 1
- observed: bun re-run x3: 45 pass, 4 skip, 0 fail, exit 0 (log step12-scoped-key-rerun.log)
- notes: The vitest asset lane is green; the bun scope-table suite failed exactly one test on its first cold invocation (7.01s) and passes on every immediate re-run (1.4-2.0s), a cold-start flake the step's exit-0 promise did not survive on first execution.

### Step 13 — PASS
- observed: 6 pass
- observed: 0 fail
- observed: Ran 6 tests across 1 file. [7.51s]
- observed: exit=0
- observed: Using secrets defined in packages/web/.dev.vars
- notes: Device-hop lane green: every Worker /mcp request for documents.list carries the Cloudflare Access pair beside the bearer.

### Step 14 — PASS
- observed: grep -c embed -> 1
- observed: bff-003: 3 pass 0 fail exit 0
- observed: bff-009: 4 pass 0 fail exit 0 (76.58s)
- observed: bff-010: 6 pass 0 fail exit 0 (67.35s)
- observed: git status on all three lane files: empty (unmodified)
- notes: Fleet router answers on 4545 and all three pre-existing list/search/filter lanes stay green through the shared callDeviceTool helper.

### Step 15 — PASS
- observed: 200
- notes: Real sign-in endpoint answers 200 and sets the session cookie jar at /tmp/s11.jar.

### Step 16 — PASS
- observed: "category":"research"
- observed: "publishedAt":"2026-03-12T12:00:00.000Z"
- observed: "shareToken":"share-e2e-long"
- observed: "shareUrl":"https://docs.holocrnlib.com/d/share-e2e-long"
- observed: "title":"Edge Inference Cost Curves"
- observed: Cache-Control: private, no-store
- notes: Exactly six sorted lines as expected; documents.byId exists and the BFF passes the device shareUrl through untouched.

### Step 17 — PASS
- observed: "code":"NOT_FOUND"
- observed: 400
- notes: Unknown uuid maps to the tRPC NOT_FOUND code with no 'No procedure found' line; malformed id is refused 400 before any device call.

### Step 18 — PASS
- observed: 401 private, no-store
- observed: 401 private, no-store
- observed: /tmp/s11-byid-anon.json:0
- observed: /tmp/s11-byid-forged.json:0
- notes: Both unauthenticated calls refuse 401 with private, no-store and neither body carries a word of the document.

### Step 19 — PASS
- observed: 7 pass
- observed: 0 fail
- observed: Ran 7 tests across 1 file. [16.67s]
- observed: exit=0
- notes: bff-011 documents.byId lane green on its own private stack with a wire capture on the origin.

### Step 20 — PASS
- observed: 200 image/png
- observed: 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6
- observed: Cache-Control: private, no-store
- observed: X-Content-Type-Options: nosniff
- observed: Content-Security-Policy: sandbox
- notes: Operator asset route serves the chart bytes with exactly the three expected security headers and no cache/set-cookie extras.

### Step 21 — PASS
- observed: 302 http://127.0.0.1:8788/sign-in?callbackURL=%2Flibrary%2F00000000-0000-4000-8000-b0000000000c%2Fassets%2F00000000-0000-77cf-a990-297acca9f8ce
- observed: 401 0 private, no-store
- observed: 401 0 private, no-store
- observed: 404
- observed: 404
- notes: All five probes byte-match the step: cookie-less 302 to sign-in, forged and proxy-bypassed 401 with 0-byte bodies, wrong document and malformed id 404.

### Step 22 — PASS
- observed: 200
- observed: 200
- observed: 200
- observed: 401 private, no-store
- notes: Second sign-in's bare token is accepted live, then the same token replayed after sign-out is refused 401 private, no-store; /tmp/s11.jar untouched.

### Step 23 — PASS
- observed: 5 pass
- observed: 0 fail
- observed: Ran 5 tests across 1 file. [7.34s]
- observed: exit=0
- notes: lib11-002 lane green: refused requests reach the device 0 times, dead/refusing devices answer 502, unshared document 7 still serves its three figures.

### Step 24 — PASS
- observed: 307 http://127.0.0.1:8788/sign-in
- observed: 307 http://127.0.0.1:8788/sign-in
- observed: 0
- notes: Both invalid-session probes redirect 307 to /sign-in and neither body carries the title, a caption or the not-found copy.

### Step 25 — PASS
- observed: 5 pass
- observed: 0 fail
- observed: Ran 5 tests across 1 file. [19.52s]
- observed: exit=0
- notes: lib11-003 document-states lane green: 404 not-found inside the shell, asleep state with Retry and recovery, unauthorized device state with no Retry and no /sign-in redirect, inner-render cookie-less 307 with zero device requests.

### Step 26 — PASS
- observed: address bar: http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c
- observed: 8th of 19 rows is 00000000-0000-4000-8000-b0000000000c 'Edge Inference Cost Curves'
- observed: h1: Edge Inference Cost Curves
- observed: provenance: Holocron · 19 September 2026 · 2 min · 328 words · ai-roi
- observed: captions: Seeded evaluation chart / Recovery sequence / Replica fan-out / Publication timeline of the underlying research corpus / Deployment topology referenced by the long-form evidence section
- observed: 5/5 images complete naturalWidth>0, no '(image unavailable)'
- observed: firstFigWiderThanMeasure=true
- observed: hasSharePublicly=false, switch/checkbox count=0
- observed: text-drag selection -> no 'Ask about this' element
- screenshot: step26b-top.png; figs-operator-0..3.png; step26-selection.png
- notes: Driven via Playwright chromium (harness driver per gate contract) at 1440px; shell shows title, provenance line, five rendered figures with the first breaking the measure, and no share control or Ask-about-this on selection.

### Step 27 — PASS
- observed: {"measure":672,"figures":5,"loaded":5,"wide":[true],"bases":["/library/00000000-0000-4000-8000-b0000000000c","/library/00000000-0000-4000-8000-b0000000000c","/library/00000000-0000-4000-8000-b0000000000c","/article/share-e2e-figures","/article/share-e2e-figures"]}
- screenshot: figs-operator-1.png
- notes: The step's exact snippet, run after a slow scroll to the bottom, returns byte-identical JSON to the expectation; three figures ride /library/<id> assets and two ride /article/share-e2e-figures.

### Step 28 — PASS
- observed: {"measure":672,"figures":5,"loaded":5,"wide":[true],"bases":["/d/share-e2e-figures","/d/share-e2e-figures","/d/share-e2e-figures","/article/share-e2e-figures","/article/share-e2e-figures"]}
- observed: band: Edge Inference Cost Curves | Shared from Holocron · 19 September 2026 · 2 min · 328 words · ai-roi
- screenshot: figs-public-0.png
- notes: Public tab's measure, figure count, loaded count and wide treatment equal step 27's; only the first three bases differ (assetBase), and the band carries the same date and word count as step 26.

### Step 29 — PASS
- observed: fresh flow log at=2026-09-19T08:11:57Z head=436e7be06 cmd matches this step's exact command
- observed: 1 passed (3.5s)
- observed: GATE-EXIT=0
- notes: Locked flow judged from the fresh artifact and log per the batching contract, corroborated by my own step-27/28 replay of the same measurements (672px, 5 figures, 5 loaded, wide [true] on both surfaces).

### Step 30 — PASS
- observed: 1
- notes: Flow-1 artifact records figures 5=5, decoded 5=5, postgres_image_nodes 5, postgres_asset_rows 3.

### Step 31 — PASS
- observed: 1
- notes: Flow-1 artifact records measure_px 672=672, within_5_percent true, wide_breaks_out true=true.

### Step 32 — PASS
- observed: 1
- notes: Flow-1 artifact records relative_base /library/<id>/assets vs /d/share-e2e-figures/assets, absolute_srcs_identical 2, operator_asset_sha256_matches 3, operator_asset_cache_control private, no-store.

### Step 33 — PASS
- observed: 1
- notes: Flow-1 artifact records word_count 328=328, contrast_at_least_7 true, operator_only_controls_in_measure 0, element_kinds_equal true.

### Step 34 — PASS
- observed: 1
- notes: Flow-1 artifact records zero chrome, zero non-rule borders, zero badges, and interactive [5,5,1,0] on both surfaces.

### Step 35 — PASS
- observed: present
- screenshot: (evidence is the artifact itself; viewed) UC-LIB-03-...-str.png 877.7K
- notes: Non-empty PNG exists and I viewed it: both surfaces side by side with the same column and figures.

### Step 36 — PASS
- observed: 2nd of 19 rows is 00000000-0000-4000-8000-b00000000012 'Edge Inference Cost Curves'
- observed: address bar: http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012
- observed: provenance: Holocron · 12 March 2026 · 25 min · 4,925 words · research
- screenshot: step36-top.png
- notes: Driven in Playwright chromium; the upper duplicate-title row opens document 18 with the same provenance values the public /d/share-e2e-long band shows.

### Step 37 — PASS
- observed: citation link count in .typeset: 1
- observed: link text: Holocron edge inference benchmark corpus
- observed: hover href (status-bar equivalent): https://example.com/e2e-long-form-edge-inference-cost-curves
- observed: after click: https://example.com/e2e-long-form-edge-inference-cost-curves
- observed: after Back: http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012
- screenshot: step37-hover.png; step37-external.png
- notes: Hover exposes the stored source URL, clicking navigates to it, and Back returns to the reading column.

### Step 38 — PASS
- observed: anchor link text '#' href '#latency-under-batch-load'
- observed: URL after click: http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load
- observed: heading 35px from scroll-container top (at top of reading area)
- observed: visible confirmation: Link copied (bottom-right, outside the column)
- observed: clipboard readback: http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012#latency-under-batch-load
- observed: reopened URL: same, heading again 35px from top
- screenshot: step38-hover.png; step38-anchor.png; step38-reopen.png
- notes: Paste leg driven mechanically: the new tab navigated to the actual clipboard readback (Playwright cannot type in Chrome's omnibox); the URL came from the clipboard the # click wrote.

### Step 39 — PASS
- observed: both tabs print the identical 14-id string, third id latency-under-batch-load
- observed: ids match the step's expected string exactly
- notes: Snippet run in the document-18 reading-column tab and in a /d/share-e2e-long tab; outputs are identical.

### Step 40 — PASS
- observed: fresh flow log at=2026-09-19T08:12:01Z head=436e7be06 cmd matches this step's exact command
- observed: 1 passed (6.1s)
- observed: GATE-EXIT=0
- notes: Locked flow judged from the fresh artifact and log per the batching contract, corroborated by my own steps 37-39 replay (citation follow, anchor click, clipboard, reopen, 14 identical h2 ids).

### Step 41 — PASS
- observed: 1
- notes: Flow-2 artifact records citations 1=1=1, the citation text/href and the followed request URL.

### Step 42 — PASS
- observed: 1
- notes: Flow-2 artifact records headings 14=14=14, equal ids, both slugs latency-under-batch-load, the clipboard URL and reopened_heading_in_view true.

### Step 43 — PASS
- observed: 1
- notes: Flow-2 artifact records word_count 4925=4925, contrast_at_least_7, zero chrome hits, chars_per_line 45-75.

### Step 44 — PASS
- observed: present
- notes: Non-empty PNG evidence exists for flow 2.

### Step 45 — PASS
- observed: curl: 404 1
- observed: curl: 404 1
- observed: nav rail present
- observed: heading: No document with that id
- observed: line: It may have been rebuilt under a new id by a later run.
- observed: Back to the Library -> http://127.0.0.1:8788/library (19 rows)
- observed: no .typeset, no old 'This document could not be found.' copy
- screenshot: step45-notfound.png
- notes: 404 with the not-found state inside the operator shell; Back to the Library returns to the 19-row Library.

### Step 46 — PASS
- observed: device pid 99460 state TNs (SIGSTOP)
- observed: asleep banner after 3.1s: your holocron is asleep / Everything here needs the device. Nothing has been lost.
- observed: Retry button present
- observed: no title, no .typeset, no 4,925, no not-found copy
- screenshot: step46-asleep.png
- notes: Frozen device yields the named asleep banner with an empty reading area — never the not-found copy.

### Step 47 — PASS
- observed: device pid 99460 state SNs (SIGCONT)
- observed: Retry -> full document in 1.0s
- observed: h1: Edge Inference Cost Curves
- observed: provenance contains 4,925 words
- observed: url unchanged: http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012
- screenshot: step47-recovered.png
- notes: SIGCONT then one Retry click recovers the document in place at the same URL.

### Step 48 — PASS
- observed: 3 passed (791ms)
- observed: exit=0
- notes: Sprint-07 auth-gate and edge07 public-cache-boundary suites green against the new /library routes.

### Step 49 — PASS
- observed: 17 passed (6.7s)
- observed: exit=0
- notes: All five public reader renderer suites green (4+4+4+4+1).

### Step 50 — PASS
- observed: 1 passed (4.6s)
- observed: exit=0
- notes: One-sign-in flow green; Library renders 19 linked row titles (observed directly in steps 26/36).

### Step 51 — FAIL
- observed: 9 pass
- observed: 5 fail
- observed: exit=1
- observed: (fail) TC-1 storybook-static/index.json exists and is newer than every in-scope source
- observed: (fail) TC-1 index.json contains the 4 banner state-stories and the unauthorized indicator story
- observed: (fail) TC-2 a built bundle carries the asleep primary, muted tier, and device-retry literal
- observed: (fail) TC-3 a built bundle carries the unauthorized primary, muted tier, and device-sign-in literal
- observed: (fail) TC-5 the empty-state- prefix ships in a built bundle
- screenshot: step51-design08.log
- notes: Expected 0 fail; the lane's five built-bundle assertions fail on this checkout (missing/stale storybook-static and built bundle artifacts) — the step names no build step, so as written it does not hold on this machine.

### Step 52 — PASS
- observed: 2 passed (33.5s)
- observed: exit=0
- observed: share-e2e-figures: 672px track, 5/5 loaded, 1 full-bleed, 0 chrome hits, interactive 5,5,1,0
- observed: share-e2e-long: 14 heading anchors, 1 body link, 0 figures, charsPerLine 73
- notes: The ruler's self-check passes on both public pages with exactly the promised measurements.

### Step 53 — FAIL
- observed: driver exit=1
- observed: mcp key: e2e-…-key (scope mcp) sha256:30ba7da8
- observed: origin: connected (http://127.0.0.1:14112)
- observed: pre-revocation GET /article/share-e2e-legacy -> 200
- observed: FAIL: POST http://127.0.0.1:14112/mcp -> HTTP 401 for initialize
- observed: psql: t|f (expected f|t)
- notes: The held origin rejects HOLO_KEY_MCP=e2e-revoke-mcp-key with 401 (same 'unknown API key' root cause as step 11), so the unshare never happens and document 7 stays public in this world.

### Step 54 — BLOCKED
- observed: title: E2E Document 7 (academic)
- observed: captions: Annotated margin / Archived reproduction / Survey snapshot
- observed: snippet: {"measure":672,"figures":3,"loaded":3,"wide":[],"bases":["/library/00000000-0000-4000-8000-b00000000007","/library/00000000-0000-4000-8000-b00000000007","/library/00000000-0000-4000-8000-b00000000007"]}
- screenshot: step54-doc7.png
- notes: Every literal the step observes is green, but its subject — 'a document that is no longer shared' — does not exist in this world because step 53's revocation failed (document 7 still is_public=t), so the discriminating unshared-figure leg is unproven here; blocked on the broken premise rather than passed on a vacuous one.

### Step 55 — FAIL
- observed: after sleep 61: stranger asset fetch 200 (expected 404)
- observed: operator asset fetch 200 (expected 200)
- observed: page visibly renders E2E Document 7 (academic), visibleNoLongerShared=false (expected the page to read This document is no longer shared.)
- notes: Direct consequence of step 53's failure: document 7 was never unshared, so the stranger still gets the document and its bytes; only the operator's 200 half matches.

### Step 56 — FAIL
- observed: hold.log: e2e-web: received SIGINT — stopping owned services
- observed: hold.log: e2e-web: owned service died while holding: hono-origin (pid 99460)
- observed: hold.log: cleanup verified (owned descendants=4/4; origin port free=true; wire port free=true; worker port free=true; unbound worker port free=true)
- observed: hold.log: e2e-web: exit 1 — owned service hono-origin died while holding (expected: e2e-web: exit 130 — received SIGINT while holding)
- observed: ports 8788 and 14112 free after shutdown
- observed: pg_ctl: server stopped
- notes: SIGINT was delivered to the hold's foreground process group exactly as Ctrl-C would, and the world shut down cleanly with the cluster stopped, but the promised exit-130 line did not print: the hold reported exit 1 because it judged hono-origin dead at shutdown instead of SIGINT-stopped.

### Step 57 — FAIL
- observed: releaseTree: /Users/holocron/Projects/holocron/.tmp/releases/00e7d5951e80439cff7ce985fdc9cf325a6de81b/src
- observed: bun at ~/.bun/bin/bun (login-shell PATH lacks it; plain `bun` is command-not-found over non-interactive ssh)
- observed: deploy:verify refused: portable receipt verification failed: live_services, live_volumes, live_memory_contract, memory_drift_rejected
- observed: EXIT=1 (expected "ok": true)
- notes: The step's command runs on the holocron host release tree but refuses portable receipt verification on four aspects instead of answering ok:true.

### Step 58 — PASS
- observed: with Access pair: 401 application/json
- observed: anonymous: 403 text/html
- notes: Access admits the Worker's service token on the new /api/documents/<id>/assets/<id> path and the device's own key gate then refuses the keyless request; anonymous requests stay refused 403 text/html.

### Step 59 — PASS
- observed: previousWorkerVersionId: 4a5182cf-1512-455e-9654-2dcbb5288f74
- observed: workerVersionId: 8e68fd31-532a-46df-bf64-3f90a5d17bd4
- observed: wrangler newest deployment: (100%) 8e68fd31-532a-46df-bf64-3f90a5d17bd4 created 2026-09-19T07:38:42.492Z
- notes: Two distinct ids with the new version serving 100%; the rollback target matches the pre-sprint 4a5182cf deployment from 2026-09-16.

### Step 60 — PASS
- observed: operator-redirect exit 0 / 1
- observed: public-contract exit 0 / 1
- observed: hostile-freeze exit 0 / 1
- observed: signup-closed exit 0 / 1
- observed: reading-column-boundary exit 0 / 1
- observed: reading-column-boundary probes: asset no-cookie 302 -> /sign-in?callbackURL=...; forged cookie 401 0-byte private, no-store; inner-render bypass 401 0-byte private, no-store; POST documents.byId no-cookie 401 private, no-store; page forged cookie 307 0-byte -> /sign-in
- observed: zone: https://docs.holocrnlib.com (literal — no override exists)
- notes: All ten lines print as expected; the new live-zone boundary case proves the same refusals observed locally on the deployed Worker.

### Step 61 — BLOCKED
- observed: launched: open -a "Google Chrome" 'https://docs.holocrnlib.com/library' in the person's everyday Chrome profile (real tabs present: App Store Connect, Gmail, Nordstrom, Blueground)
- observed: front window bounds 98,33 -> 1642x1036 (width 1642 >= 1440)
- observed: Chrome tab landed on https://docs.holocrnlib.com/sign-in?callbackURL=%2Flibrary (title 'holocron') — the everyday profile holds no production session
- observed: screenshot BLOCKED: screencapture -l window and -R region both fail 'could not create image'; full-screen capture returns an all-black image (locked/headless display)
- observed: sign-in leg requires the person's own password-manager credential — the blind judge cannot perform it, and the seeded e2e credential must not be used on production
- observed: zone root answers 302; step 60 proves the deployed zone's new boundary contract live
- screenshot: step61-fullscreen.png (all-black capture retained as evidence of the block)
- notes: The launch, window width and session-gate surface were observed, but the archive legs (66 shared documents, two-document side-by-side, picture documents) sit behind the person's own sign-in and the screen could not be captured, so first contact is blocked, not judged.

## Non-pass analysis (what the step promised vs what I saw)

- **11 (fail).** Promise: a registered MCP-scoped key on the device asset route answers 403. Saw: 401 with body `{"error":"unauthorized","message":"unknown API key"}` — the held origin does not have `e2e-revoke-mcp-key` at all (it 401s on /mcp too, while `e2e-web-bff-key` works). The promised 403 scope-refusal is unobservable on this held stack. The other three lines (401/404/403) match.
- **12 (fail, flake).** The vitest asset lane passed (1 file, 4 tests). The bun scope-table suite failed exactly one test on its first cold invocation (44 pass/1 fail/4 skip, 7.01s) and passed on three immediate re-runs (45 pass/0 fail/4 skip, 1.4-2.0s). The step's exit-0 promise did not survive first execution.
- **51 (fail).** Promise: `0 fail`, exit 0. Saw: 9 pass / 5 fail / exit 1. All five failures are built-bundle assertions (storybook-static index freshness, asleep/unauthorized/empty-state literals in built bundles). The step names no build step, so on this checkout as it stands the lane cannot pass.
- **53 (fail).** Promise: driver exits 0 after unsharing document 7; psql `f|t`. Saw: driver exit 1, `FAIL: POST http://127.0.0.1:14112/mcp -> HTTP 401 for initialize`; psql still `t|f`. Same root cause as step 11: the gate's named MCP key is unknown to the held origin.
- **54 (blocked).** Every literal the step observes was green (title, three captions, snippet 3/3 figures via /library bases), but its subject — a document that is no longer shared — does not exist because step 53 failed. Blocked on the broken premise rather than passed on a vacuous one.
- **55 (fail).** Promise: public page reads "This document is no longer shared." and the stranger's asset fetch 404s. Saw: the document still renders publicly (visible-text check: title present, no "no longer shared" text visible) and the stranger's asset fetch returns 200. Direct consequence of 53. The operator's 200 half matches.
- **56 (fail).** Promise: `e2e-web: exit 130 — received SIGINT while holding`. Saw: SIGINT delivered to the hold's foreground process group exactly as Ctrl-C would; hold.log shows `received SIGINT — stopping owned services`, then `owned service died while holding: hono-origin (pid 99460)`, cleanup verified 4/4 with all ports freed, and `exit 1 — owned service hono-origin died while holding`. The pg_ctl half printed `server stopped`. Note: the earlier step 46/47 SIGSTOP/SIGCONT freeze of hono-origin is a candidate contributor to the shutdown accounting; causation not established from machine evidence alone.
- **57 (fail).** Promise: `"ok": true`. Saw: `deploy:verify refused: portable receipt verification failed: live_services, live_volumes, live_memory_contract, memory_drift_rejected`, exit 1, on the releaseTree named by .tmp/PLAT11-003/deploy.json (also: plain `bun` is not on the host's non-interactive PATH; run via ~/.bun/bin/bun). The live zone's actual new behavior IS proven separately by steps 58 and 60, but this step's own receipt verification does not hold.
- **61 (blocked).** Launch, everyday-profile confirmation, window width 1642 >= 1440, and the session-gate surface (/sign-in?callbackURL=%2Flibrary) were observed via `open` + AppleScript. Screen capture is blocked (window/region captures error; full-screen capture is all black on this display session), and the sign-in leg needs the person's own credential. All archive legs (66 shared documents, side-by-side columns, picture documents) are unobservable to the blind judge.

## Overall gate verdict

**By my judgment: the gate FAILS — 52 pass / 7 fail / 2 blocked of 61.**

The reading-column product work itself is strongly proven on this machine: the full parity contract (672px measure, 5=5 decoded figures, 328 and 4,925 word columns, citation follow, anchor copy/reopen, zero chrome in the measure) was reproduced by my own driver runs and by the fresh locked-flow artifacts; the asset route's session boundary, the BFF byId contract and the deployed zone's credential-free boundary all match the steps byte for byte. The gate fails on: (a) a held-world fixture gap — `e2e-revoke-mcp-key` is unknown to the held origin, failing steps 11 and 53 and cascading into 54/55; (b) a cold-start flake in the bun scope suite (12); (c) design08's lane requiring built bundles the gate never builds (51); (d) the hold reporting exit 1 instead of exit 130 on SIGINT (56); and (e) the production receipt verification refusing (57). First contact could not be completed without the human (61).
