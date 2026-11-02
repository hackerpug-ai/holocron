# BFF-001 — Pin the cockpit's origin contract from the running device stack, before the archive Worker's tools are written

> Sprint: [`sprint-01-a-named-key-opens-the-cloud-door-and-dies-alone`](./SPRINT.md) · Wave: A
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> Proposed By: trpc-planner
> POINTS: 5 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: 2cd5ee23856ecf5e9a0da948587534281aec63d4

> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

## BACKGROUND

**Problem.** The cockpit's BFF reads the origin's answers with fail-closed mappers: a renamed or missing key turns a screen into a bad-gateway error. The archive Worker will replace the device origin, and nothing records what the device answers today. **Why it matters.** Risk 7: the cockpit breaks at cutover if one shape drifts. The device retires at cutover, so the record must be taken while it still runs. **Current.** `packages/web/e2e/contracts/` does not exist. Ten lanes each boot their own private device stack, and none holds it for another process. **Desired.** One hold script, one lane, committed fixtures, and a key-and-type table that names the key that drifted.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: take every answer live from the origin the hold script holds, through the existing `mcpCallTool` helper (`throwOnError: true`, `allowIsError: true`) and plain `fetch` for the asset route
- MUST: build the key-and-type table as a hand copy of the checks in `packages/web/server/device/mcp.ts` (lines 204-228, 272-357, 442-541, 663-735) and `packages/web/server/device/assets.ts` (lines 39-88): the required keys, their types, and the nullable keys that must be present as a string or `null`
- MUST: name the tests `BFF-001/pins <tool>`, `BFF-001/drift <edit>` and `BFF-001/hold-releases <exit>`, so `-t` selects one proof or one tool
- MUST: print exactly one JSON object as the hold script's first stdout line (`mcpUrl` ending `/mcp`, `key`, `seed`), because DOOR-001 parses that line
- MUST: mint the hold script's own run-scoped web key and pass it to the origin as `HOLO_KEY_WEB`
- NEVER: serve, replay or assert against a recorded answer in place of a live hop: the fixtures are an oracle for shape only
- NEVER: print or record an operator-exported `HOLO_KEY_WEB`, or write any key or `Authorization` value into the fixtures or the evidence files
- NEVER: compare `origin-contract.fixtures.json` by bytes or by hash: the commit hook rewrites it with biome
- NEVER: point the seed at the shared `:5432` Postgres: the cluster is private and run-scoped
- NEVER: skip a tool when its call fails, or read `content` text when `structuredContent` is absent
- STRICTLY: the three write_allowed paths only; `packages/web/server/**` and `packages/platform/**` stay untouched
- STRICTLY: with `ORIGIN_CONTRACT_URL` set the lane starts no hold script and checks key names and types only; the 19-document values are asserted on the held device only
- STRICTLY: the hold script exits 0 after stdin closes and 143 after SIGTERM, and leaves no listener of its own on either port

## SPECIFICATION

**Objective:** Record what the device origin answers for every document, share and asset call the cockpit reads, and give door builders one lane that fails on any renamed, missing or retyped key.

**Success state:** The three proofs pass against the held device stack: the device's live answers and the 7 committed fixtures pass the key-and-type table, the table refuses each of four edited copies by naming the key, and the hold script exits 0 on stdin close and 143 on SIGTERM with both of its ports refusing connects.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **seeded_default_device** (cli): The real device stack held by `packages/web/e2e/contracts/hold-device-stack.mjs`: a run-scoped private Postgres 18 cluster (database `holocron_nonprod`, never the shared :5432 instance) seeded by `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`, and the real Hono origin (`bun packages/platform/src/index.ts`) on a loopback port under a run-scoped web key
  - seed self-report: documents 19, document_assets 6
  - document 00000000-0000-4000-8000-b0000000000c is titled `Edge Inference Cost Curves` and is public under share token `share-e2e-figures`
  - document 00000000-0000-4000-8000-b00000000013 is public under the legacy share token `share-e2e-revoked`
  - no document has id 00000000-0000-4000-8000-b000000000ff
  - asset 00000000-0000-77cf-a990-297acca9f8ce is a PNG attached to document 00000000-0000-4000-8000-b0000000000c and not to document 00000000-0000-4000-8000-b00000000001

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The device's live answers and the committed fixtures pass the cockpit's key-and-type table

**GIVEN** the default seeded device stack held by `hold-device-stack.mjs` (19 documents, 6 document assets)  
**WHEN** the lane calls `list_documents`, `get_document` (hit and miss), `share_document`, `unshare_document` and the document-asset route on the held origin, then reads the committed fixtures  
**THEN** each answer carries every key the cockpit reads in `structuredContent` with its pinned type: `list_documents` holds 19 rows keyed `id` with `totalCount` 19; `get_document` carries all 13 keys; the miss is the bare `null` text; a share of a missing id is `isError` with `code` `NOT_FOUND`; the asset route answers 200 `image/png` and 404; and the 7 recorded answers pass the same table

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/contracts/origin-contract.test.mjs` |
| Test function | `BFF-001/pins` |
| Tier | `integration` |
| Verification service | real device stack held by hold-device-stack.mjs: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`, and the real Hono origin answering `/mcp` (JSON-RPC over HTTP) and the document-asset route under a run-scoped web key |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device stack held by hold-device-stack.mjs: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`, and the real Hono origin answering `/mcp` (JSON-RPC over HTTP) and the document-asset route under a run-scoped web key
- **negative control** — would fail if:
  - the lane reads the committed fixtures instead of calling the held origin (static answers, no request reaches `/mcp`)
  - the origin is disconnected from the seeded Postgres or the seed is skipped (empty archive: `documents` is `[]`)
  - the device renames `documentId`, omits `updatedAt`, or answers only in `content` text with `structuredContent` absent
  - the key-and-type table is a stub that accepts any object
- **evidence**: api_response, file_artifact, stdout (capture required: True)
  - example: `.tmp/BFF-001/origin-contract.json` holding each raw tool answer and its per-key verdict
  - example: bun's stdout listing each `BFF-001/pins <tool>` test as passed
- **build proof**: anything that proves each answer was fetched live from the held device origin and checked, key by key and type by type, against what `packages/web/server/device/mcp.ts` and `packages/web/server/device/assets.ts` read
  - example: one test per tool named `BFF-001/pins <tool>`, so `-t "BFF-001/pins get_document"` runs one tool
  - example: calls made with the existing `mcpCallTool` helper in throwing mode with `allowIsError`
  - example: a target switch: `ORIGIN_CONTRACT_URL` and `ORIGIN_CONTRACT_KEY` point the same tests at another origin instead of starting the hold script
  - example: with `ORIGIN_CONTRACT_URL` set, only key names and types are checked, and the miss check accepts either the bare `null` text or an `isError` answer whose `code` is `NOT_FOUND`, because the cockpit maps both to not-found
- **case 1** — start `seeded_default_device` · actor: api_client
  - step: start `node packages/web/e2e/contracts/hold-device-stack.mjs` and read the `/mcp` URL and the key from its first stdout line
  - step: call `tools/call list_documents` with `{"limit": 50}` under that key
  - must_observe: `structuredContent.documents` holds 19 rows and `totalCount` is 19
  - must_observe: `nextCursor` is JSON `null` and `facets` holds the three string arrays `category`, `researchType` and `status`
  - must_observe: the row whose `id` is `00000000-0000-4000-8000-b0000000000c` has `title` `Edge Inference Cost Curves`, a `status` string, `isPublic` `true` and a `createdAt` string
  - must_not_observe: an empty `documents` array or `totalCount` 0
  - must_not_observe: a row keyed `documentId` in place of `id`
  - must_not_observe: the keys carried only as JSON text in `content`, with `structuredContent` absent
- **case 2** — start `seeded_default_device` · actor: api_client
  - step: call `tools/call get_document` with `{"documentId": "00000000-0000-4000-8000-b0000000000c"}`
  - must_observe: `structuredContent` carries all 13 keys the cockpit reads: `documentId`, `title`, `content`, `status`, `isPublic`, `createdAt`, `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt`, `updatedAt`
  - must_observe: `documentId` equals `00000000-0000-4000-8000-b0000000000c`, `title` is `Edge Inference Cost Curves` and `isPublic` is `true`
  - must_observe: `shareToken` is `share-e2e-figures` and `shareUrl` is `https://docs.holocrnlib.com/d/share-e2e-figures`
  - must_observe: each of `category`, `researchType`, `date`, `publishedAt` and `updatedAt` is a string or `null`
  - must_not_observe: an empty or text-only answer with `structuredContent` absent
  - must_not_observe: any of the 13 keys missing from `structuredContent`
- **case 3** — start `seeded_default_device` · actor: api_client
  - step: call `tools/call get_document` with `{"documentId": "00000000-0000-4000-8000-b000000000ff"}`
  - must_observe: `content` is exactly 1 item of type `text` whose text is `null`
  - must_observe: `isError` is not `true`
  - must_not_observe: a `structuredContent` object on the miss
  - must_not_observe: an empty `content` array
- **case 4** — start `seeded_default_device` · actor: api_client
  - step: call `tools/call share_document` with `{"documentId": "00000000-0000-4000-8000-b00000000013"}`
  - step: call `tools/call unshare_document` with the same `documentId`
  - step: call `tools/call get_document` with the same `documentId`
  - must_observe: `share_document` answers `structuredContent` with `documentId` `00000000-0000-4000-8000-b00000000013`, `isPublic` `true`, a `shareToken` that starts `mcp-`, and a `shareUrl` equal to `https://docs.holocrnlib.com/d/` followed by that token
  - must_observe: `unshare_document` answers `structuredContent` with `documentId` `00000000-0000-4000-8000-b00000000013` and `isPublic` `false`
  - must_observe: the `get_document` that follows answers `isPublic` `false`, `shareToken` `null` and `shareUrl` `null`
  - must_not_observe: the seeded legacy token `share-e2e-revoked` returned as the new `shareToken`
  - must_not_observe: an empty `shareToken` or `shareUrl` on the share answer
- **case 5** — start `seeded_default_device` · actor: api_client
  - step: call `tools/call share_document` with `{"documentId": "00000000-0000-4000-8000-b000000000ff"}`
  - must_observe: `isError` is `true` and `content[0].text` parses as JSON whose `code` is `NOT_FOUND`
  - must_not_observe: a `structuredContent` with `isPublic` `true`
  - must_not_observe: an empty `content` array
- **case 6** — start `seeded_default_device` · actor: api_client
  - step: GET `/api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce` on the held origin with `Authorization: Bearer <printed key>`
  - step: GET `/api/documents/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce` the same way
  - must_observe: the first request answers status 200 with `content-type` `image/png` and a body whose sha256 is `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`
  - must_observe: the second request answers status 404
  - must_not_observe: an empty body on the 200 answer
  - must_not_observe: a 3xx redirect, or a 200 for the asset under document `00000000-0000-4000-8000-b00000000001`
- **case 7** — start `seeded_default_device` · actor: api_client
  - step: record once with `ORIGIN_CONTRACT_RECORD=1` set, which writes the raw device answers to `packages/web/e2e/contracts/origin-contract.fixtures.json`
  - step: run again without it: the lane reads that file and runs every recorded answer through the same key-and-type table as the live answers
  - must_observe: the file holds 7 recorded answers under the keys `list_documents`, `get_document.hit`, `get_document.miss`, `share_document`, `unshare_document`, `not_found` and `asset_route`, and each one passes the table
  - must_observe: the recorded `list_documents` answer holds 19 rows
  - must_not_observe: an empty fixtures file, or a recorded answer with no `structuredContent` where the table requires one
  - must_not_observe: the run-scoped key or any `Authorization` value in the file

</details>

### AC-2 — The table refuses an answer once a pinned key is renamed, removed, retyped or moved out of structuredContent

**GIVEN** the live `get_document` answer for document `00000000-0000-4000-8000-b0000000000c` from the held origin  
**WHEN** the lane makes one edit in a copy of that answer and runs the table on the copy, five times  
**THEN** the copy with an added `writer` key passes with 13 of 13 pinned keys; the copies with `documentId` renamed, `updatedAt` deleted, `isPublic` turned into a string, and `structuredContent` deleted are each refused with a message that names the key

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/contracts/origin-contract.test.mjs` |
| Test function | `BFF-001/drift` |
| Tier | `integration` |
| Verification service | real device stack held by hold-device-stack.mjs: the answers the table judges are fetched live from the real Hono origin `/mcp` on the seeded private Postgres 18 cluster |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/drift"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device stack held by hold-device-stack.mjs: the answers the table judges are fetched live from the real Hono origin `/mcp` on the seeded private Postgres 18 cluster
- **negative control** — would fail if:
  - the key-and-type table is a stub that passes every input (a static verdict)
  - the table falls back to `content` text when `structuredContent` is absent
  - the table reads an absent nullable key as `null` (a default in place of a refusal)
  - the answer under test is a mock object and not the held origin's own answer
- **evidence**: stdout, file_artifact (capture required: True)
  - example: `.tmp/BFF-001/drift.json` listing each edit and the key the table named
  - example: bun's stdout listing each `BFF-001/drift <edit>` test as passed
- **build proof**: anything that proves the same table that passes the device's real answer refuses that answer once one pinned key is renamed, removed, retyped, or moved out of `structuredContent`, and names the key
  - example: each edit is applied in memory to a copy of the live `get_document` answer; the edit is the lane checking its own oracle, and no product answer is faked
- **case 1** — start `seeded_default_device` · actor: api_client
  - step: fetch the live `get_document` answer for `00000000-0000-4000-8000-b0000000000c` from the held origin
  - step: add the key `writer` with the value `gate-a` to a copy of it and run the table on the copy
  - must_observe: the table passes the copy: 13 of 13 pinned keys are present with their pinned types, and the added key `writer` is allowed
  - must_not_observe: a refusal that names `writer`
  - must_not_observe: an empty verdict with no key checked
- **case 2** — start `seeded_default_device` · actor: api_client
  - step: rename `documentId` to `id` in a copy of the live answer and run the table on the copy
  - must_observe: the table refuses the copy and its message names the missing key `documentId`
  - must_not_observe: an empty refusal message with no key name
  - must_not_observe: a passing verdict for the renamed copy
- **case 3** — start `seeded_default_device` · actor: api_client
  - step: delete `updatedAt` from a copy of the live answer and run the table on the copy
  - must_observe: the table refuses the copy and its message names the missing key `updatedAt`
  - must_not_observe: the absent key read as a default `null` and passed
- **case 4** — start `seeded_default_device` · actor: api_client
  - step: set `isPublic` to the string `"true"` in a copy of the live answer and run the table on the copy
  - must_observe: the table refuses the copy and its message names `isPublic` and the pinned type `boolean`
  - must_not_observe: an empty refusal message with no key name
- **case 5** — start `seeded_default_device` · actor: api_client
  - step: delete `structuredContent` from a copy of the live answer, leaving the same record as JSON text in `content`, and run the table on the copy
  - must_observe: the table refuses the copy and its message names `structuredContent`
  - must_not_observe: no refusal: the keys read out of the `content` text and passed

</details>

### AC-3 — The hold script serves the seeded stack while stdin is open and leaves no listener after stdin closes or SIGTERM

**GIVEN** no hold script running  
**WHEN** the lane starts `node packages/web/e2e/contracts/hold-device-stack.mjs`, reads its first stdout line, probes `/health`, and ends it once by closing stdin and once by SIGTERM  
**THEN** the first line is one JSON object with `mcpUrl` ending `/mcp`, a `key`, and `seed` reporting 19 documents and 6 document assets; `/health` answers 200 while it holds; it exits 0 after stdin closes and 143 after SIGTERM; and a connect to its origin port and to its Postgres port is refused both times

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/contracts/origin-contract.test.mjs` |
| Test function | `BFF-001/hold-releases` |
| Tier | `integration` |
| Verification service | real hold-device-stack.mjs process with its real Postgres 18 and Hono origin process groups and their real loopback TCP listeners |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real hold-device-stack.mjs process with its real Postgres 18 and Hono origin process groups and their real loopback TCP listeners
- **negative control** — would fail if:
  - the script exits without signalling its process groups (the origin and Postgres are left running, unchanged)
  - the script prints a hardcoded URL in place of the port it bound (`/health` is disconnected)
  - the seed step is skipped or stubbed (empty archive: `documents` is 0)
- **evidence**: stdout, file_artifact (capture required: True)
  - example: `.tmp/BFF-001/hold-releases.json` recording the exit code and the refused connects per port
- **build proof**: anything that proves the hold script serves the seeded device stack while its stdin is open and leaves no listener of its own after stdin closes or a SIGTERM arrives
  - example: process groups started and stopped with `spawnService` and `shutdownServices` from `scripts/lib/e2e-web/procs.mjs`
  - example: origin readiness awaited with `waitForOrigin` from `scripts/lib/e2e-web/readiness.mjs`
- **case 1** — start `seeded_default_device` · actor: cli_user
  - step: start `node packages/web/e2e/contracts/hold-device-stack.mjs` and read its first stdout line
  - step: GET `/health` on the printed origin
  - step: close the script's stdin and wait for it to exit
  - must_observe: the first stdout line is one JSON object with `mcpUrl` ending `/mcp`, a `key`, and `seed` reporting `documents` 19 and `document_assets` 6
  - must_observe: `/health` answers status 200 while the script holds
  - must_observe: after stdin closes the script exits with code 0, and a connect to its origin port and to its Postgres port is refused
  - must_not_observe: an origin or Postgres process of the run still listening after exit
  - must_not_observe: an empty first line, or a `seed` report of 0 documents
- **case 2** — start `seeded_default_device` · actor: cli_user
  - step: start a second `node packages/web/e2e/contracts/hold-device-stack.mjs` and read its first stdout line
  - step: send the script SIGTERM and wait for it to exit
  - must_observe: the script exits with code 143, and a connect to its origin port and to its Postgres port is refused
  - must_not_observe: no cleanup: a `postgres` or origin process of the run still alive

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | `list_documents` returns 19 rows in `structuredContent.documents` when called with limit 50 on the default seeded device. | AC-1 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` |
| TC-2 | `get_document` returns all 13 cockpit keys in `structuredContent` when called for document `00000000-0000-4000-8000-b0000000000c`. | AC-1 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` |
| TC-3 | `get_document` returns exactly 1 text item reading `null` when the document id is unknown. | AC-1 | edge_case | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` |
| TC-4 | `share_document` returns `isError` true with `code` `NOT_FOUND` when the document id is unknown. | AC-1 | error_case | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` |
| TC-5 | Each of the 7 recorded answers in `origin-contract.fixtures.json` passes the table when the lane runs without `ORIGIN_CONTRACT_RECORD`. | AC-1 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` |
| TC-6 | The table passes a copy of the live `get_document` answer when the key `writer` is added to it. | AC-2 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/drift"` |
| TC-7 | The table's refusal names `documentId` when that key is renamed to `id`. | AC-2 | error_case | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/drift"` |
| TC-8 | The hold script exits with code 0 when its stdin closes. | AC-3 | happy_path | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"` |
| TC-9 | The hold script exits with code 143 when it receives SIGTERM. | AC-3 | edge_case | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"` |

## READING LIST (canonical pattern first)

- `packages/web/server/device/mcp.ts` :204-228 - `deviceErrorFromResult`: the cockpit reads only `code` from the JSON text of an `isError` answer (the NOT_FOUND shape)
- `packages/web/server/device/mcp.ts` :272-357 - `mapDeviceRow`, `parseDocumentFacets`, `parseDeviceList`: the `list_documents` keys and types to pin
- `packages/web/server/device/mcp.ts` :442-541 - `nullableDeviceString`, `parseDeviceRecord`, `fetchDocumentById`: the 13 record keys and the exact bare-null miss
- `packages/web/server/device/mcp.ts` :663-735 - `parseDeviceShare` and `parseDeviceUnshare`: the four share keys and the two unshare keys
- `packages/web/server/device/assets.ts` :39-88 - the asset hop reads status 200 with `Content-Type`, status 404, and treats every other status as unavailable
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :60-128 - `pg18Bin`, port allocation and process-group kill: the boot helpers the hold script lifts
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :190-348 - boot steps 1, 2 and 4: private Postgres 18, the real seed with its 19 and 6 self-report, the real origin under a run-scoped web key
- `scripts/lib/e2e-web/procs.mjs` :174-240 - `spawnService` and `shutdownServices`: existing process-group start and stop to reuse
- `scripts/lib/e2e-web/readiness.mjs` :38-68 - `probeOriginHealth` and `waitForOrigin`: existing `/health` readiness wait to reuse
- `packages/web/scripts/lib/platform-mcp-call.mjs` :151-196 - `mcpCallTool` with `throwOnError` and `allowIsError`: returns the raw `tools/call` result the table judges
- `packages/platform/src/mcp/gateway.ts` :48-67 - how the device builds `structuredContent` and the `isError` text `{code, message}`
- `packages/platform/src/mcp/executor.ts` :1672-1714 - device `get_document`: the 13 keys plus `data_plane` and `source`, and `null` on a miss
- `packages/platform/src/mcp/executor.ts` :1936-2001 - device `share_document` and `unshare_document`: minted `mcp-<uuid>` tokens and NOT_FOUND on a missing row
- `packages/platform/src/http/hono-app.ts` :309-336 - the document-asset route: 200 with the stored mime type, 404 JSON on a miss
- `packages/web/e2e/sprint-12/mcp-012-share-hops.test.mjs` :30-43 - seeded ids and key lists already asserted against the real device: `DOC19`, `DOC12`, `ABSENT`, `SHARE_KEYS`, `UNSHARE_KEYS`
- `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` :62-84 - seeded asset ids and their sha256 content hashes

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/e2e/contracts/origin-contract.test.mjs (NEW)
- packages/web/e2e/contracts/hold-device-stack.mjs (NEW)
- packages/web/e2e/contracts/origin-contract.fixtures.json (NEW)

**WRITE-PROHIBITED**

- packages/web/server/**
- packages/platform/**

## CAPABILITY CHAIN

- **touches**: CAP-CUT-01
- **provide**: `packages/web/e2e/contracts/origin-contract.fixtures.json`: the raw device answers for `list_documents`, `get_document` (hit and bare-null miss), `share_document`, `unshare_document`, the NOT_FOUND `isError` answer and the document-asset route statuses
- **provide**: `packages/web/e2e/contracts/hold-device-stack.mjs`: boots the seeded device stack on a run-scoped private Postgres 18 cluster, prints one JSON line with `mcpUrl`, `key` and `seed`, holds until stdin closes, and stops its own process groups on stdin close and on SIGTERM
- **provide**: a contract lane with a target switch (`ORIGIN_CONTRACT_URL`, `ORIGIN_CONTRACT_KEY`, `ORIGIN_CONTRACT_DOCUMENT_ID`) and one test per tool named `BFF-001/pins <tool>`, so a door task runs one tool against the archive Worker
- **consume**: real device `/mcp` answers on the seeded default world (`holo seed:e2e --reset --json`: 19 documents, 6 document assets)
- **consume**: existing helpers: `mcpCallTool` (`packages/web/scripts/lib/platform-mcp-call.mjs`), `spawnService` and `shutdownServices` (`scripts/lib/e2e-web/procs.mjs`), `waitForOrigin` (`scripts/lib/e2e-web/readiness.mjs`)
- **boundary_contract**: holocron-web to origin: every pinned key keeps its name and type; added keys are allowed; a renamed, missing or retyped key fails
- **boundary_contract**: the mappers read `structuredContent` only: an answer that carries the same keys only as JSON text in `content` fails the table
- **boundary_contract**: hold script to its consumers (DOOR-001 and this lane): the first stdout line is one JSON object with `mcpUrl` (ends `/mcp`), `key` and `seed`; a consumer reaches the stack over HTTP and imports nothing from `packages/web/e2e/contracts/`
- **boundary_contract**: lane to door tasks (DOOR-010, DOOR-019, DOOR-012): the env names `ORIGIN_CONTRACT_URL`, `ORIGIN_CONTRACT_KEY`, `ORIGIN_CONTRACT_DOCUMENT_ID` and the test names `BFF-001/pins <tool>` are a published interface
- **boundary_contract**: with no flag the hold script seeds the default world only

## DESIGN / CODE PATTERN

- reference: SPRINT.md gate steps 8, 10, 22 and 23: the same keys, read by hand on the preview archive
- reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/07-ui-infrastructure.md (BFF surface change)
- reference: .spec/prds/archive-fulcrum-split/11-technical-requirements/08-technical-risks.md (risk 7)
- ORDER: RED lane first, then the hold script, then the table, then record the fixtures with `ORIGIN_CONTRACT_RECORD=1`, then GREEN without it.
- Boot once per run and share the held stack between the `pins` and `drift` tests; `hold-releases` starts and ends its own instances.
- Target switch: with `ORIGIN_CONTRACT_URL` set, read `ORIGIN_CONTRACT_KEY` and `ORIGIN_CONTRACT_DOCUMENT_ID`, start no hold script, and check key names and types only. The miss check then accepts the bare `null` text or an `isError` answer whose `code` is `NOT_FOUND`, because the cockpit maps both to not-found.
- In the fixtures check, assert that the seven named keys are present. Do not assert that the file has exactly seven keys: BFF-101 adds `hybrid_search`.

**Pattern:** One table per answer: each pinned key maps to its allowed types (`string`, `boolean`, `number`, `array`, or string-or-null). One function reads `answer.structuredContent` only and returns the first key that is missing or has another type, by name. The lane spawns the hold script once, parses its first stdout line, and passes the origin URL and the key to `mcpCallTool`.

**Pattern source:** packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs:190-348 (the boot) and packages/web/scripts/lib/platform-mcp-call.mjs:151-196 (the call)

**Anti-pattern:** a loopback server that replays the fixtures; importing `packages/web/server/device/mcp.ts` (it is server-only and reads Worker env); a per-tool skip when a call fails; a byte or hash compare of the fixtures file.

## AGENT INSTRUCTIONS (TDD Flow)

Write `origin-contract.test.mjs` FIRST with the three proofs. Run AC-1's verify from the repository root: it must fail, because `hold-device-stack.mjs` and the fixtures do not exist. Capture that RED under `.tmp/BFF-001/cycle-1/red/`. Then write the hold script: lift bff-003's boot steps 1, 2 and 4, and reuse `spawnService`, `shutdownServices` and `waitForOrigin`. Then write the table from the cited mapper lines. Record the fixtures once with `ORIGIN_CONTRACT_RECORD=1`, commit them, and turn the three proofs GREEN without it.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (lane written first, before the hold script exists) | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` | non-zero exit: the tests fail because the hold script and the fixtures do not exist yet |
| AC-1 | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/pins"` | every selected test passes, 0 fail |
| AC-2 | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/drift"` | every selected test passes, 0 fail |
| AC-3 | `bun test packages/web/e2e/contracts/origin-contract.test.mjs -t "BFF-001/hold-releases"` | every selected test passes, 0 fail |
| lint (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error e2e/contracts/origin-contract.test.mjs e2e/contracts/hold-device-stack.mjs e2e/contracts/origin-contract.fixtures.json` | exit 0 |
| typecheck (web) | `pnpm --filter @holocron/web typecheck` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `trpc-planner` / implementer `trpc-implementer` / reviewer `trpc-reviewer`
- Rationale: Owns the BFF's fail-closed row contracts; these fixtures are the consumer side of them.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/BFF-001/cycle-N/`
- `.tmp/BFF-001/origin-contract.json`, `.tmp/BFF-001/drift.json` and `.tmp/BFF-001/hold-releases.json` from the GREEN run
- no stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- every answer the lane judges came from a live hop to the held origin; no fixture is served or replayed
- the table matches the cited mapper lines key for key (`mcp.ts` 204-228, 272-357, 442-541, 663-735 and `assets.ts` 39-88)
- each negative control fails the stated way: stop the origin and AC-1 fails; make the table accept everything and AC-2 fails; leave a listener and AC-3 fails
- no key and no `Authorization` value in the fixtures or under `.tmp/BFF-001/`
- `git diff --name-only` is a subset of WRITE-ALLOWED

## DEPENDENCIES

- Depends on: none
- Blocks: BFF-101, DOOR-001

## CODING STANDARDS

- packages/web/AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/TDD-METHODOLOGY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/kanban/TASK-TEMPLATE.md

## NOTES

- human_test_hook: library-rows-identical-on-archive. Gate steps 8, 10, 22 and 23 exercise this task: they read by hand, on the preview archive, the keys this lane pins from the device.
- RECONCILE revise: the `hybrid_search` pin moved to BFF-101, because the default world has no passages. `write_allowed` names three exact files in place of the committed directory.
- FUSION, mcp-planner: DOOR-001 starts `node packages/web/e2e/contracts/hold-device-stack.mjs` and reads `mcpUrl` and `key` from its first stdout line. DOOR-010, DOOR-019 and DOOR-012 run this lane as a review gate: `ORIGIN_CONTRACT_URL=<door base URL> ORIGIN_CONTRACT_KEY=<door key> ORIGIN_CONTRACT_DOCUMENT_ID=<a stored id> bun test packages/web/e2e/contracts/origin-contract.test.mjs -t 'BFF-001/pins get_document'`.
- FUSION, nextjs-planner: the `web-lint` commit hook rewrites the staged fixtures file with biome, so the lane parses the file and never compares it by bytes or by hash. Playwright's `testMatch` is `**/*.spec.ts`, and the existing guard `packages/web/e2e/sprint-06/playwright-collection.test.mjs` finds the new bun file without an edit. No CI workflow runs this lane; the reviewer's run of each verify is the only run.
- FUSION F7: BFF-101 depends on this task. They are the only two writers of the three files.
- Preconditions on the machine that runs the lane: PostgreSQL 18, resolved the way bff-003's `pg18Bin` does, and bun. No fleet is needed.
- Evidence files: `.tmp/BFF-001/origin-contract.json`, `.tmp/BFF-001/drift.json` and `.tmp/BFF-001/hold-releases.json`. None holds a key.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "BFF-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "seeded_default_device": {
   "description": "The real device stack held by `packages/web/e2e/contracts/hold-device-stack.mjs`: a run-scoped private Postgres 18 cluster (database `holocron_nonprod`, never the shared :5432 instance) seeded by `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`, and the real Hono origin (`bun packages/platform/src/index.ts`) on a loopback port under a run-scoped web key",
   "seed_method": "cli",
   "records": [
    "seed self-report: documents 19, document_assets 6",
    "document 00000000-0000-4000-8000-b0000000000c is titled `Edge Inference Cost Curves` and is public under share token `share-e2e-figures`",
    "document 00000000-0000-4000-8000-b00000000013 is public under the legacy share token `share-e2e-revoked`",
    "no document has id 00000000-0000-4000-8000-b000000000ff",
    "asset 00000000-0000-77cf-a990-297acca9f8ce is a PNG attached to document 00000000-0000-4000-8000-b0000000000c and not to document 00000000-0000-4000-8000-b00000000001"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN the default seeded device stack held by `hold-device-stack.mjs` (19 documents, 6 document assets) WHEN the lane calls `list_documents`, `get_document` (hit and miss), `share_document`, `unshare_document` and the document-asset route on the held origin, then reads the committed fixtures THEN each answer carries every key the cockpit reads in `structuredContent` with its pinned type: `list_documents` holds 19 rows keyed `id` with `totalCount` 19; `get_document` carries all 13 keys; the miss is the bare `null` text; a share of a missing id is `isError` with `code` `NOT_FOUND`; the asset route answers 200 `image/png` and 404; and the 7 recorded answers pass the same table",
   "flow_ref": null,
   "test_file": "packages/web/e2e/contracts/origin-contract.test.mjs",
   "test_function": "BFF-001/pins",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/pins\"",
   "test_tier": "integration",
   "verification_service": "real device stack held by hold-device-stack.mjs: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`, and the real Hono origin answering `/mcp` (JSON-RPC over HTTP) and the document-asset route under a run-scoped web key",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device stack held by hold-device-stack.mjs: a run-scoped private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`, and the real Hono origin answering `/mcp` (JSON-RPC over HTTP) and the document-asset route under a run-scoped web key",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the lane reads the committed fixtures instead of calling the held origin (static answers, no request reaches `/mcp`)",
      "the origin is disconnected from the seeded Postgres or the seed is skipped (empty archive: `documents` is `[]`)",
      "the device renames `documentId`, omits `updatedAt`, or answers only in `content` text with `structuredContent` absent",
      "the key-and-type table is a stub that accepts any object"
     ]
    },
    "evidence": {
     "forms": [
      "api_response",
      "file_artifact",
      "stdout"
     ],
     "examples": [
      "`.tmp/BFF-001/origin-contract.json` holding each raw tool answer and its per-key verdict",
      "bun's stdout listing each `BFF-001/pins <tool>` test as passed"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves each answer was fetched live from the held device origin and checked, key by key and type by type, against what `packages/web/server/device/mcp.ts` and `packages/web/server/device/assets.ts` read",
     "examples": [
      "one test per tool named `BFF-001/pins <tool>`, so `-t \"BFF-001/pins get_document\"` runs one tool",
      "calls made with the existing `mcpCallTool` helper in throwing mode with `allowIsError`",
      "a target switch: `ORIGIN_CONTRACT_URL` and `ORIGIN_CONTRACT_KEY` point the same tests at another origin instead of starting the hold script",
      "with `ORIGIN_CONTRACT_URL` set, only key names and types are checked, and the miss check accepts either the bare `null` text or an `isError` answer whose `code` is `NOT_FOUND`, because the cockpit maps both to not-found"
     ]
    },
    "cases": [
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "start `node packages/web/e2e/contracts/hold-device-stack.mjs` and read the `/mcp` URL and the key from its first stdout line",
        "call `tools/call list_documents` with `{\"limit\": 50}` under that key"
       ]
      },
      "end_state": {
       "must_observe": [
        "`structuredContent.documents` holds 19 rows and `totalCount` is 19",
        "`nextCursor` is JSON `null` and `facets` holds the three string arrays `category`, `researchType` and `status`",
        "the row whose `id` is `00000000-0000-4000-8000-b0000000000c` has `title` `Edge Inference Cost Curves`, a `status` string, `isPublic` `true` and a `createdAt` string"
       ],
       "must_not_observe": [
        "an empty `documents` array or `totalCount` 0",
        "a row keyed `documentId` in place of `id`",
        "the keys carried only as JSON text in `content`, with `structuredContent` absent"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/call get_document` with `{\"documentId\": \"00000000-0000-4000-8000-b0000000000c\"}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`structuredContent` carries all 13 keys the cockpit reads: `documentId`, `title`, `content`, `status`, `isPublic`, `createdAt`, `category`, `researchType`, `shareToken`, `shareUrl`, `date`, `publishedAt`, `updatedAt`",
        "`documentId` equals `00000000-0000-4000-8000-b0000000000c`, `title` is `Edge Inference Cost Curves` and `isPublic` is `true`",
        "`shareToken` is `share-e2e-figures` and `shareUrl` is `https://docs.holocrnlib.com/d/share-e2e-figures`",
        "each of `category`, `researchType`, `date`, `publishedAt` and `updatedAt` is a string or `null`"
       ],
       "must_not_observe": [
        "an empty or text-only answer with `structuredContent` absent",
        "any of the 13 keys missing from `structuredContent`"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/call get_document` with `{\"documentId\": \"00000000-0000-4000-8000-b000000000ff\"}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`content` is exactly 1 item of type `text` whose text is `null`",
        "`isError` is not `true`"
       ],
       "must_not_observe": [
        "a `structuredContent` object on the miss",
        "an empty `content` array"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/call share_document` with `{\"documentId\": \"00000000-0000-4000-8000-b00000000013\"}`",
        "call `tools/call unshare_document` with the same `documentId`",
        "call `tools/call get_document` with the same `documentId`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`share_document` answers `structuredContent` with `documentId` `00000000-0000-4000-8000-b00000000013`, `isPublic` `true`, a `shareToken` that starts `mcp-`, and a `shareUrl` equal to `https://docs.holocrnlib.com/d/` followed by that token",
        "`unshare_document` answers `structuredContent` with `documentId` `00000000-0000-4000-8000-b00000000013` and `isPublic` `false`",
        "the `get_document` that follows answers `isPublic` `false`, `shareToken` `null` and `shareUrl` `null`"
       ],
       "must_not_observe": [
        "the seeded legacy token `share-e2e-revoked` returned as the new `shareToken`",
        "an empty `shareToken` or `shareUrl` on the share answer"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "call `tools/call share_document` with `{\"documentId\": \"00000000-0000-4000-8000-b000000000ff\"}`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`isError` is `true` and `content[0].text` parses as JSON whose `code` is `NOT_FOUND`"
       ],
       "must_not_observe": [
        "a `structuredContent` with `isPublic` `true`",
        "an empty `content` array"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET `/api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce` on the held origin with `Authorization: Bearer <printed key>`",
        "GET `/api/documents/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce` the same way"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first request answers status 200 with `content-type` `image/png` and a body whose sha256 is `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`",
        "the second request answers status 404"
       ],
       "must_not_observe": [
        "an empty body on the 200 answer",
        "a 3xx redirect, or a 200 for the asset under document `00000000-0000-4000-8000-b00000000001`"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "record once with `ORIGIN_CONTRACT_RECORD=1` set, which writes the raw device answers to `packages/web/e2e/contracts/origin-contract.fixtures.json`",
        "run again without it: the lane reads that file and runs every recorded answer through the same key-and-type table as the live answers"
       ]
      },
      "end_state": {
       "must_observe": [
        "the file holds 7 recorded answers under the keys `list_documents`, `get_document.hit`, `get_document.miss`, `share_document`, `unshare_document`, `not_found` and `asset_route`, and each one passes the table",
        "the recorded `list_documents` answer holds 19 rows"
       ],
       "must_not_observe": [
        "an empty fixtures file, or a recorded answer with no `structuredContent` where the table requires one",
        "the run-scoped key or any `Authorization` value in the file"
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
   "description": "GIVEN the live `get_document` answer for document `00000000-0000-4000-8000-b0000000000c` from the held origin WHEN the lane makes one edit in a copy of that answer and runs the table on the copy, five times THEN the copy with an added `writer` key passes with 13 of 13 pinned keys; the copies with `documentId` renamed, `updatedAt` deleted, `isPublic` turned into a string, and `structuredContent` deleted are each refused with a message that names the key",
   "flow_ref": null,
   "test_file": "packages/web/e2e/contracts/origin-contract.test.mjs",
   "test_function": "BFF-001/drift",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/drift\"",
   "test_tier": "integration",
   "verification_service": "real device stack held by hold-device-stack.mjs: the answers the table judges are fetched live from the real Hono origin `/mcp` on the seeded private Postgres 18 cluster",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device stack held by hold-device-stack.mjs: the answers the table judges are fetched live from the real Hono origin `/mcp` on the seeded private Postgres 18 cluster",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the key-and-type table is a stub that passes every input (a static verdict)",
      "the table falls back to `content` text when `structuredContent` is absent",
      "the table reads an absent nullable key as `null` (a default in place of a refusal)",
      "the answer under test is a mock object and not the held origin's own answer"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "`.tmp/BFF-001/drift.json` listing each edit and the key the table named",
      "bun's stdout listing each `BFF-001/drift <edit>` test as passed"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the same table that passes the device's real answer refuses that answer once one pinned key is renamed, removed, retyped, or moved out of `structuredContent`, and names the key",
     "examples": [
      "each edit is applied in memory to a copy of the live `get_document` answer; the edit is the lane checking its own oracle, and no product answer is faked"
     ]
    },
    "cases": [
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "fetch the live `get_document` answer for `00000000-0000-4000-8000-b0000000000c` from the held origin",
        "add the key `writer` with the value `gate-a` to a copy of it and run the table on the copy"
       ]
      },
      "end_state": {
       "must_observe": [
        "the table passes the copy: 13 of 13 pinned keys are present with their pinned types, and the added key `writer` is allowed"
       ],
       "must_not_observe": [
        "a refusal that names `writer`",
        "an empty verdict with no key checked"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "rename `documentId` to `id` in a copy of the live answer and run the table on the copy"
       ]
      },
      "end_state": {
       "must_observe": [
        "the table refuses the copy and its message names the missing key `documentId`"
       ],
       "must_not_observe": [
        "an empty refusal message with no key name",
        "a passing verdict for the renamed copy"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "delete `updatedAt` from a copy of the live answer and run the table on the copy"
       ]
      },
      "end_state": {
       "must_observe": [
        "the table refuses the copy and its message names the missing key `updatedAt`"
       ],
       "must_not_observe": [
        "the absent key read as a default `null` and passed"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "set `isPublic` to the string `\"true\"` in a copy of the live answer and run the table on the copy"
       ]
      },
      "end_state": {
       "must_observe": [
        "the table refuses the copy and its message names `isPublic` and the pinned type `boolean`"
       ],
       "must_not_observe": [
        "an empty refusal message with no key name"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "delete `structuredContent` from a copy of the live answer, leaving the same record as JSON text in `content`, and run the table on the copy"
       ]
      },
      "end_state": {
       "must_observe": [
        "the table refuses the copy and its message names `structuredContent`"
       ],
       "must_not_observe": [
        "no refusal: the keys read out of the `content` text and passed"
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
   "description": "GIVEN no hold script running WHEN the lane starts `node packages/web/e2e/contracts/hold-device-stack.mjs`, reads its first stdout line, probes `/health`, and ends it once by closing stdin and once by SIGTERM THEN the first line is one JSON object with `mcpUrl` ending `/mcp`, a `key`, and `seed` reporting 19 documents and 6 document assets; `/health` answers 200 while it holds; it exits 0 after stdin closes and 143 after SIGTERM; and a connect to its origin port and to its Postgres port is refused both times",
   "flow_ref": null,
   "test_file": "packages/web/e2e/contracts/origin-contract.test.mjs",
   "test_function": "BFF-001/hold-releases",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/hold-releases\"",
   "test_tier": "integration",
   "verification_service": "real hold-device-stack.mjs process with its real Postgres 18 and Hono origin process groups and their real loopback TCP listeners",
   "surface_policy": null,
   "scenario": {
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real hold-device-stack.mjs process with its real Postgres 18 and Hono origin process groups and their real loopback TCP listeners",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the script exits without signalling its process groups (the origin and Postgres are left running, unchanged)",
      "the script prints a hardcoded URL in place of the port it bound (`/health` is disconnected)",
      "the seed step is skipped or stubbed (empty archive: `documents` is 0)"
     ]
    },
    "evidence": {
     "forms": [
      "stdout",
      "file_artifact"
     ],
     "examples": [
      "`.tmp/BFF-001/hold-releases.json` recording the exit code and the refused connects per port"
     ],
     "required_capture": true
    },
    "build_proof": {
     "range": "anything that proves the hold script serves the seeded device stack while its stdin is open and leaves no listener of its own after stdin closes or a SIGTERM arrives",
     "examples": [
      "process groups started and stopped with `spawnService` and `shutdownServices` from `scripts/lib/e2e-web/procs.mjs`",
      "origin readiness awaited with `waitForOrigin` from `scripts/lib/e2e-web/readiness.mjs`"
     ]
    },
    "cases": [
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "cli_user",
       "steps": [
        "start `node packages/web/e2e/contracts/hold-device-stack.mjs` and read its first stdout line",
        "GET `/health` on the printed origin",
        "close the script's stdin and wait for it to exit"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first stdout line is one JSON object with `mcpUrl` ending `/mcp`, a `key`, and `seed` reporting `documents` 19 and `document_assets` 6",
        "`/health` answers status 200 while the script holds",
        "after stdin closes the script exits with code 0, and a connect to its origin port and to its Postgres port is refused"
       ],
       "must_not_observe": [
        "an origin or Postgres process of the run still listening after exit",
        "an empty first line, or a `seed` report of 0 documents"
       ]
      }
     },
     {
      "start_ref": "seeded_default_device",
      "action": {
       "actor": "cli_user",
       "steps": [
        "start a second `node packages/web/e2e/contracts/hold-device-stack.mjs` and read its first stdout line",
        "send the script SIGTERM and wait for it to exit"
       ]
      },
      "end_state": {
       "must_observe": [
        "the script exits with code 143, and a connect to its origin port and to its Postgres port is refused"
       ],
       "must_not_observe": [
        "no cleanup: a `postgres` or origin process of the run still alive"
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
   "description": "`list_documents` returns 19 rows in `structuredContent.documents` when called with limit 50 on the default seeded device.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/pins\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "`get_document` returns all 13 cockpit keys in `structuredContent` when called for document `00000000-0000-4000-8000-b0000000000c`.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/pins\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "`get_document` returns exactly 1 text item reading `null` when the document id is unknown.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/pins\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "`share_document` returns `isError` true with `code` `NOT_FOUND` when the document id is unknown.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/pins\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Each of the 7 recorded answers in `origin-contract.fixtures.json` passes the table when the lane runs without `ORIGIN_CONTRACT_RECORD`.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/pins\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The table passes a copy of the live `get_document` answer when the key `writer` is added to it.",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/drift\""
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The table's refusal names `documentId` when that key is renamed to `id`.",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/drift\""
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The hold script exits with code 0 when its stdin closes.",
   "maps_to_ac": "AC-3",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/hold-releases\""
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "The hold script exits with code 143 when it receives SIGTERM.",
   "maps_to_ac": "AC-3",
   "verify": "bun test packages/web/e2e/contracts/origin-contract.test.mjs -t \"BFF-001/hold-releases\""
  }
 ],
 "guardrails": {
  "write_allowed": [
   "packages/web/e2e/contracts/origin-contract.test.mjs",
   "packages/web/e2e/contracts/hold-device-stack.mjs",
   "packages/web/e2e/contracts/origin-contract.fixtures.json"
  ],
  "write_prohibited": []
 }
}
-->

## Handoff

```json
{
  "task": "BFF-001",
  "commit_sha": "2cd5ee23856ecf5e9a0da948587534281aec63d4",
  "done": "Added the three BFF-001 files under packages/web/e2e/contracts/. hold-device-stack.mjs boots a run-scoped private Postgres 18 cluster on its own loopback port (never :5432), seeds it with the real `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json`, starts the real Hono origin under a web key it mints itself, asserts the seed self-report is 19 documents / 6 document assets, prints exactly one JSON banner (mcpUrl ending /mcp, key, seed, plus originUrl and postgresPort), holds until stdin closes, and stops both process groups via shutdownServices — exit 0 on stdin close, exit 143 on SIGTERM, both ports refusing afterwards. origin-contract.test.mjs is the lane: every judged answer is a live hop (mcpCallTool with throwOnError and allowIsError for list_documents, get_document hit/miss, share_document, unshare_document and a NOT_FOUND share; plain fetch for the asset route), judged by a hand copy of the mappers' key-and-type table (mcp.ts 204-228/272-357/442-541/663-735, assets.ts 39-88) that reads structuredContent only and names the first missing or retyped key. Fifteen tests: 8 `BFF-001/pins <tool>`, 5 `BFF-001/drift <edit>`, 2 `BFF-001/hold-releases <exit>`. origin-contract.fixtures.json holds the 7 recorded answers (recorded once with ORIGIN_CONTRACT_RECORD=1) and later runs judge them through the same table. ORIGIN_CONTRACT_URL/ORIGIN_CONTRACT_KEY/ORIGIN_CONTRACT_DOCUMENT_ID point the same tests at another origin, start no hold script and check key names and types only.",
  "deviations": [
    "Each test prints one line via `announce()` / `console.log`, so a captured run lists every test by name with its verdict. Bun's default reporter prints only counts when stdout is a pipe, and the AC's build proof asks for `bun's stdout listing each `BFF-001/pins <tool>` test as passed`.",
    "Recording happens inside the `BFF-001/pins fixtures` test when ORIGIN_CONTRACT_RECORD=1 (it writes the file, then judges it) rather than as a separate command, so one documented run records and the committed file is what every later run reads.",
    "The lane does not assert that the fixtures file has exactly seven keys (BFF-101 adds hybrid_search, as the task says); it asserts the seven named keys are present and each passes its table."
  ],
  "concerns": [
    "The committed fixtures file is ~98KB because the raw list_documents answer carries each row's `content`; BFF-101's `hybrid_search` recording will grow it further. It is honest but bulky, and the web-lint commit hook reformats it on every touch.",
    "`BFF-001/hold-releases` boots the full stack twice per run (~8s on this machine, but 2x initdb + seed + origin on a cold host); each test carries a 420s timeout and the run's beforeAll another 420s.",
    "The table is stricter than `parseDeviceList` about `nextCursor` being present, so a future origin could satisfy the cockpit's mapper and still fail this lane — that is the intended direction, but it is a stricter contract than the product code enforces.",
    "A SIGKILL of the hold script leaves its detached Postgres and origin process groups behind; no signal handler can prevent that. SIGTERM and stdin close are both proven clean.",
    "`packages/web` typecheck (tsgo) does not include `.mjs` files (its `include` is ts/tsx/mts), so biome is the only static gate on these two files."
  ],
  "findings": [
    "The device's `get_document` answer carries 15 keys — the 13 the cockpit reads plus `data_plane` and `source`; the table pins the 13 and allows extras, which is exactly why an added `writer` key passes while a rename fails.",
    "The device answers an unknown document id with `{content:[{type:\"text\",text:\"null\"}]}` and no structuredContent at all, and a share of an unknown id with `isError:true` and content[0].text = `{\"code\":\"NOT_FOUND\",\"message\":\"NOT_FOUND: document does not exist\"}`.",
    "Sharing seeded document 00000000-0000-4000-8000-b00000000013 mints a fresh `mcp-<uuid>` and never returns the seeded legacy token `share-e2e-revoked`; unsharing it clears `share_token`, so the next read answers shareToken null and shareUrl null.",
    "The asset route answers 200 image/png with sha256 305df7e0…bbc6 for the figures document and 404 for the same asset id under document 00000000-0000-4000-8000-b00000000001 — no redirect on either.",
    "The whole device stack (initdb + seed + origin on a private cluster) boots warm in about two seconds here, so per-test boots are affordable and the lane needs no shared fixture server.",
    "The origin's `DATABASE_URL` and `HOLO_KEY_WEB` from our environment win over `secrets.yaml` (applyConsolidatedSecretsToEnv skips keys already present), so the run-scoped cluster and key are never shadowed by operator secrets."
  ],
  "scope_impact": [
    {
      "target": "GATE:library-rows-identical-on-archive",
      "found": "Gate steps 8, 10, 22 and 23 read these keys by hand on the archive preview; nothing in the repo pinned what the device actually answers.",
      "change": "The lane plus the committed fixtures now name the 7 answer shapes those steps read (list_documents, get_document hit and bare-null miss, share, unshare, NOT_FOUND, asset route), so a cutover that drifts a key fails a command instead of a hand check."
    }
  ],
  "feedback": [
    "EVIDENCE GATES names `.tmp/BFF-001/cycle-N/` while the dispatch instructions name the sprint evidence root; I used both — the lane writes `.tmp/BFF-001/{origin-contract,drift,hold-releases}.json`, and the run logs live under the sprint evidence root.",
    "AC-3 requires proving the Postgres port is refused after exit, but the published banner contract names only mcpUrl/key/seed. Naming `postgresPort` (and `originUrl`) in the boundary_contract would remove the guesswork for DOOR-001's siblings.",
    "AC-1's 'the device's live answers and the 7 committed fixtures pass the same table' is only satisfiable because the mappers drop `data_plane`/`source`; the task does say 'added keys are allowed' in boundary_contract, but the acceptance text would read better with that clause inline."
  ]
}
```
