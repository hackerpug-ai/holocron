# DOOR-019 — Serve `list_documents` from D1 in the pre-split shape

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: J
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 79404a6baeba91f5ff9a369828b6ef0c2b8e659e
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** After DOOR-011 an agent can save, read and search through the cloud door, but nothing lists the archive. The cockpit's Library and every agent that browses depend on `list_documents`.

**Why it matters.** Risk 7 of the PRD is a silent shape change between the device and the archive: the cockpit's mapper turns any row it cannot read into a bad-gateway screen. Gate step 10 reads the newest document first, keyed `id`, with the three facet arrays, and step 31 expects `list_documents` among the seven tools.

**Current.** At HEAD 4f6ff66ec the device serves `list_documents` from Postgres: a keyset cursor over `(created_at, id)`, one filter fragment shared by the page and the count, archive-wide facets, and a fixed refusal text for a bad cursor (`packages/platform/src/mcp/executor.ts` lines 1715-1819). The archive has the `documents` table (DOOR-003) and no list tool.

**Desired.** One catalog row and one handler that port that behavior to D1: newest first, a cursor, a true total under the same filters, facets on every answer, strict filters, and rows in the shape the cockpit reads. The `writer` field and filter wait for a later sprint.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Register `list_documents` as one new row in `catalog.ts`: scope `archive:read`, `readOnlyHint: true`, and an input schema equal to the `list_documents` entry in `tests/harness/pre-split/tools.json`: `limit` an optional positive integer, `cursor` an optional string, `filters` the strict object with the keys `category`, `researchType`, `status` and `isPublic`.
- MUST: Order rows by `created_at` then `id`, both descending, read `limit + 1` rows (default 50, cap 100), and answer `documents`, `hasMore`, `nextCursor`, `totalCount` and `facets` in `structuredContent`. `nextCursor` is a non-empty string exactly when `hasMore` is true, and `null` otherwise.
- MUST: Build ONE filter fragment with bound parameters and use it in both the page query and the count query, so `totalCount` is the count under the same filters on every page. The keyset predicate joins the page query only.
- MUST: Return `facets` on every answer, the empty page included: the three sorted arrays `category`, `researchType` and `status` of the distinct non-null values in the whole archive, whatever the filters.
- MUST: Key each row `id`, return `isPublic` as a JSON boolean and `createdAt` as a string, and keep the row keys that the `list_documents` sample in `tests/harness/pre-split/` shows.
- NEVER: Strip an unknown key under `filters`: that call answers `isError` `true` and its text names the key.
- NEVER: Echo the caller's cursor or a database message in a refusal: every malformed cursor, the empty string included, answers the fixed text `INVALID_ARGUMENT: cursor is not a list_documents cursor`, decided before any SQL runs.
- NEVER: Add a `writer` row field or a `writer` filter (a later sprint), edit `endpoint.ts`, `admission.ts`, the migration, `packages/web/**` or `packages/platform/src/mcp/**`, or write to D1 from this tool.
- STRICTLY: The proof seeds only through the real CLI and `store_document`, with the three saves 5 ms apart, and reads only through `list_documents` on the real Worker. No mock, no stub, no skipped case, no SQL insert.

## SPECIFICATION

**Objective:** Serve `list_documents` from D1, so that a read-only key pages the archive newest first with a cursor, a true total under the same filters, archive-wide facets and strict filters, in the row shape the cockpit reads.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` exits 0. As `list-reader` with `limit` 2, page 1 holds `List C` then `List B`, each keyed `id` with `isPublic` `false`, with `totalCount` `3`, `hasMore` `true`, a non-empty `nextCursor` and `facets` holding the 3 arrays; page 2 holds `List A` with `nextCursor` `null` and `totalCount` `3`. The `isPublic` true filter answers `0` rows and `totalCount` `0` with the unfiltered `facets.status`. The unknown filter key `tag` answers `isError` `true` naming `tag`, and the cursor `not-a-cursor` answers the fixed text `INVALID_ARGUMENT: cursor is not a list_documents cursor`. Gate step 10 reads the newest document first, keyed `id`, and step 31 lists `list_documents` among the seven tools.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **list_world** (public_api): On a fresh archive from `startDoor()`, clients `list-agent` (archive:read,archive:write) and `list-reader` (archive:read) issued with the real CLI. As `list-agent`, three documents saved one at a time through `store_document`, 5 ms apart: `List A`, then `List B`, then `List C`.
  - `documents`: 3 rows, all `isPublic` false
  - newest: `List C`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A read-only key pages the archive newest first, with a true total, archive-wide facets and strict filters

**GIVEN** three documents saved 5 ms apart through `store_document` as `list-agent`: `List A`, then `List B`, then `List C`, all private  
**WHEN** `list-reader`, a key with `archive:read` only, calls `list_documents` with `limit` 2, again with the returned `nextCursor`, with the `isPublic` filter set to false and then to true, with the unknown filter key `tag`, and with the cursor `not-a-cursor`  
**THEN** page 1 holds `2` rows, `List C` then `List B`, each keyed `id` with `title`, a `status` string, `isPublic` `false` and a `createdAt` string, with `totalCount` `3`, `hasMore` `true`, a non-empty `nextCursor` and `facets` holding the 3 arrays `category`, `researchType` and `status`; page 2 holds `1` row, `List A`, with `nextCursor` `null` and `totalCount` `3`; the `isPublic` false filter answers `3` rows and `totalCount` `3`; the `isPublic` true filter answers `0` rows and `totalCount` `0` with the same `facets.status` as the unfiltered page; the unknown key answers `isError` `true` with a text naming `tag`; the bad cursor answers `isError` `true` with the text `INVALID_ARGUMENT: cursor is not a list_documents cursor`, which does not hold `not-a-cursor`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-list.test.ts` |
| Test function | `DOOR-019-NEWEST-FIRST-PAGES` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the handler returns a static empty page
  - rows come back oldest first or unordered
  - `totalCount` is the page length instead of the count under the same filters
  - unknown filter keys are silently removed instead of refused
- **evidence**: api_response (capture required: True)
  - example: page 1, page 2 and the filtered pages of `list_documents`
- **build proof** — anything that proves a read-only key pages the archive newest first with a cursor, a true total under the same filters, archive-wide facets and strict filters, in the row shape the cockpit reads
  - example: a keyset query ordered by `created_at` then `id`, both descending, with one filter fragment shared by the page and the count
- **case 1** — start `list_world` · actor: api_client
  - step: as `list-reader`, call `list_documents` with `limit` 2
  - step: call it again with `limit` 2 and the returned `nextCursor`
  - must_observe: page 1 `structuredContent.documents` has `2` rows: `List C` then `List B`
  - must_observe: each row is keyed `id`, never `documentId`, and carries `title`, a `status` string, `isPublic` `false` and a `createdAt` string
  - must_observe: page 1 has `totalCount` `3`, `hasMore` `true`, a non-empty string `nextCursor`, and `facets` with the 3 arrays `category`, `researchType` and `status`
  - must_observe: page 2 has `1` row, `List A`, with `nextCursor` `null` and `totalCount` `3`
  - must_not_observe: an empty `documents` array on page 1
  - must_not_observe: `List A` on page 1
  - must_not_observe: a row keyed `documentId`
- **case 2** — start `list_world` · actor: api_client
  - step: as `list-reader`, call `list_documents` with `filters` `{"isPublic": false}`
  - step: call it with `filters` `{"isPublic": true}`
  - must_observe: the `isPublic: false` page has `3` rows and `totalCount` `3`
  - must_observe: the `isPublic: true` page has `0` rows and `totalCount` `0`, and its `facets.status` equals the unfiltered page's `facets.status`
  - must_not_observe: `totalCount` `3` on the `isPublic: true` page
  - must_not_observe: no `facets` on the empty page
- **case 3** — start `list_world` · actor: api_client
  - step: as `list-reader`, call `list_documents` with `filters` `{"tag": "x"}`
  - step: call `list_documents` with `cursor` `not-a-cursor`
  - must_observe: the unknown filter key answers `isError` `true` and its text names `tag`
  - must_observe: the bad cursor answers `isError` `true` with the text `INVALID_ARGUMENT: cursor is not a list_documents cursor`
  - must_not_observe: a page of documents for either call
  - must_not_observe: an empty error text
  - must_not_observe: the caller's text `not-a-cursor` in the error

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | Page 1 holds `List C` then `List B` when `list-reader` calls `list_documents` with `limit` 2. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |
| TC-2 | `totalCount` equals 3 on page 2 when the second call passes the returned `nextCursor`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |
| TC-3 | `totalCount` equals 0 when the `isPublic` filter is true on an archive with no public document. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |
| TC-4 | `facets.status` on the empty filtered page equals `facets.status` on the unfiltered page when the `isPublic` filter is true. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |
| TC-5 | The error text names `tag` when `filters` holds the unknown key `tag`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |
| TC-6 | The error text equals `INVALID_ARGUMENT: cursor is not a list_documents cursor` when `cursor` is `not-a-cursor`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1715-1819 — today's list_documents: keyset cursor, the fixed cursor refusal text, one filter fragment for page and count, facets, hasMore and nextCursor
- packages/platform/src/tools/schemas/documents.ts :78-102 — list_documents input and output schemas: limit is a number, filters is the strict nested object
- packages/platform/src/tools/schemas/common.ts :70-99 — documentFiltersSchema is strict, and documentFacetsSchema has exactly three arrays
- packages/platform/src/search/document-facets.ts :19-37 — archive-wide facets: distinct non-null values, sorted in JS
- packages/web/server/device/mcp.ts :272-360 — mapDeviceRow and the list parser: the row keys and the nextCursor rule the cockpit depends on

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/list.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-list.test.ts (NEW)

**Write scope** (what each allowed write may change)

- packages/archive/src/door/tools/list.ts: the `list_documents` handler with its cursor, filter fragment and facets
- packages/archive/src/door/catalog.ts: one new row, `list_documents`; every existing row stays byte-unchanged
- packages/archive/tests/sprint-01/door-list.test.ts: the one door-lane proof, `DOOR-019-NEWEST-FIRST-PAGES`

**WRITE-PROHIBITED**

- packages/web/** - the cockpit's parser is read, never edited; BFF-001 owns the contract lane
- packages/platform/src/mcp/** - the device handler is read, never edited
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - DOOR-004 to DOOR-006 and CFW-007 own them
- packages/archive/src/door/tools/documents.ts and packages/archive/src/door/tools/search.ts - DOOR-010 and DOOR-011 own them
- packages/archive/migrations/** - DOOR-003 owns the schema
- packages/archive/tests/harness/** - DOOR-016, CLI-102 and DOOR-001 own the harness and the capture

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01
- **provide**: list_documents: newest-first rows, keyset cursor, strict filters, totalCount and archive-wide facets in the pre-split shape, in `structuredContent`
- **consume**: documents table (DOOR-003)
- **consume**: pre-split capture (DOOR-001)
- **consume**: BFF-001's contract lane, run for `list_documents` against the archive under wrangler dev
- **consume**: tool catalog as left by DOOR-011
- **consume**: `startDoor()` and `connectClient()` (DOOR-016), `holo()` (CLI-102)
- **boundary_contract**: read-only: archive:read is enough
- **boundary_contract**: an unknown filter key is refused, never silently stripped
- **boundary_contract**: totalCount is counted under the same filters as the page
- **boundary_contract**: rows are keyed `id`, not `documentId`; `facets` always holds the three arrays `category`, `researchType` and `status`

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 7)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md (gate steps 10, 31)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (trpc-planner: the contract lane command; mcp-planner: open item 2, ruling F7)

**Interaction notes**

- READ FIRST, once the earlier waves have landed: `packages/archive/migrations/0001_door_v1.sql` for the `documents` columns and the stored timestamp format, `src/door/tools/documents.ts` for how DOOR-010 writes `created_at` and builds its answer, and `src/door/catalog.ts` for the row shape.
- TEST SHAPE: one `it()` whose title starts with `DOOR-019-NEWEST-FIRST-PAGES`. Boot one door, issue both clients with the real CLI, save `List A`, `List B` and `List C` as `list-agent` with a 5 ms wait between saves, then run the three cases as `list-reader`. The cases only read, so one world serves all three. Call `stop()` in a `finally` block.
- CURSOR: base64url of the JSON `{c, i}`, where `c` is the last returned row's `created_at` text exactly as D1 stores it and `i` is its id. Before any SQL, check that the value decodes, that both parts are strings, that `c` has the stored timestamp format and that `i` has the id format. Any other input, a non-string and the empty string included, takes the one fixed refusal.
- KEYSET: D1 stores timestamps as TEXT (DOOR-003), so compare with the SQLite row-value form `(created_at, id) < (?, ?)`. The three saves are 5 ms apart, so the stored text orders them; `id` breaks a tie.
- BOOLEAN: D1 returns `is_public` as `0` or `1`. Convert it to a JSON boolean in the row, and bind the `isPublic` filter as `1` or `0`.
- STRICT FILTERS: with the strict `filters` schema, SDK 1.30.0's input gate refuses the key `tag` and names it. Check in the RED run that this arrives as an `isError` result and not as a JSON-RPC error. If it is a JSON-RPC error, parse `filters` in the handler with the same strict schema and return the door's `isError` result naming the key.
- REFUSALS: return both refusals through the `isError` builder in `errors.ts`, as DOOR-010's tools do. A thrown database error must not reach the caller.
- REVIEW GATE: BFF-001's contract lane checks the answer against the cockpit's mapper. Hold a door open by hand on a local archive that has one stored document, and run the cockpit contract lane command in the verification table. With `ORIGIN_CONTRACT_URL` set, that lane checks key names and types only.
- GATE: step 10 reads the newest document first, keyed `id`, with the three facet arrays and a `nextCursor` that is a string or `null`; step 31 lists the tool.

**Pattern:**

```ts
// packages/archive/src/door/tools/list.ts
// Column names are illustrative: take them from migrations/0001_door_v1.sql.
const CURSOR_REFUSED = 'INVALID_ARGUMENT: cursor is not a list_documents cursor';

export async function listDocuments(db: D1Database, input: ListInput) {
  const limit = Math.min(input.limit ?? 50, 100);
  const cursor = decodeCursor(input.cursor); // undefined gives null; anything malformed throws CURSOR_REFUSED before any SQL
  const f = input.filters ?? {};
  const binds = [f.category ?? null, f.researchType ?? null, f.status ?? null, f.isPublic === undefined ? null : Number(f.isPublic)];
  // ONE fragment, used by the page query and by the count query.
  const where = `(?1 IS NULL OR category = ?1) AND (?2 IS NULL OR research_type = ?2)
    AND (?3 IS NULL OR status = ?3) AND (?4 IS NULL OR COALESCE(is_public, 0) = ?4)`;
  const after = cursor ? 'AND (created_at, id) < (?5, ?6)' : ''; // page query only
  const [page, count, facetRows] = await db.batch([
    db
      .prepare(
        `SELECT id, title, content, status, COALESCE(is_public, 0) AS isPublic, date, category,
                research_type AS researchType, created_at AS createdAt
         FROM documents WHERE ${where} ${after}
         ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}`, // an integer computed above, never caller text
      )
      .bind(...binds, ...(cursor ? [cursor.c, cursor.i] : [])),
    db.prepare(`SELECT count(*) AS n FROM documents WHERE ${where}`).bind(...binds),
    db.prepare(FACETS_SQL), // three DISTINCT selects joined by UNION ALL, no filter
  ]);
  const hasMore = page.results.length > limit;
  const rows = page.results.slice(0, limit);
  const last = rows.at(-1);
  return {
    documents: rows.map((row) => ({ ...row, isPublic: Boolean(row.isPublic) })),
    hasMore,
    nextCursor: hasMore && last ? encodeCursor({ c: last.createdAt, i: last.id }) : null,
    totalCount: count.results[0].n,
    facets: toFacets(facetRows.results), // { category, researchType, status }, each sorted
  };
}
```

**Pattern source:** `packages/platform/src/mcp/executor.ts:1715-1819 (the device handler this ports) and packages/platform/src/search/document-facets.ts:19-37 (the facets statement)`

**Anti-pattern:** An offset cursor; a cursor built from a JS `Date`, which drops precision; two separate filter fragments for the page and the count; `totalCount` taken from the page length; facets computed under the filters; a non-strict `filters` object that drops `tag`; the caller's cursor or a D1 message in an error text; rows keyed `documentId`; `isPublic` returned as `0` or `1`; a `writer` field or filter; a static page; documents seeded by SQL in the test.

## AGENT INSTRUCTIONS (TDD Flow)

Read the migration, `documents.ts` and `catalog.ts` as the earlier waves left them. Write the test FIRST and run the verify command with no `list_documents` row in the catalog: it must fail at the first list call, refused as an unknown tool. Save that RED output under `.tmp/DOOR-019/cycle-1/red/`. Then add the handler and the one catalog row and turn the test GREEN; save the output under `.tmp/DOOR-019/cycle-1/green/`. Never write the handler before its RED is on disk. In the RED cycle, record how SDK 1.30.0 reports the unknown filter key (an `isError` result or a JSON-RPC error), because that decides where the strict parse lives. Before review, run the cockpit contract lane gate against a door held open by hand.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, no `list_documents` row) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` | fails at the first list call: `list_documents` is not in the catalog, so the call is refused as an unknown tool; output saved under `.tmp/DOOR-019/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-019/cycle-1/green/` |
| tool list still uniform | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0: every key sees the same tools and every tool carries a boolean `readOnlyHint` |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file present at this wave still passes |
| cockpit contract lane (review gate, door held open by hand) | `ORIGIN_CONTRACT_URL=<door base URL> ORIGIN_CONTRACT_KEY=<door key> ORIGIN_CONTRACT_DOCUMENT_ID=<a stored id> bun test packages/web/e2e/contracts/origin-contract.test.mjs -t 'BFF-001/pins list_documents'` | exit 0: the key names and types of the archive's `list_documents` answer are the ones the cockpit's mapper reads |
| one fixed cursor refusal | `grep -c 'cursor is not a list_documents cursor' packages/archive/src/door/tools/list.ts` | prints `1` |
| no writer field yet | `grep -c writer packages/archive/src/door/tools/list.ts` | prints `0` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/list.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-01/door-list.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the `.tmp/DOOR-019/**` logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns tool handlers; cloudflare-workers-planner and mastra-planner both place this read tool in the first door sprint.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-019/cycle-N/`
- the GREEN log holds page 1, page 2, both filtered pages and both refusals, and holds no key
- the cockpit contract lane output for `list_documents`
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 proven against the real Worker on `wrangler dev` with local D1, with each negative control failing the stated way
- The `verify` command selects this task's own test file and exactly one test
- One filter fragment feeds the page and the count; facets ignore the filters; an unknown filter key is refused by name
- No refusal holds the caller's cursor or a database message
- The catalog gains exactly one row, `list_documents`, with scope `archive:read` and `readOnlyHint: true`
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-011
- Blocks: DOOR-012

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

CATALOG CHAIN (ruling F7): `catalog.ts` has one writer per wave: DOOR-010, DOOR-006, DOOR-011, this task, DOOR-012, DOOR-014. This task adds one row and changes no other. || REVIEW GATE (trpc-planner's note; mcp-planner open item 2): the cockpit contract lane is a verification gate and not this task's proof, because the file is BFF-001's. The task-local proof asserts the same keys from this task's own test file, so it does not wait on that lane. Never print the door key when running it. || WRITER: the `writer` row field and the `writer` filter belong to the sprint that shows the writer in the Library. || ROW KEYS: the device row also carries `content`, `date`, `category` and `researchType`; the capture in `tests/harness/pre-split/` is the oracle for the full key set, and the cockpit requires `id`, `title`, `status`, `isPublic` and `createdAt` (`packages/web/server/device/mcp.ts` lines 272-360). || TIMESTAMP FORMAT: the device cursor checks a Postgres timestamp text. The archive's cursor checks the TEXT format that DOOR-010 writes into `created_at`; a cursor minted by the device is not valid here, and none exists outside a live session. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-019/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-019",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "list_world": {
   "description": "On a fresh archive from `startDoor()`, clients `list-agent` (archive:read,archive:write) and `list-reader` (archive:read) issued with the real CLI. As `list-agent`, three documents saved one at a time through `store_document`, 5 ms apart: `List A`, then `List B`, then `List C`.",
   "seed_method": "public_api",
   "records": [
    "`documents`: 3 rows, all `isPublic` false",
    "newest: `List C`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN three documents saved 5 ms apart through `store_document` as `list-agent`: `List A`, then `List B`, then `List C`, all private WHEN `list-reader`, a key with `archive:read` only, calls `list_documents` with `limit` 2, again with the returned `nextCursor`, with the `isPublic` filter set to false and then to true, with the unknown filter key `tag`, and with the cursor `not-a-cursor` THEN page 1 holds `2` rows, `List C` then `List B`, each keyed `id` with `title`, a `status` string, `isPublic` `false` and a `createdAt` string, with `totalCount` `3`, `hasMore` `true`, a non-empty `nextCursor` and `facets` holding the 3 arrays `category`, `researchType` and `status`; page 2 holds `1` row, `List A`, with `nextCursor` `null` and `totalCount` `3`; the `isPublic` false filter answers `3` rows and `totalCount` `3`; the `isPublic` true filter answers `0` rows and `totalCount` `0` with the same `facets.status` as the unfiltered page; the unknown key answers `isError` `true` with a text naming `tag`; the bad cursor answers `isError` `true` with the text `INVALID_ARGUMENT: cursor is not a list_documents cursor`, which does not hold `not-a-cursor`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-list.test.ts",
   "test_function": "DOOR-019-NEWEST-FIRST-PAGES",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES",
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
      "the handler returns a static empty page",
      "rows come back oldest first or unordered",
      "`totalCount` is the page length instead of the count under the same filters",
      "unknown filter keys are silently removed instead of refused"
     ]
    },
    "evidence": {
     "forms": [
      "api_response"
     ],
     "examples": [
      "page 1, page 2 and the filtered pages of `list_documents`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a read-only key pages the archive newest first with a cursor, a true total under the same filters, archive-wide facets and strict filters, in the row shape the cockpit reads",
     "examples": [
      "a keyset query ordered by `created_at` then `id`, both descending, with one filter fragment shared by the page and the count"
     ]
    },
    "cases": [
     {
      "start_ref": "list_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `list-reader`, call `list_documents` with `limit` 2",
        "call it again with `limit` 2 and the returned `nextCursor`"
       ]
      },
      "end_state": {
       "must_observe": [
        "page 1 `structuredContent.documents` has `2` rows: `List C` then `List B`",
        "each row is keyed `id`, never `documentId`, and carries `title`, a `status` string, `isPublic` `false` and a `createdAt` string",
        "page 1 has `totalCount` `3`, `hasMore` `true`, a non-empty string `nextCursor`, and `facets` with the 3 arrays `category`, `researchType` and `status`",
        "page 2 has `1` row, `List A`, with `nextCursor` `null` and `totalCount` `3`"
       ],
       "must_not_observe": [
        "an empty `documents` array on page 1",
        "`List A` on page 1",
        "a row keyed `documentId`"
       ]
      }
     },
     {
      "start_ref": "list_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `list-reader`, call `list_documents` with `filters` `{\"isPublic\": false}`",
        "call it with `filters` `{\"isPublic\": true}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the `isPublic: false` page has `3` rows and `totalCount` `3`",
        "the `isPublic: true` page has `0` rows and `totalCount` `0`, and its `facets.status` equals the unfiltered page's `facets.status`"
       ],
       "must_not_observe": [
        "`totalCount` `3` on the `isPublic: true` page",
        "no `facets` on the empty page"
       ]
      }
     },
     {
      "start_ref": "list_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `list-reader`, call `list_documents` with `filters` `{\"tag\": \"x\"}`",
        "call `list_documents` with `cursor` `not-a-cursor`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the unknown filter key answers `isError` `true` and its text names `tag`",
        "the bad cursor answers `isError` `true` with the text `INVALID_ARGUMENT: cursor is not a list_documents cursor`"
       ],
       "must_not_observe": [
        "a page of documents for either call",
        "an empty error text",
        "the caller's text `not-a-cursor` in the error"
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
   "description": "Page 1 holds `List C` then `List B` when `list-reader` calls `list_documents` with `limit` 2.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`totalCount` equals 3 on page 2 when the second call passes the returned `nextCursor`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`totalCount` equals 0 when the `isPublic` filter is true on an archive with no public document.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`facets.status` on the empty filtered page equals `facets.status` on the unfiltered page when the `isPublic` filter is true.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The error text names `tag` when `filters` holds the unknown key `tag`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The error text equals `INVALID_ARGUMENT: cursor is not a list_documents cursor` when `cursor` is `not-a-cursor`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-list.test.ts -t DOOR-019-NEWEST-FIRST-PAGES"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/list.ts",
   "packages/archive/src/door/catalog.ts",
   "packages/archive/tests/sprint-01/door-list.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-019",
  "commit_sha": "79404a6baeba91f5ff9a369828b6ef0c2b8e659e",
  "done": "Served list_documents from D1 in the pre-split shape: one new catalog row (scope archive:read, readOnlyHint true, the device registry description, inputSchema deep-equal to the tools.json capture) and src/door/tools/list.ts porting the device handler — newest first over (created_at, id) both descending reading limit+1 (default 50, cap 100), a base64url {c,i} keyset cursor fully validated against the stored TEXT timestamp and UUID formats before any SQL with the one fixed refusal, ONE filter fragment feeding both the page SELECT and count(*) so totalCount is the count under the same filters on every page, archive-wide facets on every answer including the empty one, strict filters refusing unknown keys, isPublic converted from D1's 0/1 to a JSON boolean, and rows carrying exactly the 9 keys the capture sample shows (no writer field). RED run first (tool absent, call refused) at evidence/implementer-cycle-1/red/, GREEN 1 passed against a real wrangler dev door on run-scoped local D1 seeded only via the real holo clients CLI and store_document 5 ms apart, read only through list_documents. Full door lane 9 files green (was 8), DOOR-006 uniformity green, root typecheck and biome clean, fallow:boundaries exit 0 (its 2 test-only-dependencies line is identical on the stashed baseline), committed with hooks green.",
  "deviations": [
    "The GREEN evidence log was captured with the same verify command plus --reporter=verbose: vitest's default reporter redirected to a file omits a passing test's console output, and the task requires the GREEN log to hold page 1, page 2, both filtered pages and both refusals; exit 0 either way"
  ],
  "concerns": [
    "The unknown-filter-key refusal text carries the SDK's own prefix ('MCP error -32602: Input validation error: Invalid arguments for tool list_documents: Unrecognized key: \"tag\" at filters') because the strict parse lives at SDK 1.30.0's input gate, which converts its McpError into an isError tool result — AC satisfied (isError true, names tag), but BFF-001's contract lane should confirm the cockpit tolerates the prefix on this one refusal"
  ],
  "findings": [
    "SDK 1.30.0 reports strict-schema violations as an isError tool RESULT, not a client-thrown JSON-RPC error: server validateToolInput throws McpError(-32602) and mcp.js's catch-all converts it via createToolError, so the strict filters parse correctly lives at the catalog's Zod schema (recorded in the RED log) with the handler's own safeParse as belt-and-braces",
    "D1's parameter accounting requires binds to equal the statement's parameter count (the highest ?N index); an unspliced keyset clause (6 binds against 4 parameters) was rejected with 'D1_ERROR: Wrong number of parameter bindings for SQL query' — fixed by splicing ' AND (created_at, id) < (?5, ?6)' between the shared filter fragment and ORDER BY in the page statement only",
    "D1 local supports SQLite row-value comparison (created_at, id) < (?, ?) (verified by literal test against a throwaway migrated state dir before relying on it)",
    "The capture sample's list rows carry exactly id/title/content/status/isPublic/date/category/researchType/createdAt — no shareToken/shareUrl (unlike get_document) — so the test derives the expected key set from the sample file itself and asserts Object.keys(row).sort() equals it",
    "wrangler dev no longer routes worker console.log into the captured process output (it goes to the Local Explorer observability API), so the debugging pass used a temporary caller-visible DIAG refusal action, fully reverted before commit — the committed LIST_FAILED refusal carries no database text",
    "Port 8791's pidfile/door hygiene held: every failing iteration still stopped its door in finally, and the lane's serial fileParallelism kept boots collision-free"
  ],
  "scope_impact": [
    {
      "target": "DOOR-019",
      "found": "git status shows exactly the three WRITE-ALLOWED paths; catalog.ts diff is +10 lines (one import, one row), every existing row byte-unchanged per CATALOG CHAIN ruling F7",
      "change": "none"
    },
    {
      "target": "DOOR-019",
      "found": "wrangler dev's workerd runs without nodejs_compat, so Node Buffer is undefined in the Worker (the first GREEN attempt failed with 'Buffer is not defined')",
      "change": "cursor codec uses the Web-standard btoa/atob instead of Buffer; no config change"
    }
  ],
  "feedback": []
}
```
