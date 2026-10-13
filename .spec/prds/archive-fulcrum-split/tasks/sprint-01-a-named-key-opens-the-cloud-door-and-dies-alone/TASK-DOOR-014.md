# DOOR-014 — Accept one whole research delivery through `research_deliver`

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: L
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: Backlog
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** A Fulcrum key holds `archive:read` and `research:operate` only, so admission refuses it on `store_document`. Nothing else creates a document, so a Fulcrum key cannot be shown to push until a push exists.

**Why it matters.** `research_deliver` is the door half of CAP-DELIV-01 and the only way Fulcrum creates documents (04-api-design.md line 25). UC-CLIENT-01 AC-5 needs it in this sprint. Gate step 15 delivers one document with a source and a figure, and step 18 reads it back with `writer` `gate-fulcrum-<RUN>`.

**Current.** At HEAD 4f6ff66ec the device has no delivery tool: a save is one insert, a chunk pass and a pending embedding intent (`packages/platform/src/mcp/executor.ts` lines 1820-1883). After DOOR-012 the archive has the delivery, source and figure tables (DOOR-003), the R2 bucket (DOOR-002), the save path and chunker (DOOR-010), the measured caps (DOOR-013) and admission by scope (DOOR-006), and no tool that uses them together.

**Desired.** One catalog row and one handler for the autonomous form. Figure bytes stage in R2 where no row points at them, then ONE D1 batch commits the document, its sources, its figure rows, its passages, the embedding intent and the delivery row. The writer is the delivering client. A refused delivery lands nothing.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Register `research_deliver` as one new row in `catalog.ts`: scope `research:operate` and `readOnlyHint: false`. The input is the autonomous form: `deliveryId`, `localRunId`, `document` with `title` and `content`, `sources[]` with `url` and `title`, and `figures[]` with `filename`, `contentType` and `dataBase64`.
- MUST: Check everything before the first write, in this order: the strict input shape (an unknown key such as `requestId` answers `SCHEMA_REJECTED` naming the field), the byte length of `document.content` against the cap that `store_document` reads from `limits.ts` (`PAYLOAD_TOO_LARGE` stating the cap in bytes), and each figure's `dataBase64` (one that does not decode answers `INVALID_FIGURE` naming the filename).
- MUST: Mint the document id with `crypto.randomUUID()`, stage each figure's bytes in R2 under a key that holds that new id, then commit the document, its sources, its figure rows, its passages and FTS rows, one pending `embedding_jobs` row and the `fulcrum_deliveries` row in ONE `db.batch()`.
- MUST: Set the document's `writer_client_id` to the authenticated client in that same batch, and store on the delivery row the document id, the `deliveredAt` time and the SHA-256 digest of the payload.
- MUST: Answer `structuredContent` with exactly `deliveryId`, `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`, the same values the batch stored.
- NEVER: Write a document row outside the batch, or return a confirmation before the batch has committed: a failed batch leaves no document, no source, no figure row and no delivery row.
- NEVER: Take the writer, the document id or `deliveredAt` from caller input.
- NEVER: Accept the requested form: `requestId` and `claimGeneration` arrive with claims in a later sprint.
- NEVER: Edit `endpoint.ts`, `admission.ts`, `limits.ts`, `documents.ts`, the migration, `packages/web/**` or `packages/platform/src/mcp/**`.
- STRICTLY: The proof seeds only the two clients, through the real CLI, and observes through `research_deliver`, `get_document`, SELECT-only `d1Rows()` and `r2Object()` on the real Worker's local D1 and R2. No mock, no stub, no skipped case, no SQL write.
- STRICTLY: A second call with the same `deliveryId` is DOOR-015's behavior. Until it lands, that call fails the batch on the UNIQUE constraint, lands nothing and answers `isError` `true`; because the R2 key holds the new document id, it cannot overwrite a committed figure.

## SPECIFICATION

**Objective:** Serve `research_deliver` in its autonomous form, so that one call from a `research:operate` key lands a whole document, its sources and its figure bytes, confirmed by id and attributed to the delivering client, and a refused delivery lands nothing.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` exits 0. As `dlv-fulcrum`, one call with `deliveryId` `dlv-d1` answers `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`. `get_document` as `dlv-reader` shows title `Gate delivered report` and `writer` `dlv-fulcrum`. D1 holds `1` source row, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row and `1` pending `embedding_jobs` row, and the R2 object is `70` bytes with the sent PNG's SHA-256. A key without `research:operate` gets `KEY_SCOPE_MISSING`, a payload with `requestId` gets `SCHEMA_REJECTED` naming `requestId`, and a content one byte over the cap gets `PAYLOAD_TOO_LARGE` stating the cap; after those 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows. Gate steps 15 and 18 read the same confirmation and the same writer on preview, and the catalog then holds the seven tools gate step 31 lists.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **deliver_world** (cli): On a fresh archive from `startDoor()`, clients `dlv-fulcrum` (archive:read,research:operate) and `dlv-reader` (archive:read) issued with the real CLI. `documents`, `sources` and `fulcrum_deliveries` hold 0 rows and the local R2 bucket holds 0 objects.
  - `documents`: 0 rows
  - `fulcrum_deliveries`: 0 rows
  - R2: 0 objects
  - `dlv-fulcrum`: MAY `read, deliver research`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — One call from a `research:operate` key lands a whole document, its sources and its figure bytes, and a refused delivery lands nothing

**GIVEN** a fresh archive with 0 documents, 0 deliveries and 0 R2 objects, and two clients: `dlv-fulcrum` with `archive:read` and `research:operate`, and `dlv-reader` with `archive:read` only  
**WHEN** `dlv-fulcrum` calls `research_deliver` with `deliveryId` `dlv-d1`, one document, one source and the 70-byte figure `dot.png`, and on a second fresh archive `dlv-reader` delivers, `dlv-fulcrum` delivers with an added `requestId`, and `dlv-fulcrum` delivers a `document.content` one byte over the cap  
**THEN** the first call answers `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`; `get_document` as `dlv-reader` shows title `Gate delivered report`, content starting `Signal lamps replaced` and `writer` `dlv-fulcrum`; D1 holds `1` source row with url `https://example.com/sorrel`, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row for `dlv-d1` and `1` pending `embedding_jobs` row; the R2 object at the stored key is `70` bytes with the sent PNG's SHA-256; the `dlv-reader` call answers `code` `KEY_SCOPE_MISSING` naming `research:operate`, the `requestId` call answers `code` `SCHEMA_REJECTED` naming `requestId`, the oversize call answers `code` `PAYLOAD_TOO_LARGE` stating the cap in bytes, and after those 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-deliver.test.ts` |
| Test function | `DOOR-014-DELIVER-WHOLE` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - `research_deliver` returns a hardcoded confirmation and writes nothing
  - the figure bytes are dropped, so the row exists with its R2 object absent
  - sources are omitted from the batch
  - the writer is left empty instead of the delivering client
- **evidence**: api_response, db_query, file_artifact (capture required: True)
  - example: the confirmation
  - example: row counts for the delivered document
  - example: the figure object read back from local R2
- **build proof** — anything that proves one call from a `research:operate` key lands a whole document, its sources and its figure bytes, confirmed by id and attributed to the delivering client, and that a refused delivery lands nothing
  - example: stage figure bytes in R2, then one `db.batch()` for the document, sources, figure rows, passages, embedding intent and the delivery row
- **case 1** — start `deliver_world` · actor: api_client
  - step: as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d1`, `localRunId` `dlv-run1`, document title `Gate delivered report` and content `Signal lamps replaced the heliograph on the Sorrel line.`, one source with url `https://example.com/sorrel` and title `Sorrel line history`, and one figure `dot.png` of type `image/png` holding the 70-byte 1x1 PNG as `dataBase64`
  - step: as `dlv-reader`, call `get_document` with the returned `documentId`
  - step: query local D1 for the document's source, figure, `fulcrum_deliveries` and `embedding_jobs` rows
  - step: read the figure object from local R2 at the stored key
  - must_observe: the answer's `structuredContent` is `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`
  - must_observe: `get_document` shows title `Gate delivered report`, content starting `Signal lamps replaced`, and `writer` `dlv-fulcrum`
  - must_observe: D1 holds `1` source row with url `https://example.com/sorrel`, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row for `dlv-d1` and `1` pending `embedding_jobs` row
  - must_observe: the R2 object is `70` bytes and its SHA-256 equals the sent PNG's
  - must_not_observe: `documents` still at 0 rows
  - must_not_observe: a figure row with no R2 object behind it
  - must_not_observe: `writer` `null` on the delivered document
- **case 2** — start `deliver_world` · actor: api_client
  - step: as `dlv-reader`, call `research_deliver` with `deliveryId` `dlv-d2` and the same body
  - step: as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d3` and an added `requestId` `req-1`
  - step: as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d4` and a `document.content` one byte over the cap in `limits.ts`
  - step: count `documents` and `fulcrum_deliveries` rows
  - must_observe: the `dlv-reader` call answers `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `research:operate`
  - must_observe: the `requestId` call answers `isError` `true` with `code` `SCHEMA_REJECTED` naming `requestId`
  - must_observe: the oversize call answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE` stating the cap in bytes
  - must_observe: after the 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows
  - must_not_observe: a `documentId` in any refusal
  - must_not_observe: a document row left behind by a refused delivery
  - must_not_observe: an empty error text

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `status` equals `delivered` when `dlv-fulcrum` delivers one document with one source and one figure. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-2 | `get_document` shows `writer` `dlv-fulcrum` when `dlv-reader` reads the delivered `documentId`. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-3 | The R2 object at the stored figure key holds 70 bytes when the delivery has been confirmed. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-4 | The count of `sources` rows for the delivered document equals 1 when the delivery has been confirmed. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-5 | `research_deliver` answers `code` `KEY_SCOPE_MISSING` when the calling key holds no `research:operate` scope. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-6 | `research_deliver` answers `code` `SCHEMA_REJECTED` when the payload carries `requestId`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-7 | `research_deliver` answers `code` `PAYLOAD_TOO_LARGE` when `document.content` is one byte over the cap in `limits.ts`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |
| TC-8 | The count of `documents` rows equals 0 when three deliveries have been refused on a fresh archive. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :25-25 — research_deliver: the autonomous form, R2 staging, one D1 batch, the confirmation keys
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :54-64 — refusal codes: KEY_SCOPE_MISSING, PAYLOAD_TOO_LARGE, SCHEMA_REJECTED and what each must name
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :13-35 — CAP-DELIV-01: the door-side hops and the failure modes this sprint claims
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :16-27 — documents, document_assets, sources, fulcrum_deliveries and embedding_jobs: the rows one delivery writes
- packages/platform/src/mcp/executor.ts :1820-1883 — the save path a delivery mirrors: insert, chunk, pending embedding intent

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/deliver.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-deliver.test.ts (NEW)

**Write scope** (what each allowed write may change)

- packages/archive/src/door/tools/deliver.ts: the `research_deliver` handler, its strict input schema and `payloadDigest()`
- packages/archive/src/door/catalog.ts: one new row, `research_deliver`; every existing row stays byte-unchanged
- packages/archive/tests/sprint-01/door-deliver.test.ts: the one door-lane proof, `DOOR-014-DELIVER-WHOLE`

**WRITE-PROHIBITED**

- packages/web/** - no cockpit change
- packages/platform/src/mcp/** - the device save path is read, never edited
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - DOOR-004 to DOOR-006 and CFW-007 own them
- packages/archive/src/door/limits.ts - DOOR-013 owns the measured caps
- packages/archive/src/door/tools/documents.ts and packages/archive/src/ingest/chunk.ts - DOOR-010 owns the save path and the chunker
- packages/archive/migrations/** - DOOR-003 owns the schema
- packages/archive/wrangler.jsonc - DOOR-002, DOOR-021, CFW-007 and DOOR-018 own the bindings
- packages/archive/tests/harness/** - DOOR-016, CLI-102 and DOOR-001 own the harness and the capture

## CAPABILITY CHAIN

- **touches**: CAP-DELIV-01, CAP-KEY-01, CAP-EMBD-01
- **provide**: research_deliver, autonomous form: {deliveryId, localRunId, document, sources[], figures[]}
- **provide**: confirmation {deliveryId, documentId, status: 'delivered', deliveredAt}
- **provide**: delivered document whose writer is the delivering client
- **consume**: R2 bucket bindings (DOOR-002, DOOR-021)
- **consume**: fulcrum_deliveries table (DOOR-003)
- **consume**: chunking and embedding intent (DOOR-010)
- **consume**: measured size limits (DOOR-013)
- **consume**: admission by research:operate (DOOR-006)
- **consume**: `startDoor()`, `connectClient()` and `r2Object()` (DOOR-016), `holo()` and `d1Rows()` (CLI-102)
- **boundary_contract**: figures stage in R2 invisibly, then ONE D1 batch commits document visibility and the delivery confirmation together
- **boundary_contract**: research:operate is checked on every call
- **boundary_contract**: a failed batch leaves nothing visible

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (research_deliver; Fulcrum delivery contract)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DELIV-01, CAP-EMBD-01)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md (Delivery and cancellation)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md (gate steps 15, 18, 31)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (mcp-planner: NOT CLAIMED HERE; ruling F7)

**Interaction notes**

- READ FIRST, once the earlier waves have landed: `packages/archive/migrations/0001_door_v1.sql` for the `documents`, `sources`, `document_assets`, `fulcrum_deliveries` and `embedding_jobs` columns; `src/door/tools/documents.ts` for the statements a save writes and its `PAYLOAD_TOO_LARGE` check; `src/door/limits.ts` for the cap; `src/door/errors.ts` for the `isError` builder; `src/door/catalog.ts` for the row shape; `wrangler.jsonc` for the D1 and R2 binding names.
- ONE SAVE PATH: reuse `src/ingest/chunk.ts` and every statement builder that `documents.ts` exports for the document, passage, FTS and embedding-intent rows. If `documents.ts` exports none, build the same statements here from the same chunker and name the duplication in the commit body, so that DOOR-010's owner can lift it.
- TEST SHAPE: one `it()` whose title starts with `DOOR-014-DELIVER-WHOLE`, with its own timeout of 180 seconds, because it boots two doors. Each case runs on its own fresh archive: the second case counts `0` rows after its refusals. Call `stop()` in a `finally` block.
- FIGURE: use the PNG of gate step 15, `iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==`. Assert in the test that it decodes to 70 bytes before sending it, and compare SHA-256 values, never lengths alone.
- READ-BACK: use `d1Rows(persistTo, 'SELECT …')` for the source, figure, delivery and embedding rows. Take the R2 key from the figure row, then read the object with `r2Object(persistTo, key)`. Assert first that the archive starts with 0 documents.
- STRICT INPUT: the handler, not the SDK gate, must refuse `requestId`. A plain object schema in the SDK gate strips unknown keys, and a strict one answers the SDK's own validation text with no `code`. Give the SDK a shape that lets unknown keys through, parse strictly in the handler, and turn the first issue's path into `SCHEMA_REJECTED` naming it. The RED run shows which of the two wrong answers the unchanged gate gives.
- OVERSIZE: import the cap from `limits.ts` in the test and send `document.content` of cap + 1 bytes of `a`. The refusal text states the cap as a number of bytes. Compare byte length, not string length.
- ORDER OF WRITES: R2 first, then one batch. Until the batch commits no row points at the staged keys, so they are invisible. If the batch fails, the objects are orphans no reader can reach; their cleanup belongs to a later sprint.
- DELIVERED AT: take one `new Date().toISOString()` before the batch, store it on the delivery row and return that same value. DOOR-015 returns it again unchanged.
- DIGEST: export `payloadDigest()` from `deliver.ts`. It is the SHA-256 hex of a JSON array built in a fixed order from the parsed input, so equal payloads give equal digests whatever key order the caller used.
- LOCK: the row carries `readOnlyHint: false`, so CFW-007's production write lock covers it with no edit. The write-lock gate in the verification table re-proves it.
- GATE: step 15 sends this call through the MCP inspector with `document`, `sources` and `figures` as JSON arguments, and step 18 reads the delivered document as `gate-b` with `writer` `gate-fulcrum-<RUN>`.

**Pattern:**

```ts
// packages/archive/src/door/tools/deliver.ts
// Binding, column and helper names are illustrative: take them from wrangler.jsonc,
// migrations/0001_door_v1.sql, errors.ts, limits.ts and documents.ts.
export async function payloadDigest(p: Delivery): Promise<string> {
  const canonical = JSON.stringify([
    p.deliveryId, p.localRunId, p.document.title, p.document.content,
    p.sources.map((s) => [s.url, s.title]),
    p.figures.map((f) => [f.filename, f.contentType, f.dataBase64]),
  ]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function researchDeliver(env: Env, client: Client, raw: unknown) {
  const parsed = deliverySchema.safeParse(raw); // strict: an unknown key is an issue
  if (!parsed.success) return toolError('SCHEMA_REJECTED', fieldOf(parsed.error)); // names the field, for example requestId
  const p = parsed.data;
  if (new TextEncoder().encode(p.document.content).length > MAX_ROW_BYTES) {
    return toolError('PAYLOAD_TOO_LARGE', `document.content is over the cap of ${MAX_ROW_BYTES} bytes`);
  }
  const figures = p.figures.map((f, i) => ({ ...f, bytes: decodeBase64(f.dataBase64), key: '' as string, i }));
  const bad = figures.find((f) => f.bytes === null);
  if (bad) return toolError('INVALID_FIGURE', `${bad.filename} does not decode as base64`);

  const documentId = crypto.randomUUID(); // never from the caller
  const deliveredAt = new Date().toISOString();
  for (const f of figures) { // staged first: no row points at these keys yet
    f.key = `deliveries/${documentId}/${f.i}-${f.filename}`;
    await env.FILES.put(f.key, f.bytes, { httpMetadata: { contentType: f.contentType } });
  }
  await env.DB.batch([ // ONE batch: every row or none
    ...documentStatements(env.DB, { id: documentId, ...p.document, writerClientId: client.clientId }), // document, passages, FTS, pending embedding_jobs
    ...p.sources.map((s) => insertSource(env.DB, documentId, s)),
    ...figures.map((f) => insertFigure(env.DB, documentId, f)),
    insertDelivery(env.DB, { deliveryId: p.deliveryId, localRunId: p.localRunId, documentId, deliveredAt, digest: await payloadDigest(p) }),
  ]);
  return { deliveryId: p.deliveryId, documentId, status: 'delivered' as const, deliveredAt };
}
```

**Pattern source:** `packages/platform/src/mcp/executor.ts:1820-1883 (the save path a delivery mirrors); .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:25 (the contract)`

**Anti-pattern:** A confirmation returned before the batch commits; the document inserted first and its sources or figures in later statements; figure bytes stored in D1; an R2 key built from `deliveryId` alone, which lets a repeat overwrite committed bytes; `writer_client_id`, `documentId` or `deliveredAt` taken from the caller; a strict SDK schema whose refusal carries no `code`; a non-strict parse that drops `requestId` and accepts the delivery; a second chunker; rows or objects seeded by SQL or by a direct R2 write in the test; a mocked D1 or R2.

## AGENT INSTRUCTIONS (TDD Flow)

Read the migration, `documents.ts`, `limits.ts`, `errors.ts`, `catalog.ts` and `wrangler.jsonc` as the earlier waves left them. Write the test FIRST and run the verify command with no `research_deliver` row in the catalog: it must fail at the first delivery, refused as an unknown tool. Save that RED output under `.tmp/DOOR-014/cycle-1/red/`. Then add the handler and the one catalog row and turn the test GREEN; save the output under `.tmp/DOOR-014/cycle-1/green/`. Never write the handler before its RED is on disk. Build the refusals before the writes, in the order CRITICAL CONSTRAINTS gives, and prove with the second case that each one lands nothing. If the cap in `limits.ts` or a save statement in `documents.ts` is wrong, stop and raise a fix task on its owner. Before review, run the write-lock gate.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, no `research_deliver` row) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` | fails at the first delivery: `research_deliver` is not in the catalog, so the call is refused as an unknown tool; output saved under `.tmp/DOOR-014/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-014/cycle-1/green/` |
| tool list still uniform | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0: every key sees the same tools and every tool carries a boolean `readOnlyHint` |
| production write lock covers the new row | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` | exit 0: under `DOOR_MODE` `read-only` `research_deliver` is refused `ARCHIVE_READ_ONLY` |
| save path unchanged | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` | exit 0: `store_document` still writes its document, passages and pending embedding intent |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file present at this wave still passes |
| one batch | `grep -c 'batch(' packages/archive/src/door/tools/deliver.ts` | prints `1` |
| no requested form | `grep -c claimGeneration packages/archive/src/door/tools/deliver.ts` | prints `0` |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/deliver.ts packages/archive/src/door/catalog.ts packages/archive/tests/sprint-01/door-deliver.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the `.tmp/DOOR-014/**` logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: CAP-DELIV-01 names mcp-implementer as owner of the door side.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-014/cycle-N/`
- the GREEN log holds the confirmation, the D1 row counts for the delivered document, the R2 object's size and SHA-256, and the three refusals; it holds no key
- the write-lock gate output
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 proven against the real Worker on `wrangler dev` with local D1 and local R2, with each negative control failing the stated way
- The `verify` command selects this task's own test file and exactly one test
- Every check runs before the first write; R2 is staged before one batch; no confirmation precedes the commit
- The writer, the document id and `deliveredAt` come only from the Worker; the delivery row stores the payload digest
- The catalog gains exactly one row, `research_deliver`, with scope `research:operate` and `readOnlyHint: false`, and then holds seven tools
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-012, DOOR-013
- Blocks: DOOR-015

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/security.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

CATALOG CHAIN (ruling F7): `catalog.ts` has one writer per wave: DOOR-010, DOOR-006, DOOR-011, DOOR-019, DOOR-012, then this task, its last writer. After it the catalog holds exactly the seven tools gate step 31 lists: `get_document`, `list_documents`, `research_deliver`, `search_fts`, `share_document`, `store_document` and `unshare_document`. || NOT CLAIMED HERE (mcp-planner promotion notes): no record in this sprint proves `INVALID_FIGURE`, the failed-batch drill, the partial-upload drill, or a key revoked in the middle of a write; the PRD leaves the storage drills open until Sprint 11. The `INVALID_FIGURE` refusal is still built here, because undecodable input must not reach R2, but no AC claims it. || DIGEST STORED HERE, FLAGGED FOR THE ORCHESTRATOR: migration 0001 gives `fulcrum_deliveries` a payload digest column (DOOR-003 provides it), so this task writes the digest with the row and exports `payloadDigest()`. DOOR-015 then adds only the lookup and the comparison. This moves a few lines of the committed DOOR-015 brief one wave earlier, inside the same file and owner; no proof, write path or dependency changes. || REPEATED ID BEFORE DOOR-015: a second call with a used `deliveryId` fails the batch on the UNIQUE constraint and lands nothing. The R2 key holds the new document id, so that call cannot overwrite a committed figure; it leaves one orphan object, which no row points at. || CHAINS: CAP-DELIV-01 door side only (the hive outbox, the drills and the requested form are later sprints); CAP-EMBD-01 first hop only (the pending `embedding_jobs` row; the retry worker is a later sprint). || SEAMS: the cap comes from DOOR-013's `limits.ts` and the save statements from DOOR-010's `documents.ts`; a defect in either is a fix task on its owner, not an edit here. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-014/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{"version": "1", "task_id": "DOOR-014", "tdd_mode": "red_first", "verification_policy": {"requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true}, "fixtures": {"deliver_world": {"description": "On a fresh archive from `startDoor()`, clients `dlv-fulcrum` (archive:read,research:operate) and `dlv-reader` (archive:read) issued with the real CLI. `documents`, `sources` and `fulcrum_deliveries` hold 0 rows and the local R2 bucket holds 0 objects.", "seed_method": "cli", "records": ["`documents`: 0 rows", "`fulcrum_deliveries`: 0 rows", "R2: 0 objects", "`dlv-fulcrum`: MAY `read, deliver research`"]}}, "requirements": [{"id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN a fresh archive with 0 documents, 0 deliveries and 0 R2 objects, and two clients: `dlv-fulcrum` with `archive:read` and `research:operate`, and `dlv-reader` with `archive:read` only WHEN `dlv-fulcrum` calls `research_deliver` with `deliveryId` `dlv-d1`, one document, one source and the 70-byte figure `dot.png`, and on a second fresh archive `dlv-reader` delivers, `dlv-fulcrum` delivers with an added `requestId`, and `dlv-fulcrum` delivers a `document.content` one byte over the cap THEN the first call answers `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`; `get_document` as `dlv-reader` shows title `Gate delivered report`, content starting `Signal lamps replaced` and `writer` `dlv-fulcrum`; D1 holds `1` source row with url `https://example.com/sorrel`, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row for `dlv-d1` and `1` pending `embedding_jobs` row; the R2 object at the stored key is `70` bytes with the sent PNG's SHA-256; the `dlv-reader` call answers `code` `KEY_SCOPE_MISSING` naming `research:operate`, the `requestId` call answers `code` `SCHEMA_REJECTED` naming `requestId`, the oversize call answers `code` `PAYLOAD_TOO_LARGE` stating the cap in bytes, and after those 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows", "flow_ref": null, "test_file": "packages/archive/tests/sprint-01/door-deliver.test.ts", "test_function": "DOOR-014-DELIVER-WHOLE", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE", "test_tier": "integration", "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI", "unit_test_justified": null, "surface_policy": null, "scenario": {"primary": true, "tier": "visible", "test_tier": "integration", "verification_service": "real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI", "topology": "single-node", "negative_control": {"would_fail_if": ["`research_deliver` returns a hardcoded confirmation and writes nothing", "the figure bytes are dropped, so the row exists with its R2 object absent", "sources are omitted from the batch", "the writer is left empty instead of the delivering client"]}, "evidence": {"forms": ["api_response", "db_query", "file_artifact"], "examples": ["the confirmation", "row counts for the delivered document", "the figure object read back from local R2"], "required_capture": true}, "build_proof": {"range": "anything that proves one call from a `research:operate` key lands a whole document, its sources and its figure bytes, confirmed by id and attributed to the delivering client, and that a refused delivery lands nothing", "examples": ["stage figure bytes in R2, then one `db.batch()` for the document, sources, figure rows, passages, embedding intent and the delivery row"]}, "cases": [{"start_ref": "deliver_world", "action": {"actor": "api_client", "steps": ["as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d1`, `localRunId` `dlv-run1`, document title `Gate delivered report` and content `Signal lamps replaced the heliograph on the Sorrel line.`, one source with url `https://example.com/sorrel` and title `Sorrel line history`, and one figure `dot.png` of type `image/png` holding the 70-byte 1x1 PNG as `dataBase64`", "as `dlv-reader`, call `get_document` with the returned `documentId`", "query local D1 for the document's source, figure, `fulcrum_deliveries` and `embedding_jobs` rows", "read the figure object from local R2 at the stored key"]}, "end_state": {"must_observe": ["the answer's `structuredContent` is `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`", "`get_document` shows title `Gate delivered report`, content starting `Signal lamps replaced`, and `writer` `dlv-fulcrum`", "D1 holds `1` source row with url `https://example.com/sorrel`, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row for `dlv-d1` and `1` pending `embedding_jobs` row", "the R2 object is `70` bytes and its SHA-256 equals the sent PNG's"], "must_not_observe": ["`documents` still at 0 rows", "a figure row with no R2 object behind it", "`writer` `null` on the delivered document"]}}, {"start_ref": "deliver_world", "action": {"actor": "api_client", "steps": ["as `dlv-reader`, call `research_deliver` with `deliveryId` `dlv-d2` and the same body", "as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d3` and an added `requestId` `req-1`", "as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d4` and a `document.content` one byte over the cap in `limits.ts`", "count `documents` and `fulcrum_deliveries` rows"]}, "end_state": {"must_observe": ["the `dlv-reader` call answers `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `research:operate`", "the `requestId` call answers `isError` `true` with `code` `SCHEMA_REJECTED` naming `requestId`", "the oversize call answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE` stating the cap in bytes", "after the 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows"], "must_not_observe": ["a `documentId` in any refusal", "a document row left behind by a refused delivery", "an empty error text"]}}]}, "maps_to_ac": null}, {"id": "TC-1", "type": "test_criterion", "description": "`status` equals `delivered` when `dlv-fulcrum` delivers one document with one source and one figure.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-2", "type": "test_criterion", "description": "`get_document` shows `writer` `dlv-fulcrum` when `dlv-reader` reads the delivered `documentId`.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-3", "type": "test_criterion", "description": "The R2 object at the stored figure key holds 70 bytes when the delivery has been confirmed.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-4", "type": "test_criterion", "description": "The count of `sources` rows for the delivered document equals 1 when the delivery has been confirmed.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-5", "type": "test_criterion", "description": "`research_deliver` answers `code` `KEY_SCOPE_MISSING` when the calling key holds no `research:operate` scope.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-6", "type": "test_criterion", "description": "`research_deliver` answers `code` `SCHEMA_REJECTED` when the payload carries `requestId`.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-7", "type": "test_criterion", "description": "`research_deliver` answers `code` `PAYLOAD_TOO_LARGE` when `document.content` is one byte over the cap in `limits.ts`.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}, {"id": "TC-8", "type": "test_criterion", "description": "The count of `documents` rows equals 0 when three deliveries have been refused on a fresh archive.", "maps_to_ac": "AC-1", "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"}]}
-->
