# DOOR-014 — Accept one whole research delivery through `research_deliver`

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Sequence: 1 · Wave: L
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 8703960b76c11a8c6449f01d3caf2934df6623d6
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

Proposed By: mcp-planner

## OWNER SOURCE ALLOCATION — 2026-10-24

The owner assigns only autonomous delivery staging recovery to this existing task. The original task id, wave, dependencies, agents, AC-1, TC-1 through TC-8, verification commands, proof cases and human gate stay intact. The original 5 points are a historical estimate. The added durable recovery and real failure proof have a separate provisional delta of 5 points (task total 10; sprint total 98), subject to normal estimation review; they were not included in the historical 93-point plan.

The original AC-1 proof restriction below stays byte-for-byte and applies unchanged to AC-1. AC-2 adds one explicit, separate fault-fixture permission: schema-only, run-named D1 trigger create/drop on a newly owned **local** persisted archive, solely to make the real content batch fail after independently observed nonempty R2 staging. It grants no SQL product-data seed/update/delete, no changes to SELECT-only `d1Rows()`, no direct fixture deletion as evidence, no shared or remote fault DDL, no service mock and no bypass. Ordinary remote forward migration uses the existing deployment procedure; fault triggers never ship.

This amendment supersedes only the later-sprint cleanup allocation and the exact write prohibitions identified below. Requested deliveries, claim/cancel transitions, hive outbox and the full later-sprint storage drill program remain deferred. The original source pin is retained in the amendment evidence; the amended committed source must receive a new immutable import pin and full 29-task fidelity verification before mission declaration.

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
- NEVER: Edit `endpoint.ts`, `admission.ts`, `limits.ts`, `documents.ts`, migration `0001_door_v1.sql`, `packages/web/**` or `packages/platform/src/mcp/**`. The owner-authorized exception is only the additive `0002_delivery_staging.sql` recovery migration named in WRITE-ALLOWED; no original table/column contract is renamed or removed.
- STRICTLY: The proof seeds only the two clients, through the real CLI, and observes through `research_deliver`, `get_document`, SELECT-only `d1Rows()` and `r2Object()` on the real Worker's local D1 and R2. No mock, no stub, no skipped case, no SQL write.
- STRICTLY: A second call with the same `deliveryId` is DOOR-015's behavior. Until it lands, that call fails the batch on the UNIQUE constraint, lands nothing and answers `isError` `true`; because the R2 key holds the new document id, it cannot overwrite a committed figure.

- MUST: Before any figure put, durably register the Worker-minted attempt/document identity and every exact immutable figure key in D1, with an upload lease and the original cleanup deadline. Partial intent registration is recoverable and cannot publish or upload unregistered keys.
- MUST: Make content commit and collection claim mutually exclusive in the same primary D1 state. A real SQL transaction guard must abort the entire original content batch if its staging attempt has expired or been reclaimed; a zero-row UPDATE alone is not a guard.
- MUST: Collect failed/reclaimed attempt objects through one shared cleanup module, both eagerly after failure and through the existing Worker's scheduled handler after interruption. Only owned, unreferenced exact keys are candidates; committed and valid in-flight deliveries are protected.
- MUST: Re-read physical absence after product deletion, retain exact object/attempt identity and fresh timestamps, and keep fenced tombstones eligible for repeated reconciliation so a late put cannot resurrect invisible orphan bytes unnoticed. The completion bound stays the original 24 hours; writing a deadline is not completing cleanup.
- NEVER: Add a cleanup HTTP/tool endpoint, rely on process absence, use an in-memory-only queue, assume a catch/finally or waitUntil callback will run after interruption, use R2 lifecycle timing as proof, or delete by broad prefix/filename without retained ownership and fresh primary-D1 safety checks.
- STRICTLY: AC-1 retains its original real-CLI seed and no-SQL-write proof. The separate AC-2-only schema fault DDL is permitted only as specified in OWNER SOURCE ALLOCATION, on run-owned local storage; it must not fake a D1/R2 answer or write product rows.

## SPECIFICATION

**Objective:** Serve `research_deliver` in its autonomous form, so that one call from a `research:operate` key lands a whole document, its sources and its figure bytes, confirmed by id and attributed to the delivering client, and a refused delivery lands nothing.

**Success state:** `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` exits 0. As `dlv-fulcrum`, one call with `deliveryId` `dlv-d1` answers `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`. `get_document` as `dlv-reader` shows title `Gate delivered report` and `writer` `dlv-fulcrum`. D1 holds `1` source row, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row and `1` pending `embedding_jobs` row, and the R2 object is `70` bytes with the sent PNG's SHA-256. A key without `research:operate` gets `KEY_SCOPE_MISSING`, a payload with `requestId` gets `SCHEMA_REJECTED` naming `requestId`, and a content one byte over the cap gets `PAYLOAD_TOO_LARGE` stating the cap; after those 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows. Gate steps 15 and 18 read the same confirmation and the same writer on preview, and the catalog then holds the seven tools gate step 31 lists.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **deliver_world** (cli): On a fresh archive from `startDoor()`, clients `dlv-fulcrum` (archive:read,research:operate) and `dlv-reader` (archive:read) issued with the real CLI. `documents`, `sources` and `fulcrum_deliveries` hold 0 rows and the local R2 bucket holds 0 objects.
  - `documents`: 0 rows
  - `fulcrum_deliveries`: 0 rows
  - R2: 0 objects
  - `dlv-fulcrum`: MAY `read, deliver research`

- **delivery_recovery_world** (cli): Separate AC-2-only disposable local D1/R2 from `createLocalArchive()` and `startDoor({persistTo})`; real CLI clients and API-created committed control. A run-named, predicated real D1 trigger supplies schema-only fault setup. No product rows or figure objects are directly seeded. The same `persistTo` survives the owned interruption and restart until all observations finish.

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

### AC-2 — Real failed staging is collected after interruption without losing committed or valid in-flight figures

**GIVEN** a disposable real archive, a committed control delivery created through the door, and a separate autonomous attempt that actually stages nonempty figure bytes  
**WHEN** the content batch really fails, or the owned Worker stops between staging and commit and restarts against the same persisted D1/R2, and recovery runs concurrently with valid delivery traffic  
**THEN** the failed attempt stays invisible, the product physically removes its exact staged bytes within the original 24-hour bound, committed and valid in-flight deliveries stay safe, reclaimed attempts cannot publish, and unavailable or incomplete observations never count as cleanup completion.

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/archive/tests/sprint-01/door-deliver.test.ts` |
| Test function | `DOOR-014-STAGING-RECOVERY` |
| Tier | `integration` |
| Verification service | real archive Worker on wrangler dev (workerd), its real local D1 and R2, real MCP SDK and CLI; owned persisted restart and real local scheduled invocation |
| Surface policy | `None` |
| Verify | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration
- **negative control** — would fail if:
  - A planned deadline, queued intent, log-only success, empty initial fixture, hidden orphan, or evaluator/fixture teardown stands in for product deletion.
  - The journal or object manifest is created only after the first R2 put, so interruption leaves undiscoverable bytes.
  - A failed, expired or collected attempt publishes after collection, or collection deletes any object referenced by a committed or valid in-flight attempt.
  - The proof manually backdates state, injects a future scheduled time, writes product data by SQL, deletes fixture objects itself, skips unavailable dependencies, or treats a failed read as zero objects.
  - One non-paginated list, a stale D1 read, a filename-only match, an unrelated prefix, or a permanent cleaned flag authorizes deletion or hides a later write.
  - The original AC-1 command, its one selected test, its two-client CLI seed, its SELECT-only observations, or any original positive/forbidden observation is removed or relaxed.
- **evidence**: api_response, db_query, file_artifact, stdout (capture required: True)
- **case 1** — start `delivery_recovery_world` · actor: api_client
  - step: Use createLocalArchive() and startDoor({persistTo}) for fresh owned local storage; issue clients through the real CLI and seed the committed control through the real MCP research_deliver call. Keep the original AC-1 world and proof unchanged.
  - step: In a separate AC-2 world only, install a run-named, narrowly predicated real D1 BEFORE INSERT fault trigger through the pinned wrangler CLI with --local and the exact owned --persist-to. It may reject the marked content insert and perform bounded real SQL work so an independent read observes nonempty staged R2 bytes; it may not insert, update or delete product rows. Record the trigger and its removal. Exercise the real handler over MCP and retain the actual D1 error and R2 bytes.
  - step: Continuously observe the failed attempt through SELECT-only D1 reads, R2 object reads and complete owned-prefix inventories while the product collector performs deletion. Do not delete the objects or archive directory before the completion observations are captured.
  - step: On a fresh persisted world, start the marked real request, independently observe its staged bytes, stop only the process group recorded by the owned harness before content commit, then restart through startDoor({persistTo}) without removing that storage. Wait real elapsed time for the production lease, and invoke the real local scheduled endpoint without any future time parameter.
  - step: Run overlapping real scheduled invocations and a valid concurrent MCP delivery, then re-read all committed control content, row identities and bytes. After the owned Worker stops, obtain only real local env.DB/env.FILES bindings through the pinned Wrangler getPlatformProxy with remoteBindings false and persist.path equal to the same persistTo/v3. Call the same production prepare/commit and collector helpers used by the handler against those bindings: a reclaimed identity must receive the native D1 guard rejection and leave no content rows. Dispose the proxy before restarting the Worker; never use its mock ctx/caches or seed product data through raw SQL.
  - step: Retain first-staging, failure/interruption, collection and complete absence timestamps, exact identities, actual CLI/API exits and full pagination evidence. A proof that cannot establish the nonempty premise, actual product deletion or preserved control fails closed; teardown happens only after these observations.
  - must_observe: A real failed content batch follows a nonempty staged figure whose actual R2 bytes and SHA-256 were observed; no document, source, figure, passage, embedding-intent or delivery row from that attempt is visible.
  - must_observe: The product deletes every exact staged key of the failed attempt, and fresh R2 reads plus a complete paginated owned-prefix inventory observe physical absence before first staging time plus 24 hours; the deadline is conservative relative to the later commit failure.
  - must_observe: After the owned Worker stops between observed staging and content commit and restarts on the same persistTo directory, durable attempt/object identity remains and the real scheduled handler completes collection after the real staging lease expires, without a fake clock or a fabricated failed row.
  - must_observe: A committed control delivery remains readable with exactly the same document, sources, figure references and figure-byte SHA-256 before and after concurrent scheduled invocations and restart; valid concurrent delivery commits or is explicitly fenced and cannot become a visible partial result.
  - must_observe: A collector claim and the content commit serialize through the same primary D1 state: a reclaimed attempt cannot later publish content, and an attempt that committed cannot be reclaimed or have its object bytes deleted.
  - must_observe: A late upload for a fenced attempt never becomes visible; the retained tombstone and repeated reconciliation detect and delete any reappearing owned bytes. Each observation has its real timestamp; a later reappearance is reopened work, not silently retained success.
  - must_observe: Dependency errors, incomplete listings, missing custody, pending I/O, failed deletion and missed deadlines remain named pending, unknown or failed evidence, with durable retry identity. Only fresh complete absence observations count as cleanup completion.
  - must_observe: No public HTTP or model-callable cleanup route is added; /mcp and production DOOR_MODE behavior remain unchanged, and committed, foreign, unowned or differently bound objects are never deleted.
  - must_not_observe: A planned deadline, queued intent, log-only success, empty initial fixture, hidden orphan, or evaluator/fixture teardown stands in for product deletion.
  - must_not_observe: The journal or object manifest is created only after the first R2 put, so interruption leaves undiscoverable bytes.
  - must_not_observe: A failed, expired or collected attempt publishes after collection, or collection deletes any object referenced by a committed or valid in-flight attempt.
  - must_not_observe: The proof manually backdates state, injects a future scheduled time, writes product data by SQL, deletes fixture objects itself, skips unavailable dependencies, or treats a failed read as zero objects.
  - must_not_observe: One non-paginated list, a stale D1 read, a filename-only match, an unrelated prefix, or a permanent cleaned flag authorizes deletion or hides a later write.
  - must_not_observe: The original AC-1 command, its one selected test, its two-client CLI seed, its SELECT-only observations, or any original positive/forbidden observation is removed or relaxed.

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

### Added recovery test criteria

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-9 | A real failed content batch leaves every content relation empty for that attempt and product cleanup physically removes its previously observed nonempty staged figures before the original 24-hour deadline. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |
| TC-10 | Restart on the same owned persisted D1/R2 state recovers cleanup after actual interruption, using the real lease and scheduled handler without clock injection or manual failure-row edits. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |
| TC-11 | Concurrent collection never deletes committed control bytes or permits a reclaimed attempt to publish; valid in-flight delivery is protected by the same primary-D1 commit fence. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |
| TC-12 | Every deletion decision uses exact retained attempt and key identities with fresh authoritative D1 state; failed reads or incomplete pagination remain unresolved and cannot count as empty. | AC-2 | error | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |
| TC-13 | A fenced attempt tombstone remains reconcilable after an absence observation, so a late upload is visible as reopened work and is removed without changing committed objects. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |
| TC-14 | Cleanup proof retains real timestamps, failure and restart identity, observed staged bytes, complete absence readback, control bytes and actual command exits before fixture teardown. | AC-2 | edge_case | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` |

## READING LIST (canonical pattern first)

- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :25-25 — research_deliver: the autonomous form, R2 staging, one D1 batch, the confirmation keys
- .spec/prds/archive-fulcrum-split/11-technical-requirements/04-api-design.md :54-64 — refusal codes: KEY_SCOPE_MISSING, PAYLOAD_TOO_LARGE, SCHEMA_REJECTED and what each must name
- .spec/prds/archive-fulcrum-split/11-technical-requirements/09-capability-chains.md :13-35 — CAP-DELIV-01: the door-side hops and the failure modes this sprint claims
- .spec/prds/archive-fulcrum-split/11-technical-requirements/03-data-schema.md :16-27 — documents, document_assets, sources, fulcrum_deliveries and embedding_jobs: the rows one delivery writes
- packages/platform/src/mcp/executor.ts :1820-1883 — the save path a delivery mirrors: insert, chunk, pending embedding intent

- .spec/prds/archive-fulcrum-split/11-technical-requirements/00-planning-defaults.md :39-41 — invisible orphan staging and the original 24-hour cleanup-completion bound
- .spec/prds/archive-fulcrum-split/12-e2e-testing-criteria.md :106-108 — real partial-upload/failed-commit evidence; a plan does not close the criterion
- packages/archive/src/index.ts :whole file at task start — preserve /mcp routing and default-deny; add only the scheduled recovery export
- https://developers.cloudflare.com/d1/worker-api/d1-database/ — content batch rollback and D1 primary route
- https://developers.cloudflare.com/r2/reference/consistency/ — put/delete/list observations and last-completing write races
- https://developers.cloudflare.com/workers/configuration/cron-triggers/ — environment-specific schedules and real local invocation

## GUARDRAILS

**WRITE-ALLOWED**

- packages/archive/src/door/tools/deliver.ts (NEW)
- packages/archive/src/door/catalog.ts (MODIFY)
- packages/archive/tests/sprint-01/door-deliver.test.ts (NEW)
- packages/archive/src/door/tools/delivery-cleanup.ts (NEW)
- packages/archive/migrations/0002_delivery_staging.sql (NEW)
- packages/archive/src/index.ts (MODIFY)
- packages/archive/wrangler.jsonc (MODIFY)

**Write scope** (what each allowed write may change)

- packages/archive/src/door/tools/deliver.ts: the `research_deliver` handler, its strict input schema and `payloadDigest()`
- packages/archive/src/door/catalog.ts: one new row, `research_deliver`; every existing row stays byte-unchanged
- packages/archive/tests/sprint-01/door-deliver.test.ts: retain the original one-test `DOOR-014-DELIVER-WHOLE` proof unchanged and add exactly one separately selected `DOOR-014-STAGING-RECOVERY` test, with a real elapsed-time timeout up to 600 seconds and owned schema-only fault setup/teardown

- packages/archive/src/door/tools/delivery-cleanup.ts: durable attempt registration, exact-key upload/commit fencing helpers and one idempotent recovery sweep shared by the handler and scheduled entry; no other API capability
- packages/archive/migrations/0002_delivery_staging.sql: additive private staging-attempt/object ownership tables, indexes and a native transaction guard for the delivery content insert; do not modify migration 0001, rename/remove an original column, or add requested-delivery/claim/hive/general deletion state
- packages/archive/src/index.ts: only import/invoke the shared scheduled sweep and the minimal local type extension it needs; preserve fetch routing, MCP registration, admission, production lock and every existing route response
- packages/archive/wrangler.jsonc: only add the every-minute cleanup cron at the top level and explicitly in env.preview; preserve every existing name, id, binding, var, route, port and DOOR_MODE value; add no new service/bucket/database/DO/Queue binding

**WRITE-PROHIBITED**

- packages/web/** - no cockpit change
- packages/platform/src/mcp/** - the device save path is read, never edited
- packages/archive/src/door/endpoint.ts and packages/archive/src/door/admission.ts - DOOR-004 to DOOR-006 and CFW-007 own them
- packages/archive/src/door/limits.ts - DOOR-013 owns the measured caps
- packages/archive/src/door/tools/documents.ts and packages/archive/src/ingest/chunk.ts - DOOR-010 owns the save path and the chunker
- packages/archive/migrations/** except the new 0002_delivery_staging.sql - DOOR-003 retains exclusive ownership of migration 0001 and its original schema contract
- packages/archive/wrangler.jsonc except the two cleanup cron declarations - DOOR-002, DOOR-021, CFW-007 and DOOR-018 retain the bindings, vars, deployment names and mode values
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
- **boundary_contract**: a durable, exact-key collector completes physical deletion of failed staging within the original 24-hour bound, including restart recovery, without deleting committed or valid in-flight figures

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
- ORDER OF WRITES: all original validation first, then durable attempt/object ownership before any R2 put, then R2 staging, then the original single content batch with its native attempt fence. Until that content batch commits no visible content row points at the staged keys. Failed staging stays invisible and this task now owns its reliable physical cleanup within the original 24-hour bound; only that later-sprint allocation is superseded.
- DELIVERED AT: take one `new Date().toISOString()` before the batch, store it on the delivery row and return that same value. DOOR-015 returns it again unchanged.
- DIGEST: export `payloadDigest()` from `deliver.ts`. It is the SHA-256 hex of a JSON array built in a fixed order from the parsed input, so equal payloads give equal digests whatever key order the caller used.
- LOCK: the row carries `readOnlyHint: false`, so CFW-007's production write lock covers it with no edit. The write-lock gate in the verification table re-proves it.
- GATE: step 15 sends this call through the MCP inspector with `document`, `sources` and `figures` as JSON arguments, and step 18 reads the delivered document as `gate-b` with `writer` `gate-fulcrum-<RUN>`.

**Original content pattern, retained as the payload/batch reference:** this excerpt shows the original handler body only; it is not the complete amended implementation. Add the durable registration, native commit guard, failure reconciliation and scheduled recovery below around these same payload and content statements. Do not ship the excerpt alone.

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

## STAGING RECOVERY DESIGN (owner-authorized addition)

- **Durable identity before bytes.** Add forward-only migration 0002 with an attempt row keyed by a fresh attempt/document UUID and child object rows holding the exact R2 key, ordinal, expected byte count and SHA-256. Store creation/first-staging time, a bounded upload lease, original 24-hour cleanup deadline, state, and retry/last-observation data. Finish the immutable manifest before the first put. Registration may be chunked within D1 limits; a partial registering attempt owns no uploaded bytes and cannot commit. No caller chooses or reuses these identities. Do not store bearer keys.
- **Preserve content atomicity.** Keep exactly the original one `db.batch()` in `deliver.ts` for all document/source/figure/passage/FTS/embedding/delivery rows. Migration 0002 adds a delivery-only native SQL guard: inserting a document whose id has a staging attempt aborts unless that primary-D1 attempt is complete, live and still in staging; the same content transaction marks that attempt committed. A D1 trigger using `RAISE(ABORT, ...)` is suitable; it must be proved against real D1. A plain SELECT followed by writes, or a zero-row UPDATE followed by the original inserts, is unsafe. A failed batch rolls back both content and the committed marker. Non-delivery document creation remains unchanged.
- **Fence, then collect.** A collector atomically claims only explicitly failed attempts or registering/staging attempts whose real upload lease expired, always uncommitted, in primary D1. It never collects a live upload lease or a committed attempt. The claim permanently fences later content publication. Recheck exact attempt and object ownership plus absence of committed references before each deletion batch; any ambiguity or D1 error means no deletion and retained unresolved work. Use the primary binding directly; do not take safety decisions from read replicas or cached absence. The staging lease is 120 real seconds, renewed only while the same attempt remains live, with a maximum staging lifetime of 10 minutes; an expired attempt must stop writing and cannot renew after reclaim. These are recovery mechanics, not a relaxation of the 24-hour completion requirement.
- **Handle uncertain I/O honestly.** After each put resolves, verify actual object identity/size/digest metadata and check the attempt fence again. A late completion after reclaim cannot publish; it becomes cleanup work. Best-effort catch/finally deletion accelerates recovery only. Fenced tombstones and exact manifests remain retained and periodically rescanned even after an observed-empty pass, because an already-issued R2 put may complete after a delete. Never delete the manifest or make a permanent done flag hide reappearance. A positive absence observation records its time; late bytes reopen work and a missed bound is a failure, never UNKNOWN-as-zero.
- **One execution owner.** Export one shared sweep from `delivery-cleanup.ts`, await it after a real failure where possible, and invoke it from the Worker's `scheduled` handler. Add `* * * * *` to production and preview cron arrays, preserving all other settings and isolation. Add no HTTP/model cleanup entrypoint and no new service. `waitUntil`, an in-memory timer, an object-expiry timestamp and R2 lifecycle configuration cannot be the sole owner. Scheduled invocations may overlap; native D1 claims and idempotent exact-key deletes make that safe.
- **Bound work and resume.** Use indexed due-attempt selection and deterministic bounded pages; persist per-attempt progress/next retry and resume after interruption. Paginate R2 inventories using `truncated` and `cursor`, not returned count. Limit batches to the installed runtime's D1/query/subrequest and R2 API limits, and bound each scheduled run below its 15-minute wall time. Prioritize the earliest cleanup deadline; report pending/unknown/failed and actual deadline breaches rather than claiming a theoretical SLA during unavailable infrastructure or an unprocessed backlog. A source review of a plan does not establish operational capacity or runtime completion.
- **Deletion authority.** The manifest authorizes only its never-reused generated keys under its own attempt/document namespace and bound bucket. Check the actual committed asset-reference column from migration 0001, not a guessed column name. Do not scan and delete arbitrary historical R2 objects, file_objects, committed figures, another environment, or objects with missing ownership. Keep digest/type/identity mismatches unresolved for review.
- **Real local proof.** The pinned Wrangler 4.127.1/installed Miniflare supplies `/cdn-cgi/local/scheduled` without modifying the product's fetch routes or starting a second harness. Use the real scheduled event with no synthetic future `time` value; do not add an application cleanup URL or a second boot helper. Verify actual endpoint behavior when implementing; unavailable local control is a blocker, not permission to fake it. For restart, use `createLocalArchive()` then `startDoor({persistTo})` twice, so normal harness stop never disposes the externally supplied state between observations.
- **Native guard proof without a public hook.** For the storage-fence subcase, stop the owned Worker first and use pinned Wrangler `getPlatformProxy({configPath, remoteBindings: false, persist: {path: persistTo + "/v3"}})` from the Node test to obtain actual local workerd DB/FILES binding proxies on the existing fixture. Invoke only the same production prepare/commit/collect helpers the normal handler uses. Seed clients and the committed control before this phase through the original real CLI/MCP path. Do not use the returned mock ctx/caches, raw SQL data seeds, fake clients, a second storage directory or simultaneous DB engines. Dispose this proxy in finally before restarting the Worker; absence of the native rejection is failure. This is a native-binding guard observation, separate from the real HTTP and scheduled-handler observations, and is not deployed-runtime proof.
- **Migration/deploy.** Let the normal harness apply all local numbered migrations. Before the final preview/production deployment, apply forward migration 0002 with the existing supported Wrangler migration procedure in both exact environments, retain each real exit, then deploy the same committed candidate including the scheduled export and cron declarations. No fault-fixture trigger ships. A missing remote migration or missing actual scheduled invocation leaves deployment/runtime proof pending. The production door remains read-only.

## Executable-catalog and SDK-registration census clarification

The seven-tool catalog/available-tool contract in this task remains exactly seven and every approved staging-recovery obligation above remains unchanged. If the separately owner-approved/reviewed DOOR-006 reserved-refusal allocation is effective, its one denial-only SDK callback is not an eighth executable catalog row or available capability: final integration has seven executable/available definitions and eight internal SDK registrations. This task adds only its original `research_deliver` catalog row and implements none of that reserved request. No deletion handler, cleanup permission, staging proof or object authority is supplied by the reservation.

## AGENT INSTRUCTIONS (TDD Flow)

Read the migration, `documents.ts`, `limits.ts`, `errors.ts`, `catalog.ts` and `wrangler.jsonc` as the earlier waves left them. Write the test FIRST and run the verify command with no `research_deliver` row in the catalog: it must fail at the first delivery, refused as an unknown tool. Save that RED output under `.tmp/DOOR-014/cycle-1/red/`. Then add the handler and the one catalog row and turn the test GREEN; save the output under `.tmp/DOOR-014/cycle-1/green/`. Never write the handler before its RED is on disk. Build the refusals before the writes, in the order CRITICAL CONSTRAINTS gives, and prove with the second case that each one lands nothing. If the cap in `limits.ts` or a save statement in `documents.ts` is wrong, stop and raise a fix task on its owner. Before review, run the write-lock gate.

Add AC-2 test-first as a separate RED/GREEN cycle after AC-1 is preserved. Its RED must demonstrate absent product cleanup on real failed/interrupted staging, not absent fixture creation. Retain nonempty R2 bytes, genuine failure/interruption identity, continuous invisibility observations, real product deletion/readback and preserved committed controls. No hidden evaluator or human gate is played by the implementer.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (test written, no `research_deliver` row) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` | fails at the first delivery: `research_deliver` is not in the catalog, so the call is refused as an unknown tool; output saved under `.tmp/DOOR-014/cycle-1/red/` |
| GREEN (task-local proof) | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE` | exit 0 and `1 passed`; output saved under `.tmp/DOOR-014/cycle-1/green/` |
| tool list still uniform | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-admission.test.ts -t DOOR-006-TOOLS-LIST-STABLE` | exit 0: every key sees the same tools and every tool carries a boolean `readOnlyHint` |
| production write lock covers the new row | `pnpm -C packages/archive exec vitest run -c vitest.workers.config.ts tests/sprint-01/cfw007-write-lock.e2e.test.ts -t CFW-007-WRITE-LOCK` | exit 0: under `DOOR_MODE` `read-only` `research_deliver` is refused `ARCHIVE_READ_ONLY` |
| save path unchanged | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-documents.test.ts -t DOOR-010-SAVE-READ-WRITER` | exit 0: `store_document` still writes its document, passages and pending embedding intent |
| door lane | `pnpm -C packages/archive run test:door` | exit 0: every door contract file present at this wave still passes |
| recovery RED/GREEN | `pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY` | exactly one selected recovery test; genuine nonempty failed staging, product deletion and restart/concurrency/control observations; no skipped case or clock fabrication |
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
- AC-2 proves observed physical cleanup after real failure/interruption before the original bound, plus commit/collection exclusion, retained late-write reconciliation, exact ownership, complete absence readback and committed/valid-in-flight preservation; a missing or unavailable observation blocks acceptance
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

CATALOG CHAIN (ruling F7): `catalog.ts` has one writer per wave: DOOR-010, DOOR-006, DOOR-011, DOOR-019, DOOR-012, then this task, its last writer. After it the catalog holds exactly the seven tools gate step 31 lists: `get_document`, `list_documents`, `research_deliver`, `search_fts`, `share_document`, `store_document` and `unshare_document`. || NOT CLAIMED HERE (mcp-planner promotion notes): the original AC-1 does not prove `INVALID_FIGURE`, the partial-upload drill or a key revoked in the middle of a write; those original proof limits stay explicit. The owner-authorized AC-2 now allocates and proves only autonomous failed/interrupted staging cleanup and its preservation boundary. It does not close the complete later-sprint storage/fleet drill program. The `INVALID_FIGURE` refusal is still built here, because undecodable input must not reach R2, but no AC claims it. || DIGEST STORED HERE, FLAGGED FOR THE ORCHESTRATOR: migration 0001 gives `fulcrum_deliveries` a payload digest column (DOOR-003 provides it), so this task writes the digest with the row and exports `payloadDigest()`. DOOR-015 then adds only the lookup and the comparison. This moves a few lines of the committed DOOR-015 brief one wave earlier, inside the same file and owner; no proof, write path or dependency changes. || REPEATED ID BEFORE DOOR-015: a second call with a used `deliveryId` fails the batch on the UNIQUE constraint and lands nothing. The R2 key holds the new document id, so that call cannot overwrite a committed figure; it leaves one orphan object, which no row points at. || CHAINS: CAP-DELIV-01 door side plus autonomous staged-figure cleanup only (the hive outbox, the full drill program and the requested form are later sprints); CAP-EMBD-01 first hop only (the pending `embedding_jobs` row; the retry worker is a later sprint). || SEAMS: the cap comes from DOOR-013's `limits.ts` and the save statements from DOOR-010's `documents.ts`; a defect in either is a fix task on its owner, not an edit here. || WRITE-ALLOWED FLAG: the RED and GREEN logs under `.tmp/DOOR-014/**` are not in `write_allowed`; they are flagged for the orchestrator.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DOOR-014",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "deliver_world": {
   "description": "On a fresh archive from `startDoor()`, clients `dlv-fulcrum` (archive:read,research:operate) and `dlv-reader` (archive:read) issued with the real CLI. `documents`, `sources` and `fulcrum_deliveries` hold 0 rows and the local R2 bucket holds 0 objects.",
   "seed_method": "cli",
   "records": [
    "`documents`: 0 rows",
    "`fulcrum_deliveries`: 0 rows",
    "R2: 0 objects",
    "`dlv-fulcrum`: MAY `read, deliver research`"
   ]
  },
  "delivery_recovery_world": {
   "description": "Separate AC-2-only disposable local D1/R2 created by the existing owned harness; real CLI clients and API-created committed control; a run-scoped real D1 fault trigger is schema-only fault setup, not data seeding. Persistent state survives the owned process interruption until observations finish.",
   "seed_method": "cli",
   "records": [
    "clients issued only by real holo clients CLI",
    "committed control created only through research_deliver",
    "no product rows or figure bytes directly seeded",
    "run-named, predicated D1 fault DDL restricted to this disposable local persistTo"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN a fresh archive with 0 documents, 0 deliveries and 0 R2 objects, and two clients: `dlv-fulcrum` with `archive:read` and `research:operate`, and `dlv-reader` with `archive:read` only WHEN `dlv-fulcrum` calls `research_deliver` with `deliveryId` `dlv-d1`, one document, one source and the 70-byte figure `dot.png`, and on a second fresh archive `dlv-reader` delivers, `dlv-fulcrum` delivers with an added `requestId`, and `dlv-fulcrum` delivers a `document.content` one byte over the cap THEN the first call answers `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`; `get_document` as `dlv-reader` shows title `Gate delivered report`, content starting `Signal lamps replaced` and `writer` `dlv-fulcrum`; D1 holds `1` source row with url `https://example.com/sorrel`, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row for `dlv-d1` and `1` pending `embedding_jobs` row; the R2 object at the stored key is `70` bytes with the sent PNG's SHA-256; the `dlv-reader` call answers `code` `KEY_SCOPE_MISSING` naming `research:operate`, the `requestId` call answers `code` `SCHEMA_REJECTED` naming `requestId`, the oversize call answers `code` `PAYLOAD_TOO_LARGE` stating the cap in bytes, and after those 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-deliver.test.ts",
   "test_function": "DOOR-014-DELIVER-WHOLE",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE",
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
      "`research_deliver` returns a hardcoded confirmation and writes nothing",
      "the figure bytes are dropped, so the row exists with its R2 object absent",
      "sources are omitted from the batch",
      "the writer is left empty instead of the delivering client"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query",
      "file_artifact"
     ],
     "examples": [
      "the confirmation",
      "row counts for the delivered document",
      "the figure object read back from local R2"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves one call from a `research:operate` key lands a whole document, its sources and its figure bytes, confirmed by id and attributed to the delivering client, and that a refused delivery lands nothing",
     "examples": [
      "stage figure bytes in R2, then one `db.batch()` for the document, sources, figure rows, passages, embedding intent and the delivery row"
     ]
    },
    "cases": [
     {
      "start_ref": "deliver_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d1`, `localRunId` `dlv-run1`, document title `Gate delivered report` and content `Signal lamps replaced the heliograph on the Sorrel line.`, one source with url `https://example.com/sorrel` and title `Sorrel line history`, and one figure `dot.png` of type `image/png` holding the 70-byte 1x1 PNG as `dataBase64`",
        "as `dlv-reader`, call `get_document` with the returned `documentId`",
        "query local D1 for the document's source, figure, `fulcrum_deliveries` and `embedding_jobs` rows",
        "read the figure object from local R2 at the stored key"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer's `structuredContent` is `deliveryId` `dlv-d1`, a `documentId`, `status` `delivered` and an ISO-8601 `deliveredAt`",
        "`get_document` shows title `Gate delivered report`, content starting `Signal lamps replaced`, and `writer` `dlv-fulcrum`",
        "D1 holds `1` source row with url `https://example.com/sorrel`, `1` figure row for `dot.png`, `1` `fulcrum_deliveries` row for `dlv-d1` and `1` pending `embedding_jobs` row",
        "the R2 object is `70` bytes and its SHA-256 equals the sent PNG's"
       ],
       "must_not_observe": [
        "`documents` still at 0 rows",
        "a figure row with no R2 object behind it",
        "`writer` `null` on the delivered document"
       ]
      }
     },
     {
      "start_ref": "deliver_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "as `dlv-reader`, call `research_deliver` with `deliveryId` `dlv-d2` and the same body",
        "as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d3` and an added `requestId` `req-1`",
        "as `dlv-fulcrum`, call `research_deliver` with `deliveryId` `dlv-d4` and a `document.content` one byte over the cap in `limits.ts`",
        "count `documents` and `fulcrum_deliveries` rows"
       ]
      },
      "end_state": {
       "must_observe": [
        "the `dlv-reader` call answers `isError` `true` with `code` `KEY_SCOPE_MISSING` naming `research:operate`",
        "the `requestId` call answers `isError` `true` with `code` `SCHEMA_REJECTED` naming `requestId`",
        "the oversize call answers `isError` `true` with `code` `PAYLOAD_TOO_LARGE` stating the cap in bytes",
        "after the 3 refusals `documents` and `fulcrum_deliveries` each hold `0` rows"
       ],
       "must_not_observe": [
        "a `documentId` in any refusal",
        "a document row left behind by a refused delivery",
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
   "description": "`status` equals `delivered` when `dlv-fulcrum` delivers one document with one source and one figure.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`get_document` shows `writer` `dlv-fulcrum` when `dlv-reader` reads the delivered `documentId`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The R2 object at the stored figure key holds 70 bytes when the delivery has been confirmed.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The count of `sources` rows for the delivered document equals 1 when the delivery has been confirmed.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "`research_deliver` answers `code` `KEY_SCOPE_MISSING` when the calling key holds no `research:operate` scope.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "`research_deliver` answers `code` `SCHEMA_REJECTED` when the payload carries `requestId`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "`research_deliver` answers `code` `PAYLOAD_TOO_LARGE` when `document.content` is one byte over the cap in `limits.ts`.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The count of `documents` rows equals 0 when three deliveries have been refused on a fresh archive.",
   "maps_to_ac": "AC-1",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-DELIVER-WHOLE"
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN a disposable real archive with an API-created committed control and a separate autonomous attempt that actually stages figure bytes WHEN its content batch really fails, or its owned Worker is interrupted after staging and restarts with the same D1/R2 state, and the product recovery collector runs alongside valid delivery traffic THEN the failed attempt stays invisible and its exact staged bytes are physically removed within the original 24-hour bound, committed and valid in-flight deliveries remain safe, fenced attempts cannot publish, and incomplete or unavailable evidence is never reported as cleanup completion",
   "flow_ref": null,
   "test_file": "packages/archive/tests/sprint-01/door-deliver.test.ts",
   "test_function": "DOOR-014-STAGING-RECOVERY",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY",
   "test_tier": "integration",
   "verification_service": "real archive Worker on wrangler dev (workerd), its real local D1 and R2, real MCP SDK and CLI; owned persisted restart and real local scheduled invocation",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real archive Worker on wrangler dev (workerd), its real local D1 and R2, real MCP SDK and CLI; owned persisted restart and real local scheduled invocation",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "A planned deadline, queued intent, log-only success, empty initial fixture, hidden orphan, or evaluator/fixture teardown stands in for product deletion.",
      "The journal or object manifest is created only after the first R2 put, so interruption leaves undiscoverable bytes.",
      "A failed, expired or collected attempt publishes after collection, or collection deletes any object referenced by a committed or valid in-flight attempt.",
      "The proof manually backdates state, injects a future scheduled time, writes product data by SQL, deletes fixture objects itself, skips unavailable dependencies, or treats a failed read as zero objects.",
      "One non-paginated list, a stale D1 read, a filename-only match, an unrelated prefix, or a permanent cleaned flag authorizes deletion or hides a later write.",
      "The original AC-1 command, its one selected test, its two-client CLI seed, its SELECT-only observations, or any original positive/forbidden observation is removed or relaxed."
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "db_query",
      "file_artifact",
      "stdout"
     ],
     "examples": [
      "real failed-batch response and independently read nonempty staged bytes",
      "retained attempt/object identities and timestamps across restart",
      "complete post-product-deletion R2 reads and inventories",
      "committed control row identities and byte digests before and after collection"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "actual product cleanup after real staging failure/interruption, with primary-D1 commit/collection fencing and real R2 deletion; no scheduler-intent or fixture-teardown substitute",
     "examples": [
      "durable attempt and immutable exact-key manifest before R2 writes, content-transaction commit fence, scheduled recovery and fresh absence readback"
     ]
    },
    "cases": [
     {
      "start_ref": "delivery_recovery_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "Use createLocalArchive() and startDoor({persistTo}) for fresh owned local storage; issue clients through the real CLI and seed the committed control through the real MCP research_deliver call. Keep the original AC-1 world and proof unchanged.",
        "In a separate AC-2 world only, install a run-named, narrowly predicated real D1 BEFORE INSERT fault trigger through the pinned wrangler CLI with --local and the exact owned --persist-to. It may reject the marked content insert and perform bounded real SQL work so an independent read observes nonempty staged R2 bytes; it may not insert, update or delete product rows. Record the trigger and its removal. Exercise the real handler over MCP and retain the actual D1 error and R2 bytes.",
        "Continuously observe the failed attempt through SELECT-only D1 reads, R2 object reads and complete owned-prefix inventories while the product collector performs deletion. Do not delete the objects or archive directory before the completion observations are captured.",
        "On a fresh persisted world, start the marked real request, independently observe its staged bytes, stop only the process group recorded by the owned harness before content commit, then restart through startDoor({persistTo}) without removing that storage. Wait real elapsed time for the production lease, and invoke the real local scheduled endpoint without any future time parameter.",
        "Run overlapping real scheduled invocations and a valid concurrent MCP delivery, then re-read all committed control content, row identities and bytes. After the owned Worker stops, obtain only real local env.DB/env.FILES bindings through the pinned Wrangler getPlatformProxy with remoteBindings false and persist.path equal to the same persistTo/v3. Call the same production prepare/commit and collector helpers used by the handler against those bindings: a reclaimed identity must receive the native D1 guard rejection and leave no content rows. Dispose the proxy before restarting the Worker; never use its mock ctx/caches or seed product data through raw SQL.",
        "Retain first-staging, failure/interruption, collection and complete absence timestamps, exact identities, actual CLI/API exits and full pagination evidence. A proof that cannot establish the nonempty premise, actual product deletion or preserved control fails closed; teardown happens only after these observations."
       ]
      },
      "end_state": {
       "must_observe": [
        "A real failed content batch follows a nonempty staged figure whose actual R2 bytes and SHA-256 were observed; no document, source, figure, passage, embedding-intent or delivery row from that attempt is visible.",
        "The product deletes every exact staged key of the failed attempt, and fresh R2 reads plus a complete paginated owned-prefix inventory observe physical absence before first staging time plus 24 hours; the deadline is conservative relative to the later commit failure.",
        "After the owned Worker stops between observed staging and content commit and restarts on the same persistTo directory, durable attempt/object identity remains and the real scheduled handler completes collection after the real staging lease expires, without a fake clock or a fabricated failed row.",
        "A committed control delivery remains readable with exactly the same document, sources, figure references and figure-byte SHA-256 before and after concurrent scheduled invocations and restart; valid concurrent delivery commits or is explicitly fenced and cannot become a visible partial result.",
        "A collector claim and the content commit serialize through the same primary D1 state: a reclaimed attempt cannot later publish content, and an attempt that committed cannot be reclaimed or have its object bytes deleted.",
        "A late upload for a fenced attempt never becomes visible; the retained tombstone and repeated reconciliation detect and delete any reappearing owned bytes. Each observation has its real timestamp; a later reappearance is reopened work, not silently retained success.",
        "Dependency errors, incomplete listings, missing custody, pending I/O, failed deletion and missed deadlines remain named pending, unknown or failed evidence, with durable retry identity. Only fresh complete absence observations count as cleanup completion.",
        "No public HTTP or model-callable cleanup route is added; /mcp and production DOOR_MODE behavior remain unchanged, and committed, foreign, unowned or differently bound objects are never deleted."
       ],
       "must_not_observe": [
        "A planned deadline, queued intent, log-only success, empty initial fixture, hidden orphan, or evaluator/fixture teardown stands in for product deletion.",
        "The journal or object manifest is created only after the first R2 put, so interruption leaves undiscoverable bytes.",
        "A failed, expired or collected attempt publishes after collection, or collection deletes any object referenced by a committed or valid in-flight attempt.",
        "The proof manually backdates state, injects a future scheduled time, writes product data by SQL, deletes fixture objects itself, skips unavailable dependencies, or treats a failed read as zero objects.",
        "One non-paginated list, a stale D1 read, a filename-only match, an unrelated prefix, or a permanent cleaned flag authorizes deletion or hides a later write.",
        "The original AC-1 command, its one selected test, its two-client CLI seed, its SELECT-only observations, or any original positive/forbidden observation is removed or relaxed."
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "A real failed content batch leaves every content relation empty for that attempt and product cleanup physically removes its previously observed nonempty staged figures before the original 24-hour deadline.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY"
  },
  {
   "id": "TC-10",
   "type": "test_criterion",
   "description": "Restart on the same owned persisted D1/R2 state recovers cleanup after actual interruption, using the real lease and scheduled handler without clock injection or manual failure-row edits.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY"
  },
  {
   "id": "TC-11",
   "type": "test_criterion",
   "description": "Concurrent collection never deletes committed control bytes or permits a reclaimed attempt to publish; valid in-flight delivery is protected by the same primary-D1 commit fence.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY"
  },
  {
   "id": "TC-12",
   "type": "test_criterion",
   "description": "Every deletion decision uses exact retained attempt and key identities with fresh authoritative D1 state; failed reads or incomplete pagination remain unresolved and cannot count as empty.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY"
  },
  {
   "id": "TC-13",
   "type": "test_criterion",
   "description": "A fenced attempt tombstone remains reconcilable after an absence observation, so a late upload is visible as reopened work and is removed without changing committed objects.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY"
  },
  {
   "id": "TC-14",
   "type": "test_criterion",
   "description": "Cleanup proof retains real timestamps, failure and restart identity, observed staged bytes, complete absence readback, control bytes and actual command exits before fixture teardown.",
   "maps_to_ac": "AC-2",
   "verify": "pnpm -C packages/archive exec vitest run tests/sprint-01/door-deliver.test.ts -t DOOR-014-STAGING-RECOVERY"
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/archive/src/door/tools/deliver.ts",
   "packages/archive/src/door/catalog.ts",
   "packages/archive/tests/sprint-01/door-deliver.test.ts",
   "packages/archive/src/door/tools/delivery-cleanup.ts",
   "packages/archive/migrations/0002_delivery_staging.sql",
   "packages/archive/src/index.ts",
   "packages/archive/wrangler.jsonc"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "DOOR-014",
  "commit_sha": "8703960b76c11a8c6449f01d3caf2934df6623d6",
  "done": "DOOR-014 lands whole: `research_deliver` serves the autonomous delivery form as the catalog's seventh row (scope research:operate, readOnlyHint false), checking the strict shape (SCHEMA_REJECTED naming requestId), the limits.ts byte cap (PAYLOAD_TOO_LARGE stating 8323072) and each figure's base64 (INVALID_FIGURE naming the filename) before any write, then registering the attempt and its immutable exact-key manifest in D1 before staging figures in R2 under document-id keys and committing document, sources, figure rows, passages+FTS, one pending embedding intent and the fulcrum_deliveries row with the canonical payload digest in ONE db.batch() whose first statement is the attempt-commit fence made load-bearing by migration 0002's native delivery_content_fence trigger; delivery-cleanup.ts owns the shared sweep (claim only failed/lease-expired uncommitted attempts in primary D1, digest-verified exact-key deletes, tombstone rescan recording reopened work, honest pending/deadline-breach reporting) driven by the handler's eager path and the Worker's new scheduled export on the every-minute cron in production and preview; both verify commands ran RED (unknown tool; missing attempt registry on a real failed batch with really observed staged bytes) then GREEN exit 0 against the real wrangler dev Worker with run-scoped local D1/R2, real CLI keys, SELECT-only reads, a real process-group stop and restart on persisted state, the real /cdn-cgi/local/scheduled invocation, and getPlatformProxy-driven production helpers; full door lane 11 files/20 tests, root typecheck, biome, fallow:boundaries and the grep gates (1 `batch(` line, 0 `claimGeneration`) all pass in the worktree.",
  "deviations": [
    "Evidence capture only: vitest 4's default reporter swallows passing-test console output, and the GREEN log must hold the confirmation, D1 counts, R2 size+SHA-256 and the three refusals, so reporter=verbose runs of the SAME verbatim commands were recorded alongside the plain-command runs (both exit 0; both on disk).",
    "The AC-2 test's interruption phase reads the attempt registry after the owned stop rather than mid-grind, because d1Rows() (a second workerd) cannot read D1 while the door holds the write transaction; the staged bytes themselves are observed mid-flight via the blob store and the exact-key bytes+digest are read back after the stop, before restart — the stop still lands between observed staging and content commit."
  ],
  "concerns": [
    "tests/sprint-01/cfw007-write-lock.e2e.test.ts does not exist at this wave, so that verification-table gate could not be run; the production write lock covers the new row by construction (readOnlyHint: false on the catalog row; endpoint.ts's admission walk covers every row) — the gate should re-prove it when CFW-007's file lands.",
    "file_objects.content_hash UNIQUE means the same figure bytes delivered twice into one archive fail the content batch on UNIQUE (nothing lands; the staged bytes are collected by the eager sweep); DOOR-015's idempotency work supersedes the retry path.",
    "One sweep drains one indexed page (25 due attempts, 100 tombstone keys) per invocation, earliest deadline first; a backlog larger than one page per minute needs several minutes to drain, and the sweep reports rather than hides that."
  ],
  "findings": [
    "Wrangler 4.127.1 dev intercepts /cdn-cgi/local/scheduled (verified: 500 'exception' with no scheduled export, 200 'ok' with it); /__scheduled falls through to the Worker's own 404. The test tries the intercepted path first and keeps /__scheduled as a documented fallback.",
    "Local R2 state is SQLite-backed (metadata.sqlite) plus content-addressed blob files whose names carry the content SHA-256 prefix; the 0-objects precondition and mid-flight byte observation use the blob store, and the API-level paginated inventory (files.list with cursor/truncated) uses getPlatformProxy only while the Worker is stopped, honoring the no-simultaneous-engines rule.",
    "A wrangler d1 execute --local read against the same persistTo while the door's workerd holds a write transaction (the fault trigger's bounded recursive CTE) fails with 'internal error', not SQLITE_BUSY; the fault trigger was calibrated empirically to ~6s of bounded work (60M CTE steps) to create the observation window.",
    "The handler reaches the FILES binding through the runtime `env` (dynamic import of cloudflare:workers, structurally guarded) because endpoint.ts hands handlers a D1-only context and is write-prohibited; delivery-cleanup.ts itself takes (db, files, now) parameters and imports nothing from the Workers runtime, so the same helpers run in workerd and in the Node proof harness.",
    "Gate greps hold: exactly one 'batch(' line in deliver.ts (the content batch; the manifest registration batch lives in delivery-cleanup.ts) and zero 'claimGeneration' occurrences.",
    "Contract notes honored: digest written with the row and payloadDigest() exported from deliver.ts (DOOR-015 adds only lookup+comparison); repeated deliveryId before DOOR-015 fails the batch on UNIQUE and the eager sweep now also collects the orphan bytes; INVALID_FIGURE is built but claimed by no AC.",
    "Evidence trail in the green verbose logs: mid-flight staged digests matching the fixture SHA-256 in both worlds, owned process-group stop via the harness pidfile, real scheduled invocation 200 ok, restart collection poll #0 already collected, DELIVERY_STAGING_FENCED native rejection on the reclaimed publish, committed attempt untouched by an explicit sweep, late upload reconciled (reopened:['deliveries/<docId>/0-interrupted.bin']), paginated owned-prefix inventory ending with only committed keys, proxy disposed before teardown."
  ],
  "scope_impact": [
    {
      "target": "DOOR-014",
      "found": "catalog.ts DoorScope union lacked 'research:operate', which the required row's scope field needs to typecheck",
      "change": "extended the union inside catalog.ts only; every existing row byte-unchanged; no other file's scope handling changed (admission.ts compares strings)"
    }
  ],
  "feedback": [
    "The task text's inputSchema oracle reference (pre-split tools.json) should be corrected for future waves: research_deliver is post-split and new; 04-api-design.md is the schema source."
  ]
}
```
