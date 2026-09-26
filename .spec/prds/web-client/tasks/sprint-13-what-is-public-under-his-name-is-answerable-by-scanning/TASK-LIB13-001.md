# LIB13-001 — Every Library row is reachable in one view: the list becomes a cursor-paged infinite query behind an explicit Show more

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: B
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 505f598109c1a630113575d2a5bb4c1a61c8601c
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Proposed By: nextjs-planner
> Validated: validate_scenario exit 0 on this task's contract (planner-run, 2026-09-24)

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** /library renders the first 50 rows of the archive and offers no control, cursor or URL that reaches the rest.

**Why it matters.** The gate sentence compares the rows marked public with Postgres. On the R5 world all 26 public documents sit at list ranks 143-200 (gate step 6 prints `0|143`), so a one-page view shows 0 of 26 — the security answer is wrong by omission.

**Current.** lib/trpc/client.ts:22 pins `{ limit: 50 }`; page.tsx:141-164 prefetches ONE page with prefetchQuery; LibraryData.tsx:108-126 reads it with one useSuspenseQuery; the device hard-codes `nextCursor: null` (executor.ts:1759) until PLAT13-001. The BFF already accepts `cursor` (documents.ts:68) and passes a string nextCursor through verbatim (mcp.ts:312-318).

**Desired.** One infinite query: the first page server-prefetched and hydrated, an explicit `Show more` that walks the device's real cursor to its end, the ruled count reading shown-of-total throughout.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST prefetch ONLY the first page on the server with `queryClient.prefetchInfiniteQuery(proxy.documents.list.infiniteQueryOptions(listInput, { getNextPageParam, initialPageParam: null }))` and read the success check from that same key
- MUST: MUST render `pages.flatMap((p) => p.documents)` in one list, take `totalCount` and `facets` from `pages[0]`, and keep the ruled count as shown = rows rendered
- MUST: MUST render `Show more` (`data-testid="library-show-more"`) under the last row only while `hasNextPage` is true
- NEVER: NEVER fetch a second page on mount, on scroll or in an effect; NEVER fabricate a cursor or derive hasMore from rows.length
- NEVER: NEVER touch the search path (LibrarySearchData, documents.search), the four offline branches in page.tsx, or LibraryScreen's empty-render branch (DESIGN13-003 owns it)
- NEVER: NEVER edit LibraryRow.tsx, FilterBar.tsx, ShareStatePip.tsx, LibraryRowActions.tsx or useShareMutation.ts
- STRICTLY: STRICTLY one infinite query per list view, keyed by the exact input the server prefetched (chips included)
- STRICTLY: STRICTLY `getNextPageParam: (last) => last.nextCursor ?? undefined` — null from the device ends the list

## SPECIFICATION

**Objective:** Make every document in the archive reachable on /library, in one view, through an explicit Show more that walks the device's real cursor.

**Success state:** On the R5 world /library first paints 50 rows reading `50 of 200 documents` with one `Show more`; three presses later there are 200 distinct rows in Postgres order, the count reads `200 documents`, the button is gone and 0 navigations happened. Under `share=unshared` the same walk yields exactly the 174 private ids; under `share=shared` 26 rows, no Show more.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_audit_world_held** (cli): The gate's held search world (gate steps 1-5): private Postgres 18 cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1 exported, local inference fleet up, stack held with `E2E_SEED_MODE=search`
  - `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding`
  - `psql -Atc "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `200|26|174`
  - the research + deep + published cell prints `35|7|00000000-0000-4000-8000-b00000000014,00000000-0000-4000-8000-b00000000016,00000000-0000-4000-8000-b0000000001c,00000000-0000-4000-8000-b00000000028,00000000-0000-4000-8000-b0000000002e,00000000-0000-4000-8000-b00000000034,00000000-0000-4000-8000-b0000000003a` (gate step 13)
  - no INSERT and no UPDATE anywhere; every psql oracle in this lane is SELECT-only
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1 (gate step 4 applied the local D1 migrations)
  - `signIn(page)` (packages/web/e2e/sprint-10/library-world.ts:531) drives `[data-testid="sign-in-form"]` and lands on /chats
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — every one of the 200 rows is reachable in one view by pressing Show more

**GIVEN** the R5 world is held (200|26|174) and the operator is signed in on /library at 1440x1000  
**WHEN** `[data-testid="library-show-more"]` is pressed until it detaches  
**THEN** exactly 3 presses, 200 distinct `[data-testid="library-row"]` in Postgres order, the count reads `200 documents`, and 0 navigations happened

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts` |
| Test function | `LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep "LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the device still hardcodes `nextCursor: null` (a static cursor), so no Show more renders and the view stays at 50 rows
  - a fabricated or ignored cursor returns page one again, so `00000000-0000-4000-8000-b000000000c8` appears twice
  - Show more is a navigation (`?page=2`) rather than an in-place fetch, so framenavigated counts above 0 and the DOM holds 50 rows
  - every page is fetched on mount, so the first paint is not 50 rows and sprint 10's pin breaks
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: sign in through the real form and `page.goto('/library')` at 1440x1000
  - step: arm a `page.on('framenavigated')` counter on the main frame
  - step: read the row count and `[data-testid="library-result-count"]`
  - step: press `[data-testid="library-show-more"]` and wait for the row count to grow, until the button detaches
  - step: read every row's `data-document-id` in DOM order and `psql -Atc "select id from documents order by created_at desc, id desc"`
  - must_observe: the first paint holds exactly 50 rows and the count reads `50 of 200 documents`
  - must_observe: exactly 3 presses before `[data-testid="library-show-more"]` detaches
  - must_observe: exactly 200 rows carrying 200 distinct `data-document-id` values
  - must_observe: the DOM id sequence === the 200-line psql id sequence, element for element
  - must_observe: the count reads `200 documents` and the framenavigated counter is exactly 0
  - must_not_observe: 50 rows after the third press
  - must_not_observe: a `data-document-id` that appears twice (page one returned again)
  - must_not_observe: `50 of 200 documents` after the last press
  - must_not_observe: a framenavigated count above 0
  - must_not_observe: an empty list (0 rows) at first paint

</details>

### AC-2 — the first page is server-rendered and hydrated under one key

**GIVEN** the R5 world is held and the operator is signed in  
**WHEN** the /library HTML is fetched with `page.request.get('/library')` from the signed-in context and the page is then opened  
**THEN** the server HTML already carries 50 rows, `50 of 200 documents` and 1 Show more, and the opened page issues 0 `documents.list` requests carrying a cursor before any press

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts` |
| Test function | `LIB13-001 AC-2 the first page is server-rendered and hydrated under one key` |
| Tier | `e2e` |
| Verification service | real chromium and the real /library server render on the held built Worker on 127.0.0.1:8788, watching the real /api/trpc wire |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep "LIB13-001 AC-2 the first page is server-rendered and hydrated under one key"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium and the real /library server render on the held built Worker on 127.0.0.1:8788, watching the real /api/trpc wire
- **negative control** — would fail if:
  - the server prefetch is omitted and the list is fetched client-side only, so the server HTML is empty of `library-row` (0)
  - the server prefetch uses a different input than the island, so hydration misses and the island refetches page one with a cursor-bearing or duplicate request
  - the island prefetches page two eagerly, so a cursor-bearing documents.list request fires before any press
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: sign in through the real form
  - step: `page.request.get('/library')` and read the body
  - step: count `data-testid="library-row"` occurrences and read the first `data-document-id`
  - step: arm a `page.on('request')` collector over `/api/trpc`, `page.goto('/library')`, wait 3000ms, decode each documents.list input
  - must_observe: exactly 50 occurrences of `data-testid="library-row"` in the server HTML
  - must_observe: the server HTML contains `50 of 200 documents` and exactly 1 `data-testid="library-show-more"`
  - must_observe: the first `data-document-id` in the HTML is `00000000-0000-4000-8000-b000000000c8`
  - must_observe: 0 collected documents.list requests carry a `cursor` before any press
  - must_not_observe: 0 `data-testid="library-row"` in the server HTML (client-only fetch)
  - must_not_observe: `data-testid="device-unreachable-banner"` in the server HTML
  - must_not_observe: a cursor-bearing documents.list request before the first press

</details>

### AC-3 — the chips ride the cursor: 174 private rows walk to the end and 26 public rows need no Show more

**GIVEN** the R5 world is held and the operator is signed in  
**WHEN** `/library?share=unshared` is opened and walked with Show more, then `/library?share=shared` is opened  
**THEN** the unshared walk yields exactly the 174 private ids with every pip `Unshared`, and the shared view holds 26 rows, `26 documents` and no Show more

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts` |
| Test function | `LIB13-001 AC-3 the chips ride the cursor: 174 private rows walk to the end and 26 public rows need no Show more` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep "LIB13-001 AC-3 the chips ride the cursor: 174 private rows walk to the end and 26 public rows need no Show more"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the cursor drops the filters on page two, so public rows leak into the Unshared walk
  - hasMore is computed without the filter, so a Show more renders under the 26-row Shared view
  - the chip input is omitted from the infinite key, so the Unshared walk pages the unfiltered 200
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: `page.goto('/library?share=unshared')` and read the count
  - step: press `[data-testid="library-show-more"]` until it detaches
  - step: read every row id and its pip `aria-label`, and `psql -Atc "select id from documents where not is_public order by created_at desc, id desc"`
  - step: `page.goto('/library?share=shared')` and read rows, count and the Show more locator
  - must_observe: the Unshared first paint reads `50 of 174 documents`
  - must_observe: after exactly 3 presses the view holds 174 rows (50 + 50 + 50 + 24) and reads `174 documents`
  - must_observe: the 174 DOM ids === the 174 psql ids in order, and every pip `aria-label` reads `Unshared`
  - must_observe: the Shared view holds exactly 26 rows, reads `26 documents`, and has 0 `[data-testid="library-show-more"]`
  - must_not_observe: a pip reading `Shared` anywhere in the Unshared walk
  - must_not_observe: `50 of 174 documents` after the third press
  - must_not_observe: a `Show more` button under the 26-row Shared view
  - must_not_observe: an empty Shared view (0 rows) while Postgres holds 26

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The list is ONE infinite query whose server prefetch and client island share the exact input, and nextCursor is the device's verbatim. | AC-1 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep "LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more"` |
| TC-2 | No page past the first is requested before a press; the first page arrives in the server HTML. | AC-2 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep "LIB13-001 AC-2 the first page is server-rendered and hydrated under one key"` |
| TC-3 | The operator surface policy governs lib13-001-show-more.spec.ts (exit 0): relative page.goto('/library'), library-row and library-result-count targets, no page.route, addCookies, INSERT INTO documents or test.skip. | AC-3 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `packages/web/app/(app)/library/(list)/page.tsx` :37-172 — the probe-first page: the list prefetch at :141-164 becomes prefetchInfiniteQuery; the q path and the four offline branches stay byte-identical
- `packages/web/components/library/LibraryData.tsx` :102-126 — the list island: useSuspenseQuery becomes useSuspenseInfiniteQuery over the identical input
- `packages/web/components/screens/LibraryScreen.tsx` :23-31, 101-175 — props (gain hasMore/onLoadMore/loadingMore) and the row list the Show more sits under; the ruled count at :115-117
- `packages/web/lib/trpc/client.ts` :22 — LIBRARY_LIST_INPUT = { limit: 50 } — keep the page size
- `packages/web/server/device/mcp.ts` :290-322, 575-600 — nextCursor passed verbatim; cursor forwarded only when non-null
- `node_modules/@trpc/tanstack-react-query/dist/index.mjs` :286-302, 607-630 — getQueryKeyInternal strips cursor from an infinite key; infiniteQueryOptions
- `packages/web/e2e/sprint-10/library-world.ts` :154-172, 531-545 — psqlRows and signIn to reuse, never re-implement

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/app/(app)/library/(list)/page.tsx (MODIFY)
- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/lib/trpc/client.ts (MODIFY)
- packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts (NEW)
- .tmp/LIB13-001/** (NEW)

**WRITE-PROHIBITED**

- packages/web/components/organisms/LibraryRow.tsx
- packages/web/components/molecules/FilterBar.tsx
- packages/web/components/molecules/ShareStatePip.tsx
- packages/web/components/molecules/LibraryRowActions.tsx
- packages/web/components/library/useShareMutation.ts (BFF13-002)
- packages/web/server/**
- packages/platform/**
- packages/web/e2e/sprint-10/**
- packages/web/e2e/sprint-11/**
- packages/web/e2e/sprint-12/**
- packages/web/playwright.config.ts (E2E13-001)

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: LibraryScreenProps.hasMore / onLoadMore / loadingMore and the `[data-testid="library-show-more"]` control
- **provide**: the documents.list INFINITE key on /library (input without cursor, type infinite), first page prefetched on the server and hydrated
- **consume**: PLAT13-001: device list_documents keyset cursor — an opaque string nextCursor if and only if hasMore
- **consume**: documents.list {limit 1-50, cursor nullish, filters} → {documents, nextCursor, totalCount, facets} (unchanged BFF contract, documents.ts:64-78; mcp.ts:312-318 passes nextCursor verbatim)
- **boundary_contract**: The cursor is the device's own nextCursor, passed through verbatim; the UI never fabricates a cursor and never infers hasMore from rows.length
- **boundary_contract**: The server prefetch and the client island use the IDENTICAL infiniteQueryOptions input, so the hydrated key and the client key are one key
- **boundary_contract**: Show more is an explicit press; nothing loads a second page on mount or on scroll, so sprint 10's first-page pin (`50 of 200 documents`, 50 rows) holds

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-1, AC-2)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-BFF-04)
- SPRINT.md gate steps 12, 14, 15

**Interaction notes**

- PAGE: `const listOptions = proxy.documents.list.infiniteQueryOptions(listInput, { getNextPageParam: (last) => last.nextCursor ?? undefined, initialPageParam: null }); await queryClient.prefetchInfiniteQuery(listOptions);` then the existing success check on `listOptions.queryKey`. `<LibraryData input={listInput} />` unchanged.
- ISLAND: `const q = useSuspenseInfiniteQuery(trpc.documents.list.infiniteQueryOptions(input, { getNextPageParam: (last) => last.nextCursor ?? undefined, initialPageParam: null }))`; `documents = q.data.pages.flatMap((p) => p.documents).map(toLibraryDocument)`; `totalCount = q.data.pages[0].totalCount`; `facets = q.data.pages[0].facets`; pass `hasMore={q.hasNextPage} onLoadMore={() => q.fetchNextPage()} loadingMore={q.isFetchingNextPage}`.
- SCREEN: `{hasMore && <Button data-testid="library-show-more" disabled={loadingMore} onClick={onLoadMore} variant="outline">Show more</Button>}` under the row list; the three new props optional so the offline branches and LibrarySearchData need no change.
- RED: write the spec first against PLAT13-001's paging device; AC-1 fails at 50 rows with 0 `library-show-more`.

**Pattern:** Server prefetchInfiniteQuery + HydrationBoundary + useSuspenseInfiniteQuery over one input, with an explicit fetchNextPage button

**Pattern source:** `packages/web/app/(app)/library/(list)/page.tsx:141-171; packages/web/components/library/LibraryData.tsx:108-126`

**Anti-pattern:** An effect or IntersectionObserver that loads every page; a client-built cursor; hasMore from rows.length; a `?page=` URL; a second list query for the rows; touching the search path.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/LIB13-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk. Run against the gate's held R5 stack (gate steps 1-5) with PLAT13-001 landed; if the device still returns `nextCursor: null`, the task is BLOCKED, not green.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (the device pages but the list stops at one) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep "LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more"` | fails at 50 rows with 0 `[data-testid="library-show-more"]`; output under .tmp/LIB13-001/cycle-1/red/ |
| GREEN (lane) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium` | exit 0 and `3 passed` |
| sprint-10 first-page pin still green (gate step 12) | `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts --project=chromium --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"` | `1 passed`, exit 0 |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| no eager paging | `grep -rn "fetchNextPage\\|IntersectionObserver" packages/web/components/library/LibraryData.tsx packages/web/components/screens/LibraryScreen.tsx` | fetchNextPage appears only as the onLoadMore handler; 0 IntersectionObserver matches |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error "app/(app)/library/(list)/page.tsx" components/library/LibraryData.tsx components/screens/LibraryScreen.tsx lib/trpc/client.ts e2e/sprint-13/lib13-001-show-more.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: The /library server page, its hydrated TanStack Query island and the screen props are App Router client/server boundary work owned by the Next.js lens; the device cursor it consumes is PLAT13-001 (mastra).

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/LIB13-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section or CONTEXT §9 R1–R7

## DEPENDENCIES

- Depends on: PLAT13-001
- Blocks: LIB13-002, DESIGN13-003, BFF13-002, E2E13-002, EDGE13-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

REPAIR R1 (flow closure): this is a SUPPORTING task — task_type INFRA, every AC primary:false and flow_ref null, because no locked flow is bound to it; the proof is NOT reduced: tdd_mode stays red_first, requires_seeded_evidence stays true, and every scenario and real-service lane is unchanged. write_allowed annotations are exactly (NEW)/(MODIFY), and every verify greps the full test_function. || PLANNER-DECLARED ADDITION: CONSOLIDATED.json lists four product files and no test file; this task also writes packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts (the LIB12-001 precedent) plus .tmp/LIB13-001/**, because every AC must select a test file inside the task's own write boundary. || The spec reuses `signIn` and `psqlRows` from packages/web/e2e/sprint-10/library-world.ts by import (read-only); it never edits that file. || Shared-file sequencing: LIB13-002 (wave C) writes page.tsx, LibraryData.tsx and client.ts after this task; DESIGN13-003 (wave C) writes LibraryScreen.tsx's empty branch after this task. || Search path out of scope: documents.search keeps limit 20 with no cursor (carried in SPRINT.md Deferred). || human_test_hook: all-200-rows-reachable-by-show-more

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB13-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_audit_world_held": {
   "description": "The gate's held search world (gate steps 1-5): private Postgres 18 cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1 exported, local inference fleet up, stack held with `E2E_SEED_MODE=search`",
   "seed_method": "cli",
   "records": [
    "`E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding`",
    "`psql -Atc \"select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `200|26|174`",
    "the research + deep + published cell prints `35|7|00000000-0000-4000-8000-b00000000014,00000000-0000-4000-8000-b00000000016,00000000-0000-4000-8000-b0000000001c,00000000-0000-4000-8000-b00000000028,00000000-0000-4000-8000-b0000000002e,00000000-0000-4000-8000-b00000000034,00000000-0000-4000-8000-b0000000003a` (gate step 13)",
    "no INSERT and no UPDATE anywhere; every psql oracle in this lane is SELECT-only"
   ]
  },
  "operator_session_real_form": {
   "description": "The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1 (gate step 4 applied the local D1 migrations)",
   "seed_method": "ui_flow",
   "records": [
    "`signIn(page)` (packages/web/e2e/sprint-10/library-world.ts:531) drives `[data-testid=\"sign-in-form\"]` and lands on /chats",
    "the only legal storageState is the empty form `{ cookies: [], origins: [] }`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the R5 world is held (200|26|174) and the operator is signed in on /library at 1440x1000 WHEN `[data-testid=\"library-show-more\"]` is pressed until it detaches THEN exactly 3 presses, 200 distinct `[data-testid=\"library-row\"]` in Postgres order, the count reads `200 documents`, and 0 navigations happened",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts",
   "test_function": "LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep \"LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the device still hardcodes `nextCursor: null` (a static cursor), so no Show more renders and the view stays at 50 rows",
      "a fabricated or ignored cursor returns page one again, so `00000000-0000-4000-8000-b000000000c8` appears twice",
      "Show more is a navigation (`?page=2`) rather than an in-place fetch, so framenavigated counts above 0 and the DOM holds 50 rows",
      "every page is fetched on mount, so the first paint is not 50 rows and sprint 10's pin breaks"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_audit_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real form and `page.goto('/library')` at 1440x1000",
        "arm a `page.on('framenavigated')` counter on the main frame",
        "read the row count and `[data-testid=\"library-result-count\"]`",
        "press `[data-testid=\"library-show-more\"]` and wait for the row count to grow, until the button detaches",
        "read every row's `data-document-id` in DOM order and `psql -Atc \"select id from documents order by created_at desc, id desc\"`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first paint holds exactly 50 rows and the count reads `50 of 200 documents`",
        "exactly 3 presses before `[data-testid=\"library-show-more\"]` detaches",
        "exactly 200 rows carrying 200 distinct `data-document-id` values",
        "the DOM id sequence === the 200-line psql id sequence, element for element",
        "the count reads `200 documents` and the framenavigated counter is exactly 0"
       ],
       "must_not_observe": [
        "50 rows after the third press",
        "a `data-document-id` that appears twice (page one returned again)",
        "`50 of 200 documents` after the last press",
        "a framenavigated count above 0",
        "an empty list (0 rows) at first paint"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the R5 world is held and the operator is signed in WHEN the /library HTML is fetched with `page.request.get('/library')` from the signed-in context and the page is then opened THEN the server HTML already carries 50 rows, `50 of 200 documents` and 1 Show more, and the opened page issues 0 `documents.list` requests carrying a cursor before any press",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts",
   "test_function": "LIB13-001 AC-2 the first page is server-rendered and hydrated under one key",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep \"LIB13-001 AC-2 the first page is server-rendered and hydrated under one key\"",
   "test_tier": "e2e",
   "verification_service": "real chromium and the real /library server render on the held built Worker on 127.0.0.1:8788, watching the real /api/trpc wire",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium and the real /library server render on the held built Worker on 127.0.0.1:8788, watching the real /api/trpc wire",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the server prefetch is omitted and the list is fetched client-side only, so the server HTML is empty of `library-row` (0)",
      "the server prefetch uses a different input than the island, so hydration misses and the island refetches page one with a cursor-bearing or duplicate request",
      "the island prefetches page two eagerly, so a cursor-bearing documents.list request fires before any press"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_audit_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real form",
        "`page.request.get('/library')` and read the body",
        "count `data-testid=\"library-row\"` occurrences and read the first `data-document-id`",
        "arm a `page.on('request')` collector over `/api/trpc`, `page.goto('/library')`, wait 3000ms, decode each documents.list input"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 50 occurrences of `data-testid=\"library-row\"` in the server HTML",
        "the server HTML contains `50 of 200 documents` and exactly 1 `data-testid=\"library-show-more\"`",
        "the first `data-document-id` in the HTML is `00000000-0000-4000-8000-b000000000c8`",
        "0 collected documents.list requests carry a `cursor` before any press"
       ],
       "must_not_observe": [
        "0 `data-testid=\"library-row\"` in the server HTML (client-only fetch)",
        "`data-testid=\"device-unreachable-banner\"` in the server HTML",
        "a cursor-bearing documents.list request before the first press"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the R5 world is held and the operator is signed in WHEN `/library?share=unshared` is opened and walked with Show more, then `/library?share=shared` is opened THEN the unshared walk yields exactly the 174 private ids with every pip `Unshared`, and the shared view holds 26 rows, `26 documents` and no Show more",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts",
   "test_function": "LIB13-001 AC-3 the chips ride the cursor: 174 private rows walk to the end and 26 public rows need no Show more",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep \"LIB13-001 AC-3 the chips ride the cursor: 174 private rows walk to the end and 26 public rows need no Show more\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the cursor drops the filters on page two, so public rows leak into the Unshared walk",
      "hasMore is computed without the filter, so a Show more renders under the 26-row Shared view",
      "the chip input is omitted from the infinite key, so the Unshared walk pages the unfiltered 200"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_audit_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "`page.goto('/library?share=unshared')` and read the count",
        "press `[data-testid=\"library-show-more\"]` until it detaches",
        "read every row id and its pip `aria-label`, and `psql -Atc \"select id from documents where not is_public order by created_at desc, id desc\"`",
        "`page.goto('/library?share=shared')` and read rows, count and the Show more locator"
       ]
      },
      "end_state": {
       "must_observe": [
        "the Unshared first paint reads `50 of 174 documents`",
        "after exactly 3 presses the view holds 174 rows (50 + 50 + 50 + 24) and reads `174 documents`",
        "the 174 DOM ids === the 174 psql ids in order, and every pip `aria-label` reads `Unshared`",
        "the Shared view holds exactly 26 rows, reads `26 documents`, and has 0 `[data-testid=\"library-show-more\"]`"
       ],
       "must_not_observe": [
        "a pip reading `Shared` anywhere in the Unshared walk",
        "`50 of 174 documents` after the third press",
        "a `Show more` button under the 26-row Shared view",
        "an empty Shared view (0 rows) while Postgres holds 26"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The list is ONE infinite query whose server prefetch and client island share the exact input, and nextCursor is the device's verbatim.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep \"LIB13-001 AC-1 every one of the 200 rows is reachable in one view by pressing Show more\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "No page past the first is requested before a press; the first page arrives in the server HTML.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --project=chromium --grep \"LIB13-001 AC-2 the first page is server-rendered and hydrated under one key\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The operator surface policy governs lib13-001-show-more.spec.ts (exit 0): relative page.goto('/library'), library-row and library-result-count targets, no page.route, addCookies, INSERT INTO documents or test.skip.",
   "maps_to_ac": "AC-3",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB13-001",
  "commit_sha": "505f598109c1a630113575d2a5bb4c1a61c8601c",
  "done": "Landed the cursor-paged library list in packages/web: page.tsx prefetches only page one with proxy.documents.list.infiniteQueryOptions(listInput, { getNextPageParam, initialCursor: null }) and hydrates it (page.tsx:150-154), LibraryData reads the identical key with useSuspenseInfiniteQuery, flattens pages.flatMap, and takes totalCount/facets from pages[0] (LibraryData.tsx:141-164), LibraryScreen gains optional hasMore/onLoadMore/loadingMore plus the [data-testid=\"library-show-more\"] outline button under the last row, and client.ts's stale paging comment was corrected — plus the new e2e spec packages/web/e2e/sprint-13/lib13-001-show-more.spec.ts and RED/GREEN evidence under .tmp/LIB13-001/cycle-1/, all proven against the real held R5 world (built Worker on 8788, origin on 14112, read-only psql on holocron_test_s13_gate) with the sprint-10 first-page pin still green.",
  "deviations": [
    "The contract's literal `initialPageParam: null` inside infiniteQueryOptions(...) does not compile against the installed @trpc/tanstack-react-query 11.18.0 (tsgo TS2353: initialPageParam is in ReservedOptions and omitted from the options-in type), so both call sites use the type-legal semantic equivalent `initialCursor: null`, which tRPC converts to initialPageParam: null at runtime — page.tsx:152 and LibraryData.tsx:144.",
    "AC-2's wire assertion is exactly the contract's wording (0 cursor-bearing documents.list requests before any press, spec.ts:224 onward); my first draft also asserted 'exactly one request fires', which the healthy hydration state contradicts (zero requests fire — see findings), so the count check was dropped before GREEN."
  ],
  "concerns": [
    "AC-2's cursor guard is vacuous in the healthy state: with hydration hitting, zero documents.list requests fire before any press, so the test only bites if a request actually happens — a future regression that emits a cursorless duplicate page-one request would still pass AC-2 (the real cursor-correctness backstop is AC-1's distinct-ids-and-Postgres-order assertion, spec.ts:170).",
    "The biome gate as written (`pnpm --filter @holocron/web exec biome check ...`) is not trustworthy in this worktree chain: pnpm exec resolves to a broken bun-global biome 2.4.15 that prints ESLint JSON garbage, and the working binary is the store's 2.4.12 at /Users/justinrich/Projects/holocron/node_modules/@biomejs/biome/bin/biome — carried over from the PLAT13-001 handoff and still true after the merge.",
    "The 'exactly 3 presses' assertions are pinned to the R5 world's 200/174 row counts (50+50+50+last page); walkToShowMoreEnd itself is generic, but any future reseed that changes the archive size requires updating those pins (spec.ts:170, :292).",
    "The AC-1 framenavigated counter is armed after first paint and counts pushState/replaceState too, which is correct, but /library's mount floods the wire with ~60 _rsc link-prefetch requests — harmless here but noisy in any future trace-based evidence."
  ],
  "findings": [
    "The task's prescribed infinite-query snippet predates the installed type surface: in @trpc/tanstack-react-query 11.18.0, `initialPageParam` is a reserved option stripped from the caller-facing opts type (dist/index.d.mts ReservedOptions$2), and `initialCursor?: string | null` is the sanctioned spelling that becomes initialPageParam at runtime (dist/index.mjs trpcInfiniteQueryOptions).",
    "React Query v5 clamps suspense-mode staleTime to a 1000ms minimum (node_modules/@tanstack/react-query/src/suspense.ts:20-24), so a server-hydrated suspense query is still fresh at mount and issues NO background verify request — LibraryData's long-standing comment claiming 'the query then verifies against the real /api/trpc endpoint in the background' is untrue on this stack for the hydrated first paint.",
    "The hold harness rebuilds the vinext Worker from current source at every boot, so RED-to-GREEN requires a full stop-and-reboot cycle (SIGTERM the node scripts/e2e-web.mjs process for a clean exit 143 that releases the DB lock and removes .dev.vars), and `--no-seed --hold` is the sanctioned fast path once the DB provably carries the fixture — I verified 200|26|174 and doc 200 f|NULL via psql before booting with --no-seed.",
    "The cursor chain needed zero changes end to end: the device emits nextCursor iff hasMore (packages/platform/src/mcp/executor.ts:1806-1815), mcp.ts forwards the device's cursor only when non-null (packages/web/server/device/mcp.ts:630-634) and passes nextCursor back verbatim, and the BFF contract already exposes it — LIB13-001 was purely a UI-island change.",
    "A fresh kb-run-sprint worktree ships with no node_modules at all; sibling worktrees carry a two-symlink farm (root node_modules and packages/web/node_modules pointing at the main checkout) that must be recreated before any pnpm command works."
  ],
  "scope_impact": [
    {
      "target": "LIB13-001",
      "found": "The MUST-constraint snippet `{ getNextPageParam, initialPageParam: null }` cannot typecheck against @trpc/tanstack-react-query 11.18.0 as installed, and the landed code uses `{ getNextPageParam, initialCursor: null }` (page.tsx:152, LibraryData.tsx:144) — same runtime behavior, different literal.",
      "change": "Amend the task file's CRITICAL CONSTRAINTS and the page.tsx interaction note to name `initialCursor: null` (or note 'or its type-legal spelling for the installed tRPC') so reviewers and future lanes match the landed code instead of flagging the deviation."
    }
  ],
  "feedback": [
    "AC-2's '0 collected documents.list requests carry a cursor' is vacuously satisfiable when healthy hydration fires no request at all; spell out the expected request behavior (with this stack: zero requests pre-press because of the 1000ms suspense staleTime clamp) so the implementer does not first write, then have to remove, a request-count assertion.",
    "The lint gate should name the working biome binary (or pin its resolution): `pnpm --filter @holocron/web exec biome check` silently resolves to a broken bun-global 2.4.15 in these worktrees, and only the store's 2.4.12 at node_modules/@biomejs/biome/bin/biome behaves — a lane that trusts pnpm exec gets garbage or a false green.",
    "The boot fixture should mention `--no-seed --hold` as the sanctioned fast path when the world already carries the fixture (with a psql verify first): the seed-mode boot costs 1-3 fleet minutes per boot and I needed two boots for the RED/GREEN cycle.",
    "Nothing else in the task file was ambiguous — the WRITE-ALLOWED set, negative controls, and verify greps were precise enough to implement and prove without a single outside-scope edit."
  ]
}
```
