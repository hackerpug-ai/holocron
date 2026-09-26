# BFF13-002 — A settled share or unshare refetches every loaded page of the infinite Library list and the Shared-count query, never documents.search, and does not settle until that refetch has landed

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: D
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 22d8a21d6d66a51cd255c60ec9ffc18f55bfe6cf
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

Proposed By: trpc-planner

## BACKGROUND

**Problem.** After sprint 12 and LIB13-001/LIB13-002, a settled share refreshes the count but not the row: LIB12-001 invalidates `trpc.documents.list.queryKey()`, which is `[["documents","list"],{"type":"query"}]`, and that key never partially matches LIB13-001's `{"type":"infinite"}` list.

**Why it matters.** UC-SHARE-02 AC-3 and AC-4: the operator must see the toggled row change and read it as already public before sharing again; a row that keeps its hollow ring invites a second link for something already out.

**Current.** @trpc/tanstack-react-query 11.18.0 getQueryKeyInternal (node_modules/@trpc/tanstack-react-query/dist/index.cjs:285-297) stamps `{type:'query'}` for `queryKey()` and `{type:'infinite'}` for infinite options; `pathFilter()` (DecorateRouterKeyable, dist/index.d.mts:298-313) yields the type-less `[["documents","list"]]`. At HEAD 91c34a0af useShareMutation.ts does not exist yet (LIB12-001, wave C of sprint 12); the list is a plain 50-row query (lib/trpc/client.ts:22).

**Desired.** One changed line per mutation in the one hook: `pathFilter()` in place of `queryKey()`, invalidations returned from onSuccess so the mutation stays pending until they land, byId kept, search never touched.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: in useShareMutation's share AND unshare onSuccess, replace `queryClient.invalidateQueries({ queryKey: trpc.documents.list.queryKey() })` with `queryClient.invalidateQueries(trpc.documents.list.pathFilter())`, keep `trpc.documents.byId.queryKey({ id: data.documentId })` invalidated, and RETURN `Promise.all([...])` of the invalidations from onSuccess.
- NEVER: write in onMutate or onSettled; never setQueryData/setQueriesData/resetQueries on the share path; never invalidate documents.search or call `invalidateQueries()` without a filter; never call revalidatePath or router.refresh; never add a `sharedCount` field or a count derived from loaded rows (R1).
- NEVER: edit any file outside WRITE-ALLOWED — no second invalidation site in LibraryData, LibraryScreen or page.tsx (R3: this is the only invalidation task), no server/** or platform/** change.
- STRICTLY: the spec observes the wire only with page.on('request'), page.on('response') and Resource Timing (the operator-shell surface policy bans page.route and context.route), locates the subject only by `[data-document-id="00000000-0000-4000-8000-b000000000c8"]`, reads Postgres with SELECT-only psql, and restores document 200 through the real `Unshare` in a `finally` — never a psql write, never an unshare of the 19 standing documents (R5).

## SPECIFICATION

**Objective:** Make every settled share or unshare refetch every loaded page of the infinite Library list and the Shared-count query from the server, and nothing else, so the toggled row and the `<n> public` summary both move with Postgres without a reload.

**Success state:** With 200 rows loaded over 4 pages, a share of document 200 is followed by exactly 5 documents.list operations and 0 documents.search, the count query answers 27 and psql 27|173; the unshare repeats the shape and returns 26, `f|NULL` and 26|174; no frame reads Shared or 27 public before the documents.share response; a refused (401) share is followed by 0 documents.list operations and changes nothing.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_audit_world_held** (cli): The R5 search world held by the gate's boot steps: E2E_SEED_MODE=search on the private cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up
  - `E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`
  - E2E13-001's `readShareAuditWorld()` passes: 200 documents, 26 public, 174 private, and document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL`
  - `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `26|174`
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the session cookie is minted by BetterAuth into real D1
  - the existing real-sign-in fixture drives `[data-testid="sign-in-form"]` and lands on /library
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`
- **library_fully_loaded** (ui_flow): /library with no chip and every page of the infinite list loaded through LIB13-001's Show more control
  - `page.goto('/library')` renders 50 rows and `50 of 200 documents`
  - three presses of `[data-testid="library-show-more"]` render 200 `[data-document-id]` rows, `200 documents`, and no Show more control
  - `[data-testid="library-filter-share-summary"]` reads `26 public`
- **doc200_shared_through_the_product** (public_api): Document 200 shared by its own row's `···` menu `Share` item (LIB12-001 over BFF12-002), never by a database write
  - the row menu's `Share` produces one `documents.share` POST answering 200
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints `t|mcp-` followed by a uuid
  - `[data-testid="library-filter-share-summary"]` reads `27 public`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — a settled share refetches every loaded page and the Shared-count query, and never documents.search

**GIVEN** the R5 world at `26|174` with document 200 at `f|NULL` and /library showing all 200 rows across P=4 loaded pages  
**WHEN** document 200 is shared from its row menu  
**THEN** within 3000ms after the documents.share response exactly 5 documents.list operations (the 4 infinite pages plus the one {limit:1, filters:{isPublic:true}} query) and 0 documents.search operations cross the wire, the count query's totalCount is 27, psql reads `27|173`, and the row reads Shared

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts` |
| Test function | `BFF13-002 AC-1` |
| Tier | `e2e` |
| Verification service | real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - the hook still invalidates `trpc.documents.list.queryKey()` (sprint 12 as written): its `{type:'query'}` key matches only the count query, so 1 documents.list operation follows the share and the row keeps its hollow ring
  - the share is a no-op or never reaches /api/trpc, so 0 documents.share responses arrive and psql still reads `26|174`
  - the count is a static value computed once at page load, so the direct count GET reads 27 while the summary still reads `26 public`
  - the hook invalidates documents.search or everything (`invalidateQueries()` with no filter), so a documents.search operation or a byId refetch crosses the wire
  - the row is flipped optimistically instead of refetched, so 0 documents.list operations follow the share
- **evidence**: event_log (capture required: True)
- **case 1** — start `library_fully_loaded` · actor: user
  - step: sign in through the real /sign-in form and `page.goto('/library')` at 1440x1000
  - step: press `[data-testid="library-show-more"]` until it is gone; assert 200 `[data-document-id]` rows and record P = 4 loaded pages
  - step: wait for the network to go idle, then arm a `page.on('request')` counter that splits each `/api/trpc/<paths>` batch path on `,` and counts `documents.list` and `documents.search` operations
  - step: open the `···` menu of `[data-document-id="00000000-0000-4000-8000-b000000000c8"]` and press `Share`; wait for the `documents.share` response, then 3000ms
  - step: read the counters, page.request.get('/api/trpc/documents.list?input=' + encodeURIComponent('{"limit":1,"filters":{"isPublic":true}}')) and its `result.data.totalCount`, psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents" and psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"
  - step: restore in `finally`: if psql does not read `f|NULL`, press the row's `Unshare` and wait for `f|NULL`
  - must_observe: exactly `5` documents.list operations after the documents.share response (P=4 pages + 1 count query)
  - must_observe: exactly `0` documents.search operations in the same window
  - must_observe: the direct count GET's `totalCount` is `27`
  - must_observe: `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints `27|173`
  - must_observe: the row's `[data-share-affordance="pip"]` aria-label reads `Shared` and `[data-testid="library-filter-share-summary"]` reads `27 public`
  - must_not_observe: `1` documents.list operation (the count query alone, the sprint-12 `queryKey()` signature)
  - must_not_observe: `0` documents.list operations after the share
  - must_not_observe: any documents.search operation
  - must_not_observe: a count GET `totalCount` of `26` after a successful share
  - must_not_observe: the row still reading `Unshared` 3000ms after the documents.share response

</details>

### AC-2 — a settled unshare refetches the same set and returns the count and the world to 26

**GIVEN** document 200 shared through its row menu with psql at `27|173` and all P=4 pages loaded  
**WHEN** the row's `Unshare` is pressed  
**THEN** within 3000ms after the documents.unshare response exactly 5 documents.list and 0 documents.search operations cross the wire, the count query's totalCount is 26, psql reads `f|NULL` and `26|174`, and the row reads Unshared

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts` |
| Test function | `BFF13-002 AC-2` |
| Tier | `e2e` |
| Verification service | real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - only the count query is invalidated (`queryKey()`), so 1 documents.list operation follows and the row keeps reading `Shared` while psql reads `f`
  - unshare invalidates nothing, so the summary stays at `27 public` after psql reads `26|174`
  - the unshare call is stubbed, so psql still reads `t|mcp-…`
- **evidence**: db_query (capture required: True)
- **case 1** — start `doc200_shared_through_the_product` · actor: user
  - step: sign in, `page.goto('/library')`, press Show more until it is gone (200 rows, P = 4)
  - step: arrange: share document 200 from its row menu and wait until psql reads `t` and the summary reads `27 public`
  - step: wait for network idle, arm the operation counter, open the row's `···` menu and press `Unshare`; wait for the `documents.unshare` response, then 3000ms
  - step: read the counters, the direct count GET, psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'" and psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"
  - must_observe: exactly `5` documents.list operations after the documents.unshare response
  - must_observe: exactly `0` documents.search operations
  - must_observe: the direct count GET's `totalCount` is `26`
  - must_observe: `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints exactly `f|NULL`
  - must_observe: `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `26|174`
  - must_observe: the row's pip aria-label reads `Unshared` and the summary reads `26 public`
  - must_not_observe: `1` documents.list operation after the unshare
  - must_not_observe: the summary still reading `27 public` 3000ms after the documents.unshare response
  - must_not_observe: psql still reading `t` after the unshare answered 200
  - must_not_observe: an empty `[data-testid="library-filter-share-summary"]` (the summary omitted because the count query failed)

</details>

### AC-3 — nothing reads shared before the write has answered, and both the row and the count converge within 3000ms

**GIVEN** document 200 at `f|NULL`, all P=4 pages loaded, and a requestAnimationFrame sampler recording the row's pip aria-label and the summary text on every frame  
**WHEN** document 200 is shared from its row menu  
**THEN** no sampled frame earlier than the documents.share responseStart (Resource Timing, same clock) shows `Shared` or `27 public`, and a frame showing both `Shared` and `27 public` exists within 3000ms after its responseEnd

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts` |
| Test function | `BFF13-002 AC-3` |
| Tier | `e2e` |
| Verification service | real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - an onMutate or setQueryData optimistic write flips the pip or the summary before the documents.share response, so a pre-response frame reads `Shared` or `27 public`
  - the count query is not refetched, so no frame within 3000ms shows `27 public`
  - the infinite list is not refetched, so no frame within 3000ms shows the row `Shared`
  - the summary is a static value computed once at page load, so it never leaves `26 public`
- **evidence**: event_log (capture required: True)
- **case 1** — start `library_fully_loaded` · actor: user
  - step: sign in, `page.goto('/library')`, press Show more until it is gone
  - step: via `page.evaluate`, start a requestAnimationFrame loop pushing `{t: performance.now(), pip: <row pip aria-label>, summary: <summary text>}` to `window.__bff13Frames`
  - step: share document 200 from its row menu; wait for the documents.share response, then 3000ms
  - step: read `window.__bff13Frames` and `performance.getEntriesByType('resource')` for the `/api/trpc/documents.share` entry's responseStart and responseEnd
  - step: restore in `finally`: if psql does not read `f|NULL`, press the row's `Unshare` and wait for `f|NULL`
  - must_observe: `0` frames with t < responseStart showing pip `Shared` or summary `27 public`
  - must_observe: at least `1` frame with t <= responseEnd + 3000 showing pip `Shared` and summary `27 public`
  - must_observe: more than `30` frames sampled across the window (the sampler really ran)
  - must_observe: psql reads `t` for document 200 before the restore
  - must_not_observe: a frame before responseStart reading `Shared` for document 200
  - must_not_observe: a frame before responseStart reading `27 public`
  - must_not_observe: every frame through responseEnd + 3000 still reading `26 public`
  - must_not_observe: an empty frame log (`0` frames sampled), which would make the before-response check vacuous

</details>

### AC-4 — a refused share invalidates nothing and changes nothing

**GIVEN** document 200 at `f|NULL` and all P=4 pages loaded  
**WHEN** the session is ended with a signed-in POST to /api/auth/sign-out and the already-rendered row's `Share` is then pressed  
**THEN** the documents.share response is 401, 0 documents.list operations follow within 3000ms, the row still reads Unshared, the summary still reads `26 public`, and psql still reads `f|NULL` and `26|174`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts` |
| Test function | `BFF13-002 AC-4` |
| Tier | `e2e` |
| Verification service | real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate
- **negative control** — would fail if:
  - invalidation runs in onSettled or onMutate instead of onSuccess, so documents.list operations follow a 401
  - the row is flipped optimistically, so it reads `Shared` although the write was refused
  - the proxy accepts the revoked cookie, so the share answers 200 and psql reads `t`
  - the Share item is a stub that never reaches /api/trpc, so no documents.share response (and no 401) is observed
- **evidence**: db_query (capture required: True)
- **case 1** — start `library_fully_loaded` · actor: user
  - step: sign in, `page.goto('/library')`, press Show more until it is gone
  - step: `page.request.post('/api/auth/sign-out')` from the same context; assert 200
  - step: arm the operation counter, open the row's `···` menu and press `Share`; wait for the documents.share response, then 3000ms
  - step: read the response status, the counters, the row, the summary, psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'" and psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"
  - must_observe: the documents.share response status is `401`
  - must_observe: exactly `0` documents.list operations after it
  - must_observe: the row's pip aria-label still reads `Unshared` and the summary still reads `26 public`
  - must_observe: `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints exactly `f|NULL`
  - must_observe: `psql -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `26|174`
  - must_not_observe: a documents.share status of `200`
  - must_not_observe: any documents.list operation after the 401
  - must_not_observe: the row reading `Shared`
  - must_not_observe: the summary reading `27 public`
  - must_not_observe: an empty `[data-testid="library-filter-share-summary"]` after the refused write

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The documents.list operation count after a settled share equals 5 when all 4 infinite pages are loaded. | AC-1 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-1"` |
| TC-2 | The count query's totalCount equals psql's is_public count after a settled unshare. | AC-2 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-2"` |
| TC-3 | The number of frames showing `Shared` before the documents.share responseStart equals 0. | AC-3 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-3"` |
| TC-4 | The documents.list operation count after a 401 share response equals 0. | AC-4 | e2e | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-4"` |

## READING LIST (canonical pattern first)

- packages/web/components/library/useShareMutation.ts — LIB12-001's hook (lands in sprint 12 wave C): the two onSuccess invalidation calls this task changes
- node_modules/@trpc/tanstack-react-query/dist/index.cjs :285-297 — getQueryKeyInternal: `{type:'query'}` vs `{type:'infinite'}` vs type-less path keys
- node_modules/@trpc/tanstack-react-query/dist/index.d.mts :298-313 — pathKey/pathFilter on every procedure
- packages/web/components/library/LibraryData.tsx — after LIB13-001/LIB13-002: the useSuspenseInfiniteQuery list and the LIBRARY_PUBLIC_COUNT_INPUT useQuery the invalidation must reach
- packages/web/lib/trpc/client.ts :24-30 — httpBatchStreamLink, no transformer (why the counter splits operations on `,`)
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/TASK-LIB12-001.md — the invalidation set and the search MUST NOT this task amends by one call

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/library/useShareMutation.ts (MODIFY)
- packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/server/**
- packages/platform/**
- packages/web/components/library/LibraryData.tsx
- packages/web/components/screens/LibraryScreen.tsx
- packages/web/components/molecules/**
- packages/web/components/organisms/**
- packages/web/app/**
- packages/web/lib/trpc/**
- packages/web/playwright.config.ts
- packages/web/e2e/sprint-12/**
- packages/web/e2e/fixtures/**
- .spec/e2e-policy/**

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: The share/unshare invalidation set: documents.list via pathFilter (every loaded infinite page plus the {limit:1, filters:{isPublic:true}} count query), documents.byId({id}), never documents.search
- **provide**: A mutation whose settled state implies the list rows and the Shared count are already refetched from the server
- **consume**: LIB12-001's useShareMutation hook (packages/web/components/library/useShareMutation.ts)
- **consume**: BFF12-002's documents.share / documents.unshare mutations
- **consume**: LIB13-001's infinite documents.list (infiniteQueryOptions over PLAT13-001's keyset cursor)
- **consume**: LIB13-002's documents.list({limit:1, filters:{isPublic:true}}) count query, rendered in DESIGN13-002's [data-testid="library-filter-share-summary"]
- **boundary_contract**: Invalidation happens only in onSuccess: a refused or failed write invalidates nothing
- **boundary_contract**: documents.search is never invalidated (sprint 12's settled MUST NOT; the search-path staleness is a declared carried gap)
- **boundary_contract**: The count is the server's filtered totalCount of the R1 query, never a field named sharedCount and never derived from loaded rows
- **boundary_contract**: No optimistic write: nothing on screen reads Shared or 27 before the documents.share response

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-3, AC-4)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-BFF-04 hop 5)
- .spec/prds/web-client/10-technical-requirements/04-api-design.md (documents.list: cursor-paginated infinite query)
- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 26, 28, 30, 31, 32)

**Interaction notes**

- HOOK DIFF (both mutations): `onSuccess: (data) => Promise.all([queryClient.invalidateQueries(trpc.documents.list.pathFilter()), queryClient.invalidateQueries({ queryKey: trpc.documents.byId.queryKey({ id: data.documentId }) })])` — LIB12-001's `setLinks` state write stays first in onSuccess, unchanged.
- OPERATION COUNTER: `new URL(req.url()).pathname` under `/api/trpc/` split on `,`; httpBatchStreamLink batches concurrent operations into one request, so count operations, not requests. No transformer is configured, so the direct count GET is `/api/trpc/documents.list?input=` + the URL-encoded raw JSON and the answer is `result.data.totalCount`.
- WHY 5: TanStack Query v5 refetches every loaded page of an active infinite query (4 at limit 50 over 200 documents) plus the active count query; byId is inactive on /library, so it is marked stale and not refetched.

**Pattern:** TanStack Query mutation invalidating by procedure path filter, invalidations returned from onSuccess

**Pattern source:** `trpc.io/docs/client/tanstack-react-query/usage#queryFilter; @trpc/tanstack-react-query 11.18.0 dist/index.d.mts:298-313 (pathKey/pathFilter)`

**Anti-pattern:** `documents.list.queryKey()` (type 'query' only) for an infinite list; `invalidateQueries()` with no filter; optimistic setQueryData on the count or the pages; a second invalidation site in LibraryData; `refetchType: 'all'` (refetches inactive byId/search entries too).

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/BFF13-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk. RED for AC-1/AC-2 is the sprint-12 hook as landed (1 documents.list operation, the count query alone); AC-3 and AC-4 are regression guards that must be shown to fail against a deliberately optimistic or onSettled variant in the RED cycle and that variant then discarded.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (sprint-12 invalidation still in place) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep "BFF13-002 AC-1"` | fails with `1` documents.list operation after the share, expected `5`; output captured under .tmp/BFF13-002/cycle-1/red/ |
| GREEN (lane) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium` | exit 0 and `4 passed` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| invalidation set | `grep -c "documents.list.pathFilter()" packages/web/components/library/useShareMutation.ts; grep -nE "documents\.list\.queryKey\(\)\|documents\.search\|onMutate\|setQueryData\|revalidatePath\|router\.refresh\|sharedCount" packages/web/components/library/useShareMutation.ts` | first command prints `2`; second prints nothing |
| world restored | `"$PG18/psql" "$DATABASE_URL" -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"; "$PG18/psql" "$DATABASE_URL" -Atc "select count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` | exactly `f\|NULL` then `26\|174` |
| lint + typecheck + boundaries (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/library/useShareMutation.ts e2e/sprint-13/bff13-002-share-invalidation.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus .tmp/BFF13-002/** evidence — see NOTES) |

## AGENT ASSIGNMENT

- planner `trpc-planner` / implementer `trpc-implementer` / reviewer `trpc-reviewer`
- Rationale: The change is the tRPC/TanStack Query key contract of CAP-BFF-04 hop 5 (which documents.list and byId keys a settled mutation invalidates); the trpc lens owns CAP-BFF-04 and the query-key semantics of @trpc/tanstack-react-query.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF13-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling (R1, R3, R5) in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: LIB12-001, BFF12-002, LIB13-001, LIB13-002
- Blocks: E2E13-003, EDGE13-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

FLOW-CLOSURE REPAIR R1 (applied): task_type FEATURE → INFRA per the accepted sprint-11/12 supporting-task shape; every AC `primary:false`, `flow_ref:null`; proof NOT reduced — `tdd_mode: red_first` and `requires_seeded_evidence: true` kept, every scenario and the real-service lane unchanged. Each AC `test_function` is the stable grep token `BFF13-002 AC-N`; every spec test title STARTS with that token followed by the AC title, so `--grep "BFF13-002 AC-N"` selects exactly one test. The surface-policy check moved out of TEST CRITERIA (former TC-5) into the verification gates, because it is not a test-runner command over a test_function; write_allowed is unchanged (the spec was already listed). || SPRINT-12 AMENDMENT (declared in SPRINT.md Deferred): this task changes one call per mutation inside LIB12-001's hook; it does not re-author LIB12-001, and LIB12-001's own lane (`packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts`) is not edited. || GATE STEP 31 NEEDS TWO LITERAL CORRECTIONS (orchestrator-owned, not changed here): (a) its expected `2 passed` must read `4 passed` — the task needs four ACs (happy, two edge, one error) and each is its own test; (b) its clause "no animation frame shows the row's Public state while the summary still reads 26 public ... because the mutation settles only after the refetch lands" is WRONG and must be replaced by AC-3's claim: the pages and the count query are separate queries whose refetches land at different moments, so a brief frame with the row Public beside `26 public` is possible; what IS guaranteed is that nothing reads Shared or 27 before the documents.share response and both converge within 3000ms. Returning the invalidations from onSuccess keeps the MUTATION pending until both land; it does not synchronise two query renders. Step 31's 'loads every page until the row is present' also under-states the arrange: document 200 is row 1, so the spec presses Show more until the control is gone (P = 4) to prove every loaded page refetches. || WRITE-ALLOWED FLAG: CONSOLIDATED.json lists two paths; the RED/GREEN evidence under `.tmp/BFF13-002/**` that the verification protocol requires is not listed — kept exact here, flagged for the orchestrator to add (LIB12-001 precedent lists `.tmp/LIB12-001/**`). || AC-4 relies on AUTH12-001's proven behaviour that a signed-out cookie is refused with 401 at zero device cost; the client has no global 401 redirect (lib/trpc/client.ts), so the page stays on /library. || All four tests share document 200 and must run serially in one worker (`test.describe.configure({ mode: 'serial' })`); each restores through the real Unshare in `finally`, and gate step 32 re-checks `f|NULL` and `26|174`. || human_test_hook: bff13-002-share-invalidation spec: after share/unshare of document 200, 5 documents.list operations, 0 documents.search, and the count query's totalCount 27 then 26 == psql

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "BFF13-002", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"share_audit_world_held": {"description": "The R5 search world held by the gate's boot steps: E2E_SEED_MODE=search on the private cluster 127.0.0.1:55413, database holocron_test_s13_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1, local inference fleet up", "seed_method": "cli", "records": ["`E2E_SEED_MODE=search E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_gate HOLO_DANGEROUS_ALLOW_PROD_DB=1 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)`", "E2E13-001's `readShareAuditWorld()` passes: 200 documents, 26 public, 174 private, and document 200 `00000000-0000-4000-8000-b000000000c8` reads `f|NULL`", "`psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `26|174`"]}, "operator_session_real_form": {"description": "The operator signed in through the REAL /sign-in form; the session cookie is minted by BetterAuth into real D1", "seed_method": "ui_flow", "records": ["the existing real-sign-in fixture drives `[data-testid=\"sign-in-form\"]` and lands on /library", "the only legal storageState is the empty form `{ cookies: [], origins: [] }`"]}, "library_fully_loaded": {"description": "/library with no chip and every page of the infinite list loaded through LIB13-001's Show more control", "seed_method": "ui_flow", "records": ["`page.goto('/library')` renders 50 rows and `50 of 200 documents`", "three presses of `[data-testid=\"library-show-more\"]` render 200 `[data-document-id]` rows, `200 documents`, and no Show more control", "`[data-testid=\"library-filter-share-summary\"]` reads `26 public`"]}, "doc200_shared_through_the_product": {"description": "Document 200 shared by its own row's `···` menu `Share` item (LIB12-001 over BFF12-002), never by a database write", "seed_method": "public_api", "records": ["the row menu's `Share` produces one `documents.share` POST answering 200", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints `t|mcp-` followed by a uuid", "`[data-testid=\"library-filter-share-summary\"]` reads `27 public`"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the R5 world at `26|174` with document 200 at `f|NULL` and /library showing all 200 rows across P=4 loaded pages WHEN document 200 is shared from its row menu THEN within 3000ms after the documents.share response exactly 5 documents.list operations (the 4 infinite pages plus the one {limit:1, filters:{isPublic:true}} query) and 0 documents.search operations cross the wire, the count query's totalCount is 27, psql reads `27|173`, and the row reads Shared", "flow_ref": null, "test_file": "packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts", "test_function": "BFF13-002 AC-1", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-1\"", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["the hook still invalidates `trpc.documents.list.queryKey()` (sprint 12 as written): its `{type:'query'}` key matches only the count query, so 1 documents.list operation follows the share and the row keeps its hollow ring", "the share is a no-op or never reaches /api/trpc, so 0 documents.share responses arrive and psql still reads `26|174`", "the count is a static value computed once at page load, so the direct count GET reads 27 while the summary still reads `26 public`", "the hook invalidates documents.search or everything (`invalidateQueries()` with no filter), so a documents.search operation or a byId refetch crosses the wire", "the row is flipped optimistically instead of refetched, so 0 documents.list operations follow the share"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "library_fully_loaded", "action": {"actor": "user", "steps": ["sign in through the real /sign-in form and `page.goto('/library')` at 1440x1000", "press `[data-testid=\"library-show-more\"]` until it is gone; assert 200 `[data-document-id]` rows and record P = 4 loaded pages", "wait for the network to go idle, then arm a `page.on('request')` counter that splits each `/api/trpc/<paths>` batch path on `,` and counts `documents.list` and `documents.search` operations", "open the `···` menu of `[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` and press `Share`; wait for the `documents.share` response, then 3000ms", "read the counters, page.request.get('/api/trpc/documents.list?input=' + encodeURIComponent('{\"limit\":1,\"filters\":{\"isPublic\":true}}')) and its `result.data.totalCount`, psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\" and psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"", "restore in `finally`: if psql does not read `f|NULL`, press the row's `Unshare` and wait for `f|NULL`"]}, "end_state": {"must_observe": ["exactly `5` documents.list operations after the documents.share response (P=4 pages + 1 count query)", "exactly `0` documents.search operations in the same window", "the direct count GET's `totalCount` is `27`", "`psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints `27|173`", "the row's `[data-share-affordance=\"pip\"]` aria-label reads `Shared` and `[data-testid=\"library-filter-share-summary\"]` reads `27 public`"], "must_not_observe": ["`1` documents.list operation (the count query alone, the sprint-12 `queryKey()` signature)", "`0` documents.list operations after the share", "any documents.search operation", "a count GET `totalCount` of `26` after a successful share", "the row still reading `Unshared` 3000ms after the documents.share response"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 shared through its row menu with psql at `27|173` and all P=4 pages loaded WHEN the row's `Unshare` is pressed THEN within 3000ms after the documents.unshare response exactly 5 documents.list and 0 documents.search operations cross the wire, the count query's totalCount is 26, psql reads `f|NULL` and `26|174`, and the row reads Unshared", "flow_ref": null, "test_file": "packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts", "test_function": "BFF13-002 AC-2", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-2\"", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["only the count query is invalidated (`queryKey()`), so 1 documents.list operation follows and the row keeps reading `Shared` while psql reads `f`", "unshare invalidates nothing, so the summary stays at `27 public` after psql reads `26|174`", "the unshare call is stubbed, so psql still reads `t|mcp-…`"]}, "evidence": {"artifact_type": "db_query", "required_capture": true}, "cases": [{"start_ref": "doc200_shared_through_the_product", "action": {"actor": "user", "steps": ["sign in, `page.goto('/library')`, press Show more until it is gone (200 rows, P = 4)", "arrange: share document 200 from its row menu and wait until psql reads `t` and the summary reads `27 public`", "wait for network idle, arm the operation counter, open the row's `···` menu and press `Unshare`; wait for the `documents.unshare` response, then 3000ms", "read the counters, the direct count GET, psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\" and psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\""]}, "end_state": {"must_observe": ["exactly `5` documents.list operations after the documents.unshare response", "exactly `0` documents.search operations", "the direct count GET's `totalCount` is `26`", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints exactly `f|NULL`", "`psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `26|174`", "the row's pip aria-label reads `Unshared` and the summary reads `26 public`"], "must_not_observe": ["`1` documents.list operation after the unshare", "the summary still reading `27 public` 3000ms after the documents.unshare response", "psql still reading `t` after the unshare answered 200", "an empty `[data-testid=\"library-filter-share-summary\"]` (the summary omitted because the count query failed)"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 at `f|NULL`, all P=4 pages loaded, and a requestAnimationFrame sampler recording the row's pip aria-label and the summary text on every frame WHEN document 200 is shared from its row menu THEN no sampled frame earlier than the documents.share responseStart (Resource Timing, same clock) shows `Shared` or `27 public`, and a frame showing both `Shared` and `27 public` exists within 3000ms after its responseEnd", "flow_ref": null, "test_file": "packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts", "test_function": "BFF13-002 AC-3", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-3\"", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["an onMutate or setQueryData optimistic write flips the pip or the summary before the documents.share response, so a pre-response frame reads `Shared` or `27 public`", "the count query is not refetched, so no frame within 3000ms shows `27 public`", "the infinite list is not refetched, so no frame within 3000ms shows the row `Shared`", "the summary is a static value computed once at page load, so it never leaves `26 public`"]}, "evidence": {"artifact_type": "event_log", "required_capture": true}, "cases": [{"start_ref": "library_fully_loaded", "action": {"actor": "user", "steps": ["sign in, `page.goto('/library')`, press Show more until it is gone", "via `page.evaluate`, start a requestAnimationFrame loop pushing `{t: performance.now(), pip: <row pip aria-label>, summary: <summary text>}` to `window.__bff13Frames`", "share document 200 from its row menu; wait for the documents.share response, then 3000ms", "read `window.__bff13Frames` and `performance.getEntriesByType('resource')` for the `/api/trpc/documents.share` entry's responseStart and responseEnd", "restore in `finally`: if psql does not read `f|NULL`, press the row's `Unshare` and wait for `f|NULL`"]}, "end_state": {"must_observe": ["`0` frames with t < responseStart showing pip `Shared` or summary `27 public`", "at least `1` frame with t <= responseEnd + 3000 showing pip `Shared` and summary `27 public`", "more than `30` frames sampled across the window (the sampler really ran)", "psql reads `t` for document 200 before the restore"], "must_not_observe": ["a frame before responseStart reading `Shared` for document 200", "a frame before responseStart reading `27 public`", "every frame through responseEnd + 3000 still reading `26 public`", "an empty frame log (`0` frames sampled), which would make the before-response check vacuous"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 at `f|NULL` and all P=4 pages loaded WHEN the session is ended with a signed-in POST to /api/auth/sign-out and the already-rendered row's `Share` is then pressed THEN the documents.share response is 401, 0 documents.list operations follow within 3000ms, the row still reads Unshared, the summary still reads `26 public`, and psql still reads `f|NULL` and `26|174`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts", "test_function": "BFF13-002 AC-4", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-4\"", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium on the held built Worker 127.0.0.1:8788 and the real device origin 127.0.0.1:14112, the real /api/trpc wire watched with page.on('request') and page.on('response'), and read-only psql on 127.0.0.1:55413/holocron_test_s13_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["invalidation runs in onSettled or onMutate instead of onSuccess, so documents.list operations follow a 401", "the row is flipped optimistically, so it reads `Shared` although the write was refused", "the proxy accepts the revoked cookie, so the share answers 200 and psql reads `t`", "the Share item is a stub that never reaches /api/trpc, so no documents.share response (and no 401) is observed"]}, "evidence": {"artifact_type": "db_query", "required_capture": true}, "cases": [{"start_ref": "library_fully_loaded", "action": {"actor": "user", "steps": ["sign in, `page.goto('/library')`, press Show more until it is gone", "`page.request.post('/api/auth/sign-out')` from the same context; assert 200", "arm the operation counter, open the row's `···` menu and press `Share`; wait for the documents.share response, then 3000ms", "read the response status, the counters, the row, the summary, psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\" and psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\""]}, "end_state": {"must_observe": ["the documents.share response status is `401`", "exactly `0` documents.list operations after it", "the row's pip aria-label still reads `Unshared` and the summary still reads `26 public`", "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints exactly `f|NULL`", "`psql -Atc \"select count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `26|174`"], "must_not_observe": ["a documents.share status of `200`", "any documents.list operation after the 401", "the row reading `Shared`", "the summary reading `27 public`", "an empty `[data-testid=\"library-filter-share-summary\"]` after the refused write"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The documents.list operation count after a settled share equals 5 when all 4 infinite pages are loaded.", "maps_to_ac": "AC-1", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-1\""}, {"id": "TC-2", "type": "test_criterion", "description": "The count query's totalCount equals psql's is_public count after a settled unshare.", "maps_to_ac": "AC-2", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-2\""}, {"id": "TC-3", "type": "test_criterion", "description": "The number of frames showing `Shared` before the documents.share responseStart equals 0.", "maps_to_ac": "AC-3", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-3\""}, {"id": "TC-4", "type": "test_criterion", "description": "The documents.list operation count after a 401 share response equals 0.", "maps_to_ac": "AC-4", "verify": "E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts --project=chromium --grep \"BFF13-002 AC-4\""}]}
-->

## Handoff

```json
{
  "task": "BFF13-002",
  "commit_sha": "22d8a21d6d66a51cd255c60ec9ffc18f55bfe6cf",
  "done": "Landed the one-hook invalidation contract (packages/web/components/library/useShareMutation.ts: both mutations' onSuccess now setLinks first and RETURN Promise.all of documents.list.pathFilter() + byId queryKey invalidations, so a settled share/unshare refetches all 4 loaded infinite pages plus the {limit:1, filters:{isPublic:true}} count query, marks byId stale without a wire op, never touches search, and stays pending until the refetch lands) plus the new serial 4-AC lane packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts with per-AC event-log evidence; committed as 22d8a21d6 with complete cycle-1 RED (landed hook: 2 list ops not 5; discarded optimistic variant caught pre-response Shared frames; discarded onSettled variant leaked 3 list ops past a refusal) and GREEN (full suite 4 passed on canonical 8788/14112 against the held R5 world, world restored to f|NULL|26|174), independently re-run live and APPROVED by trpc-reviewer, merged to main as 9035437e0.",
  "deviations": [
    "AC-4's refusal is asserted from the streamed tRPC chunk, not the HTTP status (spec AC-4 try block, ~packages/web/e2e/sprint-13/bff13-002-share-invalidation.spec.ts:517): the operator client is httpBatchStreamLink, so a refused share answers HTTP 200 with {\"code\":\"UNAUTHORIZED\",\"httpStatus\":401} inside the ndjson body — proven against the live worker where a bare curl no-cookie POST does answer transport-401 but the browser batch call never does — so asserting response.status()===401 is unachievable against the real client.",
    "Most RED/GREEN cycles ran on private ports (worker 18788, origin 24112, private Postgres 18 cluster under .tmp/BFF13-002/pgdata on 55433) because a sibling lane owned 8788/14112 and the cluster-wide advisory lock on 55413; the final GREEN full suite was re-run byte-compliantly on canonical 8788/14112 with DATABASE_URL pinned to the private cluster, which the verify command's own DATABASE_URL=\"$DATABASE_URL\" placeholder permits.",
    "The RED observation for AC-1/AC-2 is 2 documents.list operations, not the task file's predicted 1: the landed sprint-12 hook's refreshSettled also fires queryClient.fetchQuery over LIBRARY_LIST_INPUT, adding a second list op after the count-query invalidation — same failure essence (infinite pages never refetched), just a different count, because the task was authored before LIB13-001/LIB13-002 landed."
  ],
  "concerns": [
    "Any lane running the documented stop command pkill -TERM -f scripts/e2e-web.mjs kills every hold on the machine, not just its own — my stack died four times this cycle to sibling-lane stops, so the reviewer's re-runs should boot-and-run in one tight window and re-check stack liveness immediately before asserting.",
    "wrangler dev stacks under concurrent lane load die silently after a few minutes with an empty '✘ [ERROR]' (see wrangler-*.log references in .tmp/e2e-web/logs/worker.log) — one AC-4 attempt answered 500 from a dying worker before the healthy-stack 401 was proven.",
    "AC-4 depends on page.request.post('/api/auth/sign-out') clearing the shared cookie jar so the in-page fetch goes out credential-less; if better-auth's session_data cookie-cache (300s) ever authorizes from a jar the sign-out missed, the refused share would silently write again — the psql f|NULL oracle is the backstop."
  ],
  "findings": [
    "httpBatchStreamLink transports per-procedure errors inside an HTTP-200 ndjson stream chunk ({\"error\":{\"data\":{\"httpStatus\":401,\"code\":\"UNAUTHORIZED\"}}}) — transport status on any batched operator mutation is meaningless and future ACs must read the chunk (diagnostic artifact .tmp/BFF13-002/diagnose-full-ac4.mjs shows the exact wire bytes).",
    "Playwright's page.request APIRequestContext shares the browser context's cookie jar, so a sign-out POST through it (Set-Cookie expiring both better-auth cookies) really revokes the page's subsequent in-page fetches — proven by .tmp/BFF13-002/diagnose-inpage.mjs (jar empty, in-page fetch 401).",
    "The landed sprint-12 hook carried a third wire leg the plan's RED model missed — refreshSettled's fetchQuery(LIBRARY_LIST_INPUT) put a plain {limit:50} documents.list on the wire after every settled toggle — which this task's rewrite deletes along with the now-unused import.",
    "On the 200-row R5 world the arrange is a deterministic 3-press ladder (50 of 200 → 100 → 150 → 200 documents, P=4 pages), and each boot re-seeds, so readShareAuditWorld() from e2e/sprint-13/share-audit-world.ts is the right per-test preflight.",
    "A headless requestAnimationFrame sampler yields 400+ frames across the ~3.2s share window and Resource Timing responseStart/responseEnd share performance.now()'s clock, so AC-3's frame-vs-wire comparison is directly valid (its >30-frame bar is met by two orders of magnitude).",
    "A fail-safe restore pattern (psql check → row-menu Unshare → expect.poll, wrapped in try/finally) leaves the R5 world clean even when assertions fail mid-test, but an arrange that shares doc 200 needs an 'arranged' completion flag so its finally does not undo the shared state the subject step depends on."
  ],
  "scope_impact": [
    {
      "target": "BFF13-002",
      "found": "AC-4's statement 'the documents.share response is 401' and TC-4's wording describe a transport-level status the real batch-stream client never produces (HTTP 200 + UNAUTHORIZED/httpStatus:401 chunk), and the RED gate row predicts '1 documents.list operation' where the landed sprint-12 hook actually produces 2 (count invalidation + LIBRARY_LIST_INPUT fetchQuery).",
      "change": "Reword AC-4/TC-4 to 'the documents.share answer carries the UNAUTHORIZED chunk with httpStatus 401' and correct the RED gate row to '2 documents.list operations' so a future re-run's evidence matches the gate's expectations."
    },
    {
      "target": "BFF13-002",
      "found": "The verify commands hard-pin E2E_BASE_URL=8788 / E2E_ORIGIN_URL=14112 and the 55413 cluster, but sprint-13 lanes run concurrently and the e2e-web advisory lock is cluster-wide, so those endpoints cannot be assumed free (this cycle needed private ports + a private cluster, and a sibling's pkill stopped my holds four times).",
      "change": "Have the sprint gate serialize lane holds (or declare per-lane E2E_BASE_URL/E2E_ORIGIN_URL/cluster envs) and treat DATABASE_URL as the only portable parameter, which the verify commands already parameterize."
    }
  ],
  "feedback": [
    "The task's wire model was written pre-LIB13-001/LIB13-002 ('no transformer', 'plain 50-row query', '1 op RED') — three small corrections that cost one RED re-read each; a refresh against landed dependencies before TDD gates would have saved a diagnostic cycle.",
    "The banned-token grep gate for useShareMutation.ts also matches comments, which is good for enforcement but undocumented — my comment had to be phrased as 'the search procedure is never invalidated' to keep the file literally free of 'documents.search'.",
    "Everything else in the task file held up exactly as written: the 5-op contract, the must/must-not set, the surface policy, and the fixture pins all matched the live system once the stack was up."
  ]
}
```
