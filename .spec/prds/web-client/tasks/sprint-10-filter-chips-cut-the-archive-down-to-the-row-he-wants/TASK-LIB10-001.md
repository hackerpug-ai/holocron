# LIB10-001 — Device list_documents accepts strict nested chip filters as SQL predicates and returns a filtered totalCount, each row's category and researchType, and archive-wide facets

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: f7613d273d92b67b9e5a6ccaacbdaf231562db4c
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

Give the Library's no-query path server-side filters, a real total, and the archive's facet vocabulary, on the MCP tool surface. Add documentFiltersSchema and documentFacetsSchema to tools/schemas/common.ts (exactly as in provides), and use the filters schema on listDocumentsInputSchema. In the executor's list_documents case, build ONE parameterized WHERE from the present keys, where an absent key contributes nothing. It feeds both the page SELECT (add category and research_type AS "researchType", and COALESCE is_public) and count(*). Keep the unfiltered ordering, default, cap, and hasMore exactly. Add readDocumentFacets(sql) in search/document-facets.ts, emit totalCount and facets, and declare both as .optional() in listDocumentsOutputSchema in the same change. Update the list_documents registry description. PROOF: a new PLATFORM_IT=1 lane, packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts, on the private database holocron_test_s10_list, with migrations applied in beforeAll. It seeds a hermetic world of about 24 rows with known category/research_type/status/is_public values, including one NULL is_public row and one NULL category row. list_documents reads no passages, so no fleet is needed. Drive every leg through createMcpServer() via an SDK Client. For each single filter, a four-filter combination, isPublic true, isPublic false (the NULL row counts as private), and an unsatisfiable value, assert two things: the ids and order equal a direct `SELECT id … ORDER BY created_at DESC, id DESC LIMIT n`, and totalCount equals a direct count(*). Also assert: facets equal direct DISTINCT queries in JS sort order; {limit: 1} still returns one row with hasMore true; the unfiltered ids and order are byte-equal to a pre-change capture; unknown filter keys and a string isPublic are rejected with the SDK text above; a top-level `category` is stripped; and getTool('list_documents').outputSchema.strict() parses every live structuredContent. Record RED (the new ACs failing before the change) and GREEN under .tmp/LIB10-001/. Run from the repo root with `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=… ./node_modules/.bin/vitest run --project integration <path>`. The platform package is named `platform`, not `@holocron/platform`, and inline env on `pnpm exec` is unreliable in the agent shell.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Declare every new output field in listDocumentsOutputSchema in the same change, each .optional(), with the facets keys exactly {category, researchType, status}.
- NEVER: Never run a strictness leg executor-direct: every leg goes through createMcpServer() via an SDK Client, because the executor has no parse of its own.
- NEVER: Never touch holocron_nonprod or the held gate database: the lane refuses any database other than holocron_test_s10_list before it writes.
- STRICTLY: Unfiltered calls keep today's ids, order, default limit 50, cap 100, hasMore, and nextCursor null, so plat-017, the soak-fence oracle, sprint29-soak-flip.test.ts, and mcp-production-tool-audit.test.ts stay green unmodified.

## SPECIFICATION

**Objective:** Give the Library's no-query path server-side chip predicates, an exact filtered total, and the archive's facet vocabulary on the list_documents MCP tool, without changing any unfiltered caller.

**Success state:** Through the real MCP server, each filter and the four-filter combination return exactly the Postgres rows in the Postgres order with totalCount equal to count(*); unknown nested keys and a string isPublic are refused with the SDK text; unfiltered calls are unchanged; and every payload parses under the strict declared output schema.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **facet_spread_world** (migration_fixture): holocron_test_s10_list with migrations applied in beforeAll (applyMigrations) and TRUNCATE documents, passages, sources CASCADE on that database only. 22 rows L1-L22 are written by the lane's documents INSERT (the sprint-09 lane's column shape, rrf-search-documents.test.ts:392-414) with created_at pinned ascending by n. 2 rows S1-S2 are created through the real store_document tool over createMcpServer (category NULL, research_type NULL, status 'draft', is_public false), and S2 is then shared through the real share_document tool.
  - category: L1-L7 'digest', L8-L14 'transcript', L15-L22 'research'; S1 and S2 NULL
  - research_type: L n%3=1 'deep', n%3=2 'quick', n%3=0 'web'; S rows NULL (deep 8, quick 7, web 7)
  - status: L n%4=1 'draft', n%4=3 'archived', otherwise 'published'; S rows 'draft' (published 11, draft 8, archived 5)
  - is_public: L odd true, L even false, L22 written NULL (no product writer produces NULL; the column is nullable, documents.ts:47); S1 false; S2 true after share_document (COALESCE true 12, false 12)
  - research + deep = {L16, L19, L22}; + published = {L16, L22}; + isPublic false = {L16, L22}; + isPublic true = 0 rows
  - 24 rows; facets category ['digest', 'research', 'transcript'], researchType ['deep', 'quick', 'web'], status ['archived', 'draft', 'published']
- **default_world_19** (cli): The same private database re-seeded by the real seed CLI in default mode (`bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list and HOLO_BLOB_ROOT pointed at a lane-private temporary directory)
  - report documents 19, document_assets 6
  - 17 distinct categories: research x2 (documents 1 and 18), general x2 (documents 6 and 19), and 15 single-row categories including deep-research (document 2)
  - every row has status 'published', is_public true, research_type NULL

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Single filters are SQL predicates with an exact totalCount

**GIVEN** the facet spread world  
**WHEN** list_documents is called through the SDK client with {limit:50} and one filter each: category digest, researchType deep, status archived  
**THEN** totalCount is 7, 8, and 5, and each page's ids and order equal the Postgres query under the same predicate

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` |
| Test function | `LIB10-001 AC-1` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world
- **negative control** — would fail if:
  - filters are stripped by an undeclared or non-strict schema, so the predicate is absent and every call returns the unfiltered 24 rows
  - totalCount is the page length or a hardcoded constant
  - rows are filtered in JS after an unfiltered SELECT … LIMIT, so the page and count disagree with SQL
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_spread_world` · actor: api_client
  - step: call list_documents {limit: 50, filters: {category: 'digest'}} through createMcpServer via the SDK Client
  - step: call it with {limit: 50, filters: {researchType: 'deep'}} and with {limit: 50, filters: {status: 'archived'}}
  - step: for each call run `SELECT id::text FROM documents WHERE <same predicate> ORDER BY created_at DESC, id DESC LIMIT 50` and `SELECT count(*)` under the same predicate
  - must_observe: category digest gives `totalCount: 7`, with ids L7 down to L1 in created_at DESC order
  - must_observe: researchType deep gives `totalCount: 8`
  - must_observe: status archived gives `totalCount: 5`, with ids exactly L19, L15, L11, L7, L3
  - must_observe: id and order mismatches against the SQL for all three calls: `0`
  - must_not_observe: `totalCount: 24` or 24 rows for a filtered call (the unfiltered start signature)
  - must_not_observe: no totalCount key on the payload
  - must_not_observe: a row whose category is not digest under the digest filter

</details>

### AC-2 — isPublic is a COALESCE predicate and the emitted share state agrees

**GIVEN** the facet spread world  
**WHEN** list_documents is called with {filters:{isPublic:false}} and {filters:{isPublic:true}}  
**THEN** each returns 12 rows whose emitted isPublic matches the filter, the NULL row L22 counts as private, and the two sets partition all 24

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` |
| Test function | `LIB10-001 AC-2` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world
- **negative control** — would fail if:
  - the predicate is `is_public = $` without COALESCE, so L22 is absent from both sets and the union holds 23 ids
  - the emitted isPublic stays raw is_public, so L22 emits null
  - isPublic is stripped by the schema, so both calls return all 24 rows
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_spread_world` · actor: api_client
  - step: call list_documents {limit: 50, filters: {isPublic: false}} through the SDK Client
  - step: call list_documents {limit: 50, filters: {isPublic: true}}
  - step: compare both id sets with `SELECT id::text FROM documents WHERE COALESCE(is_public, false) = $1`
  - must_observe: the false call gives `totalCount: 12`; its ids include L22 (is_public written NULL) and S1, and every row carries `isPublic: false`
  - must_observe: the S1 row carries `category: null` and `researchType: null`
  - must_observe: the true call gives `totalCount: 12`; its ids include S2 (shared through share_document), and every row carries `isPublic: true`
  - must_observe: the two id sets are disjoint and their union holds `24` ids
  - must_not_observe: a row with `isPublic: null` (the raw NULL leaking past COALESCE)
  - must_not_observe: L22 missing from the private set
  - must_not_observe: an empty private set

</details>

### AC-3 — Combined filters narrow further, and an unsatisfiable filter returns an honest zero

**GIVEN** the facet spread world  
**WHEN** list_documents is called with the four-filter combination, the same with isPublic true, and an unknown category value  
**THEN** the combination returns exactly [L22, L16] with totalCount 2, and both unsatisfiable calls return totalCount 0 without an error

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` |
| Test function | `LIB10-001 AC-3` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world
- **negative control** — would fail if:
  - one predicate is omitted from the WHERE, so the combination returns 3 rows or more
  - an unsatisfiable filter falls back to a static unfiltered page
  - totalCount is hardcoded or computed without the WHERE
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_spread_world` · actor: api_client
  - step: call list_documents {limit: 50, filters: {category: 'research', researchType: 'deep', status: 'published', isPublic: false}}
  - step: call the same filters with isPublic: true
  - step: call list_documents {limit: 50, filters: {category: 'no-such-category'}}
  - must_observe: the four-filter call gives `totalCount: 2` and ids exactly `[L22, L16]` (created_at DESC)
  - must_observe: the isPublic true variant gives `totalCount: 0` and `documents: []` without isError
  - must_observe: the unknown category gives `totalCount: 0` and `hasMore: false`
  - must_not_observe: `totalCount: 3` (research + deep without the status predicate: L16, L19, L22)
  - must_not_observe: the 24-row unfiltered page for any of the three calls
  - must_not_observe: no totalCount key on an unsatisfiable answer

</details>

### AC-4 — Unknown nested keys and a string isPublic are refused through the SDK gate

**GIVEN** the facet spread world  
**WHEN** list_documents is called through the SDK Client with {filters:{tag:'x'}}, {filters:{isPublic:'true'}}, and a top-level category  
**THEN** the first two return isError with the SDK text, and the top-level key is stripped so the call returns the unfiltered 24 rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` |
| Test function | `LIB10-001 AC-4` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world
- **negative control** — would fail if:
  - documentFiltersSchema is not .strict(), so unknown nested keys are silently stripped and the filter is absent
  - the lane calls executePostgresMcpTool directly, a static path with no parse, so nothing is ever refused
  - the top-level input object is made strict, so the browse_category alias's category is rejected instead of stripped
- **evidence**: api_response (capture required: True)
- **case 1** — start `facet_spread_world` · actor: api_client
  - step: call list_documents {limit: 50, filters: {tag: 'x'}} through the SDK Client
  - step: call list_documents {limit: 50, filters: {isPublic: 'true'}}
  - step: call list_documents {limit: 50, category: 'digest'} (top-level key, the browse_category shape)
  - must_observe: the tag call returns `isError: true`, and its text contains `Unrecognized key: "tag" at filters`
  - must_observe: the string isPublic call returns `isError: true`, and its text contains `at filters.isPublic`
  - must_observe: the top-level call succeeds with `24` rows and `totalCount: 24`
  - must_not_observe: a successful 24-row answer for {filters: {tag: 'x'}} (the silent-strip start signature)
  - must_not_observe: a JSON `code` field asserted for the Zod failure
  - must_not_observe: no isError on the string isPublic

</details>

### AC-5 — Unfiltered calls are unchanged on the real default world

**GIVEN** the default world re-seeded by the real seed CLI  
**WHEN** list_documents is called with {} and {limit:1}  
**THEN** {} returns the 19 ids in the pinned sprint-start order with totalCount 19 and nextCursor null, and {limit:1} returns 1 row with hasMore true and totalCount 19

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` |
| Test function | `LIB10-001 AC-5` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world
- **negative control** — would fail if:
  - the unfiltered ORDER BY, default limit 50, or cap 100 changes, so ids or order differ from the pinned capture
  - facets are derived from the returned page instead of the whole table, so the limit-1 call reports 1 category
  - totalCount is hardcoded or equals the page length
- **evidence**: api_response (capture required: True)
- **case 1** — start `default_world_19` · actor: api_client
  - step: run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` against holocron_test_s10_list
  - step: call list_documents {} through the SDK Client
  - step: call list_documents {limit: 1}
  - must_observe: the {} call gives `19` rows, `hasMore: false`, `nextCursor: null`, and `totalCount: 19`
  - must_observe: the 19 ids in order equal the constant the test pins from the same call at the sprint-start SHA (evidence `.tmp/LIB10-001/red/default-ids.json`)
  - must_observe: `facets.category` holds `17` values including `deep-research`, `facets.researchType` is `[]`, and `facets.status` is `['published']`
  - must_observe: the limit-1 call gives `1` row, `hasMore: true`, `totalCount: 19`, and still `17` facet categories
  - must_not_observe: a nextCursor string (a fabricated cursor)
  - must_not_observe: `totalCount: 1` on the limit-1 call (the page length leaking into the count)
  - must_not_observe: an empty documents array

</details>

### AC-6 — Every live payload parses under the strict declared output contract, and the description names the filters

**GIVEN** the default world after AC-5  
**WHEN** tools/list runs through the SDK Client, four live payloads are parsed with getTool('list_documents').outputSchema.strict(), and the sprint29 shapeOnly payload is parsed  
**THEN** all parse, facets keys are exactly category, researchType, and status, and the description names filters, totalCount, and facets

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` |
| Test function | `LIB10-001 AC-6` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-6"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world
- **negative control** — would fail if:
  - a new output field is emitted but not declared, so the strict parse fails and a tools/list-validating client rejects the payload
  - totalCount or facets are declared required, so the shapeOnly payload stops parsing
  - the registry description is unchanged, so the chat aliases never learn the filters
- **evidence**: api_response (capture required: True)
- **case 1** — start `default_world_19` · actor: api_client
  - step: call tools/list through the SDK Client and read the list_documents entry
  - step: call list_documents {}, {limit: 1}, {filters: {category: 'deep-research'}}, and {filters: {isPublic: false}}, and parse each structuredContent with getTool('list_documents').outputSchema.strict()
  - step: parse `{documents: [], hasMore: false, nextCursor: null}` with the same output schema
  - must_observe: strict-parse failures across the `4` live payloads: `0`
  - must_observe: `Object.keys(facets).sort()` equals `['category', 'researchType', 'status']` on every payload
  - must_observe: the deep-research call gives `totalCount: 1` with document 2, and the isPublic false call gives `totalCount: 0`
  - must_observe: the list_documents description contains `filters`, `totalCount`, and `facets`, and its advertised filters schema has `additionalProperties: false`
  - must_observe: the shapeOnly payload `{documents: [], hasMore: false, nextCursor: null}` parses with `success: true`
  - must_not_observe: an undeclared key such as `total`, or an `isPublic` array inside facets
  - must_not_observe: the old description `List documents with pagination`
  - must_not_observe: no facets key on a live payload

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | Category digest, researchType deep, and status archived return totalCount 7, 8, and 5, with page ids and order equal to the Postgres query under the same predicate. | AC-1 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-1"` |
| TC-2 | isPublic false and isPublic true each return 12 rows that partition all 24; L22 (NULL) and S1 are private, and every emitted isPublic matches the filter. | AC-2 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-2"` |
| TC-3 | The four-filter combination returns exactly [L22, L16] with totalCount 2, and both unsatisfiable calls return totalCount 0 without isError. | AC-3 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-3"` |
| TC-4 | {filters:{tag:'x'}} and {filters:{isPublic:'true'}} return isError with the SDK text, and a top-level category is stripped (24 rows). | AC-4 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-4"` |
| TC-5 | On the real default world, {} returns the pinned 19 ids with totalCount 19 and nextCursor null, and {limit:1} returns hasMore true with totalCount 19. | AC-5 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-5"` |
| TC-6 | Four live payloads and the shapeOnly payload parse under the strict output schema; facets keys are exactly category, researchType, and status; the description names filters, totalCount, and facets. | AC-6 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t "LIB10-001 AC-6"` |

## READING LIST (canonical pattern first)

- `packages/platform/src/mcp/executor.ts` :1686-1695, 1451-1529, 417-437 — [PRIMARY PATTERN] the list_documents case to extend; the hybrid_search case's parameterized filter routing to mirror; the entry point that opens a fresh createSql per call and does no parse of its own
- `packages/platform/src/search/rrf.ts` :286-289, 364-365 — the parameterized null-guard predicate form `(${v}::text IS NULL OR col = ${v})` to reuse (with `::boolean` and COALESCE for isPublic); never sql.unsafe string building
- `packages/platform/src/tools/schemas/documents.ts` :73-82 — listDocumentsInputSchema / listDocumentsOutputSchema to extend; rows stay z.record, the new top-level fields are optional
- `packages/platform/src/tools/schemas/common.ts` :41-68 — where documentFiltersSchema and documentFacetsSchema are added, next to SearchResultItemSchema
- `packages/platform/tests/integration/rrf-search-documents.test.ts` :352-420, 770-845 — private-database lane setup (HOLO_DANGEROUS_ALLOW_PROD_DB set and restored, hermetic wipe, the documents INSERT shape) and the createMcpServer + InMemoryTransport SDK Client pattern

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/tools/schemas/common.ts (MODIFY)`
- `packages/platform/src/tools/schemas/documents.ts (MODIFY)`
- `packages/platform/src/tools/registry.ts (MODIFY - list_documents description only)`
- `packages/platform/src/mcp/executor.ts (MODIFY)`
- `packages/platform/src/search/document-facets.ts (NEW)`
- `packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts (NEW)`
- `.tmp/LIB10-001/** (NEW)`

**WRITE-PROHIBITED:**

- packages/platform/src/search/rrf.ts - LIB10-002
- packages/platform/src/tools/schemas/search.ts - LIB10-002
- packages/platform/src/mcp/gateway.ts - no gateway change; the SDK's Zod gate is the enforcement point
- packages/mcp/** - the stdio consumer must keep working unmodified
- packages/platform/src/cutover/** - the soak-fence probe must keep working unmodified
- packages/platform/tests/integration/mcp-production-tool-audit.test.ts and packages/platform/tests/integration/sprint29-soak-flip.test.ts - must stay green unmodified
- packages/web/** - the web tasks own them

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - AMENDED: documentFiltersSchema = z.object({ category: z.string().min(1).optional(), researchType: z.string().min(1).optional(), status: z.string().min(1).optional(), isPublic: z.boolean().optional() }).strict(), in packages/platform/src/tools/schemas/common.ts. This is the ONE nested filters object that both device tools use.
  - AMENDED: documentFacetsSchema = z.object({ category: z.array(z.string()), researchType: z.array(z.string()), status: z.array(z.string()) }), in common.ts. It carries value vocabularies only: no counts, no archive total, and no share-state array, because the Share group is a fixed Shared/Unshared pair.
  - list_documents input {limit?, cursor?, filters?: documentFiltersSchema}. The top-level object stays in strip mode.
  - AMENDED: list_documents output {documents, hasMore, nextCursor: null, totalCount?: z.number().int().nonnegative(), facets?: documentFacetsSchema}. Both additions are .optional() in the schema, and the executor always emits them. Rows gain category (string|null) and researchType (string|null). The emitted isPublic is COALESCE(is_public, false).
  - readDocumentFacets(sql), in packages/platform/src/search/document-facets.ts: DISTINCT non-null values per column over the WHOLE documents table (unfiltered), sorted with JS default sort so the order does not depend on database collation. LIB10-002 reuses it.
  - AMENDED: the registry description for list_documents names the four filters, totalCount, and facets. It is the LLM-facing contract for the browse_category and knowledge_base_stats chat aliases.
- consumes:
  - MCP SDK 1.30.0 McpServer input/output validation (node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js:166-206)
  - documents columns category / research_type / status / is_public, all nullable except status (packages/platform/src/db/schema/documents.ts:38-47)

**Boundary contracts:**

- Predicates are parameterized: category = $, research_type = $, status = $, COALESCE(is_public, false) = $. The emitted isPublic uses the same COALESCE expression, so no row can be emitted as private yet match isPublic:true, or the reverse.
- totalCount = count(*) under the identical WHERE. It is 0 for an unsatisfiable filter and never the page length.
- Unfiltered calls ({}, {limit}, {limit, cursor}) return the same ids in the same order as today, plus only the additive fields: ORDER BY created_at DESC, id DESC; default limit 50; cap 100; hasMore as today; nextCursor null. The soak-fence id-intersection oracle (packages/platform/src/cutover/soak-fence.ts:2189-2195) and plat-017's 19-document first contact keep passing unmodified.
- Strictness is nested only. {filters:{tag:'x'}} returns a CallToolResult with isError:true whose text contains `Unrecognized key: "tag" at filters`. That is the SDK's own plain-text message, NOT the gateway's JSON {code, message}, so do not assert a code. {filters:{isPublic:'true'}} returns isError:true. A top-level unknown key, such as `category` sent by the browse_category alias, is still stripped.
- Every new top-level output field is declared in listDocumentsOutputSchema in this same change, and each is .optional(). A required field would flip sprint29-soak-flip.test.ts:1404-1413 (shapeOnly schema_valid), and the SDK would turn any payload lacking it into an 'Output validation error' isError. The facets keys must equal the schema keys exactly: tools/list advertises additionalProperties:false, and spec-following clients reject extra keys.
- The lane drives list_documents through the real createMcpServer() via an MCP SDK Client, so the SDK's Zod gate is in the path. The executor has no parse of its own (executor.ts:417-437), so executor-direct calls may not stand in for any strictness leg.
- Private database holocron_test_s10_list only. HOLO_DANGEROUS_ALLOW_PROD_DB is set in-process and restored (LIB09-001 pattern); never holocron_nonprod.
- The page SELECT and count(*) share ONE predicate builder, so the page and the count can never be computed under different WHERE clauses; facets are read in one statement independent of the filters.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/promotion.consolidated.json
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md
- .spec/scenarios/UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query.scenario.md

**Interaction notes:**

- Gate steps 6, 7, and 10 read this tool directly, and LIB10-003 (surface contract), LIB10-004 (BFF), and every /library step consume it. The lane file holds three describes in this order: the facet spread world (AC-1 to AC-4), the default world re-seeded by the real CLI (AC-5), and the contract checks on that same world (AC-6). The spread describe TRUNCATEs first, and the default describe's --reset then replaces the spread, so each describe's beforeAll rebuilds its own world and any single `-t` selection is self-sufficient. Capture the pre-change default ids during RED and pin them as a constant. LIB10-002 imports readDocumentFacets and documentFiltersSchema from this task, so land their exports first.

**Pattern:** One predicate builder (parameterized null-guard fragments) feeds both the page SELECT and count(*) in the list_documents case; facets come from one DISTINCT statement over the whole table; schema declaration and emission land together.

**Pattern source:** `packages/platform/src/search/rrf.ts:286-289,364-365; packages/platform/src/mcp/executor.ts:1686-1695`

**Anti-pattern:** Filtering or counting in JS over an unfiltered page, totalCount = rows.length, facets derived from the returned rows, string-built SQL, or a strictness test that calls the executor directly.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **LIB10-001 lane (own file)**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` — exit 0; `Test Files  1 passed (1)`, 6 tests passed, 0 skipped
- **RED evidence**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` — run on the sprint-start SHA with only the lane file added: AC-1 to AC-4 and AC-6 fail (unfiltered 24-row pages, no totalCount, tag accepted); output saved to .tmp/LIB10-001/red/
- **Typecheck**: `pnpm typecheck` — exit 0
- **Lint**: `pnpm biome check packages/platform/src/tools/schemas/common.ts packages/platform/src/tools/schemas/documents.ts packages/platform/src/tools/registry.ts packages/platform/src/mcp/executor.ts packages/platform/src/search/document-facets.ts packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts` — exit 0
- **Package boundaries**: `pnpm fallow:boundaries` — exit 0
- **Scope**: `git diff --name-only main...HEAD` — only the write_allowed paths
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: The tool handler is a SQL case in the shared Postgres executor, and sprint 09's platform tool extension (LIB09-001) was mastra-owned. The contract carries the fusion amendments: the shared strict schema lives in common.ts, the facets shape is fixed, the output additions are optional, isPublic is COALESCEd, the registry description changes, and the lane runs through the SDK gateway.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: LIB10-002, LIB10-003, LIB10-004

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- human_test_hook: Gate steps 6, 7, and 10: curl list_documents with category deep-research prints `"totalCount":1`; with isPublic false it prints only `"totalCount":174`; the list lane prints `Test Files  1 passed (1)`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "facet_spread_world": {
   "description": "holocron_test_s10_list with migrations applied in beforeAll (applyMigrations) and TRUNCATE documents, passages, sources CASCADE on that database only. 22 rows L1-L22 are written by the lane's documents INSERT (the sprint-09 lane's column shape, rrf-search-documents.test.ts:392-414) with created_at pinned ascending by n. 2 rows S1-S2 are created through the real store_document tool over createMcpServer (category NULL, research_type NULL, status 'draft', is_public false), and S2 is then shared through the real share_document tool.",
   "seed_method": "migration_fixture",
   "records": [
    "category: L1-L7 'digest', L8-L14 'transcript', L15-L22 'research'; S1 and S2 NULL",
    "research_type: L n%3=1 'deep', n%3=2 'quick', n%3=0 'web'; S rows NULL (deep 8, quick 7, web 7)",
    "status: L n%4=1 'draft', n%4=3 'archived', otherwise 'published'; S rows 'draft' (published 11, draft 8, archived 5)",
    "is_public: L odd true, L even false, L22 written NULL (no product writer produces NULL; the column is nullable, documents.ts:47); S1 false; S2 true after share_document (COALESCE true 12, false 12)",
    "research + deep = {L16, L19, L22}; + published = {L16, L22}; + isPublic false = {L16, L22}; + isPublic true = 0 rows",
    "24 rows; facets category ['digest', 'research', 'transcript'], researchType ['deep', 'quick', 'web'], status ['archived', 'draft', 'published']"
   ]
  },
  "default_world_19": {
   "description": "The same private database re-seeded by the real seed CLI in default mode (`bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list and HOLO_BLOB_ROOT pointed at a lane-private temporary directory)",
   "seed_method": "cli",
   "records": [
    "report documents 19, document_assets 6",
    "17 distinct categories: research x2 (documents 1 and 18), general x2 (documents 6 and 19), and 15 single-row categories including deep-research (document 2)",
    "every row has status 'published', is_public true, research_type NULL"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the facet spread world WHEN list_documents is called through the SDK client with {limit:50} and one filter each: category digest, researchType deep, status archived THEN totalCount is 7, 8, and 5, and each page's ids and order equal the Postgres query under the same predicate",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts",
   "test_function": "LIB10-001 AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-1\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "filters are stripped by an undeclared or non-strict schema, so the predicate is absent and every call returns the unfiltered 24 rows",
      "totalCount is the page length or a hardcoded constant",
      "rows are filtered in JS after an unfiltered SELECT … LIMIT, so the page and count disagree with SQL"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_spread_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents {limit: 50, filters: {category: 'digest'}} through createMcpServer via the SDK Client",
        "call it with {limit: 50, filters: {researchType: 'deep'}} and with {limit: 50, filters: {status: 'archived'}}",
        "for each call run `SELECT id::text FROM documents WHERE <same predicate> ORDER BY created_at DESC, id DESC LIMIT 50` and `SELECT count(*)` under the same predicate"
       ]
      },
      "end_state": {
       "must_observe": [
        "category digest gives `totalCount: 7`, with ids L7 down to L1 in created_at DESC order",
        "researchType deep gives `totalCount: 8`",
        "status archived gives `totalCount: 5`, with ids exactly L19, L15, L11, L7, L3",
        "id and order mismatches against the SQL for all three calls: `0`"
       ],
       "must_not_observe": [
        "`totalCount: 24` or 24 rows for a filtered call (the unfiltered start signature)",
        "no totalCount key on the payload",
        "a row whose category is not digest under the digest filter"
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
   "description": "GIVEN the facet spread world WHEN list_documents is called with {filters:{isPublic:false}} and {filters:{isPublic:true}} THEN each returns 12 rows whose emitted isPublic matches the filter, the NULL row L22 counts as private, and the two sets partition all 24",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts",
   "test_function": "LIB10-001 AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-2\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the predicate is `is_public = $` without COALESCE, so L22 is absent from both sets and the union holds 23 ids",
      "the emitted isPublic stays raw is_public, so L22 emits null",
      "isPublic is stripped by the schema, so both calls return all 24 rows"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_spread_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents {limit: 50, filters: {isPublic: false}} through the SDK Client",
        "call list_documents {limit: 50, filters: {isPublic: true}}",
        "compare both id sets with `SELECT id::text FROM documents WHERE COALESCE(is_public, false) = $1`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the false call gives `totalCount: 12`; its ids include L22 (is_public written NULL) and S1, and every row carries `isPublic: false`",
        "the S1 row carries `category: null` and `researchType: null`",
        "the true call gives `totalCount: 12`; its ids include S2 (shared through share_document), and every row carries `isPublic: true`",
        "the two id sets are disjoint and their union holds `24` ids"
       ],
       "must_not_observe": [
        "a row with `isPublic: null` (the raw NULL leaking past COALESCE)",
        "L22 missing from the private set",
        "an empty private set"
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
   "description": "GIVEN the facet spread world WHEN list_documents is called with the four-filter combination, the same with isPublic true, and an unknown category value THEN the combination returns exactly [L22, L16] with totalCount 2, and both unsatisfiable calls return totalCount 0 without an error",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts",
   "test_function": "LIB10-001 AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-3\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "one predicate is omitted from the WHERE, so the combination returns 3 rows or more",
      "an unsatisfiable filter falls back to a static unfiltered page",
      "totalCount is hardcoded or computed without the WHERE"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_spread_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents {limit: 50, filters: {category: 'research', researchType: 'deep', status: 'published', isPublic: false}}",
        "call the same filters with isPublic: true",
        "call list_documents {limit: 50, filters: {category: 'no-such-category'}}"
       ]
      },
      "end_state": {
       "must_observe": [
        "the four-filter call gives `totalCount: 2` and ids exactly `[L22, L16]` (created_at DESC)",
        "the isPublic true variant gives `totalCount: 0` and `documents: []` without isError",
        "the unknown category gives `totalCount: 0` and `hasMore: false`"
       ],
       "must_not_observe": [
        "`totalCount: 3` (research + deep without the status predicate: L16, L19, L22)",
        "the 24-row unfiltered page for any of the three calls",
        "no totalCount key on an unsatisfiable answer"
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
   "description": "GIVEN the facet spread world WHEN list_documents is called through the SDK Client with {filters:{tag:'x'}}, {filters:{isPublic:'true'}}, and a top-level category THEN the first two return isError with the SDK text, and the top-level key is stripped so the call returns the unfiltered 24 rows",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts",
   "test_function": "LIB10-001 AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-4\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "documentFiltersSchema is not .strict(), so unknown nested keys are silently stripped and the filter is absent",
      "the lane calls executePostgresMcpTool directly, a static path with no parse, so nothing is ever refused",
      "the top-level input object is made strict, so the browse_category alias's category is rejected instead of stripped"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "facet_spread_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call list_documents {limit: 50, filters: {tag: 'x'}} through the SDK Client",
        "call list_documents {limit: 50, filters: {isPublic: 'true'}}",
        "call list_documents {limit: 50, category: 'digest'} (top-level key, the browse_category shape)"
       ]
      },
      "end_state": {
       "must_observe": [
        "the tag call returns `isError: true`, and its text contains `Unrecognized key: \"tag\" at filters`",
        "the string isPublic call returns `isError: true`, and its text contains `at filters.isPublic`",
        "the top-level call succeeds with `24` rows and `totalCount: 24`"
       ],
       "must_not_observe": [
        "a successful 24-row answer for {filters: {tag: 'x'}} (the silent-strip start signature)",
        "a JSON `code` field asserted for the Zod failure",
        "no isError on the string isPublic"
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
   "description": "GIVEN the default world re-seeded by the real seed CLI WHEN list_documents is called with {} and {limit:1} THEN {} returns the 19 ids in the pinned sprint-start order with totalCount 19 and nextCursor null, and {limit:1} returns 1 row with hasMore true and totalCount 19",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts",
   "test_function": "LIB10-001 AC-5",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-5\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the unfiltered ORDER BY, default limit 50, or cap 100 changes, so ids or order differ from the pinned capture",
      "facets are derived from the returned page instead of the whole table, so the limit-1 call reports 1 category",
      "totalCount is hardcoded or equals the page length"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_world_19",
      "action": {
       "actor": "api_client",
       "steps": [
        "run `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` against holocron_test_s10_list",
        "call list_documents {} through the SDK Client",
        "call list_documents {limit: 1}"
       ]
      },
      "end_state": {
       "must_observe": [
        "the {} call gives `19` rows, `hasMore: false`, `nextCursor: null`, and `totalCount: 19`",
        "the 19 ids in order equal the constant the test pins from the same call at the sprint-start SHA (evidence `.tmp/LIB10-001/red/default-ids.json`)",
        "`facets.category` holds `17` values including `deep-research`, `facets.researchType` is `[]`, and `facets.status` is `['published']`",
        "the limit-1 call gives `1` row, `hasMore: true`, `totalCount: 19`, and still `17` facet categories"
       ],
       "must_not_observe": [
        "a nextCursor string (a fabricated cursor)",
        "`totalCount: 1` on the limit-1 call (the page length leaking into the count)",
        "an empty documents array"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-6",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the default world after AC-5 WHEN tools/list runs through the SDK Client, four live payloads are parsed with getTool('list_documents').outputSchema.strict(), and the sprint29 shapeOnly payload is parsed THEN all parse, facets keys are exactly category, researchType, and status, and the description names filters, totalCount, and facets",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts",
   "test_function": "LIB10-001 AC-6",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-6\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18, private database holocron_test_s10_list) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) + the real seed CLI for the default world",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a new output field is emitted but not declared, so the strict parse fails and a tools/list-validating client rejects the payload",
      "totalCount or facets are declared required, so the shapeOnly payload stops parsing",
      "the registry description is unchanged, so the chat aliases never learn the filters"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_world_19",
      "action": {
       "actor": "api_client",
       "steps": [
        "call tools/list through the SDK Client and read the list_documents entry",
        "call list_documents {}, {limit: 1}, {filters: {category: 'deep-research'}}, and {filters: {isPublic: false}}, and parse each structuredContent with getTool('list_documents').outputSchema.strict()",
        "parse `{documents: [], hasMore: false, nextCursor: null}` with the same output schema"
       ]
      },
      "end_state": {
       "must_observe": [
        "strict-parse failures across the `4` live payloads: `0`",
        "`Object.keys(facets).sort()` equals `['category', 'researchType', 'status']` on every payload",
        "the deep-research call gives `totalCount: 1` with document 2, and the isPublic false call gives `totalCount: 0`",
        "the list_documents description contains `filters`, `totalCount`, and `facets`, and its advertised filters schema has `additionalProperties: false`",
        "the shapeOnly payload `{documents: [], hasMore: false, nextCursor: null}` parses with `success: true`"
       ],
       "must_not_observe": [
        "an undeclared key such as `total`, or an `isPublic` array inside facets",
        "the old description `List documents with pagination`",
        "no facets key on a live payload"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Category digest, researchType deep, and status archived return totalCount 7, 8, and 5, with page ids and order equal to the Postgres query under the same predicate.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-1\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "isPublic false and isPublic true each return 12 rows that partition all 24; L22 (NULL) and S1 are private, and every emitted isPublic matches the filter.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-2\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The four-filter combination returns exactly [L22, L16] with totalCount 2, and both unsatisfiable calls return totalCount 0 without isError.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-3\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "{filters:{tag:'x'}} and {filters:{isPublic:'true'}} return isError with the SDK text, and a top-level category is stripped (24 rows).",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-4\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "On the real default world, {} returns the pinned 19 ids with totalCount 19 and nextCursor null, and {limit:1} returns hasMore true with totalCount 19.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-5\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Four live payloads and the shapeOnly payload parse under the strict output schema; facets keys are exactly category, researchType, and status; the description names filters, totalCount, and facets.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_list ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts -t \"LIB10-001 AC-6\"",
   "maps_to_ac": "AC-6"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-001",
  "commit_sha": "f7613d273d92b67b9e5a6ccaacbdaf231562db4c",
  "done": "Landed at f7613d273 (merged to main as 91053316d): strict nested documentFiltersSchema and documentFacetsSchema at packages/platform/src/tools/schemas/common.ts:79 and :95, filters on listDocumentsInputSchema plus optional totalCount/facets on listDocumentsOutputSchema at packages/platform/src/tools/schemas/documents.ts:83 and :100, readDocumentFacets(sql) at packages/platform/src/search/document-facets.ts:19, the list_documents executor case at packages/platform/src/mcp/executor.ts:1688 building ONE null-guard predicate fragment shared by the page SELECT and count(*) with COALESCE(is_public,false) and per-row category/researchType, the registry description naming filters/totalCount/facets at packages/platform/src/tools/registry.ts:215, and the 6-AC integration lane packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts driving every leg through createMcpServer() + MCP SDK Client over InMemoryTransport against holocron_test_s10_list with RED evidence at .tmp/LIB10-001/cycle-1/red/ and GREEN at .tmp/LIB10-001/cycle-1/green/.",
  "deviations": [
    "The lane creates holocron_test_s10_list itself (CREATE DATABASE via the postgres admin DB, then applyMigrations in beforeAll at packages/platform/tests/integration/sprint-10/list-documents-filters.test.ts:141) because the task file assumed the database existed and the fresh worktree started without it.",
    "AC-6's describe is nested inside the default-world describe rather than being a third sibling, so a lone '-t AC-6' run still executes the seed-CLI beforeAll — the only reading of 'three describes' plus 'any single -t selection is self-sufficient' that holds for AC-6.",
    "Facets are read as three DISTINCT branches joined by UNION ALL in one statement (packages/platform/src/search/document-facets.ts:20-26) rather than one DISTINCT keyword, which satisfies 'one statement independent of the filters'."
  ],
  "concerns": [
    "Unfiltered calls now always carry four tautology null-guard predicates (packages/platform/src/mcp/executor.ts:1707-1712) instead of a bare scan — results are byte-identical (pinned-ids test proves it) but a future planner-sensitive scale-up may want conditional predicate composition.",
    "store_document enqueues real document-embedding-backfill queue jobs for S1/S2 that stay pending in holocron_test_s10_list's queue_jobs — harmless for list_documents but the lane database carries unconsumed jobs.",
    "The web BFF parseDeviceList (packages/web/server/device/mcp.ts:210) currently ignores totalCount/facets, so LIB10-003/LIB10-004 must wire them before any UI gate leans on them.",
    "biome's combined multi-file 'check <6 files>' invocation intermittently dies with 'Linter process terminated abnormally (possibly out of memory)' while per-file runs always pass — worth watching if CI flakes."
  ],
  "findings": [
    "pnpm fallow:boundaries fails pre-existing on main (identical output with LIB10-001 absent): drizzle-kit at packages/platform/package.json:29 and eventsource at root package.json:75 are flagged as test-only production dependencies, and the sprint's orchestrator verification protocol lists fallow exit 0 as a gate.",
    "The MCP SDK (1.30.0 server/mcp.js) wraps input-validation failures as a plain-text isError CallToolResult and never the gateway's JSON {code,message} — the task's boundary contract was right, and future strictness legs must assert text only, never a code field.",
    "The COALESCE fixed a latent failure the plan did not know about: the web BFF mapDeviceRow (packages/web/server/device/mcp.ts:189) hard-requires typeof isPublic === 'boolean', so any pre-change NULL is_public row would have failed the entire document-list parse client-side.",
    "The default-world seed ids are fixed literal uuids 00000000-0000-4000-8000-b00000000013..0001 in descending order, now pinned in the lane — any future seed renumbering breaks the pin loudly, which is the intended tripwire.",
    "Fresh kb worktrees lack placed .tmp artifacts: packages/mobile/tests/components/improvements/preview-thumbnail.test.ts:21 fails on the missing placed fixture .tmp/S-UPLOAD-01/test-fixture.jpg until it is copied or regenerated, so unit-lane health reads false in a new worktree."
  ],
  "scope_impact": [
    {
      "target": "ROADMAP",
      "found": "The sprint-10 orchestrator gate 'pnpm fallow:boundaries — exit 0' fails on main before any sprint-10 task runs, from drizzle-kit (packages/platform/package.json:29) and eventsource (root package.json:75) being test-only production deps.",
      "change": "Add a small FIX task (or pre-sprint chore) that moves those two to devDependencies or adds a fallow allowlist entry, so closeout's boundary gate can pass without every task reporting it as a pre-existing blocker."
    }
  ],
  "feedback": [
    "The FIXTURES section should say the lane must CREATE holocron_test_s10_list when missing rather than assuming it exists, since fresh worktrees start with no such database.",
    "'Three describes in this order' plus 'any single -t selection is self-sufficient' is ambiguous for AC-6 — state explicitly that the contract describe nests inside (or re-seeds with) the default-world describe.",
    "The verify commands were exactly right as written, including the warning that inline env on pnpm exec is unreliable and ./node_modules/.bin/vitest is the reliable form — keep both conventions in future task files."
  ]
}
```
