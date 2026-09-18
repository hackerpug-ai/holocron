# LIB10-006 — Sprint-10 gate lane, flow 1: chips narrow the 200-document archive (deep-research gate leg, 104 → 68 → 35), combine with `latency` (20), and Shared equals Postgres (7), with gated collection, the surface-policy amendment, and a sealed RED proof

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: E
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 92483cdea7890c2736a9ffb61e977e7ca00f2d98
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

Write the flow that is the sprint's gate, in scenario order. Sign in through the real form, run the fail-closed world check, and open /library; assert `50 of 200 documents`. GATE LEG: press Category deep-research; assert count 1 and that the rendered id set equals SELECT id FROM documents WHERE category='deep-research'. CHAIN: press Category research (replace), then Research type deep, then Status Published. After each press, wait for the URL and the count, then assert 104, 68, and 35 against Postgres counts under the same predicates. Assert the rendered ids equal the Postgres prefix in created_at DESC, id DESC order, with full equality at 35. QUERY: type latency and press Enter. Assert the count becomes 20 (not 35). Call hybrid_search directly with byte-identical arguments {query:'latency', limit:20, scope:'documents', filters:{category:'research', researchType:'deep', status:'published'}} and compare ids and order (zero mismatches). Assert the first 6 rendered ids equal, as a set, the cell documents with a passage matching websearch_to_tsquery('english','latency'), and that every row passes the three predicates in Postgres. SHARED: press Shared; assert count 7, set equality with Postgres under the four predicates, and direct parity. From a fresh /library, press Shared alone (count 26, set equality with SELECT id WHERE is_public), then Unshared alone (count 174, every rendered row private in Postgres). Assert no row text contains `undefined`. Compose the five artifact lines exactly as gate steps 24-28 write them (colon-space, comma-space, one per line). Gate the lane in playwright.config.ts, amend the surface policy additively, run both checkers, capture RED on a base-SHA overlay with run_flow.py --expect red, and run the flow green twice through run_flow.py --flow.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST compare every rendered id set with Postgres, and on the two search legs with a direct hybrid_search call through mcpCallTool (throwOnError: true); any mismatch fails the spec.
- MUST: MUST read every count through readCount(page) with the formatCount round trip, never through raw HTML or a data attribute.
- NEVER: NEVER fabricate the world or the session: real-form sign-in only, no page.route, no addCookies or storageState cookies, no INSERT; Postgres is read with SELECT only.
- STRICTLY: STRICTLY the locked binding: the test title is the flow id, and the verify is the human-flows.json run_cmd byte-for-byte.
- STRICTLY: STRICTLY the five artifact records exactly as gate steps 24-28 grep them (colon-space, comma-space, one per line, composed by hand).

## SPECIFICATION

**Objective:** Deliver the sprint's gate lane for flow 1: one replayable, gated browser proof that the chips are server-side predicates that combine with a query, checked against Postgres and the direct device answer, with a sealed RED proof on the pre-sprint product.

**Success state:** The locked run_cmd exits 0 with `1 passed` twice through run_flow.py (artifact_fresh, surface_ok, coldboot_ok, and red_proof_ok all true); gate steps 24-28 each grep `1`; the default collection lists the spec 0 times and the gated one once; both checkers exit 0; the red.log sits at its locked path showing the missing Category chip group; and the sprint-09 flows stay green after the config edit.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **library_facet_world_held_stack** (cli): The 200-document search world with PLAT10-001's facet overlay, held for the gate lane on the private holocron_test_s10_gate database: category research 104 -> research+deep 68 -> research+deep+published 35 (6 documents with a `latency` passage, 7 public); 26 public / 174 private; category deep-research = 1 (document 2, public); research types deep/quick/web; statuses archived/draft/published; 19 categories
  - fleet: `fleet-start`, then `curl -fsS http://127.0.0.1:4545/v1/models` lists a model id containing `embed` (gate step 1)
  - database: `createdb -h 127.0.0.1 -p 5432 holocron_test_s10_gate` with `DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate` and `HOLO_DANGEROUS_ALLOW_PROD_DB=1` exported and HOLO_KEY_WEB/HOLO_KEY_MCP unset (gate step 2); never the shared holocron_nonprod
  - stack: `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=200 document_assets=6)`, `services ready`, and `holding` (gate step 3); harness Gate 6b bootstraps operator@holocron.local
  - psql proof: `104|68|35|26|174|1` and `deep,quick,web|archived,draft,published` (gate steps 4-5)
  - the world comes only from the real `holo.ts seed:e2e --reset --search-corpus` entrypoint; no spec ever writes to Postgres
- **signed_in_operator_browser** (ui_flow): A fresh Chromium context (0 cookies, 0 storage) signed in through the real /sign-in form on the held Worker
  - `operator@holocron.local` / `holocron-e2e-operator` (E2E_OPERATOR_EMAIL / E2E_OPERATOR_PASSWORD override) submitted through [data-testid="sign-in-form"]
  - the session cookie is minted by BetterAuth into real D1; no addCookies, no storageState cookies, no page.route
- **default_world_held_stack** (cli): The default 19-document world held on the same private database (every standing document public, research_type NULL, status published)
  - stack: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)` (gate step 35)
  - after using this fixture, re-hold library_facet_world_held_stack (gate steps 3-5) before any sprint-10 flow run
- **pre_sprint_base_overlay** (cli): The pre-sprint tree (the commit before LIB10-001 landed) with only this lane's files copied in, served on 127.0.0.1:8788 over the already-seeded holocron_test_s10_gate facet world
  - the orchestrator provisions a linked checkout at /tmp/s10-red-overlay on the sprint-start SHA recorded in the sprint run state (commit 1de3fb793 carries only planning files); the implementer never creates or retires it
  - in the overlay: `pnpm install --frozen-lockfile`, then copy in packages/web/e2e/sprint-10/library-world.ts, the flow spec(s), and packages/web/playwright.config.ts
  - from the overlay: `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold --no-seed` (the facet world was seeded by the landed PLAT10-001 seed, so the world check passes); apply the local D1 migrations once if the overlay Worker reports a missing auth table (LIB09-005 finding)
  - the overlay serves today's /library: no `Category` or `Research type` chip group, no count on the no-query page, and a Clear filters that keeps `q`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — FLOW 1 (core, PRIMARY): chips narrow the 200-document archive and combine with a query: the deep-research gate leg, the 104 -> 68 -> 35 chain, `latency` parity, Shared 7, and share-only 26/174

**GIVEN** library_facet_world_held_stack is held and signed_in_operator_browser opens /library  
**WHEN** the spec runs the locked flow in scenario order: open leg, gate leg, chain, query with direct hybrid_search parity, Shared on the combination, then Shared alone and Unshared alone from a fresh /library  
**THEN** every count equals Postgres; every rendered id set equals the Postgres set (the first 50 by created_at DESC, id DESC for 104 and 68); the query leg matches the direct answer with the 6 lexical documents first; and the artifact carries the five pinned records of gate steps 24-28

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Test file | `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` |
| Test function | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding, plus a direct hybrid_search tools/call from the test process through packages/web/scripts/lib/platform-mcp-call.mjs |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet + direct hybrid_search tools/call
- **negative control** — would fail if:
  - the chips are decorative (today's state): the page ignores the chip params and the same static 50-row page renders, so the count stays unchanged at `50 of 200 documents`
  - filtering happens in the client over a static loaded page, so 104 and 68 never appear and the rendered set differs from Postgres
  - the count is hardcoded or equals the rendered row length instead of the procedure's totalCount/totalResults
  - the device silently omits researchType or isPublic, so the query leg returns rows outside the cell and Shared returns private rows (the parity and Postgres checks fail)
  - the lane is stubbed: page.route interception, a mocked hybrid_search, or cookie injection makes both parity legs read the same fixture (banned by the governed surface policy)
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: sign in through [data-testid="sign-in-form"]
  - step: run the fail-closed world check against DATABASE_URL (200 documents, 26 public, 104/68/35, 7 with Shared, deep-research 1)
  - step: open /library and read readCount(page)
  - step: press `deep-research` in the `Category` group
  - must_observe: `"gate_chip": "category=deep-research", "archive_count": 200, "rendered_count": 1, "postgres_count": 1, "set_equal": true` (gate step 24)
  - must_observe: count text `1 document`
  - must_observe: the 1 rendered data-document-id equals `SELECT id FROM documents WHERE category = 'deep-research'`
  - must_observe: on the open page: 4 chip groups in the order `Category`, `Research type`, `Status`, `Share state`, and scrollWidth == clientWidth
  - must_not_observe: a rendered count of 50 after the press (chip ignored)
  - must_not_observe: an empty result list
  - must_not_observe: `1 of 1 documents`
- **case 2** — start `library_facet_world_held_stack` · actor: user
  - step: press `research`, then `deep`, then `Published`, waiting for the URL and the count after each press
  - must_observe: `"chip_counts": [104, 68, 35], "postgres_counts": [104, 68, 35], "row_violations": 0` (gate step 25)
  - must_observe: the 50 rendered ids at 104 and at 68 equal the first 50 Postgres ids by `ORDER BY created_at DESC, id DESC`
  - must_observe: the 35 rendered ids equal the full Postgres set
  - must_not_observe: a count unchanged after a press
  - must_not_observe: a row violating an applied chip
  - must_not_observe: an empty result list for a satisfiable chip
- **case 3** — start `library_facet_world_held_stack` · actor: user
  - step: type `latency` into [data-testid="library-search-input"] and press Enter
  - step: call hybrid_search directly with `{query: 'latency', limit: 20, scope: 'documents', filters: {category: 'research', researchType: 'deep', status: 'published'}}` through mcpCallTool (throwOnError: true)
  - must_observe: `"query": "latency", "count_before_query": 35, "count_after_query": 20, "direct_parity_mismatches": 0, "lexical_rows_ranked_first": 6, "row_violations": 0` (gate step 26)
  - must_observe: count text `20 documents`
  - must_observe: the first 6 rendered ids equal the 6 cell documents with a passage matching `websearch_to_tsquery('english','latency')`
  - must_not_observe: `35 documents` after the query (stale count)
  - must_not_observe: a rendered row outside the research/deep/published cell
  - must_not_observe: 0 direct rows (an empty answer for a satisfiable combination)
- **case 4** — start `library_facet_world_held_stack` · actor: user
  - step: press `Shared` with the three chips and `latency` applied, and repeat the direct call with `isPublic: true` added
  - step: open a fresh /library, press `Shared`, then press `Unshared`
  - must_observe: `"shared_count": 7, "shared_postgres_count": 7, "shared_set_equal": true, "shared_direct_parity_mismatches": 0` (gate step 27)
  - must_observe: `"shared_only_count": 26, "unshared_only_count": 174, "unshared_rendered_all_private": true, "rows_with_undefined_text": 0` (gate step 28)
  - must_observe: count text `7 documents`, then `26 documents`, then `50 of 174 documents`
  - must_not_observe: a private row under Shared
  - must_not_observe: a public row under Unshared
  - must_not_observe: `Public since undefined`
  - must_not_observe: an empty result list

</details>

### AC-2 — The lane fails closed, naming the remedy, when the held world is not the facet world

**GIVEN** default_world_held_stack (19 documents) is held on holocron_test_s10_gate instead of the facet world  
**WHEN** the locked run_cmd runs  
**THEN** the spec fails before any chip press with a message naming `E2E_SEED_MODE=search` and the observed `19` documents; re-holding library_facet_world_held_stack makes the same command pass

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Test file | `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` |
| Test function | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet
- **negative control** — would fail if:
  - the world check is removed or is a no-op, so the spec runs its chip legs against 19 documents
  - the check reads the archive size from the page instead of Postgres, so a static or hardcoded world passes it
  - the spec skips (test.skip) instead of failing when the world is wrong
- **evidence**: stdout (capture required: True)
- **case 1** — start `default_world_held_stack` · actor: cli_user
  - step: run the locked run_cmd
  - must_observe: exit code `1`
  - must_observe: failure text contains `E2E_SEED_MODE=search`
  - must_observe: failure text reports `19` observed documents where `200` are required
  - must_not_observe: `1 passed` on the 19-document world
  - must_not_observe: 0 tests run (a skip)
  - must_not_observe: a chip press recorded in the artifact
- **case 2** — start `library_facet_world_held_stack` · actor: cli_user
  - step: re-hold the facet world (gate steps 3-5)
  - step: run the same run_cmd
  - must_observe: exit code `0`
  - must_observe: summary line `1 passed`
  - must_not_observe: an empty artifact file
  - must_not_observe: `No tests found`

</details>

### AC-3 — The locked run_cmd collects exactly the one flow test, and default collections exclude this spec

**GIVEN** packages/web/playwright.config.ts lists both sprint-10 spec paths in the E2E_SEARCH_GATED testIgnore block, and library_facet_world_held_stack is held  
**WHEN** the spec is listed without E2E_SEARCH_GATED, then the locked run_cmd runs  
**THEN** without the variable the flow id is listed 0 times (`No tests found`); the locked run_cmd runs exactly 1 test and prints `1 passed`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Test file | `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` |
| Test function | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet
- **negative control** — would fail if:
  - the testIgnore entry is omitted, so a default `pnpm e2e:web` collects the spec and fails against the 19-document world
  - the gate variable is ignored (a static exclusion), so the locked run_cmd reports `No tests found`
  - the test title differs from the flow id, so the run_cmd's --grep selects 0 tests
  - the sprint-09, E2E_OUTAGE_GATED, or E2E_UNREACHABLE_GATED entries are removed while editing the block
- **evidence**: stdout (capture required: True)
- **case 1** — start `-` · actor: cli_user
  - step: run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' || true`
  - must_observe: grep count `0` for the flow id
  - must_observe: Playwright prints `No tests found`
  - must_not_observe: the flow id in a non-empty default listing
- **case 2** — start `library_facet_world_held_stack` · actor: cli_user
  - step: run the locked run_cmd
  - must_observe: Playwright prints `Running 1 test`
  - must_observe: summary line `1 passed`
  - must_not_observe: `No tests found` with the gate variable set
  - must_not_observe: 0 tests run
  - must_not_observe: `2 passed` (a broader selection)

</details>

### AC-4 — The locked run_cmd fails on the pre-sprint product for the named reason, then passes on the sprint product

**GIVEN** pre_sprint_base_overlay serves the pre-sprint /library on 127.0.0.1:8788 over the seeded facet world  
**WHEN** run_flow.py replays the locked run_cmd with --expect red, then the same run_cmd runs on the sprint tree  
**THEN** the pre-sprint run fails with `@@GATE-EXIT=1@@` and a named locator failure (the `Category` chip group or the `deep-research` chip is not found), sealed in the locked red.log; the sprint-tree run prints `1 passed`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Test file | `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` |
| Test function | `UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet
- **negative control** — would fail if:
  - the RED is captured with a missing spec or a different command, so it fails for a reason unrelated to the chips (run_flow's cmd_sha binding rejects it)
  - the RED is captured against a disconnected or stubbed stack (connection refused) instead of the real pre-sprint product
  - the red.log is hand-edited or static instead of produced by the runner
  - the assertions are hardcoded loosely enough that the pre-sprint tree passes
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `pre_sprint_base_overlay` · actor: cli_user
  - step: serve the pre-sprint tree on 8788 with `--no-seed`
  - step: run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query --expect red`, which executes the locked run_cmd
  - must_observe: run_flow exit code `0` (the expected failure happened)
  - must_observe: the red.log trailer `@@GATE-EXIT=1@@`
  - must_observe: a named locator failure in the red.log: the `Category` chip group or the `deep-research` chip is not found
  - must_not_observe: a red.log whose failure is a boot, connection, or world-check error
  - must_not_observe: `1 passed` against the pre-sprint tree
  - must_not_observe: an empty red.log
- **case 2** — start `library_facet_world_held_stack` · actor: cli_user
  - step: stop the overlay stack, re-hold the facet world from the main checkout (gate steps 3-5)
  - step: run the locked run_cmd
  - must_observe: exit code `0`
  - must_observe: summary line `1 passed`
  - must_not_observe: the red.log locator failure on the sprint tree
  - must_not_observe: 0 tests run

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The amended operator-shell surface policy governs chips-narrow-and-combine.spec.ts (exit 0), with require_product_target_any naming [data-testid="library-result-count"] and [data-testid="library-clear-filters"] beside the standing targets. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-2 | The coldboot policy governs chips-narrow-and-combine.spec.ts (exit 0); coldboot.json is not edited by this task. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-3 | Every count in the flow is read through library-world.ts readCount(page), whose formatCount round trip rejects `1 documents` and `35 of 35 documents`. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-4 | The artifact is valid JSON, flushed before the late assertions, and each of the five records of gate steps 24-28 occurs exactly once byte-for-byte. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-5 | operator-shell-surface.json changes only by the two product targets and a SPRINT-10 AMENDMENT note; earlier targets and banned_patterns are unchanged. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-6 | The E2E_OUTAGE_GATED, E2E_UNREACHABLE_GATED, and sprint-09 E2E_SEARCH_GATED entries keep their exact behavior after the edit. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --list 2>&1 \| grep -c 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' \|\| true` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md` :TESTING-GATE steps 1-5 and 15-28; declared deviations — the world, the literal counts, and the five artifact records this spec must write
- `.spec/scenarios/UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query.scenario.md` :whole file — the locked scenario: must_observe, must_not_observe, negative controls
- `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` :1-60, 157-180, 278-420, 540-600, 755-820 — PRIMARY PATTERN: gated header, flush and capture, preflight, psqlRows, fail-closed world check, real-form sign-in, direct parity via mcpCallTool
- `packages/web/scripts/lib/platform-mcp-call.mjs` :23-70, 121-180 — mcpCallTool and throwOnError (die() is process.exit)
- `packages/web/playwright.config.ts` :47-85 — the E2E_SEARCH_GATED testIgnore block the two sprint-10 paths join
- `.spec/e2e-policy/operator-shell-surface.json` :whole file — AMEND TARGET: require_product_target_any and the $comment amendment log
- `packages/web/e2e/sprint-07/operator-sign-in.spec.ts` :425-465 — flush the artifact before late assertions so a RED log carries the observed counts
- `packages/web/components/screens/LibraryScreen.tsx` :whole file after LIB10-005 — the product hooks: library-result-count, library-clear-filters, data-document-id, group aria-labels
- `~/Projects/brain/tools/gate-evidence/run_flow.py` :1-40 — --flow, --expect red, and how artifact freshness and the red proof are checked

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts (NEW)`
- `packages/web/e2e/sprint-10/library-world.ts (NEW)`
- `packages/web/playwright.config.ts (MODIFY)`
- `.spec/e2e-policy/operator-shell-surface.json (MODIFY - additive amendment only)`
- `.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json (NEW)`
- `.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.red.log (NEW)`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-09/** - the sprint-09 lane stays unmodified
- packages/web/components/** and packages/web/app/** - LIB10-005
- packages/web/server/** - LIB10-004
- scripts/lib/e2e-web/** - the harness is unchanged
- packages/platform/** - the device tasks own it

**SUPERSEDES:** `packages/web/playwright.config.ts (MODIFY: the E2E_SEARCH_GATED testIgnore block gains the two sprint-10 spec paths; the E2E_OUTAGE_GATED, E2E_UNREACHABLE_GATED, and sprint-09 entries are carried forward unchanged)`

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts, with its test title equal to the flow id so that --grep collects exactly one test.
  - packages/web/e2e/sprint-10/library-world.ts: real-form sign-in (data-testid sign-in-form); read-only psql helpers over DATABASE_URL; a fail-closed world check (200 documents, 26 public, chain 104/68/35, 7 with Shared added, deep-research 1), which otherwise throws naming `E2E_SEED_MODE=search` and the private database; chip locators by role (group name, then exact button name); readCount(page) takes the trimmed textContent of [data-testid="library-result-count"] and matches /^(\d+)(?: of (\d+))? documents?$/. It returns {shown, total}, where total is group 2 if present, otherwise group 1, and shown is group 1. It then asserts that the text EQUALS formatCount(shown, total) under the ruled copy rule (round trip). A non-matching text or a failed round trip fails the spec. The chain's row-order oracle still queries Postgres with the device's exact ordering (ORDER BY created_at DESC, id DESC on the uuid column, LIMIT 50) under the same predicates.; rendered id reading from data-document-id; and a direct hybrid_search helper over platform-mcp-call.mjs.
  - The artifact at the locked path, carrying five one-line records composed deliberately (not via JSON.stringify), exactly as in gate steps 24-28.
  - packages/web/playwright.config.ts: both sprint-10 spec paths join the existing E2E_SEARCH_GATED testIgnore block (same world class as sprint 09), so the default collection excludes them.
  - .spec/e2e-policy/operator-shell-surface.json: an additive SPRINT-10 AMENDMENT adding the product targets [data-testid="library-result-count"] and [data-testid="library-clear-filters"]. banned_patterns are untouched.
  - The RED proof, captured with `run_flow.py --flow UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query --expect red` on a base-SHA overlay (the sprint-start tree plus this lane's files only). It fails because no Category chip group or list count exists.
- consumes:
  - LIB10-005 product hooks
  - PLAT10-001 world
  - LIB10-002 direct device answer
  - packages/web/scripts/lib/platform-mcp-call.mjs mcpCallTool with throwOnError: true (its default die() is process.exit, fatal inside a test process)

**Boundary contracts:**

- Never fabricate the world or the session: no addCookies, storageState cookies, page.route, or INSERT (the policy's banned patterns). The database is read only with SELECT.
- The run_cmd is verbatim from human-flows.json, and the artifact and RED paths are the locked ones.
- A parity mismatch, a row violation, an unchanged count, or a missing lexical cell document FAILS the spec; nothing is logged and skipped.
- Rows are identified by data-document-id, never by title (documents 12 and 18 share a title).
- Both governed checkers exit 0: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed`, and coldboot_check.py with .spec/e2e-policy/coldboot.json.
- ADDED: the open leg also asserts gate step 15's layout: four groups in the order Category · Research type · Status · Share state, 19 Category chips including `deep-research`, and no horizontal overflow (documentElement.scrollWidth <= clientWidth) at the Desktop Chrome viewport.
- ADDED: expected counts are computed from Postgres at run time and then compared with the pinned world numbers; the artifact records observed values and is flushed before the late assertions, so a RED run still shows what it saw.
- ADDED: the RED run serves the base-SHA overlay with the harness `--no-seed` flag over the already-seeded holocron_test_s10_gate world, so it fails on the missing chip group rather than on the world check. The orchestrator provisions and retires the overlay checkout; this task never runs checkout-lifecycle git commands.
- ADDED: after any press, the spec waits for both the expected URL and the Postgres-derived count text before reading rows, so a stale render fails on a timeout instead of passing on old rows.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (steps 15-28 and the declared deviations)
- packages/web/e2e/sprint-09/hybrid-fragment.spec.ts (the gated, fail-closed lane with a direct parity leg this spec follows)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-LIB-005, T-LIB-006, T-LIB-007)
- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (gate steps 15-19 and 23-28: the literals this flow replays)
- packages/web/components/molecules/FilterChipBar.tsx:49-74 (each group is role="group" with aria-label; each chip is a toggle button with aria-pressed)
- packages/web/components/molecules/LibrarySearchBar.tsx:52-59,73-77 (the library-search-input and the count slot)
- packages/web/components/organisms/LibraryRow.tsx:63-73 (library-row root, where data-document-id lands)
- packages/web/e2e/sprint-09/exact-phrase-rank-one.spec.ts:35,249-257 (the 1440x900 viewport and real-form sign-in)
- packages/web/e2e/sprint-09/hybrid-fragment.spec.ts:515-530,585-596 (waiting on the q navigation, not a client POST; sign-in)

**Interaction notes:**

- ORDER (scenario order): sign in -> world check -> open /library (readCount gives shown 50, total 200; layout checks) -> gate leg -> chain -> query -> Shared on the combination -> fresh /library, Shared alone, then Unshared alone. LOCATORS: page.getByRole('group', {name: 'Category'}).getByRole('button', {name: 'deep-research', exact: true}); pressed state is aria-pressed="true"; rows are [data-testid="library-row"], read through data-document-id. WAITS: after each press, page.waitForURL(a predicate on the search string), then expect the count text to equal formatCount(min(50, pg), pg) on the list legs and formatCount(rows, rows) on the query leg. ORACLES: list legs compare with `SELECT id FROM documents WHERE <predicates> ORDER BY created_at DESC, id DESC LIMIT 50` plus a count(*); the query leg compares ids and order with the direct answer, checks each id's Postgres row against the three predicates, and compares the first 6 ids as a set with the lexical cell documents; Shared on the combination compares with the four-predicate set and with a second direct call that adds isPublic true; Unshared checks each rendered id with `SELECT is_public`. ARTIFACT: write `{\n  "flow": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",\n  <step-24 record>,\n  <step-25 record>,\n  <step-26 record>,\n  <step-27 record>,\n  <step-28 record>\n}` with each record interpolated from observed values, and flush it before the late assertions. TRAPS: (1) readCount must use textContent, which excludes React's <!-- --> comments; (2) `research` replaces `deep-research` because groups are single-select, so the chain URL is `?category=research` alone; (3) documents 12 and 18 share a title, so never match rows by title; (4) the vector leg has no relevance floor, so 'every row satisfies the query' means equality with the direct answer plus lexical-first ranking, not a text match on every row; (5) run the default-world guard only on a re-held stack, then re-hold the facet world before the green runs.
- Chip locators must be scoped AND exact: `page.getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'research', exact: true })`. Playwright's default name match is a case-insensitive substring, so `research` also matches `deep-research`, and `Shared` also matches `Unshared`; without exact:true those locators hit strict-mode violations or the wrong chip. The pressed state is read as toHaveAttribute('aria-pressed', 'true'), never from class names.
- Every chip press is a server re-render through router.replace. After each press, wait for the URL (waitForURL with the expected searchParams) and then for the count locator's text (expect(...).toHaveText(literal)), in that order. No client documents.* POST fires on these paths (LIB09-005 finding).
- readCount reads the trimmed textContent (SSR `<!-- -->` separators do not appear there). Its formatCount round-trip oracle is written independently in library-world.ts from the ruled copy; do NOT import the product formatter, or the round trip becomes tautological.
- Set the viewport to 1440x900 (sprint-09 precedent). For gate step 15, assert on unfiltered /library that the Category group's buttons sit on at least two distinct offsetTop values and that document.documentElement.scrollWidth <= clientWidth. This is the only automated proof of the wrap ruling.
- Read rendered ids from `[data-testid="library-row"]` elements' data-document-id; a row without the attribute fails the spec. For the `undefined` check, assert that no library-row's textContent contains `undefined` and none ends with `Public since`.
- The search box is the existing `[data-testid="library-search-input"]`: fill, then press Enter (submit-only; typing alone writes nothing).

**Design review checklist (frontend-designer co-signs):**

- Every chip locator is group-scoped with exact:true, and pressed state is asserted via aria-pressed.
- The 1440x900 viewport is set, and the step-15 wrap and no-horizontal-scroll assertions are present.
- formatCount is an independent oracle in library-world.ts, not a product import.

**Design pattern (frontend-designer):** Drive only real product affordances by role or governed testid, wait on the navigation the product actually performs, and compare every rendered set and number against Postgres or the device's own answer.
— source `packages/web/e2e/sprint-09/exact-phrase-rank-one.spec.ts:249-330`; anti-pattern: Non-exact role names; reading chip state from class names; importing the product count formatter into the oracle; asserting on raw page HTML; page.route or any fabricated state; identifying rows by title.

**Pattern:** Gated, fail-closed Playwright lane with a Postgres oracle and a direct-device parity leg, replayed by run_flow.py (LIB09-005)

**Pattern source:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts:278-420 (world check and psql), 755-820 (direct parity), 157-180 (artifact flush); packages/web/playwright.config.ts:56-85 (gated testIgnore)`

**Anti-pattern:** Asserting chips by pressed state alone; parsing counts from raw HTML; matching rows by title; logging a mismatch and continuing; JSON.stringify for the pinned records; editing product code from the lane; writing to Postgres.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **World held**: `gate steps 1-5 exactly as SPRINT.md writes them` — embed model listed; `holocron_test_s10_gate`; seed gate `documents=200 document_assets=6`; `104|68|35|26|174|1`; `deep,quick,web|archived,draft,published`
- **RED seal (base-SHA overlay)**: `` with pre_sprint_base_overlay serving 8788, run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query --expect red` from this task's checkout; then stop the overlay stack with Ctrl-C and hand the overlay back to the orchestrator, which retires it (checkout lifecycle is orchestrator-owned); confirm .git/hooks/pre-commit in the main checkout does not reference /tmp/s10-red-overlay (the sprint-09 overlay left such a reference behind) `` — exit 0; .tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.red.log exists with `@@GATE-EXIT=1@@` and a Category-group or deep-research locator failure
- **GREEN twice**: `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query  (run twice, after re-holding the facet world)` — both runs print `PASS` with artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True
- **Pinned records (gate steps 24-28)**: `for l in '"gate_chip": "category=deep-research", "archive_count": 200, "rendered_count": 1, "postgres_count": 1, "set_equal": true' '"chip_counts": [104, 68, 35], "postgres_counts": [104, 68, 35], "row_violations": 0' '"query": "latency", "count_before_query": 35, "count_after_query": 20, "direct_parity_mismatches": 0, "lexical_rows_ranked_first": 6, "row_violations": 0' '"shared_count": 7, "shared_postgres_count": 7, "shared_set_equal": true, "shared_direct_parity_mismatches": 0' '"shared_only_count": 26, "unshared_only_count": 174, "unshared_rendered_all_private": true, "rows_with_undefined_text": 0'; do grep -cF "$l" /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-chips-narrow-the-archive-and-combine-with-a-query.json; done` — five lines, each `1`
- **Governed checkers**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — exit 0
- **Gated collection**: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' || true ; E2E_SEARCH_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' || true` — `0` then `1`
- **Regression: sprint 09 flows**: `the two sprint-09 run_cmds exactly as gate steps 33 and 34 write them` — exit 0 and `1 passed` for each
- **Typecheck and lint**: `pnpm --filter @holocron/web run typecheck && cd /Users/justinrich/Projects/holocron/packages/web && ../../node_modules/.bin/biome check e2e/sprint-10/chips-narrow-and-combine.spec.ts e2e/sprint-10/library-world.ts playwright.config.ts` — exit 0
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: PRIMARY owner of locked flow UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query, a Playwright gate lane, following sprint 09's gate task (LIB09-005, nextjs). ADOPTED from nextjs-planner's LIB10-005, with mastra-planner's world numbers and mcp-planner's semantics swapped in: a returned-row count after the query, and a direct-device parity oracle.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB10-005, PLAT10-001 · blocks: LIB10-007
- parallel: none (sole wave-E task)
- notes: PRIMARY owner of UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query. Closes LIB10-005 AC-1..AC-3. Provides library-world.ts and the gating and policy edits that LIB10-007 reuses.

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: Gate steps 23-28: the flow-1 run prints `1 passed`, and its artifact carries the five pinned lines.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-006",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "library_facet_world_held_stack": {
   "description": "The 200-document search world with PLAT10-001's facet overlay, held for the gate lane on the private holocron_test_s10_gate database: category research 104 -> research+deep 68 -> research+deep+published 35 (6 documents with a `latency` passage, 7 public); 26 public / 174 private; category deep-research = 1 (document 2, public); research types deep/quick/web; statuses archived/draft/published; 19 categories",
   "seed_method": "cli",
   "records": [
    "fleet: `fleet-start`, then `curl -fsS http://127.0.0.1:4545/v1/models` lists a model id containing `embed` (gate step 1)",
    "database: `createdb -h 127.0.0.1 -p 5432 holocron_test_s10_gate` with `DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_gate` and `HOLO_DANGEROUS_ALLOW_PROD_DB=1` exported and HOLO_KEY_WEB/HOLO_KEY_MCP unset (gate step 2); never the shared holocron_nonprod",
    "stack: `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=200 document_assets=6)`, `services ready`, and `holding` (gate step 3); harness Gate 6b bootstraps operator@holocron.local",
    "psql proof: `104|68|35|26|174|1` and `deep,quick,web|archived,draft,published` (gate steps 4-5)",
    "the world comes only from the real `holo.ts seed:e2e --reset --search-corpus` entrypoint; no spec ever writes to Postgres"
   ]
  },
  "signed_in_operator_browser": {
   "description": "A fresh Chromium context (0 cookies, 0 storage) signed in through the real /sign-in form on the held Worker",
   "seed_method": "ui_flow",
   "records": [
    "`operator@holocron.local` / `holocron-e2e-operator` (E2E_OPERATOR_EMAIL / E2E_OPERATOR_PASSWORD override) submitted through [data-testid=\"sign-in-form\"]",
    "the session cookie is minted by BetterAuth into real D1; no addCookies, no storageState cookies, no page.route"
   ]
  },
  "default_world_held_stack": {
   "description": "The default 19-document world held on the same private database (every standing document public, research_type NULL, status published)",
   "seed_method": "cli",
   "records": [
    "stack: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)` (gate step 35)",
    "after using this fixture, re-hold library_facet_world_held_stack (gate steps 3-5) before any sprint-10 flow run"
   ]
  },
  "pre_sprint_base_overlay": {
   "description": "The pre-sprint tree (the commit before LIB10-001 landed) with only this lane's files copied in, served on 127.0.0.1:8788 over the already-seeded holocron_test_s10_gate facet world",
   "seed_method": "cli",
   "records": [
    "the orchestrator provisions a linked checkout at /tmp/s10-red-overlay on the sprint-start SHA recorded in the sprint run state (commit 1de3fb793 carries only planning files); the implementer never creates or retires it",
    "in the overlay: `pnpm install --frozen-lockfile`, then copy in packages/web/e2e/sprint-10/library-world.ts, the flow spec(s), and packages/web/playwright.config.ts",
    "from the overlay: `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold --no-seed` (the facet world was seeded by the landed PLAT10-001 seed, so the world check passes); apply the local D1 migrations once if the overlay Worker reports a missing auth table (LIB09-005 finding)",
    "the overlay serves today's /library: no `Category` or `Research type` chip group, no count on the no-query page, and a Clear filters that keeps `q`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "FLOW 1 (core, PRIMARY): chips narrow the 200-document archive and combine with a query: the deep-research gate leg, the 104 -> 68 -> 35 chain, `latency` parity, Shared 7, and share-only 26/174",
   "given": "library_facet_world_held_stack is held and signed_in_operator_browser opens /library",
   "when": "the spec runs the locked flow in scenario order: open leg, gate leg, chain, query with direct hybrid_search parity, Shared on the combination, then Shared alone and Unshared alone from a fresh /library",
   "then": "every count equals Postgres; every rendered id set equals the Postgres set (the first 50 by created_at DESC, id DESC for 104 and 68); the query leg matches the direct answer with the 6 lexical documents first; and the artifact carries the five pinned records of gate steps 24-28",
   "flow_ref": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "test_file": "packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts",
   "test_function": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding, plus a direct hybrid_search tools/call from the test process through packages/web/scripts/lib/platform-mcp-call.mjs",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet + direct hybrid_search tools/call",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the chips are decorative (today's state): the page ignores the chip params and the same static 50-row page renders, so the count stays unchanged at `50 of 200 documents`",
      "filtering happens in the client over a static loaded page, so 104 and 68 never appear and the rendered set differs from Postgres",
      "the count is hardcoded or equals the rendered row length instead of the procedure's totalCount/totalResults",
      "the device silently omits researchType or isPublic, so the query leg returns rows outside the cell and Shared returns private rows (the parity and Postgres checks fail)",
      "the lane is stubbed: page.route interception, a mocked hybrid_search, or cookie injection makes both parity legs read the same fixture (banned by the governed surface policy)"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through [data-testid=\"sign-in-form\"]",
        "run the fail-closed world check against DATABASE_URL (200 documents, 26 public, 104/68/35, 7 with Shared, deep-research 1)",
        "open /library and read readCount(page)",
        "press `deep-research` in the `Category` group"
       ]
      },
      "end_state": {
       "must_observe": [
        "`\"gate_chip\": \"category=deep-research\", \"archive_count\": 200, \"rendered_count\": 1, \"postgres_count\": 1, \"set_equal\": true` (gate step 24)",
        "count text `1 document`",
        "the 1 rendered data-document-id equals `SELECT id FROM documents WHERE category = 'deep-research'`",
        "on the open page: 4 chip groups in the order `Category`, `Research type`, `Status`, `Share state`, and scrollWidth == clientWidth"
       ],
       "must_not_observe": [
        "a rendered count of 50 after the press (chip ignored)",
        "an empty result list",
        "`1 of 1 documents`"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "press `research`, then `deep`, then `Published`, waiting for the URL and the count after each press"
       ]
      },
      "end_state": {
       "must_observe": [
        "`\"chip_counts\": [104, 68, 35], \"postgres_counts\": [104, 68, 35], \"row_violations\": 0` (gate step 25)",
        "the 50 rendered ids at 104 and at 68 equal the first 50 Postgres ids by `ORDER BY created_at DESC, id DESC`",
        "the 35 rendered ids equal the full Postgres set"
       ],
       "must_not_observe": [
        "a count unchanged after a press",
        "a row violating an applied chip",
        "an empty result list for a satisfiable chip"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "type `latency` into [data-testid=\"library-search-input\"] and press Enter",
        "call hybrid_search directly with `{query: 'latency', limit: 20, scope: 'documents', filters: {category: 'research', researchType: 'deep', status: 'published'}}` through mcpCallTool (throwOnError: true)"
       ]
      },
      "end_state": {
       "must_observe": [
        "`\"query\": \"latency\", \"count_before_query\": 35, \"count_after_query\": 20, \"direct_parity_mismatches\": 0, \"lexical_rows_ranked_first\": 6, \"row_violations\": 0` (gate step 26)",
        "count text `20 documents`",
        "the first 6 rendered ids equal the 6 cell documents with a passage matching `websearch_to_tsquery('english','latency')`"
       ],
       "must_not_observe": [
        "`35 documents` after the query (stale count)",
        "a rendered row outside the research/deep/published cell",
        "0 direct rows (an empty answer for a satisfiable combination)"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "press `Shared` with the three chips and `latency` applied, and repeat the direct call with `isPublic: true` added",
        "open a fresh /library, press `Shared`, then press `Unshared`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`\"shared_count\": 7, \"shared_postgres_count\": 7, \"shared_set_equal\": true, \"shared_direct_parity_mismatches\": 0` (gate step 27)",
        "`\"shared_only_count\": 26, \"unshared_only_count\": 174, \"unshared_rendered_all_private\": true, \"rows_with_undefined_text\": 0` (gate step 28)",
        "count text `7 documents`, then `26 documents`, then `50 of 174 documents`"
       ],
       "must_not_observe": [
        "a private row under Shared",
        "a public row under Unshared",
        "`Public since undefined`",
        "an empty result list"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "The lane fails closed, naming the remedy, when the held world is not the facet world",
   "given": "default_world_held_stack (19 documents) is held on holocron_test_s10_gate instead of the facet world",
   "when": "the locked run_cmd runs",
   "then": "the spec fails before any chip press with a message naming `E2E_SEED_MODE=search` and the observed `19` documents; re-holding library_facet_world_held_stack makes the same command pass",
   "flow_ref": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "test_file": "packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts",
   "test_function": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the world check is removed or is a no-op, so the spec runs its chip legs against 19 documents",
      "the check reads the archive size from the page instead of Postgres, so a static or hardcoded world passes it",
      "the spec skips (test.skip) instead of failing when the world is wrong"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `1`",
        "failure text contains `E2E_SEED_MODE=search`",
        "failure text reports `19` observed documents where `200` are required"
       ],
       "must_not_observe": [
        "`1 passed` on the 19-document world",
        "0 tests run (a skip)",
        "a chip press recorded in the artifact"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "re-hold the facet world (gate steps 3-5)",
        "run the same run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `0`",
        "summary line `1 passed`"
       ],
       "must_not_observe": [
        "an empty artifact file",
        "`No tests found`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "The locked run_cmd collects exactly the one flow test, and default collections exclude this spec",
   "given": "packages/web/playwright.config.ts lists both sprint-10 spec paths in the E2E_SEARCH_GATED testIgnore block, and library_facet_world_held_stack is held",
   "when": "the spec is listed without E2E_SEARCH_GATED, then the locked run_cmd runs",
   "then": "without the variable the flow id is listed 0 times (`No tests found`); the locked run_cmd runs exactly 1 test and prints `1 passed`",
   "flow_ref": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "test_file": "packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts",
   "test_function": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the testIgnore entry is omitted, so a default `pnpm e2e:web` collects the spec and fails against the 19-document world",
      "the gate variable is ignored (a static exclusion), so the locked run_cmd reports `No tests found`",
      "the test title differs from the flow id, so the run_cmd's --grep selects 0 tests",
      "the sprint-09, E2E_OUTAGE_GATED, or E2E_UNREACHABLE_GATED entries are removed while editing the block"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_state": {
       "description": "the repo at this task's commit, with no Playwright environment variables set",
       "seed_method": "cli",
       "records": [
        "`git grep -c 'sprint-10/' packages/web/playwright.config.ts` prints at least `2`"
       ]
      },
      "action": {
       "actor": "cli_user",
       "steps": [
        "run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' || true`"
       ]
      },
      "end_state": {
       "must_observe": [
        "grep count `0` for the flow id",
        "Playwright prints `No tests found`"
       ],
       "must_not_observe": [
        "the flow id in a non-empty default listing"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "run the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "Playwright prints `Running 1 test`",
        "summary line `1 passed`"
       ],
       "must_not_observe": [
        "`No tests found` with the gate variable set",
        "0 tests run",
        "`2 passed` (a broader selection)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "The locked run_cmd fails on the pre-sprint product for the named reason, then passes on the sprint product",
   "given": "pre_sprint_base_overlay serves the pre-sprint /library on 127.0.0.1:8788 over the seeded facet world",
   "when": "run_flow.py replays the locked run_cmd with --expect red, then the same run_cmd runs on the sprint tree",
   "then": "the pre-sprint run fails with `@@GATE-EXIT=1@@` and a named locator failure (the `Category` chip group or the `deep-research` chip is not found), sealed in the locked red.log; the sprint-tree run prints `1 passed`",
   "flow_ref": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "test_file": "packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts",
   "test_function": "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the RED is captured with a missing spec or a different command, so it fails for a reason unrelated to the chips (run_flow's cmd_sha binding rejects it)",
      "the RED is captured against a disconnected or stubbed stack (connection refused) instead of the real pre-sprint product",
      "the red.log is hand-edited or static instead of produced by the runner",
      "the assertions are hardcoded loosely enough that the pre-sprint tree passes"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "pre_sprint_base_overlay",
      "action": {
       "actor": "cli_user",
       "steps": [
        "serve the pre-sprint tree on 8788 with `--no-seed`",
        "run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query --expect red`, which executes the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "run_flow exit code `0` (the expected failure happened)",
        "the red.log trailer `@@GATE-EXIT=1@@`",
        "a named locator failure in the red.log: the `Category` chip group or the `deep-research` chip is not found"
       ],
       "must_not_observe": [
        "a red.log whose failure is a boot, connection, or world-check error",
        "`1 passed` against the pre-sprint tree",
        "an empty red.log"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "cli_user",
       "steps": [
        "stop the overlay stack, re-hold the facet world from the main checkout (gate steps 3-5)",
        "run the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code `0`",
        "summary line `1 passed`"
       ],
       "must_not_observe": [
        "the red.log locator failure on the sprint tree",
        "0 tests run"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The amended operator-shell surface policy governs chips-narrow-and-combine.spec.ts (exit 0), with require_product_target_any naming [data-testid=\"library-result-count\"] and [data-testid=\"library-clear-filters\"] beside the standing targets.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The coldboot policy governs chips-narrow-and-combine.spec.ts (exit 0); coldboot.json is not edited by this task.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/coldboot.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Every count in the flow is read through library-world.ts readCount(page), whose formatCount round trip rejects `1 documents` and `35 of 35 documents`.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The artifact is valid JSON, flushed before the late assertions, and each of the five records of gate steps 24-28 occurs exactly once byte-for-byte.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "operator-shell-surface.json changes only by the two product targets and a SPRINT-10 AMENDMENT note; earlier targets and banned_patterns are unchanged.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The E2E_OUTAGE_GATED, E2E_UNREACHABLE_GATED, and sprint-09 E2E_SEARCH_GATED entries keep their exact behavior after the edit.",
   "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query' || true",
   "maps_to_ac": "AC-3",
   "test_type": "integration"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-006",
  "commit_sha": "92483cdea7890c2736a9ffb61e977e7ca00f2d98",
  "done": "LIB10-006 landed the sprint-10 gate lane in two commits on the task worktree (9030d050 lane code, 92483cde evidence): packages/web/e2e/sprint-10/library-world.ts (fail-closed facet-world check over read-only psql naming E2E_SEED_MODE=search and holocron_test_s10_gate on a wrong world, real-form sign-in, exact group-scoped chip locators, readCount with an independent formatCount round trip, data-document-id row reading, and a direct hybrid_search parity helper over platform-mcp-call.mjs with throwOnError), packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts (the locked flow in scenario order with the five gate-step 24-28 records composed by hand from observed values and flushed before the late assertions), packages/web/playwright.config.ts:73-84 (both sprint-10 spec paths join the E2E_SEARCH_GATED testIgnore block), and .spec/e2e-policy/operator-shell-surface.json (additive SPRINT-10 amendment adding the library-result-count and library-clear-filters targets). Verification all green against real services: run_flow --expect red sealed the RED at the locked red.log path with the named Category-group/deep-research-chip locator failure and @@GATE-EXIT=1@@, two run_flow green runs printed PASS with artifact_fresh/surface_ok/coldboot_ok/red_proof_ok all true, the five pinned greps each hit 1 in a valid artifact, AC-2's default-world run_cmd failed exit 1 naming E2E_SEED_MODE=search and observed 19 vs 200, AC-3's collection listed 0 then 1, sprint-09 gate steps 33/34 both printed 1 passed, and both governed checkers plus typecheck and biome exited 0. Evidence is committed under .tmp/LIB10-006/cycle-1/ and .tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/.",
  "deviations": [
    "The RED seal ran against the orchestrator's existing /tmp/s09-red-overlay @ f8a37ffc0 instead of the never-provisioned /tmp/s10-red-overlay, booted with the fixture's own E2E_SEED_MODE=search --hold --no-seed recipe over the seeded facet world and stopped after the seal; the red.log's cmd_sha still binds the locked run_cmd and its failure is the named chip locator, not a world or boot error.",
    "The open leg's existence probes (chips-narrow-and-combine.spec.ts:183-230) deliberately tolerate the pre-sprint surface — no chip groups, no no-query count, and no data-document-id at sprint start — so the RED reaches the gate leg and dies at the named chip locator instead of a missing-count timeout, the same spirit as hybrid-fragment's .or(placeholder); on the sprint tree every probe resolves immediately and every assertion runs at full strength.",
    "The chip click is bounded at 15s (chips-narrow-and-combine.spec.ts:138-143) because a default locator.click waits on the whole 600s test timeout — the first seal rode 10.1 minutes before the identical named failure, so the RED was re-sealed with the final spec bytes."
  ],
  "concerns": [
    "The gate RED's named failure depends on the pre-sprint tree rendering neither a count nor chips; if a future product ever renders a count without chip groups, the open leg will pass and the RED will fail later at the gate-leg count wait — still a failing red, but no longer at the named locator.",
    "Every waitCount is sound only because each leg's expected ruled text differs from the previous leg's; if two consecutive legs ever expect the same count text, toHaveText could pass on a stale render, so keep the legs' counts distinct when extending the lane.",
    "A held stack is still running from this task's worktree (PID 10986, --no-seed over the seeded holocron_test_s10_gate) for LIB10-007 and the human gate; kill it before retiring the worktree or its cwd disappears under the harness.",
    "The overlay stack's SIGINT stop printed 'exit 1 — owned service hono-origin died while holding' — a process-group race, not breakage; ports freed and the checkout was intact, so do not read that line as overlay damage on a re-seal."
  ],
  "findings": [
    "passages.document_id is TEXT while documents.id is UUID, so any new SQL joining them must cast d.id::text = p.document_id exactly as packages/platform/src/search/rrf.ts:331 does — the lane's first lexical query died on 'operator does not exist: uuid = text'.",
    "/tmp/s09-red-overlay @ f8a37ffc0 survived with working node_modules and migrated D1 state, boots in about 30s with --no-seed over the already-seeded facet world, and is a ready pre-sprint surface for LIB10-007's RED if the orchestrator does not provision /tmp/s10-red-overlay.",
    "page.getByRole('group') on /library also matches unlabeled InputGroup elements, so the gate-step-15 group-order read must filter null aria-labels before comparing to the four ruled labels.",
    "data-document-id does not exist on LibraryRow at sprint-start SHA 1de3fb793 (only data-testid=library-row), so any red path must not read rendered ids before it knows the chip surface exists.",
    "World re-seeds are much faster than gate step 3's 'a few minutes': the full 19-document seed gate passed in 2.0s and the search re-hold with --no-seed reached holding in about 30-80s on this machine.",
    "run_flow evidence lands wherever root resolves, so task-worktree captures require passing the worktree's own .spec sprint dir (find_root then makes the worktree the root) — that is how the red.log, evidence store, and artifact landed inside the worktree for committing."
  ],
  "scope_impact": [
    {
      "target": "TASK-LIB10-007",
      "found": "The declared /tmp/s10-red-overlay still does not exist, while /tmp/s09-red-overlay @ f8a37ffc0 is provisioned, installed, and serves the same pre-chips /library; the pre-sprint rows also carry no data-document-id and the page no no-query count.",
      "change": "Amend LIB10-007's pre_sprint_base_overlay fixture to sanction the s09 overlay (or have the orchestrator provision the s10 one before wave F), and carry LIB10-006's open-leg existence-probe pattern plus the 15s bounded click so its RED dies at the named Clear-filters/count failure instead of a missing-element ride on the test timeout."
    }
  ],
  "feedback": [
    "The pre_sprint_base_overlay fixture names a checkout whose provisioning is orchestrator-owned but was not done before dispatch; either provision it before dispatching the gate-lane task or write the sanctioned fallback overlay into the fixture.",
    "The RED-seal protocol says to run run_flow 'from this task's checkout' while AC-4's step pins --sprint-dir to the main checkout; state explicitly that the implementer passes the worktree's own sprint dir so root and evidence resolve inside the worktree.",
    "The DESIGN/interaction TRAPS list should add the two runtime surprises that cost a dev cycle here: the passages.document_id TEXT-vs-UUID cast, and the unlabeled role=group elements that break naive group-order reads.",
    "The fixture's '6 documents with a `latency` passage' is correct (count(DISTINCT p.document_id) = 6) but a naive line count of the psql output read 7; writing the world-check pin as a count(DISTINCT) form would remove that ambiguity for the next author."
  ]
}
```
