# DOOR-011 — Serve `search_fts` over the FTS5 passage index

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: I
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 4f223e356335cbddd3b854a75c0b25afa1b78a55
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** After DOOR-010 an agent can save a document through the cloud door and read it back by id, but it cannot find one. The gate's Fulcrum-scoped key and its read-only key both have to find the saved document by a word in its body.

**Why it matters.** UC-CLIENT-01 AC-5 needs a key with `archive:read` alone to search. Gate steps 9, 12, 13 and 29 call `search_fts` with a run marker and read `totalResults` 1; step 29 is the proof that revoking one client left another working.

**Current.** At HEAD 4f6ff66ec the device serves `search_fts` from Postgres: `websearch_to_tsquery` over `documents.search_vector`, `limit` default 20 and cap 100, rows keyed `_id`, `title`, `content` and `score` (`packages/platform/src/mcp/executor.ts` lines 1441-1456 and 147-160). The archive has an FTS5 index over passages (DOOR-003) that DOOR-010's save fills, and no tool reads it.

**Desired.** One catalog row and one handler: an FTS5 `MATCH` over passages with the query as a bound parameter, one result per document, in the same result shape. Odd query text is answered and never leaks a database error. `hybrid_search` and `search_vector` stay absent.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Register `search_fts` as one new row in `catalog.ts`, in the row shape DOOR-010 created: scope `archive:read`, `readOnlyHint: true`, and an input schema equal to the `search_fts` entry in `tests/harness/pre-split/tools.json` (`query` a non-empty string, `limit` an optional positive integer).
- MUST: Search with one FTS5 `MATCH` over the passage index, with the query as a bound parameter, and return one result per document: `_id` (the document id), `title`, `content` (the document's content) and a numeric `score`, best match first. `totalResults` equals the number of results. `limit` defaults to 20 and is capped at 100.
- MUST: Turn the caller's text into a safe FTS5 query before binding it: split on whitespace, remove every double quote, drop empty terms, wrap each term in double quotes and join the terms with spaces. Text that leaves no term answers `results` `[]` and `totalResults` `0` without a query.
- MUST: Answer in `structuredContent` and in the text content, the way DOOR-010's tools answer.
- NEVER: Splice the query into SQL text, or let a D1 or FTS5 error message reach the caller: no answer holds `fts5: syntax error` or `SQLITE_ERROR`.
- NEVER: Register `hybrid_search` or `search_vector`, as a placeholder or in any other form: both stay absent from the catalog until the sprint that adds vectors.
- NEVER: Edit `endpoint.ts`, `admission.ts`, the migration or `packages/platform/src/mcp/**`, or write to D1 from this tool.
- STRICTLY: The proof seeds its world only through the real CLI and the door's own `store_document`, and reads only through `search_fts` on the real Worker. No mock, no stub, no skipped case, no SQL insert.
- STRICTLY: The filler text of `Long survey` holds neither `Cape` nor `Sorrel`, so the unbalanced-quote case counts exactly `1`.

## SPECIFICATION

**Objective:** Serve `search_fts` from the archive's FTS5 passage index, so that a read-only key finds a saved document by a word in its body, once per document, in the pre-split result shape.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` exits 0. As `srch-reader`, `search_fts` with `zqheliograph` answers `totalResults` `1`, and the result has `_id` equal to the `Heliograph relay` document id, `title` `Heliograph relay`, a `content` containing `Cape Sorrel` and a numeric `score`. `zqlongmark` answers `totalResults` `1` although 2 passages match. `zqnothingmatches` answers `totalResults` `0` with `results` `[]`. A query with one unbalanced double quote answers `totalResults` `1` with `isError` not `true`. No answer holds `fts5: syntax error` or `SQLITE_ERROR`. Gate steps 9, 12, 13 and 29 read `totalResults` 1 for the marker of the saved document.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **search_world** (public_api): On a fresh archive from `startDoor()`, clients `srch-agent` (archive:read,archive:write) and `srch-reader` (archive:read) issued with the real CLI. As `srch-agent`, three documents saved through `store_document`: `Heliograph relay` (content holds `Cape Sorrel` and the marker `zqheliograph` once), `Long survey` (6000 characters, so the chunker cuts at least 2 passages, with the marker `zqlongmark` once in the first 1000 characters and once in the last 1000), and `Unrelated note` (neither marker, neither `Cape` nor `Sorrel`).
  - `documents`: 3 rows
  - `Long survey`: at least 2 `passages` rows
  - `srch-reader`: MAY `read`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A read-only key finds a saved document by a word in its body, once per document

**GIVEN** three documents saved through `store_document` as `srch-agent`: `Heliograph relay` with the marker `zqheliograph`, `Long survey` whose marker `zqlongmark` falls in 2 passages, and `Unrelated note`  
**WHEN** `srch-reader`, a key with `archive:read` only, calls `search_fts` with `zqheliograph`, with `zqlongmark`, with `zqnothingmatches`, and with a query that holds one unbalanced double quote  
**THEN** `zqheliograph` answers `totalResults` `1` whose result has `_id` equal to the `Heliograph relay` document id, `title` `Heliograph relay`, a `content` containing `Cape Sorrel` and a numeric `score`; `zqlongmark` answers `totalResults` `1` for the `Long survey` document; `zqnothingmatches` answers `totalResults` `0` with `results` `[]` and `isError` not `true`; the unbalanced-quote query answers `totalResults` `1` with `isError` not `true`; no answer holds `fts5: syntax error` or `SQLITE_ERROR`; the listed `inputSchema` equals the `search_fts` entry in `tests/harness/pre-split/tools.json`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-search.test.ts` |
| Test function | `DOOR-011-SEARCH-HIT` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the handler returns a static empty result for every query
  - the FTS rows are not written when a document is saved, so the index is disconnected from the save
  - the query matches a hardcoded title instead of the passage index
  - results are returned per passage instead of per document
- **evidence**: api_response (capture required: True)
  - example: the three `search_fts` results
- **build proof** — anything that proves a read-only key finds a saved document by a word in its body, once per document, in the pre-split result shape, and that odd query text is answered and never leaks a database error
  - example: an FTS5 `MATCH` over passages with the query as a bound parameter, grouped by document
- **case 1** — start `search_world` · actor: api_client
  - step: as `srch-reader`, call `search_fts` with query `zqheliograph`
  - must_observe: `structuredContent.totalResults` is `1`
  - must_observe: `results[0]._id` equals the `Heliograph relay` document id and `results[0].title` is `Heliograph relay`
  - must_observe: `results[0].content` contains `Cape Sorrel` and `results[0].score` is a number
  - must_observe: the tool's `inputSchema` equals the `search_fts` entry in `tests/harness/pre-split/tools.json`
  - must_not_observe: `totalResults` `0`
  - must_not_observe: the `Unrelated note` document in `results`
  - must_not_observe: an empty `results` array
- **case 2** — start `search_world` · actor: api_client
  - step: as `srch-reader`, call `search_fts` with query `zqlongmark`
  - must_observe: `totalResults` is `1`: one result per document although 2 passages match
  - must_observe: `results[0]._id` equals the `Long survey` document id
  - must_not_observe: `totalResults` `2`, one result per passage
  - must_not_observe: an empty `results` array
- **case 3** — start `search_world` · actor: api_client
  - step: as `srch-reader`, call `search_fts` with query `zqnothingmatches`
  - step: as `srch-reader`, call `search_fts` with the query `Cape "Sorrel`, which holds one unbalanced quote
  - must_observe: the no-match query answers `totalResults` `0` with `results` `[]` and `isError` not `true`
  - must_observe: the unbalanced-quote query answers with `isError` not `true` and `totalResults` `1`
  - must_not_observe: the text `fts5: syntax error` or `SQLITE_ERROR` in any answer
  - must_not_observe: HTTP `500`
  - must_not_observe: an empty answer: nothing in `structuredContent` for the no-match query

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `totalResults` equals 1 when `srch-reader` searches for `zqheliograph`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |
| TC-2 | The first result's `content` contains `Cape Sorrel` when the query is `zqheliograph`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |
| TC-3 | The `search_fts` `inputSchema` in `tools/list` equals the `search_fts` entry in `tests/harness/pre-split/tools.json` when the tool is listed. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |
| TC-4 | `totalResults` equals 1 when the query `zqlongmark` matches 2 passages of one document. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |
| TC-5 | `results` is an empty array when the query is `zqnothingmatches`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |
| TC-6 | `isError` is not `true` when the query holds one unbalanced double quote. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1441-1456 — today's search_fts: websearch_to_tsquery over documents, limit default 20 and cap 100, the results and totalResults answer
- packages/platform/src/mcp/executor.ts :147-160 — asSearchResultRow: the row keys _id, title, content and score that the door keeps
- packages/platform/src/tools/schemas/search.ts :9-14 — search_fts input and output schemas
- packages/platform/src/tools/schemas/common.ts :51-68 — SearchResultItemSchema and SearchResultsOutputSchema: the pre-split result shape
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :29-29 — FTS5 virtual tables over passages, external-content pattern

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/search.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-search.test.ts (NEW)

**Write scope** (what each allowed write may change)

- packages/archive/src/door/tools/search.ts: the `search_fts` handler and its query-quoting function
- packages/archive/src/door/catalog.ts: one new row, `search_fts`; every existing row stays byte-unchanged
- packages/archive/tests/sprint-01/door-search.test.ts: the one door-lane proof, `DOOR-011-SEARCH-HIT`

**WRITE-PROHIBITED**

- packages/web/** - no cockpit change
- packages/platform/src/mcp/** - the device handler is read, never edited
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - DOOR-004 to DOOR-006 and CFW-007 own them
- packages/archive/src/door/tools/documents.ts - DOOR-010 writes the passages and FTS rows
- packages/archive/migrations/** - DOOR-003 owns the schema
- packages/archive/tests/harness/** - DOOR-016, CLI-102 and DOOR-001 own the harness and the capture

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **provide**: search_fts results in the pre-split shape
- **consume**: passage FTS index (DOOR-003, DOOR-010)
- **consume**: pre-split capture (DOOR-001)
- **consume**: the tool catalog and admission by `archive:read` as DOOR-006 left them
- **consume**: `startDoor()` and `connectClient()` (DOOR-016), `holo()` and `d1Rows()` (CLI-102)
- **boundary_contract**: read-only: archive:read is enough
- **boundary_contract**: the query is a bound parameter, never spliced into SQL

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (FTS5 virtual tables)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md (gate steps 9, 12, 13, 29)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (mcp-planner: design decisions carried; ruling F7)

**Interaction notes**

- READ FIRST, once the earlier waves have landed: `packages/archive/migrations/0001_door_v1.sql` for the FTS5 table and its column names, `src/door/tools/documents.ts` for how DOOR-010 writes passages and FTS rows and builds its answer, and `src/door/catalog.ts` for the row shape.
- TEST SHAPE: one `it()` whose title starts with `DOOR-011-SEARCH-HIT`. Boot one door with `startDoor()`, issue both clients with `holo(['clients', 'issue', …, '--local'], { persistTo })`, save the three documents as `srch-agent` through `connectClient()`, then run the three cases as `srch-reader`. The cases only read, so one world serves all three. Call `stop()` in a `finally` block.
- LONG SURVEY: build 6000 characters from a filler word that is neither `Cape` nor `Sorrel`, with `zqlongmark` once in the first 1000 characters and once in the last 1000. Confirm the fixture with `d1Rows(persistTo, …)` and a `SELECT count(*)` of its passages: the count is at least 2.
- AGGREGATE HAZARD: an FTS5 auxiliary function such as `bm25()` cannot be called inside an aggregate query. Select `rowid` and `rank` in an inner query and group by document outside it. The RED run on workerd shows the SQLite error when this is wrong.
- SCORE: FTS5 `rank` is negative and lower is better. Return its negation, so a higher `score` is a better match, as `ts_rank` was on the device.
- UNBALANCED QUOTE: the device calls `websearch_to_tsquery`, which never raises on odd text. The term-quoting rule in CRITICAL CONSTRAINTS keeps that promise on FTS5, where a raw unbalanced quote is a syntax error.
- SCHEMA PARITY: read `inputSchema` from `listTools()` and compare it by deep equality with the `search_fts` entry parsed from `tests/harness/pre-split/tools.json`.
- EVIDENCE: log each `search_fts` answer with `console.log(JSON.stringify(…))` so the GREEN log holds the three results. Never log a key.
- GATE: steps 9, 12, 13 and 29 call `search_fts` with the run marker and read `totalResults` 1.

**Pattern:**

```ts
// packages/archive/src/door/tools/search.ts
// Table and column names are illustrative: take them from migrations/0001_door_v1.sql.
export function toFtsQuery(text: string): string {
  return text.split(/\s+/).map((t) => t.replaceAll('"', '')).filter(Boolean).map((t) => `"${t}"`).join(' ');
}

export async function searchFts(db: D1Database, input: { query: string; limit?: number }) {
  const match = toFtsQuery(input.query);
  if (!match) return { results: [], totalResults: 0 };
  const limit = Math.min(input.limit ?? 20, 100);
  const { results } = await db
    .prepare(
      `WITH hits AS (SELECT rowid, rank FROM passages_fts WHERE passages_fts MATCH ?1)
       SELECT d.id AS _id, d.title, d.content, -MIN(h.rank) AS score
       FROM hits h JOIN passages p ON p.rowid = h.rowid JOIN documents d ON d.id = p.document_id
       GROUP BY d.id ORDER BY score DESC, d.created_at DESC LIMIT ?2`,
    )
    .bind(match, limit)
    .all();
  return { results, totalResults: results.length };
}
```

**Pattern source:** `packages/platform/src/mcp/executor.ts:1441-1456 (the device handler this ports) and :147-160 (the row keys)`

**Anti-pattern:** Interpolating the query into SQL; passing the caller's text to `MATCH` unquoted; catching the FTS5 error and returning its message; one result per passage; a `LIKE` scan of `documents.content` in place of the index; a hardcoded or static result; `hybrid_search` registered as a stub; a second copy of the catalog row shape; passages or documents seeded by SQL in the test; a mocked D1.

## AGENT INSTRUCTIONS (TDD Flow)

Read the migration, `documents.ts` and `catalog.ts` as the earlier waves left them. Write the test FIRST and run the verify command with no `search_fts` row in the catalog: it must fail at the first search, refused as an unknown tool. Save that RED output under `.tmp/DOOR-011/cycle-1/red/`. Then add the handler and the one catalog row and turn the test GREEN; save the output under `.tmp/DOOR-011/cycle-1/green/`. Never write the handler before its RED is on disk. If the first case finds nothing because the save writes no FTS row, stop and raise a fix task on DOOR-010: do not insert index rows from the test or from this handler.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, no `search_fts` row) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` | fails at the first search: `search_fts` is not in the catalog, so the call is refused as an unknown tool; output saved under `.tmp/DOOR-011/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-011/cycle-1/green/` |
| tool list still uniform | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0: every key sees the same tools and every tool carries a boolean `readOnlyHint` |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file present at this wave still passes |
| no placeholder tool | `grep -c -e hybrid_search -e search_vector packages/archive/src/door/catalog.ts` | prints `0` |
| bound parameter | `grep -c 'MATCH ?' packages/archive/src/door/tools/search.ts` | prints `1` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/search.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-01/door-search.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the `.tmp/DOOR-011/**` logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns tool handlers.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-011/cycle-N/`
- the GREEN log holds the three `search_fts` answers and holds no key
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 proven against the real Worker on `wrangler dev` with local D1, with each negative control failing the stated way
- The `verify` command selects this task's own test file and exactly one test
- The query reaches SQLite only as a bound parameter, and no database error text reaches a caller
- The catalog gains exactly one row, `search_fts`, with scope `archive:read` and `readOnlyHint: true`; no placeholder tool exists
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-010, DOOR-006
- Blocks: DOOR-019

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

CATALOG CHAIN (ruling F7): `catalog.ts` has one writer per wave: DOOR-010, DOOR-006, this task, DOOR-019, DOOR-012, DOOR-014. This task adds one row and changes no other. || SAME WAVE: CFW-007 lands in wave I too and writes `admission.ts`, `wrangler.jsonc` and its own test; no path is shared. || PINNED DECISION (mcp-planner promotion notes): `search_fts` answers an unbalanced quote without an error, as the device does today. || INDEX OWNERSHIP: DOOR-003 creates the FTS5 table and DOOR-010's save writes its rows. If the first case finds nothing because a save writes no FTS row, the fix is in DOOR-010's `documents.ts`, outside this task's write paths: raise it as a fix task and never insert FTS rows from the test. || NOT HERE: `hybrid_search` and `search_vector` wait for the sprint that adds vectors (BFF-101 pins the search rows from the device meanwhile), and tokenizer parity with the Postgres `english` configuration is a later sprint's test. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-011/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-011",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "search_world": {
   "description": "On a fresh archive from `startDoor()`, clients `srch-agent` (archive:read,archive:write) and `srch-reader` (archive:read) issued with the real CLI. As `srch-agent`, three documents saved through `store_document`: `Heliograph relay` (content holds `Cape Sorrel` and the marker `zqheliograph` once), `Long survey` (6000 characters, so the chunker cuts at least 2 passages, with the marker `zqlongmark` once in the first 1000 characters and once in the last 1000), and `Unrelated note` (neither marker, neither `Cape` nor `Sorrel`).",
   "seed_method": "public_api",
   "records": [
    "`documents`: 3 rows",
    "`Long survey`: at least 2 `passages` rows",
    "`srch-reader`: MAY `read`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN three documents saved through `store_document` as `srch-agent`: `Heliograph relay` with the marker `zqheliograph`, `Long survey` whose marker `zqlongmark` falls in 2 passages, and `Unrelated note` WHEN `srch-reader`, a key with `archive:read` only, calls `search_fts` with `zqheliograph`, with `zqlongmark`, with `zqnothingmatches`, and with a query that holds one unbalanced double quote THEN `zqheliograph` answers `totalResults` `1` whose result has `_id` equal to the `Heliograph relay` document id, `title` `Heliograph relay`, a `content` containing `Cape Sorrel` and a numeric `score`; `zqlongmark` answers `totalResults` `1` for the `Long survey` document; `zqnothingmatches` answers `totalResults` `0` with `results` `[]` and `isError` not `true`; the unbalanced-quote query answers `totalResults` `1` with `isError` not `true`; no answer holds `fts5: syntax error` or `SQLITE_ERROR`; the listed `inputSchema` equals the `search_fts` entry in `tests/harness/pre-split/tools.json`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-search.test.ts",
   "test_function": "DOOR-011-SEARCH-HIT",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the handler returns a static empty result for every query",
      "the FTS rows are not written when a document is saved, so the index is disconnected from the save",
      "the query matches a hardcoded title instead of the passage index",
      "results are returned per passage instead of per document"
     ]
    },
    "evidence": {
     "forms": [
      "api_response"
     ],
     "examples": [
      "the three `search_fts` results"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a read-only key finds a saved document by a word in its body, once per document, in the pre-split result shape, and that odd query text is answered and never leaks a database error",
     "examples": [
      "an FTS5 `MATCH` over passages with the query as a bound parameter, grouped by document"
     ]
    },
    "cases": [
     {
      "start_ref": "search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `srch-reader`, call `search_fts` with query `zqheliograph`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`structuredContent.totalResults` is `1`",
        "`results[0]._id` equals the `Heliograph relay` document id and `results[0].title` is `Heliograph relay`",
        "`results[0].content` contains `Cape Sorrel` and `results[0].score` is a number",
        "the tool's `inputSchema` equals the `search_fts` entry in `tests/harness/pre-split/tools.json`"
       ],
       "must_not_observe": [
        "`totalResults` `0`",
        "the `Unrelated note` document in `results`",
        "an empty `results` array"
       ]
      }
     },
     {
      "start_ref": "search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `srch-reader`, call `search_fts` with query `zqlongmark`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`totalResults` is `1`: one result per document although 2 passages match",
        "`results[0]._id` equals the `Long survey` document id"
       ],
       "must_not_observe": [
        "`totalResults` `2`, one result per passage",
        "an empty `results` array"
       ]
      }
     },
     {
      "start_ref": "search_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `srch-reader`, call `search_fts` with query `zqnothingmatches`",
        "as `srch-reader`, call `search_fts` with the query `Cape \"Sorrel`, which holds one unbalanced quote"
       ]
      },
      "end_state": {
       "must_observe": [
        "the no-match query answers `totalResults` `0` with `results` `[]` and `isError` not `true`",
        "the unbalanced-quote query answers with `isError` not `true` and `totalResults` `1`"
       ],
       "must_not_observe": [
        "the text `fts5: syntax error` or `SQLITE_ERROR` in any answer",
        "HTTP `500`",
        "an empty answer: nothing in `structuredContent` for the no-match query"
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
   "description": "`totalResults` equals 1 when `srch-reader` searches for `zqheliograph`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The first result's `content` contains `Cape Sorrel` when the query is `zqheliograph`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The `search_fts` `inputSchema` in `tools/list` equals the `search_fts` entry in `tests/harness/pre-split/tools.json` when the tool is listed.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`totalResults` equals 1 when the query `zqlongmark` matches 2 passages of one document.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`results` is an empty array when the query is `zqnothingmatches`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`isError` is not `true` when the query holds one unbalanced double quote.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-search.test.ts -t DOOR-011-SEARCH-HIT"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/search.ts",
   "packages/archive/src/door/catalog.ts",
   "packages/archive/tests/sprint-01/door-search.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-011",
  "commit_sha": "4f223e356335cbddd3b854a75c0b25afa1b78a55",
  "done": "Implemented DOOR-011 test-first: wrote tests/sprint-01/door-search.test.ts (one it, DOOR-011-SEARCH-HIT) with no implementation, ran the verbatim verify, and captured the contract-predicted RED (exit 1: MCP error -32602 Tool search_fts not found; the world seeded correctly via real CLI-issued clients and the door's own store_document — 3 documents, Long survey cut into 4 passages). Then added packages/archive/src/door/tools/search.ts (toFtsQuery quote-safe FTS5 query builder; searchFts handler: one MATCH over passages_fts with query and limit as bound parameters, ranked CTE grouped by document, -MIN(h.rank) as higher-is-better score, limit default 20 cap 100, generic SEARCH_FAILED refusal carrying no database text) and exactly one catalog row search_fts (archive:read, readOnlyHint true, description 'Full-text search (FTS5) across documents', inputSchema deep-equal to the pre-split capture — probe-verified with the same SDK 1.30.0 conversion endpoint.ts uses). GREEN: the verbatim verify exits 0 with all case observations met (zqheliograph totalResults 1 with title/content/score; zqlongmark 2 passages answering 1 document; zqnothingmatches results [] totalResults 0; unbalanced quote Cape-quote-Sorrel answered totalResults 1, isError not true; no answer holds a database error string; tools/list schema equals the capture; hybrid_search and search_vector absent). All remaining in-scope gates are green: DOOR-006-TOOLS-LIST-STABLE exit 0, pnpm typecheck exit 0, pnpm fallow:boundaries exit 0 (its test-only-dependencies note proven pre-existing via stash/rerun/pop), biome exit 0 on the three paths, grep gates 0 and 1. The full door lane (pnpm -C packages/archive run test:door) exits 1 for exactly one reason outside my three write paths: tests/sprint-01/door-auth.test.ts:120 pins tools/list to [get_document, store_document] and now receives search_fts (1 failed | 15 passed). Per dispatch rule 5 I STOPPED: no commit was made; the three-path work sits uncommitted in the worktree at 3b1abf4bc for the orchestrator to land the pin fix first (DOOR-010 precedent: commit 4092b9c06, a separate post-merge orchestrator commit for the identical interaction).",
  "deviations": [
    "Full-lane gate not met and no commit made: the lane fails only at the out-of-scope door-auth.test.ts:120 pin. Dispatch rule 4 (lane green before commit) and the three-path scope cannot both hold, so rule 5 (STOP on out-of-scope change) governed; the three in-scope files are complete, verified, and left uncommitted for the orchestrator.",
    "GREEN evidence holds two files: the verbatim verify command's log (exit 0, green/vitest-DOOR-011-SEARCH-HIT.log) plus green/vitest-DOOR-011-SEARCH-HIT-answers.log captured with --disableConsoleIntercept, because vitest v4's default reporter suppresses passed-test stdout and the task requires the three search_fts answers in the GREEN evidence."
  ],
  "concerns": [
    "Systemic: DOOR-019, DOOR-012 and DOOR-014 each add a catalog row per ruling F7 and will break the same door-auth.test.ts:120 pin; making that assertion catalog-driven (compare against the rows the catalog exports) would end the one-line-per-wave churn and the scope/lane conflict it creates for every future catalog writer."
  ],
  "findings": [
    "FTS5 aggregate hazard confirmed against workerd: rank cannot be read inside an aggregate, so SELECT_SEARCH_SQL selects rowid and rank in a WITH hits CTE and aggregates outside it (-MIN(h.rank) AS score, grouped by d.id); zqlongmark matched 2 passages of the 4-passage Long survey and answered exactly 1 result for that document.",
    "FTS5 rank is negative lower-is-better; its negation is returned as score so higher is better, mirroring the device's ts_rank ordering (observed scores 1.997 and 3.995 on the zqheliograph and unbalanced-quote queries).",
    "The unbalanced-quote query is answered without error by construction: toFtsQuery strips quotes per term, so the raw unbalanced quote never reaches SQLite; all four answers were string-checked to contain neither 'fts5: syntax error' nor 'SQLITE_ERROR'.",
    "DOOR-006-TOOLS-LIST-STABLE stays green with the third row: every key sees the same tool names and search_fts carries a boolean readOnlyHint true; the reserved-denial path needed no change because endpoint.ts registers by walking the catalog.",
    "The GREEN evidence contains no key material (grep for holo_ and secret: = 0 matches); only tool answers and tool names are logged.",
    "pnpm fallow:boundaries prints a test-only-dependencies note (drizzle-kit, eventsource) with exit 0 on both my tree and the stashed base — pre-existing, unrelated to this diff."
  ],
  "scope_impact": [
    {
      "target": "DOOR-011",
      "found": "catalog.ts carried DOOR-010's two rows (store_document archive:write, get_document archive:read) and nothing read passages_fts; the device handler (packages/platform/src/mcp/executor.ts:1441-1456), row shaper (:147-160), input schema (search.ts:9-14) and the committed capture oracle (tests/harness/pre-split/tools.json search_fts entry) were read as the spec; DOOR-010's door-documents.test.ts supplied the harness/retry patterns",
      "change": "NEW packages/archive/src/door/tools/search.ts: toFtsQuery (split on whitespace, strip every double quote, drop empty terms, wrap each term in quotes) plus the searchFts handler — SELECT_SEARCH_SQL ranks matching passages in a CTE and groups by document outside the aggregate, binds only the quoted query and the limit, defaults limit 20 caps 100, answers {results: [], totalResults: 0} without a query when no term survives, and returns a SEARCH_FAILED refusal whose text names no database internals; catalog.ts: one new row search_fts (archive:read, readOnlyHint true, idempotentHint true, description 'Full-text search (FTS5) across documents', inputSchema searchFtsInputSchema), every existing row byte-unchanged; NEW tests/sprint-01/door-search.test.ts: DOOR-011-SEARCH-HIT on the real wrangler dev door with real CLI-issued srch-agent/srch-reader, three saves through the door's own store_document, four searches as the read-only key, capture-equal tools/list schema, hybrid_search/search_vector asserted absent, callToolWithRetry cited from DOOR-010 per dispatch rule 3 (present but never fired)"
    }
  ],
  "feedback": [
    "Suggested resolution: land the one-line pin fix on the sprint trunk exactly as the DOOR-010 precedent did (commit 4092b9c06 pattern — 'test(door-auth): accept the catalog's tools in the admitted tools/list', adding search_fts at door-auth.test.ts:120), then re-run pnpm -C packages/archive run test:door in this worktree and commit the three staged paths (git add packages/archive/src/door/tools/search.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-01/door-search.test.ts). Every other gate is already green and the evidence is on disk."
  ]
}
```
