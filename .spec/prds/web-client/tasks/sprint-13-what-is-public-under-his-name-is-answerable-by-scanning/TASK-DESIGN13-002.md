# DESIGN13-002 — The Share state filter control shows the archive-wide public count without being opened

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: DESIGN · PRIORITY: P0
> Status: ✅ Completed

Commit: 333396fa87645c60bb1cc9f83f1891eb1458755e
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
Proposed By: frontend-designer

## BACKGROUND

**Problem.** The Library shows no public count anywhere on the unfiltered page. The Share state control reads only `Share state`.

**Why it matters.** The edge scenario needs the shared count to move from 7 to 8 while the operator stands on an UNSHARED row, so the count must be visible without picking the filter and without opening the popup. R1 and R6 settled the source (LIB13-002's isPublic:true totalCount) and the one element (`library-filter-share-summary`).

**Current.** Observed at HEAD 91c34a0af. FilterBar.tsx:17-22 types a facet as key/label/options only; FilterBar.tsx:104-106 renders the trigger with the label or the picked option and nothing else. LibraryData.tsx:92-101 hard-codes the Shared/Unshared pair. No element carries `library-filter-share-summary`.

**Desired.** `FilterFacet.summary?: string` renders in the closed trigger, after the name, in both trigger states, as a tabular-nums polite live region. LIB13-002 then supplies `26 public`, and the number follows every settled toggle.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST add `summary?: string` to `FilterFacet` and render it inside FilterSelect's trigger after the name as `<span data-testid={`library-filter-${facet.key}-summary`} aria-live="polite" className="tabular-nums …">`
- MUST: MUST render the summary in both the resting outline trigger and the emphasized amber pill
- MUST: MUST render nothing when `summary` is undefined
- MUST: MUST add the `Share Summary` and `Audit Share Summary` stories to FilterBar.stories.tsx
- MUST: MUST write the spec first and capture its RED under `.tmp/DESIGN13-002/cycle-1/red/`
- NEVER: NEVER fetch, compute or default the count in FilterBar
- NEVER: NEVER put the summary inside ComboboxContent (the popup)
- NEVER: NEVER replace the facet label or the selected option label with the summary
- NEVER: NEVER write LibraryData.tsx, page.tsx or lib/trpc/client.ts (LIB13-002 fills the field)
- NEVER: NEVER edit components/ui/combobox.tsx
- NEVER: NEVER write to the database from the spec; document 200 is toggled only through its row menu and restored in `finally`
- STRICTLY: STRICTLY one optional generic field; no share-specific branch in FilterBar
- STRICTLY: STRICTLY existing tokens (muted foreground on the outline trigger, primary-foreground on the amber pill); no hex, no inline style

## SPECIFICATION

**Objective:** Give every filter facet an optional summary slot in its closed trigger, so the Share state control can show the archive-wide public count on the unfiltered page and keep showing it on the amber audit pill.

**Success state:** At landing, AC-4 passes in the real Storybook build and AC-1 to AC-3 are RED on the live route with `0` summary elements (expected: LIB13-002 has not filled the field). After LIB13-002 lands, AC-1 to AC-3 pass on the R5 world: `26 public` -> `27 public` -> `26 public` in step with psql, never ahead of it.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_audit_world_held** (cli): Sprint 13's held R5 world: E2E_SEED_MODE=search on the private cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up (gate steps 1-5)
  - `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`, then a line starting `e2e-web: holding`
  - `"$PG18/psql" "$DATABASE_URL" -Atc "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `200|26|174`
  - the cell research + deep + published holds 35 documents, 7 of them public: b00000000014, b00000000016, b0000000001c, b00000000028, b0000000002e, b00000000034, b0000000003a (full ids `00000000-0000-4000-8000-<suffix>`)
  - document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL` and is the first row of both /library and the cell view (gate step 27 `target_row_index_in_cell: 1`)
  - the spec's own preflight is SELECT-only (psqlRows / pgCount from packages/web/e2e/sprint-10/library-world.ts) and throws by name on any mismatch; no INSERT and no UPDATE anywhere, and the 19 standing documents are never unshared (R5)
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1
  - `signIn(page)` from packages/web/e2e/sprint-10/library-world.ts drives `[data-testid="sign-in-form"]` and lands on /chats
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`
- **storybook_filter_bar** (cli): The real Storybook production build serving Molecules/FilterBar with the two new summary stories
  - `cd packages/web && pnpm sandbox:capture` exits 0 and storybook-static/index.json lists, under `Molecules/FilterBar`, the stories `None Active`, `Active`, `Audit`, `Share Summary` (the share facet carrying `summary: "26 public"`, no value picked) and `Audit Share Summary` (the same facet with `share: ["shared"]` picked and emphasized)
  - `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec resolves story ids from `${storybook}/index.json`, never a hard-coded id (sprint-11 document-screen-states.spec.ts precedent), and refuses to run without E2E_STORYBOOK_URL

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the closed Share state control shows the archive-wide count and it equals Postgres

**GIVEN** the R5 world is held (26 public), LIB13-002 feeds the share facet's summary, and the operator is on unfiltered `/library` at 1440x1000  
**WHEN** the operator reads the filter row without opening any control  
**THEN** exactly `1` `[data-testid="library-filter-share-summary"]` is visible inside `[data-testid="library-filter-share"]` with the popup closed, reads `26 public` equal to psql's public count, carries `aria-live="polite"`, the trigger still begins with `Share state`, and no other facet renders a summary

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts` |
| Test function | `DESIGN13-002 AC-1 the closed Share state control shows the archive-wide count and it equals Postgres` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - FilterSelect ignores `facet.summary`, so `0` summary elements exist (the RED before this task)
  - the summary is rendered inside the combobox popup, so it is invisible while the popup is closed
  - the summary replaces the facet label, so the trigger no longer reads `Share state`
  - the count is a static literal in FilterBar rather than the facet's data, so it disagrees with psql on a world that is not 26
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: run the SELECT-only preflight and read psql `select count(*) from documents where is_public` (26)
  - step: `signIn(page)`, then `page.goto('/library')` at 1440x1000
  - step: assert `[role="listbox"]` count is 0 (no popup open)
  - step: read the count, visibility, `innerText` and `aria-live` of `[data-testid="library-filter-share-summary"]`, and whether it is inside `[data-testid="library-filter-share"]`
  - step: read the `innerText` of `[data-testid="library-filter-share"]` and the count of `[data-testid$="-summary"]` on the page
  - must_observe: exactly `1` `[data-testid="library-filter-share-summary"]`, visible, inside `[data-testid="library-filter-share"]`, with innerText exactly `26 public`
  - must_observe: `26 public` === `${psql public count} public`
  - must_observe: the summary carries `aria-live="polite"`
  - must_observe: `[data-testid="library-filter-share"]` innerText starts with `Share state`
  - must_observe: exactly `1` `[data-testid$="-summary"]` on the page (category, type and status render none)
  - must_not_observe: `0` `[data-testid="library-filter-share-summary"]` elements (the RED signature)
  - must_not_observe: a summary reading `0 public` while psql reports 26
  - must_not_observe: a summary visible only after the popup opens

</details>

### AC-2 — the count stays on the filled amber pill after Shared is picked

**GIVEN** the R5 world is held and the operator is on unfiltered `/library`  
**WHEN** the operator picks `Shared` in `[data-testid="library-filter-share"]`  
**THEN** the trigger carries `data-active` and reads `Shared`, `[data-testid="library-filter-share-summary"]` still reads `26 public` inside it, and `[data-testid="library-result-count"]` reads `26 documents`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts` |
| Test function | `DESIGN13-002 AC-2 the count stays on the filled amber pill after Shared is picked` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the summary renders only in the resting outline style, so it disappears when the audit pill is active
  - picking a value re-keys the trigger without the summary, so `0` summary elements remain
  - the summary is computed from the filtered list instead of the facet data and double-counts or drops to the page size
  - the pill renders an empty, disconnected summary span once a value is picked, so it reads nothing instead of `26 public`
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: `signIn(page)`, `page.goto('/library')`
  - step: open `[data-testid="library-filter-share"]`, pick `Shared`, wait for `page.url()` to contain `share=shared`
  - step: read `[data-testid="library-filter-share"]`'s `data-active` and innerText, `[data-testid="library-filter-share-summary"]` innerText, and `[data-testid="library-result-count"]`
  - must_observe: `[data-testid="library-filter-share"]` has `data-active` and its innerText starts with `Shared`
  - must_observe: exactly `1` `[data-testid="library-filter-share-summary"]` inside it reading `26 public`
  - must_observe: `[data-testid="library-result-count"]` reads `26 documents`
  - must_not_observe: `0` `[data-testid="library-filter-share-summary"]` elements after the pick
  - must_not_observe: a result count reading `50 of 200 documents` (the unfiltered start state)

</details>

### AC-3 — the count follows a settled share and unshare of document 200 and never leads Postgres

**GIVEN** the R5 world is held, document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL` and is the first row of unfiltered `/library`  
**WHEN** the operator shares document 200 from its row menu, then unshares it  
**THEN** `[data-testid="library-filter-share-summary"]` moves `26 public` -> `27 public` -> `26 public` with `0` navigations, `0` samples read `27 public` while psql reads `f`, and psql ends at `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts` |
| Test function | `DESIGN13-002 AC-3 the count follows a settled share and unshare of document 200 and never leads Postgres` |
| Tier | `e2e` |
| Verification service | real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the summary is captured once at page load (a static value), so it still reads `26 public` after a settled share
  - the summary is bumped optimistically on click, so a sample reads `27 public` while psql still reads `f`
  - the share is the empty no-op Server Action, so psql never reads `t` and the summary never moves
  - the toggle reloads or navigates the page to refresh the count
- **evidence**: db_query (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: `signIn(page)`, `page.goto('/library')`, arm a `page.on('framenavigated')` counter
  - step: assert `[data-testid="library-filter-share-summary"]` reads `26 public` and psql reads `f|NULL` for `00000000-0000-4000-8000-b000000000c8`
  - step: open `[data-document-id="00000000-0000-4000-8000-b000000000c8"]`'s `More actions`, click `Share`
  - step: every 50 ms until `[data-testid="library-filter-share-summary"]` reads `27 public` (max 10000 ms), read it and psql `select is_public from documents where id='00000000-0000-4000-8000-b000000000c8'`; count samples reading `27 public` while psql is `f`
  - step: open the same menu, click `Unshare`, wait for `26 public`, read psql `select is_public, coalesce(share_token,'NULL') ...`
  - step: in `finally`, unshare document 200 through its row menu if psql does not read `f|NULL`
  - must_observe: after the share settles `[data-testid="library-filter-share-summary"]` reads `27 public` and psql prints `t`
  - must_observe: `0` samples reading `27 public` while psql read `f`
  - must_observe: after the unshare `[data-testid="library-filter-share-summary"]` reads `26 public` and psql prints exactly `f|NULL`
  - must_observe: framenavigated count `0`
  - must_not_observe: `26 public` still displayed after psql reads `t` for 10000 ms
  - must_not_observe: a framenavigated count above 0
  - must_not_observe: psql `t` at the end of the test

</details>

### AC-4 — in the real Storybook build the summary renders beside the name in both the resting and the audit trigger

**GIVEN** the Storybook production build is served on 127.0.0.1:6106 with the `Share Summary` and `Audit Share Summary` stories  
**WHEN** the spec opens each story's iframe and reads the share trigger with its popup closed  
**THEN** each story shows exactly `1` visible `[data-testid="library-filter-share-summary"]` reading `26 public` inside `[data-testid="library-filter-share"]`, with computed `font-variant-numeric` containing `tabular-nums` and `aria-live="polite"`, and the `Audit Share Summary` trigger carries `data-active`; the `Active` story (no summary) renders `0` summary elements

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts` |
| Test function | `DESIGN13-002 AC-4 in the real Storybook build the summary renders beside the name in both the resting and the audit trigger` |
| Tier | `e2e` |
| Verification service | real chromium, real Storybook production build (pnpm sandbox:capture) on 127.0.0.1:6106 |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, real Storybook production build (pnpm sandbox:capture) on 127.0.0.1:6106
- **negative control** — would fail if:
  - FilterSelect drops `facet.summary`, so both stories render `0` summary elements
  - the summary uses a hard-coded class instead of the tabular-nums utility, so digits change width as the count moves
  - the summary renders even when a facet supplies none, so the `Active` story shows a stray empty summary element
  - the story args are ignored and the trigger shows a static placeholder, so the text is not `26 public`
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_filter_bar` · actor: user
  - step: read `${E2E_STORYBOOK_URL}/index.json`, resolve the ids of `Molecules/FilterBar` `Share Summary`, `Audit Share Summary` and `Active`
  - step: open each story's `iframe.html?id=<id>` and assert `[role="listbox"]` count is 0
  - step: read the summary's count, innerText, `aria-live` and `getComputedStyle(el).fontVariantNumeric`, and the trigger's `data-active`
  - must_observe: `Share Summary`: exactly `1` summary reading `26 public`, fontVariantNumeric containing `tabular-nums`, `aria-live="polite"`
  - must_observe: `Audit Share Summary`: the trigger has `data-active` and innerText starting `Shared`, with exactly `1` summary reading `26 public`
  - must_observe: `Active`: `0` elements matching `[data-testid$="-summary"]`
  - must_not_observe: `0` summary elements in `Share Summary` (the RED signature)
  - must_not_observe: a summary element present in the `Active` story

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `[data-testid="library-filter-share-summary"]` reads `26 public` on unfiltered /library when the R5 world is held. | AC-1 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-1"` |
| TC-2 | The summary reads `26 public` inside the active trigger when `Shared` is picked. | AC-2 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-2"` |
| TC-3 | The summary reads `27 public` when document 200's share has settled. | AC-3 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-3"` |
| TC-4 | The `Share Summary` story shows the summary with the popup closed. | AC-4 | e2e | `E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-4"` |

## READING LIST (canonical pattern first)

- `packages/web/components/molecules/FilterBar.tsx` :17-22, 56-147 — the FilterFacet type and FilterSelect's trigger (outline vs emphasized amber) where the slot goes
- `packages/web/components/molecules/FilterBar.stories.tsx` :1-60 — the FACETS fixture and the Audit story to extend
- `packages/web/components/library/LibraryData.tsx` :85-102 — serverFacetsToFilterFacets, where LIB13-002 will set `summary` (read-only here)
- `packages/web/components/molecules/LibrarySearchBar.tsx` :88-91 — the existing `aria-live="polite"` count pattern to match
- `packages/web/e2e/sprint-11/document-screen-states.spec.ts` :15-30, 80-95 — the Storybook index.json id-resolution and fail-closed E2E_STORYBOOK_URL pattern
- `packages/web/e2e/sprint-10/library-world.ts` :150-176, 525-560 — signIn, psqlRows, pgCount to reuse

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/molecules/FilterBar.tsx (MODIFY)
- packages/web/components/molecules/FilterBar.stories.tsx (MODIFY)
- packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts (NEW)
- .tmp/DESIGN13-002/** (NEW)

**WRITE-PROHIBITED**

- packages/web/components/library/LibraryData.tsx, packages/web/app/(app)/library/(list)/page.tsx, packages/web/lib/trpc/client.ts - LIB13-002 fills the summary
- packages/web/components/screens/LibraryScreen.tsx - LIB13-001 and DESIGN13-003
- packages/web/components/molecules/ShareStatePip.tsx and packages/web/components/organisms/LibraryRow.tsx - DESIGN13-001
- packages/web/components/ui/** - Open Code primitives are never edited
- packages/web/playwright.config.ts and packages/web/e2e/sprint-13/share-audit-world.ts - E2E13-001
- packages/web/e2e/sprint-10/** and packages/web/e2e/sprint-11/** - imported or copied as a pattern, never edited
- .spec/e2e-policy/** - no amendment; library-row and library-result-count are already governed targets
- packages/web/server/** and packages/platform/** - no data change (R1)

**SUPERSEDES** (existing test-like files this task modifies)

- packages/web/components/molecules/FilterBar.stories.tsx

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: FilterFacet.summary rendered in the facet trigger; for the share facet, the one [data-testid="library-filter-share-summary"] element with aria-live
- **consume**: LIB13-002 (lands after this task): the share facet's `summary: \`${totalCount} public\`` from the prefetched isPublic:true documents.list query
- **boundary_contract**: FilterBar renders whatever `summary` a facet supplies and fetches nothing; the number is LIB13-002's (R1), never computed here
- **boundary_contract**: one count element only: `[data-testid="library-filter-share-summary"]` (R6); no `sharedCount`, no `library-shared-count`
- **boundary_contract**: an absent `summary` renders nothing (never an empty span, never `0 public`), so LIB13-002's omit-on-failed-read stays honest
- **boundary_contract**: the summary sits in the trigger, visible with the popup closed, in both the outline and the amber audit states

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-2, AC-3)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-007, T-SHARE-008)
- .spec/scenarios/UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing.scenario.md (the shared filter count moving from 7 to 8)
- .tmp/kb-sprint-tasks-plan/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/CONTEXT.md §9 R1, R6
- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 17, 21, 22, 24, 25, 28)

**Interaction notes**

- PLACEMENT: `<span className="truncate">{label}</span>` stays first; the summary follows as a second span with a small left gap. The trigger's aria-label stays the facet label.
- TOKENS: on the outline trigger the summary uses `text-muted-foreground`; on the amber pill it inherits `text-primary-foreground` at reduced opacity. Numerals are `tabular-nums` so 26 -> 27 does not jitter the trigger width.
- LIVE REGION: `aria-live="polite"` announces 26 -> 27 -> 26 without stealing focus, matching LibrarySearchBar's count.
- GENERIC: any facet may supply a summary; today only LIB13-002's share facet does. The test id is derived from facet.key, which yields R6's `library-filter-share-summary`.
- WORLD-WIDE: the number does not change with the active chips (R1); in the cell view the scenario's 7 -> 8 -> 7 is read from rows, not from this element.
- SPEC: product ACs locate document 200 by `[data-document-id]` (first row of /library); Storybook ACs resolve ids from index.json.

**Pattern:** An optional data-driven slot on a generic molecule: the caller supplies text, the molecule owns placement and tokens (the same split as LibrarySearchBar's resultCount prop).

**Pattern source:** `packages/web/components/molecules/LibrarySearchBar.tsx:32-36, 88-91`

**Anti-pattern:** A share-specific branch or a count prop typed as number with the word `public` hard-coded in FilterBar; a fetch or a useQuery in FilterBar; a badge inside the popup; a `0 public` default; editing combobox.tsx.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/DESIGN13-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. This task lands BEFORE LIB13-002 (wave A). At landing, only AC-4 (Storybook) can turn GREEN. AC-1 to AC-3 stay RED on the live route with `0` summary elements until LIB13-002 fills the field; that RED is expected and recorded, and is NOT a failure of this task or a reason to write LibraryData.tsx. The orchestrator re-runs the full lane after LIB13-002 lands. AC-3 toggles document 200; before BFF13-002 (wave D) the infinite list may not refetch, so record honestly and re-run after wave D. Every run ends with document 200 at `f|NULL`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (before any product edit) | `E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-4"` | fails with `0` summary elements in the `Share Summary` story (or the story id is missing); output under .tmp/DESIGN13-002/cycle-1/red/ |
| GREEN at landing (own surface) | `E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-4"` | exit 0 and `1 passed` |
| RED on the live route until LIB13-002 (expected, recorded) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep "DESIGN13-002 AC-1"` | fails with `0` `library-filter-share-summary` elements; output under .tmp/DESIGN13-002/cycle-1/red/ |
| GREEN (full lane, re-run after LIB13-002 lands) | `E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium` | exit 0 and `4 passed` |
| restore | `"$PG18/psql" "$DATABASE_URL" -Atc "select (select count(*) from documents where is_public), is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` | exactly `26|f|NULL` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| Storybook build | `cd packages/web && pnpm sandbox:capture` | exit 0 and index.json lists `Share Summary` and `Audit Share Summary` under Molecules/FilterBar |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/molecules/FilterBar.tsx components/molecules/FilterBar.stories.tsx e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `nextjs-reviewer`
- Rationale: A presentational slot on the FilterBar molecule (placement, tokens, live region) is design-system work; frontend-designer owns it under the declared Web design suite, reviewed by nextjs-reviewer.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DESIGN13-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section or CONTEXT §9 (R1-R8)
- FilterBar contains no fetch, no query hook, and no literal `public`
- An absent summary renders zero elements (the `Active` story proves it)

## DEPENDENCIES

- Depends on: —
- Blocks: LIB13-002, E2E13-002, E2E13-003, EDGE13-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/REACT-RULES.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

Dependency direction (orchestrator correction, 2026-09-24): this task ADDS the field and LIB13-002 FILLS it, so depends_on is [] and LIB13-002 depends on this task. The count is world-wide (R1): inside the research-deep-published cell it still reads 26 -> 27 -> 26, while the scenario's literal 7 -> 8 -> 7 is read from rows (DESIGN13-001). Gate steps 17, 21, 22, 24, 25, 28 and 41 exercise this task. SUPERSEDES (flow-closure repair R1, rule 4): this task modifies the existing `packages/web/components/molecules/FilterBar.stories.tsx`, so it is listed in top-level `supersedes`; the stories only gain new states and keep every existing story id. human_test_hook: public-count-visible-on-share-filter

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version":"1","task_id":"DESIGN13-002","tdd_mode":"red_first","verification_policy":{"requires_tests":true,"requires_red_evidence":true,"requires_seeded_evidence":true},"fixtures":{"share_audit_world_held":{"description":"Sprint 13's held R5 world: E2E_SEED_MODE=search on the private cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up (gate steps 1-5)","seed_method":"cli","records":["`E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`, then a line starting `e2e-web: holding`","`\"$PG18/psql\" \"$DATABASE_URL\" -Atc \"select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `200|26|174`","the cell research + deep + published holds 35 documents, 7 of them public: b00000000014, b00000000016, b0000000001c, b00000000028, b0000000002e, b00000000034, b0000000003a (full ids `00000000-0000-4000-8000-<suffix>`)","document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL` and is the first row of both /library and the cell view (gate step 27 `target_row_index_in_cell: 1`)","the spec's own preflight is SELECT-only (psqlRows / pgCount from packages/web/e2e/sprint-10/library-world.ts) and throws by name on any mismatch; no INSERT and no UPDATE anywhere, and the 19 standing documents are never unshared (R5)"]},"operator_session_real_form":{"description":"The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1","seed_method":"ui_flow","records":["`signIn(page)` from packages/web/e2e/sprint-10/library-world.ts drives `[data-testid=\"sign-in-form\"]` and lands on /chats","the only legal storageState is the empty form `{ cookies: [], origins: [] }`"]},"storybook_filter_bar":{"description":"The real Storybook production build serving Molecules/FilterBar with the two new summary stories","seed_method":"cli","records":["`cd packages/web && pnpm sandbox:capture` exits 0 and storybook-static/index.json lists, under `Molecules/FilterBar`, the stories `None Active`, `Active`, `Audit`, `Share Summary` (the share facet carrying `summary: \"26 public\"`, no value picked) and `Audit Share Summary` (the same facet with `share: [\"shared\"]` picked and emphasized)","`python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec resolves story ids from `${storybook}/index.json`, never a hard-coded id (sprint-11 document-screen-states.spec.ts precedent), and refuses to run without E2E_STORYBOOK_URL"]}},"requirements":[{"id":"AC-1","type":"acceptance_criterion","primary":true,"description":"GIVEN the R5 world is held (26 public), LIB13-002 feeds the share facet's summary, and the operator is on unfiltered `/library` at 1440x1000 WHEN the operator reads the filter row without opening any control THEN exactly `1` `[data-testid=\"library-filter-share-summary\"]` is visible inside `[data-testid=\"library-filter-share\"]` with the popup closed, reads `26 public` equal to psql's public count, carries `aria-live=\"polite\"`, the trigger still begins with `Share state`, and no other facet renders a summary","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts","test_function":"DESIGN13-002 AC-1 the closed Share state control shows the archive-wide count and it equals Postgres","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-1\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":true,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["FilterSelect ignores `facet.summary`, so `0` summary elements exist (the RED before this task)","the summary is rendered inside the combobox popup, so it is invisible while the popup is closed","the summary replaces the facet label, so the trigger no longer reads `Share state`","the count is a static literal in FilterBar rather than the facet's data, so it disagrees with psql on a world that is not 26"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["run the SELECT-only preflight and read psql `select count(*) from documents where is_public` (26)","`signIn(page)`, then `page.goto('/library')` at 1440x1000","assert `[role=\"listbox\"]` count is 0 (no popup open)","read the count, visibility, `innerText` and `aria-live` of `[data-testid=\"library-filter-share-summary\"]`, and whether it is inside `[data-testid=\"library-filter-share\"]`","read the `innerText` of `[data-testid=\"library-filter-share\"]` and the count of `[data-testid$=\"-summary\"]` on the page"]},"end_state":{"must_observe":["exactly `1` `[data-testid=\"library-filter-share-summary\"]`, visible, inside `[data-testid=\"library-filter-share\"]`, with innerText exactly `26 public`","`26 public` === `${psql public count} public`","the summary carries `aria-live=\"polite\"`","`[data-testid=\"library-filter-share\"]` innerText starts with `Share state`","exactly `1` `[data-testid$=\"-summary\"]` on the page (category, type and status render none)"],"must_not_observe":["`0` `[data-testid=\"library-filter-share-summary\"]` elements (the RED signature)","a summary reading `0 public` while psql reports 26","a summary visible only after the popup opens"]}}]},"maps_to_ac":null},{"id":"AC-2","type":"acceptance_criterion","primary":false,"description":"GIVEN the R5 world is held and the operator is on unfiltered `/library` WHEN the operator picks `Shared` in `[data-testid=\"library-filter-share\"]` THEN the trigger carries `data-active` and reads `Shared`, `[data-testid=\"library-filter-share-summary\"]` still reads `26 public` inside it, and `[data-testid=\"library-result-count\"]` reads `26 documents`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts","test_function":"DESIGN13-002 AC-2 the count stays on the filled amber pill after Shared is picked","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-2\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the summary renders only in the resting outline style, so it disappears when the audit pill is active","picking a value re-keys the trigger without the summary, so `0` summary elements remain","the summary is computed from the filtered list instead of the facet data and double-counts or drops to the page size","the pill renders an empty, disconnected summary span once a value is picked, so it reads nothing instead of `26 public`"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["`signIn(page)`, `page.goto('/library')`","open `[data-testid=\"library-filter-share\"]`, pick `Shared`, wait for `page.url()` to contain `share=shared`","read `[data-testid=\"library-filter-share\"]`'s `data-active` and innerText, `[data-testid=\"library-filter-share-summary\"]` innerText, and `[data-testid=\"library-result-count\"]`"]},"end_state":{"must_observe":["`[data-testid=\"library-filter-share\"]` has `data-active` and its innerText starts with `Shared`","exactly `1` `[data-testid=\"library-filter-share-summary\"]` inside it reading `26 public`","`[data-testid=\"library-result-count\"]` reads `26 documents`"],"must_not_observe":["`0` `[data-testid=\"library-filter-share-summary\"]` elements after the pick","a result count reading `50 of 200 documents` (the unfiltered start state)"]}}]},"maps_to_ac":null},{"id":"AC-3","type":"acceptance_criterion","primary":false,"description":"GIVEN the R5 world is held, document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL` and is the first row of unfiltered `/library` WHEN the operator shares document 200 from its row menu, then unshares it THEN `[data-testid=\"library-filter-share-summary\"]` moves `26 public` -> `27 public` -> `26 public` with `0` navigations, `0` samples read `27 public` while psql reads `f`, and psql ends at `f|NULL`","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts","test_function":"DESIGN13-002 AC-3 the count follows a settled share and unshare of document 200 and never leads Postgres","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-3\"","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, held Worker 127.0.0.1:8788, device origin 127.0.0.1:14112 (search world), read-only psql 127.0.0.1:55413/holocron_test_s13_gate","topology":"single-node","negative_control":{"would_fail_if":["the summary is captured once at page load (a static value), so it still reads `26 public` after a settled share","the summary is bumped optimistically on click, so a sample reads `27 public` while psql still reads `f`","the share is the empty no-op Server Action, so psql never reads `t` and the summary never moves","the toggle reloads or navigates the page to refresh the count"]},"evidence":{"artifact_type":"db_query","required_capture":true},"cases":[{"start_ref":"share_audit_world_held","action":{"actor":"user","steps":["`signIn(page)`, `page.goto('/library')`, arm a `page.on('framenavigated')` counter","assert `[data-testid=\"library-filter-share-summary\"]` reads `26 public` and psql reads `f|NULL` for `00000000-0000-4000-8000-b000000000c8`","open `[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]`'s `More actions`, click `Share`","every 50 ms until `[data-testid=\"library-filter-share-summary\"]` reads `27 public` (max 10000 ms), read it and psql `select is_public from documents where id='00000000-0000-4000-8000-b000000000c8'`; count samples reading `27 public` while psql is `f`","open the same menu, click `Unshare`, wait for `26 public`, read psql `select is_public, coalesce(share_token,'NULL') ...`","in `finally`, unshare document 200 through its row menu if psql does not read `f|NULL`"]},"end_state":{"must_observe":["after the share settles `[data-testid=\"library-filter-share-summary\"]` reads `27 public` and psql prints `t`","`0` samples reading `27 public` while psql read `f`","after the unshare `[data-testid=\"library-filter-share-summary\"]` reads `26 public` and psql prints exactly `f|NULL`","framenavigated count `0`"],"must_not_observe":["`26 public` still displayed after psql reads `t` for 10000 ms","a framenavigated count above 0","psql `t` at the end of the test"]}}]},"maps_to_ac":null},{"id":"AC-4","type":"acceptance_criterion","primary":false,"description":"GIVEN the Storybook production build is served on 127.0.0.1:6106 with the `Share Summary` and `Audit Share Summary` stories WHEN the spec opens each story's iframe and reads the share trigger with its popup closed THEN each story shows exactly `1` visible `[data-testid=\"library-filter-share-summary\"]` reading `26 public` inside `[data-testid=\"library-filter-share\"]`, with computed `font-variant-numeric` containing `tabular-nums` and `aria-live=\"polite\"`, and the `Audit Share Summary` trigger carries `data-active`; the `Active` story (no summary) renders `0` summary elements","flow_ref":null,"test_file":"packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts","test_function":"DESIGN13-002 AC-4 in the real Storybook build the summary renders beside the name in both the resting and the audit trigger","verify":"E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-4\"","test_tier":"e2e","verification_service":"real chromium, real Storybook production build (pnpm sandbox:capture) on 127.0.0.1:6106","unit_test_justified":null,"surface_policy":".spec/e2e-policy/operator-shell-surface.json","scenario":{"primary":false,"tier":"visible","test_tier":"e2e","verification_service":"real chromium, real Storybook production build (pnpm sandbox:capture) on 127.0.0.1:6106","topology":"single-node","negative_control":{"would_fail_if":["FilterSelect drops `facet.summary`, so both stories render `0` summary elements","the summary uses a hard-coded class instead of the tabular-nums utility, so digits change width as the count moves","the summary renders even when a facet supplies none, so the `Active` story shows a stray empty summary element","the story args are ignored and the trigger shows a static placeholder, so the text is not `26 public`"]},"evidence":{"artifact_type":"stdout","required_capture":true},"cases":[{"start_ref":"storybook_filter_bar","action":{"actor":"user","steps":["read `${E2E_STORYBOOK_URL}/index.json`, resolve the ids of `Molecules/FilterBar` `Share Summary`, `Audit Share Summary` and `Active`","open each story's `iframe.html?id=<id>` and assert `[role=\"listbox\"]` count is 0","read the summary's count, innerText, `aria-live` and `getComputedStyle(el).fontVariantNumeric`, and the trigger's `data-active`"]},"end_state":{"must_observe":["`Share Summary`: exactly `1` summary reading `26 public`, fontVariantNumeric containing `tabular-nums`, `aria-live=\"polite\"`","`Audit Share Summary`: the trigger has `data-active` and innerText starting `Shared`, with exactly `1` summary reading `26 public`","`Active`: `0` elements matching `[data-testid$=\"-summary\"]`"],"must_not_observe":["`0` summary elements in `Share Summary` (the RED signature)","a summary element present in the `Active` story"]}}]},"maps_to_ac":null},{"id":"TC-1","type":"test_criterion","description":"`[data-testid=\"library-filter-share-summary\"]` reads `26 public` on unfiltered /library when the R5 world is held.","maps_to_ac":"AC-1","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-1\""},{"id":"TC-2","type":"test_criterion","description":"The summary reads `26 public` inside the active trigger when `Shared` is picked.","maps_to_ac":"AC-2","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-2\""},{"id":"TC-3","type":"test_criterion","description":"The summary reads `27 public` when document 200's share has settled.","maps_to_ac":"AC-3","verify":"E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-3\""},{"id":"TC-4","type":"test_criterion","description":"The `Share Summary` story shows the summary with the popup closed.","maps_to_ac":"AC-4","verify":"E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts --project=chromium --grep \"DESIGN13-002 AC-4\""}]}
-->

## Handoff

```json
{
  "task": "DESIGN13-002",
  "commit_sha": "333396fa87645c60bb1cc9f83f1891eb1458755e",
  "done": "DESIGN13-002 landed at 333396fa and merged to main as 6dd9b9cb15e7f19a77750c64df1faba9e7f6a24b: `FilterFacet.summary?: string` renders inside FilterSelect's closed trigger after the name in both the outline and amber-audit states as a tabular-nums `aria-live=\"polite\"` region keyed `library-filter-{key}-summary` (packages/web/components/molecules/FilterBar.tsx:115-130), the `Share Summary` and `Audit Share Summary` stories join the three existing ids in FilterBar.stories.tsx, the four-AC spec lives at packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts, and all RED/GREEN evidence, lint, typecheck, boundaries, surface-policy, and restore proof (document 200 ends at f|NULL) is committed under .tmp/DESIGN13-002/.",
  "deviations": [
    "The summary renders for any non-empty string and renders nothing for empty string as well as undefined (packages/web/components/molecules/FilterBar.tsx:115), because the task only said 'nothing when undefined' while its own boundary contract demands 'never an empty span'.",
    "The held world was booted with `pnpm e2e:web --no-playwright --no-seed --hold` against the already-seeded private database (200|26|174 found at rest) and verified by the spec's SELECT-only preflight, instead of rerunning the fixture's seed command, so the good world was never rewritten."
  ],
  "concerns": [
    "AC-3's never-leads-Postgres oracle is sampling-bound: each 50 ms poll pairs a psql spawnSync with a DOM read, so the loop period is roughly 100 ms and an optimistic bump shorter than one window could pass undetected (packages/web/e2e/sprint-13/design13-002-shared-count-on-chip.spec.ts:362) — worth watching when LIB13-002's full-lane re-run exercises it for real.",
    "The trigger's accessible name stays 'Share state' only because aria-label={facet.label} overrides the summary text inside the button (packages/web/components/molecules/FilterBar.tsx:104); removing that aria-label would leak '26 public' into the combobox's name.",
    "E2E_SHARE_AUDIT_GATED is still inert: playwright.config.ts's gatedIgnore has no sprint-13 entry yet, so a default `playwright test` collection includes this spec against whatever answers 8788 instead of excluding it until the gate variable is set — E2E13-001 owns that config."
  ],
  "findings": [
    "A fresh kb-run-sprint worktree carries an EMPTY local D1 (only _cf_METADATA), so the harness's operator bootstrap POST 500s and the hold stack exits 5 until `npx wrangler d1 migrations apply DB --local` is run from packages/web — every remaining sprint-13 lane in a new worktree will lose a boot cycle to this.",
    "Booting the hold stack against any non-holocron_nonprod DATABASE_URL requires HOLO_DANGEROUS_ALLOW_PROD_DB=1 at BOOT time, not just in the spec verify commands — without it the run dies at verify-origin-boundary-client-bundle-purity with exit 6 (public reads 502).",
    "Rebooting the hold stack immediately after a failed boot hits a false 'port 8788 is already served by an existing workerd' (exit 2) while the port is in fact free seconds later; the fix is to retry the boot, not to hunt a ghost process.",
    "The private cluster's DATABASE_URL is role-less local trust — postgresql://justinrich@127.0.0.1:55413/holocron_test_s13_gate under the local macOS user — a form no sprint document states, and `postgres` as the user is refused."
  ],
  "scope_impact": [
    {
      "target": "E2E13-001",
      "found": "playwright.config.ts has no sprint-13 testIgnore gate and E2E13-001's lane boot has no record that fresh worktrees need `wrangler d1 migrations apply DB --local` plus HOLO_DANGEROUS_ALLOW_PROD_DB=1 at boot time.",
      "change": "When E2E13-001 adds `**/sprint-13/*.spec.ts` under E2E_SHARE_AUDIT_GATED in playwright.config.ts, also write the fresh-worktree boot pre-steps (D1 migrations, boot env, cluster URL form) into its share-audit-world.ts header or lane boot so the next implementer does not rediscover them."
    },
    {
      "target": "ROADMAP",
      "found": "The sprint's shared fixture instructions imply the seed command must run to hold the world, but the world was already held and reseeding is optional.",
      "change": "Restate the fixture step as 'verify the held world SELECT-only (200|26|174), reseed only on mismatch' in the sprint's shared pre-steps so later lanes do not rewrite a correct database."
    }
  ],
  "feedback": [
    "The task file's AC-1..AC-3 RED evidence requires a fully live stack but ships no pre-steps for standing one up in a fresh worktree, which is exactly the 'server down proves nothing' trap its own rule 2 warns about — a boot block would remove a failed cycle per implementer.",
    "The verify commands themselves were correct as written and every one selected this task's own file, so no change is needed there.",
    "The fixture could name the private cluster's actual URL form (role-less local trust under the local user) since `postgres` is refused and nothing in the sprint states the working value."
  ]
}
```
