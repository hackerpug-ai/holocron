# DOOR-010 — Serve `store_document` and `get_document` from D1 with the creation writer set once

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: G
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 5025919a9d40cc2da35474c5960ef2f1949bbf9b
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** The cloud door serves no tool. An agent cannot save a document through it or read one back, and nothing records which client created a document.

**Why it matters.** Gate steps 7, 8, 14, 18, 24 and 25 all read these two tools. The cockpit's mapper reads `structuredContent` and nothing else, so a renamed key or a different miss shape breaks the Library at the switch.

**Current.** At HEAD 4f6ff66ec the device's `store_document` and `get_document` are cases in `packages/platform/src/mcp/executor.ts` (lines 1820-1883 and 1672-1714), and the chunker is the pure `packages/platform/src/inference/chunk.ts`. The device has no `writer` field.

**Desired.** Both tools answer from D1 in the captured shape, with one added field, `writer`. A save commits content, passages, FTS rows and embedding intent together, and an oversize save is refused by name before any write.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Keep each tool's input schema equal to its entry in DOOR-001's `tools.json`; the one new response field is `writer`.
- MUST: Write the document, its passages, their FTS rows and exactly one pending `embedding_jobs` row in one `db.batch()`.
- MUST: Set `writer_client_id` from the authenticated client on every save, and return the creating client's name as `writer`.
- MUST: Create `catalog.ts` as the one table of served tools: each row names its required scope and its annotations, with `readOnlyHint` required. `endpoint.ts` registers tools only from that table.
- MUST: Compare the body's byte length with the cap in `limits.ts` before any write, and name that number in the refusal.
- NEVER: Never take a writer identity from the caller's input.
- NEVER: Never return `structuredContent` or `isError` for a `get_document` miss.
- NEVER: Never register `hybrid_search`, `search_vector` or any other tool as a placeholder.
- NEVER: Never hardcode a byte cap: read it from `limits.ts`.
- STRICTLY: Port the chunker's behavior unchanged: 2048-character passages with 256 characters of overlap.
- STRICTLY: Read D1 in tests only through `d1Rows()` with a `SELECT`; every write goes through the door.
- STRICTLY: Scope enforcement is DOOR-006's. This task records each tool's required scope in the catalog and does not check it.

## SPECIFICATION

**Objective:** Serve `store_document` and `get_document` from D1 at the cloud door in the pre-split shape, set the creation writer once from the authenticated client, and refuse an oversize save by name.

**Success state:** `door-documents.test.ts` passes 3 tests: a saved document is read back with all 13 cockpit keys, `writer` `doc-agent`, its passages and 1 pending `embedding_jobs` row; an unknown id answers the bare `null` text with no `structuredContent`; and a save one byte over the cap answers `PAYLOAD_TOO_LARGE` with the cap in bytes and stores nothing.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **two_writers** (cli): On a fresh archive from `startDoor()`, `holo clients issue doc-agent --scopes archive:read,archive:write,share:manage,research:request --local` and `holo clients issue doc-agent-2 --scopes archive:read,archive:write --local` have each printed one `secret:` line.
  - `doc-agent`: read, write, share, request research
  - `doc-agent-2`: read, write
  - `documents`: 0 rows

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A document saved through the door is read back in the pre-split shape, naming the client that saved it

**GIVEN** two clients with `archive:write`, `doc-agent` and `doc-agent-2`, issued with the real CLI on a fresh archive  
**WHEN** `doc-agent` saves a document with `store_document` and reads it with `get_document`, and `doc-agent-2` saves another while passing a `writer` of its own choosing  
**THEN** the save answers a `documentId`, the title and `embeddingStatus` `pending`; the read carries all 13 cockpit keys in `structuredContent` plus `writer` `doc-agent`; D1 holds its passages and `1` pending `embedding_jobs` row; the second document's `writer` reads `doc-agent-2`

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-documents.test.ts` |
| Test function | `DOOR-010-SAVE-READ-WRITER` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - `store_document` returns a hardcoded id and writes no row, so the read misses
  - the handler answers in text only and omits `structuredContent`
  - `writer_client_id` is taken from caller input instead of the authenticated client
  - the `embedding_jobs` insert is omitted from the batch
- **evidence**: api_response, db_query (capture required: True)
- **build proof**: anything that proves a document saved through the door is read back in the pre-split shape, naming the client that saved it, with its passages and pending embedding intent stored
- **case 1** — start `two_writers` · actor: api_client
  - step: as `doc-agent`, call `tools/list`
  - step: as `doc-agent`, call `store_document` with title `Heliograph relay` and content `The heliograph relay at Cape Sorrel flashed its last message in 1911.`
  - step: call `get_document` with the returned `documentId`
  - step: query local D1 for that document's `passages` and `embedding_jobs` rows
  - must_observe: `tools/list` names `store_document` and `get_document`, and their `inputSchema` objects equal the ones in `tests/harness/pre-split/tools.json`
  - must_observe: the save's `structuredContent` has a `documentId`, title `Heliograph relay` and `embeddingStatus` `pending`
  - must_observe: the read's `structuredContent` carries all 13 cockpit keys: `documentId` equal to the saved id, `title` `Heliograph relay`, the Cape Sorrel sentence as `content`, a `status` string, `isPublic` `false`, a `createdAt` string, and `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt`, `updatedAt` each a string or `null`
  - must_observe: `shareToken` and `shareUrl` are `null`, and the added key `writer` reads `doc-agent`
  - must_observe: D1 holds at least `1` `passages` row and exactly `1` `embedding_jobs` row with status `pending` for the document
  - must_not_observe: a result with no `structuredContent`
  - must_not_observe: `writer` `null` or missing on a document saved after the split
  - must_not_observe: 0 `passages` rows
- **case 2** — start `two_writers` · actor: api_client
  - step: as `doc-agent-2`, call `store_document` with title `Second writer`, content `Signal lamps replaced the heliograph.` and `metadata` `{"writer": "doc-agent", "writer_client_id": "spoofed"}`
  - step: as `doc-agent`, call `get_document` on it
  - must_observe: `writer` reads `doc-agent-2`, the client that made the call
  - must_observe: a document saved by `doc-agent` in the same run still reads `writer` `doc-agent`
  - must_not_observe: `writer` `doc-agent` or `spoofed` on the second document
  - must_not_observe: an empty `writer`

</details>

### AC-2 — An unknown id answers in the exact miss shape the cockpit accepts

**GIVEN** the same two clients, and an id that names no document  
**WHEN** `doc-agent` calls `get_document` with `00000000-0000-4000-8000-000000000000`, then saves a document and reads it  
**THEN** the miss has `content` with exactly `1` text item whose text is `null`, no `structuredContent` key and no `isError`; the hit returns `structuredContent` with that `documentId`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-documents.test.ts` |
| Test function | `DOOR-010-MISS-SHAPE` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the handler returns a static `{}` object for every id
  - a miss is reported as an `isError` result instead of the bare `null` text
  - the lookup is a stub that returns the last saved document for any id
- **evidence**: api_response (capture required: True)
- **build proof**: anything that proves an unknown id answers in the exact miss shape the cockpit's mapper accepts, while a known id still answers in `structuredContent`
- **case 1** — start `two_writers` · actor: api_client
  - step: as `doc-agent`, call `get_document` with `documentId` `00000000-0000-4000-8000-000000000000`
  - step: save one document and call `get_document` on its id
  - must_observe: the miss result has `content` with exactly `1` text item whose text is the 4 characters `null`
  - must_observe: the miss result has no `structuredContent` key and `isError` is not `true`
  - must_observe: the hit on the saved id returns `structuredContent` with that `documentId`
  - must_not_observe: `structuredContent` on the miss
  - must_not_observe: `isError` `true` on the miss
  - must_not_observe: an empty `content` array

</details>

### AC-3 — An oversize save is refused by the door, naming its byte cap, and stores nothing

**GIVEN** the same two clients, and the byte cap exported by `packages/archive/src/door/limits.ts`  
**WHEN** `doc-agent` saves a `content` of cap + 1 bytes and then a 1000-byte `content`  
**THEN** the oversize save answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE` and the cap in bytes; the small save returns a `documentId`; `documents` holds exactly `1` row

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-documents.test.ts` |
| Test function | `DOOR-010-TOO-LARGE` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the size check is removed, so the write is attempted and D1 refuses it
  - the cap is a hardcoded number that differs from `limits.ts`
  - the refusal is a stub that also refuses the small save
- **evidence**: api_response, db_query (capture required: True)
- **build proof**: anything that proves an oversize save is refused by the door itself, naming its byte cap, and stores nothing, while a normal save still lands
- **case 1** — start `two_writers` · actor: api_client
  - step: read the byte cap exported by `packages/archive/src/door/limits.ts`
  - step: as `doc-agent`, call `store_document` with a `content` of cap + 1 bytes
  - step: as `doc-agent`, call `store_document` with a 1000-byte `content`
  - step: count `documents` rows in local D1
  - must_observe: the oversize save answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE`
  - must_observe: its message states the cap as the same number of bytes that `limits.ts` exports
  - must_observe: the 1000-byte save returns a `documentId`
  - must_observe: `documents` holds exactly `1` row: the small one
  - must_not_observe: a `documentId` for the oversize save
  - must_not_observe: HTTP `500` or a Cloudflare error page
  - must_not_observe: 0 rows after the small save

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `get_document` returns `writer` equal to the name of the client that called `store_document` when the document was saved through the door. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` |
| TC-2 | The `get_document` result carries all 13 cockpit keys in `structuredContent` when the id names a saved document. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` |
| TC-3 | D1 holds exactly 1 `embedding_jobs` row with status `pending` for a document when `store_document` has answered. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` |
| TC-4 | `writer` equals the calling client's name when the caller passes a different `writer` in `metadata`. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` |
| TC-5 | The `get_document` result has no `structuredContent` key when the id names no document. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE` |
| TC-6 | `store_document` answers `PAYLOAD_TOO_LARGE` with the cap in bytes when the content is one byte over the cap in `limits.ts`. | AC-3 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE` |
| TC-7 | `documents` holds 0 rows from the refused call when `store_document` answered `PAYLOAD_TOO_LARGE`. | AC-3 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1672-1714 — today's get_document: the twelve selected columns plus shareUrl built only for a public row, and `return null` on a miss
- packages/platform/src/mcp/executor.ts :1820-1883 — today's store_document: insert as draft and not public, then ingest; the returned documentId, title and embeddingStatus
- packages/platform/src/tools/schemas/documents.ts :9-22 — store_document input and output schemas the door keeps
- packages/platform/src/inference/chunk.ts :1-160 — the pure chunker to port: 2048-character passages with 256 characters of overlap
- packages/platform/src/etl/ingest-document.ts :37-80 — embeddingStatus is derived from real pending work, never a constant
- packages/web/server/device/mcp.ts :455-541 — the thirteen keys the cockpit's mapper reads and the only miss shape it accepts
- packages/platform/src/mcp/gateway.ts :14-23 — tool registration from one table: the loop the catalog-driven endpoint ports
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :16-29 — documents.writer_client_id set once, passages, embedding_jobs committed with the content, FTS5 over passages

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/documents.ts (NEW)
- packages/archive/src/ingest/chunk.ts (NEW)
- packages/archive/src/door/catalog.ts (NEW)
- packages/archive/src/door/endpoint.ts (MODIFY)
- packages/archive/tests/sprint-01/door-documents.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/** - the cockpit and BFF-001's contract lane are used as they are
- packages/platform/src/mcp/** and packages/platform/src/inference/** - read as the pattern, never changed
- packages/archive/src/door/auth.ts, packages/archive/src/door/limits.ts - DOOR-005's and DOOR-013's
- packages/archive/src/door/admission.ts - DOOR-006 creates it
- packages/archive/migrations/** - DOOR-003's schema is read, never changed
- packages/archive/tests/harness/** - shared helpers and DOOR-001's capture are used as they are

## CAPABILITY CHAIN

- **touches**: CAP-KEY-01, CAP-EMBD-01
- **provide**: `store_document`: the document, its passages, their FTS rows and one pending `embedding_jobs` row in one D1 batch
- **provide**: `writer_client_id` set once from the authenticated client, and `get_document` with the additive `writer` field
- **provide**: the `get_document` miss in the device's pinned shape: the bare `null` text with no `structuredContent`
- **provide**: `PAYLOAD_TOO_LARGE` naming the byte limit
- **provide**: `catalog.ts`: the one table of served tools, each row with its required scope and its annotations; `readOnlyHint` is required on every row
- **consume**: the authenticated client context (DOOR-005)
- **consume**: the pre-split capture `tests/harness/pre-split/tools.json` (DOOR-001)
- **consume**: the measured byte caps in `limits.ts` (DOOR-013)
- **consume**: the `documents`, `passages`, FTS and `embedding_jobs` tables (DOOR-003)
- **consume**: BFF-001's contract lane, run for `get_document` against the archive on `wrangler dev` as a review gate
- **boundary_contract**: a writer identity supplied by the caller is ignored
- **boundary_contract**: a save that does not land returns a named reason and stores nothing
- **boundary_contract**: embedding intent commits with the content; the worker that completes it lands with the meaning-search sprint
- **boundary_contract**: a hit is returned in `structuredContent`, the only place the cockpit reads
- **boundary_contract**: the oversize refusal is the door's own answer, with the cap in bytes, never a platform error page

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts; Writer attribution)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (documents, passages, embedding_jobs)
- ~/Projects/brain/docs/mcp-rules/tools.md (Zod input schemas, annotations, isError for expected failures)

**Interaction notes**

- CATALOG ROWS: `store_document` needs `archive:write` and has `readOnlyHint: false`; `get_document` needs `archive:read` and has `readOnlyHint: true`. CFW-007's production write lock keys on `readOnlyHint`.
- REGISTRATION: replace DOOR-005's empty `tools/list` handler with registration from the catalog. The SDK refuses two handlers for one method.
- PLACEMENT: an object result goes in `structuredContent` and is mirrored as JSON text; the miss returns the bare `null` as text only. This is DOOR-004's helper.
- CONTRACT LANE (review gate, trpc-planner's command): the cockpit's own mapper is the oracle for the 13 keys and the miss shape.

**Pattern:**

```ts
export const catalog: CatalogRow[] = [
  { name: 'store_document', scope: 'archive:write', annotations: { readOnlyHint: false, idempotentHint: false, destructiveHint: false },
    inputSchema: storeDocumentInput, handler: storeDocument },
  { name: 'get_document', scope: 'archive:read', annotations: { readOnlyHint: true, idempotentHint: true },
    inputSchema: getDocumentInput, handler: getDocument },
];
// endpoint.ts
for (const row of catalog) server.registerTool(row.name, { inputSchema: row.inputSchema, annotations: row.annotations },
  (input) => place(row.handler(input, ctx)));
```

**Pattern source:** `packages/platform/src/mcp/gateway.ts:14-23 (registration loop); packages/platform/src/mcp/executor.ts:1672-1714 and 1820-1883 (the two handlers)`

**Anti-pattern:** Separate statements instead of one batch; `embeddingStatus` as a constant with no `embedding_jobs` row behind it; a writer read from `metadata`; an `isError` result for a miss; a literal byte cap; a tool registered outside the catalog.

## Reserved-refusal registration exception (allocation candidate)

Only when the separately owner-approved/reviewed DOOR-006 reserved-refusal allocation is effective, the catalog-only registration anti-pattern below has one explicit non-executable exception: one immutable `delete_document` SDK callback that always returns a truthful named-scope or unavailable error. It is not an executable catalog row or an advertised available tool and never invokes a content handler. Every ordinary executable tool remains catalog-only, and all existing schemas, rows, admission rules, checks and proof objects remain unchanged. DOOR-006 owns this later endpoint edit; this task neither registers nor implements it.

## AGENT INSTRUCTIONS (TDD Flow)

Write `door-documents.test.ts` FIRST with its three tests and run it: all three fail, because the door lists no tool. Save that RED run under `.tmp/DOOR-010/cycle-1/red/`. Then port the chunker, write the catalog with its two rows, register from it in `endpoint.ts`, and write the two handlers. Turn AC-1 GREEN first, then AC-2, then AC-3. Finish by running the contract-lane review gate for `get_document` and pasting its output into the handoff.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED then GREEN (AC-1) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` | exit 1 before the handlers exist; exit 0 with 1 test passed after |
| GREEN (AC-2) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE` | exit 0 with 1 test passed |
| GREEN (AC-3) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE` | exit 0 with 1 test passed |
| regression (door auth) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-auth.test.ts -t DOOR-005-UNKNOWN-KEY` | exit 0: an admitted `tools/list` still answers a `tools` array, now with 2 names |
| contract lane (review gate) | `ORIGIN_CONTRACT_URL=<door base URL> ORIGIN_CONTRACT_KEY=<door key> ORIGIN_CONTRACT_DOCUMENT_ID=<a stored id> bun test packages/web/e2e/contracts/origin-contract.test.mjs -t 'BFF-001/pins get_document'` | exit 0 against the archive on `wrangler dev`: key names and types match the cockpit's mapper, hit and miss |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/documents.ts packages/archive/src/ingest/chunk.ts packages/archive/src/door/catalog.ts packages/archive/src/door/endpoint.ts packages/archive/tests/sprint-01/door-documents.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Owns tool handlers and their Zod schemas.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-010/cycle-N/`
- the `get_document` hit and miss results from the GREEN run
- the contract-lane output
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- All three ACs ran against the real `wrangler dev` Worker with clients issued by the real CLI, and their negative controls fail the stated way
- One `db.batch()` writes the document, passages, FTS rows and the pending job
- `writer_client_id` comes only from the authenticated client
- Every catalog row carries a scope and a boolean `readOnlyHint`
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-001, DOOR-005, DOOR-013
- Blocks: CFW-007, DOOR-006, DOOR-011

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/mcp-rules/anti-patterns.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- GATE STEPS: steps 7, 8, 14, 18, 24 and 25 exercise this task. Step 8 reads the thirteen keys and `writer`; step 25 posts 8 MB and reads `PAYLOAD_TOO_LARGE` with the limit in bytes.
- ORDER: the verification round moved this task ahead of DOOR-006, so that admission has a real write tool to refuse. This task therefore creates `catalog.ts`. Between this task and DOOR-006, any authenticated key can call `store_document` on the branch; nothing deploys before DOOR-018.
- CONTRACT LANE: the command is trpc-planner's. It is a review gate, not a requirement of this task, because the test file is BFF-001's. With `ORIGIN_CONTRACT_URL` set, the lane checks key names and types only.
- FAILED BATCH: a forced batch failure cannot be staged without a mock. The PRD leaves the storage failure drills open until Sprint 11.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-010",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "two_writers": {
   "description": "On a fresh archive from `startDoor()`, `holo clients issue doc-agent --scopes archive:read,archive:write,share:manage,research:request --local` and `holo clients issue doc-agent-2 --scopes archive:read,archive:write --local` have each printed one `secret:` line.",
   "seed_method": "cli",
   "records": [
    "`doc-agent`: read, write, share, request research",
    "`doc-agent-2`: read, write",
    "`documents`: 0 rows"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN two clients with `archive:write`, `doc-agent` and `doc-agent-2`, issued with the real CLI on a fresh archive WHEN `doc-agent` saves a document with `store_document` and reads it with `get_document`, and `doc-agent-2` saves another while passing a `writer` of its own choosing THEN the save answers a `documentId`, the title and `embeddingStatus` `pending`; the read carries all 13 cockpit keys in `structuredContent` plus `writer` `doc-agent`; D1 holds its passages and `1` pending `embedding_jobs` row; the second document's `writer` reads `doc-agent-2`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-documents.test.ts",
   "test_function": "DOOR-010-SAVE-READ-WRITER",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "`store_document` returns a hardcoded id and writes no row, so the read misses",
      "the handler answers in text only and omits `structuredContent`",
      "`writer_client_id` is taken from caller input instead of the authenticated client",
      "the `embedding_jobs` insert is omitted from the batch"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "the `get_document` result",
      "the `passages` and `embedding_jobs` counts for the document"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a document saved through the door is read back in the pre-split shape, naming the client that saved it, with its passages and pending embedding intent stored",
     "examples": [
      "one `db.batch()` writing the document, passages, FTS rows and one pending `embedding_jobs` row"
     ]
    },
    "cases": [
     {
      "start_ref": "two_writers",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `doc-agent`, call `tools/list`",
        "as `doc-agent`, call `store_document` with title `Heliograph relay` and content `The heliograph relay at Cape Sorrel flashed its last message in 1911.`",
        "call `get_document` with the returned `documentId`",
        "query local D1 for that document's `passages` and `embedding_jobs` rows"
       ]
      },
      "end_state": {
       "must_observe": [
        "`tools/list` names `store_document` and `get_document`, and their `inputSchema` objects equal the ones in `tests/harness/pre-split/tools.json`",
        "the save's `structuredContent` has a `documentId`, title `Heliograph relay` and `embeddingStatus` `pending`",
        "the read's `structuredContent` carries all 13 cockpit keys: `documentId` equal to the saved id, `title` `Heliograph relay`, the Cape Sorrel sentence as `content`, a `status` string, `isPublic` `false`, a `createdAt` string, and `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt`, `updatedAt` each a string or `null`",
        "`shareToken` and `shareUrl` are `null`, and the added key `writer` reads `doc-agent`",
        "D1 holds at least `1` `passages` row and exactly `1` `embedding_jobs` row with status `pending` for the document"
       ],
       "must_not_observe": [
        "a result with no `structuredContent`",
        "`writer` `null` or missing on a document saved after the split",
        "0 `passages` rows"
       ]
      }
     },
     {
      "start_ref": "two_writers",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `doc-agent-2`, call `store_document` with title `Second writer`, content `Signal lamps replaced the heliograph.` and `metadata` `{\"writer\": \"doc-agent\", \"writer_client_id\": \"spoofed\"}`",
        "as `doc-agent`, call `get_document` on it"
       ]
      },
      "end_state": {
       "must_observe": [
        "`writer` reads `doc-agent-2`, the client that made the call",
        "a document saved by `doc-agent` in the same run still reads `writer` `doc-agent`"
       ],
       "must_not_observe": [
        "`writer` `doc-agent` or `spoofed` on the second document",
        "an empty `writer`"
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
   "description": "GIVEN the same two clients, and an id that names no document WHEN `doc-agent` calls `get_document` with `00000000-0000-4000-8000-000000000000`, then saves a document and reads it THEN the miss has `content` with exactly `1` text item whose text is `null`, no `structuredContent` key and no `isError`; the hit returns `structuredContent` with that `documentId`",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-documents.test.ts",
   "test_function": "DOOR-010-MISS-SHAPE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the handler returns a static `{}` object for every id",
      "a miss is reported as an `isError` result instead of the bare `null` text",
      "the lookup is a stub that returns the last saved document for any id"
     ]
    },
    "evidence": {
     "forms": [
      "api_response"
     ],
     "examples": [
      "the raw `CallToolResult` of the miss"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an unknown id answers in the exact miss shape the cockpit's mapper accepts, while a known id still answers in `structuredContent`",
     "examples": [
      "return a non-object result as text only, as today's gateway does"
     ]
    },
    "cases": [
     {
      "start_ref": "two_writers",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `doc-agent`, call `get_document` with `documentId` `00000000-0000-4000-8000-000000000000`",
        "save one document and call `get_document` on its id"
       ]
      },
      "end_state": {
       "must_observe": [
        "the miss result has `content` with exactly `1` text item whose text is the 4 characters `null`",
        "the miss result has no `structuredContent` key and `isError` is not `true`",
        "the hit on the saved id returns `structuredContent` with that `documentId`"
       ],
       "must_not_observe": [
        "`structuredContent` on the miss",
        "`isError` `true` on the miss",
        "an empty `content` array"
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
   "description": "GIVEN the same two clients, and the byte cap exported by `packages/archive/src/door/limits.ts` WHEN `doc-agent` saves a `content` of cap + 1 bytes and then a 1000-byte `content` THEN the oversize save answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE` and the cap in bytes; the small save returns a `documentId`; `documents` holds exactly `1` row",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-documents.test.ts",
   "test_function": "DOOR-010-TOO-LARGE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the size check is removed, so the write is attempted and D1 refuses it",
      "the cap is a hardcoded number that differs from `limits.ts`",
      "the refusal is a stub that also refuses the small save"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query"
     ],
     "examples": [
      "the `PAYLOAD_TOO_LARGE` result",
      "`SELECT count(*) FROM documents`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an oversize save is refused by the door itself, naming its byte cap, and stores nothing, while a normal save still lands",
     "examples": [
      "compare the body's byte length with the cap in `limits.ts` before any write"
     ]
    },
    "cases": [
     {
      "start_ref": "two_writers",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the byte cap exported by `packages/archive/src/door/limits.ts`",
        "as `doc-agent`, call `store_document` with a `content` of cap + 1 bytes",
        "as `doc-agent`, call `store_document` with a 1000-byte `content`",
        "count `documents` rows in local D1"
       ]
      },
      "end_state": {
       "must_observe": [
        "the oversize save answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE`",
        "its message states the cap as the same number of bytes that `limits.ts` exports",
        "the 1000-byte save returns a `documentId`",
        "`documents` holds exactly `1` row: the small one"
       ],
       "must_not_observe": [
        "a `documentId` for the oversize save",
        "HTTP `500` or a Cloudflare error page",
        "0 rows after the small save"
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
   "description": "`get_document` returns `writer` equal to the name of the client that called `store_document` when the document was saved through the door.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The `get_document` result carries all 13 cockpit keys in `structuredContent` when the id names a saved document.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "D1 holds exactly 1 `embedding_jobs` row with status `pending` for a document when `store_document` has answered.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`writer` equals the calling client's name when the caller passes a different `writer` in `metadata`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The `get_document` result has no `structuredContent` key when the id names no document.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-MISS-SHAPE"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`store_document` answers `PAYLOAD_TOO_LARGE` with the cap in bytes when the content is one byte over the cap in `limits.ts`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`documents` holds 0 rows from the refused call when `store_document` answered `PAYLOAD_TOO_LARGE`.",
   "maps_to_ac": "AC-3",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-TOO-LARGE"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/documents.ts",
   "packages/archive/src/ingest/chunk.ts",
   "packages/archive/src/door/catalog.ts",
   "packages/archive/src/door/endpoint.ts",
   "packages/archive/tests/sprint-01/door-documents.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
 "task": "DOOR-010",
 "commit_sha": "5025919a9d40cc2da35474c5960ef2f1949bbf9b",
 "done": "Both jobs landed in one commit on the worktree branch. Job 1 (oracle swap): door-documents.test.ts now loads the committed DOOR-001 pre-split capture (tests/harness/pre-split/tools.json, 49 entries, resolved from the test file's own import.meta.url) and asserts store_document's and get_document's inputSchema objects deep-equal their capture entries with toEqual; the obsolete substitution note in the header comment was replaced with the oracle pointer to DOOR-001; every pre-existing assertion is byte-identical and nothing was weakened. Job 2 (flake fix): the keep-alive race was reproduced honestly on the first pre-change run \u2014 exit 1 with TypeError: fetch failed / read ECONNRESET at the second client's first callTool, immediately after the last d1Rows log line \u2014 then a typed callToolWithRetry helper (one retry, connection-level errors only: fetch failed, ECONNRESET/ECONNREFUSED/ECONNABORTED/ETIMEDOUT, socket hang up; same client so the retry fetch opens a fresh socket and cannot double-apply a write; business isError results are never retried) was applied to all ten callTool sites across the three cases. All gates green in the worktree after the change: the three targeted vitest cases each exit 0 (SAVE-READ-WRITER passed twice back-to-back), the full pnpm -C packages/archive run test:door lane passed (6 test files / 12 tests, 90s), root pnpm typecheck passed, and biome check on the file passed; the commit succeeded with lefthook pre-commit hooks green (repo-lint, repo-boundaries, repo-typecheck).",
 "deviations": [],
 "concerns": [],
 "findings": [
  "Live tools/list inputSchemas were captured from the pre-change run before editing and are structurally identical to the DOOR-001 capture entries (same keys and values, only JSON key order differs \u2014 the capture is sorted), so toEqual holds without weakening anything.",
  "The SDK (@modelcontextprotocol/sdk 1.30.0) client.callTool returns a union that includes a tasks variant carrying toolResult instead of content, so Promise<CallToolResult> fails typecheck as the helper's return; ReturnType<Client['callTool']> is exact and stays fully typed with no any.",
  "Pre-change baseline of DOOR-010-SAVE-READ-WRITER reproduced the flake on the first attempt: TypeError: fetch failed, cause read ECONNRESET (errno -54, syscall read), right after the [DOOR-010] embedding_jobs log line and before any second-client activity \u2014 matching the given diagnosis exactly.",
  "After the change the full door lane passed: 6 test files / 12 tests in 90s, including all three DOOR-010 cases in the same run.",
  "Pre-existing repo-wide advisory from the pre-commit fallow dead-code boundary check: 2 test-only production dependencies (drizzle-kit, eventsource); unrelated to this change and the hook passed."
 ],
 "scope_impact": [
  {
   "target": "DOOR-010",
   "found": "The test substituted schemas restated from packages/platform/src/tools/schemas/documents.ts because the capture did not exist when the task was first written (header said DOOR-001 was Backlog); every callTool call went over an idle-keep-alive socket that workerd closes during the six d1Rows() wrangler subprocess gaps, and the pre-change baseline run reproduced exit 1 with fetch failed/ECONNRESET at the second client's first callTool.",
   "change": "packages/archive/tests/sprint-01/door-documents.test.ts only: load tools.json via import.meta.url into a typed PRE_SPLIT_TOOLS oracle, add preSplitTool() lookup plus two toEqual deep-equality assertions on store_document/get_document inputSchemas, rewrite the header note to cite the DOOR-001 capture, add typed callToolWithRetry (ReturnType<Client['callTool']>, CallToolRequest['params'], no any) and route all ten callTool sites through it; source files untouched."
  }
 ],
 "feedback": []
}
```
