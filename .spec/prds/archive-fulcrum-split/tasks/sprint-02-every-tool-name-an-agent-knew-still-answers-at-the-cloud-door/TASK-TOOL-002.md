# TOOL-002 — Every surviving tool answers by its pre-split name in the pre-split shape, `update_document` included

> Sprint: [`sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door`](./SPRINT.md) · Sequence: 2 · Wave: B
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** `update_document` does not exist at the door, and nothing proves that the 13 surviving names keep their pre-split names and shapes.

**Why it matters.** T-RETR-004 fails on any rename or reshape, and an official client that listed the tools rejects an answer with an undeclared key. Fifteen gate steps replay this flow.

**Current.** `packages/archive/src/door/tools/documents.ts` serves `store_document` and `get_document`. `endpoint.ts` registers no `outputSchema`. A `get_document` hit has no `data_plane` or `source`, both of which the device returns. The device's `update_document` is at `packages/platform/src/mcp/executor.ts` lines 1884-1935.

**Desired.** `update_document` answers the device's six keys, keeps the creation writer and writes new embedding intent only when passage text changed. A client that lists the tools first accepts all 13 answers, and each sample's keys are present with the same value type.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: When passage text changes, use one `db.batch()` to bump `documents.revision`, move `updated_at`, replace the changed passages and insert one pending `embedding_jobs` row for the new revision, with the same columns as `INSERT_EMBEDDING_JOB_SQL`.
- MUST: Answer a title-only change with `updated` true and the real count: `complete`, `0` and a null `embeddingJobId` once the current job is complete. Bump nothing and insert no job.
- MUST: Answer the device's six keys on `store_document`, adding any the landed handler lacks, and list its pre-split output schema plus optional `writer`.
- MUST: Answer `data_plane` and `source`, each `d1`, on a `get_document` hit.
- MUST: Set `outputSchema` on each catalog row of the 13 surviving tools to the pre-split schema plus only the named optional keys. `get_document` lists none, as on the device. TOOL-003 passes `row.outputSchema` through `endpoint.ts`.
- MUST: Move `updated_at` and never `revision` on `share_document` and `unshare_document`, if the landed `share.ts` does not already.
- NEVER: Replace `writer_client_id` on an update, including when it is null.
- NEVER: Copy the device's value `postgres` onto a D1 answer.
- NEVER: Call Vectorize from `documents.ts`: a deleted passage row leaves a tombstone by EMB-001's trigger, and EMB-002's worker deletes its vector.
- NEVER: Import from `packages/archive/src/embedding/`: this task's only code need on the embedding work is EMB-001's schema.
- STRICTLY: The flow test calls `tools/list` first on the client that makes the 13 calls, because the rejection of an undeclared key happens in the client.
- STRICTLY: The flow's named additions are `hiveLastSeen` on `deep_research`, `quick_research` and `deep_research_result`, and `writer` on `store_document`. Any other added property fails.
- STRICTLY: String and null count as one type for the seven nullable `get_document` keys: `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt`, `updatedAt`.
- STRICTLY: The test sets `process.env.CLOUDFLARE_ENV = 'preview'` before `startDoor()`, so the door has the AI and Vectorize bindings and no `DOOR_MODE`, and it reads D1 only through `d1Rows()` with a `SELECT`.

## SPECIFICATION

**Objective:** Serve `update_document` in the pre-split shape, and prove that all 13 surviving tools answer by their pre-split names in shapes an official client accepts.

**Success state:** The flow passes once TOOL-003 to TOOL-007, EMB-001 and EMB-002 have landed: 13 of 13 names answer with `isError` not `true`, the client raises 0 `Structured content does not match` errors, and each of the 9 samples' keys is present with the same value type. `TOOL-002-UPDATE-KEEPS-WRITER` passes when this task lands: `writer` stays `srv-agent`, `documents.revision` reads `2`, and a shrinking update leaves `1` passage and no vector for a removed one.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **surviving_world** (cli): The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. Clients `srv-agent` (archive:read,archive:write,share:manage,research:request), `srv-editor` (archive:read,archive:write) and `srv-reader` (archive:read) are issued with the real `holo clients issue --local`. As `srv-agent`, one document titled `Surviving target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqsurvive.` is saved through `store_document`. `srv-agent` also saves `Long target`: 6000 characters of filler with `zqtail` once in the last 1000 characters, which chunks into at least 3 passages.
  - 3 `client_keys` rows
  - `documents`: 2 rows, `Surviving target` and `Long target`, `writer` `srv-agent`
  - `Long target` has at least 3 `passages` rows

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every surviving tool answers by its pre-split name in the pre-split shape [PRIMARY]

**GIVEN** a fresh door on the preview bindings, three clients issued by the real CLI, and `Surviving target` saved through `store_document`  
**WHEN** one SDK client lists the tools and calls each of the 13 surviving names with real arguments, and the answers are compared with `tools.json` and `samples/`  
**THEN** 13 of 13 names answer with `isError` not `true` and 0 `Structured content does not match` errors; the only added output properties are the named ones; `get_document` answers `data_plane` `d1` and `source` `d1`; each of the 9 samples' keys is present with the same value type

| Field | Value |
|---|---|
| Primary | `true` |
| Flow ref | `FLOW-RETR02-surviving-tools-same-name` |
| Test file | `packages/archive/tests/sprint-02/door-surviving-tools.test.ts` |
| Test function | `FLOW-RETR02-surviving-tools-same-name` |
| Tier | `e2e` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize |
| Surface policy | `.spec/e2e-policy/archive-door-surface.json` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |
| Positive example | `update_document` on a saved document answers `documentId`, `updated` true and `embeddingStatus` `pending`, the keys in `samples/update_document.json` |
| RED input | on the Sprint 01 door `update_document` answers `Tool update_document not found` |

SCENARIO_SUMMARY: A client that listed the tools calls all 13 surviving names on a seeded door and accepts every answer, whose keys and types include everything in the pre-split capture.

### AC-2 — An update changes the content and its search rows and keeps the creation writer

**GIVEN** the same door, with `Surviving target` and `Long target` saved by `srv-agent`  
**WHEN** `srv-editor` edits the content, then the title alone, then shrinks `Long target`, and tries an unknown id, an oversize body and an empty update; `srv-reader` tries an update; `srv-agent` shares and unshares  
**THEN** `writer` stays `srv-agent` and `documents.revision` reads `2`; a title-only change answers `complete`, `0` and `null`; the shrink leaves `1` passage and `does not contain vectors` for the removed ids; the refusals read `NOT_FOUND`, `KEY_SCOPE_MISSING` and `PAYLOAD_TOO_LARGE`; share and unshare move `updatedAt` only

| Field | Value |
|---|---|
| Primary | `false` |
| Flow ref | `null` |
| Test file | `packages/archive/tests/sprint-02/door-surviving-tools.test.ts` |
| Test function | `TOOL-002-UPDATE-KEEPS-WRITER` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize |
| Surface policy | `null` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| Positive example | `srv-editor` changes the content of `Surviving target`; `get_document` shows the new content and `writer` `srv-agent` |
| RED input | on base `update_document` answers `Tool update_document not found` |

SCENARIO_SUMMARY: An editor updates saved documents through the door and the writer, revision, job rows, search rows and vectors all read as the device's rules require.

The complete scenarios live in the REQUIREMENT-CONTRACT block at the end of this file.

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `13` of 13 surviving names are listed when `srv-reader` calls `tools/list`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |
| TC-2 | Each listed `inputSchema` is deep-equal to the capture when compared, except the added `embeddingSpaceId` on `search_vector`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |
| TC-3 | The only added output properties are `hiveLastSeen` on three tools and `writer` on `store_document` when the listed schemas are compared. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |
| TC-4 | The client raises 0 `Structured content does not match` errors when it has listed the tools and makes the 13 calls. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |
| TC-5 | `get_document` answers `data_plane` `d1` and `source` `d1` when it reads a saved document. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` |
| TC-6 | `writer` reads `srv-agent` when `srv-editor` has updated the document. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| TC-7 | `embedding_jobs` holds `1` row for revision `2` when the content has changed. | AC-2 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| TC-8 | A title-only update answers `embeddingStatus` `complete`, `pendingEmbeddingCount` `0` and `embeddingJobId` `null` when the current job is complete. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| TC-9 | `passages` holds `1` row for `Long target` when it has been shrunk to one sentence. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| TC-10 | `get-vectors` prints `does not contain vectors` for a removed passage id inside 300 seconds when `Long target` has been shrunk. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| TC-11 | An unknown id answers code `NOT_FOUND` when `srv-editor` updates it. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |
| TC-12 | `updatedAt` is later and `documents.revision` is unchanged when `share_document` has answered. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` |

## READING LIST (canonical pattern first)

- packages/platform/src/mcp/executor.ts :1884-1935 — the device `update_document`: update, re-ingest, the six result keys
- packages/platform/src/tools/schemas/documents.ts :24-38 — `update_document` input and output
- packages/platform/src/mcp/gateway.ts :48-52 — an object result is both text and structuredContent
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :14-25 — the surviving contracts: identical schemas, additive result fields
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :194 — T-RETR-004: diff name and shape against the capture
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-010.md :23-37 — the one-batch write, writer rule and catalog row this update follows
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/TASK-DOOR-001.md :40-48 — the capture files this flow compares with
- packages/platform/src/etl/ingest-document.ts :37-85 — `embeddingStatus`, `pendingEmbeddingCount` and `embeddingJobId` come from a real count, so a title-only change answers `complete`, 0 and null
- packages/platform/src/mcp/executor.ts :1704-1713 — the `get_document` hit also carries `data_plane` and `source`, both `postgres` on the device
- packages/platform/src/mcp/executor.ts :1875-1882 — the six keys of the `store_document` answer
- packages/web/server/device/mcp.ts :458-466 — the cockpit's seven nullable keys, and that it never copies `data_plane` or `source`

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/documents.ts (MODIFY)
- packages/archive/src/door/tools/share.ts (MODIFY)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-02/door-surviving-tools.test.ts (NEW)

**WRITE-PROHIBITED**

- packages/archive/src/door/endpoint.ts - TOOL-001 and TOOL-003 write it; TOOL-003 passes `row.outputSchema` through
- packages/archive/src/embedding/** and packages/archive/migrations/** - EMB-001's and EMB-002's
- packages/archive/tests/harness/** - shared helpers and DOOR-001's capture are used as they are
- packages/platform/** and packages/web/** - read as the pattern, never changed

## CAPABILITY CHAIN

- **touches**: CAP-EMBD-01
- **prd**: UC-RETR-02, T-RETR-004, 04-api-design.md#tool-contracts
- **provide**: `update_document` in the pre-split shape. When passage text changed, one `db.batch()` bumps `documents.revision`, moves `updated_at`, replaces the changed passages and inserts one pending `embedding_jobs` row for the new revision, with the columns of `INSERT_EMBEDDING_JOB_SQL`. A title-only change moves `updated_at`, bumps nothing, inserts no job and answers `complete`, 0 and null once the current job is complete. Deleting a passage row is all a shrinking update does; the trigger and worker from EMB-001 and EMB-002 remove its vector
- **provide**: `share_document` and `unshare_document` move `updated_at` and never `revision`, as the device's trigger does, if the landed `share.ts` does not already
- **provide**: each of the 13 catalog rows lists the pre-split output schema plus only the named optional keys; Sprint 01's rows gain theirs here if they lack it, and `get_document` lists none, as on the device
- **provide**: the 13-name shape check against the pre-split capture, run on a client that has listed the tools
- **provide**: `store_document` answers the device's six keys and lists the pre-split schema plus optional `writer`, so the official client accepts a save whether or not the answer carries `writer`
- **provide**: `get_document` answers `data_plane` and `source`, each `d1`: the pre-split key set with a true value
- **consume**: `store_document`, `chunk.ts`, `catalog.ts` (DOOR-010); `limits.ts` (DOOR-013); `admit` and the production write lock (DOOR-006, CFW-007); `share.ts` (DOOR-012)
- **consume**: `tests/harness/pre-split/tools.json` and `samples/` (DOOR-001)
- **consume**: `documents.revision` and the `embedding_jobs` columns (EMB-001); a save reaching `complete` on a local door with no test nudge, because the fetch handler starts the worker under `waitUntil` (EMB-002)
- **boundary_contract**: an update never replaces `writer_client_id`, including when it is null
- **boundary_contract**: a new revision writes new embedding intent, so a stale job cannot replace current vectors
- **boundary_contract**: result changes are additive; a renamed or removed key fails the flow

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Tool contracts; Writer attribution)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Embedding identity)
- ~/Projects/brain/docs/mcp-rules/maintenance.md (output shapes are additive)

**Interaction notes**

- LANDED NAMES: `documents.ts` exports `INSERT_PASSAGE_SQL`, `INSERT_EMBEDDING_JOB_SQL` and `storeDocumentOutputSchema`. `INSERT_EMBEDDING_JOB_SQL` hardcodes revision 1, so this task writes the same columns with the new `documentRevision`. `embedding_jobs` is unique on `documentId`, `documentRevision`, `embeddingSpaceRevision`.
- JOB ROW: `embeddingSpaceId` and `embeddingSpaceRevision` take the same values a save writes. No second copy of the space id goes into `documents.ts`; EMB-002's worker treats an empty id as the pinned space.
- NO NUDGE: EMB-002's fetch handler starts the worker under `waitUntil` after each /mcp request, so a local door reaches `complete` with no test-side call. Read `embedding_jobs` by revision, because the row can already read `complete` when the test looks.
- SHRINK: `search_fts` finds no removed text because the Sprint 01 FTS triggers follow the passage rows. Poll `wrangler vectorize get-vectors` for at most 300 seconds, because Vectorize applies writes asynchronously.
- DEVICE RULES: `metadata` is accepted and dropped. A call with only `documentId` answers `updated` true. A missing id answers `NOT_FOUND: document does not exist`.

**Pattern:**

```ts
await db.batch([
  db.prepare('UPDATE documents SET title = ?, content = ?, revision = revision + 1, updated_at = ? WHERE id = ?').bind(title, content, now, id),
  db.prepare('DELETE FROM passages WHERE document_id = ?').bind(id),
  ...chunks.map((c) => db.prepare(INSERT_PASSAGE_SQL).bind(/* ... */)),
  db.prepare(INSERT_UPDATE_JOB_SQL).bind(jobId, id, revision + 1, spaceId, spaceRevision, now),
]);
```

**Pattern source:** packages/platform/src/mcp/executor.ts:1884-1935; packages/archive/src/door/tools/documents.ts (`INSERT_PASSAGE_SQL`, `INSERT_EMBEDDING_JOB_SQL`)

**Anti-pattern:** Separate statements instead of one batch; `embeddingStatus` as a constant; a writer read from the caller; `postgres` on a D1 answer; a shape check on a client that has not listed the tools; an added key with no matching schema.

## AGENT INSTRUCTIONS (TDD Flow)

Read `documents.ts`, `catalog.ts` and the capture as Sprint 01 left them, and migration 0003 as EMB-001 left it. Write `door-surviving-tools.test.ts` first. Capture the flow's RED with `run_flow.py --expect red`, then run the `TOOL-002-UPDATE-KEEPS-WRITER` command and save its RED under `.tmp/TOOL-002/cycle-1/red/`: both fail because `update_document` answers `Tool update_document not found`. Then write the handler and the schemas. `TOOL-002-UPDATE-KEEPS-WRITER` goes GREEN at this task's review. The flow is reported `DEFERRED` until TOOL-003, TOOL-004, TOOL-005, TOOL-006, TOOL-007, TOOL-001, EMB-001 and EMB-002 have landed, and the trunk replay is its proof.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected | Positive example |
|---|---|---|---|
| RED FLOW-RETR02-surviving-tools-same-name | `python3 ~/Projects/brain/tools/gate-evidence/run_flow.py --sprint-dir .spec/prds/archive-fulcrum-split/tasks/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door --flow FLOW-RETR02-surviving-tools-same-name --expect red` | exit non-zero: `update_document` answers `Tool update_document not found` | the door as it stands before this task's code, with the test written |
| GREEN AC-1 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name` | exit 0 | `update_document` on a saved document answers `documentId`, `updated` true and `embeddingStatus` `pending`, the keys in `samples/update_document.json` |
| GREEN AC-2 | `pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER` | exit 0 | `srv-editor` changes the content of `Surviving target`; `get_document` shows the new content and `writer` `srv-agent` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/documents.ts packages/archive/src/door/tools/share.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-02/door-surviving-tools.test.ts` | exit 0 | the task's files with no error-level diagnostic |
| typecheck (root) | `pnpm typecheck` | exit 0 | a tree where the task's modules compile |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 | a tree where `packages/archive` imports nothing from `packages/platform` or `packages/web` |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED | only the listed paths changed |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: The tool shapes against the pre-split capture are the MCP suite's domain, and `update_document` is the one surviving tool with no other home.

## EVIDENCE GATES

- the flow's RED capture and trunk GREEN evidence under `.tmp/sprint-02-every-tool-name-an-agent-knew-still-answers-at-the-cloud-door/e2e-evidence/`
- `.tmp/TOOL-002/cycle-N/` holds the update proof's RED and GREEN logs, with the `embedding_jobs` and `passages` rows it read
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- `TOOL-002-UPDATE-KEEPS-WRITER` ran against the real Worker on `wrangler dev`, the real provider and the real index, with each negative control failing the stated way
- The flow is either replayed green or reported `DEFERRED` naming its unlanded tasks
- No answer holds `postgres`, and the flow's list of added properties is exactly the named one
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- **Depends on:** EMB-001 (documents.revision and the embedding_jobs columns this update batch writes)
- **Blocks:** TOOL-007

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

SHAPE DECISIONS: `data_plane` and `source` are emitted as `d1` because T-RETR-004 fails on any reshape and `get_document` lists no output schema; the cockpit never copies them. I ran the device's real `storeDocumentOutputSchema` on a scratch SDK 1.30.0 server with `writer` in the answer: after `listTools` the official client throws `Structured content does not match the tool's output schema: data must NOT have additional properties`, and with `writer` declared optional it accepts.

PLAN-TIME DRIFT: DOOR-010 as landed names no `writer` on the save answer and already answers the ingest counters. Read the landed return value before adding a key. Sprint 01's `sources` row carries the document's title at save time, so a title-only update also updates that row's `title`.

SPRINT 01 CONFLICT: `DOOR_MODE` on the top-level vars makes a plain `wrangler dev` door read-only. This task's tests avoid it by selecting `preview`.

DECLINED HERE: tokenizer parity and `search_fts` over documents rather than passages are Sprint 01's choices, and 03-data-schema.md puts parity at migration rehearsal.

Sprint 01 tests this task changes (this task's write boundary gains them when Sprint 01 has landed and the task file is refreshed):

- DOOR-018 `tests/sprint-01/door018-reference-flow.e2e.test.ts` `DOOR-018-REFERENCE-FLOW`: `tools/list` names exactly 7 tools becomes 50 names.
- DOOR-006 `tests/sprint-01/door-admission.test.ts` `DOOR-006-RESERVED-REFUSAL`: seven available tools and eight registrations become 50 and 59.
- DOOR-014 `door-deliver.test.ts`: the catalog holds seven tools, if the test asserts that count.
- Any Sprint 01 test that deep-compares a listed definition, if Sprint 01's rows list no output schema. That includes `store_document`, listed as the pre-split schema plus optional `writer`.
- DOOR-010 `tests/sprint-01/door-documents.test.ts` `DOOR-010-SAVE-READ-WRITER`, if it counts exactly 14 keys on a hit: the hit now has 16. Its task file names at least the 13 keys plus `writer`, so I expect no change.
- DOOR-012 `door-share.test.ts`, only if it asserts `updatedAt` stays put.
- Sprint 01 human step 8, whose "one added key, `writer`" no longer lists every key on the hit.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "TOOL-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "surviving_world": {
   "description": "The test sets `process.env.CLOUDFLARE_ENV = 'preview'`, then starts a fresh archive with `startDoor()`. Clients `srv-agent` (archive:read,archive:write,share:manage,research:request), `srv-editor` (archive:read,archive:write) and `srv-reader` (archive:read) are issued with the real `holo clients issue --local`. As `srv-agent`, one document titled `Surviving target` with content `The heliograph relay at Cape Sorrel flashed its last message in 1911. Marker zqsurvive.` is saved through `store_document`. `srv-agent` also saves `Long target`: 6000 characters of filler with `zqtail` once in the last 1000 characters, which chunks into at least 3 passages.",
   "seed_method": "cli",
   "records": [
    "3 `client_keys` rows",
    "`documents`: 2 rows, `Surviving target` and `Long target`, `writer` `srv-agent`",
    "`Long target` has at least 3 `passages` rows"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh door on the preview bindings, three clients issued by the real CLI, and `Surviving target` saved through `store_document` WHEN one SDK client lists the tools and calls each of the 13 surviving names with real arguments, and the answers are compared with `tools.json` and `samples/` THEN 13 of 13 names answer with `isError` not `true` and 0 `Structured content does not match` errors; the only added output properties are the named ones; `get_document` answers `data_plane` `d1` and `source` `d1`; each of the 9 samples' keys is present with the same value type",
   "flow_ref": "FLOW-RETR02-surviving-tools-same-name",
   "test_file": "packages/archive/tests/sprint-02/door-surviving-tools.test.ts",
   "test_function": "FLOW-RETR02-surviving-tools-same-name",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "`update_document` on a saved document answers `documentId`, `updated` true and `embeddingStatus` `pending`, the keys in `samples/update_document.json`",
   "red_input": "on the Sprint 01 door `update_document` answers `Tool update_document not found`",
   "test_tier": "e2e",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/archive-door-surface.json",
   "scenario": {
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "a surviving name is absent, so it answers `Tool <name> not found`",
      "a result key is renamed or removed, so the capture's key set is not a subset",
      "a handler returns a static stub, so the saved document's marker `zqsurvive` is absent",
      "an input schema is hand-edited, so it differs from `tools.json`",
      "a key is added with the pre-split schema left as it was, so the official client answers `Structured content does not match the tool's output schema`",
      "`gate` is dropped from `deep_research_result`, which a schema diff alone would not catch because it is optional",
      "`writer` is on the save answer and `store_document` lists the pre-split schema alone, so the official client rejects every save",
      "`get_document` drops `data_plane` and `source`, or copies the device's value `postgres` onto a D1 answer"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "file_artifact",
      "stdout"
     ],
     "examples": [
      "the 13 answers with the client's validation on",
      "the schema comparison against `tools.json`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each surviving name answers with real data in a shape whose keys and types include everything the pre-split capture holds",
     "examples": [
      "catalog rows listing the pre-split output schemas, and a test that compares them with the capture"
     ]
    },
    "cases": [
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/list` as `srv-reader` and compare the 13 surviving entries with `tools.json`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`13` of 13 names are listed, each `inputSchema` deep-equal to the capture except `search_vector`, whose one added property is `embeddingSpaceId`",
        "every captured `outputSchema` property is present with the same type, and the only added properties are `hiveLastSeen` on `deep_research`, `quick_research` and `deep_research_result`, and `writer` on `store_document`",
        "`get_document` lists no `outputSchema`, as in the capture",
        "the list holds `50` names and not `delete_document`"
       ],
       "must_not_observe": [
        "a name present only in the capture",
        "an empty `tools` array"
       ]
      }
     },
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "on one SDK client, call `tools/list` first, so the client validates each later answer against the listed schema",
        "call `store_document`, `get_document`, `list_documents`, `search_fts`, `hybrid_search` (both scopes), `search_vector` with the live space and a vector read with `wrangler vectorize get-vectors`, `update_document`, `share_document`, `unshare_document`",
        "call `deep_research`, `quick_research`, `deep_research_result`, `deep_research_control` with action `cancel`",
        "compare each answer with `samples/<tool>.json` by key set and value type where a sample exists, in the scope that sample's keys show; string and null count as one type for the seven nullable `get_document` keys: `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt`, `updatedAt`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`13` of 13 names answer with `isError` not `true`, and the client raises 0 `Structured content does not match` errors",
        "`store_document` on that client answers `documentId`, `title`, `embeddingStatus`, `pendingEmbeddingCount`, `passageCount` and `embeddingJobId`",
        "`get_document` answers `data_plane` `d1` and `source` `d1`",
        "`search_fts` for `zqsurvive` answers `totalResults` `1`",
        "`deep_research` answers `status` `queued` and `deep_research_control` answers `status` `cancelled`",
        "`deep_research_result` carries a `gate` object with `reasonCode` `in_progress`",
        "each of the 9 samples' keys is present with the same value type"
       ],
       "must_not_observe": [
        "`Tool <name> not found`",
        "the value `postgres` in any answer",
        "an empty `results` array for `zqsurvive`"
       ]
      }
     }
    ],
    "primary": true
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN the same door, with `Surviving target` and `Long target` saved by `srv-agent` WHEN `srv-editor` edits the content, then the title alone, then shrinks `Long target`, and tries an unknown id, an oversize body and an empty update; `srv-reader` tries an update; `srv-agent` shares and unshares THEN `writer` stays `srv-agent` and `documents.revision` reads `2`; a title-only change answers `complete`, `0` and `null`; the shrink leaves `1` passage and `does not contain vectors` for the removed ids; the refusals read `NOT_FOUND`, `KEY_SCOPE_MISSING` and `PAYLOAD_TOO_LARGE`; share and unshare move `updatedAt` only",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-02/door-surviving-tools.test.ts",
   "test_function": "TOOL-002-UPDATE-KEEPS-WRITER",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`srv-editor` changes the content of `Surviving target`; `get_document` shows the new content and `writer` `srv-agent`",
   "red_input": "on base `update_document` answers `Tool update_document not found`",
   "test_tier": "integration",
   "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI; meaning search on real remote Workers AI `@cf/baai/bge-large-en-v1.5` and real Vectorize",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the update replaces `writer_client_id`, so `writer` reads `srv-editor`",
      "the update writes no new `embedding_jobs` row, so a stale vector stays current",
      "the FTS rows are not rebuilt, so the old marker is still found",
      "the handler is a no-op stub that answers `updated` true and changes nothing",
      "`embeddingStatus` is a constant, so a title-only change answers `pending`",
      "a shrinking update leaves the removed passages, so `zqtail` is still found and their vectors stay"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query",
      "stdout"
     ],
     "examples": [
      "the update answers and `get_document` reads",
      "`SELECT` rows from `documents`, `passages` and `embedding_jobs`"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves an update changes the content and its search rows, keeps the creation writer, commits new embedding intent only when passage text changed, and leaves no vector for a removed passage",
     "examples": [
      "one batch that replaces passages and inserts the job row for the new revision"
     ]
    },
    "cases": [
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "read `updatedAt` with `get_document`, then as `srv-editor` call `update_document` with the document id, title `Surviving edited` and content holding `zqedited`",
        "as `srv-reader`, call `get_document`, then `search_fts` for `zqedited` and for `zqsurvive`",
        "read `documents.revision` and `embedding_jobs` for the document through `d1Rows()`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer holds `documentId`, `updated` `true`, `embeddingStatus` `pending`, `pendingEmbeddingCount` at least `1`, `passageCount` at least `1` and a string `embeddingJobId`",
        "`get_document` shows title `Surviving edited`, `writer` `srv-agent` and a later `updatedAt`",
        "`zqedited` answers `totalResults` `1` and `zqsurvive` answers `totalResults` `0`",
        "`documents.revision` is `2` and `embedding_jobs` holds `1` row for revision `2`"
       ],
       "must_not_observe": [
        "`writer` `srv-editor`",
        "an empty `content`"
       ]
      }
     },
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "poll `embedding_jobs` until the current revision's row is `complete`, for at most 300 seconds, with no call that starts the worker other than the save",
        "as `srv-editor`, call `update_document` with a new title only",
        "read `documents.revision` and count the document's `embedding_jobs` rows"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer holds `updated` `true`, `embeddingStatus` `complete`, `pendingEmbeddingCount` `0` and `embeddingJobId` `null`",
        "`documents.revision` and the job row count are unchanged, and `updatedAt` is later"
       ],
       "must_not_observe": [
        "`embeddingStatus` `pending` on a title-only change",
        "an empty `title`"
       ]
      }
     },
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the passage ids of `Long target` through `d1Rows()`",
        "as `srv-editor`, call `update_document` on `Long target` with a one-sentence content",
        "call `search_fts` for `zqtail`, and poll `wrangler vectorize get-vectors` for the removed passage ids, for at most 300 seconds"
       ]
      },
      "end_state": {
       "must_observe": [
        "`passageCount` is `1` and `passages` holds `1` row for the document",
        "`search_fts` for `zqtail` answers `totalResults` `0`",
        "inside 300 seconds `wrangler vectorize get-vectors` prints `does not contain vectors` for the removed ids"
       ],
       "must_not_observe": [
        "a `zqtail` hit",
        "an empty `passageCount`"
       ]
      }
     },
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `srv-editor`, call `update_document` with an unknown uuid",
        "as `srv-reader`, call `update_document` on the saved document",
        "as `srv-editor`, call `update_document` with content one byte over the cap in `limits.ts`",
        "as `srv-editor`, call `update_document` with only `documentId`, then with `metadata` `{\"k\":\"v\"}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the unknown id answers code `NOT_FOUND`",
        "the reader answers code `KEY_SCOPE_MISSING` naming `archive:write`",
        "the oversize call answers code `PAYLOAD_TOO_LARGE` with the cap in bytes",
        "both remaining calls answer `updated` `true`, add 0 `embedding_jobs` rows, and leave `metadata` unstored"
       ],
       "must_not_observe": [
        "`updated` true in the first 3 answers",
        "an empty error text"
       ]
      }
     },
     {
      "start_ref": "surviving_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "read `updatedAt` and `documents.revision`, wait 2 seconds, then as `srv-agent` call `share_document` on the saved document",
        "read both again, wait 2 seconds, call `unshare_document`, and read both again"
       ]
      },
      "end_state": {
       "must_observe": [
        "`updatedAt` is later after each of the 2 calls",
        "`documents.revision` is unchanged by both"
       ],
       "must_not_observe": [
        "an unchanged `updatedAt`",
        "an empty `shareToken` on the share answer"
       ]
      }
     }
    ],
    "primary": false
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "`13` of 13 surviving names are listed when `srv-reader` calls `tools/list`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "`tools/list` compared with `tools.json`"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Each listed `inputSchema` is deep-equal to the capture when compared, except the added `embeddingSpaceId` on `search_vector`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "the 13 listed entries"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The only added output properties are `hiveLastSeen` on three tools and `writer` on `store_document` when the listed schemas are compared.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "the listed `outputSchema` of `deep_research`"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The client raises 0 `Structured content does not match` errors when it has listed the tools and makes the 13 calls.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "`store_document` on the client that listed the tools"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`get_document` answers `data_plane` `d1` and `source` `d1` when it reads a saved document.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name",
   "positive_example": "`get_document` on `Surviving target`"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`writer` reads `srv-agent` when `srv-editor` has updated the document.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`update_document` with new content"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`embedding_jobs` holds `1` row for revision `2` when the content has changed.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`update_document` with new content"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "A title-only update answers `embeddingStatus` `complete`, `pendingEmbeddingCount` `0` and `embeddingJobId` `null` when the current job is complete.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`update_document` with a new title only"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "`passages` holds `1` row for `Long target` when it has been shrunk to one sentence.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`update_document` on `Long target`"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "`get-vectors` prints `does not contain vectors` for a removed passage id inside 300 seconds when `Long target` has been shrunk.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "the passage ids read before the shrink"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "An unknown id answers code `NOT_FOUND` when `srv-editor` updates it.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`update_document` with an unknown uuid"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "`updatedAt` is later and `documents.revision` is unchanged when `share_document` has answered.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t TOOL-002-UPDATE-KEEPS-WRITER",
   "positive_example": "`share_document` on the saved document"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/documents.ts (MODIFY)",
   "packages/archive/src/door/tools/share.ts (MODIFY)",
   "packages/archive/src/door/catalog.ts (MODIFY)",
   "packages/archive/tests/sprint-02/door-surviving-tools.test.ts (NEW)"
  ],
  "write_prohibited": [
   "packages/archive/src/door/endpoint.ts - TOOL-001 and TOOL-003 write it; TOOL-003 passes `row.outputSchema` through",
   "packages/archive/src/embedding/** and packages/archive/migrations/** - EMB-001's and EMB-002's",
   "packages/archive/tests/harness/** - shared helpers and DOOR-001's capture are used as they are",
   "packages/platform/** and packages/web/** - read as the pattern, never changed"
  ]
 },
 "exclusive_resources": [
  "port:archive-dev"
 ],
 "integration_obligations": [
  {
   "id": "IO-FLOW-RETR02-surviving-tools-same-name",
   "owner_task_id": "TOOL-002",
   "flow_ref": "FLOW-RETR02-surviving-tools-same-name",
   "phase": "post-integration",
   "mandatory": true,
   "completion_rule": "The obligation passes when the locked command for FLOW-RETR02-surviving-tools-same-name exits 0 on the trunk, with 13 of 13 names answering on a client that listed the tools and every sample's keys present with the same value type.",
   "available_after": [
    "EMB-001",
    "EMB-002",
    "TOOL-001",
    "TOOL-002",
    "TOOL-003",
    "TOOL-004",
    "TOOL-005",
    "TOOL-006",
    "TOOL-007"
   ],
   "required_by": [],
   "recheck_on": [],
   "recheck_paths": [
    "packages/archive/src/door/catalog.ts",
    "packages/archive/src/door/tools/documents.ts",
    "packages/archive/tests/sprint-02/door-surviving-tools.test.ts"
   ],
   "build_identity": {
    "kind": "interpreted-source"
   },
   "verification_gates": [],
   "requirements": [],
   "owner_bindings": [
    {
     "owner_task_id": "TOOL-002",
     "flow_ref": "FLOW-RETR02-surviving-tools-same-name",
     "command": "pnpm -C packages/archive exec vitest run tests/sprint-02/door-surviving-tools.test.ts -t FLOW-RETR02-surviving-tools-same-name"
    }
   ]
  }
 ]
}
-->

## Handoff

```json
{
  "task": "TOOL-002",
  "commit_sha": "ab061c7fc5c4c74321e7908541b609ddac423749",
  "done": "Made every one of the 13 surviving names answer at the cloud door in the pre-split shape, on a client that listed the tools first. `update_document` was already written on this branch; this cycle closed the three defects that stopped the two proofs from passing. `catalog.ts` now lists `search_vector`'s output as the CAPTURE's row shape (ten optional row properties, `_id` required) instead of `tools/vector.ts`'s narrower four-key answer, and adds the pre-split `deep_research_result.lastIteration` as an optional property; both are listed in the catalog because `tools/vector.ts` and `tools/research.ts` are other tasks' write scope. The test parses `wrangler vectorize get-vectors` from stdout alone, because wrangler writes a `wrangler.jsonc` config warning on stderr under `CLOUDFLARE_ENV=preview` and the merged stream made `JSON.parse` reject a whole array, and it paginates `list_documents` with `limit: 1` so `nextCursor` is the string the pre-split sample carries rather than the null of a first page over the whole corpus. A `canonicalSchema` helper makes the two JSON-Schema spellings of a nullable type equal (`anyOf:[string,null]` from `zod-to-json-schema` vs `type:['string','null']` from `toJsonSchemaCompat`) and canonicalises nothing else, so a property that stops accepting null still fails. The F-TOOL-002-2 determinism measures are kept unchanged: every write's `embedding_jobs` rows are settled before the next door call, and a call is re-sent once only when no HTTP answer came back at all, recorded as `transportRetries`; no assertion was weakened, skipped or deleted. Both verify commands exit 0: the flow lists 50 names, 13 of 13 answer with `isError` not true and 0 client errors, every listed schema equals `tools.json` plus only the named additions, and the update proof confirms writer `srv-agent`, `documents.revision` 2, one job row for revision 2, `complete`/0/`null` on a title-only change, one passage after the shrink with `does not contain vectors` for the four removed ids, and `NOT_FOUND`/`KEY_SCOPE_MISSING`/`PAYLOAD_TOO_LARGE` for the three refusals. It also removes the `.spec/.../e2e-evidence/FLOW-RETR02-surviving-tools-same-name.red` file a previous attempt committed outside the write boundary.",
  "deviations": [
    "The AC-1 and AC-2 REDs were captured against the task's start state by restoring `documents.ts`, `share.ts` and `catalog.ts` to trunk `main` (8f0c79778) in place and re-running, which is the only tree that reproduces the task file's own `RED input` (`Tool update_document not found`, 49 listed names); the dispatch named `da521e937`, which already carries this task's handler and cannot fail that way. The three originals were restored before any GREEN ran.",
    "The TC-2/TC-3 RED was captured separately against the committed `da521e937` catalog with this cycle's test file unchanged, which is exactly the pre-fix state this cycle repairs: `search_vector outputSchema.results deep-equals the capture` fails on the row schema's `required` array.",
    "`list_documents` is called with `limit: 1` instead of `limit: 5`, so the sample comparison meets the paginated shape it was captured from.",
    "The test gained `firstJsonArray`, which slices the first balanced JSON array out of the CLI's stdout; without it the stderr config warning made `JSON.parse` reject a whole array and `getVectors` always answered `vectors: null`.",
    "The test gained `canonicalSchema`, the nullable-spelling canonicaliser described in the summary; it is a comparison normalisation, not a relaxation of which properties, types or `required` entries are compared.",
    "The flow's red proof is also copied to the flow contract's declared `red_proof` path under `.tmp/`, from the same cycle-3 RED log; nothing was written under `.spec/` beyond removing the stray file."
  ],
  "concerns": [
    "AC-1 needs ~200s and three live dependencies (Workers AI, the preview Vectorize index, the wrangler CLI); across five attempts this cycle, one hit the documented F-TOOL-002-2 connection reset and one hit a transient `wrangler d1 execute` failure, so a single red flow run should be re-run before it is believed.",
    "`catalog.ts` now states `search_vector`'s row shape a second time, in a file separate from the handler's own `searchVectorOutputSchema`; if TOOL-004 widens its declared schema the two can drift, and only this test's deep comparison would catch it.",
    "`deep_research_result` now lists `lastIteration`, which `tools/research.ts` never emits; it is optional so the client accepts every answer, but a consumer that reads the listed schema as a promise may expect the key.",
    "The `transportRetries` re-send covers a call that got no HTTP answer at all; if a reset ever happened after the Worker committed a write, the revision and job-row assertions are what catch it, not the retry."
  ],
  "findings": [
    "`wrangler vectorize get-vectors` writes its JSON on stdout and, under `CLOUDFLARE_ENV=preview`, a `wrangler.jsonc` warning on stderr (`The following vars exist at the top level, but not on \"env.preview.vars\" … DOOR_MODE`), so any helper that concatenates the two streams cannot parse the answer.",
    "`packages/archive/src/door/tools/vector.ts` declares a `searchVectorOutputSchema` whose row requires `title`, `content` and `score`, while the pre-split registry required only `_id`; the listed shape and the handler's own declaration now differ by design, and the capture is the contract.",
    "A `wrangler d1 execute` read inside an AC-1 run failed once with `no such table: embedding_jobs` while `wrangler dev` held the same `--persist-to` directory; the identical command passed on the next run, so this is a transient local-D1 fault of the same family as F-TOOL-002-2 and not a schema defect.",
    "`packages/archive/src/door/tools/list.ts` returns `nextCursor: null` whenever `hasMore` is false, so a pre-split sample captured from a paginated answer can only be compared by making a paginated call.",
    "Trunk advanced past this branch's merge base with a state-only commit (8f0c79778), so a branch cut earlier carries a stale `state.json` in its diff; a landing helper that re-merges trunk resolves it, a plain fast-forward would not."
  ],
  "scope_impact": [],
  "feedback": [
    "AGENT INSTRUCTIONS send the RED to `.tmp/TOOL-002/cycle-1/red/` while the run rules require the evidence root with no `.tmp` commits; the two should name one path.",
    "The task's `RED input` says \"on the Sprint 01 door\", but its dispatch rule names `da521e937`, which already contains this task's handler; the RED can only be reproduced on pre-task trunk.",
    "The scenario pins `list_documents` as one of the 13 calls but not its arguments, which leaves the sample comparison's pagination implicit."
  ]
}
```
