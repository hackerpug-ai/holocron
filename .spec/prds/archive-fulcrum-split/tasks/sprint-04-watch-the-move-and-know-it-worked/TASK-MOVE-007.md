# MOVE-007 — `holo migrate searches` runs the operator's known-answer meaning searches through the new archive's door and on the old system in one run, and says which found their document

> Sprint: [`sprint-04-watch-the-move-and-know-it-worked`](./SPRINT.md) · Sequence: 4 · Wave: B
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 8 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

Proposed By: mastra-planner

## BACKGROUND

**Problem.** Nothing runs a known-answer meaning search on a new archive or compares it with the old system. `bin/holo migrate searches` prints `unknown command: migrate` (observed 2026-11-04 at `fcf04b190`), and no rehearsal archive or door exists yet (`packages/archive/wrangler.jsonc` declares only `env.preview`).

**Why it matters.** UC-MIGR-01 AC-4 and T-MIGR-004 gate the switch on meaning-search parity: each of the operator's 25 searches finds its known document, at least 20 with the same top document as the old system, and one found by a query whose words appear nowhere in the text (11-e2e-testing.md:119-120: one query whose lexical branch has zero hits). MOVE-006's move verdict reads this result. Gate steps 10 and 21 to 25 act it out.

**Current.** The door already answers what the check needs under `archive:read`: `hybrid_search` with `scope: "documents"` returns `documentId` per row (hybrid.ts:426-432) and `search_fts` returns `totalResults` (search.ts, sharing `toFtsQuery` with hybrid's word half), both in `structuredContent`. `@modelcontextprotocol/sdk` 1.30.0 is a root dependency. `clients.ts`'s `doorUrl()` and `readArchiveConfig()` are not exported, and `resolveTarget()` falls through to production when no `--env` is given (clients.ts:284-300). The old system's own document search is `rrfHybridDocumentSearch` (rrf.ts:264-300) with the fleet's `embed` role. LOAD-001 adds `env.rehearsal` with its `DOOR_URL`.

**Desired.** `holo migrate searches --snapshot <dir> --env <name> --searches <file> [--json]` runs every search through the door and on the old system in one run, prints one line per search and a passed or not-passed summary, and exits 0, 1, 2 or 4 by what it found; `runKnownAnswerSearches()` hands MOVE-006 the same result.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Search the new archive only through its deployed door with the official MCP SDK client (`Client` + `StreamableHTTPClientTransport` from `@modelcontextprotocol/sdk` 1.30.0), `Authorization: Bearer <HOLO_ARCHIVE_KEY>` in `requestInit.headers`, calling `hybrid_search` with `{query, scope: "documents", limit: 10}` and reading `structuredContent.results[].documentId`.
- MUST: Take the door address from `doorUrl()` and `readArchiveConfig()`, exported from `packages/platform/src/cli/commands/clients.ts` for the `--env` given, and export `padRow()` from the same file for MOVE-006's table.
- MUST: Make one door call before any old-system search; a refusal (the door's HTTP 401 body `{code, message, action}` read through the transport's `fetch` option, or a tool result with `isError: true`: `KEY_UNKNOWN`, `KEY_REVOKED`, `ROLE_UNAVAILABLE`, `SEARCH_FAILED`, `INVALID_ARGUMENT`) stops the run with exit 4, one line naming the code and `no search was run`, and the next-step line `Issue a new read key with: holo clients issue <new name> --scopes archive:read --env <env>`.
- MUST: Take the old system's answer from `rrfHybridDocumentSearch` over the snapshot's restored cluster with the fleet's `embed` role; when that role does not answer, exit 4 naming the role.
- MUST: For each search also call the door's `search_fts` with the same text and keep `lexical_matches = structuredContent.totalResults`; a search is `found by meaning alone` only when it is found, none of its words (lowercased, split on non-letters) appears in its document's title or text, and `lexical_matches` is 0.
- NEVER: Query D1 or Vectorize directly for the new archive's side, or call any door tool other than `hybrid_search` and `search_fts`.
- NEVER: Count a refused key as misses, relay the door's own action text, or match the SDK's error message text.
- NEVER: Read the key from argv, print it, or write it to a file; it comes only from `HOLO_ARCHIVE_KEY`.
- NEVER: Call `resolveTarget()` without a flag: `--env` is required, and its absence exits 2 naming `--env`.
- STRICTLY: Pass only when every search is found within the door's first 10, at least 80% (20 of 25) share the old system's top document by id, no search the old system answered comes back empty, at least one is found by meaning alone, and at least one has `lexical_matches` of 1 or more; each failing rule is a named clause on the `not passed` line.
- STRICTLY: Read the known-answer file as a plain array `[{"query": "…", "document": "<id or exact title>"}]` and name searches q01, q02 … by file order; refuse before any search, with exit 2 naming the search, a query outside 1 to 512 characters or a title that matches no document or two documents on the old system.
- STRICTLY: Human lines name documents by title; `--json` names them by id with snake_case keys: `door`, `old_system`, `searches[{id, query, document_id, document_title, found_at, new_top, old_top, same_top, lexical_matches, meaning_alone}]`, `found`, `same_top`, `meaning_alone`, `passed`, `reasons`.

## SPECIFICATION

**Objective:** `holo migrate searches` runs each search in the operator's known-answer file on the new archive (through its real door, as an MCP client) and on the old system (its own search code over the snapshot), and reports per search whether the known document was found, whether the top documents agree, and whether it was found by meaning alone.

**Success state:** On the snapshot rehearsal with the operator's 25 searches: `known-answer searches: passed — 25 of 25 found their document on the new archive, <k> of 25 have the old system's top document, <m> found by meaning alone (…)` with k ≥ 20 and m ≥ 1; exit 0. `runKnownAnswerSearches()` gives MOVE-006 the same result for the move verdict.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **empty_rehearsal_with_snapshot** (cli): The fixture snapshot `<run>/snap` (made by the real runner) beside an empty rehearsal archive: the rehearsal stack right after `bin/holo migrate reset --env rehearsal` (LOAD-001), before `holo migrate rehearse` has run; a read key issued on it by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` (reset keeps client keys).
  - rehearsal D1 documents count 0
  - rehearsal bucket 0 objects
  - rehearsal Vectorize index 0 vectors for this archive
- **rehearsed_fixture** (cli): The fixture snapshot copied onto the rehearsal archive by the real runner: starting from an empty rehearsal archive (`bin/holo migrate reset --env rehearsal`, LOAD-001), `bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal` ran every registered stage in order (export, d1-import with the full-text index, r2-upload, embed-queue) to its last line `rehearsal copied — vectors are made in the background; …`, and the test then polled `bin/holo migrate vectors --env rehearsal` until it printed `missing 0, extra 0` (the rehearsal Worker's minute cron makes the vectors through Workers AI into `cf-bge-large-en-v1.5`, about 8 minutes for 200 documents); a read key exists on the rehearsal archive, issued by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` and revoked in afterAll.
  - the rehearsal D1 holds 200 documents and the rehearsal bucket holds 3 objects named by `file_objects.r2_key`
  - the rehearsal Vectorize index holds one vector per migrated passage id
- **known_answers_fixture** (cli): `<run>/known-answers.json` written by the test, shaped `[{"query": "…", "document": "<id or exact title>"}]` and named q01…q05 by file order. The test writes these five, exactly and in this order — it never re-chooses a query for a document: q01 `frugal tariff math` → document 20 `Serving economics of small models` (`00000000-0000-4000-8000-b00000000014`), none of whose words appears in that document's title or text even as a substring; q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18 `Edge Inference Cost Curves` (`00000000-0000-4000-8000-b00000000012`); q03 `Diminishing returns of deep batching` → document 22 (`00000000-0000-4000-8000-b00000000016`); q04 `Vendor price ladders for model APIs` → document 28 (`00000000-0000-4000-8000-b0000000001c`); q05 `Last-writer-wins registers are a trap for structured data` → document 40 (`00000000-0000-4000-8000-b00000000028`). q03–q05 are the exact titles of three other public documents (`SEARCH_CORPUS_PUBLIC_NS`), each naming its own document. Measured on the rehearsed archive 2026-11-08 with a real read key through the real door: all five are inside the door's first 10 rows, each at 1 of 10, and `search_fts` answers 0 passages for q01 and 1 for each of q02–q05.
  - 5 searches
  - exactly 1 search (q01) whose words appear nowhere in its document
- **revoked_key** (cli): A read key on the rehearsal archive issued by `bin/holo clients issue migrate-revoked-<run> --scopes archive:read --env rehearsal` and revoked by `bin/holo clients revoke migrate-revoked-<run> --env rehearsal`; its secret is held only in the test's memory.
  - 1 client row with `revoked_at` set on the rehearsal D1

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Each known-answer search is judged through the new archive's door and on the old system in one run [PRIMARY]

**GIVEN** the fixture snapshot `<run>/snap`, a five-search file `<run>/known-answers.json` written exactly as the FIXTURES block spells it out (q01 `frugal tariff math` → document 20 `Serving economics of small models`, whose title and text hold none of those three words even as a substring; q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18 `Edge Inference Cost Curves`; q03 `Diminishing returns of deep batching` → document 22; q04 `Vendor price ladders for model APIs` → document 28; q05 `Last-writer-wins registers are a trap for structured data` → document 40), a read key in `HOLO_ARCHIVE_KEY` issued by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal`, and the rehearsal archive first empty, then rehearsed by the real runner with its vectors made  
**WHEN** the operator runs `bin/holo migrate searches --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json` on the empty archive and on the rehearsed one (also with `--json`), then with q02 pointed at a real fixture document outside the door's first 10, then with a revoked key, then with q01 removed  
**THEN** the empty archive reads `door:` with the rehearsal `DOOR_URL` and `known-answer searches: not passed — 0 of 5 found their document on the new archive` (exit 1); the rehearsed archive reads `known-answer searches: passed — 5 of 5 found their document on the new archive, <k> of 5 have the old system's top document, 1 found by meaning alone (q01)` with k of 4 or more (exit 0), and its JSON gives q01 `meaning_alone: true` and `lexical_matches: 0`; the moved q02 reads `not found in the first 10` and `not passed — 4 of 5` (exit 1); the revoked key prints one line naming `KEY_REVOKED` and `no search was run` and no count (exit 4); the file without q01 reads `none was found by meaning alone; at least 1 must` (exit 1)

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-MIGR01-parity-searches` |
| Test file | `packages/platform/tests/integration/migrate/known-answers.test.ts` |
| Test function | `FLOW-MIGR01-parity-searches` |
| Tier | `e2e` |
| Verification service | the real `bin/holo` CLI; the new archive is the rehearsal stack's deployed door answering `hybrid_search` and `search_fts` over its real D1, real Vectorize index and real Workers AI `@cf/baai/bge-large-en-v1.5`, reached by the official MCP SDK client with a real read key issued and revoked by `bin/holo clients`; the old system is the old search code (`rrfHybridDocumentSearch`) over the snapshot's restored Postgres with the fleet's real Qwen3 1024-dimension `embed` role |
| Surface policy | `.spec/e2e-policy/migration-runner-surface.json` |
| Verify | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |
| Positive example | after rehearsing the fixture: `known-answer searches: passed — 5 of 5 found their document on the new archive, 5 of 5 have the old system's top document, 1 found by meaning alone (q01)`, exit 0 |
| RED input | today `bin/holo migrate searches ...` prints `unknown command: migrate` and exits 2, and no rehearsal archive or door exists (`packages/archive/wrangler.jsonc` declares only `env.preview`), so no known-answer search for an old-system document can be run on a new archive |

SCENARIO_SUMMARY: A read key runs five known-answer searches on an empty and then a rehearsed archive and reads 0 of 5, then 5 of 5 with q01 found by meaning alone; a wrong known document, a revoked key and a file with no meaning-only search are each refused by name.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `bin/holo migrate searches` reports `0 of 5 found` when the rehearsal archive is empty. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |
| TC-2 | `bin/holo migrate searches` reports `passed — 5 of 5 found` when the fixture has been rehearsed. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |
| TC-3 | q01 `frugal tariff math` is reported `found by meaning alone` when document 20 is in its first 10 results, none of the query's words appears in document 20 even as a substring, and the door's `search_fts` finds 0 passages. | AC-1 | happy_path | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |
| TC-4 | A search whose named document is a real fixture document absent from the door's first 10 is reported `not found` on the loaded archive. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |
| TC-5 | `bin/holo migrate searches` exits 4 naming `KEY_REVOKED` and prints no count when `HOLO_ARCHIVE_KEY` holds a revoked key. | AC-1 | error | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |
| TC-6 | `bin/holo migrate searches` reports `not passed` naming `none was found by meaning alone` when no search in the file is found by meaning alone. | AC-1 | edge_case | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` |

## READING LIST (canonical pattern first)

- packages/platform/src/search/rrf.ts :264-300 — rrfHybridDocumentSearch: the old system's document search and its query-mode embedding
- packages/platform/src/mcp/executor.ts :1475-1530 — the old MCP hybrid_search calls rrfHybridDocumentSearch
- packages/archive/src/door/tools/hybrid.ts :100-112 — the 512-character query cap and the scope enum
- packages/archive/src/door/tools/hybrid.ts :426-432 — document-scope rows carry `documentId`
- packages/archive/src/door/tools/search.ts :84-97 — toFtsQuery: search_fts and hybrid's word half share it, so `totalResults` 0 means the word half found nothing
- packages/archive/src/door/auth.ts :120-200 — the 401 body `{code, message, action}` for KEY_UNKNOWN and KEY_REVOKED
- packages/archive/src/door/endpoint.ts :100-115 — tool results placed in `structuredContent`
- packages/platform/src/cli/commands/clients.ts :284-300 — resolveTarget falls through to production when no --env is given
- packages/platform/src/cli/commands/clients.ts :735-768 — readArchiveConfig and doorUrl, to export
- node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.d.ts :70-85 — `requestInit` and `fetch` transport options
- packages/archive/src/embedding/space.ts :30-60 — EMBEDDING_SPACE_ID cf-bge-large-en-v1.5, model and dimensions
- packages/platform/src/db/fixtures/search-corpus.ts :109-141 — the neighbor block: document 20 `Serving economics of small models` shares none of a query's words as words or substrings, the constraint q01 `frugal tariff math` was chosen against; :1-60 for the corpus's own constraints and document 18's sentence
- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md :114-124 — migration rehearsal gates: meaning-search parity thresholds and the zero-lexical query

## GUARDRAILS

**WRITE-ALLOWED**

- packages/platform/src/migrate/known-answers.ts (NEW)
- packages/platform/src/cli/commands/migrate.ts (MODIFY)
- packages/platform/src/cli/commands/clients.ts (MODIFY)
- packages/platform/tests/integration/migrate/known-answers.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/** - the door's `hybrid_search`, `search_fts` and key check are used as they are
- packages/platform/src/search/rrf.ts and packages/platform/src/mcp/executor.ts - the old system's search code is called, never changed
- packages/platform/src/migrate/source.ts and packages/platform/src/migrate/local-cluster.ts - MOVE-010's reader
- packages/platform/src/migrate/counts.ts and packages/platform/src/migrate/parity.ts - MOVE-006's verdict consumes this task's result
- packages/platform/src/cli/holo.ts - MOVE-010's hand-off

**EXCLUSIVE RESOURCES**: `cf:holocron-archive-rehearsal` — the flow test empties, rehearses and issues keys on the one shared rehearsal stack, so no other task's rehearsal test may run at the same time.

## CAPABILITY CHAIN

- **touches**: CAP-MIGR-01, CAP-EMBD-01
- **prd**: UC-MIGR-01 AC-4; T-MIGR-004; OBL-MIGR01-4; risk 5; risk 21; 11-e2e-testing.md meaning-search parity (≥80% same top document, zero empty-that-wasn't, one zero-lexical query); 00-planning-defaults.md Proof that does not close acceptance (semantic retrieval with zero lexical matches); J-MIGRATION-WATCH parity leg; 11-e2e-testing.md:119-120 one query whose lexical branch has zero hits
- **provide**: `holo migrate searches --snapshot <dir> --env <name> --searches <file> [--json]`, exit 0 passed / 1 not passed / 2 bad input or no `--env` / 4 could not check (door refused the key, or the old side's `embed` role is down)
- **provide**: `runKnownAnswerSearches({snapshot, env, searches})` → per-search {found_at, new_top, old_top, same_top, lexical_matches, meaning_alone} and the rule verdict
- **provide**: `doorUrl()`, `readArchiveConfig()` and `padRow()` exported from `packages/platform/src/cli/commands/clients.ts`
- **consume**: MOVE-010 `openSource(<snapshot dir>)` and the migrate group
- **consume**: the rehearsal door's `hybrid_search` (Sprint 02 TOOL-003) and `search_fts` (Sprint 01 DOOR-011, `totalResults`) answering over the rehearsal archive
- **consume**: Sprint 01 `holo clients issue` / `revoke` with `--env` for the read key on the rehearsal archive
- **consume**: LOAD-001's `env.rehearsal` block in `packages/archive/wrangler.jsonc` (data the door address is read from, not code)
- **consume**: the cloudflare-workers lens's imported and re-embedded corpus on the rehearsal archive (output to search, not code)
- **consume**: the fleet's `embed` role at FLEET_URL for the old system's query vectors
- **boundary_contract**: the new-archive side goes only through the door; the old side only through the old system's own search code
- **boundary_contract**: found = known document id in the first 10 results; same top = same document id at rank 1
- **boundary_contract**: meaning alone = found, no shared word, and 0 passages from the door's `search_fts`
- **boundary_contract**: the key is read from `HOLO_ARCHIVE_KEY` and never printed; a refused key is exit 4, never a miss

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/11-e2e-testing.md (migration rehearsal gates, meaning-search parity)
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md (T-MIGR-004)
- mcp-planner's fusion items 1 to 12 (round `fusion/mcp-planner.part1.json`, cross_lens_notes), folded in by the lead
- frontend-designer wording, sections A3, A6, A7 and H (round `proposals/frontend-designer.part1.json`)

**Interaction notes**

- THE REPORT (gate step 21): header lines `door: https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp` (from `doorUrl()`, never a literal in code or test) and `old system: snapshot <absolute dir>`; one line per search, for example `q01  found at 1 of 10   found by meaning alone   same top document as the old system   "frugal tariff math"`, `q02  found at 4 of 10   top document differs — new archive: "<title>", old system: "<title>"   "<query>"`, `q03  not found in the first 10 — looking for "<title>" (<id>)   "<query>"`; a meaning-only search adds `found by meaning alone` after its place.
- THE SUMMARY (one line): `known-answer searches: passed — 25 of 25 found their document on the new archive, 23 of 25 have the old system's top document, 1 found by meaning alone (q17)`; or `known-answer searches: not passed — 24 of 25 found their document on the new archive (q03 did not); every search must find its document`, with one clause per failing rule naming its bar (`only 19 of 25 have the old system's top document; at least 20 must`, `none was found by meaning alone; at least 1 must`).
- REFUSALS on stderr: `holo migrate: HOLO_ARCHIVE_KEY is not set — no search was run. Issue a read key with: holo clients issue <new name> --scopes archive:read --env rehearsal, then export HOLO_ARCHIVE_KEY=<the secret it prints>.` (exit 2); `holo migrate: the rehearsal door refused the key in HOLO_ARCHIVE_KEY (KEY_REVOKED) — no search was run. Issue a new read key with: holo clients issue <new name> --scopes archive:read --env rehearsal.` (exit 4); `holo migrate: the fleet's embed role does not answer, so the old system's side cannot be searched — no search was compared. Start the home fleet's embed role, then run this again.` (exit 4); `holo migrate: q03 names document <x>, which the old system does not have — no search was run. Fix that line of the known-answer file.` (exit 2).
- EXIT CODES for every `holo migrate` command (lead's fusion ruling): 0 passed, 1 checked and not passed, 2 a malformed request or no `--env`, 4 could not check.
- THE TEST'S DOOR CLIENT for the judged-by-id case is the same SDK client, called from the test to pick a fixture document absent from q02's first 10; the test reads the door address from `packages/archive/wrangler.jsonc`, never a literal `workers.dev` address (the surface policy bans one).

**Pattern:**

```ts
// packages/platform/src/migrate/known-answers.ts
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
const transport = new StreamableHTTPClientTransport(new URL(doorUrl(target, readArchiveConfig())), {
  requestInit: { headers: { Authorization: `Bearer ${key}` } },
  fetch: keepRefusalBody, // reads a 401 {code, message, action} before the SDK turns it into an Error
});
const r = await client.callTool({ name: 'hybrid_search', arguments: { query, scope: 'documents', limit: 10 } });
const ids = r.structuredContent.results.map((row) => row.documentId);
const lexical = (await client.callTool({ name: 'search_fts', arguments: { query } })).structuredContent.totalResults;
```

**Pattern source:** node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.d.ts:70-85 (`requestInit`, `fetch`) and packages/platform/src/search/rrf.ts:264-300 (the old side)

**Anti-pattern:** An old-answers file or any test-only stand-in for the old system; trusting an operator flag for 'no shared words'; judging found by result count; counting a refused key as 25 misses; a literal door address; calling `resolveTarget()` with no `--env`.

## AGENT INSTRUCTIONS (TDD Flow)

Read `clients.ts` (lines 284-300 and 735-768), `hybrid.ts`, `search.ts`, `auth.ts` and `rrf.ts` as they stand. Write `packages/platform/tests/integration/migrate/known-answers.test.ts` first with all five cases under the one token, and write its known-answers file with the five `query`/`document` pairs the FIXTURES block names, verbatim — the test does not choose or adjust a query of its own — and capture the flow's RED with `run_flow.py --expect red`: it fails because `bin/holo migrate searches` prints `unknown command: migrate`. Then export the three functions from `clients.ts`, write `known-answers.ts`, register `searches` in `commands/migrate.ts`, and turn the flow GREEN with its locked command. The fleet's `embed` role must be up for the old side; the test fails closed when it is down and never skips. Revoke the run's own read key in afterAll.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-MIGR01-parity-searches | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-04-watch-the-move-and-know-it-worked --flow FLOW-MIGR01-parity-searches --expect red` | exit non-zero: `bin/holo migrate searches` prints `unknown command: migrate` | the tree as it stands before this task's code, with the test written |
| GREEN AC-1 | `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` | exit 0 | after rehearsing the fixture: `known-answer searches: passed — 5 of 5 found their document on the new archive, 5 of 5 have the old system's top document, 1 found by meaning alone (q01)`, exit 0 |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/platform/src/migrate/known-answers.ts packages/platform/src/cli/commands/migrate.ts packages/platform/src/cli/commands/clients.ts packages/platform/tests/integration/migrate/known-answers.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/platform` imports no code from `packages/archive` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mastra-planner` / implementer `mastra-implementer` / reviewer `mastra-reviewer`
- Rationale: The known-answer comparison is the migration runner's own check (mastra lens); it composes the old system's search code over the snapshot with an MCP SDK client of the rehearsal door, which mcp-planner's withdrawn PAR-001 folded in at fusion.

## EVIDENCE GATES

- the flow's RED capture `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-parity-searches.red.log` and GREEN evidence `.tmp/sprint-04-watch-the-move-and-know-it-worked/e2e-evidence/FLOW-MIGR01-parity-searches.json`, holding the door address printed in the header and no key
- the revoked-key case's stderr and exit code 4, and the run's own read key revoked at the end
- no stub, no mock, no skipped test, no old-answers file and no fake success anywhere in the diff
- integration obligation `IO-FLOW-MIGR01-parity-searches` (post-integration, mandatory): The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t "FLOW-MIGR01-parity-searches"` exits 0 on the trunk, with the rehearsed fixture reading `known-answer searches: passed — 5 of 5 found their document on the new archive` and q01 found by meaning alone, and the revoked key exiting 4 with no count. Available after: LOAD-001, LOAD-002, LOAD-004, LOAD-005, MOVE-005, MOVE-006, MOVE-007, MOVE-010, MOVE-011, SHR-001.

## REVIEW CRITERIA

- The flow ran the real `bin/holo` CLI against the rehearsal stack's deployed door (real D1, Vectorize and Workers AI) and the old search code over a real restored Postgres with the fleet's real `embed` role; each negative control fails the stated way
- `known-answers.ts` reaches the new archive only through the SDK client and calls only `hybrid_search` and `search_fts`; `grep` finds no D1 or Vectorize access in it
- `clients.ts` changes only by exporting `doorUrl()`, `readArchiveConfig()` and `padRow()`; `holo clients` behaves as before
- A refused key exits 4 with no count; a missing `--env` exits 2; the key never appears in output or evidence
- Standing reviewer `security-reviewer` reviews alongside `mastra-reviewer`: the read key lives only in `HOLO_ARCHIVE_KEY`, and the door's action text is never relayed
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** MOVE-010 (the reader of the snapshot's restored cluster and the migrate group)
- **Blocks:** MOVE-006

## CODING STANDARDS

- AGENTS.md
- biome.json
- lefthook.yml
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE-COMMON.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/mcp-rules/testing.md

## NOTES

OPEN OWNER QUESTION (not answered; the run asks it before it starts): question 1, the operator's ~25 known-answer searches in `~/known-answers.json`, whether 'among the first 10 results' is the right depth for found, and whether the file stays only on his Mac. The task-level proof uses the five-search fixture file; only the gate (steps 10 and 21 to 25) needs the operator's file.

FUSION F1 (2026-11-04): this task is the single PRIMARY owner of FLOW-MIGR01-parity-searches; mcp-planner withdrew PAR-001 and its content is folded in here (SDK door client, exported door address, door-first refusal, the `search_fts` word leg, the not-vacuous rule, the 512-character check, the revoked-key and judged-by-id cases). F9: there is no stand-in anywhere; the old side runs for real in the same run and fails closed (exit 4).

LEAD RULINGS: a refused key exits 4 ('could not check'), not 1; the known-answer file carries no `noSharedWords` marker because the runner measures meaning-alone itself; `--json` keys are snake_case.

SIZE: 8 points with split_check triggered — the same-top rule needs the old system's and the new archive's answers from one run over one instant, so the door leg cannot be cut out without bringing back the old-answers file.

DEBT `S01-caveat-KEY_REVOKED-action-text` stays declined: this task prints only the code and its own next-step line, and its key names carry no space, so the door's faulty re-issue hint never reaches the operator.

GATE STEPS: 10, 21, 22, 23, 24 and 25 act out FLOW-MIGR01-parity-searches; step 9 issues the read key with the existing `holo clients issue`.

## Amendments

AMENDMENT 1 (2026-11-08) — the q01 fixture datum, not the rule. Source: the blocked report `.kb-run-sprint/sprint-04-watch-the-move-and-know-it-worked/MOVE-007/cycle-1.blocked-clean.json` and decision item `MOVE-007:blocked:1:scope_impact:0:b3c08cfabb713dd463a27f6f4bbd06c55178897640da67def7e823cbca422d2f` (revise, concrete=yes, failed-review=no, inside-sprint=yes, human-call=no, claim-real=yes). The first cycle implemented the contract correctly and blocked on one unmeetable fixture premise: measured on the rehearsed archive (200 documents, 220 passages, vectors complete, the real rehearsal door, `@cf/baai/bge-large-en-v1.5`), the old q01 text `cost per token across providers` put document 20 at 14 of 100 while `search_fts` answered totalResults 1 — one passage in document 18 `Edge Inference Cost Curves` carries all five words — so found-within-10 and `lexical_matches = 0` could not both hold for that query on that corpus. The corpus docstring only ever guaranteed that the named document shares no query word (as a word or a substring); it never guaranteed a zero archive-wide lexical count, so the fixture was stronger than the data.

What changed: q01's query is now `frugal tariff math` → document 20 `Serving economics of small models` (`00000000-0000-4000-8000-b00000000014`), and the five searches are spelled out with their documents, ids and titles in the FIXTURES block, the AC-1 GIVEN, TC-3 and the test instruction so the test cannot invent another q01. Measured 2026-11-08 against the live rehearsal door with a read key issued and revoked by `bin/holo clients`: `frugal tariff math` puts document 20 at 1 of 10 with `search_fts` totalResults 0, and none of its three words appears in document 20's title or body even as a substring; q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18 at 1 of 10 with totalResults 1; q03 `Diminishing returns of deep batching` → document 22 at 1 of 10 with totalResults 1; q04 `Vendor price ladders for model APIs` → document 28 at 1 of 10 with totalResults 1; q05 `Last-writer-wins registers are a trap for structured data` → document 40 at 1 of 10 with totalResults 1. That is 5 of 5 found, exactly 1 found by meaning alone (q01), and 4 searches with a word match on the door.

What did NOT change: the archive-wide `lexical_matches = 0` rule, the "no shared word" rule (lowercased, split on non-letters, matched against the named document's title and text), the ≥ 80 % same-top rule, every other STRICTLY clause, the five-search count, q02–q05, the "exactly 1 search whose words appear nowhere in its document" property, every expected output line, exit code and clause sentence, the WRITE-ALLOWED set, gate steps 10 and 21–25, the flow id and the flow's `run_cmd`. The implementer's alternative offer — dropping the archive-wide zero-lexical bar — was rejected: the gate keeps proving what it proves. The implementation needed no code change; the empty-archive case, the judged-by-id case, the revoked-key case and the no-meaning-alone case all behaved exactly as the contract states in cycle 1.

Note for the next reader: the corpus fixture guards document 20's neighbour block for the five ORIGINAL query words only (`SEARCH_CORPUS_QUERY_WORDS`). The new q01 is not covered by that authored guarantee, so its no-shared-word property rests on the run itself: the runner measures the shared words from the old system's own document text, so a corpus change that broke it would fail the flow loudly rather than pass quietly. Also in scope of the same fix but not changed here: MOVE-006 and MOVE-008 carry the same q01 sentence in their own fixture blocks and pass `--searches` into parity; their planners need the same datum before their flows can go green.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "MOVE-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "empty_rehearsal_with_snapshot": {
   "description": "The fixture snapshot `<run>/snap` (made by the real runner) beside an empty rehearsal archive: the rehearsal stack right after `bin/holo migrate reset --env rehearsal` (LOAD-001), before `holo migrate rehearse` has run; a read key issued on it by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` (reset keeps client keys).",
   "seed_method": "cli",
   "records": [
    "rehearsal D1 documents count 0",
    "rehearsal bucket 0 objects",
    "rehearsal Vectorize index 0 vectors for this archive"
   ]
  },
  "rehearsed_fixture": {
   "description": "The fixture snapshot copied onto the rehearsal archive by the real runner: starting from an empty rehearsal archive (`bin/holo migrate reset --env rehearsal`, LOAD-001), `bin/holo migrate rehearse --dataset fixture --snapshot <run>/snap --env rehearsal` ran every registered stage in order (export, d1-import with the full-text index, r2-upload, embed-queue) to its last line `rehearsal copied — vectors are made in the background; …`, and the test then polled `bin/holo migrate vectors --env rehearsal` until it printed `missing 0, extra 0` (the rehearsal Worker's minute cron makes the vectors through Workers AI into `cf-bge-large-en-v1.5`, about 8 minutes for 200 documents); a read key exists on the rehearsal archive, issued by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal` and revoked in afterAll.",
   "seed_method": "cli",
   "records": [
    "the rehearsal D1 holds 200 documents and the rehearsal bucket holds 3 objects named by `file_objects.r2_key`",
    "the rehearsal Vectorize index holds one vector per migrated passage id"
   ]
  },
  "known_answers_fixture": {
   "description": "`<run>/known-answers.json` written by the test, shaped `[{\"query\": \"…\", \"document\": \"<id or exact title>\"}]` and named q01…q05 by file order. The test writes these five, exactly and in this order — it never re-chooses a query for a document: q01 `frugal tariff math` → document 20 `Serving economics of small models` (`00000000-0000-4000-8000-b00000000014`), none of whose words appears in that document's title or text even as a substring; q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18 `Edge Inference Cost Curves` (`00000000-0000-4000-8000-b00000000012`); q03 `Diminishing returns of deep batching` → document 22 (`00000000-0000-4000-8000-b00000000016`); q04 `Vendor price ladders for model APIs` → document 28 (`00000000-0000-4000-8000-b0000000001c`); q05 `Last-writer-wins registers are a trap for structured data` → document 40 (`00000000-0000-4000-8000-b00000000028`). q03–q05 are the exact titles of three other public documents (`SEARCH_CORPUS_PUBLIC_NS`), each naming its own document. Measured on the rehearsed archive 2026-11-08 with a real read key through the real door: all five are inside the door's first 10 rows, each at 1 of 10, and `search_fts` answers 0 passages for q01 and 1 for each of q02–q05.",
   "seed_method": "cli",
   "records": [
    "5 searches",
    "exactly 1 search (q01) whose words appear nowhere in its document"
   ]
  },
  "revoked_key": {
   "description": "A read key on the rehearsal archive issued by `bin/holo clients issue migrate-revoked-<run> --scopes archive:read --env rehearsal` and revoked by `bin/holo clients revoke migrate-revoked-<run> --env rehearsal`; its secret is held only in the test's memory.",
   "seed_method": "cli",
   "records": [
    "1 client row with `revoked_at` set on the rehearsal D1"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the fixture snapshot `<run>/snap`, a five-search file `<run>/known-answers.json` written exactly as the FIXTURES block spells it out (q01 `frugal tariff math` → document 20 `Serving economics of small models`, whose title and text hold none of those three words even as a substring; q02 `Batch size above 32 stops improving throughput on the smaller node` → document 18 `Edge Inference Cost Curves`; q03 `Diminishing returns of deep batching` → document 22; q04 `Vendor price ladders for model APIs` → document 28; q05 `Last-writer-wins registers are a trap for structured data` → document 40), a read key in `HOLO_ARCHIVE_KEY` issued by `bin/holo clients issue migrate-<run> --scopes archive:read --env rehearsal`, and the rehearsal archive first empty, then rehearsed by the real runner with its vectors made WHEN the operator runs `bin/holo migrate searches --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json` on the empty archive and on the rehearsed one (also with `--json`), then with q02 pointed at a real fixture document outside the door's first 10, then with a revoked key, then with q01 removed THEN the empty archive reads `door:` with the rehearsal `DOOR_URL` and `known-answer searches: not passed — 0 of 5 found their document on the new archive` (exit 1); the rehearsed archive reads `known-answer searches: passed — 5 of 5 found their document on the new archive, <k> of 5 have the old system's top document, 1 found by meaning alone (q01)` with k of 4 or more (exit 0), and its JSON gives q01 `meaning_alone: true` and `lexical_matches: 0`; the moved q02 reads `not found in the first 10` and `not passed — 4 of 5` (exit 1); the revoked key prints one line naming `KEY_REVOKED` and `no search was run` and no count (exit 4); the file without q01 reads `none was found by meaning alone; at least 1 must` (exit 1)",
   "flow_ref": "FLOW-MIGR01-parity-searches",
   "test_file": "packages/platform/tests/integration/migrate/known-answers.test.ts",
   "test_function": "FLOW-MIGR01-parity-searches",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "after rehearsing the fixture: `known-answer searches: passed — 5 of 5 found their document on the new archive, 5 of 5 have the old system's top document, 1 found by meaning alone (q01)`, exit 0",
   "red_input": "today `bin/holo migrate searches ...` prints `unknown command: migrate` and exits 2, and no rehearsal archive or door exists (`packages/archive/wrangler.jsonc` declares only `env.preview`), so no known-answer search for an old-system document can be run on a new archive",
   "test_tier": "e2e",
   "verification_service": "the real `bin/holo` CLI; the new archive is the rehearsal stack's deployed door answering `hybrid_search` and `search_fts` over its real D1, real Vectorize index and real Workers AI `@cf/baai/bge-large-en-v1.5`, reached by the official MCP SDK client with a real read key issued and revoked by `bin/holo clients`; the old system is the old search code (`rrfHybridDocumentSearch`) over the snapshot's restored Postgres with the fleet's real Qwen3 1024-dimension `embed` role",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/migration-runner-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "the real `bin/holo` CLI; the new archive is the rehearsal stack's deployed door answering `hybrid_search` and `search_fts` over its real D1, real Vectorize index and real Workers AI `@cf/baai/bge-large-en-v1.5`, reached by the official MCP SDK client with a real read key issued and revoked by `bin/holo clients`; the old system is the old search code (`rrfHybridDocumentSearch`) over the snapshot's restored Postgres with the fleet's real Qwen3 1024-dimension `embed` role",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the searches run against the old system for both sides, so the empty rehearsal archive still reports `5 of 5 found`",
      "found is judged by result count instead of the known document's id, so a wrong known document on a loaded archive still reads found",
      "meaning-alone is trusted from the query instead of measured, so a search whose words do appear in its document counts",
      "the no-shared-words count ignores the door's `search_fts` answer, so a stemmed match (`providers` against `provider`) counts as meaning alone",
      "a refused key is counted as five misses, so a revoked key prints `0 of 5 found` instead of naming `KEY_REVOKED`",
      "the report is canned, so it does not name the rehearsal door address it searched"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "api_response"
     ],
     "examples": [
      "`known-answer searches: passed — 5 of 5 found their document on the new archive`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each known-answer search is run on the new archive through its real door and on the old system's own search over the same data, and that found, same top and no shared words are judged per search from the real answers",
     "examples": [
      "an MCP SDK client calling the rehearsal door's hybrid_search and search_fts plus rrfHybridDocumentSearch over the snapshot"
     ]
    },
    "cases": [
     {
      "start_ref": "empty_rehearsal_with_snapshot",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate searches --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json` with the five-search file"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 1",
        "`known-answer searches: not passed — 0 of 5 found their document on the new archive`",
        "each of q01–q05 named with `not found in the first 10`",
        "the header line `door:` followed by the rehearsal environment's `DOOR_URL` read from `packages/archive/wrangler.jsonc`"
       ],
       "must_not_observe": [
        "`5 of 5 found`",
        "exit code 0"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo migrate searches --snapshot <run>/snap --env rehearsal --searches <run>/known-answers.json`",
        "the same command with `--json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 0",
        "`known-answer searches: passed — 5 of 5 found their document on the new archive`",
        "q01 `found at <n> of 10` with n of 10 or better and `found by meaning alone`",
        "q02 found document 18",
        "at least 4 of 5 lines with `same top document as the old system`",
        "`1 found by meaning alone (q01)`",
        "in the JSON, q01 has `meaning_alone: true` and `lexical_matches: 0`, and at least one other search has `lexical_matches` of 1 or more"
       ],
       "must_not_observe": [
        "`0 of 5 found`",
        "`not found`",
        "an empty result for a search the old system answered"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "ask the rehearsal door (MCP SDK client, `hybrid_search`, `scope: documents`, `limit: 10`) for q02's query and pick a fixture document id absent from those 10 rows",
        "rewrite q02's `document` to that id and run the same `bin/holo migrate searches` command"
       ]
      },
      "end_state": {
       "must_observe": [
        "q02 `not found in the first 10`",
        "`known-answer searches: not passed — 4 of 5 found their document on the new archive (q02 did not)`"
       ],
       "must_not_observe": [
        "`5 of 5 found`",
        "exit code 0"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`bin/holo clients issue migrate-revoked-<run> --scopes archive:read --env rehearsal`, then `bin/holo clients revoke migrate-revoked-<run> --env rehearsal`",
        "run the same `bin/holo migrate searches` command with `HOLO_ARCHIVE_KEY` set to that revoked key's secret"
       ]
      },
      "end_state": {
       "must_observe": [
        "exit code 4",
        "one line naming `KEY_REVOKED` and `no search was run`"
       ],
       "must_not_observe": [
        "`of 5 found`",
        "`not found`",
        "a `q01` line",
        "exit code 0",
        "exit code 1"
       ]
      }
     },
     {
      "start_ref": "rehearsed_fixture",
      "action": {
       "actor": "cli_user",
       "steps": [
        "remove q01 (the meaning-alone search) from the file and run the same command with the remaining four"
       ]
      },
      "end_state": {
       "must_observe": [
        "`known-answer searches: not passed — 4 of 4 found their document on the new archive`",
        "`none was found by meaning alone; at least 1 must`"
       ],
       "must_not_observe": [
        "`found by meaning alone (`",
        "exit code 0"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`bin/holo migrate searches` reports `0 of 5 found` when the rehearsal archive is empty.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "`known-answer searches: not passed — 0 of 5 found their document on the new archive` and exit 1 on the emptied rehearsal archive"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`bin/holo migrate searches` reports `passed — 5 of 5 found` when the fixture has been rehearsed.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "`known-answer searches: passed — 5 of 5 found their document on the new archive, 5 of 5 have the old system's top document, 1 found by meaning alone (q01)`"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "q01 `frugal tariff math` is reported `found by meaning alone` when document 20 is in its first 10 results, none of the query's words appears in document 20 even as a substring, and the door's `search_fts` finds 0 passages.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "`q01  found at 1 of 10  found by meaning alone  same top document as the old system` and JSON `\"lexical_matches\": 0`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A search whose named document is a real fixture document absent from the door's first 10 is reported `not found` on the loaded archive.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "`q02  not found in the first 10` and `known-answer searches: not passed — 4 of 5 found their document on the new archive (q02 did not)`"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`bin/holo migrate searches` exits 4 naming `KEY_REVOKED` and prints no count when `HOLO_ARCHIVE_KEY` holds a revoked key.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "one stderr line naming `KEY_REVOKED` and `no search was run`, no `q01` line, exit 4"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`bin/holo migrate searches` reports `not passed` naming `none was found by meaning alone` when no search in the file is found by meaning alone.",
   "maps_to_ac": "AC-1",
   "verify": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"",
   "positive_example": "with q01 removed: `known-answer searches: not passed — 4 of 4 found their document on the new archive; none was found by meaning alone; at least 1 must`"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/platform/src/migrate/known-answers.ts (NEW)",
   "packages/platform/src/cli/commands/migrate.ts (MODIFY)",
   "packages/platform/src/cli/commands/clients.ts (MODIFY)",
   "packages/platform/tests/integration/migrate/known-answers.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/** - the door's `hybrid_search`, `search_fts` and key check are used as they are",
   "packages/platform/src/search/rrf.ts and packages/platform/src/mcp/executor.ts - the old system's search code is called, never changed",
   "packages/platform/src/migrate/source.ts and packages/platform/src/migrate/local-cluster.ts - MOVE-010's reader",
   "packages/platform/src/migrate/counts.ts and packages/platform/src/migrate/parity.ts - MOVE-006's verdict consumes this task's result",
   "packages/platform/src/cli/holo.ts - MOVE-010's hand-off"
  ]
 },
 "exclusive_resources": [
  "cf:holocron-archive-rehearsal"
 ],
 "integration_obligations": [
  {
   "id": "IO-FLOW-MIGR01-parity-searches",
   "owner_task_id": "MOVE-007",
   "flow_ref": "FLOW-MIGR01-parity-searches",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when `PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\"` exits 0 on the trunk, with the rehearsed fixture reading `known-answer searches: passed — 5 of 5 found their document on the new archive` and q01 found by meaning alone, and the revoked key exiting 4 with no count.",
   "available_after": [
    "LOAD-001",
    "LOAD-002",
    "LOAD-004",
    "LOAD-005",
    "MOVE-005",
    "MOVE-006",
    "MOVE-007",
    "MOVE-010",
    "MOVE-011",
    "SHR-001"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/platform/src/migrate/known-answers.ts",
    "packages/platform/src/cli/commands/migrate.ts",
    "packages/platform/src/cli/commands/clients.ts",
    "packages/platform/tests/integration/migrate/known-answers.test.ts",
    "packages/platform/src/search/rrf.ts",
    "packages/archive/src/door/tools/hybrid.ts",
    "packages/archive/src/door/tools/search.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "MOVE-007",
     "flow_ref": "FLOW-MIGR01-parity-searches",
     "command": "PLATFORM_IT=1 pnpm vitest run --project integration packages/platform/tests/integration/migrate/known-answers.test.ts -t \"FLOW-MIGR01-parity-searches\""
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "MOVE-007",
  "commit_sha": "1033cc89181a3eb43c6ce556b37035c85b08e394",
  "done": "Rewrote the lane's known-answer fixture to the planner's amended datum: the five query/document pairs are now spelled out verbatim from the task's FIXTURES block (q01 `frugal tariff math` → document 20 `Serving economics of small models`, q02 → document 18, q03/q04/q05 by their exact titles for documents 22/28/40) instead of deriving three of them, with the three title-named lines checked against the committed corpus before the file is written, the JSON assertion pinning the five judged pairs in file order, and the old-side case measuring the new q01's shared words against the restored Postgres. No production code changed — the amendment said none was needed, and that held. I ran the AC-1 verify verbatim against the real rehearsal door (real D1, real Vectorize, real Workers AI cf-bge-large-en-v1.5, real read key issued and revoked by bin/holo clients) and the old search code over the snapshot's restored Postgres 18 with the fleet's real qwen3-embedding role: 5 tests passed, exit 0. The run watched the empty archive read 0 of 5 (exit 1) with five `not found in the first 10` lines and the rehearsal DOOR_URL header, the rehearsed archive read `passed — 5 of 5 found their document on the new archive, 5 of 5 have the old system's top document, 1 found by meaning alone (q01)` (exit 0) with every search at 1 of 10 and q01 lexical_matches 0 / meaning_alone true, the moved q02 read `not found in the first 10` and `4 of 5` (exit 1), the revoked key printed one KEY_REVOKED line with `no search was run` and no count (exit 4), and the file without q01 read `none was found by meaning alone; at least 1 must` (exit 1). The locked flow then ran green with --timeout 3600: exit 0, artifact_fresh True, surface_ok True, coldboot_ok True, red_proof_ok True, dirty false. Gates pnpm typecheck, pnpm lint, tsgo -p packages/platform/tsconfig.src.json, pnpm fallow:boundaries and the four-file biome check all exit 0.",
  "deviations": [
    "Only the test file changed this cycle; the implementation from the earlier cycles (known-answers.ts, commands/migrate.ts, clients.ts) is untouched, exactly as the amendment predicted.",
    "RED reused: `implementer-cycle-2/red/FLOW-MIGR01-parity-searches.red.log` was copied byte-for-byte to `implementer-cycle-3/red/` and is the file this cycle's gate accepted as red_proof_ok=True. It shows the pre-implementation failure `holo migrate: unknown subcommand 'searches'` (exit 1, expected 2 to be 1). It honestly describes this candidate because it captures the same test surface before the command existed; the fixture datum change cannot produce a new RED.",
    "The q01 premise RED (old datum at rank 14 of 100 with lexical 1) is cited from `.kb-run-sprint/.../cycle-1.blocked-clean.json`, not re-run, because re-making it would require reverting the planner's amendment.",
    "The AC-1 run's per-case artifact (`.tmp/<sprint>/e2e-evidence/FLOW-MIGR01-parity-searches.json`) was transcribed verbatim into `green/AC-1.verify.cases.txt` before `run_flow.py` replaced that path with its own receipt; the machine receipt from the gate run is kept as `green/FLOW-MIGR01-parity-searches.receipt.json`.",
    "q03–q05 name their documents by exact title rather than id, which the FIXTURES block allows and describes ('q03–q05 are the exact titles of three other public documents'); each title is checked against the committed corpus at run time so a corpus change fails loudly.",
    "`pnpm lint` was run whole-tree as the prompt asks (it exits 0); the task's own lint gate (biome on the four files) was also run and reports 'Checked 4 files, no fixes applied', exit 0."
  ],
  "concerns": [
    "MOVE-006 and MOVE-008 carry the same q01 sentence in their own fixture blocks (the amendment says so and passes --searches into parity); their flows stay red until their planners take the revised datum. Note for them: q01 is `frugal tariff math` → 00000000-0000-4000-8000-b00000000014.",
    "The new q01's no-shared-word property is not covered by the corpus's authored guarantee (`SEARCH_CORPUS_QUERY_WORDS` still lists the five original words), so it rests on the run's own measurement of the old system's document text; a corpus edit that broke it fails the flow loudly rather than passing quietly.",
    "The rehearsal stack is one exclusive resource: two concurrent MOVE flows would empty each other's archive, so the orchestrator must keep serializing `cf:holocron-archive-rehearsal`.",
    "Each full lane run empties and reheats the shared rehearsal archive (about 15 minutes); a re-run needs the same DATABASE_URL and short TMPDIR or `migrate vectors` fails with a missing inference_telemetry relation."
  ],
  "findings": [
    "Measured this run on the rehearsed archive: all five searches landed at 1 of 10, same_top 5 of 5, q01 lexical_matches 0 with meaning_alone true, q02–q05 lexical_matches 1 each; `vectors: 220 of 220 passages, missing 0, extra 0` on cf-bge-large-en-v1.5, namespace ns-bf7c74c2-07b7-417d-a665-f1dda93fa280.",
    "The test's declared artifact line names the door read from `packages/archive/wrangler.jsonc` (`door: https://holocron-archive-rehearsal.justin-d51.workers.dev/mcp`) and the snapshot directory the real runner made, and no key appears in any captured stream.",
    "The judged-by-id case picked `00000000-0000-4000-8000-b00000000001` (`E2E Document 1 (research)`) as a real fixture document outside q02's first 10, asked the door with the same SDK client, and got `q02  not found in the first 10` with `4 of 5`.",
    "`bin/holo clients list --env rehearsal` afterwards shows every `migrate-<pid>` and `migrate-revoked-<pid>` row with a REVOKED date, including this run's, so afterAll revoked both keys.",
    "The empty-archive case names all five searches and every failing clause by name (including `q01…q05 came back empty though the old system answered; no search may come back empty`), which is the not-vacuous rule doing its job."
  ],
  "scope_impact": [
    {
      "target": "TASK-MOVE-007",
      "found": "The contract's original q01 datum (`cost per token across providers` → document 20) was measured at rank 14 of 100 with the door's search_fts answering 1, so found-within-10 and lexical_matches 0 could not both hold; the code was right and only the fixture was unmeetable.",
      "change": "The planner's AMENDMENT 1 replaced q01 with `frugal tariff math` → document 20 and spelled out all five pairs; this cycle wrote those five pairs verbatim, so the fixture now matches the data and the flow passes with no code change."
    },
    {
      "target": "GATE:FLOW-MIGR01-parity-searches",
      "found": "The flow's gate was red because `holo migrate searches` did not exist, and red again on the old q01 premise; the gate receipt now records red_proof_ok True and exit_code 0.",
      "change": "Ran the locked flow at head 1033cc891 with --timeout 3600: 1/1 flows PASS, artifact_fresh True, surface_ok True, coldboot_ok True, dirty false; no scope drift (git diff --name-only main...HEAD is exactly the four WRITE-ALLOWED paths)."
    }
  ],
  "feedback": [
    "The amendment was sufficient and precise: the lane went green on the first run with no code change, so the planner's measured five pairs should be copied as-is into MOVE-006 and MOVE-008.",
    "Two operational notes for the next runner: export DATABASE_URL from the primary checkout's .env before the lane (migrate vectors needs it) and point TMPDIR at a short path (Postgres 18 rejects a socket path over 103 bytes)."
  ]
}
```
