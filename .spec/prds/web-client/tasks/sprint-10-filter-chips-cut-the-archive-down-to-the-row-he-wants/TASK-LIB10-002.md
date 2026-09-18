# LIB10-002 — Device hybrid_search scope:'documents' applies researchType and isPublic, refuses unknown filter keys, pre-filters both candidate legs, keeps totalResults as the returned-row count, and carries the facets

> Sprint: [`sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants`](./SPRINT.md) · Sequence: 10 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 29aa043315b54db0891171c7241100549f5726d7
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-17) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

Close the live silent strip and the recall hole on the document-scoped search. First, point hybridSearchFiltersSchema at documentFiltersSchema, and widen RrfDocumentFilters and the executor's filter cast (executor.ts:1471-1474) to all four keys. Second, when any filter entry is present, build the MATERIALIZED filtered-passages CTE and feed both legs from it. Add `d.research_type = $` and `COALESCE(d.is_public, false) = $` beside the existing predicates, and emit COALESCE(d.is_public, false). Keep one statement and k=60, and keep the unfiltered statement byte-identical. Do NOT change totalResults = results.length. Third, attach facets from readDocumentFacets to every scope:'documents' answer, including the empty-query early return, and declare facets .optional() in hybridSearchOutputSchema. PROOF: a new PLATFORM_IT=1 lane, packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts, on holocron_test_s10_hybrid. It self-seeds through the real writeDocumentCorpus and the real fleet embedding pass (LIB09-001 pattern). Build the starvation corpus so it does not depend on ranking. (1) The filtered cell's documents share NO word with the lane query, so the FTS leg cannot reach them, and they are off-topic. (2) At least 51 out-of-cell documents (more than candidateLimit's floor of max(limit*5, 50)) each contain the query term verbatim and are on-topic. (3) RED today means the cell query returns 0 rows: with the filter applied only after fusion, both global top-50 candidate lists hold only out-of-cell passages. GREEN means every cell document with an embedded passage is returned. Drive every leg through createMcpServer() via an SDK Client. For each single filter and for the four-filter combination, assert: every satisfying document with an embedded passage is returned when the cell is at most limit; no row violates a predicate; isPublic:false returns only private rows (including a NULL is_public document); totalResults equals results.length; facets equal direct DISTINCT queries; scope omitted returns byte-equal output before and after the change, with no facets; an unknown key and a string isPublic are rejected with the SDK text; the stdio shape {query, limit, category} succeeds; and getTool('hybrid_search').outputSchema.strict() parses every live structuredContent. Then run sprint 09's rrf-search-documents.test.ts, unmodified, in its own invocation on the same database. Record RED and GREEN under .tmp/LIB10-002/.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Pre-filter both candidate legs from one MATERIALIZED filtered-passages CTE whenever any filter entry is present, and leave the unfiltered statement and rrfHybridSearch byte-identical.
- MUST: Before review, run sprint 09's packages/platform/tests/integration/rrf-search-documents.test.ts unmodified in its own invocation on holocron_test_s10_hybrid (gate step 12); a failure there means this change is wrong, not that lane.
- NEVER: Never use synthetic vectors or a mocked embedder: the lane fails closed with RoleUnavailableError when the fleet is down.
- STRICTLY: totalResults stays results.length on both scopes, and facets ride only scope:'documents' answers, including the empty one.

## SPECIFICATION

**Objective:** Close the live silent strip (researchType and isPublic ignored) and the recall hole (predicates applied after the candidate cut) on the document-scoped hybrid search, and carry the archive facets on its answer, without changing unfiltered or scope-omitted callers.

**Success state:** Through the real MCP server with real embeddings, a narrow filtered cell that loses every global candidate race is returned whole (also with the HNSW index forced), researchType and isPublic filter for real with COALESCE semantics, unknown nested keys are refused with the SDK text, unfiltered and scope-omitted answers match the sprint-start capture, and every documents answer carries facets with totalResults equal to its row count.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **starvation_world** (public_api): holocron_test_s10_hybrid with migrations applied in beforeAll and TRUNCATE documents, passages, sources CASCADE on that database only. 64 documents rows are written by the lane's documents INSERT (the sprint-09 lane's column shape) with pinned created_at; each one is chunked through the REAL writeDocumentCorpus (the production ingest entrypoint, ingest-document.ts:55) and embedded through the REAL fleet embedding pass (embedRun + embedVerify, FLEET_URL http://127.0.0.1:4545; 1024-dim, nullEmbeddingCount 0).
  - O1-O55: category 'research', research_type 'deep', status 'published'; each body is a distinct short note about request latency that contains the word `latency`; is_public true for odd n (28) and false for even n (27)
  - C1-C5, the filtered cell: category 'digest', research_type 'quick', status 'archived'; off-topic bodies about sourdough baking that contain no `latenc` substring; is_public false for C1-C4, written NULL for C5
  - X1-X4: category 'transcript', research_type 'web', status 'draft', is_public true; bodies contain `latency`
  - one passage per document: 55 O passages (more than the candidateLimit floor of 50 at limit 10) and 5 cell passages
  - COALESCE(is_public, false): public 32, private 32; facets category ['digest', 'research', 'transcript'], researchType ['deep', 'quick', 'web'], status ['archived', 'draft', 'published']
  - before this task lands, the cell call returns fewer than 5 rows (measured 0 in RED), because the post-filter design fills both top-50 candidate lists with O passages

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A narrow filtered cell is returned whole

**GIVEN** the starvation world  
**WHEN** hybrid_search is called through the SDK client with {query:'latency', limit:10, scope:'documents', filters:{category: 'digest', researchType: 'quick', status: 'archived'}}  
**THEN** exactly the 5 cell documents C1-C5 come back, totalResults is 5, and none violates a predicate

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` |
| Test function | `LIB10-002 AC-1` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)
- **negative control** — would fail if:
  - the predicates stay after the LIMIT candidateLimit legs (the post-filter design), so the cell is absent: 0 rows, measured before the change
  - the vector leg is dropped or stubbed; the off-topic cell is unreachable by FTS, so the cell is absent
  - a filter key is stripped, so O or X rows appear in the answer
- **evidence**: api_response (capture required: True)
- **case 1** — start `starvation_world` · actor: api_client
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived'}} through createMcpServer via the SDK Client
  - step: read documentId, category, researchType, and status on every returned row
  - must_observe: the documentId set equals `{C1, C2, C3, C4, C5}`
  - must_observe: `totalResults: 5` and `results.length === 5`
  - must_observe: rows violating category `digest`, researchType `quick`, or status `archived`: `0`
  - must_not_observe: 0 rows (the post-filter start signature)
  - must_not_observe: any O or X document in the answer
  - must_not_observe: fewer than 5 cell rows

</details>

### AC-2 — Recall holds when the planner is pushed onto the HNSW index

**GIVEN** the starvation world with `ALTER DATABASE holocron_test_s10_hybrid SET enable_seqscan = off` applied just before the calls  
**WHEN** the AC-1 cell call and the cell call with isPublic false run  
**THEN** both still return all 5 cell documents, and the setting is back to on afterwards

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` |
| Test function | `LIB10-002 AC-2` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)
- **negative control** — would fail if:
  - the filtered vector leg is a plain WHERE beside ORDER BY embedding <=> … LIMIT (not MATERIALIZED), so the planner uses passages_embedding_hnsw, keeps only ef_search 40 global candidates, and the cell is absent
  - the leg never resets the database setting, so later lanes run with enable_seqscan left off
- **evidence**: db_query (capture required: True)
- **case 1** — start `starvation_world` · actor: api_client
  - step: run `ALTER DATABASE holocron_test_s10_hybrid SET enable_seqscan = off`, then `SHOW enable_seqscan` on a fresh connection
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived'}} through the SDK Client
  - step: call it again with filters {category: 'digest', researchType: 'quick', status: 'archived', isPublic: false}
  - step: run `ALTER DATABASE holocron_test_s10_hybrid RESET enable_seqscan` in finally, then `SHOW enable_seqscan` on a fresh connection
  - must_observe: `SHOW enable_seqscan` reads `off` during the leg
  - must_observe: the cell call still returns `5` rows, ids `{C1, C2, C3, C4, C5}`
  - must_observe: the isPublic false cell call returns `5` rows including C5
  - must_observe: `SHOW enable_seqscan` reads `on` after the reset
  - must_not_observe: 0 rows under the forced index plan
  - must_not_observe: `enable_seqscan` still `off` after the reset
  - must_not_observe: fewer than 5 rows

</details>

### AC-3 — researchType and isPublic are real predicates, and the emitted share state is COALESCEd

**GIVEN** the starvation world  
**WHEN** hybrid_search runs with researchType web, with isPublic false at limit 20, and with the cell filters plus isPublic false and true  
**THEN** web returns exactly X1-X4, isPublic false returns 20 private rows, the cell plus false returns 5 rows with C5 private, and the cell plus true returns 0 rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` |
| Test function | `LIB10-002 AC-3` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)
- **negative control** — would fail if:
  - researchType or isPublic is omitted from hybridSearchFiltersSchema, so both are stripped and the answers stay unfiltered (the live sprint-09 defect)
  - isPublic false is dropped by the executor's non-empty sieve
  - the emitted isPublic stays raw d.is_public, so the C5 row omits the field
- **evidence**: api_response (capture required: True)
- **case 1** — start `starvation_world` · actor: api_client
  - step: call hybrid_search {query: 'latency', limit: 20, scope: 'documents', filters: {researchType: 'web'}}
  - step: call hybrid_search {query: 'latency', limit: 20, scope: 'documents', filters: {isPublic: false}} and check every id against `SELECT id::text FROM documents WHERE NOT COALESCE(is_public, false)`
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived', isPublic: false}}
  - step: call the same cell filters with isPublic: true
  - must_observe: the web call returns `4` rows, ids exactly `{X1, X2, X3, X4}`
  - must_observe: the isPublic false call returns `20` rows, every id inside the 32-id private set and every row `isPublic: false`
  - must_observe: the cell plus false call returns `5` rows, and the C5 row carries `isPublic: false`
  - must_observe: the cell plus true call returns `0` rows with `totalResults: 0` and no error
  - must_not_observe: an O row with `isPublic: true` under the false filter
  - must_not_observe: 20 rows for the web filter (researchType silently stripped)
  - must_not_observe: a row whose isPublic is missing or null (none may omit it)

</details>

### AC-4 — Unfiltered and scope-omitted answers are unchanged

**GIVEN** the starvation world  
**WHEN** hybrid_search runs unfiltered in documents scope, with filters {}, with scope omitted, in the stdio shape, and with filters but no scope  
**THEN** the documents and scope-omitted answers equal the sprint-start capture, the scope-omitted rows keep four fields and no facets, and filters without scope still reject

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` |
| Test function | `LIB10-002 AC-4` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)
- **negative control** — would fail if:
  - the MATERIALIZED CTE is also applied with no filters, which changes candidates or scores (ids or scores differ from the capture)
  - facets are emitted on scope-omitted answers, breaking the audit's four-field shape
  - the filters-without-scope rejection is removed
- **evidence**: api_response (capture required: True)
- **case 1** — start `starvation_world` · actor: api_client
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents'} and the same with filters: {}
  - step: call hybrid_search {query: 'latency', limit: 10} (scope omitted) and {query: 'latency', limit: 10, category: 'digest'} (the stdio shape)
  - step: call hybrid_search {query: 'latency', filters: {category: 'digest'}} with no scope
  - step: compare the documents-scope and scope-omitted ids and scores with the constants the test pins from the same calls at the sprint-start SHA, recorded with the fleet embed model id (evidence `.tmp/LIB10-002/red/unfiltered-capture.json`)
  - must_observe: documents-scope and scope-omitted ids and scores equal the pinned capture (mismatch count `0`, same embed model id)
  - must_observe: `filters: {}` returns the same ids and scores as filters absent
  - must_observe: scope-omitted rows carry exactly the keys `_id, content, score, title`, and the answer has no `facets` key
  - must_observe: the stdio-shape answer deep-equals the `{query, limit}` answer (toEqual mismatch count `0`)
  - must_observe: filters without scope return `isError: true`, with `filters require scope "documents"` in the decoded message
  - must_not_observe: a `facets` key on a scope-omitted answer
  - must_not_observe: 0 results for the unfiltered query
  - must_not_observe: an id order that differs from the capture

</details>

### AC-5 — Unknown nested keys and a string isPublic are refused through the SDK gate

**GIVEN** the starvation world  
**WHEN** hybrid_search is called through the SDK Client with {filters:{shareState:'shared'}}, {filters:{isPublic:'true'}}, and a top-level category beside documents scope  
**THEN** the first two return isError with the SDK text, and the top-level category is stripped so the call returns 10 rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` |
| Test function | `LIB10-002 AC-5` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)
- **negative control** — would fail if:
  - hybridSearchFiltersSchema stays non-strict, so unknown keys are stripped and the filter is absent
  - the lane calls the executor directly, a static path with no parse, so nothing is refused
- **evidence**: api_response (capture required: True)
- **case 1** — start `starvation_world` · actor: api_client
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {shareState: 'shared'}} through the SDK Client
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {isPublic: 'true'}}
  - step: call hybrid_search {query: 'latency', limit: 10, scope: 'documents', category: 'digest'}
  - must_observe: the shareState call returns `isError: true`, and its text contains `Unrecognized key: "shareState" at filters`
  - must_observe: the string isPublic call returns `isError: true`, and its text contains `at filters.isPublic`
  - must_observe: the top-level category call succeeds with `10` rows
  - must_not_observe: a 10-row success for {filters: {shareState: 'shared'}} (the silent-strip start signature)
  - must_not_observe: a JSON `code` field asserted for the Zod failure
  - must_not_observe: no isError on the string isPublic

</details>

### AC-6 — Every documents answer carries facets and an honest totalResults under the strict declared contract

**GIVEN** the starvation world  
**WHEN** the whitespace query, the cell call, the cell plus isPublic true call, and the unfiltered documents call run, and each structuredContent is parsed with getTool('hybrid_search').outputSchema.strict()  
**THEN** all four carry the whole-archive facets, totalResults equals results.length on each, and all parse

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` |
| Test function | `LIB10-002 AC-6` |
| Tier | `integration` |
| Verification service | real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport) |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-6"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)
- **negative control** — would fail if:
  - facets are attached only to non-empty answers, so the whitespace early return omits them
  - totalResults is redefined as a fused or archive-wide count
  - facets are derived from the returned rows, so the 5-row cell answer reports only `digest`
- **evidence**: api_response (capture required: True)
- **case 1** — start `starvation_world` · actor: api_client
  - step: call hybrid_search {query: '   ', scope: 'documents'}
  - step: call the cell {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived'}}, the same with isPublic: true, and {query: 'latency', limit: 10, scope: 'documents'}
  - step: compare each facets block with `SELECT DISTINCT` per column (non-null, JS-sorted) and parse each structuredContent with the strict output schema
  - must_observe: every answer carries `facets` equal to `{category: ['digest','research','transcript'], researchType: ['deep','quick','web'], status: ['archived','draft','published']}`
  - must_observe: the whitespace query returns `results: []` and `totalResults: 0` with the same facets
  - must_observe: the cell answer reports all `3` facet categories, not only digest
  - must_observe: `totalResults === results.length` on all `4` answers, and strict-parse failures: `0`
  - must_not_observe: a documents answer without facets (none may omit it)
  - must_not_observe: `totalResults: 64` or any archive-wide count
  - must_not_observe: facets carrying an `isPublic` array or a `total` key

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The cell call returns exactly C1-C5 with totalResults 5 and 0 predicate violations; before the change it returns fewer than 5 rows. | AC-1 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-1"` |
| TC-2 | With enable_seqscan off, both cell calls still return 5 rows, and SHOW enable_seqscan reads on after the reset. | AC-2 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-2"` |
| TC-3 | researchType web returns exactly X1-X4; isPublic false returns 20 private rows; the cell plus false returns 5 rows with C5 private; the cell plus true returns 0 rows without error. | AC-3 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-3"` |
| TC-4 | Unfiltered documents-scope and scope-omitted ids and scores equal the pinned sprint-start capture, scope-omitted answers carry no facets, and filters without scope still reject. | AC-4 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-4"` |
| TC-5 | {filters:{shareState:'shared'}} and {filters:{isPublic:'true'}} return isError with the SDK text, and a top-level category is stripped (10 rows). | AC-5 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-5"` |
| TC-6 | The whitespace, cell, empty-cell, and unfiltered documents answers all carry the whole-archive facets, have totalResults equal to results.length, and parse strictly. | AC-6 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t "LIB10-002 AC-6"` |

## READING LIST (canonical pattern first)

- `packages/platform/src/search/rrf.ts` :229-397 — [PRIMARY PATTERN] rrfHybridDocumentSearch: the single-CTE fusion to extend with a MATERIALIZED filtered-passages CTE (filtered path only) and the COALESCEd isPublic column; RrfDocumentFilters at 56-59
- `packages/platform/src/mcp/executor.ts` :1451-1529, 429-434 — the hybrid_search case (filter sieve, the cast to widen, row mapping, where facets attach) and the per-call createSql the enable_seqscan leg relies on
- `packages/platform/src/tools/schemas/search.ts` :33-51 — hybridSearchFiltersSchema to point at documentFiltersSchema, and hybridSearchOutputSchema to gain optional facets
- `packages/platform/tests/integration/rrf-search-documents.test.ts` :352-440, 585-638, 770-845 — the hermetic private seed (documents INSERT, writeDocumentCorpus, the fleet pass), the AC-3 filter legs that must keep passing unmodified, and the SDK Client pattern
- `.spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md` :gate steps 8, 9, 11, 12, 33 — the literal device answers (7 rows, the SDK error text) and the sprint-09 regressions this change must keep green

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/tools/schemas/search.ts (MODIFY)`
- `packages/platform/src/search/rrf.ts (MODIFY - rrfHybridDocumentSearch and RrfDocumentFilters only)`
- `packages/platform/src/mcp/executor.ts (MODIFY - the hybrid_search case only)`
- `packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts (NEW)`
- `.tmp/LIB10-002/** (NEW)`

**WRITE-PROHIBITED:**

- packages/platform/tests/integration/rrf-search-documents.test.ts - sprint 09's lane must pass UNMODIFIED; its filter legs (fill the page, every row satisfies the filter, {} equals absent) all hold under the new design, so a failure means the change is wrong
- packages/platform/src/tools/schemas/common.ts and packages/platform/src/search/document-facets.ts - LIB10-001 owns them; import only
- packages/platform/src/mission/**, packages/platform/src/etl/**, packages/platform/src/fulcrum/** - rrfHybridSearch consumers stay untouched
- packages/mcp/** - the stdio consumer is unchanged
- packages/web/** - the web tasks own them

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-04
- provides:
  - hybridSearchFiltersSchema = documentFiltersSchema, the strict four-key object from common.ts. hybridSearchInputSchema's top level stays in strip mode.
  - rrfHybridDocumentSearch, when any filter is present: one MATERIALIZED CTE of passages INNER JOINed to documents (d.id::text = p.document_id) under the four predicates feeds BOTH the vector leg and the FTS leg. That gives exact distances over the filtered subset, keeps k=60 fusion, and stays one SQL statement. With no filter entries (absent or {}), the statement is byte-identical to today.
  - AMENDED: totalResults keeps its current meaning on both scopes: the number of rows in this response.
  - AMENDED: the documents-scope output gains facets (readDocumentFacets), declared .optional() in hybridSearchOutputSchema and emitted on every scope:'documents' answer, including an empty one. Scope omitted or 'sources' emits exactly the four-field rows and no facets.
  - AMENDED: the emitted isPublic is COALESCE(d.is_public, false), the same expression the predicate uses.
- consumes:
  - LIB10-001: documentFiltersSchema, documentFacetsSchema, readDocumentFacets
  - the local inference fleet, LiteLLM 127.0.0.1:4545 (query embedding)

**Boundary contracts:**

- Filter isolation: with filters present, the answer depends only on documents that satisfy them. Every satisfying document with an embedded passage is a candidate whenever the filtered passage count is at most candidateLimit (recall 1). Measured today: under the post-filter design, whether a narrow cell's documents appear depends on out-of-cell documents holding the global top-candidateLimit.
- No HNSW index scan that is post-filtered below k rows may stand in for the filtered vector leg (passages_embedding_hnsw exists). Make that leg concrete: run the recall leg a second time with `ALTER DATABASE holocron_test_s10_hybrid SET enable_seqscan = off`, applied before any executor pool connects and reset in afterAll. Recall must still be 1, so any plan that could use passages_embedding_hnsw does, and a filter applied after an index scan (hnsw.ef_search default 40, fewer than candidateLimit 50) starves the cell and fails. Leave a `ponytail:` comment naming the ceiling: an exact scan over the filtered subset, to be upgraded to hnsw.iterative_scan if filtered subsets outgrow roughly 50k passages.
- rrfHybridSearch (sources) stays byte-identical. The executor's scope-omitted path, holo CLI (packages/platform/src/cli/holo.ts:6375,6532), packages/platform/src/etl/vectors.ts:361, and packages/platform/src/mission/runtime.ts:469,908 (Fulcrum retrieve) all call it.
- The executor's non-empty sieve keeps isPublic:false, because String(false) is non-empty (executor.ts:1463-1465). Filters without scope:'documents' still reject with 'filters require scope "documents"'.
- An unknown nested key returns isError:true with `Unrecognized key: "<key>" at filters` (the SDK text). The packages/mcp stdio shape {query, limit, category} still succeeds with the four-field rows.
- Sprint 09's per-search /mcp POST window (calibrated at 8, cap 12) is unchanged, because facets ride the same tools/call.
- Private database holocron_test_s10_hybrid, with the real writeDocumentCorpus and the real fleet. Fail closed with RoleUnavailableError when the fleet is down; never use synthetic vectors.
- executePostgresMcpTool opens a fresh createSql per call (executor.ts:429-434), so a database-level enable_seqscan change set just before a call reaches that call's session; the leg sets it in a try block and resets it in finally and again in afterAll.

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/promotion.consolidated.json
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md
- .spec/scenarios/UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query.scenario.md

**Interaction notes:**

- Gate steps 8, 9, 11, and 12 read this tool directly; gate steps 18, 19, 23, 26, 27, 33, and 34 read it through the BFF and /library. The lane seeds once per run in beforeAll (TRUNCATE, then documents rows, writeDocumentCorpus, and embedRun/embedVerify, which fail closed on any null or wrong-dimension embedding), so any single `-t` selection is self-sufficient. AC-2 must reset enable_seqscan in finally even when its assertions fail. During RED, run the lane on the sprint-start SHA to record the cell call's row count (fewer than 5) and to pin the unfiltered capture constants with the embed model id. After GREEN, run gate step 12 (sprint 09's lane, unmodified) on the same database in its own invocation; it wipes and re-seeds its own corpus, and this lane re-seeds on its next run.

**Pattern:** Two SQL templates in rrfHybridDocumentSearch: the unfiltered one byte-identical to today, and a filtered one whose MATERIALIZED CTE of passages joined to documents under the null-guarded predicates feeds both RRF legs; the executor attaches readDocumentFacets to every documents-scope answer.

**Pattern source:** `packages/platform/src/search/rrf.ts:292-368; packages/platform/src/mcp/executor.ts:1476-1511`

**Anti-pattern:** Filtering after fusion or after the candidate LIMIT, relying on the HNSW index under a WHERE, redefining totalResults, deriving facets from returned rows, or asserting strictness through a direct executor call.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **LIB10-002 lane (own file)**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` — exit 0; `Test Files  1 passed (1)`, 6 tests passed, 0 skipped
- **RED evidence**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` — run on the sprint-start SHA with only the lane file added: AC-1, AC-2, AC-3, AC-5, and AC-6 fail (cell starved, researchType and isPublic ignored, shareState accepted, no facets); output saved to .tmp/LIB10-002/red/
- **Typecheck**: `pnpm typecheck` — exit 0
- **Lint**: `pnpm biome check packages/platform/src/tools/schemas/search.ts packages/platform/src/search/rrf.ts packages/platform/src/mcp/executor.ts packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts` — exit 0
- **Package boundaries**: `pnpm fallow:boundaries` — exit 0
- **Scope**: `git diff --name-only main...HEAD` — only the write_allowed paths
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: An RRF SQL change in the platform search layer, following sprint 09's rrfHybridDocumentSearch (LIB09-001, mastra). The contract carries the fusion rulings: totalResults keeps its meaning, facets are optional and ride every documents-scope answer, isPublic is COALESCEd, the sprint-09 lane stays unmodified, the lane runs through the SDK gateway, the starvation corpus does not depend on fine ranking, and the HNSW leg is made concrete with enable_seqscan=off.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: LIB10-001 · blocks: LIB10-003, LIB10-004

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- human_test_hook: Gate steps 8, 9, 11, and 12: curl hybrid_search with four filters prints only `"totalResults":7`; an unknown filter key prints `"isError":true` and `Unrecognized key: \"shareState\" at filters`; the new lane and sprint 09's lane each print `Test Files  1 passed (1)`.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB10-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "starvation_world": {
   "description": "holocron_test_s10_hybrid with migrations applied in beforeAll and TRUNCATE documents, passages, sources CASCADE on that database only. 64 documents rows are written by the lane's documents INSERT (the sprint-09 lane's column shape) with pinned created_at; each one is chunked through the REAL writeDocumentCorpus (the production ingest entrypoint, ingest-document.ts:55) and embedded through the REAL fleet embedding pass (embedRun + embedVerify, FLEET_URL http://127.0.0.1:4545; 1024-dim, nullEmbeddingCount 0).",
   "seed_method": "public_api",
   "records": [
    "O1-O55: category 'research', research_type 'deep', status 'published'; each body is a distinct short note about request latency that contains the word `latency`; is_public true for odd n (28) and false for even n (27)",
    "C1-C5, the filtered cell: category 'digest', research_type 'quick', status 'archived'; off-topic bodies about sourdough baking that contain no `latenc` substring; is_public false for C1-C4, written NULL for C5",
    "X1-X4: category 'transcript', research_type 'web', status 'draft', is_public true; bodies contain `latency`",
    "one passage per document: 55 O passages (more than the candidateLimit floor of 50 at limit 10) and 5 cell passages",
    "COALESCE(is_public, false): public 32, private 32; facets category ['digest', 'research', 'transcript'], researchType ['deep', 'quick', 'web'], status ['archived', 'draft', 'published']",
    "before this task lands, the cell call returns fewer than 5 rows (measured 0 in RED), because the post-filter design fills both top-50 candidate lists with O passages"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the starvation world WHEN hybrid_search is called through the SDK client with {query:'latency', limit:10, scope:'documents', filters:{category: 'digest', researchType: 'quick', status: 'archived'}} THEN exactly the 5 cell documents C1-C5 come back, totalResults is 5, and none violates a predicate",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts",
   "test_function": "LIB10-002 AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-1\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the predicates stay after the LIMIT candidateLimit legs (the post-filter design), so the cell is absent: 0 rows, measured before the change",
      "the vector leg is dropped or stubbed; the off-topic cell is unreachable by FTS, so the cell is absent",
      "a filter key is stripped, so O or X rows appear in the answer"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "starvation_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived'}} through createMcpServer via the SDK Client",
        "read documentId, category, researchType, and status on every returned row"
       ]
      },
      "end_state": {
       "must_observe": [
        "the documentId set equals `{C1, C2, C3, C4, C5}`",
        "`totalResults: 5` and `results.length === 5`",
        "rows violating category `digest`, researchType `quick`, or status `archived`: `0`"
       ],
       "must_not_observe": [
        "0 rows (the post-filter start signature)",
        "any O or X document in the answer",
        "fewer than 5 cell rows"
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
   "description": "GIVEN the starvation world with `ALTER DATABASE holocron_test_s10_hybrid SET enable_seqscan = off` applied just before the calls WHEN the AC-1 cell call and the cell call with isPublic false run THEN both still return all 5 cell documents, and the setting is back to on afterwards",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts",
   "test_function": "LIB10-002 AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-2\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the filtered vector leg is a plain WHERE beside ORDER BY embedding <=> … LIMIT (not MATERIALIZED), so the planner uses passages_embedding_hnsw, keeps only ef_search 40 global candidates, and the cell is absent",
      "the leg never resets the database setting, so later lanes run with enable_seqscan left off"
     ]
    },
    "evidence": {
     "artifact_type": "db_query",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "starvation_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "run `ALTER DATABASE holocron_test_s10_hybrid SET enable_seqscan = off`, then `SHOW enable_seqscan` on a fresh connection",
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived'}} through the SDK Client",
        "call it again with filters {category: 'digest', researchType: 'quick', status: 'archived', isPublic: false}",
        "run `ALTER DATABASE holocron_test_s10_hybrid RESET enable_seqscan` in finally, then `SHOW enable_seqscan` on a fresh connection"
       ]
      },
      "end_state": {
       "must_observe": [
        "`SHOW enable_seqscan` reads `off` during the leg",
        "the cell call still returns `5` rows, ids `{C1, C2, C3, C4, C5}`",
        "the isPublic false cell call returns `5` rows including C5",
        "`SHOW enable_seqscan` reads `on` after the reset"
       ],
       "must_not_observe": [
        "0 rows under the forced index plan",
        "`enable_seqscan` still `off` after the reset",
        "fewer than 5 rows"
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
   "description": "GIVEN the starvation world WHEN hybrid_search runs with researchType web, with isPublic false at limit 20, and with the cell filters plus isPublic false and true THEN web returns exactly X1-X4, isPublic false returns 20 private rows, the cell plus false returns 5 rows with C5 private, and the cell plus true returns 0 rows",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts",
   "test_function": "LIB10-002 AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-3\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "researchType or isPublic is omitted from hybridSearchFiltersSchema, so both are stripped and the answers stay unfiltered (the live sprint-09 defect)",
      "isPublic false is dropped by the executor's non-empty sieve",
      "the emitted isPublic stays raw d.is_public, so the C5 row omits the field"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "starvation_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search {query: 'latency', limit: 20, scope: 'documents', filters: {researchType: 'web'}}",
        "call hybrid_search {query: 'latency', limit: 20, scope: 'documents', filters: {isPublic: false}} and check every id against `SELECT id::text FROM documents WHERE NOT COALESCE(is_public, false)`",
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived', isPublic: false}}",
        "call the same cell filters with isPublic: true"
       ]
      },
      "end_state": {
       "must_observe": [
        "the web call returns `4` rows, ids exactly `{X1, X2, X3, X4}`",
        "the isPublic false call returns `20` rows, every id inside the 32-id private set and every row `isPublic: false`",
        "the cell plus false call returns `5` rows, and the C5 row carries `isPublic: false`",
        "the cell plus true call returns `0` rows with `totalResults: 0` and no error"
       ],
       "must_not_observe": [
        "an O row with `isPublic: true` under the false filter",
        "20 rows for the web filter (researchType silently stripped)",
        "a row whose isPublic is missing or null (none may omit it)"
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
   "description": "GIVEN the starvation world WHEN hybrid_search runs unfiltered in documents scope, with filters {}, with scope omitted, in the stdio shape, and with filters but no scope THEN the documents and scope-omitted answers equal the sprint-start capture, the scope-omitted rows keep four fields and no facets, and filters without scope still reject",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts",
   "test_function": "LIB10-002 AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-4\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the MATERIALIZED CTE is also applied with no filters, which changes candidates or scores (ids or scores differ from the capture)",
      "facets are emitted on scope-omitted answers, breaking the audit's four-field shape",
      "the filters-without-scope rejection is removed"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "starvation_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents'} and the same with filters: {}",
        "call hybrid_search {query: 'latency', limit: 10} (scope omitted) and {query: 'latency', limit: 10, category: 'digest'} (the stdio shape)",
        "call hybrid_search {query: 'latency', filters: {category: 'digest'}} with no scope",
        "compare the documents-scope and scope-omitted ids and scores with the constants the test pins from the same calls at the sprint-start SHA, recorded with the fleet embed model id (evidence `.tmp/LIB10-002/red/unfiltered-capture.json`)"
       ]
      },
      "end_state": {
       "must_observe": [
        "documents-scope and scope-omitted ids and scores equal the pinned capture (mismatch count `0`, same embed model id)",
        "`filters: {}` returns the same ids and scores as filters absent",
        "scope-omitted rows carry exactly the keys `_id, content, score, title`, and the answer has no `facets` key",
        "the stdio-shape answer deep-equals the `{query, limit}` answer (toEqual mismatch count `0`)",
        "filters without scope return `isError: true`, with `filters require scope \"documents\"` in the decoded message"
       ],
       "must_not_observe": [
        "a `facets` key on a scope-omitted answer",
        "0 results for the unfiltered query",
        "an id order that differs from the capture"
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
   "description": "GIVEN the starvation world WHEN hybrid_search is called through the SDK Client with {filters:{shareState:'shared'}}, {filters:{isPublic:'true'}}, and a top-level category beside documents scope THEN the first two return isError with the SDK text, and the top-level category is stripped so the call returns 10 rows",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts",
   "test_function": "LIB10-002 AC-5",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-5\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "hybridSearchFiltersSchema stays non-strict, so unknown keys are stripped and the filter is absent",
      "the lane calls the executor directly, a static path with no parse, so nothing is refused"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "starvation_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {shareState: 'shared'}} through the SDK Client",
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents', filters: {isPublic: 'true'}}",
        "call hybrid_search {query: 'latency', limit: 10, scope: 'documents', category: 'digest'}"
       ]
      },
      "end_state": {
       "must_observe": [
        "the shareState call returns `isError: true`, and its text contains `Unrecognized key: \"shareState\" at filters`",
        "the string isPublic call returns `isError: true`, and its text contains `at filters.isPublic`",
        "the top-level category call succeeds with `10` rows"
       ],
       "must_not_observe": [
        "a 10-row success for {filters: {shareState: 'shared'}} (the silent-strip start signature)",
        "a JSON `code` field asserted for the Zod failure",
        "no isError on the string isPublic"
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
   "description": "GIVEN the starvation world WHEN the whitespace query, the cell call, the cell plus isPublic true call, and the unfiltered documents call run, and each structuredContent is parsed with getTool('hybrid_search').outputSchema.strict() THEN all four carry the whole-archive facets, totalResults equals results.length on each, and all parse",
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts",
   "test_function": "LIB10-002 AC-6",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-6\"",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector 0.8.5, private database holocron_test_s10_hybrid) + real local inference fleet (LiteLLM http://127.0.0.1:4545, 1024-dim query and passage embeddings) through the real MCP server (createMcpServer + MCP SDK 1.30.0 Client over InMemoryTransport)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "facets are attached only to non-empty answers, so the whitespace early return omits them",
      "totalResults is redefined as a fused or archive-wide count",
      "facets are derived from the returned rows, so the 5-row cell answer reports only `digest`"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "starvation_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search {query: '   ', scope: 'documents'}",
        "call the cell {query: 'latency', limit: 10, scope: 'documents', filters: {category: 'digest', researchType: 'quick', status: 'archived'}}, the same with isPublic: true, and {query: 'latency', limit: 10, scope: 'documents'}",
        "compare each facets block with `SELECT DISTINCT` per column (non-null, JS-sorted) and parse each structuredContent with the strict output schema"
       ]
      },
      "end_state": {
       "must_observe": [
        "every answer carries `facets` equal to `{category: ['digest','research','transcript'], researchType: ['deep','quick','web'], status: ['archived','draft','published']}`",
        "the whitespace query returns `results: []` and `totalResults: 0` with the same facets",
        "the cell answer reports all `3` facet categories, not only digest",
        "`totalResults === results.length` on all `4` answers, and strict-parse failures: `0`"
       ],
       "must_not_observe": [
        "a documents answer without facets (none may omit it)",
        "`totalResults: 64` or any archive-wide count",
        "facets carrying an `isPublic` array or a `total` key"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The cell call returns exactly C1-C5 with totalResults 5 and 0 predicate violations; before the change it returns fewer than 5 rows.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-1\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "With enable_seqscan off, both cell calls still return 5 rows, and SHOW enable_seqscan reads on after the reset.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-2\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "researchType web returns exactly X1-X4; isPublic false returns 20 private rows; the cell plus false returns 5 rows with C5 private; the cell plus true returns 0 rows without error.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-3\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Unfiltered documents-scope and scope-omitted ids and scores equal the pinned sprint-start capture, scope-omitted answers carry no facets, and filters without scope still reject.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-4\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "{filters:{shareState:'shared'}} and {filters:{isPublic:'true'}} return isError with the SDK text, and a top-level category is stripped (10 rows).",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-5\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The whitespace, cell, empty-cell, and unfiltered documents answers all carry the whole-archive facets, have totalResults equal to results.length, and parse strictly.",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 FLEET_URL=http://127.0.0.1:4545 DATABASE_URL=postgres://127.0.0.1:5432/holocron_test_s10_hybrid ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts -t \"LIB10-002 AC-6\"",
   "maps_to_ac": "AC-6"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB10-002",
  "commit_sha": "29aa043315b54db0891171c7241100549f5726d7",
  "done": "Landed at 29aa04331 (merged to main as 517da67c): hybridSearchFiltersSchema is now LIB10-001's strict four-key documentFiltersSchema (packages/platform/src/tools/schemas/search.ts:48), rrfHybridDocumentSearch pre-filters BOTH candidate legs from one MATERIALIZED filtered-passages CTE with the predicates before the candidate LIMIT and emits COALESCE(d.is_public,false) on filtered rows while the unfiltered statement stays byte-identical (packages/platform/src/search/rrf.ts:323), and the executor attaches readDocumentFacets to every scope:'documents' answer including the empty-query early return (packages/platform/src/mcp/executor.ts:1492) with totalResults unchanged as the returned-row count; the new lane packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts runs the 64-doc starvation world on holocron_test_s10_hybrid entirely through createMcpServer + the MCP SDK client, with RED (AC-1/2/3/5/6 failing exactly as the task predicted), GREEN 6/6 on three independent seeds, sprint-09's lane green unmodified, and all evidence committed under .tmp/LIB10-002/.",
  "deviations": [
    "The starvation corpus deviates from the FIXTURES prose ('each body is a distinct short note about request latency') in one structural way: every carrier body ends with latencyRepeats(n) so each passage holds a pairwise-distinct count of the query term (asserted in the contract check at packages/platform/tests/integration/sprint-10/hybrid-search-filters.test.ts:324), because equal counts tie ts_rank_cd exactly and made the pinned unfiltered order flip between seeds.",
    "The fixture's 'embedRun + embedVerify' names helpers that do not exist in the repo, so the lane implements them as local functions following the sprint-09 embed-loop pattern (sequential real embed() pass plus a zero-null 1024-dim verification query).",
    "The seed additionally runs ANALYZE on documents/passages/sources after embedding, which the task file never mentions, to keep planner statistics (and therefore tie-break scan order) identical across runs."
  ],
  "concerns": [
    "The AC-4 pinned capture is only as durable as the fleet embedding: a model swap changes both PINNED_EMBED_MODEL_ID and the ids/scores constants, so the lane must be re-pinned (new write-once recording) whenever qwen3-embedding is replaced.",
    "The unfiltered statement's vector leg can legally flip between an exact seq-scan sort and the passages_embedding_hnsw index depending on planner costing; today's small tables always pick the exact sort, but a large passages table could make the unfiltered page boundary approximate — pre-existing sprint-09 behavior this task deliberately did not touch (byte-identical MUST).",
    "Mirrored rank pairs (a,b)/(b,a) produce an exact rrf_score tie with no secondary sort key in either RRF statement, and the lane's contract check forbids equal term counts but cannot structurally forbid mirrored pairs — this corpus was verified mirror-free in its top 12 empirically, a future corpus edit should re-verify."
  ],
  "findings": [
    "ts_rank_cd on a single-lexeme websearch query is a function of the term's occurrence count only — term positions, prefixes, and document length do not affect it at default normalization — so any set of same-count passages ties exactly (all 55 tied at 5.4) and the ORDER BY ts_rank_cd DESC tie-break rides on heap order that varies between TRUNCATE/reseed cycles (packages/platform/src/search/rrf.ts:313-330 is where this bites).",
    "Fleet embeddings (qwen3-embedding, Qwen3-Embedding-0.6B-4bit-DWQ) are bit-stable across processes and repeated calls, verified by hashing identical inputs from three separate processes, so vector-rank reproducibility is safe to build pinned lanes on.",
    "The rtk shell shim silently rewrites 'git diff > patch' into stat-summary output, producing corrupt patch files; use 'rtk proxy git diff' or git stash for product-code round-trips during RED/GREEN cycles.",
    "executePostgresMcpTool opens a fresh createSql pool per call and never ends it, so a lane making many SDK calls leaves idle connections behind — harmless at this scale but worth knowing before writing a heavier one."
  ],
  "scope_impact": [
    {
      "target": "LIB10-004",
      "found": "The BFF's mapDeviceRow hard-requires typeof isPublic === 'boolean' (per the LIB10-001 handoff), but LIB10-002's COALESCEd isPublic emission applies only to FILTERED documents-scope rows — the unfiltered documents answer keeps raw d.is_public to preserve the byte-identical statement, so a search row over a NULL-is_public document omits isPublic entirely.",
      "change": "If the BFF search path routes hybrid_search rows through mapDeviceRow, it must tolerate an omitted isPublic (defaulting to false) or the unfiltered statement's emission must be revisited; no seeded e2e world currently has NULL is_public on a search result, so this is a contract edge, not an observed failure."
    }
  ],
  "feedback": [
    "The fixture's claim that 'the starvation corpus does not depend on ranking' and AC-4's exact-order pin pull in opposite directions: the corpus shape that satisfies the starvation legs (uniform carrier bodies) is exactly the shape that breaks the pinned order, so the task should have specified the determinism lever (pairwise-distinct query-term counts per carrier) up front.",
    "Naming 'embedRun + embedVerify' in the fixture without repo counterparts cost a detour; either reference the sprint-09 embed-loop pattern explicitly or land the helpers before the task that cites them.",
    "The per-AC verify commands and the RED expectation list (AC-1/2/3/5/6 fail, AC-4 passes at sprint start) were exactly right, including the SDK plain-text error wording for Zod failures — nothing to change there."
  ]
}
```
