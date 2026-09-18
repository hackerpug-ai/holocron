# LIB10-007 — Sprint-10 gate lane, flow 2: four chips plus `latency` clear in exactly one click to the bare /library URL with `50 of 200 documents` restored, with screenshot evidence and a sealed RED proof

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: F
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: c24be68503c70c2a6b07c85149f0ffdda1f89593
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

Write the one-action clear flow on top of LIB10-006's helper. Sign in, run the world check, and open /library. Press Category research, Research type deep, Status Published, and Share state Shared; type latency and press Enter. Record 4 pressed chips and 7 rendered rows (at least 1 and below 20). Click the clear-filters control once. Then assert: no chip is pressed in any of the four groups; the search input's value is empty; the count reads `50 of 200 documents` and 200 equals SELECT count(*) FROM documents; 50 rows render; and page.url() is exactly `${E2E_BASE_URL}/library`. Save a full-page screenshot, write the artifact line exactly as gate step 30 writes it, run both checkers, capture RED on a base-SHA overlay, and run the flow green twice through run_flow.py --flow. ZERO-STATE LEG: after the one-click clear, goto `/library?category=deep-research&share=unshared`; assert the deep-research and Unshared chips are pressed (aria-pressed=true), the count text is `0 documents`, zero data-document-id rows, the heading `No matches`, and the line `Nothing matches these filters.`; click the panel's `Clear filters` button (getByTestId('empty-state-no-matches').getByRole('button', {name: 'Clear filters'})) exactly once; assert pathname plus search is `/library`, no chip pressed, and the count is `50 of 200 documents`; write the record. estimate_points stays 3: one goto, one click, and one record on the existing helper.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST perform exactly one clear click per leg through the interaction counter and assert the end state without any further click.
- NEVER: NEVER fabricate the world or the session, and never edit library-world.ts, playwright.config.ts, or the surface policy (LIB10-006 owns them).
- STRICTLY: STRICTLY the locked binding: the test title is the flow id, and the verify is the human-flows.json run_cmd byte-for-byte.
- STRICTLY: STRICTLY the two artifact records exactly as gate steps 30 and 31 grep them, plus the screenshot at the locked path.

## SPECIFICATION

**Objective:** Deliver the sprint's gate lane for flow 2: one replayable, gated browser proof that a single action clears every chip and the query and returns to the unfiltered archive, including the filter-emptied panel's own Clear filters button, with screenshot evidence and a sealed RED proof.

**Success state:** The locked run_cmd exits 0 with `1 passed` twice through run_flow.py (artifact_fresh, surface_ok, coldboot_ok, and red_proof_ok all true); gate steps 30 and 31 each grep `1`; gate step 32 prints `present`; both checkers exit 0; the default collection lists the spec 0 times and the gated one once; and the red.log sits at its locked path.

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

### AC-1 — FLOW 2 (core, PRIMARY): four chips and `latency` clear in exactly one click to the bare /library, and the filter-emptied panel clears in one click too

**GIVEN** library_facet_world_held_stack is held and signed_in_operator_browser opens /library  
**WHEN** the spec presses Category `research`, Research type `deep`, Status `Published`, and Share state `Shared`, searches `latency`, clicks [data-testid="library-clear-filters"] once, then runs the zero-state leg  
**THEN** the artifact carries the gate step 30 and 31 records, the full-page screenshot exists at the locked path, and every end-state value equals Postgres

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `UC-LIB-02/everything-clears-in-one-action` |
| Test file | `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts` |
| Test function | `UC-LIB-02/everything-clears-in-one-action` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet
- **negative control** — would fail if:
  - clear removes only the nearest chip (or only the facet params), leaving other chips or `q=latency` in the URL
  - the query persists in the URL and is re-applied on the next render (today's handleClearAll keeps q)
  - clear resets the pressed chips while the rendered request is unchanged, so the count stays `7 documents` (count, rows, and URL are asserted)
  - more than 1 interaction is needed; the spec counts clicks and fails above 1
  - the filter-emptied view renders the static empty-archive variant or omits the count
- **evidence**: screenshot (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: sign in through [data-testid="sign-in-form"] and run the fail-closed world check
  - step: open /library and press `research`, `deep`, `Published`, and `Shared`
  - step: type `latency` into [data-testid="library-search-input"] and press Enter
  - step: click [data-testid="library-clear-filters"] exactly once
  - step: save the full-page screenshot
  - must_observe: `"chips_pressed_before": 4, "rows_before": 7, "interactions": 1, "chips_pressed_after": 0, "query_chars_after": 0, "count_after": 200, "rows_after": 50, "url_after": "/library"` (gate step 30)
  - must_observe: page.url() equals `http://127.0.0.1:8788/library`
  - must_observe: count text `50 of 200 documents`, and 200 equals `SELECT count(*) FROM documents`
  - must_observe: `UC-LIB-02-everything-clears-in-one-action.png` is non-empty (gate step 32)
  - must_not_observe: a pressed chip after the click
  - must_not_observe: `q=` or any filter parameter in the URL
  - must_not_observe: an empty result list after clearing
  - must_not_observe: `7 documents` still shown after the click
- **case 2** — start `library_facet_world_held_stack` · actor: user
  - step: open `/library?category=deep-research&share=unshared`
  - step: click the `Clear filters` button inside [data-testid="empty-state-no-matches"] exactly once
  - must_observe: `"zero_state_line": "Nothing matches these filters.", "zero_state_count": 0, "zero_state_interactions": 1, "url_after_zero_clear": "/library"` (gate step 31)
  - must_observe: before the click: 2 pressed chips (`deep-research`, `Unshared`), heading `No matches`, and count text `0 documents`
  - must_observe: after the click: count text `50 of 200 documents` and 0 pressed chips
  - must_not_observe: `The archive is empty`
  - must_not_observe: `Nothing matched ""`
  - must_not_observe: `No matches` still shown after the click

</details>

### AC-2 — The lane fails closed, naming the remedy, when the held world is not the facet world

**GIVEN** default_world_held_stack (19 documents) is held on holocron_test_s10_gate instead of the facet world  
**WHEN** the locked run_cmd runs  
**THEN** the spec fails before any chip press with a message naming `E2E_SEED_MODE=search` and the observed `19` documents; re-holding library_facet_world_held_stack makes the same command pass

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-02/everything-clears-in-one-action` |
| Test file | `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts` |
| Test function | `UC-LIB-02/everything-clears-in-one-action` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |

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
| Flow ref | `UC-LIB-02/everything-clears-in-one-action` |
| Test file | `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts` |
| Test function | `UC-LIB-02/everything-clears-in-one-action` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet
- **negative control** — would fail if:
  - the testIgnore entry is omitted, so a default `pnpm e2e:web` collects the spec and fails against the 19-document world
  - the gate variable is ignored (a static exclusion), so the locked run_cmd reports `No tests found`
  - the test title differs from the flow id, so the run_cmd's --grep selects 0 tests
  - the sprint-09, E2E_OUTAGE_GATED, or E2E_UNREACHABLE_GATED entries are removed while editing the block
- **evidence**: stdout (capture required: True)
- **case 1** — start `-` · actor: cli_user
  - step: run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/everything-clears-in-one-action' || true`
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
**THEN** the pre-sprint run fails with `@@GATE-EXIT=1@@` and a named locator failure (the `Category` or `Research type` chip group is not found, or `q=latency` survives the clear), sealed in the locked red.log; the sprint-tree run prints `1 passed`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-LIB-02/everything-clears-in-one-action` |
| Test file | `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts` |
| Test function | `UC-LIB-02/everything-clears-in-one-action` |
| Tier | `e2e` |
| Verification service | real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |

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
  - step: run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/everything-clears-in-one-action --expect red`, which executes the locked run_cmd
  - must_observe: run_flow exit code `0` (the expected failure happened)
  - must_observe: the red.log trailer `@@GATE-EXIT=1@@`
  - must_observe: a named locator failure in the red.log: the `Category` or `Research type` chip group is not found, or `q=latency` survives the clear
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
| TC-1 | The operator-shell surface policy (as amended by LIB10-006) governs clear-all-in-one-action.spec.ts (exit 0), with [data-testid="library-clear-filters"] observed in executable code. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-2 | The coldboot policy governs clear-all-in-one-action.spec.ts (exit 0). | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-3 | Each clear click goes through an interaction counter, and the spec fails if interactions is not exactly 1 in either leg. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |
| TC-4 | Both records of gate steps 30-31 occur exactly once byte-for-byte, and the screenshot is taken after the one-click clear. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |
| TC-5 | Every count is read through library-world.ts readCount(page), including `0 documents` (shown 0, total 0, round trip passes). | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md` :TESTING-GATE steps 15, 20-22, and 29-32 — the clear literals, the zero-state copy, and the two artifact records
- `.spec/scenarios/UC-LIB-02/everything-clears-in-one-action.scenario.md` :whole file — the locked scenario: 1 interaction, 0 chips, a 0-character query, 200 restored, bare URL
- `packages/web/e2e/sprint-10/library-world.ts` :whole file after LIB10-006 — sign-in, world check, chip locators, readCount, row ids (import only)
- `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` :header and artifact composition — the sibling lane's header recipe, flush discipline, and hand-composed records
- `packages/web/components/molecules/EmptyState.tsx` :55-101 — the no-matches panel and its Clear filters button, reached through data-testid empty-state-no-matches
- `packages/web/components/screens/LibraryScreen.tsx` :whole file after LIB10-005 — the clear handler shared by the bar link and the panel button

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts (NEW)`
- `.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.json (NEW)`
- `.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.png (NEW)`
- `.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.red.log (NEW)`

**WRITE-PROHIBITED:**

- packages/web/e2e/sprint-10/library-world.ts - LIB10-006's helper; import only
- packages/web/playwright.config.ts and .spec/e2e-policy/operator-shell-surface.json - LIB10-006 already covers this spec
- packages/web/components/** and packages/web/app/** - LIB10-005
- packages/platform/** - the device tasks own it

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts, with its test title equal to the flow id.
  - The artifact line exactly as gate step 30 writes it, plus the full-page screenshot UC-LIB-02-everything-clears-in-one-action.png in the same evidence directory.
  - The RED proof, captured with `run_flow.py --flow UC-LIB-02/everything-clears-in-one-action --expect red` on a base-SHA overlay. It fails because the Category and Research type chip groups do not exist and Clear filters keeps q.
  - the artifact also carries the one-line record `"zero_state_line": "Nothing matches these filters.", "zero_state_count": 0, "zero_state_interactions": 1, "url_after_zero_clear": "/library"`, composed as in gate step 31.
  - All count reads go through LIB10-006's readCount(page): before the clear, shown equals the rendered library-row count (7); after the clear, count_after is total 200 and rows_after is shown 50, which equals the library-row count; in the zero-state leg, `0 documents` yields shown 0 and total 0 with the round trip passing. The artifact lines stay exactly as gate steps 30 and 31 write them. estimate_points stays 3.
- consumes:
  - LIB10-006 library-world.ts helper (import only)
  - LIB10-005 product hooks
  - LIB10-006's E2E_SEARCH_GATED testIgnore entry for this spec path and its surface-policy amendment
  - PLAT10-001's world: exactly 7 documents under research + deep + published + public, and document 2 (the only deep-research row) public

**Boundary contracts:**

- Exactly one click on [data-testid="library-clear-filters"]; the spec counts interactions and fails on more than one.
- The end state is asserted on data (count text, rows rendered, URL, input value), not only on chip pressed state.
- The same banned patterns and checkers as LIB10-006; the run_cmd is verbatim from human-flows.json.
- ADDED: the screenshot is taken full page immediately after the one-click clear, at the locked .png path.
- ADDED: the zero-state leg clicks the panel button scoped inside [data-testid="empty-state-no-matches"], never the bar link, and counts that click separately (zero_state_interactions).
- ADDED: observed values are flushed to the artifact before the late assertions; Postgres is read with SELECT only. The orchestrator provisions and retires the RED overlay checkout.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (steps 20-22 and 29-32)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-LIB-008)
- packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts (the sibling lane this spec mirrors)
- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (gate steps 15, 20-22, and 29-32)
- .spec/scenarios/UC-LIB-02/everything-clears-in-one-action.scenario.md (screenshot evidence required)
- packages/web/components/molecules/EmptyState.tsx:83,91-97 (the empty-state-no-matches root and its `Clear filters` button)
- packages/web/components/molecules/FilterChipBar.tsx:77-86 (the bar's Clear filters link)
- .spec/prds/web-client/design/reference/library-dc/04.png (the no-matches panel under pressed chips)

**Interaction notes:**

- ORDER: sign in -> world check -> open /library -> press research, deep, Published, Shared -> type latency + Enter -> record chips_pressed_before (4) and rows_before (7, where readCount's shown equals the library-row count) -> clickClear() once -> waitForURL(u => u.pathname === '/library' && u.search === '') -> assert 0 pressed chips across the four groups, expect(input).toHaveValue(''), readCount == (50, 200) with 200 == SELECT count(*), 50 library-row elements, and page.url() === `${E2E_BASE_URL}/library` -> full-page screenshot -> zero-state leg: goto /library?category=deep-research&share=unshared, assert 2 pressed chips, readCount == (0, 0), 0 rows, `No matches`, and `Nothing matches these filters.` -> click getByTestId('empty-state-no-matches').getByRole('button', {name: 'Clear filters'}) once -> bare URL, 0 pressed chips, readCount == (50, 200). COUNTER: wrap each clear click in a small helper that increments a per-leg counter; the records write the counter values, and the spec asserts both equal 1. ARTIFACT: `{\n  "flow": "UC-LIB-02/everything-clears-in-one-action",\n  <step-30 record>,\n  <step-31 record>\n}` with values interpolated from observations; url_after is pathname + search of page.url(). TRAPS: (1) two `Clear filters` controls coexist on the zero-state page, so scope the panel button; (2) the input is uncontrolled and clears only through its key remount, so assert the value, not the placeholder; (3) the screenshot must be taken after the clear, not before.
- In the zero state BOTH `Clear filters` controls are on the page, the bar link and the panel button, and both have role button. Never use a page-wide getByRole('button', { name: 'Clear filters' }). Scenario leg: getByTestId('library-clear-filters'). Zero-state leg: getByTestId('empty-state-no-matches').getByRole('button', { name: 'Clear filters', exact: true }).
- Count interactions with a wrapper around the single click call so `interactions` / `zero_state_interactions` can only be 1; a retry or second click fails the spec.
- After each clear, assert the end state on data, in this order: URL pathname plus search is exactly `/library`; library-search-input value is ''; zero buttons with aria-pressed="true" across the four groups; count text `50 of 200 documents`; 50 library-row elements. Only then take the full-page screenshot, so it shows the restored archive with the bar link gone.
- Zero-state leg: assert the literal line `Nothing matches these filters.` inside empty-state-no-matches, the heading `No matches`, the count `0 documents`, and zero library-row elements. Also assert the absence of `The archive is empty` (the empty-archive/no-matches split).

**Design review checklist (frontend-designer co-signs):**

- Both Clear controls are located through their own container testid.
- The zero-state leg asserts `The archive is empty` is absent.
- The screenshot is captured after the `50 of 200 documents` assertion passes.

**Design pattern (frontend-designer):** One click, then assert the whole cleared end state from data (URL, input, pressed chips, server count, rows), scoping each Clear control to its container.
— source `packages/web/e2e/sprint-09/exact-phrase-rank-one.spec.ts:249-330`; anti-pattern: Page-wide `Clear filters` locators; asserting only that chips unpressed while the query or URL still carries state; screenshots taken before the count settles.

**Pattern:** Gated, fail-closed Playwright lane on a shared world helper, replayed by run_flow.py (LIB10-006)

**Pattern source:** `packages/web/e2e/sprint-10/library-world.ts (LIB10-006); packages/web/e2e/sprint-09/hybrid-fragment.spec.ts:157-180 (artifact flush and capture)`

**Anti-pattern:** Asserting only that chips look unpressed; clicking clear twice or retrying; locating the panel button by name alone; screenshotting the pre-clear state; editing the shared helper or config from this task.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **World held**: `gate steps 1-5 exactly as SPRINT.md writes them` — seed gate `documents=200 document_assets=6`; `104|68|35|26|174|1`
- **RED seal (base-SHA overlay)**: `` with pre_sprint_base_overlay serving 8788 (this spec also copied in), run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/everything-clears-in-one-action --expect red`; then stop the overlay stack with Ctrl-C and hand the overlay back to the orchestrator, which retires it (checkout lifecycle is orchestrator-owned); confirm .git/hooks/pre-commit in the main checkout does not reference /tmp/s10-red-overlay (the sprint-09 overlay left such a reference behind) `` — exit 0; .tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.red.log exists with `@@GATE-EXIT=1@@` and a named chip-group or surviving-q failure
- **GREEN twice**: `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/everything-clears-in-one-action  (run twice)` — both runs print `PASS` with artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True
- **Pinned records and screenshot (gate steps 30-32)**: `grep -cF '"chips_pressed_before": 4, "rows_before": 7, "interactions": 1, "chips_pressed_after": 0, "query_chars_after": 0, "count_after": 200, "rows_after": 50, "url_after": "/library"' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.json; grep -cF '"zero_state_line": "Nothing matches these filters.", "zero_state_count": 0, "zero_state_interactions": 1, "url_after_zero_clear": "/library"' /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.json; test -s /Users/justinrich/Projects/holocron/.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.png && echo present` — `1`, `1`, `present`
- **Governed checkers**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` — exit 0
- **Gated collection**: `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/everything-clears-in-one-action' || true ; E2E_SEARCH_GATED=1 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/everything-clears-in-one-action' || true` — `0` then `1`
- **Flow 1 still green**: `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` — exit 0 and `1 passed`
- **Typecheck and lint**: `pnpm --filter @holocron/web run typecheck && cd /Users/justinrich/Projects/holocron/packages/web && ../../node_modules/.bin/biome check e2e/sprint-10/clear-all-in-one-action.spec.ts` — exit 0
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: PRIMARY owner of locked flow UC-LIB-02/everything-clears-in-one-action. ADOPTED from nextjs-planner's LIB10-006, which matches trpc-planner's LIB10-007, with the adopted world's values (research / deep / Published / Shared, 7 rows before the clear).

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB10-006 · blocks: —
- parallel: none (sole wave-F task)
- notes: PRIMARY owner of UC-LIB-02/everything-clears-in-one-action. Closes LIB10-005 AC-4 and AC-5.

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

- human_test_hook: Gate steps 29-32: the flow-2 run prints `1 passed`, its artifact carries the pinned clear line, and the screenshot is present.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-007",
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
   "description": "FLOW 2 (core, PRIMARY): four chips and `latency` clear in exactly one click to the bare /library, and the filter-emptied panel clears in one click too",
   "given": "library_facet_world_held_stack is held and signed_in_operator_browser opens /library",
   "when": "the spec presses Category `research`, Research type `deep`, Status `Published`, and Share state `Shared`, searches `latency`, clicks [data-testid=\"library-clear-filters\"] once, then runs the zero-state leg",
   "then": "the artifact carries the gate step 30 and 31 records, the full-page screenshot exists at the locked path, and every end-state value equals Postgres",
   "flow_ref": "UC-LIB-02/everything-clears-in-one-action",
   "test_file": "packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts",
   "test_function": "UC-LIB-02/everything-clears-in-one-action",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (Desktop Chrome) over the held vinext Worker on 127.0.0.1:8788, a real BetterAuth session in real D1 minted through the /sign-in form, the real Hono origin on 127.0.0.1:14112, the real list_documents and hybrid_search tools over the private holocron_test_s10_gate Postgres, and the real local inference fleet (LiteLLM 127.0.0.1:4545) for query embedding",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium + real Worker + real D1 session + real origin + real list_documents/hybrid_search + real private Postgres + real fleet",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "clear removes only the nearest chip (or only the facet params), leaving other chips or `q=latency` in the URL",
      "the query persists in the URL and is re-applied on the next render (today's handleClearAll keeps q)",
      "clear resets the pressed chips while the rendered request is unchanged, so the count stays `7 documents` (count, rows, and URL are asserted)",
      "more than 1 interaction is needed; the spec counts clicks and fails above 1",
      "the filter-emptied view renders the static empty-archive variant or omits the count"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through [data-testid=\"sign-in-form\"] and run the fail-closed world check",
        "open /library and press `research`, `deep`, `Published`, and `Shared`",
        "type `latency` into [data-testid=\"library-search-input\"] and press Enter",
        "click [data-testid=\"library-clear-filters\"] exactly once",
        "save the full-page screenshot"
       ]
      },
      "end_state": {
       "must_observe": [
        "`\"chips_pressed_before\": 4, \"rows_before\": 7, \"interactions\": 1, \"chips_pressed_after\": 0, \"query_chars_after\": 0, \"count_after\": 200, \"rows_after\": 50, \"url_after\": \"/library\"` (gate step 30)",
        "page.url() equals `http://127.0.0.1:8788/library`",
        "count text `50 of 200 documents`, and 200 equals `SELECT count(*) FROM documents`",
        "`UC-LIB-02-everything-clears-in-one-action.png` is non-empty (gate step 32)"
       ],
       "must_not_observe": [
        "a pressed chip after the click",
        "`q=` or any filter parameter in the URL",
        "an empty result list after clearing",
        "`7 documents` still shown after the click"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "open `/library?category=deep-research&share=unshared`",
        "click the `Clear filters` button inside [data-testid=\"empty-state-no-matches\"] exactly once"
       ]
      },
      "end_state": {
       "must_observe": [
        "`\"zero_state_line\": \"Nothing matches these filters.\", \"zero_state_count\": 0, \"zero_state_interactions\": 1, \"url_after_zero_clear\": \"/library\"` (gate step 31)",
        "before the click: 2 pressed chips (`deep-research`, `Unshared`), heading `No matches`, and count text `0 documents`",
        "after the click: count text `50 of 200 documents` and 0 pressed chips"
       ],
       "must_not_observe": [
        "`The archive is empty`",
        "`Nothing matched \"\"`",
        "`No matches` still shown after the click"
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
   "flow_ref": "UC-LIB-02/everything-clears-in-one-action",
   "test_file": "packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts",
   "test_function": "UC-LIB-02/everything-clears-in-one-action",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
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
   "flow_ref": "UC-LIB-02/everything-clears-in-one-action",
   "test_file": "packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts",
   "test_function": "UC-LIB-02/everything-clears-in-one-action",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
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
        "run `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --list 2>&1 | grep -c 'UC-LIB-02/everything-clears-in-one-action' || true`"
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
   "then": "the pre-sprint run fails with `@@GATE-EXIT=1@@` and a named locator failure (the `Category` or `Research type` chip group is not found, or `q=latency` survives the clear), sealed in the locked red.log; the sprint-tree run prints `1 passed`",
   "flow_ref": "UC-LIB-02/everything-clears-in-one-action",
   "test_file": "packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts",
   "test_function": "UC-LIB-02/everything-clears-in-one-action",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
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
        "run `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir /Users/justinrich/Projects/holocron/.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants --flow UC-LIB-02/everything-clears-in-one-action --expect red`, which executes the locked run_cmd"
       ]
      },
      "end_state": {
       "must_observe": [
        "run_flow exit code `0` (the expected failure happened)",
        "the red.log trailer `@@GATE-EXIT=1@@`",
        "a named locator failure in the red.log: the `Category` or `Research type` chip group is not found, or `q=latency` survives the clear"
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
   "description": "The operator-shell surface policy (as amended by LIB10-006) governs clear-all-in-one-action.spec.ts (exit 0), with [data-testid=\"library-clear-filters\"] observed in executable code.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The coldboot policy governs clear-all-in-one-action.spec.ts (exit 0).",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --policy .spec/e2e-policy/coldboot.json --governed",
   "maps_to_ac": "AC-1",
   "test_type": "integration"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Each clear click goes through an interaction counter, and the spec fails if interactions is not exactly 1 in either leg.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Both records of gate steps 30-31 occur exactly once byte-for-byte, and the screenshot is taken after the one-click clear.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Every count is read through library-world.ts readCount(page), including `0 documents` (shown 0, total 0, round trip passes).",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-007",
  "commit_sha": "c24be68503c70c2a6b07c85149f0ffdda1f89593",
  "done": "The flow-2 gate lane packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts landed with evidence at c24be68503c70c2a6b07c85149f0ffdda1f89593 (merged to main as 854f18d6c): it signs in through the real form, runs the fail-closed facet-world check, presses research/deep/Published/Shared with every count equal to the Postgres count(*) under matching predicates, types `latency` with the count pinned to a direct hybrid_search call carrying byte-identical BFF arguments, clicks the bar Clear control exactly once through an interaction counter and asserts the cleared end state from data (bare URL, empty input value, 0 pressed chips, `50 of 200 documents` with 200 equal to SELECT count(*) FROM documents, 50 rows), saves the full-page screenshot at the locked path, then proves the filter-emptied zero-state panel (deep-research + Unshared, `No matches`, `Nothing matches these filters.`, `0 documents`, never `The archive is empty`) clears in exactly one panel-scoped click; the commit carries the sealed RED (.tmp/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/e2e-evidence/UC-LIB-02-everything-clears-in-one-action.red.log, captured on /tmp/s10-red-overlay at 1de3fb793 with the named Category-group locator failure and @@GATE-EXIT=1@@), the artifact JSON with both byte-pinned gate-step records, the PNG, and cycle copies under .tmp/LIB10-007, with run_flow PASS twice (artifact_fresh/surface_ok/coldboot_ok/red_proof_ok all true), both governed checkers exit 0, gated collection 0/1, flow 1 still `1 passed`, and typecheck/biome clean.",
  "deviations": [
    "The bar Clear control is located via page.locator('[data-testid=\"library-clear-filters\"]') (clear-all-in-one-action.spec.ts:349) rather than the task prose's getByTestId('library-clear-filters') shorthand, because TC-1's surface checker requires the literal attribute form in executable code.",
    "The pre-clear `latency` count expectation is computed at run time from a direct hybrid_search call with byte-identical BFF arguments (clear-all-in-one-action.spec.ts:283-291) instead of assuming 7; the pinned gate-step-30 record equality still enforces exactly 7 at assert time."
  ],
  "concerns": [
    "The empty-input assertion depends on the uncontrolled input's key={query} remount (LibraryScreen.tsx:84-85) — a future refactor to a controlled input would leave the value-assertion passing only via retry timing, so treat any LibrarySearchBar change as a risk to this lane's remount semantics.",
    "The zero-state record reads the panel copy via panel.locator(\"p\") (clear-all-in-one-action.spec.ts:433-435), which breaks fail-closed (empty line, pinned-record mismatch) if the copy in LibraryScreen.tsx:139-145 ever moves out of a direct <p> child of the panel.",
    "The facet-world hold was left running from this worktree on 127.0.0.1:8788/14112 — it serves this worktree's built bundle, so a later re-hold from a different checkout must first stop these processes or the port collision fails the boot."
  ],
  "findings": [
    "The main checkout's .git/hooks/pre-commit (lines 19-21) still carries the sprint-09 overlay's lefthook fallback branch pointing at /private/tmp/s10-red-overlay — exactly the stale reference the task's RED-seal protocol said to confirm absent; it is inert while the primary lefthook path works but breaks hook fallback once the overlay is retired, and only the orchestrator may touch main-checkout git internals.",
    "The e2e-web harness wipes .tmp/e2e-web/unbound-worker-state on every entry (scripts/lib/e2e-web/harness.mjs:1202-1213) while the bound 8788 worker persists D1 at packages/web/.wrangler/state, so the missing-auth-table remedy is one `npx wrangler d1 migrations apply holocron-web-auth --local` per fresh checkout (applied in the overlay before its RED boot), never once-per-machine.",
    "A RED overlay boots its origin from the overlay checkout itself, so the pre-sprint platform — not just the pre-sprint web bundle — serves 14112; the world check still passes because library-world.ts reads Postgres directly via psql, and the named failure lands at the chip locator before any origin-filter dependence."
  ],
  "scope_impact": [],
  "feedback": [
    "TC-1's literal locator requirement contradicts the task's own Interaction note that says getByTestId('library-clear-filters') (TASK-LIB10-007.md:309) — write the attribute-locator form in the prose so the spec guidance and the governed checker agree.",
    "The orchestrator verification protocol greps /Users/justinrich/Projects/holocron/.tmp/... (TASK-LIB10-007.md:340) while the implementer must root evidence in its worktree — say once in the task that gate-step paths resolve post-merge so each implementer does not re-derive the run_flow worktree-sprint-dir convention.",
    "The RED-seal step's hook check (confirm .git/hooks/pre-commit does not reference /tmp/s10-red-overlay, TASK-LIB10-007.md:338) sits inside the implementer protocol although hooks are outside every lane's WRITE-ALLOWED paths — move it to the orchestrator's overlay-retirement step where the fix is actually permitted."
  ]
}
```
