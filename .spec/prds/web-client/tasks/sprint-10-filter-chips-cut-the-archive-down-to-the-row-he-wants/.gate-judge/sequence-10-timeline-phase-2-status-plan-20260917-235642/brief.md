# verify-feature brief — ---
sequence: 10
timeline: Phase 2
status: planned
planned_from_roadmap_sha: 787

- Project root: `/Users/justinrich/Projects/holocron`
- Run dir: `/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/.gate-judge/sequence-10-timeline-phase-2-status-plan-20260917-235642`
- Input: task_file (/Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md; no acceptance-criteria section; whole file used)
- Flags: review=False go=False shared=False budget=40

## Description

---
sequence: 10
timeline: Phase 2
status: planned
planned_from_roadmap_sha: 78702d5be69c7575dd71ef43a1ccb46496f83b7d7d9bc8e6d65436ad1d9f06f3
planned_from_source_sha: 80c075ea2fb05761983747106eee59185b507e8f
planned_at: 2026-09-17T03:07:00Z
---

# Sprint 10: Filter chips cut the archive down to the row he wants

**Status:** in_progress

**Proposed by:** `mcp-planner` (consolidation base: seam validation, rulings on search legs and world, LIB10-003) · `mastra-planner` (device predicates + facet world: PLAT10-001, LIB10-001, LIB10-002) · `nextjs-planner` (/library wiring + gate lanes: LIB10-005, LIB10-006, LIB10-007) · `trpc-planner` (BFF seam: LIB10-004) · `frontend-designer` (count and empty-state copy, chip wrap, zero-state steps) — promoted from provisional by `/kb-sprint-tasks-plan` (all five lenses DELIVERED; 2 fusion rounds; proposals + rulings at `.tmp/kb-sprint-tasks-plan/sprint-10-…/proposals/`), authored against the codebase as it is now.

## Human Testing Gate

**Gate:** An operator applying the deep-research category chip narrows the Library from 17 rows to exactly the set Postgres reports for that category, a non-zero count.
**Entrypoint:** The operator web app at `/library`, clicking a filter chip, signed in with the device awake.
**Before (re-validated at promotion, observed 2026-09-16, all five lenses concur the gate is RED):** Observed 2026-09-16 at HEAD 80c075ea2 and re-proven live by mcp-planner through the real gateway (handleMcpRequest behind the MCP SDK 1.30.0 Streamable HTTP client) on sprint 09's private search database holocron_test_s09_lib09_002 (read-only). The roadmap's wording is stale: documents.list (sprint 07) and documents.search with a filters object (sprint 09) both exist. Its conclusion still holds: pressing a chip changes the URL, not what is queried. (1) DEVICE, live: hybrid_search {scope:'documents', filters:{isPublic:false}} returned 20 rows, all of them public. filters {researchType:'deep'} returned 20 rows in a world with no research types. filters {tag:'x'} succeeded. list_documents {limit:50, filters:{category:'digest'}} returned the unfiltered 50-row page with no error. The cause: the SDK hands the handler the Zod-parsed object (node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js:125,174-180; packages/platform/src/mcp/gateway.ts:17-29). hybridSearchFiltersSchema is a non-strict {category, status} (packages/platform/src/tools/schemas/search.ts:35-38), and listDocumentsInputSchema is {limit, cursor} (packages/platform/src/tools/schemas/documents.ts:73-76). list_documents runs SELECT … ORDER BY created_at DESC, id DESC LIMIT n+1 with no WHERE, no count, no category or research_type, and nextCursor null (packages/platform/src/mcp/executor.ts:1686-1695). rrfHybridDocumentSearch cuts both candidate legs to LIMIT candidateLimit before applying category/status (packages/platform/src/search/rrf.ts:305,325,364-365), and its totalResults is the number of rows returned (rrf.ts:394). (2) BFF: documents.list takes {limit, cursor} only (packages/web/server/trpc/routers/documents.ts:27-39), and fetchDocumentList forwards only those (packages/web/server/device/mcp.ts:328-334). Any device isError becomes BAD_GATEWAY (mcp.ts:340,403). (3) UI: /library reads only q (packages/web/app/(app)/library/page.tsx:50-53) and prefetches the constant {limit: 50} (packages/web/lib/trpc/client.ts:22). Chips write category/type/status/share into the URL (packages/web/components/screens/LibraryScreen.tsx:36,75-80). Chip options come from the 50 loaded rows and cover only Status and Share state (packages/web/components/library/LibraryData.tsx:54-83), and the search island passes facets=[] (LibraryData.tsx:174). The count renders only while q is set (LibraryScreen.tsx:112-114). Clear filters keeps q (LibraryScreen.tsx:82-86). (4) WORLD, measured read-only: 200 documents, all 200 public, 19 categories (research 104, digest 43, transcript 36), 1 status, and 0 research types. Category deep-research is document 2 only, titled 'E2E Document 2 (deep-research)'. 48 of the 220 passages, in 39 documents, match 'latency'. The gate is RED: /library has no Category chip to click, and /library?category=deep-research renders the same unfiltered rows with no count.
**Demonstrates:** UC-LIB-02

## Human Test Deliverable

**Test Steps:** *(36 — each runnable by a stranger verbatim)*

<!-- TESTING-GATE-START -->
- [ ] 1. Run `fleet-start`, then run `curl -fsS http://127.0.0.1:4545/v1/models` and read the output. Expected: exit code 0 and a JSON body listing at least one model whose id contains `embed`.   `exercises: PLAT10-001, LIB10-002`
- [ ] 2. Open two terminals. In BOTH, run `cd /Users/justinrich/Projects/holocron && unset HOLO_KEY_WEB HOLO_KEY_MCP && export DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1`. Then, in terminal 2, run `for db in holocron_test_s10_gate holocron_test_s10_list holocron_test_s10_hybrid; do createdb -h 127.0.0.1 -p 5432 "$db" 2>/dev/null || echo "$db exists"; done; psql "$DATABASE_URL" -Atc 'select current_database()'`. Expected: the last line printed is `holocron_test_s10_gate`. On a re-run, three `<name> exists` lines come first. Every database is private; none is the shared holocron_nonprod.   `exercises: PLAT10-001`
- [ ] 3. In terminal 1, run `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` and wait. The fleet embedding pass takes a few minutes. Expected, in order: a line `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`; a line starting `e2e-web: services ready — origin http://127.0.0.1:14112` that also names `worker http://127.0.0.1:8788`; and a line starting `e2e-web: holding`. The process keeps running.   `exercises: PLAT10-001`
- [ ] 4. In terminal 2, run `psql "$DATABASE_URL" -Atc "select count(*) filter (where category='research'), count(*) filter (where category='research' and research_type='deep'), count(*) filter (where category='research' and research_type='deep' and status='published'), count(*) filter (where is_public), count(*) filter (where not is_public), count(*) filter (where category='deep-research') from documents"`. Expected: exactly `104|68|35|26|174|1`.   `exercises: PLAT10-001`
- [ ] 5. In terminal 2, run `psql "$DATABASE_URL" -Atc "select string_agg(distinct research_type, ',' order by research_type), string_agg(distinct status, ',' order by status) from documents"`. Expected: exactly `deep,quick,web|archived,draft,published`.   `exercises: PLAT10-001`
- [ ] 6. In terminal 2, run `curl -sS -X POST http://127.0.0.1:14112/mcp -H 'Authorization: Bearer e2e-web-bff-key' -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_documents","arguments":{"limit":50,"filters":{"category":"deep-research"}}}}' | grep -o '"totalCount":[0-9]*' | head -1`. Expected: `"totalCount":1`, the device's own filtered count, which matches the last column of step 4. Today the command prints nothing.   `exercises: LIB10-001, PLAT10-001`
- [ ] 7. In terminal 2, run `curl -sS -X POST http://127.0.0.1:14112/mcp -H 'Authorization: Bearer e2e-web-bff-key' -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_documents","arguments":{"limit":50,"filters":{"isPublic":false}}}}' | grep -o '"totalCount":[0-9]*\|"isPublic":true' | sort -u`. Expected: exactly one line, `"totalCount":174`. A `"isPublic":true` line would mean a public document leaked into the Unshared list.   `exercises: LIB10-001, PLAT10-001`
- [ ] 8. In terminal 2, run `curl -sS -X POST http://127.0.0.1:14112/mcp -H 'Authorization: Bearer e2e-web-bff-key' -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"hybrid_search","arguments":{"query":"latency","limit":20,"scope":"documents","filters":{"category":"research","researchType":"deep","status":"published","isPublic":true}}}}' | grep -o '"totalResults":[0-9]*\|"isPublic":false' | sort -u`. Expected: exactly one line, `"totalResults":7`. Today the device silently drops researchType and isPublic, so the command prints both `"isPublic":false` and `"totalResults":20`.   `exercises: LIB10-002, PLAT10-001`
- [ ] 9. In terminal 2, run `curl -sS -X POST http://127.0.0.1:14112/mcp -H 'Authorization: Bearer e2e-web-bff-key' -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"hybrid_search","arguments":{"query":"latency","limit":20,"scope":"documents","filters":{"shareState":"shared"}}}}' | grep -oE '"isError":true|Unrecognized key: [^ ]*shareState[^ ]* at filters' | sort -u`. Expected: exactly two lines, `"isError":true` and then `Unrecognized key: \"shareState\" at filters`. The device refuses the unknown filter key by name. Today it drops the key silently and the command prints nothing.   `exercises: LIB10-002`
- [ ] 10. In terminal 2, run `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` and read the vitest summary. Expected: exit code 0 and the summary line `Test Files  1 passed (1)`.   `exercises: LIB10-001`
- [ ] 11. In terminal 2, run `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` and read the vitest summary. Expected: exit code 0 and the summary line `Test Files  1 passed (1)`.   `exercises: LIB10-002`
- [ ] 12. In terminal 2, re-run sprint 09's device lane against the changed search code, in its own invocation: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/rrf-search-documents.test.ts`. Expected: exit code 0 and the summary line `Test Files  1 passed (1)`.   `exercises: LIB10-002`
- [ ] 13. In terminal 2, run `E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key E2E_HOLO_KEY_MCP=e2e-revoke-mcp-key FLEET_URL=http://127.0.0.1:4545 bun test packages/web/e2e/sprint-10/mcp-010-surface-contract.test.mjs` and read bun's summary. Expected: exit code 0 and a summary line reading `0 fail`.   `exercises: LIB10-003, LIB10-001, LIB10-002`
- [ ] 14. In terminal 2, run `bun test packages/web/e2e/sprint-10/bff-010-filters.test.mjs` and read bun's summary. The lane boots its own private stack. Expected: exit code 0 and a summary line reading `0 fail`.   `exercises: LIB10-004, PLAT10-001`
- [ ] 15. In Chrome, open http://127.0.0.1:8788/sign-in, sign in with email `operator@holocron.local` and password `holocron-e2e-operator`, then open http://127.0.0.1:8788/library. Expected: the count beside the search box reads `50 of 200 documents`; 50 rows are listed; the chip bar shows four groups in this order: Category, Research type, Status, Share state; the Category group includes a `deep-research` chip, and its chips wrap onto more than one line inside the chip bar; the page has no horizontal scrollbar.   `exercises: LIB10-005, LIB10-004, LIB10-001, PLAT10-001`
- [ ] 16. On that page, click the `deep-research` chip in the Category group once. Expected: the address bar reads `http://127.0.0.1:8788/library?category=deep-research`, the count reads `1 document`, and exactly one row is listed, titled `E2E Document 2 (deep-research)`. This is the single row that the last column of step 4 counted in Postgres.   `exercises: LIB10-005, LIB10-004, LIB10-001, PLAT10-001`
- [ ] 17. Click `research` in the Category group; it replaces deep-research. Then click `deep` in the Research type group, then `Published` in the Status group, reading the count after each click. Expected: `50 of 104 documents` at URL `http://127.0.0.1:8788/library?category=research`, then `50 of 68 documents` at URL `…?category=research&type=deep`, then `35 documents` at URL `…?category=research&type=deep&status=published`, with 35 rows listed at the end. The three counts match the first three columns of step 4.   `exercises: LIB10-005, LIB10-004, LIB10-001, PLAT10-001`
- [ ] 18. Click the search box, type `latency`, and press Enter. Expected: the address bar reads `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`, the `research`, `deep`, and `Published` chips are still pressed, and the count reads `20 documents`.   `exercises: LIB10-005, LIB10-004, LIB10-002, PLAT10-001`
- [ ] 19. Click `Shared` in the Share state group. Expected: the address bar ends with `&q=latency&share=shared`, the count reads `7 documents`, 7 rows are listed, and no row contains the text `undefined`.   `exercises: LIB10-005, LIB10-004, LIB10-002, PLAT10-001`
- [ ] 20. Click `Clear filters` exactly once. Expected: the address bar reads exactly `http://127.0.0.1:8788/library`, the search box is empty, no chip is pressed in any group, the count reads `50 of 200 documents`, and 50 rows are listed.   `exercises: LIB10-005, LIB10-004, LIB10-001`
- [ ] 21. In the address bar, open `http://127.0.0.1:8788/library?category=deep-research&share=unshared`. Expected: the `deep-research` and `Unshared` chips are pressed; the count reads `0 documents`; no rows are listed; the results panel shows the heading `No matches`, the line `Nothing matches these filters.`, and a `Clear filters` button. This empty result is correct because document 2, the only deep-research row, is public.   `exercises: LIB10-005, LIB10-004, LIB10-001`
- [ ] 22. Click the `Clear filters` button inside the `No matches` panel exactly once. Expected: the address bar reads exactly `http://127.0.0.1:8788/library`, no chip is pressed in any group, the count reads `50 of 200 documents`, and 50 rows are listed.   `exercises: LIB10-005`
- [ ] 23. In terminal 2, run `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` and read Playwright's summary line. Expected: exit code 0 and the summary line reads `1 passed`.   `exercises: LIB10-006, LIB10-005, LIB10-004, LIB10-002, LIB10-001, PLAT10-001`
- [ ] 24. Run `grep -cF '"gate_chip": "category=deep-research", "archive_count": 200, "rendered_count": 1, "postgres_count": 1, "set_equal": true' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json` and read the count. Expected: `1`.   `exercises: LIB10-006, LIB10-001`
- [ ] 25. Run `grep -cF '"chip_counts": [104, 68, 35], "postgres_counts": [104, 68, 35], "row_violations": 0' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json` and read the count. Expected: `1`.   `exercises: LIB10-006, LIB10-001, PLAT10-001`
- [ ] 26. Run `grep -cF '"query": "latency", "count_before_query": 35, "count_after_query": 20, "direct_parity_mismatches": 0, "lexical_rows_ranked_first": 6, "row_violations": 0' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json` and read the count. Expected: `1`.   `exercises: LIB10-006, LIB10-002, PLAT10-001`
- [ ] 27. Run `grep -cF '"shared_count": 7, "shared_postgres_count": 7, "shared_set_equal": true, "shared_direct_parity_mismatches": 0' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json` and read the count. Expected: `1`.   `exercises: LIB10-006, LIB10-002, PLAT10-001`
- [ ] 28. Run `grep -cF '"shared_only_count": 26, "unshared_only_count": 174, "unshared_rendered_all_private": true, "rows_with_undefined_text": 0' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json` and read the count. Expected: `1`.   `exercises: LIB10-006, LIB10-005, LIB10-001`
- [ ] 29. In terminal 2, run `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` and read Playwright's summary line. Expected: exit code 0 and the summary line reads `1 passed`.   `exercises: LIB10-007, LIB10-005, LIB10-004`
- [ ] 30. Run `grep -cF '"chips_pressed_before": 4, "rows_before": 7, "interactions": 1, "chips_pressed_after": 0, "query_chars_after": 0, "count_after": 200, "rows_after": 50, "url_after": "/library"' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.json` and read the count. Expected: `1`.   `exercises: LIB10-007, LIB10-005`
- [ ] 31. Run `grep -cF '"zero_state_line": "Nothing matches these filters.", "zero_state_count": 0, "zero_state_interactions": 1, "url_after_zero_clear": "/library"' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.json` and read the count. Expected: `1`.   `exercises: LIB10-007, LIB10-005`
- [ ] 32. Run `test -s /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.png && echo present`. Expected: `present`. This is the scenario's required screenshot evidence.   `exercises: LIB10-007`
- [ ] 33. In terminal 2, re-run sprint 09's first locked flow on this sprint's changed world and search code: `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`. Expected: exit code 0 and the summary line reads `1 passed`. Passing confirms that the five-query parity and the per-search /mcp POST window (cap 12) still hold with facets on the search answer.   `exercises: LIB10-002, LIB10-004, LIB10-005, PLAT10-001`
- [ ] 34. In terminal 2, run `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/exact-phrase-rank-one.spec.ts --project=chromium --grep "UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first"`. Expected: exit code 0 and the summary line reads `1 passed`.   `exercises: LIB10-002, LIB10-004, LIB10-005, PLAT10-001`
- [ ] 35. Press Ctrl-C in terminal 1 and wait for the line `e2e-web: exit 130 — received SIGINT while holding`. Then, in terminal 1, with DATABASE_URL and HOLO_DANGEROUS_ALLOW_PROD_DB still exported, run `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold`. Expected: a line `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)`, then a line starting `e2e-web: services ready`, then a line starting `e2e-web: holding`. The default world is unchanged by this sprint.   `exercises: PLAT10-001, LIB10-001`
- [ ] 36. In terminal 2, run `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` and read Playwright's summary line. Then press Ctrl-C in terminal 1. Expected: exit code 0 and the summary line reads `1 passed`. The default Library still renders its 19 rows through the filter-aware list path.   `exercises: LIB10-001, LIB10-004, LIB10-005`
<!-- TESTING-GATE-END -->

## Tasks

| ID | Title | Agent | Type | Points | Wave | Status |
|----|-------|-------|------|--------|------|--------|
| PLAT10-001 | Search-corpus e2e world gains a deterministic facet overlay: research types, three statuses, and 7 authored public documents inside the chip chain | mastra-implementer | INFRA | 3 | A | ⬜ Pending |
| LIB10-001 | Device list_documents accepts strict nested chip filters as SQL predicates and returns a filtered totalCount, each row's category and researchType, and archive-wide facets | mastra-implementer | INFRA | 5 | A | ⬜ Pending |
| LIB10-002 | Device hybrid_search scope:'documents' applies researchType and isPublic, refuses unknown filter keys, pre-filters both candidate legs, keeps totalResults as the returned-row count, and carries the facets | mastra-implementer | INFRA | 5 | B | ⬜ Pending |
| LIB10-003 | MCP surface contract lane: the changed list_documents and hybrid_search stay correct for every non-web consumer (tools/list-validating clients, the packages/mcp stdio server, the chat aliases, and the soak-fence oracle) | mcp-implementer | INFRA | 3 | C | ⬜ Pending |
| LIB10-004 | BFF documents.list forwards strict chip filters and returns totalCount and facets; documents.search returns facets; both reject unknown filter keys before any device hop | trpc-implementer | INFRA | 5 | C | ⬜ Pending |
| LIB10-005 | Wire /library chips to server-side filters: URL chip params become documents.list/search filters, server facets render all four single-select chip groups, a shown-of-total count renders in every online state, and Clear filters drops every chip and the query in one action | nextjs-implementer | INFRA | 5 | D | ⬜ Pending |
| LIB10-006 | Sprint-10 gate lane, flow 1: chips narrow the 200-document archive (deep-research gate leg, 104 → 68 → 35), combine with `latency` (20), and Shared equals Postgres (7), with gated collection, the surface-policy amendment, and a sealed RED proof | nextjs-implementer | FEATURE | 8 | E | ⬜ Pending |
| LIB10-007 | Sprint-10 gate lane, flow 2: four chips plus `latency` clear in exactly one click to the bare /library URL with `50 of 200 documents` restored, with screenshot evidence and a sealed RED proof | nextjs-implementer | FEATURE | 3 | F | ⬜ Pending |

**Waves:** A(2: PLAT10-001 ∥ LIB10-001) → B(1: LIB10-002) → C(2: LIB10-003 ∥ LIB10-004) → D(1: LIB10-005) → E(1: LIB10-006) → F(1: LIB10-007) — 8 tasks · 37 points · 0 dark

## Source Coverage

`05-uc-lib` (UC-LIB-02) · `10-technical-requirements/04-api-design` · `10-technical-requirements/09-capability-chains` (CAP-BFF-04) · `10-technical-requirements/10-routing` · `10-technical-requirements/07-ui-infrastructure` · `11-e2e-testing-criteria` (T-LIB-005..T-LIB-008)

## Capability Coverage

- **CAP-BFF-04**: filters combine with the query, server-side

## Blocks

- Blocks: — · Dependent on: Sprint 09

## Deferred (declared deviations — never silent)

1. `from 17 rows` is drift. The default world renders 19 rows, and the gate runs in the 200-document world, showing `50 of 200 documents` over a 50-row page. The deep-research category chip is honored verbatim and narrows to exactly Postgres's non-zero set of 1, document 2 (sprint-09 'document 7' precedent).
2. Scenario literals are rebound: infrastructure → research, the deep-research research type → deep, complete → published, 4 categories → 19, and 7 public world-wide → 26, with 7 on the combined view.
3. The start state is `seed:e2e --reset --search-corpus` via E2E_SEED_MODE=search.
4. 'Every row satisfies the query' means equality with the device's hybrid answer plus lexical-first ranking; the vector leg has no floor.
5. Search counts are page-sized (`20 documents`, `7 documents`), which is sprint 09's contract.
6. The list cursor stays null, so 'the full archive' is the count text.
7. This sprint changes the search world that sprint 09 sealed its evidence on; steps 33-34 re-prove both UC-LIB-01 flows on it.

**DEPLOY ORDER:** the device (mini) first, then the web worker. The BFF requires totalCount and facets, fails closed with BAD_GATEWAY against an old device, and never fabricates a count.

**LATENT EDGES, flagged and not fixed:** a NULL-category document in a search answer still fails the BFF search mapper (no known rows); the platform package imports the MCP SDK without declaring it; knowledge_base_stats still cannot report counts per category; the packages/mcp stdio server does not forward filters.

## Task Detail Files

Generated by /kb-sprint-tasks-plan on 2026-09-17T04:06:19Z

- TASK-PLAT10-001.md
- TASK-LIB10-001.md
- TASK-LIB10-002.md
- TASK-LIB10-003.md
- TASK-LIB10-004.md
- TASK-LIB10-005.md
- TASK-LIB10-006.md
- TASK-LIB10-007.md

## Automated Functional Coverage

| Flow ID | Kind | Gate step(s) | Owner task/AC | Test file/function | Replay |
|---|---|---|---|---|---|
| UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query | core | 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 23, 24, 25, 26, 27, 28, 33, 34 | LIB10-006/AC-1 | packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts :: UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query | task |
| UC-LIB-02/everything-clears-in-one-action | core | 1, 2, 3, 15, 20, 21, 22, 29, 30, 31, 32, 35, 36 | LIB10-007/AC-1 | packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts :: UC-LIB-02/everything-clears-in-one-action | task |

Projection only — `human-flows.json` and each task file's REQUIREMENT-CONTRACT v1 block are authoritative; flow closure verified (`flow_coverage_check --task-plan`: 2/2 task flows owned, 0 findings) before this table was written. Deferred journey: `journeys/j-audit-and-revoke` (outstanding UC-SHARE-02, UC-SHARE-03).

## Stack (stack.json)

- platform: **react-native** · framework: react-native · router: none
- e2e frameworks present: maestro
- package manager: pnpm · dev command: `pnpm run dev`
- base URL: `None` (source: n/a:react-native)
- AGENTS.md required platforms: none declared
- harness constitution: .spec/prds/fulcrum/09-technical-requirements/09-e2e-testing.md — READ IT: it names the auth, reset, seed mechanisms

## Driver — pick the first candidate whose tools YOU have in this session

- `metro-mcp` — needs the mcp__metro__* tools and a running Metro bundler
- `maestro` — needs the maestro CLI and a booted simulator

Write the choice into `plan.json` → `surface.driver`. The scripts cannot see your tool list.

## Blind run — no source recon was performed

`--blind` skipped the code inventory deliberately. This run judges the product the way a
stranger does: from the document above and the running app. WHY: an agent that has read
the implementation can talk itself into accepting a screen that contradicts the promise,
which is the exact failure this mode exists to catch.

- Find every control by looking at the running app, not by reading code.
- Mark each selector `"inferred": true` with a fallback; `plan-check.py` accepts that.
- Do NOT open tests, specs, task files, or a flow lock. They carry the claim under test,
  and reading them is how a wrong assertion gets confirmed instead of caught.
- Quote each expected value in `expect.observe` exactly as the document above words it.
  A paraphrase is rejected before the drive starts.

## Plan-authoring checklist (the WHY for each is in references/plan-authoring.md)

1. Goal — one falsifiable sentence naming the seeded values
2. App running — where and how (dev command, base URL, readiness)
3. Feature flags — which gate this path, required state, how to set, source
4. Data state — records that must exist with named values, seeded via a real entrypoint
5. Auth — who is signed in and how (storage state / login steps / live session)
6. Environment — disposable or shared (destructive steps only in disposable)
7. Views and actions — routes confirmed in code; one action per step with realistic input
8. Selectors — testid > role+name > label > text > css; cite source or mark inferred + fallback
9. Per-step expectation — one concrete observable (literal/number); not_observe; blocking
10. Completion — must_observe / must_not_observe / would_fail_if
11. Budget — default 40 actions; raise with a reason
12. Reading order — brief, top ranked files (≤8), the feature's specs, the constitution

Next: write `plan.json` in this run dir (shape: `assets/plan.example.json`), then run `python3 scripts/plan-check.py <run-dir>`.
