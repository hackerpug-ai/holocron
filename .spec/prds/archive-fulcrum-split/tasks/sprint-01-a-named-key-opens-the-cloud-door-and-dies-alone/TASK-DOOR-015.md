# DOOR-015 — Answer a repeated delivery id with the stored confirmation or `DELIVERY_ID_CONFLICT`

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: M
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 8b667761692ed5a47875d9e957c16dba19fc99ec
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## BACKGROUND

**Problem.** A hive that never receives the confirmation of a delivery sends the same delivery again. After DOOR-014 that second call fails on the UNIQUE `deliveryId` constraint and answers an error, so a delivery that succeeded looks failed.

**Why it matters.** CAP-DELIV-01 promises that a finished run lands exactly once: a lost confirmation is answered with the stored one and never a second copy, and the same id with a different payload is `DELIVERY_ID_CONFLICT` before committed figure bytes change (09-capability-chains.md lines 25-31). Gate step 16 repeats a delivery and reads the same `documentId` and `deliveredAt`; step 17 changes the body and reads `DELIVERY_ID_CONFLICT`.

**Current.** After DOOR-014, `deliver.ts` checks the input, stages figures in R2 under a key that holds the new document id, and commits one batch. The delivery row stores the document id, `deliveredAt` and the payload digest. Nothing reads that row back.

**Desired.** One lookup by `deliveryId` before any R2 write. The same digest returns the stored confirmation unchanged. A different digest is refused and nothing is written. The first delivery path is unchanged.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Look the `deliveryId` up in `fulcrum_deliveries` after DOOR-014's input checks and before any R2 write or batch.
- MUST: When a row exists and its stored digest equals `payloadDigest()` of the incoming payload, answer the stored confirmation unchanged: the same `deliveryId`, `documentId`, `status` `delivered` and `deliveredAt` that the first call returned, read from that row.
- MUST: When a row exists and the digests differ, answer `isError` `true` with `code` `DELIVERY_ID_CONFLICT` through the `isError` builder in `errors.ts`, and write nothing: no document change, no R2 write, no new row.
- NEVER: Rebuild the confirmation with a new time or a new document id, or create a second document for a used `deliveryId`.
- NEVER: Touch R2 before the digest comparison, or overwrite, delete or stage again a committed figure object.
- NEVER: Compare less than the whole payload: a changed title, content, source or figure byte gives a different digest.
- NEVER: Edit `catalog.ts`, `endpoint.ts`, `admission.ts`, `documents.ts`, the migration, `packages/web/**` or `packages/platform/src/mcp/**`. The row DOOR-014 registered stays as it is.
- STRICTLY: The proof seeds its world through the real CLI and one real `research_deliver` call, and observes through `research_deliver`, `get_document`, SELECT-only `d1Rows()`, `r2Object()` and a read-only count of the local R2 blob files. No mock, no stub, no skipped case, no SQL write.
- STRICTLY: The fixture calibrates the R2 count: it reads `1` after the seed delivery, or the test fails before either case runs.

## SPECIFICATION

**Objective:** Make a repeated `deliveryId` safe: the same payload returns the first confirmation and adds nothing, and a changed payload is refused `DELIVERY_ID_CONFLICT` before the document or its figure bytes change.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` exits 0. After one delivery with `deliveryId` `rty-d1`, the identical call answers the same `documentId` and the same `deliveredAt` with `status` `delivered`, and `documents` still holds exactly `1` row and R2 exactly `1` object. The same id with content `A changed report body.` and different figure bytes answers `isError` `true` with `code` `DELIVERY_ID_CONFLICT`; `get_document` still starts `Signal lamps replaced`, and the R2 object is still `70` bytes with the original SHA-256. Gate steps 16 and 17 read the same two answers on preview, and step 18 reads the unchanged document.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **delivered_once** (public_api): On a fresh archive from `startDoor()`, clients `rty-fulcrum` (archive:read,research:operate) and `rty-reader` (archive:read) issued with the real CLI. As `rty-fulcrum`, one `research_deliver` call with `deliveryId` `rty-d1`, `localRunId` `rty-run1`, title `Gate delivered report`, content `Signal lamps replaced the heliograph on the Sorrel line.`, one source and the 70-byte figure `dot.png` has answered `status` `delivered`. Its `documentId` and `deliveredAt` are kept.
  - `documents`: 1 row
  - `fulcrum_deliveries`: 1 row, `rty-d1`
  - R2: 1 object, 70 bytes

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A repeated delivery id returns the first confirmation, and a changed payload on it is refused before anything changes

**GIVEN** one delivery already confirmed for `deliveryId` `rty-d1` as `rty-fulcrum`: 1 document, 1 delivery row and 1 R2 object of 70 bytes, with its `documentId` and `deliveredAt` kept  
**WHEN** `rty-fulcrum` sends the identical payload again, and then sends `rty-d1` with `document.content` changed to `A changed report body.` and `dot.png` replaced by different bytes  
**THEN** the identical call answers the same `documentId` and the same `deliveredAt` as the first call with `status` `delivered`, and `documents` still holds exactly `1` row and R2 exactly `1` object; the changed call answers `isError` `true` with `code` `DELIVERY_ID_CONFLICT`; `get_document` as `rty-reader` still shows content starting `Signal lamps replaced`; the R2 object is still `70` bytes with the original SHA-256; `documents` still holds exactly `1` row

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-deliver-retry.test.ts` |
| Test function | `DOOR-015-RETRY-OR-CONFLICT` |
| Tier | `integration` |
| Verification service | real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real archive Worker on `wrangler dev` (workerd) with local D1 and R2, driven over Streamable HTTP by the official MCP SDK client; client rows written by the real `holo clients` CLI
- **negative control** — would fail if:
  - the retry path is absent, so the second identical call creates a second document
  - the digest check is a stub that treats every payload as equal, so the changed body is accepted
  - the figure is overwritten before the digest is compared
  - the stored confirmation is rebuilt with a new `deliveredAt` instead of returned unchanged
- **evidence**: api_response, db_query, file_artifact (capture required: True)
  - example: the first and second confirmations side by side
  - example: the conflict result
  - example: the figure object's SHA-256 before and after
- **build proof** — anything that proves a repeated delivery id with the same payload returns the first confirmation and adds nothing, and that the same id with a changed payload is refused before the document or its figure bytes change
  - example: store a digest of the whole payload on the delivery row and compare it before touching R2
- **case 1** — start `delivered_once` · actor: api_client
  - step: as `rty-fulcrum`, send the identical `research_deliver` payload again
  - step: count `documents` rows and R2 objects
  - must_observe: the answer repeats the same `documentId` and the same `deliveredAt` as the first call, with `status` `delivered`
  - must_observe: `documents` still holds exactly `1` row and R2 exactly `1` object
  - must_not_observe: a second `documentId`
  - must_not_observe: a `documents` count of `2`
  - must_not_observe: an empty answer
- **case 2** — start `delivered_once` · actor: api_client
  - step: as `rty-fulcrum`, send `deliveryId` `rty-d1` again with `document.content` changed to `A changed report body.` and `dot.png` replaced by different bytes
  - step: as `rty-reader`, call `get_document` on the delivered id
  - step: read the figure object from local R2
  - must_observe: the answer is `isError` `true` with `code` `DELIVERY_ID_CONFLICT`
  - must_observe: `get_document` content still starts `Signal lamps replaced`
  - must_observe: the R2 object is still `70` bytes with the original SHA-256
  - must_observe: `documents` still holds exactly `1` row
  - must_not_observe: content `A changed report body.` on the document
  - must_not_observe: a changed figure object
  - must_not_observe: an empty error text

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The second answer's `documentId` equals the first answer's `documentId` when the identical payload is sent again. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |
| TC-2 | The second answer's `deliveredAt` equals the first answer's `deliveredAt` when the identical payload is sent again. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |
| TC-3 | The count of `documents` rows equals 1 when the identical payload has been sent twice. | AC-1 | happy_path | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |
| TC-4 | The count of R2 objects equals 1 when the identical payload has been sent twice. | AC-1 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |
| TC-5 | `research_deliver` answers `code` `DELIVERY_ID_CONFLICT` when `rty-d1` is sent with a changed `document.content`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |
| TC-6 | The R2 object's SHA-256 equals the original PNG's SHA-256 when a changed figure has been sent on `rty-d1`. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |
| TC-7 | The `get_document` content starts `Signal lamps replaced` when a changed payload has been refused. | AC-1 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :54-64 — DELIVERY_ID_CONFLICT and the idempotency rule: same id and same digest returns the stored original confirmation
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :25-25 — fulcrum_deliveries: unique deliveryId, payload digest, committed figure bytes never overwritten
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :25-31 — CAP-DELIV-01 failure modes: a lost confirmation and a changed payload on the same id
- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :50-57 — settled default: same-ID retries stay valid, and a changed payload is rejected before committed figure bytes are overwritten

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/deliver.ts (MODIFY)
- packages/archive/tests/sprint-01/door-deliver-retry.test.ts (NEW)

**Write scope** (what each allowed write may change)

- packages/archive/src/door/tools/deliver.ts: one lookup and its two exits, placed after the input checks and before the first R2 write; the first-delivery path stays as DOOR-014 wrote it
- packages/archive/tests/sprint-01/door-deliver-retry.test.ts: the one door-lane proof, `DOOR-015-RETRY-OR-CONFLICT`

**WRITE-PROHIBITED**

- packages/web/** - no cockpit change
- packages/platform/src/mcp/** - no device change
- packages/archive/src/door/catalog.ts - the `research_deliver` row DOOR-014 registered is unchanged
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - DOOR-004 to DOOR-006 and CFW-007 own them
- packages/archive/src/door/tools/documents.ts - DOOR-010 owns the save path
- packages/archive/migrations/** - DOOR-003 owns the schema, the digest column included
- packages/archive/tests/sprint-01/door-deliver.test.ts - DOOR-014's proof is re-run unmodified
- packages/archive/tests/harness/** - DOOR-016, CLI-102 and DOOR-001 own the harness and the capture

## CAPABILITY CHAIN

- **touches**: CAP-DELIV-01
- **provide**: the same deliveryId with the same payload digest returns the stored confirmation
- **provide**: the same deliveryId with a different digest is DELIVERY_ID_CONFLICT
- **consume**: research_deliver intake (DOOR-014)
- **consume**: the `fulcrum_deliveries` row with its document id, `deliveredAt` and payload digest, and `payloadDigest()` (DOOR-014, DOOR-003)
- **consume**: `startDoor()`, `connectClient()` and `r2Object()` (DOOR-016), `holo()` and `d1Rows()` (CLI-102)
- **boundary_contract**: a changed payload is rejected before any committed figure byte is overwritten
- **boundary_contract**: a retry never creates a second document

## DESIGN / CODE PATTERN

**References**

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md (Fulcrum delivery contract: refusal codes and the idempotency rule)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md (fulcrum_deliveries)
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md (CAP-DELIV-01 failure modes)
- .spec/prds/archive-fulcrum-split/tasks/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone/SPRINT.md (gate steps 16, 17, 18)
- .tmp/kb-sprint-tasks-plan/sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone-round/notes.md (mcp-planner: ruling F7, NOT CLAIMED HERE)

**Interaction notes**

- READ FIRST: `src/door/tools/deliver.ts` as DOOR-014 left it, for `payloadDigest()`, the order of its checks, the batch and the columns it writes on the delivery row; `packages/archive/migrations/0001_door_v1.sql` for the `fulcrum_deliveries` column names; `src/door/errors.ts` for the `isError` builder.
- ORDER IN THE HANDLER: admission, strict parse, size check, figure decode, digest, lookup. Then one of three exits: the conflict, the stored confirmation, or DOOR-014's staging and batch for a first delivery.
- TEST SHAPE: one `it()` whose title starts with `DOOR-015-RETRY-OR-CONFLICT`. Boot one door, issue both clients with the real CLI, and send the seed delivery. Keep its `documentId`, its `deliveredAt` and the PNG's SHA-256, and assert the three fixture records before the first case. Both cases run on that one world: the first case leaves it unchanged, which is its own oracle. Call `stop()` in a `finally` block.
- IDENTICAL PAYLOAD: send the very same arguments object twice. Compare `deliveredAt` as strings, never as parsed dates.
- CHANGED PAYLOAD: same `deliveryId`, content `A changed report body.`, and `dot.png` holding other bytes that still decode as base64, so that the call reaches the lookup and is refused by the digest, not by `INVALID_FIGURE`.
- R2 COUNT: count the blob files of the local R2 store under `persistTo`. Wrangler 4.127.1 keeps one blob file per object under `v3/r2/<bucket>/blobs/`; confirm that layout in the RED run. The count must read `1` after the seed delivery, which proves the counter reads the right directory.
- R2 OBJECT: take the key from the figure row with `d1Rows()`, read the object with `r2Object(persistTo, key)`, and compare its SHA-256 before and after the changed call.
- STORED CONFIRMATION: read `documentId` and `deliveredAt` from the delivery row and return them as they are. Never call `new Date()` on this path.
- DIGEST: DOOR-014 stores the digest on the row and exports `payloadDigest()`. If DOOR-014 landed without the stored digest, add that write to its batch in this task: `deliver.ts` is in this task's write paths and the column is in migration 0001.
- GATE: step 16 repeats the delivery unchanged and reads the same `documentId` and `deliveredAt`; step 17 changes the body and reads `DELIVERY_ID_CONFLICT`; step 18 reads the document, still beginning `Signal lamps replaced`.

**Pattern:**

```ts
// packages/archive/src/door/tools/deliver.ts: added after DOOR-014's input checks, before the first R2 write.
// Column and helper names are illustrative: take them from migrations/0001_door_v1.sql and errors.ts.
const digest = await payloadDigest(p);
const prior = await env.DB.prepare(
  'SELECT documentId, deliveredAt, payloadDigest FROM fulcrum_deliveries WHERE deliveryId = ?1',
)
  .bind(p.deliveryId)
  .first<{ documentId: string; deliveredAt: string; payloadDigest: string }>();
if (prior) {
  if (prior.payloadDigest !== digest) {
    return toolError('DELIVERY_ID_CONFLICT', `deliveryId ${p.deliveryId} was already delivered with a different payload; nothing was changed`);
  }
  // The stored confirmation, unchanged: no new time, no new id, no write.
  return { deliveryId: p.deliveryId, documentId: prior.documentId, status: 'delivered' as const, deliveredAt: prior.deliveredAt };
}
// No prior row: stage the figures and run the one batch exactly as DOOR-014 wrote them, passing `digest`.
```

**Pattern source:** `packages/archive/src/door/tools/deliver.ts as DOOR-014 leaves it (the handler this extends); .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md:54-64 (the rule)`

**Anti-pattern:** Staging figures before the lookup; comparing only the content or only the title; a digest check that always answers equal; an upsert on `deliveryId`; a rebuilt confirmation with a fresh `deliveredAt`; deleting and writing the R2 object again on a retry; catching the UNIQUE error in place of the lookup; a second digest function beside `payloadDigest()`; an edit to DOOR-014's test to make it pass; a delivery row or an R2 object seeded by hand in the test.

## AGENT INSTRUCTIONS (TDD Flow)

Read `deliver.ts` as DOOR-014 left it, the migration and `errors.ts`. Write the test FIRST and run the verify command against the unchanged handler: it must fail in the first case, because the identical second call fails its batch on the UNIQUE constraint and answers `isError` where the first confirmation is expected. Save that RED output under `.tmp/DOOR-015/cycle-1/red/`, with the R2 blob directory the counter read. Then add the lookup and its two exits and turn the test GREEN; save the output under `.tmp/DOOR-015/cycle-1/green/`. Never write the lookup before its RED is on disk. Re-run DOOR-014's proof unmodified: a first delivery must still land whole.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, `deliver.ts` as DOOR-014 left it) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` | fails in the first case: the identical second call is not answered with the first confirmation, because its batch fails on the UNIQUE constraint and the call answers `isError`; output saved under `.tmp/DOOR-015/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-015/cycle-1/green/` |
| first delivery unchanged | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` | exit 0: a first delivery still lands whole and each refusal still lands nothing |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file passes |
| one conflict refusal | `grep -c DELIVERY_ID_CONFLICT packages/archive/src/door/tools/deliver.ts` | prints `1` |
| catalog untouched | `git diff --name-only -- packages/archive/src/door/catalog.ts` | prints nothing |
| lint (root) | `pnpm biome check --write --no-errors-on-unmatched --diagnostic-level=error packages/archive/src/door/tools/deliver.ts packages/archive/tests/sprint-01/door-deliver-retry.test.ts` | exit 0 |
| typecheck (root) | `pnpm typecheck` | exit 0 |
| boundaries (root) | `pnpm fallow:boundaries` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED (plus the `.tmp/DOOR-015/**` logs flagged in NOTES) |

## AGENT ASSIGNMENT

- planner `mcp-planner` / implementer `mcp-implementer` / reviewer `mcp-reviewer`
- Rationale: Same owner as DOOR-014 (CAP-DELIV-01 door side).

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DOOR-015/cycle-N/`
- the GREEN log holds the first and second confirmations side by side, the conflict result, the `documents` and R2 counts, and the figure object's SHA-256 before and after; it holds no key
- DOOR-014's proof output, re-run unmodified
- every verification gate above run and its output captured
- no stub, no mock, no skipped test and no fake success anywhere in the diff

## REVIEW CRITERIA

- AC-1 proven against the real Worker on `wrangler dev` with local D1 and local R2, with each negative control failing the stated way
- The `verify` command selects this task's own test file and exactly one test
- The lookup runs before any R2 write; the stored confirmation is read from the row and never rebuilt
- The digest covers the whole payload, and a conflict writes nothing
- DOOR-014's test file and the catalog are unchanged
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: DOOR-014
- Blocks: DOOR-018

## CODING STANDARDS

- AGENTS.md
- biome.json
- ~/Projects/brain/docs/mcp-rules/README.md
- ~/Projects/brain/docs/mcp-rules/tools.md
- ~/Projects/brain/docs/mcp-rules/testing.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

WRITER ORDER (ruling F7): `deliver.ts` has two writers in one chain, DOOR-014 then this task. || DIGEST, FLAGGED FOR THE ORCHESTRATOR: the committed brief has this task store the digest. DOOR-014's task file moves that write one wave earlier, into the batch that creates the delivery row, because migration 0001 already has the column. This task then adds the lookup and the comparison only. If DOOR-014 landed without the stored digest, this task adds the write; no proof, write path or dependency changes in either case. || RACE, NOT CLAIMED: when two identical calls are in flight together, the UNIQUE constraint lets one batch commit. The other call answers `isError`, and its next retry gets the stored confirmation. No extra code handles that race in this sprint, and at most one document exists. || NOT CLAIMED HERE: the requested form, a stale claim generation and the `already delivered` answer for a later generation arrive with claims in a later sprint; the storage drills stay open until Sprint 11. || T-HIVE-011 is the hive-side test of the same rule; this task proves the door side only. || R2 COUNT: DOOR-016's harness exports `r2Object()` for one object and no counter, so the test counts blob files under `persistTo` read-only. If the layout differs on the wrangler in use, the fixture assertion fails first and names the directory it read. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-015/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-015",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "delivered_once": {
   "description": "On a fresh archive from `startDoor()`, clients `rty-fulcrum` (archive:read,research:operate) and `rty-reader` (archive:read) issued with the real CLI. As `rty-fulcrum`, one `research_deliver` call with `deliveryId` `rty-d1`, `localRunId` `rty-run1`, title `Gate delivered report`, content `Signal lamps replaced the heliograph on the Sorrel line.`, one source and the 70-byte figure `dot.png` has answered `status` `delivered`. Its `documentId` and `deliveredAt` are kept.",
   "seed_method": "public_api",
   "records": [
    "`documents`: 1 row",
    "`fulcrum_deliveries`: 1 row, `rty-d1`",
    "R2: 1 object, 70 bytes"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN one delivery already confirmed for `deliveryId` `rty-d1` as `rty-fulcrum`: 1 document, 1 delivery row and 1 R2 object of 70 bytes, with its `documentId` and `deliveredAt` kept WHEN `rty-fulcrum` sends the identical payload again, and then sends `rty-d1` with `document.content` changed to `A changed report body.` and `dot.png` replaced by different bytes THEN the identical call answers the same `documentId` and the same `deliveredAt` as the first call with `status` `delivered`, and `documents` still holds exactly `1` row and R2 exactly `1` object; the changed call answers `isError` `true` with `code` `DELIVERY_ID_CONFLICT`; `get_document` as `rty-reader` still shows content starting `Signal lamps replaced`; the R2 object is still `70` bytes with the original SHA-256; `documents` still holds exactly `1` row",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-deliver-retry.test.ts",
   "test_function": "DOOR-015-RETRY-OR-CONFLICT",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT",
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
      "the retry path is absent, so the second identical call creates a second document",
      "the digest check is a stub that treats every payload as equal, so the changed body is accepted",
      "the figure is overwritten before the digest is compared",
      "the stored confirmation is rebuilt with a new `deliveredAt` instead of returned unchanged"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query",
      "file_artifact"
     ],
     "examples": [
      "the first and second confirmations side by side",
      "the conflict result",
      "the figure object's SHA-256 before and after"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves a repeated delivery id with the same payload returns the first confirmation and adds nothing, and that the same id with a changed payload is refused before the document or its figure bytes change",
     "examples": [
      "store a digest of the whole payload on the delivery row and compare it before touching R2"
     ]
    },
    "cases": [
     {
      "start_ref": "delivered_once",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `rty-fulcrum`, send the identical `research_deliver` payload again",
        "count `documents` rows and R2 objects"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer repeats the same `documentId` and the same `deliveredAt` as the first call, with `status` `delivered`",
        "`documents` still holds exactly `1` row and R2 exactly `1` object"
       ],
       "must_not_observe": [
        "a second `documentId`",
        "a `documents` count of `2`",
        "an empty answer"
       ]
      }
     },
     {
      "start_ref": "delivered_once",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `rty-fulcrum`, send `deliveryId` `rty-d1` again with `document.content` changed to `A changed report body.` and `dot.png` replaced by different bytes",
        "as `rty-reader`, call `get_document` on the delivered id",
        "read the figure object from local R2"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer is `isError` `true` with `code` `DELIVERY_ID_CONFLICT`",
        "`get_document` content still starts `Signal lamps replaced`",
        "the R2 object is still `70` bytes with the original SHA-256",
        "`documents` still holds exactly `1` row"
       ],
       "must_not_observe": [
        "content `A changed report body.` on the document",
        "a changed figure object",
        "an empty error text"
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
   "description": "The second answer's `documentId` equals the first answer's `documentId` when the identical payload is sent again.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The second answer's `deliveredAt` equals the first answer's `deliveredAt` when the identical payload is sent again.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The count of `documents` rows equals 1 when the identical payload has been sent twice.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The count of R2 objects equals 1 when the identical payload has been sent twice.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`research_deliver` answers `code` `DELIVERY_ID_CONFLICT` when `rty-d1` is sent with a changed `document.content`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The R2 object's SHA-256 equals the original PNG's SHA-256 when a changed figure has been sent on `rty-d1`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The `get_document` content starts `Signal lamps replaced` when a changed payload has been refused.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver-retry.test.ts -t DOOR-015-RETRY-OR-CONFLICT"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/deliver.ts",
   "packages/archive/tests/sprint-01/door-deliver-retry.test.ts"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-015",
  "commit_sha": "8b667761692ed5a47875d9e957c16dba19fc99ec",
  "done": "DOOR-015 lands the idempotent retry path for research_deliver: one SELECT of fulcrum_deliveries by deliveryId, placed in deliver.ts after every input check (strict parse, byte cap, figure decode, payloadDigest) and before any write — no attempt registration, no R2 put, no batch. A stored digest equal to the incoming payload's digest answers the row's own confirmation (same deliveryId, documentId, status delivered, deliveredAt string read from the row, no new document, no new delivery row, no new R2 object); a differing digest returns isError DELIVERY_ID_CONFLICT via the errors.ts toolFailure builder and writes nothing. The first-delivery path below the lookup is byte-for-byte DOOR-014's. Proven test-first against the real wrangler dev door on run-scoped local D1+R2 with real CLI-issued keys: the fixture's three records (1 document, 1 delivery row with the stored payloadDigest, 1 R2 blob) are asserted before either case, the identical frozen payload object sent twice returns the first documentId and deliveredAt with documents=1 and R2 blobs=1, and the same id with changed content plus changed (still base64-decodable) figure bytes is refused DELIVERY_ID_CONFLICT with get_document content unchanged and the figure object still 70 bytes at the identical SHA-256. Evidence (never committed) is under .kb-run-sprint/sprint-01-.../DOOR-015/evidence/implementer-cycle-1/{red,green}/.",
  "deviations": [],
  "concerns": [],
  "findings": [
    "RED evidence confirms the contract's predicted failure shape: without the lookup the identical second call answers isError SAVE_FAILED because its commit batch hits a UNIQUE constraint — in this run file_objects.content_hash (the 70-byte PNG dedups) rather than fulcrum_deliveries.deliveryId; both are the same absent-retry-path class and both are unreachable after the fix.",
    "The local R2 blob counter layout was confirmed on wrangler 4.127.1: one file per distinct-content object under <persistTo>/v3/r2/holocron-files/blobs; the fixture assertion pins it at exactly 1 after the seed delivery before either case runs.",
    "Vitest v4's default reporter suppresses captured stdout for passing tests, so the canonical green/verify.log (exit 0) is complemented by green/verify-verbose.log (same verify command + --reporter=verbose) which holds the required evidence lines: first and second confirmations side by side, the conflict result, documents/R2 counts, and the figure SHA-256 before and after; no key appears anywhere in the logs.",
    "The attempt-identity machinery (registerDeliveryAttempt, staging, fence) is never reached on a retry: the lookup sits before cleanupDb is first used, so a conflict or a stored-confirmation answer touches no delivery_staging_attempts row either.",
    "The in-flight race (two identical calls concurrently) stays as the contract's NOTES declare — one batch commits, the other errors and its next retry gets the stored confirmation; no code handles it in this sprint.",
    "F-DOOR-011-1 was not hit: no ECONNRESET/ENOENT occurred in any run, so no extra retries were consumed beyond the harness's built-in transport-level callToolWithRetry.",
    "Pre-commit lefthook ran repo-lint (biome, 2 files clean), repo-boundaries (fallow) and repo-typecheck (tsgo) green on the commit; the full test:door lane read 12 files / 21 tests passed, the 12th being this task's new file."
  ],
  "scope_impact": [
    {
      "target": "DOOR-015",
      "found": "deliver.ts had no read-back of fulcrum_deliveries; a repeated deliveryId ran the full first-delivery path and died in the commit batch on a UNIQUE constraint (observed on file_objects.content_hash in the RED run — content-addressed dedup fires before the deliveryId PK), answering SAVE_FAILED for a delivery that had already succeeded",
      "change": "Added one lookup and its two exits between payloadDigest() and the attempt registration: digest match returns the stored confirmation unchanged, digest mismatch returns the named conflict refusal, both before any D1 or R2 write; added tests/sprint-01/door-deliver-retry.test.ts with the one door-lane proof DOOR-015-RETRY-OR-CONFLICT. No other file changed (git diff --name-only = deliver.ts; catalog.ts untouched)."
    }
  ],
  "feedback": []
}
```
