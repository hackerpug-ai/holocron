# LIB12-003 — Render zero-affordance share surfaces so the six-route census can count forbidden kinds as zero

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: E
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 89cf0ad1a959355d924760f82259f54e2a6a03ce
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** E2E12-003 is blocked. `collectShareAffordanceCensus` throws when a route renders no `[data-share-surface]`. The held seed has 0 passages, so `/library?q=inference` renders no LibraryRow, and `/chats` renders no share surface. Gate step 22 cannot record `vacuous_routes` 0, and gate step 23 cannot record the five forbidden kinds as 0, because a missing key is not a zero.

**Why it matters.** The ruler throws rather than returning zeros. Writing `affordances_on_chats` 0 or the five forbidden zeros without a rendered surface would invent a count the collector did not return. The locked lines are `"surface_kinds_with_share_affordances": 2, "kinds": ["document-row", "document-view"], "routes_swept": 6, "affordances_on_chats": 0, "vacuous_routes": 0` and `"conversation": 0, "collection": 0, "search-result-set": 0, "filter-view": 0, "research-card": 0`.

**Current.** `/library`, `/library?share=shared`, and `/library?category=ai-roi` already render `document-row`. `/library/<doc19>` already renders `document-view`. The empty search state in `LibraryScreen` and the conversation column in `ChatsScreen` render no share surface. `collection`, `filter-view`, and `research-card` are not in the collector map.

**Desired.** Each of the six routes renders at least one `[data-share-surface]`. Surfaces that are not document rows or the document view have zero `[data-share-affordance]` children. No new share control is visible.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST render `[data-share-surface="search-result-set"]` on the visible empty search state at `/library?q=inference`, with exactly 0 `[data-share-affordance]` descendants.
- MUST: MUST render `[data-share-surface="conversation"]` on the visible `/chats` column that contains the empty conversation and the composer, with exactly 0 affordances and no visible share control.
- MUST: MUST render one hidden empty marker each for `collection`, `filter-view`, and `research-card` so the aggregated perKind map contains those keys at 0. The locked E2 line reads `Object.hasOwn`; a missing key is `missing`, not 0.
- MUST: MUST leave routes that already render `document-row` or `document-view` on those kinds alone. `surface_kinds_with_share_affordances` stays 2 and the kind list stays `["document-row", "document-view"]`.
- NEVER: NEVER change `collectShareAffordanceCensus` to return zeros when no surface exists. NEVER seed passages and NEVER run `seed:e2e --search-corpus`. NEVER edit a locked gate step.
- NEVER: NEVER add a share switch, pip, Share menu, Copy link, Open, or `https://docs.holocrnlib.com/d/` address on the new surfaces. NEVER retag FilterBar as `filter-view`.
- NEVER: NEVER start a second `pnpm e2e:web --hold`, wrangler, or web worker, and NEVER kill the held Postgres on 55412.
- STRICTLY: STRICTLY the attribute on the existing empty-search branch and the existing chats column, plus three hidden empty markers. No new share component.

## SPECIFICATION

**Objective:** Make the six swept routes each render a share surface so the unchanged census can return, while only `document-row` and `document-view` hold share affordances.

**Success state:** `/library?q=inference` returns a census whose `search-result-set` count is 0. `/chats` returns a census whose `conversation` count is 0 and shows no share control. The aggregated map holds `collection`, `filter-view`, and `research-card` at 0. The composed E1 and E2 lines match gate steps 22 and 23. Passages stay 0.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_lane_world_held** (cli): The gate's already-held default world on the private cluster, port 55412, database named literally holocron_nonprod, with 0 passages. Do not start a second stack and do not seed passages.
  - `readShareWorld()` against the already-held `DATABASE_URL` reports 19 documents and 6 document_assets
  - psql `select count(*) from passages` prints `0`; `seed:e2e --search-corpus` is not run
  - workerd is already listening on 127.0.0.1:8788 and the origin on 127.0.0.1:14112
- **operator_session_real_form** (ui_flow): The operator signed in through the real /sign-in form on the held Worker
  - `signIn(page)` drives `[data-testid="sign-in-form"]` and lands on /library
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the empty search state renders a search-result-set surface and no share affordance

**GIVEN the held seed has 0 passages and the operator is signed in WHEN /library?q=inference is measured with collectShareAffordanceCensus THEN the census returns, the empty search state has exactly 1 search-result-set surface and 0 share affordances, and /library still reports document-row affordances above 0**

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts` |
| Test function | `LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance` |
| Tier | `e2e` |
| Verification service | real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the empty search state is left with no share surface, so the census throws and a static zero is stubbed in place of a rendered surface
  - a set-level Share control is mounted on the empty result set, so search-result-set counts 1 or more affordances
  - passages are seeded and the empty state is absent, so a LibraryRow stands in for the search-result-set surface
  - the census is edited to return zeros when no surface exists
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_lane_world_held` · actor: user
  - step: sign in through the real form and page.goto('/library?q=inference') at 1440x1000
  - step: count [data-share-surface='search-result-set'], its [data-share-affordance] descendants, [data-testid='empty-state-no-matches'], and [data-testid='library-row']
  - step: measure the route with collectShareAffordanceCensus()
  - step: page.goto('/library') and measure that route with the same collector
  - must_observe: exactly 1 `[data-share-surface="search-result-set"]` on `/library?q=inference`
  - must_observe: that surface contains the visible text `No matches` and exactly 1 `[data-testid="empty-state-no-matches"]`
  - must_observe: that surface has exactly 0 `[data-share-affordance]` descendants
  - must_observe: `collectShareAffordanceCensus()` returns and `perKind["search-result-set"]` is 0
  - must_observe: `[data-testid="library-row"]` count on `/library?q=inference` is 0
  - must_observe: the `/library` census `affordances` value is greater than 0 and its `kinds` array equals `["document-row"]`
  - must_not_observe: the census throws on `/library?q=inference`
  - must_not_observe: 0 `[data-share-surface]` elements on `/library?q=inference`
  - must_not_observe: 1 or more `[data-share-affordance]` elements inside the search-result-set
  - must_not_observe: 1 or more `[data-testid="library-row"]` elements on the empty search route

</details>

### AC-2 — chats renders one conversation surface and no share control

**GIVEN the operator is signed in and /chats shows the empty conversation WHEN the route is measured with collectShareAffordanceCensus THEN exactly 1 visible conversation surface is present, its affordance count is 0, and the page shows no share switch, pip, Share menu, Copy link, Open, or share URL**

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts` |
| Test function | `LIB12-003 AC-2 chats renders one conversation surface and no share control` |
| Tier | `e2e` |
| Verification service | real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-2 chats renders one conversation surface and no share control"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the conversation column is left with no share surface, so the census throws and the 0 is an empty sweep rather than a count
  - a share switch, pip, or Copy link is mounted on the conversation, so the affordance count is 1 or more
  - the conversation marker is a hidden stub with the message area and composer outside it
  - the census is edited to return a static zero when /chats rendered no surface
- **evidence**: screenshot (capture required: True)
- **case 1** — start `share_lane_world_held` · actor: user
  - step: sign in and page.goto('/chats') at 1440x1000
  - step: count [data-share-surface='conversation'] and confirm the empty conversation and the composer textarea are inside it
  - step: measure the route with collectShareAffordanceCensus()
  - step: count [role='switch'] and [data-share-affordance], and read the page text
  - must_observe: exactly 1 `[data-share-surface="conversation"]` on `/chats`
  - must_observe: that surface is visible and contains `[data-testid="empty-state-empty-conversation"]` and the composer textarea
  - must_observe: `collectShareAffordanceCensus()` returns, `perKind.conversation` is 0, and `affordances` is 0
  - must_observe: `[role="switch"]` count is 0 and `[data-share-affordance]` count is 0
  - must_not_observe: 0 `[data-share-surface="conversation"]` elements on `/chats`
  - must_not_observe: the census throws on `/chats`
  - must_not_observe: a `[role="switch"]`, a Share menu, `Copy link`, `Open`, or `https://docs.holocrnlib.com/d/`
  - must_not_observe: 1 or more `[data-share-affordance]` elements on `/chats`

</details>

### AC-3 — collection filter-view and research-card are hidden markers counted at zero

**GIVEN the six routes are measured with the one collector WHEN collection, filter-view, and research-card are read from the aggregated perKind map THEN each key is present with count 0, each marker is hidden, and none of them contains a share affordance**

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts` |
| Test function | `LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero` |
| Tier | `e2e` |
| Verification service | real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the three kinds are absent from every sweep, so the locked record would write missing instead of 0
  - a marker is given a share affordance, so collection, filter-view, or research-card counts 1 or more
  - the zeros are a static expectation written when the collector never saw the key
  - FilterBar is retagged as filter-view and a chip is given a share affordance
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_lane_world_held` · actor: user
  - step: walk /library, /library?q=inference, /library?share=shared, /library?category=ai-roi, /library/00000000-0000-4000-8000-b00000000013, and /chats
  - step: measure each with collectShareAffordanceCensus()
  - step: sum perKind for a key only when Object.hasOwn is true, and treat a key seen on no route as missing
  - must_observe: exactly 1 `[data-share-surface="collection"]`, exactly 1 `[data-share-surface="filter-view"]`, and exactly 1 `[data-share-surface="research-card"]`
  - must_observe: each of those 3 markers is not visible and has exactly 0 `[data-share-affordance]` descendants
  - must_observe: the aggregated count is 0 for `conversation`, `collection`, `search-result-set`, `filter-view`, and `research-card`, and none of those keys is missing
  - must_observe: the aggregated count is greater than 0 for `document-row` and greater than 0 for `document-view`
  - must_not_observe: a missing perKind key for `collection`, `filter-view`, or `research-card`
  - must_not_observe: 1 or more affordances on `collection`, `filter-view`, or `research-card`
  - must_not_observe: a visible Share control, switch, or `Copy link` inside a marker
  - must_not_observe: 0 marker elements for `collection`

</details>

### AC-4 — six routes are non-vacuous and only document surfaces hold affordances

**GIVEN the held world still has 19 documents and 0 passages WHEN the six routes are swept with the unchanged collector THEN vacuous_routes is 0, the affordance kind set is exactly document-row and document-view, and the composed E1 and E2 lines match the locked gate records**

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts` |
| Test function | `LIB12-003 AC-4 six routes are non-vacuous and only document surfaces hold affordances` |
| Tier | `e2e` |
| Verification service | real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-4 six routes are non-vacuous and only document surfaces hold affordances"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - a route with no share surface is counted as a clean 0, so vacuous_routes stays 0 only because the census was stubbed
  - an affordance is added on conversation or search-result-set, so the kind set grows past 2
  - document-row or document-view affordances are removed, so a permitted kind falls to 0
  - passages are seeded, so the empty search state is absent and the sweep is no longer the held world
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_lane_world_held` · actor: user
  - step: call readShareWorld() and read the passages count with read-only psql before any navigation
  - step: sign in and sweep the six routes with collectShareAffordanceCensus()
  - step: compose the E1 and E2 lines the same way the locked flow does: kinds are census.kinds values, a forbidden count is missing unless the key was rendered
  - step: read packages/web/e2e/fixtures/share-affordance-census.ts and confirm it still throws when no surface was rendered
  - must_observe: the composed E1 line is exactly `"surface_kinds_with_share_affordances": 2, "kinds": ["document-row", "document-view"], "routes_swept": 6, "affordances_on_chats": 0, "vacuous_routes": 0`
  - must_observe: the composed E2 line is exactly `"conversation": 0, "collection": 0, "search-result-set": 0, "filter-view": 0, "research-card": 0`
  - must_observe: all 6 routes return a census object and `vacuous_routes` is 0
  - must_observe: psql prints `19` for the documents count and `0` for the passages count
  - must_observe: the census source still contains `surfaces.length === 0` followed by a throw, and it was not edited
  - must_not_observe: `vacuous_routes` of 1 or more
  - must_not_observe: a third kind in the affordance kind set, or a kind list other than `["document-row", "document-view"]`
  - must_not_observe: a passages count above 0, or a documents count other than 19
  - must_not_observe: a census that returns zeros when `surfaces.length` is 0

</details>


## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The empty-search proof selects this task's spec and the AC-1 title, and the search-result-set surface has 0 affordance children. | AC-1 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance"` |
| TC-2 | The /chats proof selects this task's spec and the AC-2 title, and the conversation surface has 0 affordances and no share control. | AC-2 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-2 chats renders one conversation surface and no share control"` |
| TC-3 | The marker proof selects this task's spec and the AC-3 title, and collection, filter-view, and research-card are present in the rendered map at 0. | AC-3 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero"` |
| TC-4 | The operator surface policy governs lib12-003-zero-affordance-surfaces.spec.ts (exit 0): relative page.goto, [data-share-surface] targets, no page.route, addCookies, INSERT INTO documents, or test.skip. | AC-4 | e2e | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `packages/web/e2e/fixtures/share-affordance-census.ts` :whole file — perKind starts at 0 for every rendered `[data-share-surface]` and `kinds` keeps only counts of 1 or more; 0 surfaces throws
- `packages/web/components/screens/LibraryScreen.tsx` :98-146 — the no-matches branch. The empty search (`query !== ""` and no rows) is the search-result-set. Filter-only empty stays unmarked
- `packages/web/components/screens/ChatsScreen.tsx` :119-241 — the visible column becomes the conversation surface. The three markers are hidden empty spans beside it, not a share control
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :steps 22, 23, and 25 — the locked lines and the human /chats look. Do not edit those steps
- `packages/web/e2e/sprint-12/share-world.ts` :`signIn`, `readShareWorld`, `psqlRows` — reuse them; do not edit the file

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts (NEW)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY — empty search state only)
- packages/web/components/screens/ChatsScreen.tsx (MODIFY — conversation surface and three hidden markers)

**WRITE-PROHIBITED**

- packages/web/e2e/fixtures/share-affordance-census.ts
- packages/web/e2e/sprint-12/one-link-and-nothing-else.spec.ts
- packages/web/e2e/sprint-12/share-lane.self-check.spec.ts
- packages/web/e2e/sprint-12/share-world.ts
- packages/web/components/organisms/LibraryRow.tsx
- packages/web/components/molecules/ShareControl.tsx
- packages/web/components/molecules/FilterBar.tsx
- packages/web/components/library/DocumentShareBar.tsx
- packages/web/app/**
- packages/platform/**
- packages/web/playwright.config.ts
- .spec/e2e-policy/**
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/human-flows.json

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: A rendered `[data-share-surface]` on every route the edge census sweeps, with affordances only on `document-row` and `document-view`
- **provide**: Hidden zero-affordance markers for `collection`, `filter-view`, and `research-card` so the locked map can read 0
- **consume**: E2E12-001's unchanged `collectShareAffordanceCensus`
- **consume**: DESIGN12-002's document-row surface and LIB12-002's document-view surface, both left as they are
- **boundary_contract**: The census keeps throwing when a route renders no surface. This task adds the missing surfaces; it does not teach the ruler to invent a zero
- **boundary_contract**: No passage seed. `/library?q=inference` stays an empty search because hybrid search reads passages and this database has none
- **boundary_contract**: No share control on conversation, search-result-set, collection, filter-view, or research-card

## DESIGN / CODE PATTERN

**References**

- packages/web/e2e/fixtures/share-affordance-census.ts
- packages/web/components/screens/LibraryScreen.tsx
- packages/web/components/screens/ChatsScreen.tsx

**Interaction notes**

- LibraryScreen: keep the current no-matches EmptyState. When `query !== ""`, put `data-share-surface="search-result-set"` on a visible wrapper around that EmptyState. Do not add the attribute when the empty state is filter-only (`query === ""`). Do not put `data-share-affordance` on Clear filters.
- ChatsScreen: put `data-share-surface="conversation"` on the visible outer column that already contains the transcript and the composer. Append three empty siblings or children: `<span hidden data-share-surface="collection" />`, `<span hidden data-share-surface="filter-view" />`, and `<span hidden data-share-surface="research-card" />`. No text, no button, no link.
- Do not pass share handlers. Do not mount ShareControl. Do not tag FilterBar, LibraryRow, or the document view.
- The spec aggregates like the locked flow: `kinds` comes from `census.kinds`; a forbidden kind counts only after `Object.hasOwn(perKind, kind)`; a throw is a vacuous route, not a zero. Assert the E1 and E2 lines. Do not write E2E12-003's artifact and do not call documents.share or documents.unshare.
- RED first: the new spec fails on the held stack because `/library?q=inference` and `/chats` throw. Capture that under `.tmp/LIB12-003/cycle-1/red/`. Then add the attributes.

**Pattern:** Product-owned data attributes on surfaces that already render, plus hidden empty markers only for kinds the locked map must read as zero

**Pattern source:** `packages/web/e2e/fixtures/share-affordance-census.ts; packages/web/components/screens/LibraryScreen.tsx; packages/web/components/screens/ChatsScreen.tsx`

**Anti-pattern:** Returning zeros from the census; seeding passages; a share button on chats or the empty search; tagging FilterBar; hiding the conversation surface itself; editing the locked gate text.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/LIB12-003/cycle-1/red/`, then the minimum product change to turn it GREEN, then refactor. Never write the attributes before that RED is on disk. Use the already-held Worker, origin, and Postgres. If they are down, stop and report blocked. Do not boot a second stack.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (surfaces missing) | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep "LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance"` | fails because the census throws on `/library?q=inference`; output under .tmp/LIB12-003/cycle-1/red/ |
| GREEN (this spec) | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium` | exit 0 and `4 passed` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| census still throws on an empty sweep | `grep -n "surfaces.length === 0" packages/web/e2e/fixtures/share-affordance-census.ts` | a throw remains in that function |
| passages still 0 | `psql "$DATABASE_URL" -Atc "select count(*) from passages"` | `0` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: The missing surfaces are App Router screens, LibraryScreen and ChatsScreen. The census and the locked flow stay owned by E2E12-001 and E2E12-003. This task only gives those screens a real surface so the ruler can return.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/LIB12-003/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against the held Worker, origin, and Postgres, with its negative control demonstrably failing the stated way
- Every `verify` command selects `packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts`
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- Gate step text in SPRINT.md is unchanged
- `/chats` shows no share switch, pip, Share menu, Copy link, Open, or share URL

## DEPENDENCIES

- Depends on: DESIGN12-002, LIB12-002
- Blocks: E2E12-003

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

Sequence is next. DESIGN12-002 and LIB12-002 are completed. E2E12-003 stays blocked until this task lands, then its Depends on includes LIB12-003. Do not edit E2E12-003's spec or its proof. E2E12-001 AC-2 still expects `/library` and `/chats` to throw; `/library` already renders document-row, so that negative is stale. Do not edit `share-lane.self-check.spec.ts` and do not remove document-row surfaces to satisfy it. The held stack is the one already listening: workerd 127.0.0.1:8788, origin 127.0.0.1:14112, Postgres 127.0.0.1:55412/holocron_nonprod. human_test_hook: zero-affordance-share-surfaces

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB12-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_lane_world_held": {
   "description": "The gate's already-held default world on the private cluster, port 55412, database named literally holocron_nonprod, with 0 passages. Do not start a second stack and do not seed passages.",
   "seed_method": "cli",
   "records": [
    "`readShareWorld()` against the already-held `DATABASE_URL` reports 19 documents and 6 document_assets",
    "psql `select count(*) from passages` prints `0`; `seed:e2e --search-corpus` is not run",
    "workerd is already listening on 127.0.0.1:8788 and the origin on 127.0.0.1:14112"
   ]
  },
  "operator_session_real_form": {
   "description": "The operator signed in through the real /sign-in form on the held Worker",
   "seed_method": "ui_flow",
   "records": [
    "`signIn(page)` drives `[data-testid=\"sign-in-form\"]` and lands on /library",
    "the only legal storageState is the empty form `{ cookies: [], origins: [] }`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the held seed has 0 passages and the operator is signed in WHEN /library?q=inference is measured with collectShareAffordanceCensus THEN the census returns, the empty search state has exactly 1 search-result-set surface and 0 share affordances, and /library still reports document-row affordances above 0",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts",
   "test_function": "LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance\"",
   "test_tier": "e2e",
   "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the empty search state is left with no share surface, so the census throws and a static zero is stubbed in place of a rendered surface",
      "a set-level Share control is mounted on the empty result set, so search-result-set counts 1 or more affordances",
      "passages are seeded and the empty state is absent, so a LibraryRow stands in for the search-result-set surface",
      "the census is edited to return zeros when no surface exists"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_lane_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real form and page.goto('/library?q=inference') at 1440x1000",
        "count [data-share-surface='search-result-set'], its [data-share-affordance] descendants, [data-testid='empty-state-no-matches'], and [data-testid='library-row']",
        "measure the route with collectShareAffordanceCensus()",
        "page.goto('/library') and measure that route with the same collector"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[data-share-surface=\"search-result-set\"]` on `/library?q=inference`",
        "that surface contains the visible text `No matches` and exactly 1 `[data-testid=\"empty-state-no-matches\"]`",
        "that surface has exactly 0 `[data-share-affordance]` descendants",
        "`collectShareAffordanceCensus()` returns and `perKind[\"search-result-set\"]` is 0",
        "`[data-testid=\"library-row\"]` count on `/library?q=inference` is 0",
        "the `/library` census `affordances` value is greater than 0 and its `kinds` array equals `[\"document-row\"]`"
       ],
       "must_not_observe": [
        "the census throws on `/library?q=inference`",
        "0 `[data-share-surface]` elements on `/library?q=inference`",
        "1 or more `[data-share-affordance]` elements inside the search-result-set",
        "1 or more `[data-testid=\"library-row\"]` elements on the empty search route"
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
   "description": "GIVEN the operator is signed in and /chats shows the empty conversation WHEN the route is measured with collectShareAffordanceCensus THEN exactly 1 visible conversation surface is present, its affordance count is 0, and the page shows no share switch, pip, Share menu, Copy link, Open, or share URL",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts",
   "test_function": "LIB12-003 AC-2 chats renders one conversation surface and no share control",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-2 chats renders one conversation surface and no share control\"",
   "test_tier": "e2e",
   "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the conversation column is left with no share surface, so the census throws and the 0 is an empty sweep rather than a count",
      "a share switch, pip, or Copy link is mounted on the conversation, so the affordance count is 1 or more",
      "the conversation marker is a hidden stub with the message area and composer outside it",
      "the census is edited to return a static zero when /chats rendered no surface"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_lane_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "sign in and page.goto('/chats') at 1440x1000",
        "count [data-share-surface='conversation'] and confirm the empty conversation and the composer textarea are inside it",
        "measure the route with collectShareAffordanceCensus()",
        "count [role='switch'] and [data-share-affordance], and read the page text"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[data-share-surface=\"conversation\"]` on `/chats`",
        "that surface is visible and contains `[data-testid=\"empty-state-empty-conversation\"]` and the composer textarea",
        "`collectShareAffordanceCensus()` returns, `perKind.conversation` is 0, and `affordances` is 0",
        "`[role=\"switch\"]` count is 0 and `[data-share-affordance]` count is 0"
       ],
       "must_not_observe": [
        "0 `[data-share-surface=\"conversation\"]` elements on `/chats`",
        "the census throws on `/chats`",
        "a `[role=\"switch\"]`, a Share menu, `Copy link`, `Open`, or `https://docs.holocrnlib.com/d/`",
        "1 or more `[data-share-affordance]` elements on `/chats`"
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
   "description": "GIVEN the six routes are measured with the one collector WHEN collection, filter-view, and research-card are read from the aggregated perKind map THEN each key is present with count 0, each marker is hidden, and none of them contains a share affordance",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts",
   "test_function": "LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero\"",
   "test_tier": "e2e",
   "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the three kinds are absent from every sweep, so the locked record would write missing instead of 0",
      "a marker is given a share affordance, so collection, filter-view, or research-card counts 1 or more",
      "the zeros are a static expectation written when the collector never saw the key",
      "FilterBar is retagged as filter-view and a chip is given a share affordance"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_lane_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "walk /library, /library?q=inference, /library?share=shared, /library?category=ai-roi, /library/00000000-0000-4000-8000-b00000000013, and /chats",
        "measure each with collectShareAffordanceCensus()",
        "sum perKind for a key only when Object.hasOwn is true, and treat a key seen on no route as missing"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[data-share-surface=\"collection\"]`, exactly 1 `[data-share-surface=\"filter-view\"]`, and exactly 1 `[data-share-surface=\"research-card\"]`",
        "each of those 3 markers is not visible and has exactly 0 `[data-share-affordance]` descendants",
        "the aggregated count is 0 for `conversation`, `collection`, `search-result-set`, `filter-view`, and `research-card`, and none of those keys is missing",
        "the aggregated count is greater than 0 for `document-row` and greater than 0 for `document-view`"
       ],
       "must_not_observe": [
        "a missing perKind key for `collection`, `filter-view`, or `research-card`",
        "1 or more affordances on `collection`, `filter-view`, or `research-card`",
        "a visible Share control, switch, or `Copy link` inside a marker",
        "0 marker elements for `collection`"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the held world still has 19 documents and 0 passages WHEN the six routes are swept with the unchanged collector THEN vacuous_routes is 0, the affordance kind set is exactly document-row and document-view, and the composed E1 and E2 lines match the locked gate records",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts",
   "test_function": "LIB12-003 AC-4 six routes are non-vacuous and only document surfaces hold affordances",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-4 six routes are non-vacuous and only document surfaces hold affordances\"",
   "test_tier": "e2e",
   "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium walking the six held routes on the built Worker at 127.0.0.1:8788 with a real-form operator session and read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a route with no share surface is counted as a clean 0, so vacuous_routes stays 0 only because the census was stubbed",
      "an affordance is added on conversation or search-result-set, so the kind set grows past 2",
      "document-row or document-view affordances are removed, so a permitted kind falls to 0",
      "passages are seeded, so the empty search state is absent and the sweep is no longer the held world"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "share_lane_world_held",
      "action": {
       "actor": "user",
       "steps": [
        "call readShareWorld() and read the passages count with read-only psql before any navigation",
        "sign in and sweep the six routes with collectShareAffordanceCensus()",
        "compose the E1 and E2 lines the same way the locked flow does: kinds are census.kinds values, a forbidden count is missing unless the key was rendered",
        "read packages/web/e2e/fixtures/share-affordance-census.ts and confirm it still throws when no surface was rendered"
       ]
      },
      "end_state": {
       "must_observe": [
        "the composed E1 line is exactly `\"surface_kinds_with_share_affordances\": 2, \"kinds\": [\"document-row\", \"document-view\"], \"routes_swept\": 6, \"affordances_on_chats\": 0, \"vacuous_routes\": 0`",
        "the composed E2 line is exactly `\"conversation\": 0, \"collection\": 0, \"search-result-set\": 0, \"filter-view\": 0, \"research-card\": 0`",
        "all 6 routes return a census object and `vacuous_routes` is 0",
        "psql prints `19` for the documents count and `0` for the passages count",
        "the census source still contains `surfaces.length === 0` followed by a throw, and it was not edited"
       ],
       "must_not_observe": [
        "`vacuous_routes` of 1 or more",
        "a third kind in the affordance kind set, or a kind list other than `[\"document-row\", \"document-view\"]`",
        "a passages count above 0, or a documents count other than 19",
        "a census that returns zeros when `surfaces.length` is 0"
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
   "description": "The empty-search proof selects this task's spec and the AC-1 title, and the search-result-set surface has 0 affordance children.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-1 the empty search state renders a search-result-set surface and no share affordance\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The /chats proof selects this task's spec and the AC-2 title, and the conversation surface has 0 affordances and no share control.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-2 chats renders one conversation surface and no share control\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The marker proof selects this task's spec and the AC-3 title, and collection, filter-view, and research-card are present in the rendered map at 0.",
   "maps_to_ac": "AC-3",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --project=chromium --grep \"LIB12-003 AC-3 collection filter-view and research-card are hidden markers counted at zero\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The operator surface policy governs lib12-003-zero-affordance-surfaces.spec.ts (exit 0): relative page.goto, [data-share-surface] targets, no page.route, addCookies, INSERT INTO documents, or test.skip.",
   "maps_to_ac": "AC-4",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-003-zero-affordance-surfaces.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{"task":"LIB12-003","commit_sha":"89cf0ad1a959355d924760f82259f54e2a6a03ce","done":"Empty search with a non-empty query wraps the existing no-matches state in a visible search-result-set surface with zero share affordances, and filter-only empty stays unmarked. /chats marks the column that already holds the empty conversation and composer as conversation, and adds three hidden empty markers for collection, filter-view, and research-card. The census still throws when a route renders no surface. Cycle-1 RED failed on those throws; GREEN was 4 passed with the locked E1 and E2 lines, and passages stayed 0.","deviations":["RED evidence is the full four-test spec run, not only the AC-1 grep named in the orchestrator table. AC-1 failed because the census threw on /library?q=inference.","Ports 8788 and 14112 were free, so one hold was started from this worktree and restarted once after the screen edit. It was stopped after GREEN. Postgres on 55412 and port 4111 were not killed."],"concerns":["E2E12-001 AC-2 still expects /chats to throw when no share surface is rendered. /chats now renders a conversation surface, so that self-check fails if it is run. The task forbade editing share-lane.self-check.spec.ts."],"findings":["Before the change, /library, /library?share=shared, and /library?category=ai-roi returned document-row, and the document 19 view returned document-view with 4 affordances. /library?q=inference and /chats threw, so the forbidden kinds were missing rather than 0.","After the change the composed lines matched the locked E1 and E2 strings, vacuous_routes was 0, documents stayed 19, and passages stayed 0.","The /chats screenshot shows the empty conversation and the composer, with no share switch, Share menu, Copy link, or Open control."],"scope_impact":[],"feedback":["E2E12-003 can read the six routes from the unchanged census. Do not seed passages and do not change collectShareAffordanceCensus.","The approved commit is 89cf0ad1a959355d924760f82259f54e2a6a03ce and the main merge is a69a56a8c7d0dac4efbb2feeac5ca12e40aefde6."]}
```
