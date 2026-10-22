# verify-feature report — PASS

**Goal:** An operator clicking the deep-research category chip on /library narrows the archive to exactly the set Postgres reports (1 row, `E2E Document 2 (deep-research)`); chips combine with a query server-side (35 -> `20 documents` -> `7 documents`), everything clears in exactly one click to the bare /library URL with `50 of 200 documents`, the device refuses unknown filter keys, and both sprint-09 locked flows still pass on the changed search world before the full-seed hold reports `documents=19 document_assets=6`.

- **Verdict:** PASS — every step and the completion check passed
- Surface: web · driver `browser-driver` · base URL `http://127.0.0.1:8788` · environment disposable
- Run dir: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-judge/sequence-10-timeline-phase-2-status-plan-20260917-235642`
- Started 2026-09-18T05:56:42Z · finished 2026-09-18T07:05:50Z · duration 4148s · 37 recorded action(s)

## 1. Preconditions

| id | kind | how | status | log tail |
|---|---|---|---|---|
| P1 | app_running | `pnpm e2e:web --no-playwright --hold` then wait for `http://127.0.0.1:8788` | established |  |
| P2 | app_running | `pnpm e2e:web --no-playwright --hold` then wait for `http://127.0.0.1:14112/health` | established |  |
| P3 | app_running | `fleet-start` then wait for `http://127.0.0.1:4545/v1/models` | established |  |
| P4 | data | UI steps: established for real by step S3 (E2E_SEED_MODE=search hold re-run from scratch) | deferred_to_steps |  |
| P5 | auth | UI steps: performed by step S15 on the real /sign-in page | deferred_to_steps |  |

## 2. Steps

- [ ] 1. Wait for `` — exit code 0; a JSON body listing at least one model whose id contains `embed`
    - attempt 1: **PASS**
      - Observed: fleet-start (alias: start-omlx-laptop.sh && start-router.sh && start-mini-services.sh) ran clean; curl exit 0; /v1/models JSON lists 12 models including id qwen3-embedding (contains 'embed')
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step1.png`
- [ ] 2. Wait for `` — the last line printed is `holocron_test_s10_gate`; three `<name> exists` lines come first
    - attempt 1: **PASS**
      - Observed: printed exactly: 'holocron_test_s10_gate exists', 'holocron_test_s10_list exists', 'holocron_test_s10_hybrid exists', then last line 'holocron_test_s10_gate'; exit 0; all three databases private s10_* names, none is holocron_nonprod
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step2.png`
- [ ] 3. Wait for `` — e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6); e2e-web: services ready — origin http://127.0.0.1:14112; worker http://127.0.0.1:8788; e2e-web: holding
    - attempt 1: **PASS**
      - Observed: log lines in order: 'e2e-web: seed gate passed in 34.1s (documents=200 document_assets=6)'; 'e2e-web: services ready — origin http://127.0.0.1:14112 (pid 92927), worker http://127.0.0.1:8788 (pid 93560)'; 'e2e-web: holding'; process (pid 85451) still running
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step3.png`
- [ ] 4. Wait for `` — exactly `104|68|35|26|174|1`
    - attempt 1: **PASS**
      - Observed: psql printed exactly one line: 104|68|35|26|174|1 ; exit 0
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step4.png`
- [ ] 5. Wait for `` — exactly `deep,quick,web|archived,draft,published`
    - attempt 1: **PASS**
      - Observed: psql printed exactly one line: deep,quick,web|archived,draft,published ; exit 0
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step5.png`
- [ ] 6. Wait for `` — "totalCount":1
    - attempt 1: **PASS**
      - Observed: output exactly one line: "totalCount":1 (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step6.png`
- [ ] 7. Wait for `` — exactly one line, `"totalCount":174`
    - attempt 1: **PASS**
      - Observed: output exactly one line: "totalCount":174 ; no "isPublic":true line (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step7.png`
- [ ] 8. Wait for `` — exactly one line, `"totalResults":7`
    - attempt 1: **PASS**
      - Observed: output exactly one line: "totalResults":7 ; no "isPublic":false line (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step8.png`
- [ ] 9. Wait for `` — exactly two lines, `"isError":true` and then `Unrecognized key: \"shareState\" at filters`
    - attempt 1: **PASS**
      - Observed: output exactly two lines in order: "isError":true then Unrecognized key: \"shareState\" at filters (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step9.png`
- [ ] 10. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
    - attempt 1: **PASS**
      - Observed: exit 0; vitest summary line: Test Files  1 passed (1)  (Tests 6 passed (6))
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step10.png`
- [ ] 11. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
    - attempt 1: **PASS**
      - Observed: exit 0; vitest summary line: Test Files  1 passed (1)  (Tests 6 passed (6))
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step11.png`
- [ ] 12. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
    - attempt 1: **PASS**
      - Observed: exit 0; vitest summary line: Test Files  1 passed (1)  (Tests 7 passed (7))
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T054841Z/step12.png`
- [ ] 13. Wait for `` — exit code 0; a summary line reading `0 fail`
    - attempt 1: **PASS**
      - Observed: exit 0; bun summary reads '0 fail' (6 pass, 110 expect() calls); line '[lib10-003] contract written (.tmp/LIB10-003/contract.json) — legs: A,B,C,D,E,F all true'. Driven with the gate's own terminal state (DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1 exported; HOLO_KEY_WEB/MCP unset). Prior run's S13 fail was this environment missing (bun auto-loaded repo .env DATABASE_URL=mortal_context) — precondition_drift, preserved in run.jsonl.prior-false-fail.bak and .gate-evidence/20260918T054841Z/step13.png
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step13.png`
- [ ] 14. Wait for `` — exit code 0; a summary line reading `0 fail`
    - attempt 1: **PASS**
      - Observed: exit 0; bun summary reads '0 fail' (6 pass, 507 expect() calls); lane booted its own private stack ('Using secrets defined in packages/web/.dev.vars')
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step14.png`
- [ ] 15. Open `http://127.0.0.1:8788/sign-in` — the count beside the search box reads `50 of 200 documents`; 50 rows are listed; four groups in this order: Category, Research type, Status, Share state; the Category group includes a `deep-research` chip, and its chips wrap onto more than one line inside the chip bar; the page has no horizontal scrollbar
    - attempt 1: **PASS**
      - Observed: count span reads exactly '50 of 200 documents' beside the search box; 50 row items in the list container (group/item flex row, 50 children); chip bar shows four role=group containers in order with aria-labels: Category, Research type, Status, Share state (names exposed as aria-labels, not visible heading text); Category group includes a 'deep-research' chip and its chips wrap onto 3 lines (distinct chip top offsets 107/147/191 px); no horizontal scrollbar (scrollWidth 1280 == clientWidth 1280). Signed in as operator@holocron.local via /sign-in (email+password+Sign in button).
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step15.png`
- [ ] 16. Click `text=deep-research` on `/library` — the address bar reads `http://127.0.0.1:8788/library?category=deep-research`; the count reads `1 document`; exactly one row is listed, titled `E2E Document 2 (deep-research)`
    - attempt 1: **PASS**
      - Observed: address bar reads http://127.0.0.1:8788/library?category=deep-research ; count reads '1 document'; exactly 1 row listed, titled 'E2E Document 2 (deep-research)' (category tag 'research'); the deep-research chip is pressed
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step16.png`
- [ ] 17. Click `text=research` on `/library` — `50 of 104 documents` at URL `http://127.0.0.1:8788/library?category=research`; `50 of 68 documents` at URL `…?category=research&type=deep`; `35 documents` at URL `…?category=research&type=deep&status=published`; 35 rows listed at the end
    - attempt 1: **PASS**
      - Observed: after clicking research: '50 of 104 documents' at http://127.0.0.1:8788/library?category=research (replaced deep-research); after clicking deep: '50 of 68 documents' at .../library?category=research&type=deep ; after clicking Published: '35 documents' at .../library?category=research&type=deep&status=published with 35 rows listed (35 row title spans; first: 'Archive integrity checks that run unattended') and chips research/deep/Published all pressed. Counts match step 4's first three Postgres columns (104|68|35)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step17.png`
- [ ] 18. Enter `latency` into `css=input[type=search]` on `/library` — the address bar reads `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`; the `research`, `deep`, and `Published` chips are still pressed; the count reads `20 documents`
    - attempt 1: **PASS**
      - Observed: after clicking the search box, typing 'latency', pressing Enter: address bar reads http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency ; chips research/deep/Published still pressed; count reads '20 documents'; 20 rows listed. (URL update lands ~2-4s after Enter.)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step18.png`
- [ ] 19. Click `text=Shared` on `/library` — the address bar ends with `&q=latency&share=shared`; the count reads `7 documents`; 7 rows are listed; no row contains the text `undefined`
    - attempt 1: **PASS**
      - Observed: address bar ends with &q=latency&share=shared (full URL http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency&share=shared); count reads '7 documents'; 7 rows listed (7 title spans: 'Vendor price ladders for model APIs', 'Diminishing returns of deep batching', 'Serving economics of small models', 'Row-level replication with SQLite at the edge', 'Eventually consistent bounds users can feel', 'Hybrid lexical and vector ranking on small indexes', 'Last-writer-wins registers are a trap for structured data'); 0 rows contain the text 'undefined'; chips research/deep/Published/Shared pressed
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step19.png`
- [ ] 20. Click `text=Clear filters` on `/library` — the address bar reads exactly `http://127.0.0.1:8788/library`; the search box is empty, no chip is pressed in any group, the count reads `50 of 200 documents`; 50 rows are listed
    - attempt 1: **PASS**
      - Observed: one click of 'Clear filters': address bar reads exactly http://127.0.0.1:8788/library ; search box empty; 0 chips pressed in any group; count reads '50 of 200 documents'; 50 rows listed
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step20.png`
- [ ] 21. Open `http://127.0.0.1:8788/library?category=deep-research&share=unshared` — the `deep-research` and `Unshared` chips are pressed; the count reads `0 documents`; no rows are listed; the results panel shows the heading `No matches`; the line `Nothing matches these filters.`; a `Clear filters` button
    - attempt 1: **PASS**
      - Observed: at http://127.0.0.1:8788/library?category=deep-research&share=unshared: chips 'deep-research' and 'Unshared' pressed; count reads '0 documents'; 0 rows listed; results panel shows heading 'No matches' and the line 'Nothing matches these filters.'; a 'Clear filters' button is present (2 on page: chip-bar clear + panel clear)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step21.png`
- [ ] 22. Click `text=Clear filters` on `/library` — the address bar reads exactly `http://127.0.0.1:8788/library`; no chip is pressed in any group, the count reads `50 of 200 documents`; 50 rows are listed
    - attempt 1: **PASS**
      - Observed: one click of the 'Clear filters' button inside the 'No matches' panel: address bar reads exactly http://127.0.0.1:8788/library ; 0 chips pressed in any group; count reads '50 of 200 documents'; 50 rows listed
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step22.png`
- [ ] 23. Wait for `` — exit code 0; the summary line reads `1 passed`
    - attempt 1: **PASS**
      - Observed: exit 0; playwright summary line reads '1 passed (13.1s)' — test 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' passed on chromium
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step23.png`
- [ ] 24. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step24.png`
- [ ] 25. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0). First probe printed 0 because the judge's driver escaped the brackets in the -F pattern (driver scripting error, corrected); the verbatim unescaped command matches once
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step25.png`
- [ ] 26. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step26.png`
- [ ] 27. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step27.png`
- [ ] 28. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step28.png`
- [ ] 29. Wait for `` — exit code 0; the summary line reads `1 passed`
    - attempt 1: **PASS**
      - Observed: exit 0; playwright summary line reads '1 passed (4.9s)' — test 'UC-LIB-02/everything-clears-in-one-action' passed on chromium
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step29.png`
- [ ] 30. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step30.png`
- [ ] 31. Wait for `` — Expected: `1`.
    - attempt 1: **PASS**
      - Observed: grep printed exactly '1' (exit 0)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step31.png`
- [ ] 32. Wait for `` — Expected: `present`.
    - attempt 1: **PASS**
      - Observed: printed 'present' (exit 0); file is non-empty (112835 bytes, UC-LIB-02-everything-clears-in-one-action.png)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step32.png`
- [ ] 33. Wait for `` — exit code 0; the summary line reads `1 passed`
    - attempt 1: **PASS**
      - Observed: exit 0; playwright summary line reads '1 passed (12.7s)' — UC-LIB-01/a-half-remembered-fragment-finds-the-document passed on chromium (parity + /mcp POST window hold with facets on the search answer)
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step33.png`
- [ ] 34. Wait for `` — exit code 0; the summary line reads `1 passed`
    - attempt 1: **PASS**
      - Observed: exit 0; playwright summary line reads '1 passed (2.0s)' — UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first passed on chromium
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step34.png`
- [ ] 35. Wait for `` — e2e-web: exit 130 — received SIGINT while holding; e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6); e2e-web: services ready; e2e-web: holding
    - attempt 1: **PASS**
      - Observed: SIGINT on the hold: 'e2e-web: exit 130 — received SIGINT' + ELIFECYCLE exit code 130; 4 owned services stopped, cleanup verified, database lock released — clean SIGINT shutdown kept. WORDING DRIFT: the step quotes '...received SIGINT while holding' but the printed line has no 'while holding' suffix. Re-hold with E2E_SEED_MODE=full: lines in order — 'e2e-web: seed gate passed in 11.0s (documents=19 document_assets=6)', 'e2e-web: services ready — origin http://127.0.0.1:14112 (pid 1035), worker http://127.0.0.1:8788 (pid 1466), unbound canonical worker http://127.0.0.1:64377 (pid 3054)', 'e2e-web: holding — ...'. Default world (19 docs) unchanged by this sprint.
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step35.png`
- [ ] 36. Wait for `` — exit code 0; the summary line reads `1 passed`; The default Library still renders its 19 rows through the filter-aware list path
    - attempt 1: **PASS**
      - Observed: exit 0; playwright summary line reads '1 passed (2.6s)' — UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload passed; default Library verified rendering 19 rows with count '19 documents' through the filter-aware list path
      - Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/step36.png`

## 3. Completion

- must observe: the deep-research chip narrows the library to `1 document` titled `E2E Document 2 (deep-research)`
- must observe: the combined chip chain counts read `50 of 104 documents`, `50 of 68 documents`, `35 documents`, `20 documents`, `7 documents`
- must observe: everything clears in exactly 1 interaction to `http://127.0.0.1:8788/library` with `50 of 200 documents`
- must observe: the device refuses an unknown filter key by name (`Unrecognized key`)
- must observe: both sprint-09 locked flows re-pass with `1 passed`
- must observe: the full-seed hold reports `documents=19 document_assets=6` and the default Library renders 19 rows
- must NOT observe: a public document leaked into the Unshared list (`"isPublic":true`)
- must NOT observe: the text `undefined` in any listed row
- must NOT observe: a zero-state clear that keeps `q=latency` or leaves any chip pressed
- Verdict: **PASS**
- Observed: ALL must_observes seen live: deep-research chip -> '1 document' / 'E2E Document 2 (deep-research)' (S16); chain counts '50 of 104 documents' -> '50 of 68 documents' -> '35 documents' -> '20 documents' -> '7 documents' (S17-S19); clear in exactly 1 interaction to http://127.0.0.1:8788/library with '50 of 200 documents' (S20, S30 interactions:1); device refuses unknown key 'Unrecognized key: "shareState" at filters' with isError:true (S9); both sprint-09 locked flows '1 passed' (S33, S34); full-seed hold 'documents=19 document_assets=6' and default Library renders 19 rows '19 documents' (S35, S36). NONE of the must_not_observes seen: exactly one line '"totalCount":174' with no isPublic:true leak (S7); 0 rows with 'undefined' text (S19, S28); zero-state clear left no chip and no query (S22, S31). No would_fail_if RED behavior observed.
- Screenshot: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-evidence/20260918T064212Z/completion.png`

## 4. Replay by hand

A person can repeat this run without the agent. Pre-steps are one-time setup; steps are the drive.

### Pre-steps (one-time setup)

1. Run `pnpm e2e:web --no-playwright --hold` in `/Users/justinrich/Projects/holocron` — expected: `http://127.0.0.1:8788` answers in the browser
2. Run `pnpm e2e:web --no-playwright --hold` in `/Users/justinrich/Projects/holocron` — expected: `http://127.0.0.1:14112/health` answers in the browser
3. Run `fleet-start` in `/Users/justinrich/Projects/holocron` — expected: `http://127.0.0.1:4545/v1/models` answers in the browser
4. In the app: established for real by step S3 (E2E_SEED_MODE=search hold re-run from scratch) — expected: 200-document search world in private db holocron_test_s10_gate
5. In the app: performed by step S15 on the real /sign-in page — expected: operator account operator@holocron.local / holocron-e2e-operator

### Steps

- [ ] 1. Wait for `` — exit code 0; a JSON body listing at least one model whose id contains `embed`
- [ ] 2. Wait for `` — the last line printed is `holocron_test_s10_gate`; three `<name> exists` lines come first
- [ ] 3. Wait for `` — e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6); e2e-web: services ready — origin http://127.0.0.1:14112; worker http://127.0.0.1:8788; e2e-web: holding
- [ ] 4. Wait for `` — exactly `104|68|35|26|174|1`
- [ ] 5. Wait for `` — exactly `deep,quick,web|archived,draft,published`
- [ ] 6. Wait for `` — "totalCount":1
- [ ] 7. Wait for `` — exactly one line, `"totalCount":174`
- [ ] 8. Wait for `` — exactly one line, `"totalResults":7`
- [ ] 9. Wait for `` — exactly two lines, `"isError":true` and then `Unrecognized key: \"shareState\" at filters`
- [ ] 10. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
- [ ] 11. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
- [ ] 12. Wait for `` — exit code 0; the summary line `Test Files  1 passed (1)`
- [ ] 13. Wait for `` — exit code 0; a summary line reading `0 fail`
- [ ] 14. Wait for `` — exit code 0; a summary line reading `0 fail`
- [ ] 15. Open `http://127.0.0.1:8788/sign-in` — the count beside the search box reads `50 of 200 documents`; 50 rows are listed; four groups in this order: Category, Research type, Status, Share state; the Category group includes a `deep-research` chip, and its chips wrap onto more than one line inside the chip bar; the page has no horizontal scrollbar
- [ ] 16. Click `text=deep-research` on `/library` — the address bar reads `http://127.0.0.1:8788/library?category=deep-research`; the count reads `1 document`; exactly one row is listed, titled `E2E Document 2 (deep-research)`
- [ ] 17. Click `text=research` on `/library` — `50 of 104 documents` at URL `http://127.0.0.1:8788/library?category=research`; `50 of 68 documents` at URL `…?category=research&type=deep`; `35 documents` at URL `…?category=research&type=deep&status=published`; 35 rows listed at the end
- [ ] 18. Enter `latency` into `css=input[type=search]` on `/library` — the address bar reads `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`; the `research`, `deep`, and `Published` chips are still pressed; the count reads `20 documents`
- [ ] 19. Click `text=Shared` on `/library` — the address bar ends with `&q=latency&share=shared`; the count reads `7 documents`; 7 rows are listed; no row contains the text `undefined`
- [ ] 20. Click `text=Clear filters` on `/library` — the address bar reads exactly `http://127.0.0.1:8788/library`; the search box is empty, no chip is pressed in any group, the count reads `50 of 200 documents`; 50 rows are listed
- [ ] 21. Open `http://127.0.0.1:8788/library?category=deep-research&share=unshared` — the `deep-research` and `Unshared` chips are pressed; the count reads `0 documents`; no rows are listed; the results panel shows the heading `No matches`; the line `Nothing matches these filters.`; a `Clear filters` button
- [ ] 22. Click `text=Clear filters` on `/library` — the address bar reads exactly `http://127.0.0.1:8788/library`; no chip is pressed in any group, the count reads `50 of 200 documents`; 50 rows are listed
- [ ] 23. Wait for `` — exit code 0; the summary line reads `1 passed`
- [ ] 24. Wait for `` — Expected: `1`.
- [ ] 25. Wait for `` — Expected: `1`.
- [ ] 26. Wait for `` — Expected: `1`.
- [ ] 27. Wait for `` — Expected: `1`.
- [ ] 28. Wait for `` — Expected: `1`.
- [ ] 29. Wait for `` — exit code 0; the summary line reads `1 passed`
- [ ] 30. Wait for `` — Expected: `1`.
- [ ] 31. Wait for `` — Expected: `1`.
- [ ] 32. Wait for `` — Expected: `present`.
- [ ] 33. Wait for `` — exit code 0; the summary line reads `1 passed`
- [ ] 34. Wait for `` — exit code 0; the summary line reads `1 passed`
- [ ] 35. Wait for `` — e2e-web: exit 130 — received SIGINT while holding; e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6); e2e-web: services ready; e2e-web: holding
- [ ] 36. Wait for `` — exit code 0; the summary line reads `1 passed`; The default Library still renders its 19 rows through the filter-aware list path
- [ ] 37. Confirm the end state — the deep-research chip narrows the library to `1 document` titled `E2E Document 2 (deep-research)`; the combined chip chain counts read `50 of 104 documents`, `50 of 68 documents`, `35 documents`, `20 documents`, `7 documents`; everything clears in exactly 1 interaction to `http://127.0.0.1:8788/library` with `50 of 200 documents`; the device refuses an unknown filter key by name (`Unrecognized key`); both sprint-09 locked flows re-pass with `1 passed`; the full-seed hold reports `documents=19 document_assets=6` and the default Library renders 19 rows; not: a public document leaked into the Unshared list (`"isPublic":true`); the text `undefined` in any listed row; a zero-state clear that keeps `q=latency` or leaves any chip pressed

## 5. Evidence index

Source: /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md

- `brief.md` (30095 bytes)
- `plan.json` (83193 bytes)
- `plan.md` (9054 bytes)
- `preflight.json` (1293 bytes)
- `run.json` (28131 bytes)
- `run.jsonl` (19708 bytes)
- `run.jsonl.prior-false-fail.bak` (5908 bytes)
- `stack.json` (782 bytes)
- `verdict.json` (492 bytes)

## 6. Failed steps

- none
