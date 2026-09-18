# LIB10-005 — Wire /library chips to server-side filters: URL chip params become documents.list/search filters, server facets render all four single-select chip groups, a shown-of-total count renders in every online state, and Clear filters drops every chip and the query in one action

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: D
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 6f87062c7ac0cc55afde83193707f3da44d61cc4
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

Make the chips drive the query. In page.tsx, parse the four facet params next to q and compose one filters object that stays absent when no chip is set. Hand the exact list or search input to its island as a prop, replacing LibraryData's constant input. Replace deriveFacets with a mapping from the server facets block, give list rows their real kind, and feed the procedure's own count to the screen. In LibraryScreen, enforce one value per group, make Clear filters a single router.replace(pathname), render the count whenever the device is online, key the empty-archive branch on no-chip + no-q + totalCount 0, fix the filtered-empty copy, gate the shared-audit variant on publicSince, and pass documentId down. Add the three product hooks. Verify against a held search stack by walking gate steps 15-20 literally, then re-run the four regression flows named in the boundary contracts.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST keep every predicate server-side: the page composes filters from the URL and the procedures run them; nothing filters, counts, or derives facets from loaded rows in the client.
- NEVER: NEVER break sprint 09's byte identity: with no chip set, the search input is exactly {query, limit: 20} and the list input exactly {limit: 50} (no filters key), so hydration keys, T-LIB-018 parity, and the per-search /mcp window stay unchanged.
- NEVER: NEVER render literal `undefined` or an empty quoted query: the shared-audit variant needs publicSince, and the no-matches line is one of the three ruled strings.
- STRICTLY: STRICTLY the ruled copy: `1 document` or `{total} documents` when shown equals total, `{shown} of {total} documents` otherwise; category and research-type labels verbatim, status labels capitalized, share labels Shared/Unshared.
- STRICTLY: STRICTLY one interaction clears everything: the bar link and the no-matches panel button both call a single router.replace(pathname).

## SPECIFICATION

**Objective:** Make the built /library filter chips drive real server-side queries: the URL chip params become the documents.list/search filters, the chip bar is built from the server facets, a truthful count renders in every online state, and one Clear filters action returns to the bare /library address.

**Success state:** On the held facet world, gate steps 15-22 read literally: `50 of 200 documents` with four wrapping groups, `1 document` for deep-research, `50 of 104 documents` -> `50 of 68 documents` -> `35 documents`, `20 documents` after `latency`, `7 documents` with Shared and no `undefined`, one-click clears to `http://127.0.0.1:8788/library` with `50 of 200 documents`, and `0 documents` / `No matches` / `Nothing matches these filters.` for deep-research + Unshared. The sprint-07, sprint-08, and sprint-09 regression flows stay green, the web typecheck and the seven-file biome check exit 0, and AC-1..AC-5 close GREEN when LIB10-006 and LIB10-007 land their locked flows over this surface.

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
- **operator_session_jar** (public_api): A curl cookie jar holding a real operator session, for server-rendered HTML checks against the held Worker
  - `curl -sS -c /tmp/s10-jar -H 'Origin: http://127.0.0.1:8788' -H 'content-type: application/json' -d '{"email":"operator@holocron.local","password":"holocron-e2e-operator"}' http://127.0.0.1:8788/api/auth/sign-in/email` answers HTTP 200
- **default_world_held_stack** (cli): The default 19-document world held on the same private database (every standing document public, research_type NULL, status published)
  - stack: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)` (gate step 35)
  - after using this fixture, re-hold library_facet_world_held_stack (gate steps 3-5) before any sprint-10 flow run

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Server facets render four single-select chip groups, and a chip narrows the list server-side (the deep-research gate leg and the research -> deep -> Published chain)

**GIVEN** library_facet_world_held_stack is held and signed_in_operator_browser is on http://127.0.0.1:8788/library  
**WHEN** the operator presses Category `deep-research`, then Category `research` (it replaces deep-research), Research type `deep`, and Status `Published`, reading the count after each press  
**THEN** the open page reads `50 of 200 documents` with four groups (Category, Research type, Status, Share state) and a wrapping 19-chip Category group; deep-research reads `1 document` with exactly document 2 rendered; the chain reads `50 of 104 documents`, `50 of 68 documents`, then `35 documents`, each equal to the Postgres count under the same predicates, with one chip pressed per group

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
  - the chips stay decorative (today's state): page.tsx ignores category/type/status/share, so the same static 50-row page renders and the count is unchanged after every press
  - facets are still derived from the 50 loaded rows, so the `Category` and `Research type` groups are absent and no `deep-research` chip exists to press
  - a hardcoded count or the rendered row length is shown instead of the procedure's totalCount (`50 of 50 documents` where Postgres says 104)
  - the client filters the loaded 50-row page instead of sending filters, so 104 and 68 can never appear
  - the ToggleGroup keeps `multiple`, so `deep-research` and `research` stay pressed together and the URL carries two category params
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: open http://127.0.0.1:8788/library at the Desktop Chrome viewport after the real-form sign-in
  - must_observe: count text `50 of 200 documents` in [data-testid="library-result-count"]
  - must_observe: exactly 4 chip groups in the order `Category`, `Research type`, `Status`, `Share state`
  - must_observe: 19 chips in the `Category` group, including `deep-research`, wrapping onto more than 1 line
  - must_observe: document.documentElement.scrollWidth == clientWidth (no horizontal overflow)
  - must_observe: 50 [data-testid="library-row"] elements
  - must_not_observe: only 2 chip groups (`Status`, `Share state`), the row-derived bar of today
  - must_not_observe: no count element on the no-query page
  - must_not_observe: a horizontal scrollbar on the page
- **case 2** — start `library_facet_world_held_stack` · actor: user
  - step: press the `deep-research` chip in the `Category` group once
  - must_observe: URL `http://127.0.0.1:8788/library?category=deep-research`
  - must_observe: count text `1 document`
  - must_observe: 1 rendered row whose data-document-id is document 2, titled `E2E Document 2 (deep-research)`
  - must_not_observe: `50 of 200 documents` still shown after the press (chip ignored)
  - must_not_observe: `1 of 1 documents`
  - must_not_observe: an empty result list for a satisfiable chip
- **case 3** — start `library_facet_world_held_stack` · actor: user
  - step: press `research` in `Category`
  - step: press `deep` in `Research type`
  - step: press `Published` in `Status`
  - must_observe: `50 of 104 documents` at `?category=research`
  - must_observe: `50 of 68 documents` at `?category=research&type=deep`
  - must_observe: `35 documents` at `?category=research&type=deep&status=published`
  - must_observe: 35 rendered rows
  - must_observe: exactly 1 pressed chip in each of the 3 groups
  - must_not_observe: `deep-research` and `research` both aria-pressed=`true`
  - must_not_observe: a count unchanged after any press
  - must_not_observe: `35 of 35 documents`
  - must_not_observe: 0 rendered rows

</details>

### AC-2 — Chips survive a query on the search path, the count follows the query, and Shared narrows the combined view to its public rows

**GIVEN** the chain state from AC-1 (`35 documents` at `http://127.0.0.1:8788/library?category=research&type=deep&status=published`)  
**WHEN** the operator types `latency` into [data-testid="library-search-input"], presses Enter, then presses `Shared` in the Share state group  
**THEN** the URL becomes `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`, the three chips stay pressed, and the count reads `20 documents`; after Shared the URL ends `&q=latency&share=shared`, the count reads `7 documents`, 7 rows render, and no row text contains `undefined`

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
  - the search path still passes facets=[] (today's LibraryData.tsx:174), so every chip vanishes once a query is typed
  - the search input omits filters, so the query runs over all 200 documents and Shared leaves the count unchanged at `20 documents`
  - the shared-audit row variant renders without publicSince and prints `Public since undefined`
  - a stale count: the page keeps the list total (`35 documents`) after the query
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: press `research`, `deep`, and `Published`
  - step: type `latency` into [data-testid="library-search-input"] and press Enter
  - must_observe: URL `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`
  - must_observe: `research`, `deep`, and `Published` still aria-pressed=`true` (3 chips)
  - must_observe: count text `20 documents`
  - must_observe: 20 rendered rows
  - must_not_observe: `35 documents` after the query (stale count)
  - must_not_observe: 0 pressed chips after the query
  - must_not_observe: `20 of 20 documents`
- **case 2** — start `library_facet_world_held_stack` · actor: user
  - step: press `Shared` in the `Share state` group
  - must_observe: URL ending `&q=latency&share=shared`
  - must_observe: count text `7 documents`
  - must_observe: 7 rendered rows
  - must_observe: 0 rows whose text contains `undefined`
  - must_not_observe: `Public since undefined`
  - must_not_observe: `20 documents` still shown after Shared (share filter dropped)
  - must_not_observe: an empty result list

</details>

### AC-3 — Share state alone narrows the whole archive: Shared yields 26 public documents, Unshared yields 174 private ones

**GIVEN** library_facet_world_held_stack is held and a fresh /library page is open  
**WHEN** the operator presses `Shared`, then `Unshared` (it replaces Shared)  
**THEN** `26 documents` with 26 rows at `?share=shared`, then `50 of 174 documents` at `?share=unshared` with all 50 rendered rows private in Postgres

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
  - the share param is ignored, so the count stays unchanged at `50 of 200 documents`
  - isPublic is omitted on the way to the device, so Unshared lists public documents
  - both Shared and Unshared stay pressed (multi-select), a state the filters object cannot express
  - a hardcoded or client-counted total replaces totalCount
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: open http://127.0.0.1:8788/library
  - step: press `Shared`
  - step: press `Unshared`
  - must_observe: count text `26 documents` at `?share=shared`
  - must_observe: 26 rendered rows
  - must_observe: count text `50 of 174 documents` at `?share=unshared`
  - must_observe: 50 rendered rows, each with `is_public = false` in Postgres
  - must_not_observe: `50 of 200 documents` after a share press
  - must_not_observe: a public row under `Unshared`
  - must_not_observe: both `Shared` and `Unshared` pressed
  - must_not_observe: an empty result list

</details>

### AC-4 — One Clear filters click drops every chip and the query and restores the unfiltered archive

**GIVEN** library_facet_world_held_stack; the operator has pressed Category `research`, Research type `deep`, Status `Published`, and Share state `Shared` and searched `latency` (7 rows)  
**WHEN** the operator clicks [data-testid="library-clear-filters"] exactly once  
**THEN** the URL is exactly `http://127.0.0.1:8788/library`, no chip is pressed, the search input is empty, the count reads `50 of 200 documents`, and 50 rows render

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
  - clear deletes only the four facet params and leaves `q=latency` (today's handleClearAll, LibraryScreen.tsx:82-86)
  - the Clear filters link is absent when only `q` is set
  - chips reset visually while the rendered request is unchanged (the count and rows are asserted, not only pressed state)
  - the uncontrolled search input keeps `latency` because it is not remounted
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: press `research`, `deep`, `Published`, and `Shared`
  - step: type `latency` and press Enter
  - step: click [data-testid="library-clear-filters"] once
  - must_observe: before the click: 4 pressed chips and count text `7 documents`
  - must_observe: URL exactly `http://127.0.0.1:8788/library`
  - must_observe: count text `50 of 200 documents`
  - must_observe: 50 rendered rows
  - must_observe: search input value length 0 (was `latency`)
  - must_not_observe: `q=latency` left in the URL
  - must_not_observe: any aria-pressed=`true` chip after the click
  - must_not_observe: an empty result list after clearing
  - must_not_observe: a second click needed

</details>

### AC-5 — A filter-emptied view names itself as No matches with the ruled line, and its panel button clears everything in one click

**GIVEN** library_facet_world_held_stack (document 2, the only deep-research row, is public)  
**WHEN** the operator opens `/library?category=deep-research&share=unshared` and clicks the `Clear filters` button inside [data-testid="empty-state-no-matches"] once  
**THEN** the view shows 2 pressed chips, `0 documents`, `No matches`, and `Nothing matches these filters.`; after the click the URL is `http://127.0.0.1:8788/library` with `50 of 200 documents` and 50 rows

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
  - the empty-archive variant (`The archive is empty`) renders for a filtered empty result (today's LibraryScreen.tsx:127 branch keyed on totalCount 0)
  - the no-matches line echoes an empty query (`Nothing matched "".`)
  - the count is absent on a zero result
  - the panel button is a no-op or clears only the chips
- **evidence**: screenshot (capture required: True)
- **case 1** — start `library_facet_world_held_stack` · actor: user
  - step: open http://127.0.0.1:8788/library?category=deep-research&share=unshared
  - must_observe: `deep-research` and `Unshared` aria-pressed=`true` (2 chips)
  - must_observe: count text `0 documents`
  - must_observe: heading `No matches` in [data-testid="empty-state-no-matches"]
  - must_observe: line `Nothing matches these filters.`
  - must_observe: a `Clear filters` button inside that panel
  - must_not_observe: `The archive is empty`
  - must_not_observe: `Nothing matched ""`
  - must_not_observe: any rendered row
  - must_not_observe: [data-testid="empty-state-empty-archive"]
- **case 2** — start `library_facet_world_held_stack` · actor: user
  - step: click the panel's `Clear filters` button once
  - must_observe: URL exactly `http://127.0.0.1:8788/library`
  - must_observe: count text `50 of 200 documents`
  - must_observe: 50 rendered rows
  - must_not_observe: `share=unshared` or `category=deep-research` left in the URL
  - must_not_observe: `No matches` still shown
  - must_not_observe: an empty result list

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | With no chip set, page.tsx passes the list island exactly {limit: 50} and the search island exactly {query, limit: 20}; the filters key appears only when at least one of category/type/status/share is set. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-2 | FilterChipBar no longer passes `multiple` to its ToggleGroup, and each group wrapper and ToggleGroup carry `flex-wrap`; pressing a second chip in a group replaces the first in the URL. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-3 | The count formatter yields `1 document` for (1,1), `35 documents` for (35,35), `0 documents` for (0,0), and `50 of 200 documents` for (50,200), and the count renders in every online state. | AC-1 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-4 | The shared-audit variant renders only when publicSince is defined; no rendered row contains `undefined`. | AC-2 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-5 | share=shared maps to isPublic true, share=unshared maps to false, and any other share value is dropped from filters. | AC-3 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` |
| TC-6 | The bar's Clear filters link shows when any chip or q is set (`clearable`) and calls router.replace(pathname) once; the EmptyState panel button calls the same handler. | AC-4 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |
| TC-7 | empty-archive renders only with no chip, no q, and totalCount 0; otherwise the no-matches line is exactly one of `Nothing matches these filters.`, `Nothing matched "{q}".`, or `Nothing matched "{q}" with these filters.`. | AC-5 | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep "UC-LIB-02/everything-clears-in-one-action"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md` :TESTING-GATE steps 15-22 — the literal counts, URLs, labels, and empty-state copy this task must render
- `packages/web/AGENTS.md` :1-11 — read the bundled Next docs in node_modules/next/dist/docs/ before editing the page (searchParams is a Promise here)
- `packages/web/app/(app)/library/page.tsx` :38-144 — PRIMARY PATTERN: probe-first server caller, q parse, search/list prefetch, input identity passed to the island
- `packages/web/components/library/LibraryData.tsx` :31-180 — constant kind, deriveFacets from loaded rows (to replace), LibrarySearchData facets=[] and totalCount
- `packages/web/components/screens/LibraryScreen.tsx` :36-160 — FACET_KEYS, handleFiltersChange, handleClearAll (keeps q today), resultCount only with q, empty-state branches, shared-audit variant
- `packages/web/components/molecules/FilterChipBar.tsx` :30-89 — ToggleGroup `multiple`, group wrapper without flex-wrap, hasActive-only Clear filters
- `packages/web/components/ui/toggle-group.tsx` :20-60 — root is `flex w-fit flex-row` and merges className through cn, so `flex-wrap` is passed in, never edited here
- `packages/web/components/molecules/LibrarySearchBar.tsx` :13-89 — uncontrolled input keyed on query; the resultCount render the formatter replaces
- `packages/web/components/organisms/LibraryRow.tsx` :13-94 — data-testid library-row root and the shared-audit `Public since ${publicSince}` line
- `packages/web/components/molecules/EmptyState.tsx` :55-101 — no-matches title, description, and action, and the children slot the ruled line renders into
- `packages/web/server/trpc/routers/documents.ts` :whole file after LIB10-004 — the list/search input and output contract (filters, totalCount, facets) this task consumes
- `.spec/prds/web-client/10-technical-requirements/10-routing.md` :84-92 — filter and search state lives in URL searchParams so a filtered search is linkable
- `.spec/prds/web-client/designs/concepts/Library.dc.html` :library-dc/01 frame — chip groups divided by hairlines, Clear filters link at the right, count beside the search box

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/app/(app)/library/page.tsx (MODIFY)`
- `packages/web/components/library/LibraryData.tsx (MODIFY)`
- `packages/web/components/screens/LibraryScreen.tsx (MODIFY)`
- `packages/web/components/screens/LibraryScreen.stories.tsx (MODIFY)`
- `packages/web/components/molecules/LibrarySearchBar.tsx (MODIFY)`
- `packages/web/components/molecules/FilterChipBar.tsx (MODIFY)`
- `packages/web/components/organisms/LibraryRow.tsx (MODIFY)`
- `.tmp/LIB10-005/** (NEW)`
- `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts`
- `packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts`

**WRITE-PROHIBITED:**

- packages/web/server/** - LIB10-004
- packages/web/components/ui/** - shadcn primitives stay untouched
- packages/web/app/(app)/library/actions.ts - the retry and share actions are unchanged
- packages/web/e2e/** - LIB10-006/007 author every spec; the two flow specs sit in write_allowed only so this task's AC and TC commands select them, and this task never creates or edits them
- packages/platform/** - the device tasks own it

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - page.tsx reads category, type, status, and share from searchParams; the first value wins. share=shared maps to isPublic true, share=unshared maps to false, and any other share value is dropped. It composes the list input {...LIBRARY_LIST_INPUT, filters} or the search input {query, limit: 20, filters}. The filters key is present only when at least one chip is active, so the no-chip inputs and hydration keys are byte-identical to sprint 09. Each input object is passed to its island as a prop.
  - LibraryData and LibrarySearchData build the chip groups from the server facets, in the order Category · Research type · Status · Share state. Category and research type labels are the stored values verbatim, status labels are capitalized as today, and the share options are Shared (shared) and Unshared (unshared). List rows get kind = categoryToKind(row.category), replacing the constant.
  - resultCount = {shown: documents.length, total: totalCount (list) | totalResults (search)}, rendered in every online state (zero results included) as data-testid="library-result-count". Text: when shown === total, `1 document` if total is 1, otherwise `{total} documents` (`35 documents`, `20 documents`, `7 documents`, `0 documents`); when shown < total, `{shown} of {total} documents` (`50 of 200 documents`, `50 of 104 documents`, `50 of 68 documents`).
  - LibraryScreen: chips are single-select per group; a new chip replaces that group's value, and pressing the active chip clears it. Clear filters renders whenever any chip or q is set and calls router.replace(pathname) once, dropping every chip AND q. The empty-archive state renders only when there is no chip, no q, and totalCount is 0. A filtered-empty result reads `Nothing matches these filters.`, never an empty quoted query. The shared-audit row variant renders only when publicSince is known, so no row can read `Public since undefined`. the no-matches line is exactly `Nothing matches these filters.` when chips are set and q is empty; `Nothing matched "{q}".` when q is set and no chip is; and `Nothing matched "{q}" with these filters.` when both are set. It always renders inside EmptyState variant no-matches, whose `Clear filters` button calls the same single router.replace(pathname). FilterChipBar: each group wrapper div gains `flex-wrap`, and its ToggleGroup gets className `flex-wrap`, so the 19-chip Category group wraps inside the bar and the page never scrolls sideways.
  - Product hooks: data-testid="library-result-count" on the count, with aria-live="polite" and NO data-shown/data-count attributes (withdrawn); data-testid="library-clear-filters" on the bar's Clear filters link, whose visibility comes from a new optional FilterChipBar prop `clearable` (the screen passes true when any chip or q is set; it defaults to today's chips-only rule); and data-document-id on each LibraryRow through a new optional documentId prop. The count text comes from one small formatter used by LibrarySearchBar, following the ruled copy exactly: shown === total gives `1 document` when total is 1, otherwise `{total} documents`; shown < total gives `{shown} of {total} documents`.
- consumes:
  - LIB10-004 documents.list/search contract
  - LIB09-004 probe-first /library page, uncontrolled LibrarySearchBar (key={query}), and the HydrationBoundary input-identity discipline (packages/web/app/(app)/library/page.tsx:38-144)
  - EmptyState variants `empty-archive` and `no-matches` as landed (packages/web/components/molecules/EmptyState.tsx:55-101), unchanged

**Boundary contracts:**

- Every predicate runs server-side. The client never filters, counts, or derives facets from loaded rows.
- The URL is the single source of chip and query state (10-routing Persistence); no useState mirrors it.
- No new device round trip on either path; the device.status probe and failure branches stay as landed.
- New component props are optional unless every caller is in this task's write set; LibraryScreen.stories.tsx keeps compiling.
- Before review, re-run sprint 07's UC-SHELL-01 flow and sprint 08's UC-SHELL-02/empty-and-unreachable-are-different-renders flow in their own worlds, plus both sprint-09 flows in the search world. Record green evidence under .tmp/LIB10-005/.
- frontend-designer co-signs the review of the folded DESIGN10-001 asks before merge: single-select groups, the count in every online state, Clear filters also clearing q, the empty-archive vs filtered-empty split and its copy, the 19-chip Category group wrapping without overflow at 1440px, and the shared-audit line omitted when publicSince is absent. Any copy it changes (count text, value labels, empty copy) updates gate steps 15-22 in the same change. Tokens only (border-primary, text-primary, bg-primary, text-muted-foreground, text-ui-sm, rounded-full), no hex.
- ADDED: single-select is native. FilterChipBar drops `multiple` from its ToggleGroup, so onValueChange yields [] or [value]; LibraryScreen deletes that facet param and, when a value is present, appends it (the URLs in gate steps 16-19 follow from this).
- ADDED: a chip group with zero options is not rendered; the Share state group (fixed Shared/Unshared) renders whenever the archive is non-empty; the empty archive (no chip, no q, totalCount 0) renders no chip bar, exactly as today, so sprint 08's empty-archive render is unchanged.
- ADDED: packages/web/lib/trpc/client.ts is not edited; the page spreads LIBRARY_LIST_INPUT ({limit: 50}) and adds filters only when a chip is set, and the procedure default limit (25) stays untouched.
- ADDED: the device-asleep and auth-failed branches of page.tsx keep passing facets=[] and totalCount 0 as landed; chips surviving device sleep belong to a holdout scenario, not this task.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (steps 15-22; declared deviations; the ruled count and empty-state copy)
- .spec/prds/web-client/10-technical-requirements/10-routing.md (/library: server shell + client island; Persistence in URL searchParams)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md (documents.list and documents.search: filters, totalCount, facets)
- .spec/prds/web-client/designs/concepts/Library.dc.html (library-dc/01: groups divided by hairlines; Clear filters link at the right; count beside the search box)
- packages/web/AGENTS.md (read node_modules/next/dist/docs/ first)
- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md (Human Testing Gate steps 15-22: the literal count, chip, URL, and zero-state strings this task must render)
- packages/web/components/molecules/FilterChipBar.tsx:30-89 (the groups at 41-76, ToggleGroup `multiple` at 51, pressed classes at 60-66, Clear filters link at 77-86)
- packages/web/components/ui/toggle-group.tsx:22-56 (ToggleGroup root classes at 44: `flex w-fit flex-row`, no wrap; consumed, never edited)
- node_modules/@base-ui/react/toggle-group/ToggleGroup.js:31,48-60 (multiple defaults to false; single mode sets [value] or [] on unpress) and node_modules/@base-ui/react/toggle/Toggle.js:77 (aria-pressed)
- packages/web/components/molecules/LibrarySearchBar.tsx:38-89 (count slot at 73-77, input remount key at 52-59, Clear search X at 60-71)
- packages/web/components/screens/LibraryScreen.tsx:45-160 (URL read at 57-61, pushParams at 63-66, chip write at 75-80, clear at 82-86, count prop at 112-114, FilterChipBar at 117-125, empty branches at 127-136, audit variant at 153)
- packages/web/components/molecules/EmptyState.tsx:61-67,79-101 (no-matches title, description, and `Clear filters` action; data-testid at 83; children slot at 98)
- packages/web/components/organisms/LibraryRow.tsx:59-94 (data-testid at 71, share dot at 74-76, shared-audit line at 83-94)
- packages/web/components/molecules/ShareStatePip.tsx:52-64 (the dot variant: bg-success when shared, border-border-strong when unshared)
- packages/web/lib/device-status-copy.ts:1-29 (precedent: one definition site for pinned copy)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:41,76,94,214 (--muted-foreground for result counts, --text-ui-sm for chrome, --radius-pill for chips and pips only, toggle-group usage)
- .spec/prds/web-client/design/reference/library-dc/01.png (active chips with amber outline, count right of the search input, Clear filters link at the far right)
- .spec/prds/web-client/design/reference/library-dc/02.png (the Shared chip as a filled amber pill in the audit state)
- .spec/prds/web-client/design/reference/library-dc/04.png (the no-matches panel with pressed chips above it and a Clear filters button)
- .spec/prds/web-client/design/reference/library-dc/03.png (the empty-archive panel, which must stay distinct from no-matches)

**Interaction notes:**

- PAGE: await searchParams and take the first value of q, category, type, status, and share; map share to isPublic only for shared/unshared; build filters with only the defined keys and attach it to the input only when non-empty; pass the exact input object to LibraryData or LibrarySearchData. ISLANDS: map facets.category/researchType/status to FilterFacet[] keyed category/type/status (labels verbatim; status first letter capitalized), append the fixed share facet {key: 'share', label: 'Share state', options: Shared (shared), Unshared (unshared)}, drop groups with no options, and render no chip bar for the empty archive. COUNT: resultCount {shown: rows.length, total: totalCount | totalResults} whenever deviceStatus is online; one formatter in LibrarySearchBar renders the ruled copy. SCREEN: handleFiltersChange(key, next) deletes the key and appends next[0] when present; clearAll = router.replace(pathname) for both the bar link (clearable = any chip or q) and the EmptyState action. Empty branches: empty-archive iff no chip, no q, and totalCount 0; otherwise no-matches with the ruled line in its children. TRAPS: (1) React SSR splits the count text with <!-- --> comments, so HTML greps strip them first (LIB09-004); (2) React escapes the quotes in `Nothing matched "latency" with these filters.` as &quot; in HTML; (3) the uncontrolled input only clears because key={query} remounts it, so clearing q must change that key; (4) the island's background refetch must use the same input object, or it breaks hydration and sprint 09's wire window; (5) two `Clear filters` controls coexist on a filtered-empty page, so the bar link carries data-testid library-clear-filters and the panel button is reached through empty-state-no-matches.
- PRESSED vs UNPRESSED: a chip is pressed exactly when Base UI sets aria-pressed="true"; styling hangs only off that attribute. Unpressed: `rounded-full border border-transparent px-3` with the default toggle text. Pressed: `aria-pressed:border-primary aria-pressed:text-primary` (the amber outline). The Share state `Shared` chip, when pressed, is the one filled pill: `aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground` (emphasizedOption, FilterChipBar.tsx:56-66). Keep the existing `aria-pressed:bg-transparent` so no other pressed chip fills. No new colour or radius; pill radius stays licensed for chips and pips only.
- SINGLE-SELECT: remove `multiple` from the ToggleGroup (FilterChipBar.tsx:51). Base UI then reports [value] on press and [] on unpress, so pressing a second chip in a group replaces the first (the URL carries at most one value per key), and pressing the pressed chip clears that group. onValuesChange keeps its array signature; LibraryScreen's handleFiltersChange (75-80) already deletes then appends, so it needs no shape change.
- WRAP AT 1440px: add `flex-wrap` to the per-group wrapper div (FilterChipBar.tsx:43-46) and pass className="flex-wrap" to that group's ToggleGroup. Without both, the group's minimum width is the sum of its chips, and the 19-chip Category group runs off the content column. With both, Category breaks across two or more lines inside the bar, the page has no horizontal scrollbar (documentElement.scrollWidth <= clientWidth), and the next group starts on its own line. The group's left hairline (`border-border border-l pl-3`) stays on the group's leading edge; a hairline at the start of a wrapped line is accepted. Keep the outer bar `flex flex-wrap items-center gap-3`.
- LABELS AND ORDER: group aria-labels, in order, are `Category`, `Research type`, `Status`, `Share state`. Category and research-type option labels are the stored values verbatim (`deep-research`, `research`, `deep`). Status labels capitalize the first letter only (`Published`, `Draft`, `Archived`). Share options are `Shared` (value shared) and `Unshared` (value unshared). Options come from the server facets, so the bar keeps the same shape when a chip empties the result, on the search path, and in the zero state.
- COUNT PLACEMENT: the count stays in the LibrarySearchBar row, right of the search input group (the slot at LibrarySearchBar.tsx:73-77, library-dc/01), as muted chrome (`text-muted-foreground`, `text-ui-sm`; the existing InputGroupText styling is acceptable). It carries data-testid="library-result-count" and aria-live="polite", and no data-count or data-shown attributes. It renders in EVERY online state, including zero results and the no-query list path, and never while the device banner is showing. Its text comes from one formatter: shown === total gives `1 document` when total is 1, otherwise `{total} documents` (`0 documents`, `35 documents`, `20 documents`, `7 documents`); shown < total gives `{shown} of {total} documents` (`50 of 200 documents`, `50 of 104 documents`, `50 of 68 documents`).
- TWO CLEAR FILTERS CONTROLS, ONE BEHAVIOUR: (1) the bar link, `Button variant="link" size="sm"` with `ml-auto`, is the last item in the chip bar and carries data-testid="library-clear-filters"; it is visible when the new optional `clearable` prop is true, which the screen passes when any chip OR q is set; when clearable is undefined it falls back to today's chips-only rule. (2) The no-matches panel's `Clear filters` button is EmptyState's own action. Both call the same handler, which runs router.replace(pathname) exactly once and drops every chip AND q, so the address bar reads the bare `/library` and the uncontrolled search input remounts empty through key={query}. In the zero state both controls are on screen at once, which is intended; the label literal is `Clear filters` in both places.
- NO-MATCHES PANEL COPY: whenever rows are empty and any chip or q is set, render EmptyState variant `no-matches` unchanged (title `No matches`, description `Try a different phrase, or clear filters to see the full archive.`, button `Clear filters`) with exactly one children line in `text-muted-foreground text-sm`, as today at LibraryScreen.tsx:131-135. The line is `Nothing matches these filters.` when chips are set and q is empty; `Nothing matched "{q}".` when q is set and no chip is; and `Nothing matched "{q}" with these filters.` when both are set. The empty-archive variant (`The archive is empty`) renders only when there is no chip, no q, and totalCount is 0. An empty quoted query `Nothing matched "".` must be impossible.
- SHARED-AUDIT GUARD: the row uses variant `shared-audit` only when the Shared chip is pressed, the row is shared, AND publicSince is a non-empty string; otherwise it keeps `snippet`. No row may render `Public since undefined` or a bare `Public since `. Rows under the Shared chip therefore look like ordinary snippet rows with a filled green dot (bg-success, ShareStatePip.tsx:58) until a later sprint supplies publicSince (UC-SHARE-02, deferred journey j-audit-and-revoke).
- ROW HOOK: LibraryRow gains an optional documentId prop rendered as data-document-id on the Item root, next to data-testid="library-row" (LibraryRow.tsx:71). ChatsScreen's call site stays untouched because the prop is optional.
- KEYBOARD (advisory, not gate-blocking): chips are Tab-reachable per group, with arrow-key roving inside a group (Base UI loopFocus), and Space or Enter toggles. After either Clear filters control, the activated control unmounts or the panel disappears. Prefer landing focus on the search input rather than leaving it on <body>; if that is not done in this task, record it as a FIX-channel follow-up in the handoff.

**Design review checklist (frontend-designer co-signs):**

- Single-select: `multiple` is gone from FilterChipBar's ToggleGroup. On a held search stack, pressing `research` while `deep-research` is pressed leaves exactly one Category chip pressed and `?category=research` in the URL (gate step 17). Pressing a pressed chip unpresses it and removes its key.
- Pressed styling: pressed chips show the primary-token outline, and only the pressed `Shared` chip is a filled bg-primary pill. Unpressed chips have transparent borders. There are no new colour classes, and grep shows no hex or rgb in the diff.
- Wrap: at a 1440x900 viewport on unfiltered /library, the Category group's chips occupy at least two rows, document.documentElement.scrollWidth equals clientWidth, and the four groups keep the order Category, Research type, Status, Share state (gate step 15). components/ui/** is untouched.
- Labels: `deep-research`, `research`, and `deep` render verbatim; `Published` is capitalized; the share chips read `Shared` and `Unshared`; the group aria-labels match the four group names exactly.
- Count: data-testid="library-result-count" with aria-live="polite", no data-count or data-shown, muted chrome right of the search input. The literal texts `50 of 200 documents`, `1 document`, `50 of 104 documents`, `50 of 68 documents`, `35 documents`, `20 documents`, `7 documents`, and `0 documents` each appear at the steps SPRINT.md names (15-22). The count is present with no query and absent under the device-unreachable banner.
- Clear, bar link: data-testid="library-clear-filters"; hidden on bare /library; visible with only q set; one click from `?category=research&type=deep&status=published&q=latency&share=shared` lands on exactly `/library` with an empty input, no pressed chip, and `50 of 200 documents` (gate step 20).
- Clear, panel button: at `/library?category=deep-research&share=unshared` the panel shows `No matches`, `Nothing matches these filters.`, and a `Clear filters` button, with both chips pressed and the count `0 documents` (step 21). One click on the panel button lands on exactly `/library` with `50 of 200 documents` (step 22).
- Zero-state copy: the three line variants are exact, including the curly-free straight quotes around {q}. `The archive is empty` never appears while any chip or q is set, and sprint 08's empty-world render (no chip, no q, total 0) still shows the empty-archive variant.
- Shared-audit guard: with Shared pressed (step 19), no row text contains `undefined` or ends in `Public since`, and rows keep their snippet or date line and the filled green dot.
- Chips persist: with q=latency set (step 18), all four groups are still rendered, with `research`, `deep`, and `Published` pressed; in the zero state (step 21) the chip bar is still rendered.
- Stories: LibraryScreen.stories.tsx compiles and shows at least a chips-plus-query state and a filtered-zero state using real vocabulary values (not infra/deep/done); `pnpm sandbox:capture` exits 0.
- Regression: .tmp/LIB10-005/ holds green evidence for sprint 07's UC-SHELL-01 flow, sprint 08's empty-and-unreachable flow, and both sprint-09 flows, as the boundary contract requires.

**Design pattern (frontend-designer):** The URL is the only state, and presentation is prop-driven. LibraryScreen reads chips and q from useSearchParams, writes every change through one router.replace helper, and passes plain values and callbacks down. FilterChipBar and LibrarySearchBar render only what they are given (values, clearable, the count), and EmptyState carries the variant copy with one children line. All pinned copy is produced in one place, following the DEVICE_STATE_COPY precedent, and styling uses tokens only.
— source `packages/web/components/screens/LibraryScreen.tsx:57-86`; anti-pattern: Mirroring chips or the query in useState; deriving chip options, counts, or the zero state from the rows just returned; filtering or sorting rows in the client; a second Clear handler that clears only chips or only q; putting the count behind `query ?` (LibraryScreen.tsx:112-114 today); editing components/ui/toggle-group.tsx to get wrapping; hex/rgb literals, off-scale text sizes, or pill radius on anything but chips and pips.

**Pattern:** Probe-first Server Component page, one HydrationBoundary, and one client island per path, with URL searchParams as the only chip and query state (LIB09-004)

**Pattern source:** `packages/web/app/(app)/library/page.tsx:38-144; packages/web/components/library/LibraryData.tsx:151-180; packages/web/components/screens/LibraryScreen.tsx:53-86`

**Anti-pattern:** Filtering, counting, or deriving facets from loaded rows in the client; mirroring chip state in useState; a second device round trip for facets; rendering `Public since undefined`, `1 of 1 documents`, or an empty quoted query; editing components/ui to make the chips wrap.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **RED evidence (before any edit)**: `` hold library_facet_world_held_stack (gate steps 1-3, with LIB10-004 landed); mint operator_session_jar; walk gate steps 15-22 in Chrome and save each page with `curl -sS -b /tmp/s10-jar '<url>' > .tmp/LIB10-005/red/<name>.html` `` — step 15 shows no count and only the Status and Share state groups; `?category=deep-research` renders the same 50 unfiltered rows; `?category=deep-research&share=unshared` shows 50 rows and no `No matches`; screenshots and HTML saved under .tmp/LIB10-005/red/
- **GREEN walk (gate steps 15-22)**: `walk gate steps 15-22 literally in Chrome against the held facet world` — every literal matches: `50 of 200 documents`, `1 document`, `50 of 104 documents`, `50 of 68 documents`, `35 documents`, `20 documents`, `7 documents`, `0 documents`, `No matches`, `Nothing matches these filters.`; both one-click clears land on `http://127.0.0.1:8788/library`; no horizontal scrollbar; screenshots under .tmp/LIB10-005/green/
- **Server-rendered copy**: `for u in '/library' '/library?category=deep-research' '/library?category=deep-research&share=unshared' '/library?category=deep-research&share=unshared&q=latency'; do echo "== $u"; curl -sS -b /tmp/s10-jar "http://127.0.0.1:8788$u" | sed 's/<!-- -->//g' | grep -oE '[0-9]+( of [0-9]+)? documents?|Nothing match[^<]*' | sort -u; done` — per URL: `50 of 200 documents`; `1 document`; `0 documents` and `Nothing matches these filters.`; `0 documents` and `Nothing matched &quot;latency&quot; with these filters.`
- **Typecheck**: `pnpm --filter @holocron/web run typecheck` — exit 0
- **Lint (explicit files; the package-wide lint is red on pre-existing files, LIB09-004)**: `cd /Users/justinrich/Projects/holocron/packages/web && ../../node_modules/.bin/biome check 'app/(app)/library/page.tsx' components/library/LibraryData.tsx components/screens/LibraryScreen.tsx components/screens/LibraryScreen.stories.tsx components/molecules/LibrarySearchBar.tsx components/molecules/FilterChipBar.tsx components/organisms/LibraryRow.tsx` — exit 0
- **Regression: sprint 09 flows (facet world)**: `the two sprint-09 run_cmds exactly as gate steps 33 and 34 write them` — exit 0 and `1 passed` for each; logs saved under .tmp/LIB10-005/regression/
- **Regression: sprint 07 flow (default world)**: `hold default_world_held_stack (gate step 35), then run the gate step 36 command` — exit 0 and `1 passed`; /library still lists 19 rows; then re-hold the facet world
- **Regression: sprint 08 empty-vs-unreachable (empty world)**: `the run_cmd of UC-SHELL-02/empty-and-unreachable-are-different-renders from .spec/prds/web-client/tasks/sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive/human-flows.json, on the stack that flow documents (E2E_SEED_MODE=empty, external origin with its pidfile)` — exit 0 and `1 passed`: the empty archive still renders [data-testid="empty-state-empty-archive"] with 0 rows and no chip bar
- **AC and TC proof (after waves E and F)**: `neither spec exists in wave D, so the wave-D review runs only the gates above; after LIB10-006 lands, run the flow-1 run_cmd (AC-1..AC-3, TC-1..TC-5); after LIB10-007 lands, run the flow-2 run_cmd (AC-4, AC-5, TC-6, TC-7), both on the held facet world` — exit 0 and `1 passed` for each; LIB10-005 is not done until both pass
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: Route searchParams, RSC prefetch, and client islands are nextjs work, following sprint 09's UI task (LIB09-004, nextjs). ADOPTED from nextjs-planner's LIB10-004, with one mcp-planner amendment: the count's total is the procedure's own number (list totalCount; search totalResults), not an archive total inside facets, because the tool contract carries no such field. The count, label, and share-value literals follow the frontend-designer copy ruling that nextjs-planner ratified in fusion round 2; DESIGN10-001 is folded in here, and frontend-designer co-signs the review.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB10-004 · blocks: LIB10-006, LIB10-007
- parallel: none (sole wave-D task)
- notes: Consumes LIB10-004's list/search contract. Owns no locked flow. It lands in wave D, before either flow spec exists, so its AC and TC proofs run only later: AC-1..AC-3 after LIB10-006 (wave E), AC-4..AC-5 after LIB10-007 (wave F). frontend-designer co-signs the review.

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-validation-gates/README.md

## NOTES

- human_test_hook: Gate steps 15-20 and the two zero-state steps 21-22: `50 of 200 documents` becomes `1 document` under the deep-research chip. The chain reads `50 of 104 documents` → `50 of 68 documents` → `35 documents`, the query reads `20 documents`, and Shared reads `7 documents`. One Clear filters click lands on the bare /library URL. `/library?category=deep-research&share=unshared` shows `No matches` / `Nothing matches these filters.` / `0 documents`, and its panel button restores `50 of 200 documents` in one click.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-005",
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
  "operator_session_jar": {
   "description": "A curl cookie jar holding a real operator session, for server-rendered HTML checks against the held Worker",
   "seed_method": "public_api",
   "records": [
    "`curl -sS -c /tmp/s10-jar -H 'Origin: http://127.0.0.1:8788' -H 'content-type: application/json' -d '{\"email\":\"operator@holocron.local\",\"password\":\"holocron-e2e-operator\"}' http://127.0.0.1:8788/api/auth/sign-in/email` answers HTTP 200"
   ]
  },
  "default_world_held_stack": {
   "description": "The default 19-document world held on the same private database (every standing document public, research_type NULL, status published)",
   "seed_method": "cli",
   "records": [
    "stack: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `seed gate passed ... (documents=19 document_assets=6)` (gate step 35)",
    "after using this fixture, re-hold library_facet_world_held_stack (gate steps 3-5) before any sprint-10 flow run"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "Server facets render four single-select chip groups, and a chip narrows the list server-side (the deep-research gate leg and the research -> deep -> Published chain)",
   "given": "library_facet_world_held_stack is held and signed_in_operator_browser is on http://127.0.0.1:8788/library",
   "when": "the operator presses Category `deep-research`, then Category `research` (it replaces deep-research), Research type `deep`, and Status `Published`, reading the count after each press",
   "then": "the open page reads `50 of 200 documents` with four groups (Category, Research type, Status, Share state) and a wrapping 19-chip Category group; deep-research reads `1 document` with exactly document 2 rendered; the chain reads `50 of 104 documents`, `50 of 68 documents`, then `35 documents`, each equal to the Postgres count under the same predicates, with one chip pressed per group",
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
      "the chips stay decorative (today's state): page.tsx ignores category/type/status/share, so the same static 50-row page renders and the count is unchanged after every press",
      "facets are still derived from the 50 loaded rows, so the `Category` and `Research type` groups are absent and no `deep-research` chip exists to press",
      "a hardcoded count or the rendered row length is shown instead of the procedure's totalCount (`50 of 50 documents` where Postgres says 104)",
      "the client filters the loaded 50-row page instead of sending filters, so 104 and 68 can never appear",
      "the ToggleGroup keeps `multiple`, so `deep-research` and `research` stay pressed together and the URL carries two category params"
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
        "open http://127.0.0.1:8788/library at the Desktop Chrome viewport after the real-form sign-in"
       ]
      },
      "end_state": {
       "must_observe": [
        "count text `50 of 200 documents` in [data-testid=\"library-result-count\"]",
        "exactly 4 chip groups in the order `Category`, `Research type`, `Status`, `Share state`",
        "19 chips in the `Category` group, including `deep-research`, wrapping onto more than 1 line",
        "document.documentElement.scrollWidth == clientWidth (no horizontal overflow)",
        "50 [data-testid=\"library-row\"] elements"
       ],
       "must_not_observe": [
        "only 2 chip groups (`Status`, `Share state`), the row-derived bar of today",
        "no count element on the no-query page",
        "a horizontal scrollbar on the page"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "press the `deep-research` chip in the `Category` group once"
       ]
      },
      "end_state": {
       "must_observe": [
        "URL `http://127.0.0.1:8788/library?category=deep-research`",
        "count text `1 document`",
        "1 rendered row whose data-document-id is document 2, titled `E2E Document 2 (deep-research)`"
       ],
       "must_not_observe": [
        "`50 of 200 documents` still shown after the press (chip ignored)",
        "`1 of 1 documents`",
        "an empty result list for a satisfiable chip"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "press `research` in `Category`",
        "press `deep` in `Research type`",
        "press `Published` in `Status`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`50 of 104 documents` at `?category=research`",
        "`50 of 68 documents` at `?category=research&type=deep`",
        "`35 documents` at `?category=research&type=deep&status=published`",
        "35 rendered rows",
        "exactly 1 pressed chip in each of the 3 groups"
       ],
       "must_not_observe": [
        "`deep-research` and `research` both aria-pressed=`true`",
        "a count unchanged after any press",
        "`35 of 35 documents`",
        "0 rendered rows"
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
   "description": "Chips survive a query on the search path, the count follows the query, and Shared narrows the combined view to its public rows",
   "given": "the chain state from AC-1 (`35 documents` at `http://127.0.0.1:8788/library?category=research&type=deep&status=published`)",
   "when": "the operator types `latency` into [data-testid=\"library-search-input\"], presses Enter, then presses `Shared` in the Share state group",
   "then": "the URL becomes `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`, the three chips stay pressed, and the count reads `20 documents`; after Shared the URL ends `&q=latency&share=shared`, the count reads `7 documents`, 7 rows render, and no row text contains `undefined`",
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
      "the search path still passes facets=[] (today's LibraryData.tsx:174), so every chip vanishes once a query is typed",
      "the search input omits filters, so the query runs over all 200 documents and Shared leaves the count unchanged at `20 documents`",
      "the shared-audit row variant renders without publicSince and prints `Public since undefined`",
      "a stale count: the page keeps the list total (`35 documents`) after the query"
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
        "press `research`, `deep`, and `Published`",
        "type `latency` into [data-testid=\"library-search-input\"] and press Enter"
       ]
      },
      "end_state": {
       "must_observe": [
        "URL `http://127.0.0.1:8788/library?category=research&type=deep&status=published&q=latency`",
        "`research`, `deep`, and `Published` still aria-pressed=`true` (3 chips)",
        "count text `20 documents`",
        "20 rendered rows"
       ],
       "must_not_observe": [
        "`35 documents` after the query (stale count)",
        "0 pressed chips after the query",
        "`20 of 20 documents`"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "press `Shared` in the `Share state` group"
       ]
      },
      "end_state": {
       "must_observe": [
        "URL ending `&q=latency&share=shared`",
        "count text `7 documents`",
        "7 rendered rows",
        "0 rows whose text contains `undefined`"
       ],
       "must_not_observe": [
        "`Public since undefined`",
        "`20 documents` still shown after Shared (share filter dropped)",
        "an empty result list"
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
   "description": "Share state alone narrows the whole archive: Shared yields 26 public documents, Unshared yields 174 private ones",
   "given": "library_facet_world_held_stack is held and a fresh /library page is open",
   "when": "the operator presses `Shared`, then `Unshared` (it replaces Shared)",
   "then": "`26 documents` with 26 rows at `?share=shared`, then `50 of 174 documents` at `?share=unshared` with all 50 rendered rows private in Postgres",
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
      "the share param is ignored, so the count stays unchanged at `50 of 200 documents`",
      "isPublic is omitted on the way to the device, so Unshared lists public documents",
      "both Shared and Unshared stay pressed (multi-select), a state the filters object cannot express",
      "a hardcoded or client-counted total replaces totalCount"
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
        "open http://127.0.0.1:8788/library",
        "press `Shared`",
        "press `Unshared`"
       ]
      },
      "end_state": {
       "must_observe": [
        "count text `26 documents` at `?share=shared`",
        "26 rendered rows",
        "count text `50 of 174 documents` at `?share=unshared`",
        "50 rendered rows, each with `is_public = false` in Postgres"
       ],
       "must_not_observe": [
        "`50 of 200 documents` after a share press",
        "a public row under `Unshared`",
        "both `Shared` and `Unshared` pressed",
        "an empty result list"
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
   "description": "One Clear filters click drops every chip and the query and restores the unfiltered archive",
   "given": "library_facet_world_held_stack; the operator has pressed Category `research`, Research type `deep`, Status `Published`, and Share state `Shared` and searched `latency` (7 rows)",
   "when": "the operator clicks [data-testid=\"library-clear-filters\"] exactly once",
   "then": "the URL is exactly `http://127.0.0.1:8788/library`, no chip is pressed, the search input is empty, the count reads `50 of 200 documents`, and 50 rows render",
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
      "clear deletes only the four facet params and leaves `q=latency` (today's handleClearAll, LibraryScreen.tsx:82-86)",
      "the Clear filters link is absent when only `q` is set",
      "chips reset visually while the rendered request is unchanged (the count and rows are asserted, not only pressed state)",
      "the uncontrolled search input keeps `latency` because it is not remounted"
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
        "press `research`, `deep`, `Published`, and `Shared`",
        "type `latency` and press Enter",
        "click [data-testid=\"library-clear-filters\"] once"
       ]
      },
      "end_state": {
       "must_observe": [
        "before the click: 4 pressed chips and count text `7 documents`",
        "URL exactly `http://127.0.0.1:8788/library`",
        "count text `50 of 200 documents`",
        "50 rendered rows",
        "search input value length 0 (was `latency`)"
       ],
       "must_not_observe": [
        "`q=latency` left in the URL",
        "any aria-pressed=`true` chip after the click",
        "an empty result list after clearing",
        "a second click needed"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "A filter-emptied view names itself as No matches with the ruled line, and its panel button clears everything in one click",
   "given": "library_facet_world_held_stack (document 2, the only deep-research row, is public)",
   "when": "the operator opens `/library?category=deep-research&share=unshared` and clicks the `Clear filters` button inside [data-testid=\"empty-state-no-matches\"] once",
   "then": "the view shows 2 pressed chips, `0 documents`, `No matches`, and `Nothing matches these filters.`; after the click the URL is `http://127.0.0.1:8788/library` with `50 of 200 documents` and 50 rows",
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
      "the empty-archive variant (`The archive is empty`) renders for a filtered empty result (today's LibraryScreen.tsx:127 branch keyed on totalCount 0)",
      "the no-matches line echoes an empty query (`Nothing matched \"\".`)",
      "the count is absent on a zero result",
      "the panel button is a no-op or clears only the chips"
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
        "open http://127.0.0.1:8788/library?category=deep-research&share=unshared"
       ]
      },
      "end_state": {
       "must_observe": [
        "`deep-research` and `Unshared` aria-pressed=`true` (2 chips)",
        "count text `0 documents`",
        "heading `No matches` in [data-testid=\"empty-state-no-matches\"]",
        "line `Nothing matches these filters.`",
        "a `Clear filters` button inside that panel"
       ],
       "must_not_observe": [
        "`The archive is empty`",
        "`Nothing matched \"\"`",
        "any rendered row",
        "[data-testid=\"empty-state-empty-archive\"]"
       ]
      }
     },
     {
      "start_ref": "library_facet_world_held_stack",
      "action": {
       "actor": "user",
       "steps": [
        "click the panel's `Clear filters` button once"
       ]
      },
      "end_state": {
       "must_observe": [
        "URL exactly `http://127.0.0.1:8788/library`",
        "count text `50 of 200 documents`",
        "50 rendered rows"
       ],
       "must_not_observe": [
        "`share=unshared` or `category=deep-research` left in the URL",
        "`No matches` still shown",
        "an empty result list"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "With no chip set, page.tsx passes the list island exactly {limit: 50} and the search island exactly {query, limit: 20}; the filters key appears only when at least one of category/type/status/share is set.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "FilterChipBar no longer passes `multiple` to its ToggleGroup, and each group wrapper and ToggleGroup carry `flex-wrap`; pressing a second chip in a group replaces the first in the URL.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The count formatter yields `1 document` for (1,1), `35 documents` for (35,35), `0 documents` for (0,0), and `50 of 200 documents` for (50,200), and the count renders in every online state.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The shared-audit variant renders only when publicSince is defined; no rendered row contains `undefined`.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "share=shared maps to isPublic true, share=unshared maps to false, and any other share value is dropped from filters.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep \"UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query\"",
   "maps_to_ac": "AC-3",
   "test_type": "e2e"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The bar's Clear filters link shows when any chip or q is set (`clearable`) and calls router.replace(pathname) once; the EmptyState panel button calls the same handler.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
   "maps_to_ac": "AC-4",
   "test_type": "e2e"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "empty-archive renders only with no chip, no q, and totalCount 0; otherwise the no-matches line is exactly one of `Nothing matches these filters.`, `Nothing matched \"{q}\".`, or `Nothing matched \"{q}\" with these filters.`.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/clear-all-in-one-action.spec.ts --project=chromium --grep \"UC-LIB-02/everything-clears-in-one-action\"",
   "maps_to_ac": "AC-5",
   "test_type": "e2e"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-005",
  "commit_sha": "6f87062c7ac0cc55afde83193707f3da44d61cc4",
  "done": "LIB10-005 landed the /library filter-chip wiring at 08fd374c0794a903c29ddaaa0d2d6009fa39a736 (page.tsx composes the filters object from URL chip params with the no-chip byte-identity rule and passes the exact input to each island; LibraryData/LibrarySearchData map server facets into the four single-select wrapping chip groups and give list rows their real kind; LibrarySearchBar renders the ruled count via one formatter in every online state; LibraryScreen runs one router.replace(pathname) for both Clear filters controls, splits empty-archive from the three ruled no-matches lines, and guards the shared-audit variant on publicSince; LibraryRow carries data-document-id) with evidence at 6f87062c (RED server-rendered walk under .tmp/LIB10-005/red/, a 31/31-assertion real-Chrome walk of gate steps 15-22 with screenshots under .tmp/LIB10-005/green/, and five regression flows all `1 passed` under .tmp/LIB10-005/regression/), merged to main as cb71e9bb37c329e35c8f72a4da03b60c8af10349.",
  "deviations": [
    "LibraryData derives its filter/facet types from inferRouterInputs/inferRouterOutputs<AppRouter> (its file's existing pattern, packages/web/components/library/LibraryData.tsx:7-8) instead of importing DocumentFilters/DocumentFacets from server/device/mcp inside a client component; page.tsx, a server file, imports the type from server/device/mcp as the LIB10-004 handoff directed.",
    "The bare-empty chip-bar suppression lives in LibraryScreen keyed on the same no chip + no q + totalCount 0 condition as the empty-archive branch (packages/web/components/screens/LibraryScreen.tsx:108-111), because the server facets are archive-wide and the islands must keep passing them so the filtered-empty zero state still renders the bar.",
    "LibraryData gained a REQUIRED `input` prop rather than an optional one — its only caller is page.tsx, which is inside this task's write set, so the capability chain's optional-prop rule did not apply."
  ],
  "concerns": [
    "The q-only no-matches line `Nothing matched \"{q}\".` is unreachable in this world (the device's vector leg has no floor, so every query returns page-sized rows) — its correctness rests on code reading at packages/web/components/screens/LibraryScreen.tsx:135-139, never on an observed render, and no spec exercises it.",
    "The advisory focus follow-up from the task was not done: after either Clear filters control, focus falls to <body> instead of the search input — the task says to record this as a FIX-channel item, and it is now recorded here.",
    "The 19-chip Category wrap and scrollWidth==clientWidth were verified only at 1440x900; smaller viewports rely on the same flex-wrap classes unverified."
  ],
  "findings": [
    "The held-stack worker serves a BUILT vinext bundle — code changes never hot-reload; iterate by closing the hold (kill the `sleep 7200` feeding stdin) and re-running `E2E_SEED_MODE=search ... pnpm e2e:web --no-playwright --hold`, about 30-60s per cycle including the reseed.",
    "Sprint-08's empty-vs-unreachable flow is ONE world-adaptive test with two legs: run A needs E2E_SEED_MODE=empty inside the Playwright invocation plus the `\" run A\"` grep suffix against the EMPTY stack, while run B (the human-flows run_cmd) uses the bare grep, NO E2E_SEED_MODE, against the full corpus — the bare grep on the empty stack fails closed with the 'full corpus was expected' error.",
    "Run B's origin must be EXTERNAL: the harness's watchChildDeath tears down the whole stack within ~500ms if its own origin dies (scripts/lib/e2e-web/harness.mjs:1493-1516), and in E2E_ORIGIN_MODE=external the boot's hostile-boundary verify additionally requires the hand-booted origin to carry HOLO_ORIGIN_REQUEST_LOG=1 with HOLO_ORIGIN_REQUEST_LOG_PATH=.tmp/e2e-web/logs/origin-request-log.jsonl (the platform appends per record via appendFileSync, so boot order versus the harness's resetLogs does not matter) — without it the hold exits 6 at verify.",
    "Running the sprint-07 flow dirties tracked evidence files under .tmp/sprint-07-*/e2e-evidence/ that sit outside every task's write set; leave them uncommitted rather than scooping them into a scope commit.",
    "The two Clear filters controls provably coexist on the filtered-empty page exactly as the task's trap note predicted, and the uncontrolled search input clears only through the key={query} remount — both one-click clears landed on exactly http://127.0.0.1:8788/library with the input emptied."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's regression gate named only sprint-08's run-B run_cmd; writing the two-leg choreography (run-A grep suffix and env, external-origin boot with the request-log env, and why the origin cannot be harness-owned) into TASK-LIB10-005's regression section would have saved two failed boots.",
    "Each AC's Verify command references a spec file that does not exist in wave D; a one-line 'runs only after LIB10-006/007 land' note at the AC itself (not just under DEPENDENCIES) would stop implementers from hunting for the missing spec.",
    "The curl-based server-rendered RED walk was cheap and decisive — keep it as the default RED protocol for server-rendered surfaces instead of reaching for a browser first."
  ]
}
```
