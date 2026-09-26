# PLAT13-001 — Give the device's list_documents a real keyset cursor so every row of a filtered or unfiltered archive is reachable

> Sprint: [`sprint-13-what-is-public-under-his-name-is-answerable-by-scanning`](./SPRINT.md) · Sequence: 13 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 0ba22f35aed339b4bd452561c98b33f6706a7e00
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
Proposed By: mastra-planner

## BACKGROUND

**Problem.** The device's list_documents never pages. It caps limit at 100 (executor.ts:1716), never reads `cursor` (the executor contains no reference to it), and returns `nextCursor: null` unconditionally (executor.ts:1759), even with hasMore true.

**Why it matters.** The gate is about scanning. On the 200-document world all 26 public rows sit at ranks 143-200 in list order, so no single page, and no client, can show the operator the rows that answer 'what is public under my name'. The BFF already calls this the device's declared latent gap (packages/web/server/device/mcp.ts:294).

**Current.** list_documents {limit:50} on the 200-document world returns `50 ... true 200 null` (gate step 7 RED). Handing any cursor back returns page one again (gate step 8 RED: first id `...c8`). A forged cursor succeeds silently (gate step 9 RED: isError `null`).

**Desired.** A keyset cursor over the existing sort key (created_at DESC, id DESC). A client walking nextCursor reaches every row of any filtered or unfiltered set exactly once, even while shares change membership. totalCount stays the whole filtered count, and a forged or empty cursor is a named INVALID_ARGUMENT refusal.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST encode the cursor from the LAST returned row's `created_at::text` (full microsecond precision, selected as text in SQL) plus its id. Never round-trip created_at through a JS Date: 199 of 200 seeded rows carry sub-millisecond timestamps.
- MUST: MUST AND the keyset predicate `(created_at, id) < ($c::timestamptz, $i::uuid)` with the SAME LIB10-001 filter fragment in the page SELECT, and keep count(*) on the filter fragment WITHOUT it.
- MUST: MUST throw exactly `new Error('INVALID_ARGUMENT: cursor is not a list_documents cursor')` for any cursor, the empty string included, that does not decode to a (timestamptz text, uuid) pair, and validate both parts before any SQL runs.
- NEVER: NEVER interpolate the caller's cursor, a decoded value or a Postgres diagnostic into the error message: the gateway echoes the whole message to the web key.
- NEVER: NEVER touch packages/platform/src/tools/schemas/documents.ts (R2: cursor stays `z.string().optional()`), the BFF, the UI or the seed.
- NEVER: NEVER write INSERT/UPDATE against documents in the lane. The world comes from the real seed CLI, and shares change only through the real share_document / unshare_document tools.
- STRICTLY: STRICTLY keep the default limit 50, the cap 100, the ORDER BY, the facets query and the unfiltered no-cursor response byte-identical, so sprint-07 plat-017/bff-003 and sprint-10 list-documents-filters (:593, :681) stay green.
- STRICTLY: STRICTLY gate the lane PLAT11-003-style: without PLATFORM_IT=1 each test fails in its first line with a named refusal (no it.skip); under CI=true exactly one closed-gate test passes; the lane refuses any database but holocron_test_s13_list before writing.

## SPECIFICATION

**Objective:** Make list_documents emit and honour a keyset cursor, so a client walking nextCursor reaches every row of any filtered or unfiltered set exactly once.

**Success state:** On holocron_test_s13_list's 200-document world: an unfiltered walk at limit 50 returns 4 pages, 200 distinct ids in psql's order, totalCount 200 each, and nextCursor null only on page 4. A Shared walk at limit 10 returns 10/10/6 = psql's 26 public ids. A same-millisecond boundary and a mid-walk share neither skip nor repeat. `not-a-cursor` and the empty string return INVALID_ARGUMENT. Gate steps 7, 8 and 9 print `50 ...97 true 200 <cursor>`, `50 ...96 200`, and `true` / `INVALID_ARGUMENT`.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **s13_private_pg** (cli): This sprint's private Postgres 18 cluster on port 55413 (carrying pgvector) with the lane database holocron_test_s13_list from gate step 2. It is not named holocron_nonprod because --search-corpus refuses that name (seed-e2e.ts:1094-1099), so MCP calls need HOLO_DANGEROUS_ALLOW_PROD_DB=1 (connection.ts:122-140).
  - gate step 2 prints `holocron_test_s13_gate:55413`, and `select current_database()` on the lane URL prints `holocron_test_s13_list`
- **search_world_200** (cli): The lane database after beforeAll ran applyMigrations and then the REAL seed CLI as a subprocess (`bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json`, lane-private HOLO_BLOB_ROOT, fleet up per gate step 3). The seed's own assertSearchCorpusFacetWorld (seed-e2e.ts:1784) throws unless the pins hold. The lane writes no INSERT or UPDATE; psql is SELECT-only.
  - seed report `ok: true`, documents `200`, document_assets `6`; psql counts `200|26|174` (measured on sprint 10's identical world holocron_test_s10_gate, 2026-09-24)
  - list order (created_at DESC, id DESC): rank 50 `...b00000000097`, rank 51 `...b00000000096`; public rows at ranks 143-200; public-only rank 10 `...b00000000011`, rank 26 `...b00000000001`
  - 199 of 200 created_at values are sub-millisecond, and 19 millisecond buckets hold 2 or more rows (ranks 1 and 2, `...c8` and `...c7`, share `2026-09-19 17:08:53.178` there)
- **doc200_private_ahead_of_boundary** (public_api): Document 200 `00000000-0000-4000-8000-b000000000c8`, private with a NULL token, rank 1: ahead of every Shared-walk cursor. It is shared and unshared only through the real share_document / unshare_document tools.
  - psql `select is_public, coalesce(share_token,'NULL') ... where id='00000000-0000-4000-8000-b000000000c8'` prints `f|NULL` before the share and after the restoring unshare

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — an unfiltered walk at limit 50 reaches all 200 documents exactly once

**GIVEN** search_world_200 on holocron_test_s13_list, where the 26 public documents sit at ranks 143-200  
**WHEN** the test walks list_documents {limit:50} through the SDK Client by nextCursor until it is null, and separately walks {limit:r} across the first same-millisecond adjacent pair psql finds  
**THEN** the walk takes 4 pages of 50 whose 200 distinct ids equal psql's ordered ids, totalCount is 200 on every page, only page 4 carries nextCursor null, and the same-millisecond boundary neither skips nor repeats a row

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` |
| Test function | `PLAT13-001 AC-1` |
| Tier | `integration` |
| Verification service | real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle
- **negative control** — would fail if:
  - the executor still hard-codes `nextCursor: null` (executor.ts:1759), so the walk stops at 50 rows
  - the cursor is ignored (a no-op), so page 2 repeats page 1
  - the cursor stores created_at through a JS Date, so a same-millisecond neighbour is skipped
- **evidence**: stdout (capture required: True)
- **case 1** — start `search_world_200` · actor: api_client
  - step: walk list_documents {limit:50} by nextCursor (hard stop at 10 pages -> fail)
  - step: read psql `select id::text from documents order by created_at desc, id desc`
  - must_observe: `4` pages sized `[50,50,50,50]`; page 1 ends `...b00000000097`, page 2 starts `...b00000000096`
  - must_observe: `200` distinct ids equal to psql's ordered list, including all `26` public ids
  - must_observe: `totalCount === 200` on every page; nextCursor non-empty on pages 1-3 and `null` on page 4
  - must_not_observe: a `1`-page walk with nextCursor `null` while hasMore is true
  - must_not_observe: page 2 starting `...b000000000c8` (page one again)
  - must_not_observe: any id repeated
  - must_not_observe: an empty page (`0` documents) before the 200th id
- **case 2** — start `search_world_200` · actor: api_client
  - step: psql: first adjacent pair (rank r, r+1) whose created_at shares one millisecond; none -> FAIL `no same-millisecond adjacent pair in this seed`
  - step: call list_documents {limit:r}, then {limit:r, cursor}
  - must_observe: page 2's first id `===` psql's rank r+1 id (r is `1` on sprint 10's world: `...c8` then `...c7`)
  - must_observe: the pair's created_at strings share their first `23` characters
  - must_not_observe: page 2 starting at psql's rank r+2 id (skipped)
  - must_not_observe: an empty pair or a skipped test

</details>

### AC-2 — a Shared walk returns exactly Postgres's 26 public ids

**GIVEN** search_world_200, where psql reports 26 public and 174 private documents  
**WHEN** the test walks list_documents {limit:10, filters:{isPublic:true}} by nextCursor to exhaustion  
**THEN** the walk takes 3 pages sized 10, 10, 6 whose ids equal psql's public ids in order, every row is public, and totalCount is 26 on every page

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` |
| Test function | `PLAT13-001 AC-2` |
| Tier | `integration` |
| Verification service | real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle
- **negative control** — would fail if:
  - the filter fragment is dropped once a cursor is present, so page 2 carries private rows
  - count(*) includes the cursor predicate, so totalCount reads 16 then 6
  - nextCursor stays hard-coded null (static), so the walk stops at 10 of 26
- **evidence**: stdout (capture required: True)
- **case 1** — start `search_world_200` · actor: api_client
  - step: walk list_documents {limit:10, filters:{isPublic:true}}
  - step: read psql `select id::text from documents where is_public order by created_at desc, id desc`
  - must_observe: `3` pages sized `[10,10,6]`; the 10th id `...b00000000011`, the 26th `...b00000000001`
  - must_observe: `26` distinct ids equal to psql's public list, each row `isPublic: true`
  - must_observe: `totalCount === 26` on all 3 pages
  - must_not_observe: a walk that stops at `10` ids
  - must_not_observe: any `isPublic: false` row
  - must_not_observe: an empty page (`0` documents) before the 26th id

</details>

### AC-3 — a share ahead of the cursor mid-walk repeats no row

**GIVEN** search_world_200 and a Shared walk at limit 5 whose page 1 ends at `...1c`  
**WHEN** the test shares document 200 (`...c8`, rank 1) through the real share_document tool between page 1 and page 2, finishes the walk, and unshares it through the real unshare_document tool  
**THEN** the walk returns 26 distinct ids with `...1c` exactly once, page 2's totalCount reads 27 while the share is live, and psql reads `f|NULL` and `26|174` after the restore

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` |
| Test function | `PLAT13-001 AC-3` |
| Tier | `integration` |
| Verification service | real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle
- **negative control** — would fail if:
  - the cursor is an OFFSET: the new row shifts every row by one, so `...1c` comes back twice
  - totalCount is cached in the cursor (static), so page 2 still reads 26
  - the restoring unshare is omitted, leaving 27 public
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc200_private_ahead_of_boundary` · actor: api_client
  - step: call list_documents {limit:5, filters:{isPublic:true}}
  - step: call share_document {documentId:'00000000-0000-4000-8000-b000000000c8'}
  - step: walk the rest by nextCursor, then call unshare_document and read psql
  - must_observe: `26` distinct ids with `...b0000000001c` exactly once
  - must_observe: page 2 `totalCount === 27` while shared
  - must_observe: psql `f|NULL` for `...c8` and `26|174` after the restore
  - must_not_observe: `...b0000000001c` returned `2` times
  - must_not_observe: a page-2 totalCount of `26` while shared
  - must_not_observe: an empty page 2 (`0` documents)

</details>

### AC-4 — a forged or empty cursor is refused with INVALID_ARGUMENT, never read as page one

**GIVEN** search_world_200 and the SDK Client  
**WHEN** the test calls list_documents {limit:50} with cursor `not-a-cursor` and with the empty string  
**THEN** both calls return isError true whose text parses to code `INVALID_ARGUMENT` with message exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`, and no rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` |
| Test function | `PLAT13-001 AC-4` |
| Tier | `integration` |
| Verification service | real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle
- **negative control** — would fail if:
  - a malformed cursor falls back to page one (a silent no-op)
  - the empty string is treated as no cursor and returns page one
  - the message echoes the cursor or a Postgres diagnostic
- **evidence**: api_response (capture required: True)
- **case 1** — start `search_world_200` · actor: api_client
  - step: call list_documents {limit:50, cursor:'not-a-cursor'}
  - step: call list_documents {limit:50, cursor:''}
  - must_observe: both `isError: true`
  - must_observe: both texts parse to `code === 'INVALID_ARGUMENT'`
  - must_observe: both messages exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`
  - must_not_observe: isError absent with `50` documents
  - must_not_observe: a message containing `not-a-cursor` or `invalid input syntax`
  - must_not_observe: an empty error text (no `code` key)

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | list_documents returns a non-empty nextCursor when hasMore is true. | AC-1 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-1"` |
| TC-2 | An unfiltered walk at limit 50 returns psql's 200 ordered ids exactly once. | AC-1 | happy_path | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-1"` |
| TC-3 | Page 2 starts at psql's rank r+1 id when ranks r and r+1 share one millisecond. | AC-1 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-1"` |
| TC-4 | totalCount equals 26 on every page of a Shared walk. | AC-2 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-2"` |
| TC-5 | A Shared walk returns no id twice when a document ahead of the cursor is shared mid-walk. | AC-3 | edge_case | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-3"` |
| TC-6 | list_documents returns code INVALID_ARGUMENT when the cursor is `not-a-cursor`. | AC-4 | error | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-4"` |
| TC-7 | list_documents returns code INVALID_ARGUMENT when the cursor is the empty string. | AC-4 | error | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t "PLAT13-001 AC-4"` |

## READING LIST (canonical pattern first)

- `packages/platform/src/mcp/executor.ts` :1715-1762 — the list_documents case this task changes: the LIB10-001 `where` fragment, page SELECT, count(*), facets and the hard-coded nextCursor null
- `packages/platform/src/mcp/gateway.ts` :52-68 — how a thrown Error becomes isError {code,message}: an UPPERCASE prefix before ':' is the code and the WHOLE message is echoed
- `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` :1-60, 125-175, 580-600 — the house lane pattern: lane-db refusal, ensureLaneDatabase + applyMigrations, withSdk over InMemoryTransport, the real seed CLI subprocess, and the nextCursor null pins that must stay green
- `packages/platform/tests/integration/sprint-11/deploy-live.test.ts` :1-60 — the refusal-not-skip gating pattern (named refusal locally, one closed-gate test in CI)
- `packages/platform/src/db/seed-e2e.ts` :918-1035, 1086-1107 — the search world's pinned facets (26/174/35/7) and the --search-corpus name refusal and fleet preflight

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/mcp/executor.ts (MODIFY)
- packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/platform/src/mcp/executor.ts outside the list_documents case (:1715-1762)
- packages/platform/src/tools/schemas/** — R2: the input schema stays z.string().optional()
- packages/platform/src/db/** — no seed or migration change (R5 world is consumed as-is)
- packages/platform/tests/integration/sprint-10/** — its nextCursor null pins must stay green unchanged
- packages/web/** — the BFF and UI consume the cursor in LIB13-001; nothing here
- every other case in executor.ts

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: device list_documents keyset pagination: opaque nextCursor iff hasMore; totalCount = filtered count(*) independent of cursor; malformed or empty cursor -> isError code INVALID_ARGUMENT with a fixed message
- **consume**: LIB10-001 strict filter fragment and totalCount/facets contract (landed)
- **boundary_contract**: list_documents input stays `{limit?, cursor?: z.string().optional(), filters?}`; listDocumentsInputSchema is untouched (R2) and all cursor validation lives in the executor
- **boundary_contract**: nextCursor is a non-empty opaque string if and only if hasMore is true; otherwise JSON null. The BFF forwards it verbatim (packages/web/server/device/mcp.ts:312, :596)
- **boundary_contract**: totalCount is count(*) under the filters ONLY, never under the cursor predicate. It is identical on every page of one walk, which is what R1's `documents.list({limit:1, filters:{isPublic:true}}).totalCount` reads
- **boundary_contract**: a refused cursor surfaces through the gateway's existing envelope (gateway.ts:52-68) as isError with text `{"code":"INVALID_ARGUMENT","message":"INVALID_ARGUMENT: cursor is not a list_documents cursor"}`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md (UC-SHARE-02 AC-1, AC-2)
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-BFF-04)
- .spec/prds/web-client/tasks/sprint-13-what-is-public-under-his-name-is-answerable-by-scanning/SPRINT.md (gate steps 6-11; Deferred R2/R5)

**Interaction notes**

- ENCODING: `cursor = Buffer.from(JSON.stringify({c: row.createdAtText, i: row.id})).toString('base64url')`. The page SELECT adds `created_at::text AS "createdAtText"` and strips it from the returned documents so the row shape stays byte-identical.
- DECODE: `if (input.cursor !== undefined)`: base64url decode inside try/catch, JSON.parse, require `typeof c === 'string'` matching a timestamptz text pattern and `i` matching a uuid regex. Any failure, including `''`, throws the fixed INVALID_ARGUMENT literal BEFORE any SQL.
- PREDICATE: `const after = cursor ? sql`AND (created_at, id) < (${c}::timestamptz, ${i}::uuid)` : sql``` appended to the page SELECT's WHERE only; `countRows` keeps `WHERE ${where}`.
- EMIT: `nextCursor: hasMore ? encode(rows[limit - 1]) : null`.
- RED FIRST: write the lane, run it against the unchanged executor, and save the failing output under .tmp/PLAT13-001/cycle-1/red/ (AC-1 fails with 1 page and nextCursor null; AC-4 fails with isError undefined).

**Pattern:** Keyset (seek) pagination on a composite sort key with an opaque, fully validated, fixed-message cursor. The count and the facets are computed independently of the cursor.

**Pattern source:** `packages/platform/src/mcp/executor.ts:1715-1762 (the LIB10-001 shared filter fragment)`

**Anti-pattern:** OFFSET cursors (a share mid-walk repeats or skips rows). A JS Date in the cursor (drops microseconds, so rows are skipped). Counting under the cursor predicate. Raising the cap to 200 instead of paging (true at 200, false at 201). A malformed cursor silently read as page one. An error message that echoes the cursor or a Postgres diagnostic. Editing listDocumentsInputSchema.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing lane test FIRST against the unchanged executor and capture its RED output under `.tmp/PLAT13-001/cycle-1/red/`. Then write the minimum executor change to turn it GREEN, then refactor. Never write implementation before its RED is on disk. The fleet must be up (gate step 3) and the lane database must exist (gate step 2). If either is missing, the lane fails in beforeAll with a named message; it never skips.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (the cursor is ignored) | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` | fails before implementation: AC-1 sees 1 page and nextCursor null, AC-4 sees isError undefined; output saved under .tmp/PLAT13-001/cycle-1/red/ |
| GREEN (lane) | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts` | exit 0 and `Test Files  1 passed (1)` (gate step 10) |
| sprint-10 regression (gate step 11) | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` | exit 0 and `Test Files  1 passed (1)` |
| held stack wire (gate steps 7-9) | `the three curl commands of gate steps 7, 8 and 9 verbatim, against the stack held by gate step 5` | `50 00000000-0000-4000-8000-b00000000097 true 200 <non-null cursor>`, then `50 00000000-0000-4000-8000-b00000000096 200`, then `true` / `INVALID_ARGUMENT` |
| schema untouched; message fixed | `git diff --name-only -- packages/platform/src/tools/schemas; grep -c "INVALID_ARGUMENT: cursor is not a list_documents cursor" packages/platform/src/mcp/executor.ts` | no file printed by the first; the second prints `1` (one fixed literal; no template string) |
| lint + typecheck + boundaries (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/mcp/executor.ts packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts && pnpm typecheck && pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus .tmp/PLAT13-001/** evidence, see NOTES) |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The platform device's MCP executor and its seeded search world are the mastra suite's surface (PLAT10-001, PLAT11-001, PLAT12-001 precedent). The lane drives the real createMcpServer over the MCP SDK against real Postgres and the real inference fleet. Typed INFRA as a supporting task (sprint 11 PLAT11-001 shape): no locked flow binds a device-lane AC, so every AC is primary:false with flow_ref null, while tdd_mode stays red_first and the real-service lane is unchanged.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/PLAT13-001/cycle-N/`, and the per-AC JSON under `.tmp/PLAT13-001/green/`
- Every verification gate above run and its output captured, including gate steps 7-9 on the held stack
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against the real MCP server, real Postgres and the real seed CLI, with its negative control demonstrably failing the stated way (reviewer re-runs AC-3 with an OFFSET implementation sketch in mind: `...1c` twice)
- The error message is a fixed literal; grep finds no template string or `+` concatenation building it
- count(*) carries no cursor predicate; the no-cursor response is byte-identical to today's apart from nextCursor
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: none
- Blocks: PLAT13-002, LIB13-001, EDGE13-001

## CODING STANDARDS

- packages/platform/AGENTS.md
- biome.json
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

REPAIR R1 (TRIPWIRE 4): re-typed FEATURE -> INFRA per the house supporting-task shape (sprint 11 PLAT11-001); every AC primary:false, flow_ref null; tdd_mode red_first and requires_seeded_evidence true unchanged; every scenario and the real-service lane unchanged. Each test_function is now the exact `-t` token its verify selects (`PLAT13-001 AC-N`), and the lane names each test with that token as its prefix. The executor's write_allowed annotation is now exactly `(MODIFY)`; the list_documents-only scope moved to write_prohibited. || WRITE-BOUNDARY FLAG (not changed, per the expansion rule): CONSOLIDATED.json's write_allowed names the executor and the lane only, but the brief orders evidence under `.tmp/PLAT13-001/**` (cycle-N red/green logs and the per-AC JSON). Treat that as the house's standing evidence allowance (LIB12-001 precedent). The orchestrator should add `.tmp/PLAT13-001/** (NEW — evidence)` if its scope gate is literal. || WORLD (R5, seed owner mastra-planner): the lane seeds its OWN database holocron_test_s13_list with the same `--search-corpus` world the gate uses. All pinned ids and ranks were measured read-only on sprint 10's identical world (holocron_test_s10_gate, seeded 2026-09-19). Ids are deterministic fixture ids. Ranks are deterministic because authored documents are inserted in n order (rank = 201 - n). || AC-1 case 2 depends on a same-millisecond adjacent pair, which the seed's insert timing produces (19 buckets observed). The lane finds it with psql and FAILS closed if none exists; it never skips. || AC-3's subject (`...c8`, ahead of the cursor) is chosen so an OFFSET implementation fails visibly by returning `...1c` twice. A keyset walk returns 26 ids with page-2 totalCount 27. That is correct: the new row sorts before the cursor. || Keyset over offset is also what keeps BFF13-002's refetch-all-pages correct after a toggle (LIB13-001's infinite list). || human_test_hook: every-library-row-reachable-by-paging

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT13-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "s13_private_pg": {
   "description": "This sprint's private Postgres 18 cluster on port 55413 (carrying pgvector) with the lane database holocron_test_s13_list from gate step 2. It is not named holocron_nonprod because --search-corpus refuses that name (seed-e2e.ts:1094-1099), so MCP calls need HOLO_DANGEROUS_ALLOW_PROD_DB=1 (connection.ts:122-140).",
   "seed_method": "cli",
   "records": [
    "gate step 2 prints `holocron_test_s13_gate:55413`, and `select current_database()` on the lane URL prints `holocron_test_s13_list`"
   ]
  },
  "search_world_200": {
   "description": "The lane database after beforeAll ran applyMigrations and then the REAL seed CLI as a subprocess (`bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json`, lane-private HOLO_BLOB_ROOT, fleet up per gate step 3). The seed's own assertSearchCorpusFacetWorld (seed-e2e.ts:1784) throws unless the pins hold. The lane writes no INSERT or UPDATE; psql is SELECT-only.",
   "seed_method": "cli",
   "records": [
    "seed report `ok: true`, documents `200`, document_assets `6`; psql counts `200|26|174` (measured on sprint 10's identical world holocron_test_s10_gate, 2026-09-24)",
    "list order (created_at DESC, id DESC): rank 50 `...b00000000097`, rank 51 `...b00000000096`; public rows at ranks 143-200; public-only rank 10 `...b00000000011`, rank 26 `...b00000000001`",
    "199 of 200 created_at values are sub-millisecond, and 19 millisecond buckets hold 2 or more rows (ranks 1 and 2, `...c8` and `...c7`, share `2026-09-19 17:08:53.178` there)"
   ]
  },
  "doc200_private_ahead_of_boundary": {
   "description": "Document 200 `00000000-0000-4000-8000-b000000000c8`, private with a NULL token, rank 1: ahead of every Shared-walk cursor. It is shared and unshared only through the real share_document / unshare_document tools.",
   "seed_method": "public_api",
   "records": [
    "psql `select is_public, coalesce(share_token,'NULL') ... where id='00000000-0000-4000-8000-b000000000c8'` prints `f|NULL` before the share and after the restoring unshare"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN search_world_200 on holocron_test_s13_list, where the 26 public documents sit at ranks 143-200 WHEN the test walks list_documents {limit:50} through the SDK Client by nextCursor until it is null, and separately walks {limit:r} across the first same-millisecond adjacent pair psql finds THEN the walk takes 4 pages of 50 whose 200 distinct ids equal psql's ordered ids, totalCount is 200 on every page, only page 4 carries nextCursor null, and the same-millisecond boundary neither skips nor repeats a row",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts",
   "test_function": "PLAT13-001 AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-1\"",
   "test_tier": "integration",
   "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the executor still hard-codes `nextCursor: null` (executor.ts:1759), so the walk stops at 50 rows",
      "the cursor is ignored (a no-op), so page 2 repeats page 1",
      "the cursor stores created_at through a JS Date, so a same-millisecond neighbour is skipped"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_world_200",
      "action": {
       "actor": "api_client",
       "steps": [
        "walk list_documents {limit:50} by nextCursor (hard stop at 10 pages -> fail)",
        "read psql `select id::text from documents order by created_at desc, id desc`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`4` pages sized `[50,50,50,50]`; page 1 ends `...b00000000097`, page 2 starts `...b00000000096`",
        "`200` distinct ids equal to psql's ordered list, including all `26` public ids",
        "`totalCount === 200` on every page; nextCursor non-empty on pages 1-3 and `null` on page 4"
       ],
       "must_not_observe": [
        "a `1`-page walk with nextCursor `null` while hasMore is true",
        "page 2 starting `...b000000000c8` (page one again)",
        "any id repeated",
        "an empty page (`0` documents) before the 200th id"
       ]
      }
     },
     {
      "start_ref": "search_world_200",
      "action": {
       "actor": "api_client",
       "steps": [
        "psql: first adjacent pair (rank r, r+1) whose created_at shares one millisecond; none -> FAIL `no same-millisecond adjacent pair in this seed`",
        "call list_documents {limit:r}, then {limit:r, cursor}"
       ]
      },
      "end_state": {
       "must_observe": [
        "page 2's first id `===` psql's rank r+1 id (r is `1` on sprint 10's world: `...c8` then `...c7`)",
        "the pair's created_at strings share their first `23` characters"
       ],
       "must_not_observe": [
        "page 2 starting at psql's rank r+2 id (skipped)",
        "an empty pair or a skipped test"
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
   "description": "GIVEN search_world_200, where psql reports 26 public and 174 private documents WHEN the test walks list_documents {limit:10, filters:{isPublic:true}} by nextCursor to exhaustion THEN the walk takes 3 pages sized 10, 10, 6 whose ids equal psql's public ids in order, every row is public, and totalCount is 26 on every page",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts",
   "test_function": "PLAT13-001 AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-2\"",
   "test_tier": "integration",
   "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the filter fragment is dropped once a cursor is present, so page 2 carries private rows",
      "count(*) includes the cursor predicate, so totalCount reads 16 then 6",
      "nextCursor stays hard-coded null (static), so the walk stops at 10 of 26"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_world_200",
      "action": {
       "actor": "api_client",
       "steps": [
        "walk list_documents {limit:10, filters:{isPublic:true}}",
        "read psql `select id::text from documents where is_public order by created_at desc, id desc`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`3` pages sized `[10,10,6]`; the 10th id `...b00000000011`, the 26th `...b00000000001`",
        "`26` distinct ids equal to psql's public list, each row `isPublic: true`",
        "`totalCount === 26` on all 3 pages"
       ],
       "must_not_observe": [
        "a walk that stops at `10` ids",
        "any `isPublic: false` row",
        "an empty page (`0` documents) before the 26th id"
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
   "description": "GIVEN search_world_200 and a Shared walk at limit 5 whose page 1 ends at `...1c` WHEN the test shares document 200 (`...c8`, rank 1) through the real share_document tool between page 1 and page 2, finishes the walk, and unshares it through the real unshare_document tool THEN the walk returns 26 distinct ids with `...1c` exactly once, page 2's totalCount reads 27 while the share is live, and psql reads `f|NULL` and `26|174` after the restore",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts",
   "test_function": "PLAT13-001 AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-3\"",
   "test_tier": "integration",
   "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the cursor is an OFFSET: the new row shifts every row by one, so `...1c` comes back twice",
      "totalCount is cached in the cursor (static), so page 2 still reads 26",
      "the restoring unshare is omitted, leaving 27 public"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc200_private_ahead_of_boundary",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents {limit:5, filters:{isPublic:true}}",
        "call share_document {documentId:'00000000-0000-4000-8000-b000000000c8'}",
        "walk the rest by nextCursor, then call unshare_document and read psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`26` distinct ids with `...b0000000001c` exactly once",
        "page 2 `totalCount === 27` while shared",
        "psql `f|NULL` for `...c8` and `26|174` after the restore"
       ],
       "must_not_observe": [
        "`...b0000000001c` returned `2` times",
        "a page-2 totalCount of `26` while shared",
        "an empty page 2 (`0` documents)"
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
   "description": "GIVEN search_world_200 and the SDK Client WHEN the test calls list_documents {limit:50} with cursor `not-a-cursor` and with the empty string THEN both calls return isError true whose text parses to code `INVALID_ARGUMENT` with message exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`, and no rows",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts",
   "test_function": "PLAT13-001 AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-4\"",
   "test_tier": "integration",
   "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real MCP server (createMcpServer + SDK Client) on real Postgres 18 at 127.0.0.1:55413/holocron_test_s13_list, seeded by the real seed CLI and real fleet; read-only psql oracle",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a malformed cursor falls back to page one (a silent no-op)",
      "the empty string is treated as no cursor and returns page one",
      "the message echoes the cursor or a Postgres diagnostic"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "search_world_200",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents {limit:50, cursor:'not-a-cursor'}",
        "call list_documents {limit:50, cursor:''}"
       ]
      },
      "end_state": {
       "must_observe": [
        "both `isError: true`",
        "both texts parse to `code === 'INVALID_ARGUMENT'`",
        "both messages exactly `INVALID_ARGUMENT: cursor is not a list_documents cursor`"
       ],
       "must_not_observe": [
        "isError absent with `50` documents",
        "a message containing `not-a-cursor` or `invalid input syntax`",
        "an empty error text (no `code` key)"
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
   "description": "list_documents returns a non-empty nextCursor when hasMore is true.",
   "maps_to_ac": "AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "An unfiltered walk at limit 50 returns psql's 200 ordered ids exactly once.",
   "maps_to_ac": "AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-1\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Page 2 starts at psql's rank r+1 id when ranks r and r+1 share one millisecond.",
   "maps_to_ac": "AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-1\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "totalCount equals 26 on every page of a Shared walk.",
   "maps_to_ac": "AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-2\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A Shared walk returns no id twice when a document ahead of the cursor is shared mid-walk.",
   "maps_to_ac": "AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-3\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "list_documents returns code INVALID_ARGUMENT when the cursor is `not-a-cursor`.",
   "maps_to_ac": "AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-4\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "list_documents returns code INVALID_ARGUMENT when the cursor is the empty string.",
   "maps_to_ac": "AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:55413/holocron_test_s13_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts -t \"PLAT13-001 AC-4\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT13-001",
  "commit_sha": "0ba22f35aed339b4bd452561c98b33f6706a7e00",
  "done": "Landed the list_documents keyset cursor in packages/platform/src/mcp/executor.ts (list_documents case only, executor.ts:1715-1816): the cursor is base64url(JSON({c: created_at::text, i: id})) of the last returned row, emitted iff hasMore; any present cursor (empty string and non-strings included) is pattern-validated and throws the fixed literal 'INVALID_ARGUMENT: cursor is not a list_documents cursor' before any SQL; the keyset predicate is ANDed with the unchanged LIB10-001 filter fragment in the page SELECT only while count(*) stays cursor-free, and the no-cursor response is byte-identical apart from nextCursor. Committed in the task worktree at 0ba22f35 with RED (unchanged executor: 1-page walk, nextCursor null, isError undefined) and GREEN evidence under .tmp/PLAT13-001 — full-file lane 4/4 and per-AC verifies 4/4 on holocron_test_s13_list's real 200-document world seeded by the real seed CLI with real fleet embeddings, sprint-10 regression 1/1, root+platform typecheck, fallow:boundaries, targeted biome, and unit lane 627 passed — and merged to main as ba978ff8.",
  "deviations": [
    "The predicate binds the cursor parts as text and casts server-side — (${c}::text::timestamptz, ${i}::text::uuid) at packages/platform/src/mcp/executor.ts:1788 — instead of the task DESIGN's (${c}::timestamptz, ${i}::uuid), because postgres.js re-serializes a parameter the server infers as timestamptz through new Date(...).toISOString() and silently truncates to milliseconds.",
    "decodeCursor takes unknown rather than string|undefined (packages/platform/src/mcp/executor.ts:1728) because the platform package's tsconfig.src.json types input.cursor as unknown; a non-string cursor now routes to the same fixed refusal instead of a type error.",
    "The prior session's lane seed budgets (40 min subprocess, 45 min hook) were raised to three hours (packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts:318 and :343) — cycle-1's attempts timed out because the fleet embed node was unhealthy, and the lane must survive a slow-but-alive fleet.",
    "AC-3's throw-in-finally was restructured (packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts:507-512) to satisfy biome's noUnsafeFinally: the unshare failure is captured in the finally and re-thrown only after the psql restore assertions, so the restoring unshare still always runs."
  ],
  "concerns": [
    "AC-1 case 2 needs an adjacent same-millisecond pair in the fresh seed, which is insert-timing luck: one GREEN attempt cleanly failed with 'no same-millisecond adjacent pair in this seed' (packages/platform/tests/integration/sprint-13/list-documents-cursor.test.ts:256) on a busy machine, so a gate re-run under load can flake AC-1 and needs a quiet machine or a second run.",
    "The seed stalls (does not fail fast) when the fleet embed role is unhealthy — cycle-1 hung 45-78 minutes that way — so the gate step 3 probe of qwen3-embedding is the real guard before any lane run.",
    "This worktree's @biomejs install was corrupt (its linter worker died reporting 'possibly out of memory'); I rebuilt it from the bun cache at 2.4.12, and the main checkout's node_modules/.bin/biome is itself a broken symlink, so verify the binary before trusting a biome gate in a fresh worktree."
  ],
  "findings": [
    "The task's Date hazard lives one level below where the task looked: postgres.js fills statement types from the server's ParameterDescription and then serializes a timestamptz-typed parameter with new Date(x).toISOString() (node_modules/postgres/src/types.js:27-31, src/connection.js Bind), so any naive timestamptz parameter loses microseconds even when the application code never touches a Date.",
    "With the fleet healthy the whole --search-corpus seed (200 documents, every passage embedded) completes in roughly 1-3 minutes, so cycle-1's hour-long seed timeouts were a fleet-health artifact, not a property of the seed's cost.",
    "The same-millisecond adjacent pair is a per-seed-run emergent property, not a seed invariant: this world produced the pinned r=1 pair (...c8 then ...c7), but one run produced no adjacent pair at all, so the task's '19 buckets observed' pin describes a snapshot, not a guarantee.",
    "Fresh sprint worktrees get a partially broken toolchain: this one shipped a corrupt @biomejs 2.4.12 (rebuilt from ~/.bun/install/cache) while the main checkout's biome shim is a dangling symlink whose invocations only work by falling back to the bun-global biome 2.4.15."
  ],
  "scope_impact": [
    {
      "target": "PLAT13-001",
      "found": "The DESIGN/CODE PATTERN's predicate bind form (${c}::timestamptz, ${i}::uuid) cannot pass this task's own ACs — an implementation that follows it verbatim skips one row per affected page boundary (captured in .tmp/PLAT13-001/cycle-2/green/vitest-full-attempt1-FAIL-ms-truncation.log).",
      "change": "Record the ::text::timestamptz / ::text::uuid bind form as the canonical keyset-predicate binding in the task's DESIGN note (the landed code and its comment at packages/platform/src/mcp/executor.ts:1788-1793 are already correct)."
    },
    {
      "target": "ROADMAP",
      "found": "No house pattern documents how to bind timestamptz values through postgres.js, and the next keyset-pagination or time-window task (messages, runs, sessions) will hit the same millisecond truncation.",
      "change": "Add one pattern line to the platform coding standards: bind timestamp parameters as text and cast server-side (::text::timestamptz), because the driver Date-serializes server-inferred timestamptz parameters."
    }
  ],
  "feedback": [
    "Write the keyset predicate in the DESIGN section with the ::text casts and name the driver serialization trap — the task correctly warned 'never round-trip created_at through a JS Date' but located the hazard in the implementer's code when it actually lives in the driver's parameter serializer.",
    "AC-1 case 2 depends on an emergent seed property; either make the seed deterministically author one same-millisecond adjacent pair (fixed created_at for one adjacent pair) or add 're-run once on a quiet machine if the lane reports no same-millisecond pair' to the step, so a fail-closed lane under load is not read as a task failure.",
    "State the expected seed duration and the required hook/subprocess budget in the task file — the verify commands gave exact env but no infra budget, and the dead session burned two multi-hour attempts on exactly that gap before the fleet recovered."
  ]
}
```
