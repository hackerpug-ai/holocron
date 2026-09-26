# LIB13-002 — The archive-wide public count is fetched with the page and fed as `<n> public` into the Share state facet summary

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 688e670563fa0569abad179b3e8637e07942be40
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Proposed By: nextjs-planner
> Validated: validate_scenario exit 0 on this task's contract (planner-run, 2026-09-24)

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** No count of public documents is visible anywhere on the unfiltered Library; the Share state control reads only `Share state`.

**Why it matters.** The edge scenario needs a count that moves 26 → 27 → 26 while the operator stands on an UNSHARED row, and the gate's first contact asks the operator to compare the count with what he knows he shared.

**Current.** FilterBar.tsx:104-106 renders the facet label only; LibraryData.tsx:91-98 builds a count-less Shared/Unshared pair; the only public count the UI can print is LibrarySearchBar's `26 documents` after the Shared filter is applied.

**Desired.** The device's own world-wide public count, prefetched with the page, fed as `<n> public` into DESIGN13-002's summary element on every Library view.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST export `LIBRARY_PUBLIC_COUNT_INPUT = { limit: 1, filters: { isPublic: true } } as const` from lib/trpc/client.ts and prefetch it with `queryClient.prefetchQuery` on BOTH the list path and the q path, after the device probe and never on the offline branches
- MUST: MUST read it in LibraryData and LibrarySearchData with `useQuery(trpc.documents.list.queryOptions(LIBRARY_PUBLIC_COUNT_INPUT))` and set the share group's `summary` to `` `${data.totalCount} public` `` only when `status === "success"`
- NEVER: NEVER add a `sharedCount` field, a new procedure or a device change; NEVER scope the count to chips or q
- NEVER: NEVER derive the count from the loaded rows (the first 50 on the R5 world hold 0 public); NEVER render `0 public` on a failed or pending read
- NEVER: NEVER edit FilterBar.tsx (DESIGN13-002), LibraryScreen.tsx or useShareMutation.ts
- STRICTLY: STRICTLY the one exported input constant, used byte-identically by the server prefetch and both islands, so the hydrated key is the client key

## SPECIFICATION

**Objective:** Put the archive-wide public count on the closed Share state control at first paint, from the device's own count, on every Library view.

**Success state:** On the R5 world `[data-testid="library-filter-share-summary"]` reads `26 public` on /library, on the cell view and on a q view, is already in the server HTML, and reads `27 public` after document 200 is shared and the page reloaded, `26 public` after it is unshared.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_audit_world_held** (cli): The gate's held search world (gate steps 1-5): private Postgres 18 cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1 exported, local inference fleet up, stack held with `E2E_SEED_MODE=search`
  - `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding`
  - `psql -Atc "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `200|26|174`
  - the research + deep + published cell prints `35|7|00000000-0000-4000-8000-b00000000014,00000000-0000-4000-8000-b00000000016,00000000-0000-4000-8000-b0000000001c,00000000-0000-4000-8000-b00000000028,00000000-0000-4000-8000-b0000000002e,00000000-0000-4000-8000-b00000000034,00000000-0000-4000-8000-b0000000003a` (gate step 13)
  - no INSERT and no UPDATE anywhere; every psql oracle in this lane is SELECT-only
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1 (gate step 4 applied the local D1 migrations)
  - `signIn(page)` (packages/web/e2e/sprint-10/library-world.ts:531) drives `[data-testid="sign-in-form"]` and lands on /chats
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`
- **doc200_private_no_token** (cli): Document 200 `00000000-0000-4000-8000-b000000000c8` — seeded private by searchCorpusFacets(200) (not in SEARCH_CORPUS_PUBLIC_NS), research + deep + published, holding no committed token; row 1 of `/library?category=research&type=deep&status=published`
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints exactly `f|NULL`
  - every write to it in this lane goes through the real authed `documents.share` / `documents.unshare` mutations, never psql

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the closed Share state control reads the archive-wide public count at first paint

**GIVEN** the R5 world is held (200|26|174) and the operator is signed in  
**WHEN** /library is fetched as server HTML and then opened, with the Share state popup left closed  
**THEN** exactly 1 `[data-testid="library-filter-share-summary"]` reads `26 public`, equal to psql, and `26 public` is already in the server HTML

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts` |
| Test function | `LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep "LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the summary is derived from the loaded rows instead of the device count, so it reads `0 public` (none of the first 50 rows is public)
  - the summary is a static hardcoded string, so it cannot equal psql once AC-3 moves the count
  - the count is fetched client-side only (prefetch omitted), so the server HTML carries no `26 public`
  - the query is a stub or disconnected from the device, so 0 summary elements render
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: sign in through the real form
  - step: `page.request.get('/library')` and search the body for `26 public`
  - step: `page.goto('/library')` and read `[data-testid="library-filter-share-summary"]` with `[data-testid="library-filter-share"]` at `aria-expanded="false"`
  - step: `psql -Atc "select count(*) from documents where is_public"`
  - must_observe: exactly 1 `[data-testid="library-filter-share-summary"]` element, reading exactly `26 public`
  - must_observe: psql prints exactly `26`
  - must_observe: the server HTML body contains `26 public`
  - must_observe: the Share state trigger reads `aria-expanded="false"` while the summary is read
  - must_not_observe: `0 public` (a count taken from the 50 loaded rows)
  - must_not_observe: 0 summary elements
  - must_not_observe: `200 public`
  - must_not_observe: a server HTML body with no `26 public` (client-only fetch)

</details>

### AC-2 — the count is world-wide on the cell view, the Shared view and a search view

**GIVEN** the R5 world is held and the operator is signed in  
**WHEN** `/library?category=research&type=deep&status=published`, `/library?share=shared` and `/library?q=latency` are opened in turn  
**THEN** the summary reads `26 public` on all three, while the cell view's count reads `35 documents` and the Shared view's `26 documents`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts` |
| Test function | `LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep "LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the count query inherits the chips, so the cell view reads `7 public` instead of the world-wide 26
  - the q path omits the count prefetch, so the summary is absent on `/library?q=latency`
  - the count is static per route and never re-read, so views disagree with psql
- **evidence**: stdout (capture required: True)
- **case 1** — start `share_audit_world_held` · actor: user
  - step: `page.goto('/library?category=research&type=deep&status=published')`; read the summary and `[data-testid="library-result-count"]`
  - step: `page.goto('/library?share=shared')`; read both
  - step: `page.goto('/library?q=latency')`; read the summary
  - must_observe: the cell view reads `26 public` beside `35 documents`
  - must_observe: the Shared view reads `26 public` beside `26 documents`
  - must_observe: the q view reads `26 public`
  - must_not_observe: `7 public` on the cell view
  - must_not_observe: 0 summary elements (an empty control) on the q view
  - must_not_observe: `35 public` on the cell view

</details>

### AC-3 — the count moves with Postgres after a real share and unshare

**GIVEN** document 200 is at `f|NULL` and the summary reads `26 public`  
**WHEN** document 200 is shared through the authed `documents.share` wire from the signed-in context, /library reloaded, then unshared through `documents.unshare` and reloaded  
**THEN** the summary reads `27 public` with psql `27`, then `26 public` with psql `f|NULL`; a finally block unshares whenever psql does not read `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts` |
| Test function | `LIB13-002 AC-3 the count moves with Postgres after a real share and unshare` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate and the real device share_document / unshare_document tools |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep "LIB13-002 AC-3 the count moves with Postgres after a real share and unshare"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate and the real device share_document / unshare_document tools
- **negative control** — would fail if:
  - the count is a static value computed once and cached, so it still reads `26 public` after the share
  - the page is served from a cached prerender, so the reload shows the stale count
  - the share is a no-op stub, so psql never reaches `27`
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc200_private_no_token` · actor: user
  - step: `page.request.post('/api/trpc/documents.share', { data: { json: { id: '00000000-0000-4000-8000-b000000000c8' } } })` from the signed-in context
  - step: `page.reload()`; read the summary; `psql -Atc "select count(*) from documents where is_public"`
  - step: `page.request.post('/api/trpc/documents.unshare', { data: { json: { id: '00000000-0000-4000-8000-b000000000c8' } } })`; reload; read the summary and psql
  - step: finally: if psql for document 200 is not `f|NULL`, post documents.unshare again
  - must_observe: after the share and reload the summary reads `27 public` and psql prints `27`
  - must_observe: after the unshare and reload the summary reads `26 public`
  - must_observe: psql prints exactly `f|NULL` for `00000000-0000-4000-8000-b000000000c8` at the end
  - must_not_observe: `26 public` after the share and reload (a static count)
  - must_not_observe: `27 public` after the unshare and reload
  - must_not_observe: psql still reading `t` for document 200 when the test ends
  - must_not_observe: an empty summary (0 elements) after either reload

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | One exported input constant feeds the server prefetch and both islands; the summary is set only from a successful count query. | AC-1 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep "LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint"` |
| TC-2 | The count query carries no chip and no q, on every Library path. | AC-2 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep "LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view"` |
| TC-3 | The operator surface policy governs lib13-002-public-count.spec.ts (exit 0): relative page.goto('/library'), library-row / library-result-count targets, no page.route, addCookies, INSERT INTO documents or test.skip. | AC-3 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `packages/web/components/library/LibraryData.tsx` :57-100 — serverFacetsToFilterFacets — the share group gains `summary`
- `packages/web/app/(app)/library/(list)/page.tsx` :83-170 — where the count prefetch joins the q path and the list path, after the probe
- `packages/web/lib/trpc/client.ts` :22 — LIBRARY_LIST_INPUT; the new LIBRARY_PUBLIC_COUNT_INPUT sits beside it
- `packages/web/components/molecules/FilterBar.tsx` :17-21 — FilterFacet — DESIGN13-002 adds `summary?: string` (read only)
- `packages/web/server/device/mcp.ts` :300-322 — totalCount is required and fail-closed at the BFF

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/app/(app)/library/(list)/page.tsx (MODIFY)
- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/lib/trpc/client.ts (MODIFY)
- packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts (NEW)
- .tmp/LIB13-002/** (NEW)

**WRITE-PROHIBITED**

- packages/web/components/molecules/FilterBar.tsx (DESIGN13-002)
- packages/web/components/screens/LibraryScreen.tsx
- packages/web/components/library/useShareMutation.ts (BFF13-002)
- packages/web/server/**
- packages/platform/**
- packages/web/e2e/sprint-10/**
- packages/web/e2e/sprint-11/**
- packages/web/e2e/sprint-12/**

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: the share facet's `summary: "<n> public"` from `documents.list({limit:1, filters:{isPublic:true}}).totalCount`, prefetched with the page on the list and search paths, omitted on a failed read
- **consume**: documents.list totalCount — the device's own filtered count(*) (existing, fail-closed at mcp.ts:308)
- **consume**: DESIGN13-002: `FilterFacet.summary?: string`, rendered as `[data-testid="library-filter-share-summary"]`
- **boundary_contract**: R1: the count is a second `documents.list({limit:1, filters:{isPublic:true}}).totalCount` call — no `sharedCount` field anywhere, no BFF/device/schema change
- **boundary_contract**: The count is WORLD-WIDE on every view; it is never scoped to the active chips or query, and never derived from loaded rows
- **boundary_contract**: A count query that is not in success state yields NO summary, never `0 public`
- **boundary_contract**: It is a documents.list query, so BFF13-002's `documents.list.pathFilter()` invalidation refetches it after every settled toggle

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-2)
- CONTEXT.md §9 R1, R6
- SPRINT.md gate steps 17, 21, 28

**Interaction notes**

- CLIENT CONST: `export const LIBRARY_PUBLIC_COUNT_INPUT = { limit: 1, filters: { isPublic: true } } as const;`
- PAGE: after the probe on the q path and the list path, `await queryClient.prefetchQuery(proxy.documents.list.queryOptions(LIBRARY_PUBLIC_COUNT_INPUT))` — its failure never changes the page's own success check.
- ISLANDS: `const count = useQuery(trpc.documents.list.queryOptions(LIBRARY_PUBLIC_COUNT_INPUT)); const publicSummary = count.status === "success" ? `${count.data.totalCount} public` : undefined;` and pass it into `serverFacetsToFilterFacets(data.facets, publicSummary)`, which sets `summary` on the share group only.
- RED: write the spec first; AC-1 fails with 0 `library-filter-share-summary` elements.

**Pattern:** A second prefetched, hydrated TanStack query over an existing procedure, read non-suspending so a failure omits the value

**Pattern source:** `packages/web/app/(app)/library/(list)/page.tsx:155-171; packages/web/components/library/LibraryData.tsx:65-100`

**Anti-pattern:** A `sharedCount` field; counting `documents.filter(d => d.shared)`; passing the active chips into the count input; `0 public` as a fallback; useSuspenseQuery for the count (a failed count would blank the list).

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/LIB13-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk. DESIGN13-002 must have landed `FilterFacet.summary` first (the dependency edge).

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (no summary yet) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep "LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint"` | fails with 0 `library-filter-share-summary`; output under .tmp/LIB13-002/cycle-1/red/ |
| GREEN (lane) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium` | exit 0 and `3 passed`; psql for document 200 prints `f|NULL` afterwards |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| no sharedCount, no row-derived count | `grep -rn "sharedCount\|filter((d) => d.shared)" packages/web/components packages/web/app packages/web/lib` | 0 matches |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error "app/(app)/library/(list)/page.tsx" components/library/LibraryData.tsx lib/trpc/client.ts e2e/sprint-13/lib13-002-public-count.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: A second prefetched documents.list query in the /library server page and its hydrated island — App Router data wiring owned by the Next.js lens; DESIGN13-002 owns the rendered element.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/LIB13-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section or CONTEXT §9 R1–R7

## DEPENDENCIES

- Depends on: LIB13-001, DESIGN13-002
- Blocks: BFF13-002, E2E13-002, E2E13-003, EDGE13-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

REPAIR R1 (flow closure): this is a SUPPORTING task — task_type INFRA, every AC primary:false and flow_ref null, because no locked flow is bound to it; the proof is NOT reduced: tdd_mode stays red_first, requires_seeded_evidence stays true, and every scenario and real-service lane is unchanged. write_allowed annotations are exactly (NEW)/(MODIFY), and every verify greps the full test_function. || PLANNER-DECLARED ADDITION: CONSOLIDATED.json lists three product files and no test file; this task also writes packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts plus .tmp/LIB13-002/**. || DEPENDENCY ORDER: this task depends on DESIGN13-002 (it fills the `FilterFacet.summary` type DESIGN13-002 adds); DESIGN13-002's own spec stays RED until this task lands. || AC-3 writes document 200 only through the real authed mutations and restores it in a finally block; it never touches the 19 standing documents (R5). || Holdout (sleeping device): the summary is omitted on a failed count read, never `0 public`; no AC stops the device mid-lane on the shared held stack, so this is a code constraint checked in review. || human_test_hook: share-filter-reads-26-public

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB13-002",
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
  },
  "doc200_private_no_token": {
   "description": "Document 200 `00000000-0000-4000-8000-b000000000c8` — seeded private by searchCorpusFacets(200) (not in SEARCH_CORPUS_PUBLIC_NS), research + deep + published, holding no committed token; row 1 of `/library?category=research&type=deep&status=published`",
   "seed_method": "cli",
   "records": [
    "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints exactly `f|NULL`",
    "every write to it in this lane goes through the real authed `documents.share` / `documents.unshare` mutations, never psql"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the R5 world is held (200|26|174) and the operator is signed in WHEN /library is fetched as server HTML and then opened, with the Share state popup left closed THEN exactly 1 `[data-testid=\"library-filter-share-summary\"]` reads `26 public`, equal to psql, and `26 public` is already in the server HTML",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts",
   "test_function": "LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep \"LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint\"",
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
      "the summary is derived from the loaded rows instead of the device count, so it reads `0 public` (none of the first 50 rows is public)",
      "the summary is a static hardcoded string, so it cannot equal psql once AC-3 moves the count",
      "the count is fetched client-side only (prefetch omitted), so the server HTML carries no `26 public`",
      "the query is a stub or disconnected from the device, so 0 summary elements render"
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
        "`page.request.get('/library')` and search the body for `26 public`",
        "`page.goto('/library')` and read `[data-testid=\"library-filter-share-summary\"]` with `[data-testid=\"library-filter-share\"]` at `aria-expanded=\"false\"`",
        "`psql -Atc \"select count(*) from documents where is_public\"`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[data-testid=\"library-filter-share-summary\"]` element, reading exactly `26 public`",
        "psql prints exactly `26`",
        "the server HTML body contains `26 public`",
        "the Share state trigger reads `aria-expanded=\"false\"` while the summary is read"
       ],
       "must_not_observe": [
        "`0 public` (a count taken from the 50 loaded rows)",
        "0 summary elements",
        "`200 public`",
        "a server HTML body with no `26 public` (client-only fetch)"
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
   "description": "GIVEN the R5 world is held and the operator is signed in WHEN `/library?category=research&type=deep&status=published`, `/library?share=shared` and `/library?q=latency` are opened in turn THEN the summary reads `26 public` on all three, while the cell view's count reads `35 documents` and the Shared view's `26 documents`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts",
   "test_function": "LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep \"LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view\"",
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
      "the count query inherits the chips, so the cell view reads `7 public` instead of the world-wide 26",
      "the q path omits the count prefetch, so the summary is absent on `/library?q=latency`",
      "the count is static per route and never re-read, so views disagree with psql"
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
        "`page.goto('/library?category=research&type=deep&status=published')`; read the summary and `[data-testid=\"library-result-count\"]`",
        "`page.goto('/library?share=shared')`; read both",
        "`page.goto('/library?q=latency')`; read the summary"
       ]
      },
      "end_state": {
       "must_observe": [
        "the cell view reads `26 public` beside `35 documents`",
        "the Shared view reads `26 public` beside `26 documents`",
        "the q view reads `26 public`"
       ],
       "must_not_observe": [
        "`7 public` on the cell view",
        "0 summary elements (an empty control) on the q view",
        "`35 public` on the cell view"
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
   "description": "GIVEN document 200 is at `f|NULL` and the summary reads `26 public` WHEN document 200 is shared through the authed `documents.share` wire from the signed-in context, /library reloaded, then unshared through `documents.unshare` and reloaded THEN the summary reads `27 public` with psql `27`, then `26 public` with psql `f|NULL`; a finally block unshares whenever psql does not read `f|NULL`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts",
   "test_function": "LIB13-002 AC-3 the count moves with Postgres after a real share and unshare",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep \"LIB13-002 AC-3 the count moves with Postgres after a real share and unshare\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate and the real device share_document / unshare_document tools",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (device list_documents over the real /mcp), with read-only psql on 127.0.0.1:55413/holocron_test_s13_gate and the real device share_document / unshare_document tools",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the count is a static value computed once and cached, so it still reads `26 public` after the share",
      "the page is served from a cached prerender, so the reload shows the stale count",
      "the share is a no-op stub, so psql never reaches `27`"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc200_private_no_token",
      "action": {
       "actor": "user",
       "steps": [
        "`page.request.post('/api/trpc/documents.share', { data: { json: { id: '00000000-0000-4000-8000-b000000000c8' } } })` from the signed-in context",
        "`page.reload()`; read the summary; `psql -Atc \"select count(*) from documents where is_public\"`",
        "`page.request.post('/api/trpc/documents.unshare', { data: { json: { id: '00000000-0000-4000-8000-b000000000c8' } } })`; reload; read the summary and psql",
        "finally: if psql for document 200 is not `f|NULL`, post documents.unshare again"
       ]
      },
      "end_state": {
       "must_observe": [
        "after the share and reload the summary reads `27 public` and psql prints `27`",
        "after the unshare and reload the summary reads `26 public`",
        "psql prints exactly `f|NULL` for `00000000-0000-4000-8000-b000000000c8` at the end"
       ],
       "must_not_observe": [
        "`26 public` after the share and reload (a static count)",
        "`27 public` after the unshare and reload",
        "psql still reading `t` for document 200 when the test ends",
        "an empty summary (0 elements) after either reload"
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
   "description": "One exported input constant feeds the server prefetch and both islands; the summary is set only from a successful count query.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep \"LIB13-002 AC-1 the closed Share state control reads the archive-wide public count at first paint\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The count query carries no chip and no q, on every Library path.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --project=chromium --grep \"LIB13-002 AC-2 the count is world-wide on the cell view, the Shared view and a search view\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The operator surface policy governs lib13-002-public-count.spec.ts (exit 0): relative page.goto('/library'), library-row / library-result-count targets, no page.route, addCookies, INSERT INTO documents or test.skip.",
   "maps_to_ac": "AC-3",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB13-002",
  "commit_sha": "688e670563fa0569abad179b3e8637e07942be40",
  "done": "LIB13-002 landed as one commit (merged to main as 8e4c8dbaa): LIBRARY_PUBLIC_COUNT_INPUT exported from packages/web/lib/trpc/client.ts:30, prefetched on both the q path and the list path in packages/web/app/(app)/library/(list)/page.tsx:137-145 and :174-183 after the device probe, and read non-suspending in packages/web/components/library/LibraryData.tsx:147-159 (usePublicCountSummary) with the summary set on the share group only from a success-state read; the new packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts carries cycle-1 RED and GREEN evidence under .tmp/LIB13-002/, all surface/lint/typecheck/boundaries gates exit 0, and the scope is exactly the four WRITE-ALLOWED files plus evidence.",
  "deviations": [
    "The verify commands' pinned coordinates (8788/14112/55413) were held by a concurrent sibling lane's harness and its Postgres advisory lock, so all evidence ran on an identical private R5 world I seeded myself (Worker 127.0.0.1:18788, origin 127.0.0.1:24112, Postgres 127.0.0.1:55443/holocron_test_s13_gate) whose seed gate printed the fixture line and whose psql pins (200|26|174, doc200 f|NULL) were verified before every run; only the port/DATABASE_URL literals differ from the verify commands.",
    "AC-3's scenario sketches the share wire as `data: { json: { id } }` but the landed tRPC wire body is `data: { id }` (the pattern sprint-12 lib12-001 and sprint-13 design13-001 already pass with), so the spec's wireShare/wireUnshare helpers use the working form (packages/web/e2e/sprint-13/lib13-002-public-count.spec.ts:76-95).",
    "The count prefetch sits after each path's OWN success check rather than immediately after the probe, so a failed search or list leg renders the asleep surface without ever spending a count round trip — the task's 'after the probe, never on the offline branches' is satisfied by placement inside the two data-island branches."
  ],
  "concerns": [
    "The hydrated count query is stale at mount (staleTime 0), so every library mount fires one extra background documents.list (limit:1) verify request beside the list's hydration verify — LIB13-001 AC-2's request pin still holds only because it counts cursor-bearing requests, so anyone tightening request-count pins in that spec will trip over the count query.",
    "The private gate world is ephemeral — its Postgres cluster lives at /tmp/lib13-002-pgdata and the hold sits on 18788/24112 — so a future lane or gate run that wants my exact green world should re-seed from scratch rather than expect it to still exist.",
    "AC-2's per-view console evidence line captures textContent snapshots between gotos; if view ordering in the test ever changes, the captured strings must move with the view or the log line will mislabel again (the assertions themselves are position-correct)."
  ],
  "findings": [
    "The e2e-web harness takes a session-scoped Postgres advisory lock (key 736251480912, scripts/lib/e2e-web/db-lock.mjs:29) whenever DATABASE_URL is set — even under --no-seed — so concurrent sprint lanes cannot share one gate database; the working pattern is one private Postgres 18 cluster plus distinct worker/origin ports per lane (initdb + pg_ctl on a free port, then boot the harness with E2E_BASE_URL/E2E_ORIGIN_URL pointed there).",
    "A harness --hold never reuses an occupied E2E_ORIGIN_URL: it boots its own origin on a random free port and fails with exit 2 if the E2E_BASE_URL port is taken, so 'reuse the held world' means pointing your tests at the existing hold's actual ports, not re-passing the same env.",
    "The e2e surface checker matches require_product_target_any only inside observation windows (expect/toHave lines plus 5 following lines of comment-stripped source, ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py:204), so a product testid stored in a const declaration fails PRODUCT_TARGET_MISSING even though the test drives it — inline the literal at the expect site.",
    "psqlRows returns per-row cell arrays and psql -At joins columns with '|' itself, but a two-column oracle read through psqlCount([0]?.[0]) sees only the first cell — join the row with '|' explicitly or a `f|NULL` guard reads `f` (this bit my first AC-3 RED capture).",
    "The rtk hook compresses `pnpm exec playwright` stdout to a PASS/FAIL summary that drops per-test console.log evidence; running the raw CLI at /Users/justinrich/Projects/holocron/node_modules/@playwright/test/cli.js (resolved from root node_modules, not packages/web) preserves verbatim test stdout in captured logs.",
    "Hold boot always rebuilds the Worker from current source (harness Gate 5/6, vinext build then wrangler dev), which is what makes a stop-and-reboot the required RED-to-GREEN mechanism, and each hold owns four services (hono origin, wire capture, bound worker, unbound canonical worker)."
  ],
  "scope_impact": [
    {
      "target": "TASK-LIB13-002",
      "found": "Its three verify commands hard-code E2E_BASE_URL=http://127.0.0.1:8788 and E2E_ORIGIN_URL=http://127.0.0.1:14112, which serialize or fail whenever another sprint lane holds that world, and the AC-3 wire sketch uses a body shape the real tRPC endpoint rejects.",
      "change": "Note the sanctioned private-world fallback (own Postgres cluster + free E2E_BASE_URL/E2E_ORIGIN_URL ports, seed gate line as the fixture proof) in the verify fields, and write the AC-3 wire step as `data: { id: ... }` with content-type application/json."
    }
  ],
  "feedback": [
    "Future task files should treat the gate world's coordinates as a default, not a contract: state that a lane may reproduce the fixture on private coordinates when the shared hold is live, since the advisory lock makes the pinned env unrunnable under kb-run-sprint's parallel dispatch.",
    "Scenario wire steps should quote a body shape copied from a landed spec rather than sketched — the `data: { json: ... }` spelling cost a comparison pass against sprint-12 before implementing.",
    "The RED protocol could state explicitly that fixing a spec-side oracle bug before any implementation is a legitimate in-cycle re-capture (same cycle directory, note in the log header), so implementers do not hesitate about rewriting a RED log."
  ]
}
```
