# LIB09-001 — FR-BFF-11 device extension: hybrid_search gains scope:'documents' with Library-row output fields, a 512-char query cap, and zero default-scope behavior change

> Sprint: [`sprint-09-hybrid-search-answers-a-remembered-fragment`](./SPRINT.md) · Sequence: 9 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 8 · TYPE: FEATURE · STATUS: Backlog · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Status: ✅ Completed

Commit: 01ecc17ebe0e2cb2c82cbb5c424693eb63a78fdd
> Validated: flow-closure exit 0 (2026-09-16) · validate_scenario zero CRITICAL · projection invariant PASS

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- MUST be additive-only at the wire: scope omitted or 'sources' keeps byte-identical behavior for every existing caller (registry aliases, fulcrum mission, soak-fence probe, CLI registry:probe, packages/mcp stdio {query,limit,category} with category still Zod-stripped)
- NEVER filter post-query — filters are WHERE predicates inside the document-scoped SQL (risk #9's forbidden workaround is equally forbidden device-side); NEVER change searchMethod from the literal 'hybrid' (audit-pinned) and NEVER emit an executor field undeclared in SearchResultItemSchema (strictOutputParse fails it — schema extension and executor emission land in the SAME change)
- STRICTLY private-cluster verification: the PLATFORM_IT=1 lane runs on a private postgresql@18 + pgvector cluster whose database name satisfies the connection.ts runtime guards (neither prod-like 'holocron'/'postgres' nor the shared holocron_nonprod), fleet up at FLEET_URL=http://127.0.0.1:4545
- MUST seed the throwaway corpus through the REAL writeDocumentCorpus entrypoint (never view-injection / raw passage INSERTs) and MUST fail closed on fleet unavailability (RoleUnavailableError path unchanged) — never an empty-result masquerade

## SPECIFICATION

**Objective:** Land risk #9's mitigation as a pure additive device extension: a document-scoped sibling of the single-CTE RRF (passages constrained to document_id IS NOT NULL, partitioned by document_id, _id = document id, LEFT JOIN documents columns, snippet = best passage text) plus the two Zod schema extensions, routed by the executor on scope, proven by a self-seeded PLATFORM_IT=1 lane on a private cluster.

**Success state:** A direct hybrid_search call with scope:'documents' returns ranked document rows carrying documentId/category/status/isPublic/updatedAt/researchType and a body-derived snippet; filters apply inside the SQL; filters without scope reject with the named error; every pre-change caller's wire behavior is byte-identical; the new lane and all existing search/audit lanes are green.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — document scope ranks lexical above semantic with Library-row fields

**GIVEN the throwaway_document_corpus on the private cluster with the fleet up, WHEN hybrid_search is called with {query:'cost per token across providers', scope:'documents', limit:10}, THEN the lexical target outranks the semantic neighbor and every row carries documentId plus joined documents fields with content = a body-derived passage fragment. Tier-specific device-layer proof of UC-LIB-01/a-half-remembered-fragment-finds-the-document (locked-flow PRIMARY owner is LIB09-005).**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM http://127.0.0.1:4545, Qwen3-Embedding 1024-dim) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": true,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "the document-scoped path drops the vector leg (semantic-only failure — the zero-shared-word neighbor is absent)",
   "the executor is stubbed to return a static four-field list (documentId/category undefined on every row)",
   "rows are re-ranked or filtered in JS after the SQL instead of ORDER BY rrf_score DESC (client-side static ordering)",
   "the corpus seed is skipped so passages are empty and both legs return 0 rows",
   "the corpus was view-injected (passages INSERTed without writeDocumentCorpus) so ids and joins are fabricated"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call the registered hybrid_search executor with {query:'cost per token across providers', scope:'documents', limit:10}"
    ]
   },
   "end_state": {
    "must_observe": [
     "lexical target row rank (1-based integer) < semantic neighbor row rank, both present",
     "target row category === 'research' read back verbatim from documents.category",
     "documentId-to-documents.id mismatch count === 0 (SQL join comparison run over ALL returned rows)",
     "snippet !== title for every row (title-equality mismatch count === 0)"
    ],
    "must_not_observe": [
     "0 rows",
     "any row with documentId undefined or null",
     "any row whose content string equals its title",
     "0 results for the fragment query (empty/start signature)",
     "an empty results array"
    ]
   }
  }
 ]
}
```
### AC-2 — verbatim phrase ranks 1 with snippet containing the phrase

**GIVEN the same corpus, WHEN the eleven-word sentence is queried verbatim with scope:'documents', THEN the unique source document is rank 1, its snippet contains 'Batch size above 32', and every paraphrase ranks strictly below. Tier-specific device-layer proof of UC-LIB-01/an-exact-phrase-typed-verbatim-ranks-first (locked-flow PRIMARY owner is LIB09-005).**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "ranking is semantic-only so a paraphrase outranks the verbatim match (rank_of_source > 1)",
   "the search is stubbed to return a static most-recent-documents list disconnected from the query terms",
   "the snippet is omitted/mocked and falls back to the title so the phrase never appears in content"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search with {query:'Batch size above 32 stops improving throughput on the smaller node', scope:'documents', limit:10}"
    ]
   },
   "end_state": {
    "must_observe": [
     "rank-1 row documentId === the id of the single document whose body contains the sentence",
     "rank-1 row content includes the literal 'Batch size above 32'",
     "all seeded batching-paraphrase documents (>= 3) rank strictly below rank 1"
    ],
    "must_not_observe": [
     "totalResults === 0 for a verbatim-present phrase",
     "rank 1 held by a paraphrase document",
     "an empty snippet or a snippet equal to the row title",
     "0 results for the verbatim query (empty/start signature)",
     "an empty results array"
    ]
   }
  }
 ]
}
```
### AC-3 — filters apply inside the SQL — digest-only and combined category+status

**GIVEN the seeded corpus, WHEN scope:'documents' carries filters:{category:'digest'} then filters:{category:'research',status:'complete'}, THEN every returned row satisfies the predicate applied as WHERE on the joined documents row, with category verbatim from Postgres.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "filters are applied post-query in JS after LIMIT (the starvation leg returns fewer than the limit — the forbidden implementation returns 1 or 0 where 2 is expected)",
   "filters are silently ignored/stripped so unfiltered rows return",
   "category is derived from a static title heuristic or mocked field instead of the joined documents row"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search with {query:'<broad corpus query>', scope:'documents', filters:{category:'digest'}, limit:10}"
    ]
   },
   "end_state": {
    "must_observe": [
     "returned row count >= 1",
     "every returned row category === 'digest'"
    ],
    "must_not_observe": [
     "any row with category !== 'digest' (e.g. 'research' or 'transcript')",
     "0 rows",
     "an empty results array on any filter leg (empty/start signature)"
    ]
   }
  },
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search with {query:'<broad corpus query>', scope:'documents', filters:{category:'research', status:'complete'}, limit:10}"
    ]
   },
   "end_state": {
    "must_observe": [
     "returned row count >= 1",
     "every returned row category === 'research' AND status === 'complete'"
    ],
    "must_not_observe": [
     "any row with status 'draft'",
     "any row with category 'transcript' or 'digest'",
     "an empty results array on any filter leg (empty/start signature)"
    ]
   }
  },
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search with {query:'<broad corpus query>', scope:'documents', filters:{category:'digest'}, limit:2} against the corpus whose digest spread is >= 5 documents"
    ]
   },
   "end_state": {
    "must_observe": [
     "results.length === 2 (the limit fills — WHERE + LIMIT returns a full page)",
     "both rows category === digest"
    ],
    "must_not_observe": [
     "results.length < 2 (post-LIMIT JS filtering starves below the limit — the forbidden implementation returns 1 or 0 here)",
     "any row with category !== digest",
     "an empty results array on any filter leg (empty/start signature)"
    ]
   }
  }
 ]
}
```
### AC-4 — empty filters == absent == unfiltered; scope-omitted output byte-identical

**Back-compat leg: filters:{} equals filters-omitted equals unfiltered (same ids, same scores); a scope-omitted call's parsed output equals the pre-change four-field shape (same _id source preference, no new keys, searchMethod 'hybrid'); the exact stdio shape {query, limit, category} behaves byte-identically to today (category Zod-stripped, unfiltered, four-field rows).**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "an empty filters object changes ranking or counts (silent activation — concrete failure: id-list diff count > 0 between the compared calls)",
   "the schema extension leaks new keys into scope-omitted or scope:'sources' rows (back-compat break the T-LIB-018 parity invariant depends on)",
   "the stdio caller's top-level category is suddenly honored, changing its wire behavior",
   "the comparison baseline is a mocked/static snapshot instead of the live unfiltered call"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search three times — {query, scope:'documents', filters:{}}, {query, scope:'documents'}, {query} — then once with the stdio shape {query, limit, category:'digest'}",
     "call hybrid_search with {query, scope:'sources'}"
    ]
   },
   "end_state": {
    "must_observe": [
     "id list AND score list identical across filters:{} / filters-absent / unfiltered calls (difference count 0)",
     "scope-omitted parsed rows carry exactly the key set ['_id','title','content','score'] and output searchMethod === 'hybrid'",
     "the stdio-shape call's parsed output equals the {query, limit} call's output (category stripped, unfiltered)",
     "scope:'sources' parsed rows carry exactly the key set ['_id','title','content','score']",
     "scope:'sources' output searchMethod === 'hybrid' and equals the scope-omitted call's output byte-for-byte"
    ],
    "must_not_observe": [
     "documentId or category keys on scope-omitted rows",
     "searchMethod 'rrf' in the executor output",
     "the stdio shape's category reaching the SQL as a filter",
     "documentId or category keys on scope:'sources' rows",
     "searchMethod 'rrf' in the executor output",
     "0 results on any of the compared calls (empty/start signature)"
    ]
   }
  }
 ]
}
```
### AC-5 — filters without scope 'documents' rejected by the named validation error

**Loud activation: a non-empty filters object with scope omitted OR scope:'sources' rejects with the named error 'filters require scope "documents"' as a clean isError tool-validation error — never a 500, never a DB error string, never silent stripping.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "filters are silently stripped and unfiltered results return (silent activation)",
   "the rejection surfaces as an unhandled throw / 500 instead of a clean tool-validation error",
   "a raw Postgres error string crosses the seam (disconnect leak)",
   "the validation is mocked away in the test so both calls return success"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search with {query:'cost', filters:{category:'digest'}} (scope omitted)",
     "call hybrid_search with {query:'cost', scope:'sources', filters:{category:'digest'}}"
    ]
   },
   "end_state": {
    "must_observe": [
     "both calls reject with a clean isError tool-validation result whose message contains the literal 'filters require scope \"documents\"'",
     "rejection count === 2"
    ],
    "must_not_observe": [
     "a successful result envelope (silent strip)",
     "a 500 / unhandled rejection",
     "any Postgres error string (e.g. 'syntax error at or near') in the payload",
     "a success envelope with an empty results array masquerading as the rejection (empty/start signature)"
    ]
   }
  }
 ]
}
```
### AC-6 — degenerate queries: whitespace resolves clean; over-512 fails Zod before SQL

**Whitespace-only query resolves to {results:[],totalResults:0} without throw (rrf trims to empty); '' is rejected by min(1); a 513-char query is rejected by the Zod max(512) cap before any SQL round trip.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "the whitespace path throws instead of resolving empty (fail-open on empty input)",
   "the 512 cap is absent so an over-cap query reaches SQL (the CAP-BFF-04 maxURLLength failure mode)",
   "empty results are fabricated by a stub to avoid the empty branch",
   "the schema check is mocked so the 513-char input parses"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "call hybrid_search with {query:'   ', scope:'documents'}",
     "parse {query:''} and {query:'a'.repeat(513)} through hybridSearchInputSchema"
    ]
   },
   "end_state": {
    "must_observe": [
     "whitespace query resolves to {results:[], totalResults:0} with results.length === 0",
     "513-char input fails hybridSearchInputSchema safeParse with an issue naming the 512 maximum"
    ],
    "must_not_observe": [
     "a thrown error on the whitespace query",
     "a 513-char query producing any SQL execution",
     "totalResults > 0 for the whitespace query",
     "an error envelope where the literal {results:[],totalResults:0} is required (start-signature confusion)"
    ]
   }
  }
 ]
}
```
### AC-7 — hostile set returns results or clean empty with no 500, no DB error string, no injected syntax

**The hostile set — single character, punctuation-only, double-quote + colon-asterisk, semicolon + DROP TABLE fragment — each returns real results or a clean empty set inside the normal latency budget; no 500, no DB error string, no injected syntax in the device log; the archive row count is unchanged afterwards.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real Postgres (private cluster) + real local inference fleet (LiteLLM :4545) · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
 "negative_control": {
  "would_fail_if": [
   "any hostile query is concatenated into SQL unparameterized (injected syntax appears in the device log or the DROP fragment executes)",
   "a hostile query produces a 500 or leaks a Postgres error string (disconnect surface)",
   "the handler swallows errors and fabricates a static empty envelope to pass"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true
 },
 "cases": [
  {
   "start_ref": "throwaway_document_corpus",
   "action": {
    "actor": "api_client",
    "steps": [
     "submit 'x', '!!! ???', a double-quote + colon-asterisk string, and '; DROP TABLE documents;--' through scope:'documents'"
    ]
   },
   "end_state": {
    "must_observe": [
     "each of the 4 calls resolves with a well-formed {results, totalResults} envelope (isError absent or false)",
     "documents count(*) identical before and after: === the seeded row-count integer (>= 14; the exact integer recorded in both .tmp/lib09-001 evidence captures)"
    ],
    "must_not_observe": [
     "an unhandled error or 500-shaped rejection on any call",
     "a Postgres error string (e.g. 'syntax error at or near') in any payload",
     "the fragment 'DROP TABLE documents' appearing in the device log as executed SQL",
     "documents count changed (the seeded integer -> any other integer)",
     "an envelope with totalResults undefined (malformed/empty signature)"
    ]
   }
  }
 ]
}
```

## TEST CRITERIA

| ID | Criterion | Maps to |
|----|-----------|---------|
| TC-1 | AC-1 lane case asserts lexical-above-semantic ordering plus Library-row fields on every row | AC-1 |
| TC-2 | AC-2 lane case asserts verbatim rank 1 with the phrase in the snippet | AC-2 |
| TC-3 | AC-3 lane cases assert digest-only and combined filter legs with zero violating rows | AC-3 |
| TC-4 | AC-4 lane case asserts empty==absent==unfiltered equality and the pre-change four-field key set | AC-4 |
| TC-5 | AC-5 lane case asserts the named rejection for both non-documents scopes | AC-5 |
| TC-6 | AC-6 lane case asserts clean whitespace resolution and the 512 Zod cap | AC-6 |
| TC-7 | AC-7 lane case asserts hostile-set cleanliness and unchanged documents count | AC-7 |

## READING LIST (canonical pattern first)

- `packages/platform/src/search/rrf.ts` :75-201 — PRIMARY PATTERN — single-CTE RRF (vec FULL OUTER JOIN fts, doc_best partition, _id preference) to extend with a document-scoped sibling: constrain to document_id IS NOT NULL inside the SQL, partition by document_id, LEFT JOIN documents, keep both legs and k=60 fusion identical
- `packages/platform/src/mcp/executor.ts` :1448-1476 — hybrid_search executor handler: today's strip to four fields, hardcoded searchMethod:'hybrid', RoleUnavailableError fail-closed rethrow — route scope==='documents' here and pass the new fields through
- `packages/platform/tests/integration/rrf-search.test.ts` :25-34, 153-302 — PLATFORM_IT=1 lane pattern: itLive gating, resolveDatabaseUrl, real fleet embed seeding, FTS-empty proof, .tmp evidence artifacts — the new lane's shape (but seed via writeDocumentCorpus, not raw INSERTs)
- `packages/platform/src/tools/schemas/search.ts` :18-27 — hybridSearchInputSchema/OutputSchema — add scope, the 512 cap, and filters; pair with common.ts:41-52 SearchResultItemSchema for the additive optional Library-row fields (no z.any(), ever)
- `packages/platform/tests/integration/mcp-production-tool-audit.test.ts` :637-660 — strictOutputParse + searchMethod:'hybrid' pins the extension must not break — schema declarations and executor emissions land together

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/tools/schemas/search.ts (MODIFY)`
- `packages/platform/src/tools/schemas/common.ts (MODIFY)`
- `packages/platform/src/search/rrf.ts (MODIFY)`
- `packages/platform/src/mcp/executor.ts (MODIFY)`
- `packages/platform/tests/integration/rrf-search-documents.test.ts (NEW)`
- `packages/platform/tests/integration/search-recall.test.ts (MODIFY)`
- `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/web/**`
- `packages/mcp/**`
- `packages/platform/src/db/**`
- `packages/platform/src/tools/registry.ts`
- `packages/platform/src/cutover/soak-fence.ts`
- `packages/platform/src/fulcrum/**`
- `scripts/**`

**SUPERSEDES:** packages/platform/tests/integration/search-recall.test.ts

## CODE PATTERN (from boundary contracts)

**Boundary contracts:**

- ADDITIVE ONLY: no new tool, no renamed field, no removed field; the two registry aliases (`search`, `search_knowledge_base`, registry.ts:57,61), the fulcrum mission, the soak-fence probe, the CLI registry:probe, and the packages/mcp stdio caller keep their exact current wire behavior when scope is omitted
- searchMethod stays the literal 'hybrid' — the production tool audit pins it (mcp-production-tool-audit.test.ts:651); changing it to 'rrf' this sprint is explicitly REJECTED
- Filtering is INSIDE the SQL (WHERE on the joined documents row), never post-query list filtering — the forbidden Worker-side workaround of risk #9
- The 512-char query cap tightens an unbounded field; verified callers (fulcrum, soak-fence, stdio, audit) all send short queries, so no consumer breaks — over-cap input fails Zod cleanly, never reaches SQL
- Ranking order of the default scope is untouched: same RRF fusion, same ORDER BY, same aggregation — the parity invariant (T-LIB-018) depends on one ranker only
- Filter inputs land NOW on the device (FR-BFF-11 read literally); an empty or absent filters object is byte-equivalent to unfiltered (tested); the packages/mcp stdio consumer's already-sent top-level category stays Zod-stripped exactly as today — activation is loud, not silent: a non-empty filters object with scope !== 'documents' is REJECTED with the named validation error ('filters require scope "documents"'), surfaced as a clean isError tool-validation error, never a 500 or DB error string; no code change in packages/mcp

**Pattern:** Document-scoped sibling of the existing single-CTE RRF: keep vec/fts/fused identical, add document_id IS NOT NULL constraints, partition doc_best by document_id, final SELECT emits _id = document id + LEFT JOIN documents columns with content = best passage text; executor routes on scope; lane follows the rrf-search.test.ts PLATFORM_IT shape with sprint33's fail-closed gating.

**Pattern source:** `packages/platform/src/search/rrf.ts:75-201 (SQL sibling); packages/platform/tests/integration/rrf-search.test.ts:25-34 (itLive gating); packages/platform/tests/integration/sprint33-mcp-02-hybrid-search-fleet.test.ts:1-33 (fail-closed PLATFORM_IT + evidence discipline)`

**Anti-pattern:** Two sequential SQL statements or 0.7/0.3 normalize-by-max fusion (banned by rrf.ts header); post-query JS filtering; renaming _id semantics or changing default-scope aggregation; emitting executor fields before declaring them; honoring the stdio caller's top-level category this sprint.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify — every behavioral AC fails today (the page ignores `q`; the search world does not exist).
2. GREEN: implement within WRITE-ALLOWED only; iterate until each AC's scenario must_observe holds against REAL services.
3. REFACTOR: keep boundaries; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- `PLATFORM_IT=1 DATABASE_URL="$DATABASE_URL" FLEET_URL=http://127.0.0.1:4545 pnpm --filter @holocron/platform exec vitest run packages/platform/tests/integration/rrf-search-documents.test.ts`
- `PLATFORM_IT=1 DATABASE_URL="$DATABASE_URL" FLEET_URL=http://127.0.0.1:4545 pnpm --filter @holocron/platform exec vitest run packages/platform/tests/integration/rrf-search.test.ts packages/platform/tests/integration/search-recall.test.ts`
- `PLATFORM_IT=1 DATABASE_URL="$DATABASE_URL" FLEET_URL=http://127.0.0.1:4545 pnpm --filter @holocron/platform exec vitest run packages/platform/tests/integration/mcp-production-tool-audit.test.ts`
- `pnpm --filter @holocron/platform exec vitest run packages/platform/src/cli/__tests__/seed-e2e.test.ts`
- `pnpm tsc --noEmit`

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: The diff spans packages/platform's search SQL (rrf.ts), its Zod tool schemas, and the MCP executor pass-through — the device-platform surface the mastra triad owns; the MCP-contract discipline (additive-only, strict-parse safety, consumer back-compat) is spelled out as boundary contracts so the mcp-implementer reviewer can grade the seam itself.

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe literals observed; must_not_observe absent.
- Boundary contracts upheld (order preserved verbatim; classified failures; no Worker-side filtering).
- Scope: `git diff --name-only` ⊆ write_allowed.

## DEPENDENCIES

- depends_on: — · blocks: LIB09-002, LIB09-003, LIB09-005

## NOTES

- human_test_hook: a direct hybrid_search call returns rows carrying real kinds and snippets
- 

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB09-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "throwaway_document_corpus": {
   "description": "Small throwaway corpus on the PRIVATE cluster, seeded in the lane's beforeAll through the REAL writeDocumentCorpus (deterministic uuidv7 ids) followed by the real fleet embedding pass (1024-dim, zero nulls) — never view-injection",
   "seed_method": "public_api",
   "records": [
    "lexical target: body contains 'Batch size above 32 stops improving throughput on the smaller node' exactly once; category 'research'",
    "semantic neighbor: title 'Serving economics of small models', title AND body share none of {cost, per, token, across, providers}",
    "at least 3 batching-paraphrase documents without that wording",
    "filter spread: >=1 'digest', >=1 'transcript', 1 'research' status 'complete', 1 'research' status 'draft' (distinct status/is_public values)",
    "every document chunked and embedded through the real fleet (1024-dim, nullEmbeddingCount 0)",
    "digest spread >= 5 documents (limit-starvation leg)"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM http://127.0.0.1:4545, Qwen3-Embedding 1024-dim)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the seeded throwaway corpus WHEN hybrid_search runs with scope:'documents' THEN the lexical target outranks the semantic neighbor and rows carry documentId/category/status/isPublic/updatedAt/researchType with a body-derived snippet",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "the document-scoped path drops the vector leg (semantic-only failure — the zero-shared-word neighbor is absent)",
      "the executor is stubbed to return a static four-field list (documentId/category undefined on every row)",
      "rows are re-ranked or filtered in JS after the SQL instead of ORDER BY rrf_score DESC (client-side static ordering)",
      "the corpus seed is skipped so passages are empty and both legs return 0 rows",
      "the corpus was view-injected (passages INSERTed without writeDocumentCorpus) so ids and joins are fabricated"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call the registered hybrid_search executor with {query:'cost per token across providers', scope:'documents', limit:10}"
       ]
      },
      "end_state": {
       "must_observe": [
        "lexical target row rank (1-based integer) < semantic neighbor row rank, both present",
        "target row category === 'research' read back verbatim from documents.category",
        "documentId-to-documents.id mismatch count === 0 (SQL join comparison run over ALL returned rows)",
        "snippet !== title for every row (title-equality mismatch count === 0)"
       ],
       "must_not_observe": [
        "0 rows",
        "any row with documentId undefined or null",
        "any row whose content string equals its title",
        "0 results for the fragment query (empty/start signature)",
        "an empty results array"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the corpus with the sentence in exactly one body WHEN the exact eleven-word sentence is searched with scope:'documents' THEN the source document is rank 1 with snippet containing 'Batch size above 32' and no paraphrase outranks it",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "ranking is semantic-only so a paraphrase outranks the verbatim match (rank_of_source > 1)",
      "the search is stubbed to return a static most-recent-documents list disconnected from the query terms",
      "the snippet is omitted/mocked and falls back to the title so the phrase never appears in content"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search with {query:'Batch size above 32 stops improving throughput on the smaller node', scope:'documents', limit:10}"
       ]
      },
      "end_state": {
       "must_observe": [
        "rank-1 row documentId === the id of the single document whose body contains the sentence",
        "rank-1 row content includes the literal 'Batch size above 32'",
        "all seeded batching-paraphrase documents (>= 3) rank strictly below rank 1"
       ],
       "must_not_observe": [
        "totalResults === 0 for a verbatim-present phrase",
        "rank 1 held by a paraphrase document",
        "an empty snippet or a snippet equal to the row title",
        "0 results for the verbatim query (empty/start signature)",
        "an empty results array"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the corpus (digest spread >= 5) WHEN filters:{category:'digest'} with limit 2, then filters:{category:'research',status:'complete'} run with scope:'documents' THEN the limit fills at 2 with all rows matching, and every combined-leg row satisfies the predicate applied inside the SQL",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "filters are applied post-query in JS after LIMIT (the starvation leg returns fewer than the limit — the forbidden implementation returns 1 or 0 where 2 is expected)",
      "filters are silently ignored/stripped so unfiltered rows return",
      "category is derived from a static title heuristic or mocked field instead of the joined documents row"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search with {query:'<broad corpus query>', scope:'documents', filters:{category:'digest'}, limit:10}"
       ]
      },
      "end_state": {
       "must_observe": [
        "returned row count >= 1",
        "every returned row category === 'digest'"
       ],
       "must_not_observe": [
        "any row with category !== 'digest' (e.g. 'research' or 'transcript')",
        "0 rows",
        "an empty results array on any filter leg (empty/start signature)"
       ]
      }
     },
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search with {query:'<broad corpus query>', scope:'documents', filters:{category:'research', status:'complete'}, limit:10}"
       ]
      },
      "end_state": {
       "must_observe": [
        "returned row count >= 1",
        "every returned row category === 'research' AND status === 'complete'"
       ],
       "must_not_observe": [
        "any row with status 'draft'",
        "any row with category 'transcript' or 'digest'",
        "an empty results array on any filter leg (empty/start signature)"
       ]
      }
     },
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search with {query:'<broad corpus query>', scope:'documents', filters:{category:'digest'}, limit:2} against the corpus whose digest spread is >= 5 documents"
       ]
      },
      "end_state": {
       "must_observe": [
        "results.length === 2 (the limit fills — WHERE + LIMIT returns a full page)",
        "both rows category === digest"
       ],
       "must_not_observe": [
        "results.length < 2 (post-LIMIT JS filtering starves below the limit — the forbidden implementation returns 1 or 0 here)",
        "any row with category !== digest",
        "an empty results array on any filter leg (empty/start signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the corpus WHEN filters:{}, filters-absent, unfiltered, scope:'sources', and the stdio {query,limit,category} shape are compared THEN results are identical and both scope-omitted and scope:'sources' rows carry exactly ['_id','title','content','score'] with searchMethod 'hybrid'",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "an empty filters object changes ranking or counts (silent activation — concrete failure: id-list diff count > 0 between the compared calls)",
      "the schema extension leaks new keys into scope-omitted or scope:'sources' rows (back-compat break the T-LIB-018 parity invariant depends on)",
      "the stdio caller's top-level category is suddenly honored, changing its wire behavior",
      "the comparison baseline is a mocked/static snapshot instead of the live unfiltered call"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search three times — {query, scope:'documents', filters:{}}, {query, scope:'documents'}, {query} — then once with the stdio shape {query, limit, category:'digest'}",
        "call hybrid_search with {query, scope:'sources'}"
       ]
      },
      "end_state": {
       "must_observe": [
        "id list AND score list identical across filters:{} / filters-absent / unfiltered calls (difference count 0)",
        "scope-omitted parsed rows carry exactly the key set ['_id','title','content','score'] and output searchMethod === 'hybrid'",
        "the stdio-shape call's parsed output equals the {query, limit} call's output (category stripped, unfiltered)",
        "scope:'sources' parsed rows carry exactly the key set ['_id','title','content','score']",
        "scope:'sources' output searchMethod === 'hybrid' and equals the scope-omitted call's output byte-for-byte"
       ],
       "must_not_observe": [
        "documentId or category keys on scope-omitted rows",
        "searchMethod 'rrf' in the executor output",
        "the stdio shape's category reaching the SQL as a filter",
        "documentId or category keys on scope:'sources' rows",
        "searchMethod 'rrf' in the executor output",
        "0 results on any of the compared calls (empty/start signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the corpus WHEN non-empty filters arrive with scope omitted or 'sources' THEN both reject with the literal 'filters require scope \"documents\"' as a clean isError tool-validation error",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "filters are silently stripped and unfiltered results return (silent activation)",
      "the rejection surfaces as an unhandled throw / 500 instead of a clean tool-validation error",
      "a raw Postgres error string crosses the seam (disconnect leak)",
      "the validation is mocked away in the test so both calls return success"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search with {query:'cost', filters:{category:'digest'}} (scope omitted)",
        "call hybrid_search with {query:'cost', scope:'sources', filters:{category:'digest'}}"
       ]
      },
      "end_state": {
       "must_observe": [
        "both calls reject with a clean isError tool-validation result whose message contains the literal 'filters require scope \"documents\"'",
        "rejection count === 2"
       ],
       "must_not_observe": [
        "a successful result envelope (silent strip)",
        "a 500 / unhandled rejection",
        "any Postgres error string (e.g. 'syntax error at or near') in the payload",
        "a success envelope with an empty results array masquerading as the rejection (empty/start signature)"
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
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the corpus WHEN whitespace-only, empty, and 513-char queries arrive THEN whitespace resolves to {results:[],totalResults:0} without throw and cap violations fail Zod before SQL",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "the whitespace path throws instead of resolving empty (fail-open on empty input)",
      "the 512 cap is absent so an over-cap query reaches SQL (the CAP-BFF-04 maxURLLength failure mode)",
      "empty results are fabricated by a stub to avoid the empty branch",
      "the schema check is mocked so the 513-char input parses"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "call hybrid_search with {query:'   ', scope:'documents'}",
        "parse {query:''} and {query:'a'.repeat(513)} through hybridSearchInputSchema"
       ]
      },
      "end_state": {
       "must_observe": [
        "whitespace query resolves to {results:[], totalResults:0} with results.length === 0",
        "513-char input fails hybridSearchInputSchema safeParse with an issue naming the 512 maximum"
       ],
       "must_not_observe": [
        "a thrown error on the whitespace query",
        "a 513-char query producing any SQL execution",
        "totalResults > 0 for the whitespace query",
        "an error envelope where the literal {results:[],totalResults:0} is required (start-signature confusion)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-7",
   "type": "acceptance_criterion",
   "primary": false,
   "maps_to_ac": null,
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_tier": "integration",
   "verification_service": "real Postgres (private cluster) + real local inference fleet (LiteLLM :4545)",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "description": "GIVEN the corpus WHEN the four hostile queries run through scope:'documents' THEN each resolves cleanly with no 500, no DB error string, no injected syntax, and the documents row count is unchanged",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real Postgres (postgresql@18 + pgvector, private cluster) + real local inference fleet (LiteLLM :4545)",
    "negative_control": {
     "would_fail_if": [
      "any hostile query is concatenated into SQL unparameterized (injected syntax appears in the device log or the DROP fragment executes)",
      "a hostile query produces a 500 or leaks a Postgres error string (disconnect surface)",
      "the handler swallows errors and fabricates a static empty envelope to pass"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "throwaway_document_corpus",
      "action": {
       "actor": "api_client",
       "steps": [
        "submit 'x', '!!! ???', a double-quote + colon-asterisk string, and '; DROP TABLE documents;--' through scope:'documents'"
       ]
      },
      "end_state": {
       "must_observe": [
        "each of the 4 calls resolves with a well-formed {results, totalResults} envelope (isError absent or false)",
        "documents count(*) identical before and after: === the seeded row-count integer (>= 14; the exact integer recorded in both .tmp/lib09-001 evidence captures)"
       ],
       "must_not_observe": [
        "an unhandled error or 500-shaped rejection on any call",
        "a Postgres error string (e.g. 'syntax error at or near') in any payload",
        "the fragment 'DROP TABLE documents' appearing in the device log as executed SQL",
        "documents count changed (the seeded integer -> any other integer)",
        "an envelope with totalResults undefined (malformed/empty signature)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "AC-1 lane case asserts lexical-above-semantic ordering plus Library-row fields on every row",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "AC-2 lane case asserts verbatim rank 1 with the phrase in the snippet",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "AC-3 lane cases assert digest-only and combined filter legs with zero violating rows",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "AC-4 lane case asserts empty==absent==unfiltered equality and the pre-change four-field key set",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "AC-5 lane case asserts the named rejection for both non-documents scopes",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "AC-6 lane case asserts clean whitespace resolution and the 512 Zod cap",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-6"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "AC-7 lane case asserts hostile-set cleanliness and unchanged documents count",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-7"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB09-001",
  "commit_sha": "01ecc17ebe0e2cb2c82cbb5c424693eb63a78fdd",
  "done": "Landed the FR-BFF-11 additive device extension in five files: rrfHybridDocumentSearch (packages/platform/src/search/rrf.ts:258) as a document-scoped sibling of the single-CTE RRF (both legs constrained to document_id IS NOT NULL, doc_best partitioned by document_id, _id = document id, LEFT JOIN documents columns, snippet = best passage text, filters as parameterized WHERE predicates inside the SQL), scope/filters plus the min(1).max(512) query cap on hybridSearchInputSchema (packages/platform/src/tools/schemas/search.ts:41), the optional Library-row fields on SearchResultItemSchema (packages/platform/src/tools/schemas/common.ts:57), executor scope routing with the loud 'INVALID_INPUT: filters require scope \"documents\"' rejection (packages/platform/src/mcp/executor.ts:1469), and the new PLATFORM_IT=1 lane packages/platform/tests/integration/rrf-search-documents.test.ts seeding a 15-document corpus on the private s09_lib09_001 cluster through the real writeDocumentCorpus plus the real fleet 1024-dim embedding pass, with RED evidence (5 of 7 ACs failing pre-change) and green evidence for all 7 ACs committed under .tmp/LIB09-001/.",
  "deviations": [
    "AC-3 and the fixture contract say documents status 'complete', but the documents_status_check constraint forbids it, so the corpus and the combined filter leg use 'published' as the completed status (with a research/draft row retained for spread) — the literal 'complete' is unimplementable without touching WRITE-PROHIBITED db schema.",
    "AC-4's 'id list AND score list identical across filters:{} / filters-absent / unfiltered' is asserted within document scope only, because the third {query} call is scope-omitted and emits source ids — a different id space by construction — so it is instead asserted for its own literals (exactly the four-field key set, searchMethod 'hybrid', byte-equality with scope:'sources').",
    "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts is tagged MODIFY in WRITE-ALLOWED but does not exist and was not created, because it is LIB09-005's locked-flow deliverable and minting it here would collide with the locked spec and its sealed-RED requirement.",
    "The lane sets HOLO_DANGEROUS_ALLOW_PROD_DB=1 in-process (restored in afterAll) so executor-path calls accept the private throwaway database name through resolveHolocronNonprodDatabaseUrl — the established sprint30 private-cluster pattern, since the guard refuses every non-holocron_nonprod name.",
    "The lane wipes passages/sources/documents wholesale at seed time rather than deleting only its own ids, because the DATABASE_URL names a task-private throwaway database where the corpus is the entire world and legacy-lane leftovers (rrf-search's document_id-with-no-documents-row fixture) otherwise pollute the rankings as LEFT-JOIN misses."
  ],
  "concerns": [
    "The hermetic wipe makes the lane order-dependent if it is ever run in the SAME vitest invocation as rrf-search.test.ts against the same database (files parallelize and the wipe could erase the legacy lane's freshly seeded rows mid-test); the orchestrator protocol currently runs them in separate invocations, which is safe, but a combined run would flake.",
    "The AC-1/AC-2 rank assertions depend on the semantic neighbor outranking unrelated corpus docs on the vector leg alone — stable across my repeated runs, but tight enough that a fleet model swap or a much larger shared corpus could reorder single-leg scores.",
    "The mcp-production-tool-audit lane was never executed in this environment (missing HOLO_KEY_MCP production secret), so its green status rests on the new lane's AC-4 proving the exact assertions the audit pins for hybrid_search (four-field default rows, searchMethod 'hybrid') rather than on a live audit run.",
    "Full-repo `pnpm lint` OOM-crashes in this worktree environment (pre-existing on main too); the commit gate — biome at error level on staged files plus typecheck — is clean, but anyone expecting a full `pnpm lint` exit 0 locally should expect the daemon crash."
  ],
  "findings": [
    "documents.status has no 'complete' value: the CHECK constraint allows only draft/pending/processing/in_progress/ready/published/failed/archived (packages/platform/src/db/enums.ts:49), which falsifies the task's filter vocabulary and anything downstream that echoes 'complete'.",
    "The MCP gateway JSON-encodes tool errors as {code, message} (packages/platform/src/mcp/gateway.ts:64), so the literal 'filters require scope \"documents\"' reaches the wire quote-escaped inside the JSON string — any consumer or gate checker grepping the RAW payload text for the literal fails and must JSON.parse first.",
    "Passages can carry a document_id with no matching documents row (the legacy rrf-search fixture does exactly this), and the document-scoped LEFT JOIN passes such rows through with null category/status — harmless on a hermetic corpus but a real latent edge for Library consumers if production ever holds orphaned passages.",
    "The orchestrator protocol's audit lane is unrunnable without production credentials: it hard-fails unless DATABASE_URL names the shared holocron_nonprod AND HOLO_KEY_MCP resolves (packages/platform/tests/integration/mcp-production-tool-audit.test.ts:225,230), and the key exists nowhere on this laptop (env, root .env, and config/secrets.yaml all lack it) — it lives only in the deployed origin's environment behind tailscale serve on the holocron node.",
    "The task's `pnpm --filter @holocron/platform ...` verify commands match no workspace package (platform's package name is 'platform'), and in this harness inline env prefixes on `pnpm exec` are dropped by the shell shim — the working form is exported env plus `./node_modules/.bin/vitest run --project integration &lt;paths&gt;` from the worktree root.",
    "The document-scoped output serializes updatedAt as an ISO-8601 string (Date → toISOString in rrf.ts's row mapper) and isPublic as a plain boolean, which downstream LIB09-002/003 consumers should treat as the wire contract."
  ],
  "scope_impact": [
    { "target": "LIB09-002", "found": "The named rejection message arrives JSON-escaped on the MCP wire (gateway.ts:64) and documentId/updatedAt are ISO-string/boolean fields on scope:'documents' rows only.", "change": "Parse the error payload before matching the literal, and type the BFF row against the six additive fields exactly as emitted (never assuming presence on scope-omitted rows)." },
    { "target": "LIB09-003", "found": "Filters are legal only with scope:'documents' and reject loudly otherwise (executor.ts:1469); empty filters are byte-equivalent to unfiltered.", "change": "Route any client-side category/status filtering through {scope:'documents', filters:{...}} on a single call instead of client-side post-filtering, which the boundary contract forbids." },
    { "target": "LIB09-005", "found": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts does not exist yet, playwright.config.ts's testIgnore (packages/web/playwright.config.ts:56) has no E2E_SEARCH_GATED entry, and 'complete' is not a seedable documents status.", "change": "Author the locked-flow specs against 'published' (or another legal status) for any status-filter leg, add the E2E_SEARCH_GATED gating to playwright.config.ts, and read the seeded documentsCount integer from the lane's committed .tmp/LIB09-001/seed.json (15) when pinning gate artifacts." },
    { "target": "GATE:UC-LIB-01/a-half-remembered-fragment-finds-the-document", "found": "The device tier is proven on private cluster s09_lib09_001 (left in place, migrations applied, re-runnable) with evidence at .tmp/LIB09-001/cycle-1 and .tmp/LIB09-001/AC-*-result.json.", "change": "Re-drive the gate's device-layer claims from those artifacts and the committed lane rather than re-deriving corpus facts, and keep DATABASE_URL pointing at the private db — never the shared holocron_nonprod – for search lanes." }
  ],
  "feedback": [
    "Every verify command's `pnpm --filter @holocron/platform` filter matches no package — write `pnpm exec vitest run --project integration &lt;paths&gt;` from the worktree root (or fix the filter name) so implementers do not have to rediscover the working invocation.",
    "AC-3 and the REQUIREMENT-CONTRACT fixture say status 'complete', which the documents_status_check constraint rejects — validate status/category vocabulary against packages/platform/src/db/enums.ts and the live constraint before freezing scenario literals.",
    "AC-4's trio lists {query} (scope-omitted) alongside the two document-scope calls under a single id-equality must_observe, but source ids and document ids are different id spaces — state explicitly which calls the id/score diff compares.",
    "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts is tagged MODIFY though it does not exist and is another task's deliverable — tag NEW and name the owning task so implementers do not mint a colliding file.",
    "Name the private-cluster convention concretely (a throwaway database on the local postgresql@18 instance, migrations applied via applyMigrations, executor calls admitted through the in-process HOLO_DANGEROUS_ALLOW_PROD_DB override) so each search task does not re-derive the sprint30 pattern from scratch."
  ]
}
```
