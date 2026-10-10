# LIB14-001 — The Library's two islands hand each row the bound its settled unshare stated, so the row can say it where the address was

> Sprint: [`sprint-14-revocation-is-one-click-and-a-stated-bound`](./SPRINT.md) · Sequence: 14 · Wave: C
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 1 · TYPE: FEATURE · PRIORITY: P0
> Status: ⬜ Pending
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Proposed By: nextjs-planner
> Validated: validate_scenario exit 0 on this task's contract (planner-run, 2026-09-30)

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** After BFF14-002 records `bounds[documentId]` from the documents.unshare answer and DESIGN14-001 gives LibraryRow a `withdrawnWithinSeconds` prop, nothing carries the one to the other: the row still empties after an unshare.

**Why it matters.** UC-SHARE-03 AC-2 and the 07-ui-infrastructure motion table: the bound is stated in text next to the pip, on the row, so the operator waiting out the 60 seconds can glance back and read it.

**Current.** LibraryData.tsx maps only `links` into LibraryDocument (settledShare, :57-70, :238-249); LibraryScreen.tsx's LibraryDocument (:14-22) has no bound field and passes none to LibraryRow (:190-215).

**Desired.** Both islands pass `bounds[row.id]` as `withdrawnWithinSeconds`, and one added spec proves the row states the answer's number, keeps it on search results, drops it on re-share, and never states it unprompted.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST map `bounds[row.id]` to `withdrawnWithinSeconds` on BOTH islands in LibraryData.tsx: `LibraryData` (the list) and `LibrarySearchData` (the search results)
- MUST: MUST add `withdrawnWithinSeconds?: number` to `LibraryDocument` in LibraryScreen.tsx and pass it to `<LibraryRow withdrawnWithinSeconds={doc.withdrawnWithinSeconds} />` unchanged
- MUST: MUST prove it in the one added spec `packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts`, gated by `E2E_REVOCATION_GATED`, calling E2E14-001's `ensureDoc200Private(page)` first and in every finally
- NEVER: NEVER write useShareMutation.ts, LibraryRow.tsx, RevocationStatement.tsx, ShareStatePip.tsx, LibraryRowActions.tsx, the tRPC router or proxy.ts (ruling C: BFF14-002 owns the hook, DESIGN14-001 the row)
- NEVER: NEVER put a number literal for the bound in LibraryData.tsx or LibraryScreen.tsx: the islands only pass the hook's value through
- NEVER: NEVER write with psql; NEVER touch any document but `00000000-0000-4000-8000-b000000000c8`
- STRICTLY: STRICTLY locate the subject by `[data-document-id]`, never by title, except that AC-2's search query is the title psql reads
- STRICTLY: STRICTLY serial with every other document-200 lane (ruling D)

## SPECIFICATION

**Objective:** Hand each Library row, on both the list and the search islands, the bound its settled unshare stated, so DESIGN14-001's row sentence reads the server's number in the slot the address vacated.

**Success state:** `packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts` passes 4 tests: after one Unshare on document 200's row, `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"] [data-share-affordance="revocation-bound"][data-variant="row"]` reads exactly `The public link stops working within 60 seconds.` with `data-bound-seconds` equal to the documents.unshare answer's `revocationSlaSeconds` (60) on unfiltered /library and on the search results for `Archive integrity checks that run unattended`; a re-share drops the sentence and shows a new `mcp-` address; no row states a bound before its unshare or after a reload; psql ends `f|NULL`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **s14_gate_world_held** (cli): The gate's held R5 search world (gate steps 1-7): private Postgres 18 cluster 127.0.0.1:55414, database holocron_test_s14_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1 exported, local inference fleet up, stack held by `pnpm e2e:web --no-playwright --hold` with E2E_SEED_MODE=search exported (never prefixed)
  - `E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding` (gate step 7)
  - `psql -Atc "select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents"` prints exactly `200|26|174` (gate step 8)
  - `psql -Atc "select count(*) filter (where is_public and share_token is not null), count(*) filter (where is_public and share_token is null) from documents"` prints exactly `19|7`: 19 public documents hold committed tokens other sprints read, 7 have no link
  - `psql -Atc "select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents"` prints exactly `0` (documents 6, 9 and 10 carry seeded `mcp-00000000-0000-4000-8000-…` tokens that this count excludes)
  - no INSERT and no UPDATE anywhere; every psql oracle in this lane is SELECT-only
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1 (gate step 4 applied the local D1 migrations)
  - `signIn(page)` (packages/web/e2e/sprint-10/library-world.ts:531) drives `[data-testid="sign-in-form"]` with `operator@holocron.local` and lands on /chats
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`; `page.request` shares the page's own cookie jar
- **doc200_private_no_token** (cli): Document 200 `00000000-0000-4000-8000-b000000000c8` (`Archive integrity checks that run unattended`): seeded private by searchCorpusFacets(200), research + deep + published, holding no token, the newest document and so row 1 of unfiltered /library
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'"` prints exactly `f|NULL` after E2E14-001's `ensureDoc200Private(page)`
  - every write to it goes through the real authed `documents.share` / `documents.unshare` (the row's `···` menu, or `page.request.post` on the same wire), never psql

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — an unfiltered row states the answer's bound in the slot its address vacated

**GIVEN** the R5 world is held, `ensureDoc200Private(page)` has left document 200 at `f|NULL`, and the signed-in operator is on unfiltered /library where document 200 is row 1  
**WHEN** the operator presses `Share` in document 200's `···` menu and waits for its `[data-share-url]`, records the title link's x, then presses `Unshare` once and reads the streamed documents.unshare chunk's `revocationSlaSeconds`  
**THEN** `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"] [data-share-affordance="revocation-bound"][data-variant="row"]` exists with text exactly `The public link stops working within 60 seconds.` and `data-bound-seconds` equal to the chunk's `revocationSlaSeconds` (`60`); the row has no `[data-share-url]`; `[data-share-affordance="pip"]` has empty inner text; the title's x moved 0 px; psql reads `f|NULL`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts` |
| Test function | `LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium && E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - LibraryData never maps `bounds[row.id]`, so the row receives no prop and just empties after the unshare (the state after DESIGN14-001 and BFF14-002 land without this task)
  - LibraryScreen drops `withdrawnWithinSeconds` on the way to LibraryRow, so the prop is absent and nothing renders
  - a hardcoded client 60 renders in place of the prop, so the number no longer follows the answer (AC-4 also catches it on rows never unshared)
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc200_private_no_token` · actor: user
  - step: `signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`
  - step: open `[data-document-id="00000000-0000-4000-8000-b000000000c8"]`'s `···` menu, press `Share`, wait for its `[data-share-url]`; record the title link's bounding-box x
  - step: `page.waitForResponse('**/api/trpc/documents.unshare**')` armed; open the menu and press `Unshare`; parse the ndjson chunk's `revocationSlaSeconds`
  - step: read `[data-testid="library-row"][data-document-id="00000000-0000-4000-8000-b000000000c8"] [data-share-affordance="revocation-bound"][data-variant="row"]` text and `data-bound-seconds`, the pip's inner text, the title x, and psql
  - must_observe: the row hook's text is exactly `The public link stops working within 60 seconds.`
  - must_observe: `data-bound-seconds` is `60` and equals the chunk's `revocationSlaSeconds` of `60`
  - must_observe: the pip's inner text is `''` and the title's x moved `0` px
  - must_observe: psql for document 200 reads exactly `f|NULL`
  - must_not_observe: `0` revocation-bound elements on document 200's row after the unshare (the empty RED state)
  - must_not_observe: the sentence inside `[data-share-affordance="pip"]`
  - must_not_observe: a `[data-share-url]` still showing on the unshared row

</details>

**Additional AC-1 landing obligation:** In addition, before this task lands, all five retained DESIGN14-001 full-application cases must pass on this same Library candidate through the owned wrapper, with real sign-in, row mutations, database queries and independent cleanup verification; component proof is insufficient.

### AC-2 — a search-result row states the same bound and keeps it because search is never refetched

**GIVEN** document 200 is at `f|NULL` and the operator is signed in  
**WHEN** the operator types the title psql reads for document 200 (`Archive integrity checks that run unattended`) into `[data-testid="library-search-input"]` and presses Enter, finds document 200's row by `[data-document-id]`, presses `Share`, then `Unshare`  
**THEN** the search row carries `[data-share-affordance="revocation-bound"][data-variant="row"]` with text exactly `The public link stops working within 60 seconds.` and `data-bound-seconds` `60`; the row is still in the results; 0 documents.search operations follow the unshare; psql reads `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts` |
| Test function | `LIB14-001 AC-2 a search-result row states the same bound and keeps it` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-2 a search-result row states the same bound and keeps it"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - LibrarySearchData never maps `bounds`, so the search row empties while the list row would state the bound
  - the search island reads a static copy of the list's documents, so the unshared row keeps reading `Public`
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc200_private_no_token` · actor: user
  - step: `signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`
  - step: fill `[data-testid="library-search-input"]` with the psql title (`Archive integrity checks that run unattended`) and press Enter; wait for `[data-document-id="00000000-0000-4000-8000-b000000000c8"]` among the results
  - step: press `Share` in that row's `···` menu; wait for `[data-share-url]`; count `documents.search` operations from here with `page.on('request')`
  - step: press `Unshare`; read the row hook, the row's presence, the search-operation count and psql
  - must_observe: the search row's hook text is exactly `The public link stops working within 60 seconds.` with `data-bound-seconds` `60`
  - must_observe: `[data-document-id="00000000-0000-4000-8000-b000000000c8"]` is still `1` row in the results
  - must_observe: `0` documents.search operations follow the unshare
  - must_observe: psql for document 200 reads exactly `f|NULL`
  - must_not_observe: an empty search row (0 revocation-bound elements) after the unshare
  - must_not_observe: the search row still reading `Public` after the unshare

</details>

### AC-3 — a re-shared row drops the sentence and shows a new address

**GIVEN** document 200 was unshared from its row on unfiltered /library and its row reads the sentence  
**WHEN** the operator presses `Share` on the same row again  
**THEN** the row has 0 `[data-share-affordance="revocation-bound"]` elements, its pip reads `Shared` with the word `Public`, and its `[data-share-url]` is `https://docs.holocrnlib.com/d/mcp-<uuid>` whose token equals psql and differs from the first minted token; the finally withdraws it to `f|NULL`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts` |
| Test function | `LIB14-001 AC-3 a re-shared row drops the sentence and shows a new address` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-3 a re-shared row drops the sentence and shows a new address"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - the row renders the sentence whenever a bound exists, ignoring the share state, so a public row claims its link is dying
  - the re-share is a no-op stub, so psql keeps `f|NULL` and the row keeps the stale sentence
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc200_private_no_token` · actor: user
  - step: `signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`; `Share` then `Unshare` document 200 from its row; record the first token from psql before the unshare
  - step: press `Share` again; wait for `[data-share-url]`
  - step: read the row hook count, the pip, the address and psql; finally `ensureDoc200Private(page)`
  - must_observe: `0` revocation-bound elements on the re-shared row, whose pip reads `Shared` and shows the word `Public`
  - must_observe: `[data-share-url]` matches `^https://docs.holocrnlib.com/d/mcp-[0-9a-f-]{36}$` and its token equals psql's `share_token`
  - must_observe: `newToken === firstToken` is `false` (the re-share minted a different token)
  - must_observe: psql reads `f|NULL` after the finally
  - must_not_observe: the sentence still showing on a row that reads `Public`
  - must_not_observe: an empty address slot (no `[data-share-url]`) after the re-share

</details>

### AC-4 — no row states a bound before its unshare, and a reload clears the session's statement

**GIVEN** the operator opens unfiltered /library fresh with document 200 at `f|NULL`  
**WHEN** the spec counts revocation-bound hooks across the 50 rendered rows, shares and unshares document 200, counts again, then calls `page.reload()` and counts a third time  
**THEN** the counts are `0`, then exactly `1` (on document 200's row), then `0`; psql reads `f|NULL` throughout the reload

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts` |
| Test function | `LIB14-001 AC-4 no row states a bound before its unshare and a reload clears it` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-4 no row states a bound before its unshare and a reload clears it"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate
- **negative control** — would fail if:
  - the row renders a static sentence from a client literal on every unshared row, so 49 private rows state a bound nobody triggered
  - the bounds map is persisted in storage, so a stale statement survives a reload
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc200_private_no_token` · actor: user
  - step: `signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`; wait for `50` `[data-testid="library-row"]`
  - step: count `[data-testid="library-row"] [data-share-affordance="revocation-bound"][data-variant="row"]`
  - step: `Share` then `Unshare` document 200 from its row; count again
  - step: `page.reload()`; wait for 50 rows; count again; read psql
  - must_observe: `50` rows render with a hook count of `0` before any unshare
  - must_observe: exactly `1` hook after the unshare, and it sits on `[data-document-id="00000000-0000-4000-8000-b000000000c8"]`
  - must_observe: the count after `page.reload()` is back to `0` while psql still reads `f|NULL`
  - must_not_observe: a sentence on any of the 49 rows that were never unshared (a default statement)
  - must_not_observe: a sentence surviving the reload

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The row's `data-bound-seconds` equals the streamed documents.unshare chunk's `revocationSlaSeconds`. | AC-1 | happy_path | `node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium && E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was"` |
| TC-2 | The search-result row states the bound after its unshare. | AC-2 | edge_case | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-2 a search-result row states the same bound and keeps it"` |
| TC-3 | A re-shared row carries 0 revocation-bound elements. | AC-3 | edge_case | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-3 a re-shared row drops the sentence and shows a new address"` |
| TC-4 | A fresh /library render carries 0 revocation-bound elements. | AC-4 | error_case | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-4 no row states a bound before its unshare and a reload clears it"` |
| TC-5 | The operator surface policy governs lib14-001-row-states-bound.spec.ts (exit 0). | AC-1 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-6 | The cold-boot policy governs lib14-001-row-states-bound.spec.ts (exit 0). | AC-1 | integration | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |

## READING LIST (canonical pattern first)

- `packages/web/components/library/LibraryData.tsx` :57-70, 168-196, 230-261 — toLibraryDocument and the two islands: where `bounds[row.id]` joins `links`
- `packages/web/components/screens/LibraryScreen.tsx` :14-22, 186-215 — LibraryDocument and the LibraryRow props it passes
- `packages/web/components/library/useShareMutation.ts` :all — BFF14-002's `bounds` return, set in the unshare onSuccess (read only)
- `packages/web/components/organisms/LibraryRow.tsx` :all — DESIGN14-001's `withdrawnWithinSeconds` prop and where the row sentence renders (read only)
- `packages/web/components/molecules/RevocationStatement.tsx` :all — the `[data-share-affordance="revocation-bound"]` hook the spec reads (read only)
- `packages/web/e2e/sprint-14/revocation-world.ts` :all — ensureDoc200Private, signIn, psqlRows (E2E14-001)
- `packages/web/e2e/sprint-13/toggled-row-state.spec.ts` :490-530 — the pinned empty pip on an unshared row this task must keep

## GUARDRAILS

The retained `packages/web/e2e/sprint-14/design14-001-revocation-statement.spec.ts` is READ/RUN-ALLOWED on this candidate. Design owns its proof changes and components; application specialists retain their existing write scopes. No extra production write permission is granted.


**WRITE-ALLOWED**

- packages/web/components/library/LibraryData.tsx (MODIFY)
- packages/web/components/screens/LibraryScreen.tsx (MODIFY)
- packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/components/library/useShareMutation.ts - BFF14-002 is its only writer (ruling C)
- packages/web/components/organisms/LibraryRow.tsx - DESIGN14-001
- packages/web/components/molecules/** - DESIGN14-001
- packages/web/server/**
- packages/web/proxy.ts
- packages/web/lib/**
- packages/platform/**
- packages/web/e2e/sprint-13/**
- packages/web/e2e/sprint-14/revocation-world.ts - E2E14-001
- packages/web/playwright.config.ts - E2E14-001

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: LibraryDocument.withdrawnWithinSeconds on the list and search islands, passed to LibraryRow
- **consume**: BFF14-002: useShareMutation().bounds (from documents.unshare revocationSlaSeconds, CAP-BFF-04)
- **consume**: DESIGN14-001: LibraryRow withdrawnWithinSeconds prop
- **boundary_contract**: The number a row states is only `useShareMutation().bounds[row.id]`, which BFF14-002 sets from the documents.unshare answer's `revocationSlaSeconds`; the islands add no literal
- **boundary_contract**: A row states a bound only after a settled unshare in this page session: no bound on load, none after a reload
- **boundary_contract**: The row sentence renders outside `[data-share-affordance="pip"]` (DESIGN14-001), so sprint 13's pinned empty pip holds

## DESIGN / CODE PATTERN

**References**

- 07-uc-share.md UC-SHARE-03 AC-2
- 10-technical-requirements/07-ui-infrastructure.md motion table (the bound stated in text next to the pip)
- FUSION-R2.md rulings A and C
- SPRINT.md gate steps 12, 16, 23 and 27

**Interaction notes**

- LIST: `const { links, bounds, toggle } = useShareMutation()`; `toLibraryDocument(row, links, bounds)` adds `withdrawnWithinSeconds: bounds[row.id]`.
- SEARCH: LibrarySearchData maps the same field in its row mapping; search is never invalidated (BFF13-002), so the row stays and states the bound.
- SCREEN: `LibraryDocument` gains `withdrawnWithinSeconds?: number`; LibraryScreen passes it straight to LibraryRow. DESIGN14-001 renders it only while the row reads unshared.
- SPEC: four serial tests in one file; each begins with `ensureDoc200Private(page)` and ends with it in a finally; every write goes through the row menu.

**Pattern:** Pass a hook-owned value through the island's row mapping into a presentational prop, adding no state and no literal.

**Pattern source:** `packages/web/components/library/LibraryData.tsx:57-70 (links → shared/url through settledShare)`

**Anti-pattern:** A second state store for bounds in LibraryData; a `60` in the client; editing the hook or the row; reading the bound from anything but the hook.

## AGENT INSTRUCTIONS (TDD Flow)

In addition, before this task lands, all five retained DESIGN14-001 full-application cases must pass on this same Library candidate through the owned wrapper, with real sign-in, row mutations, database queries and independent cleanup verification; component proof is insufficient. Run `node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium`. This replaces the old instruction to wait until Library merges. Both lanes are mandatory mounted-check and land entries selected for `s14v3-lib-001`. Preserve original assertion errors; run restoration and an independent database read even when restoration fails. Invoke mounted `check` before commit and strict handoff; the driver owns land.


Write the spec FIRST on a tree where DESIGN14-001 and BFF14-002 have landed, run it, and capture the RED: AC-1 fails with 0 revocation-bound elements on the row (the toast states the bound; the row empties). Then make the two-file change until all four tests pass. Never edit the hook, the row or the module to make it pass: a failure there belongs to BFF14-002 or DESIGN14-001.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (after DESIGN14-001 and BFF14-002 land, before this task) | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep "LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was"` | fails: 0 revocation-bound elements on document 200's row after the unshare (the toast states it, the row empties) |
| Design full application on Library candidate | `node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium` | `5 passed`, exit 0, independently restored fixture |
| GREEN | `E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium` | `4 passed`, exit 0; psql for document 200 ends `f\|NULL` |
| no client literal | `grep -nE '\b60\b' packages/web/components/library/LibraryData.tsx packages/web/components/screens/LibraryScreen.tsx` | no output |
| sprint 13's pinned pip (gate step 12) | `E2E_SHARE_AUDIT_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-13/toggled-row-state.spec.ts --project=chromium --grep "UC-SHARE-02/a-toggled-row-changes-state-immediately-and-warns-against-re-sharing"` | `1 passed` |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| governed cold-boot policy | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` | exit 0 |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/library/LibraryData.tsx components/screens/LibraryScreen.tsx e2e/sprint-14/lib14-001-row-states-bound.spec.ts` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| boundaries (web) | `pnpm --filter @holocron/web fallow:boundaries` | exit 0 |
| scope | `git diff --name-only -- . ':!.tmp/LIB14-001'` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: Plumbing a hook value through the Library's client islands (LibraryData.tsx) into the screen and row props (LibraryScreen.tsx) is App Router client-component work, the Next.js lens's surface; ruling C shrank it to exactly these two files.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/LIB14-001/cycle-N/` (orchestrator evidence store, excluded from the scope diff)
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Block Library land unless its own four-case lane and the retained five-case Design application lane pass on this candidate. Preserve sign-in, real mutations, database checks and cleanup; do not accept a Storybook result as application evidence.


- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` selects this task's own spec and one test title
- The diff to LibraryData.tsx and LibraryScreen.tsx adds no literal and no state
- Scope held: `git diff --name-only -- . ':!.tmp/LIB14-001'` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DESIGN14-001, BFF14-002
- Blocks: E2E14-002, E2E14-003, E2E14-004, EDGE14-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

WRITE_ALLOWED_ADDED: packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts — the consolidated write_allowed held no test file, and a behavioural AC with no test file of its own fails TASK_PROOF_INCOMPLETE (TASK-LOCAL PROOF rule). || human_test_hook: row-states-bound-after-unshare || Proven end to end also by E2E14-002 record 2, E2E14-003 record 2, journey leg 6 and eye steps 23 and 43; this spec is the task-local proof. || E2E14-001 dependency is transitive: this spec imports revocation-world.ts, and LIB14-001 depends on BFF14-002, which depends on E2E14-001 (depends_on is frozen). || AC-2's query is the title psql reads for document 200 (`Archive integrity checks that run unattended` at the seed of 2026-09-30, unique in the corpus); the row is located by `[data-document-id]`, not by rank. || Serial with every other document-200 lane (ruling D). || Evidence is stdout; cycle logs live in `.tmp/LIB14-001/cycle-N/` (orchestrator store, excluded from the scope diff).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "LIB14-001", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"s14_gate_world_held": {"description": "The gate's held R5 search world (gate steps 1-7): private Postgres 18 cluster 127.0.0.1:55414, database holocron_test_s14_gate, HOLO_DANGEROUS_ALLOW_PROD_DB=1 exported, local inference fleet up, stack held by `pnpm e2e:web --no-playwright --hold` with E2E_SEED_MODE=search exported (never prefixed)", "seed_method": "cli", "records": ["`E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `e2e-web: seed gate passed in <seconds>s (documents=200 document_assets=6)` then `e2e-web: holding` (gate step 7)", "`psql -Atc \"select count(*), count(*) filter (where is_public), count(*) filter (where not is_public) from documents\"` prints exactly `200|26|174` (gate step 8)", "`psql -Atc \"select count(*) filter (where is_public and share_token is not null), count(*) filter (where is_public and share_token is null) from documents\"` prints exactly `19|7`: 19 public documents hold committed tokens other sprints read, 7 have no link", "`psql -Atc \"select count(*) filter (where share_token like 'mcp-%' and share_token not like 'mcp-00000000-0000-4000-8000-%') from documents\"` prints exactly `0` (documents 6, 9 and 10 carry seeded `mcp-00000000-0000-4000-8000-…` tokens that this count excludes)", "no INSERT and no UPDATE anywhere; every psql oracle in this lane is SELECT-only"]}, "operator_session_real_form": {"description": "The operator signed in through the REAL /sign-in form; the cookie is minted by BetterAuth into real D1 (gate step 4 applied the local D1 migrations)", "seed_method": "ui_flow", "records": ["`signIn(page)` (packages/web/e2e/sprint-10/library-world.ts:531) drives `[data-testid=\"sign-in-form\"]` with `operator@holocron.local` and lands on /chats", "the only legal storageState is the empty form `{ cookies: [], origins: [] }`; `page.request` shares the page's own cookie jar"]}, "doc200_private_no_token": {"description": "Document 200 `00000000-0000-4000-8000-b000000000c8` (`Archive integrity checks that run unattended`): seeded private by searchCorpusFacets(200), research + deep + published, holding no token, the newest document and so row 1 of unfiltered /library", "seed_method": "cli", "records": ["`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b000000000c8'\"` prints exactly `f|NULL` after E2E14-001's `ensureDoc200Private(page)`", "every write to it goes through the real authed `documents.share` / `documents.unshare` (the row's `···` menu, or `page.request.post` on the same wire), never psql"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the R5 world is held, `ensureDoc200Private(page)` has left document 200 at `f|NULL`, and the signed-in operator is on unfiltered /library where document 200 is row 1 WHEN the operator presses `Share` in document 200's `···` menu and waits for its `[data-share-url]`, records the title link's x, then presses `Unshare` once and reads the streamed documents.unshare chunk's `revocationSlaSeconds` THEN `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"] [data-share-affordance=\"revocation-bound\"][data-variant=\"row\"]` exists with text exactly `The public link stops working within 60 seconds.` and `data-bound-seconds` equal to the chunk's `revocationSlaSeconds` (`60`); the row has no `[data-share-url]`; `[data-share-affordance=\"pip\"]` has empty inner text; the title's x moved 0 px; psql reads `f|NULL` In addition, before this task lands, all five retained DESIGN14-001 full-application cases must pass on this same Library candidate through the owned wrapper, with real sign-in, row mutations, database queries and independent cleanup verification; component proof is insufficient.", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts", "test_function": "LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was", "verify": "node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium && E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was\"", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": true, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["LibraryData never maps `bounds[row.id]`, so the row receives no prop and just empties after the unshare (the state after DESIGN14-001 and BFF14-002 land without this task)", "LibraryScreen drops `withdrawnWithinSeconds` on the way to LibraryRow, so the prop is absent and nothing renders", "a hardcoded client 60 renders in place of the prop, so the number no longer follows the answer (AC-4 also catches it on rows never unshared)"]}, "evidence": {"artifact_type": "stdout", "required_capture": true}, "cases": [{"start_ref": "doc200_private_no_token", "action": {"actor": "user", "steps": ["`signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`", "open `[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]`'s `···` menu, press `Share`, wait for its `[data-share-url]`; record the title link's bounding-box x", "`page.waitForResponse('**/api/trpc/documents.unshare**')` armed; open the menu and press `Unshare`; parse the ndjson chunk's `revocationSlaSeconds`", "read `[data-testid=\"library-row\"][data-document-id=\"00000000-0000-4000-8000-b000000000c8\"] [data-share-affordance=\"revocation-bound\"][data-variant=\"row\"]` text and `data-bound-seconds`, the pip's inner text, the title x, and psql"]}, "end_state": {"must_observe": ["the row hook's text is exactly `The public link stops working within 60 seconds.`", "`data-bound-seconds` is `60` and equals the chunk's `revocationSlaSeconds` of `60`", "the pip's inner text is `''` and the title's x moved `0` px", "psql for document 200 reads exactly `f|NULL`", "All five retained DESIGN14-001 full-application cases pass on this same candidate before Library land, with the gate fixture restored and independently queried."], "must_not_observe": ["`0` revocation-bound elements on document 200's row after the unshare (the empty RED state)", "the sentence inside `[data-share-affordance=\"pip\"]`", "a `[data-share-url]` still showing on the unshared row"]}}]}, "maps_to_ac": null}, {"id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 is at `f|NULL` and the operator is signed in WHEN the operator types the title psql reads for document 200 (`Archive integrity checks that run unattended`) into `[data-testid=\"library-search-input\"]` and presses Enter, finds document 200's row by `[data-document-id]`, presses `Share`, then `Unshare` THEN the search row carries `[data-share-affordance=\"revocation-bound\"][data-variant=\"row\"]` with text exactly `The public link stops working within 60 seconds.` and `data-bound-seconds` `60`; the row is still in the results; 0 documents.search operations follow the unshare; psql reads `f|NULL`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts", "test_function": "LIB14-001 AC-2 a search-result row states the same bound and keeps it", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-2 a search-result row states the same bound and keeps it\"", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["LibrarySearchData never maps `bounds`, so the search row empties while the list row would state the bound", "the search island reads a static copy of the list's documents, so the unshared row keeps reading `Public`"]}, "evidence": {"artifact_type": "stdout", "required_capture": true}, "cases": [{"start_ref": "doc200_private_no_token", "action": {"actor": "user", "steps": ["`signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`", "fill `[data-testid=\"library-search-input\"]` with the psql title (`Archive integrity checks that run unattended`) and press Enter; wait for `[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` among the results", "press `Share` in that row's `···` menu; wait for `[data-share-url]`; count `documents.search` operations from here with `page.on('request')`", "press `Unshare`; read the row hook, the row's presence, the search-operation count and psql"]}, "end_state": {"must_observe": ["the search row's hook text is exactly `The public link stops working within 60 seconds.` with `data-bound-seconds` `60`", "`[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]` is still `1` row in the results", "`0` documents.search operations follow the unshare", "psql for document 200 reads exactly `f|NULL`"], "must_not_observe": ["an empty search row (0 revocation-bound elements) after the unshare", "the search row still reading `Public` after the unshare"]}}]}, "maps_to_ac": null}, {"id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN document 200 was unshared from its row on unfiltered /library and its row reads the sentence WHEN the operator presses `Share` on the same row again THEN the row has 0 `[data-share-affordance=\"revocation-bound\"]` elements, its pip reads `Shared` with the word `Public`, and its `[data-share-url]` is `https://docs.holocrnlib.com/d/mcp-<uuid>` whose token equals psql and differs from the first minted token; the finally withdraws it to `f|NULL`", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts", "test_function": "LIB14-001 AC-3 a re-shared row drops the sentence and shows a new address", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-3 a re-shared row drops the sentence and shows a new address\"", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["the row renders the sentence whenever a bound exists, ignoring the share state, so a public row claims its link is dying", "the re-share is a no-op stub, so psql keeps `f|NULL` and the row keeps the stale sentence"]}, "evidence": {"artifact_type": "stdout", "required_capture": true}, "cases": [{"start_ref": "doc200_private_no_token", "action": {"actor": "user", "steps": ["`signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`; `Share` then `Unshare` document 200 from its row; record the first token from psql before the unshare", "press `Share` again; wait for `[data-share-url]`", "read the row hook count, the pip, the address and psql; finally `ensureDoc200Private(page)`"]}, "end_state": {"must_observe": ["`0` revocation-bound elements on the re-shared row, whose pip reads `Shared` and shows the word `Public`", "`[data-share-url]` matches `^https://docs.holocrnlib.com/d/mcp-[0-9a-f-]{36}$` and its token equals psql's `share_token`", "`newToken === firstToken` is `false` (the re-share minted a different token)", "psql reads `f|NULL` after the finally"], "must_not_observe": ["the sentence still showing on a row that reads `Public`", "an empty address slot (no `[data-share-url]`) after the re-share"]}}]}, "maps_to_ac": null}, {"id": "AC-4", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the operator opens unfiltered /library fresh with document 200 at `f|NULL` WHEN the spec counts revocation-bound hooks across the 50 rendered rows, shares and unshares document 200, counts again, then calls `page.reload()` and counts a third time THEN the counts are `0`, then exactly `1` (on document 200's row), then `0`; psql reads `f|NULL` throughout the reload", "flow_ref": null, "test_file": "packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts", "test_function": "LIB14-001 AC-4 no row states a bound before its unshare and a reload clears it", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-4 no row states a bound before its unshare and a reload clears it\"", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "unit_test_justified": null, "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "scenario": {"primary": false, "tier": "visible", "test_tier": "e2e", "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 and the real origin on 127.0.0.1:14112 (documents.share / documents.unshare hop the device's share_document / unshare_document over the real /mcp), with read-only psql on 127.0.0.1:55414/holocron_test_s14_gate", "topology": "single-node", "negative_control": {"would_fail_if": ["the row renders a static sentence from a client literal on every unshared row, so 49 private rows state a bound nobody triggered", "the bounds map is persisted in storage, so a stale statement survives a reload"]}, "evidence": {"artifact_type": "stdout", "required_capture": true}, "cases": [{"start_ref": "doc200_private_no_token", "action": {"actor": "user", "steps": ["`signIn(page)`; `ensureDoc200Private(page)`; `page.goto('/library')`; wait for `50` `[data-testid=\"library-row\"]`", "count `[data-testid=\"library-row\"] [data-share-affordance=\"revocation-bound\"][data-variant=\"row\"]`", "`Share` then `Unshare` document 200 from its row; count again", "`page.reload()`; wait for 50 rows; count again; read psql"]}, "end_state": {"must_observe": ["`50` rows render with a hook count of `0` before any unshare", "exactly `1` hook after the unshare, and it sits on `[data-document-id=\"00000000-0000-4000-8000-b000000000c8\"]`", "the count after `page.reload()` is back to `0` while psql still reads `f|NULL`"], "must_not_observe": ["a sentence on any of the 49 rows that were never unshared (a default statement)", "a sentence surviving the reload"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "The row's `data-bound-seconds` equals the streamed documents.unshare chunk's `revocationSlaSeconds`. In addition, before this task lands, all five retained DESIGN14-001 full-application cases must pass on this same Library candidate through the owned wrapper, with real sign-in, row mutations, database queries and independent cleanup verification; component proof is insufficient.", "maps_to_ac": "AC-1", "verify": "node scripts/sc-sprint14-check.mjs s14v3-lib-001 -- corepack pnpm@9.15.4 --filter @holocron/web exec playwright test e2e/sprint-14/design14-001-revocation-statement.spec.ts --project=chromium && E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-1 an unfiltered row states the answer's bound where its address was\""}, {"id": "TC-2", "type": "test_criterion", "description": "The search-result row states the bound after its unshare.", "maps_to_ac": "AC-2", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-2 a search-result row states the same bound and keeps it\""}, {"id": "TC-3", "type": "test_criterion", "description": "A re-shared row carries 0 revocation-bound elements.", "maps_to_ac": "AC-3", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-3 a re-shared row drops the sentence and shows a new address\""}, {"id": "TC-4", "type": "test_criterion", "description": "A fresh /library render carries 0 revocation-bound elements.", "maps_to_ac": "AC-4", "verify": "E2E_REVOCATION_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --project=chromium --grep \"LIB14-001 AC-4 no row states a bound before its unshare and a reload clears it\""}, {"id": "TC-5", "type": "test_criterion", "description": "The operator surface policy governs lib14-001-row-states-bound.spec.ts (exit 0).", "maps_to_ac": "AC-1", "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"}, {"id": "TC-6", "type": "test_criterion", "description": "The cold-boot policy governs lib14-001-row-states-bound.spec.ts (exit 0).", "maps_to_ac": "AC-1", "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-14/lib14-001-row-states-bound.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"}]}
-->
