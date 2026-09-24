# LIB12-001 — The Library row's Share action mints a link and shows it in place, with no navigation

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: a159cef73ed8a4d16a4784e14faf94e6d88bb93a
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** Pressing a Library row's Share item today mutates nothing and renders nothing.

**Why it matters.** This is the gate sentence's own half — the URL appears in the same view, with no navigation.

**Current.** actions.ts:11-13 exports toggleShare as an EMPTY body under TODO(data-wiring); LibraryData.tsx:122,181 hands that no-op to both mounts; `grep -rn useMutation packages/web` returns 0 hits; LibraryDocument.url is never populated so Open (:46) and Copy link (:57) never render.

**Desired.** One hook owns both mutations; the settled shareUrl lands on the row; list and byId are invalidated and search is not; the Server Action is gone.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST delete the no-op toggleShare and write the settled answer in onSuccess; MUST invalidate documents.list and documents.byId and MUST NOT invalidate documents.search.
- NEVER: NEVER write in onMutate; NEVER call revalidatePath or router.refresh on the share path; NEVER read the URL from the list-row projection; NEVER edit LibraryRow.tsx, LibraryRowActions.tsx, ShareStatePip.tsx or ShareControl.tsx.
- STRICTLY: STRICTLY one hook serving both LibraryData and LibrarySearchData, and `toast.add({ title: 'Link copied' })` inside writeText's fulfilment handler — a sonner-style `toast(...)` silently does nothing here.

## SPECIFICATION

**Objective:** Make the row's Share action mint a real link through the BFF mutation and present it in place, with no navigation and no optimistic render.

**Success state:** Share leaves page.url() byte-identical and framenavigated at 0, and the row grows exactly 1 [data-share-url] equal to `https://docs.holocrnlib.com/d/` || the token psql reports. Unshare removes readout, Copy link and Open with psql at `f|NULL`. On /library, a real documents.share of document 19 is followed by 0 documents.search requests on the real /api/trpc wire, and the row still shows the settled [data-share-url].

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_lane_world_held** (cli): The gate's held default world (steps 1-4) on the private cluster, port 55412, database named literally holocron_nonprod
  - `pnpm e2e:web --no-playwright --hold` prints `"documents": 19`, `"document_assets": 6`, `"seed_version": 19`
  - `readShareWorld()` passes its preflight: 19 documents, 6 document_assets, 3 image nodes on document 7
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1
  - `signIn(page)` drives `[data-testid="sign-in-form"]` and lands on /library
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`
- **doc19_unshared_through_the_product** (public_api): Document 19 `00000000-0000-4000-8000-b00000000013` — the corpus's sacrificial row (seed-e2e.ts:82, excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219) — unshared through the product, never by a database write
  - `page.request.post('/api/trpc/documents.unshare', ...)` from the signed-in context answers 200
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'"` prints exactly `f|NULL`
  - no INSERT and no UPDATE anywhere; the psql oracle is SELECT-only

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the row's Share action mints a link and shows it in place with no navigation

**GIVEN** document 19 is at `f|NULL` and the operator is on /library at 1440x1000  
**WHEN** the row keyed by data-document-id `00000000-0000-4000-8000-b00000000013` has `Share` clicked  
**THEN** the navigation counter stays 0 and the row holds exactly 1 [data-share-url] equal to the token Postgres reports

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts` |
| Test function | `LIB12-001 AC-1 the row's Share action mints a link and shows it in place with no navigation` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112, with read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112, with read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the Share item is still the empty no-op Server Action, so the row is unchanged and Postgres still reports an empty share_token
  - the URL is rendered optimistically in onMutate, so a readout exists while Postgres still reports NULL
  - the readout is a static mock string that does not match the token Postgres minted
  - revalidatePath or router.refresh is used, so the toggle smuggles a navigation
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc19_unshared_through_the_product` · actor: user
  - step: sign in and `page.goto('/library')` at 1440x1000
  - step: arm a `page.on('framenavigated')` counter and record `page.url()`
  - step: assert the row's pip reads `Unshared` and the row holds 0 [data-share-url]
  - step: open the row's `More actions` menu, click `Share`, wait for the row's [data-share-url]
  - step: read the rendered text and `psql -Atc "select share_token from documents where id='00000000-0000-4000-8000-b00000000013'"`
  - must_observe: the framenavigated counter is exactly 0 and `page.url()` is byte-identical before and after
  - must_observe: the row holds exactly 1 `[data-share-url]`, 70 characters long, matching `^https://docs\.holocrnlib\.com/d/mcp-[0-9a-f-]{36}$`
  - must_observe: that text === `https://docs.holocrnlib.com/d/` + the share_token psql reports AFTER the toggle
  - must_observe: the pip's aria-label flips from `Unshared` to `Shared` in the same window
  - must_not_observe: a framenavigated count above 0, or a changed `page.url()`
  - must_not_observe: 0 `[data-share-url]` on the row after the toggle
  - must_not_observe: the committed literal `share-e2e-revoked` in the rendered URL
  - must_not_observe: a readout present while psql still reports an empty (NULL) share_token

</details>

### AC-2 — a real documents.share of document 19 on /library is followed by 0 documents.search requests, and the row still shows the settled share URL

**GIVEN** document 19 is at `f|NULL` and the operator is on /library (the archive list, not `/library?q=inference`)  
**WHEN** the archive row keyed by data-document-id `00000000-0000-4000-8000-b00000000013` is shared and the real /api/trpc wire is watched for 3000ms after the mutation settles  
**THEN** exactly 1 documents.share and 0 documents.search requests, and the row still holds 1 [data-share-url]

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts` |
| Test function | `LIB12-001 AC-2 a real documents.share of document 19 on /library is followed by 0 documents.search requests, and the row still shows the settled share URL` |
| Tier | `e2e` |
| Verification service | real chromium watching the real /api/trpc wire on the held built Worker on 127.0.0.1:8788 |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium watching the real /api/trpc wire on the held built Worker on 127.0.0.1:8788
- **negative control** — would fail if:
  - a documents.search request reaches the real /api/trpc wire after the share, or the settled readout is removed and the row falls back to 0 [data-share-url]
  - the counter is a static expectation instead of `page.on('request')` over the real wire
  - the mutation is a no-op stub, so 0 documents.share requests reach /api/trpc at all
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc19_unshared_through_the_product` · actor: user
  - step: sign in and `page.goto('/library')` (the archive list, not `/library?q=inference`)
  - step: arm a `page.on('request')` collector over `/api/trpc`
  - step: share the document 19 archive row and wait for its [data-share-url]
  - step: wait 3000ms after the mutation settles and partition the paths by procedure
  - must_observe: exactly 1 collected path contains `documents.share`
  - must_observe: exactly 0 collected paths contain `documents.search` after the share request
  - must_observe: at least 1 collected path contains `documents.list`
  - must_observe: 3000ms later the row still holds 1 `[data-share-url]` carrying the same 70-character string
  - must_not_observe: a `documents.search` request issued after the mutation settled
  - must_not_observe: 0 `[data-share-url]` at the end of the 3000ms window
  - must_not_observe: an empty request collection (the wire was never watched)

</details>

### AC-3 — Unshare removes the readout, Copy link and Open together and Postgres agrees

**GIVEN** document 19 is shared from AC-1's leg  
**WHEN** `Unshare` is clicked from the row's menu  
**THEN** the row holds 0 [data-share-url], 0 `Copy link`, 0 `Open`, the pip reads `Unshared`, and psql prints `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts` |
| Test function | `LIB12-001 AC-3 Unshare removes the readout, Copy link and Open together and Postgres agrees` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 with read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 with read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - unshare is issued as documents.share with isPublic:false — the tool the device rejects — so the row stays public with a non-empty share_token
  - `Open` is left behind `{url && ...}` alone rather than `{shared && url && ...}`, so an unshared row still offers Open on a dead link
  - the readout is removed optimistically while the mutation is in flight, or the mutation is a no-op stub and only the pip flips
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc19_unshared_through_the_product` · actor: user
  - step: share document 19 and wait for its [data-share-url]
  - step: click `Unshare` from the row's menu
  - step: re-open the menu, count its items, read psql
  - must_observe: the row holds 0 `[data-share-url]` after the unshare settles
  - must_observe: the menu holds 0 items reading `Copy link`, 0 reading `Open`, and exactly 1 reading `Share`
  - must_observe: the pip's aria-label reads `Unshared`
  - must_observe: psql prints exactly `f|NULL` for `00000000-0000-4000-8000-b00000000013`
  - must_not_observe: an `Open` item surviving the unshare
  - must_not_observe: a non-empty share_token in Postgres after the unshare settled
  - must_not_observe: a pip still reading `Shared`, or 1 or more `[data-share-url]`

</details>

### AC-4 — a re-share mints a fresh token and badge and readout move with Postgres in one window

**GIVEN** document 19 has been shared then unshared, so the column is NULL  
**WHEN** it is shared a second time  
**THEN** the new readout is a different 70-character URL, Postgres holds exactly 1 row carrying it, and the pip agrees

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts` |
| Test function | `LIB12-001 AC-4 a re-share mints a fresh token and badge and readout move with Postgres in one window` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the client caches the first URL and re-renders it, so the readout is a static string no longer matching the minted token
  - the row reports public from a local flag disconnected from the column, so the pip reads `Shared` while Postgres holds 0 rows
  - the mutation is stubbed and the second share returns the first answer with no round trip
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc19_unshared_through_the_product` · actor: user
  - step: share document 19 and record readout A and the token psql reports
  - step: unshare it and confirm psql prints `f|NULL`
  - step: share it again and record readout B and the token psql reports
  - must_observe: readout B matches `^https://docs\.holocrnlib\.com/d/mcp-[0-9a-f-]{36}$` and is 70 characters long
  - must_observe: readout B !== readout A — the unshare NULLed the column so the second share minted a fresh `mcp-<uuid>`
  - must_observe: readout B === `https://docs.holocrnlib.com/d/` + the token psql reports after the second share
  - must_observe: `select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and is_public and share_token is not null` returns exactly 1 while the pip reads `Shared`
  - must_not_observe: readout B byte-identical to readout A
  - must_not_observe: the literal `share-e2e-revoked` in either readout
  - must_not_observe: a Postgres count of 0 while the pip reads `Shared`
  - must_not_observe: an empty readout after the second share

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The row's URL originates in the mutation RESULT held in client state, not the list-row projection. | AC-1 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-1"` |
| TC-2 | onSuccess invalidates list and byId and never search; nothing is written in onMutate and no revalidatePath or router.refresh appears on the share path. | AC-2 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-2"` |
| TC-3 | The no-op Server Action is gone: actions.ts exports retryLibrary only and onToggleShare is optional. | AC-3 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-3"` |
| TC-4 | The operator surface policy governs lib12-001-row-share.spec.ts (exit 0): relative page.goto('/library'), [data-share-url] and library-row targets, no page.route, addCookies, INSERT INTO documents or test.skip. | AC-4 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `packages/web/app/(app)/library/actions.ts` :1-25 — the empty toggleShare body this task deletes; retryLibrary stays
- `packages/web/components/library/LibraryData.tsx` :100-125, 155-185 — both LibraryScreen mounts and toLibraryDocument, which gains url from the hook's link map
- `packages/web/components/screens/LibraryScreen.tsx` :26-33, 85-95, 150-185 — onToggleShare (becomes optional), handleCopyLink (moves to .then(ok, noop)), the LibraryRow mapping
- `packages/web/app/(app)/library/(list)/page.tsx` :9, 104-118, 133-146, 158-170 — the four offline branches passing onToggleShare={toggleShare} and the import that must go
- `packages/web/components/screens/DocumentScreen.tsx` :119-136 — the landed writeText(...).then(() => toast.add({ title: 'Link copied' }), () => {}) pattern

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/library/useShareMutation.ts (NEW)
- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/app/(app)/library/actions.ts (MODIFY — delete toggleShare)
- packages/web/app/(app)/library/(list)/page.tsx (MODIFY)
- packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts (NEW — PLANNER-DECLARED ADDITION; see NOTES)
- .tmp/LIB12-001/** (NEW — evidence)

**WRITE-PROHIBITED**

- packages/web/components/organisms/LibraryRow.tsx
- packages/web/components/molecules/LibraryRowActions.tsx
- packages/web/components/molecules/ShareStatePip.tsx
- packages/web/components/molecules/ShareControl.tsx
- packages/web/server/**
- packages/platform/**
- packages/web/e2e/sprint-10/**
- packages/web/e2e/sprint-11/**

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: packages/web/components/library/useShareMutation.ts — the one client hook calling documents.share/unshare, holding each settled shareUrl in client state keyed by document, invalidating documents.list and documents.byId
- **provide**: A Library row whose Share action mints a link and presents it in the SAME view with 0 navigations
- **provide**: actions.ts exports retryLibrary only; LibraryScreenProps.onToggleShare becomes optional
- **consume**: BFF12-002's documents.share / documents.unshare returning {documentId, isPublic, shareToken, shareUrl, revocationSlaSeconds: 60}
- **consume**: DESIGN12-001's ShareUrlReadout and the `Public link` label
- **consume**: DESIGN12-002's row presentation: data-share-surface="document-row" and the [data-share-url] readout on LibraryRow
- **boundary_contract**: NEVER optimistic: the state write and every invalidation happen in onSuccess, never onMutate
- **boundary_contract**: documents.search is NOT invalidated — the search row shape carries no token, so an invalidation would erase the merged shareUrl (CAP-BFF-04 hop 5 lists list and byId only)
- **boundary_contract**: The URL comes from the MUTATION RESULT held in client state, never from the list-row projection — list_documents gains no share fields (settled 4-2)
- **boundary_contract**: No revalidatePath and no router.refresh on the share path; the copy confirmation fires only in writeText's fulfilment handler (.then(ok, noop), DocumentScreen.tsx:131-134)

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-01 AC-1, AC-2)
- .spec/prds/web-client/10-technical-requirements/10-routing.md:59
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 13-15)

**Interaction notes**

- HOOK: `'use client'` `export function useShareMutation()` — useTRPC() + useQueryClient() + two `useMutation(trpc.documents.share.mutationOptions({ onSuccess }))`. State `const [links, setLinks] = useState<Record<string, string | undefined>>({})`. share onSuccess: `setLinks(prev => ({ ...prev, [data.documentId]: data.shareUrl }))` then invalidate `trpc.documents.list.queryKey()` and `trpc.documents.byId.queryKey({ id: data.documentId })`. unshare onSuccess: same with `undefined`. NO onMutate. Returns `{ links, toggle(documentId, next), pending }`. LibraryData and LibrarySearchData both call it and map `url: links[row.id]`. LibraryScreen: `onToggleShare?: (documentId: string) => void`; handleCopyLink becomes `navigator.clipboard.writeText(url).then(() => toast.add({ title: 'Link copied' }), () => {})`. packages/web/app/(app)/library/(list)/page.tsx: drop the import and the four offline-branch props. RED: write the spec first; AC-1 fails with 0 [data-share-url] and psql still NULL.

**Pattern:** TanStack Query mutation in the client island layer, settled-answer write in onSuccess, explicit invalidation set, Server Action deleted

**Pattern source:** `packages/web/components/library/LibraryData.tsx:100-125; packages/web/components/screens/DocumentScreen.tsx:119-136`

**Anti-pattern:** An optimistic onMutate write; revalidatePath or router.refresh; invalidating documents.search; rebuilding the URL from a hardcoded origin; a second mutation in LibrarySearchData; a Server Action returning the link, whose answer cannot reach the hydrated cache.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/LIB12-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (the Share item is still a no-op) | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep "LIB12-001 AC-1"` | fails with 0 [data-share-url] and psql reporting an empty share_token; output under .tmp/LIB12-001/cycle-1/red/ |
| GREEN (lane) | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium` | exit 0 and `4 passed` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| no-op action gone; no navigation; no search invalidation | `grep -rn "toggleShare" packages/web/app packages/web/components; grep -rn "revalidatePath\|router.refresh\|documents.search" packages/web/components/library/useShareMutation.ts` | 0 matches from both greps |
| lint + typecheck + boundaries + public-tree (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/library/useShareMutation.ts components/library/LibraryData.tsx components/screens/LibraryScreen.tsx "app/(app)/library/actions.ts" "app/(app)/library/(list)/page.tsx" e2e/sprint-12/lib12-001-row-share.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries && pnpm --filter @holocron/web verify:public-tree` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: The client island layer of /library — a TanStack Query mutation, the invalidation set, and the deletion of a no-op Server Action — is App Router client/server boundary work owned by the Next.js lens. Source: nextjs SHARE12-003 (+ trpc SHARE12-002).

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/LIB12-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: BFF12-002, DESIGN12-001
- Blocks: LIB12-002, E2E12-002, E2E12-003, EDGE12-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

PLANNER-DECLARED ADDITION: CONSOLIDATED.json names five product files and no test file; this task also writes packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts (LIB11-003 precedent) plus .tmp/LIB12-001/**. || SUBJECT RULING: this lane binds DOCUMENT 19, the corpus's sacrificial row. It does NOT touch document 7 — E2E12-002's arrange and gate step 11 need `share-e2e-legacy` live at wave E — and does NOT touch document 12, re-checked at `share-e2e-figures` by gate steps 6 and 27. Gate step 26's reset is the one restore. || The presentation half (the [data-share-url] element, data-share-surface="document-row", Open behind `shared && url`) is DESIGN12-002's in wave B; this task supplies the props and asserts the rendered result. || human_test_hook: row-share-mints-and-shows-the-link

## Amendments

- blocked report cycle 1, sha `30e95fcbe62a71d14ebb5c133b4f7873282a81a762778239d4e879360a08c6c0`: the route module is `packages/web/app/(app)/library/(list)/page.tsx`, not `packages/web/app/(app)/library/page.tsx`. AC-2 no longer shares document 19 on `/library?q=inference`. The held database `holocron_nonprod` has 0 passages, `seed:e2e --search-corpus` refuses that database name, and document 19 is not a search hit. A real `documents.share` of document 19 on `/library` is followed by 0 `documents.search` requests on the real `/api/trpc` wire, and the row still shows the settled `[data-share-url]`. No search mock, no passage seed, and `E2E_SEED_VERSION` stays 19.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB12-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_lane_world_held": {
   "description": "The gate's held default world (steps 1-4) on the private cluster, port 55412, database named literally holocron_nonprod",
   "seed_method": "cli",
   "records": [
    "`pnpm e2e:web --no-playwright --hold` prints `\"documents\": 19`, `\"document_assets\": 6`, `\"seed_version\": 19`",
    "`readShareWorld()` passes its preflight: 19 documents, 6 document_assets, 3 image nodes on document 7"
   ]
  },
  "operator_session_real_form": {
   "description": "The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1",
   "seed_method": "ui_flow",
   "records": [
    "`signIn(page)` drives `[data-testid=\"sign-in-form\"]` and lands on /library",
    "the only legal storageState is the empty form `{ cookies: [], origins: [] }`"
   ]
  },
  "doc19_unshared_through_the_product": {
   "description": "Document 19 `00000000-0000-4000-8000-b00000000013` \u2014 the corpus's sacrificial row (seed-e2e.ts:82, excluded from E2E_CIRCULATING_SHARE_TOKENS at :212-219) \u2014 unshared through the product, never by a database write",
   "seed_method": "public_api",
   "records": [
    "`page.request.post('/api/trpc/documents.unshare', ...)` from the signed-in context answers 200",
    "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'\"` prints exactly `f|NULL`",
    "no INSERT and no UPDATE anywhere; the psql oracle is SELECT-only"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN document 19 is at `f|NULL` and the operator is on /library at 1440x1000 WHEN the row keyed by data-document-id `00000000-0000-4000-8000-b00000000013` has `Share` clicked THEN the navigation counter stays 0 and the row holds exactly 1 [data-share-url] equal to the token Postgres reports",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts",
   "test_function": "LIB12-001 AC-1 the row's Share action mints a link and shows it in place with no navigation",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-1\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112, with read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112, with read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the Share item is still the empty no-op Server Action, so the row is unchanged and Postgres still reports an empty share_token",
      "the URL is rendered optimistically in onMutate, so a readout exists while Postgres still reports NULL",
      "the readout is a static mock string that does not match the token Postgres minted",
      "revalidatePath or router.refresh is used, so the toggle smuggles a navigation"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc19_unshared_through_the_product",
      "action": {
       "actor": "user",
       "steps": [
        "sign in and `page.goto('/library')` at 1440x1000",
        "arm a `page.on('framenavigated')` counter and record `page.url()`",
        "assert the row's pip reads `Unshared` and the row holds 0 [data-share-url]",
        "open the row's `More actions` menu, click `Share`, wait for the row's [data-share-url]",
        "read the rendered text and `psql -Atc \"select share_token from documents where id='00000000-0000-4000-8000-b00000000013'\"`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the framenavigated counter is exactly 0 and `page.url()` is byte-identical before and after",
        "the row holds exactly 1 `[data-share-url]`, 70 characters long, matching `^https://docs\\.holocrnlib\\.com/d/mcp-[0-9a-f-]{36}$`",
        "that text === `https://docs.holocrnlib.com/d/` + the share_token psql reports AFTER the toggle",
        "the pip's aria-label flips from `Unshared` to `Shared` in the same window"
       ],
       "must_not_observe": [
        "a framenavigated count above 0, or a changed `page.url()`",
        "0 `[data-share-url]` on the row after the toggle",
        "the committed literal `share-e2e-revoked` in the rendered URL",
        "a readout present while psql still reports an empty (NULL) share_token"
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
   "description": "GIVEN document 19 is at `f|NULL` and the operator is on /library (the archive list, not `/library?q=inference`) WHEN the archive row keyed by data-document-id `00000000-0000-4000-8000-b00000000013` is shared and the real /api/trpc wire is watched for 3000ms after the mutation settles THEN exactly 1 documents.share and 0 documents.search requests, and the row still holds 1 [data-share-url]",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts",
   "test_function": "LIB12-001 AC-2 a real documents.share of document 19 on /library is followed by 0 documents.search requests, and the row still shows the settled share URL",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-2\"",
   "test_tier": "e2e",
   "verification_service": "real chromium watching the real /api/trpc wire on the held built Worker on 127.0.0.1:8788",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium watching the real /api/trpc wire on the held built Worker on 127.0.0.1:8788",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a documents.search request reaches the real /api/trpc wire after the share, or the settled readout is removed and the row falls back to 0 [data-share-url]",
      "the counter is a static expectation instead of `page.on('request')` over the real wire",
      "the mutation is a no-op stub, so 0 documents.share requests reach /api/trpc at all"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc19_unshared_through_the_product",
      "action": {
       "actor": "user",
       "steps": [
        "sign in and `page.goto('/library')` (the archive list, not `/library?q=inference`)",
        "arm a `page.on('request')` collector over `/api/trpc`",
        "share the document 19 archive row and wait for its [data-share-url]",
        "wait 3000ms after the mutation settles and partition the paths by procedure"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 collected path contains `documents.share`",
        "exactly 0 collected paths contain `documents.search` after the share request",
        "at least 1 collected path contains `documents.list`",
        "3000ms later the row still holds 1 `[data-share-url]` carrying the same 70-character string"
       ],
       "must_not_observe": [
        "a `documents.search` request issued after the mutation settled",
        "0 `[data-share-url]` at the end of the 3000ms window",
        "an empty request collection (the wire was never watched)"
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
   "description": "GIVEN document 19 is shared from AC-1's leg WHEN `Unshare` is clicked from the row's menu THEN the row holds 0 [data-share-url], 0 `Copy link`, 0 `Open`, the pip reads `Unshared`, and psql prints `f|NULL`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts",
   "test_function": "LIB12-001 AC-3 Unshare removes the readout, Copy link and Open together and Postgres agrees",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-3\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 with read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 with read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "unshare is issued as documents.share with isPublic:false \u2014 the tool the device rejects \u2014 so the row stays public with a non-empty share_token",
      "`Open` is left behind `{url && ...}` alone rather than `{shared && url && ...}`, so an unshared row still offers Open on a dead link",
      "the readout is removed optimistically while the mutation is in flight, or the mutation is a no-op stub and only the pip flips"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc19_unshared_through_the_product",
      "action": {
       "actor": "user",
       "steps": [
        "share document 19 and wait for its [data-share-url]",
        "click `Unshare` from the row's menu",
        "re-open the menu, count its items, read psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "the row holds 0 `[data-share-url]` after the unshare settles",
        "the menu holds 0 items reading `Copy link`, 0 reading `Open`, and exactly 1 reading `Share`",
        "the pip's aria-label reads `Unshared`",
        "psql prints exactly `f|NULL` for `00000000-0000-4000-8000-b00000000013`"
       ],
       "must_not_observe": [
        "an `Open` item surviving the unshare",
        "a non-empty share_token in Postgres after the unshare settled",
        "a pip still reading `Shared`, or 1 or more `[data-share-url]`"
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
   "description": "GIVEN document 19 has been shared then unshared, so the column is NULL WHEN it is shared a second time THEN the new readout is a different 70-character URL, Postgres holds exactly 1 row carrying it, and the pip agrees",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts",
   "test_function": "LIB12-001 AC-4 a re-share mints a fresh token and badge and readout move with Postgres in one window",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-4\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the client caches the first URL and re-renders it, so the readout is a static string no longer matching the minted token",
      "the row reports public from a local flag disconnected from the column, so the pip reads `Shared` while Postgres holds 0 rows",
      "the mutation is stubbed and the second share returns the first answer with no round trip"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc19_unshared_through_the_product",
      "action": {
       "actor": "user",
       "steps": [
        "share document 19 and record readout A and the token psql reports",
        "unshare it and confirm psql prints `f|NULL`",
        "share it again and record readout B and the token psql reports"
       ]
      },
      "end_state": {
       "must_observe": [
        "readout B matches `^https://docs\\.holocrnlib\\.com/d/mcp-[0-9a-f-]{36}$` and is 70 characters long",
        "readout B !== readout A \u2014 the unshare NULLed the column so the second share minted a fresh `mcp-<uuid>`",
        "readout B === `https://docs.holocrnlib.com/d/` + the token psql reports after the second share",
        "`select count(*) from documents where id='00000000-0000-4000-8000-b00000000013' and is_public and share_token is not null` returns exactly 1 while the pip reads `Shared`"
       ],
       "must_not_observe": [
        "readout B byte-identical to readout A",
        "the literal `share-e2e-revoked` in either readout",
        "a Postgres count of 0 while the pip reads `Shared`",
        "an empty readout after the second share"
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
   "description": "The row's URL originates in the mutation RESULT held in client state, not the list-row projection.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "onSuccess invalidates list and byId and never search; nothing is written in onMutate and no revalidatePath or router.refresh appears on the share path.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The no-op Server Action is gone: actions.ts exports retryLibrary only and onToggleShare is optional.",
   "maps_to_ac": "AC-3",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --project=chromium --grep \"LIB12-001 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The operator surface policy governs lib12-001-row-share.spec.ts (exit 0): relative page.goto('/library'), [data-share-url] and library-row targets, no page.route, addCookies, INSERT INTO documents or test.skip.",
   "maps_to_ac": "AC-4",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-001-row-share.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{"task":"LIB12-001","commit_sha":"a159cef73ed8a4d16a4784e14faf94e6d88bb93a","done":"The library row Share action mints a link through documents.share, shows the settled URL in place, and a share of document 19 on /library is followed by no documents.search request. Approved and merged to main.","deviations":[],"concerns":[],"findings":[],"scope_impact":[],"feedback":[]}
```
