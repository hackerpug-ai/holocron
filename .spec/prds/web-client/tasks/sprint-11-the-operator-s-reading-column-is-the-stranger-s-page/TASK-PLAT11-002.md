# PLAT11-002 — Device serves a document's figure bytes by document id to the web scope: GET /api/documents/:documentId/assets/:fileObjectId, authorized by the document_assets join (never share_token or is_public), no-store, with the web key still barred from every other /api path

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: A
> AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 155a8694263aad897820ec9408ca49450206ad62
> PROPOSED-BY: mastra-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mastra-planner | implementer=mastra-implementer | reviewer=mastra-reviewer

## BACKGROUND

Add GET /api/documents/:documentId/assets/:fileObjectId with selectDocumentAsset: the public join (article.ts:57-73) minus the token and is_public predicates. Both ids are UUID-gated before SQL; a missing row, a non-sha content_hash or a missing blob is 404, as on the public route (hono-app.ts:246-285); a hit streams BlobStore bytes with the stored mime type, Content-Length and Cache-Control: no-store. An MCP tool was rejected by all seven lenses (base64 twice in text and structuredContent, and a byte-fetch tool in every agent's tools/list). LANE document-asset-route.test.ts on holocron_test_s11_assets with a lane-scoped HOLO_BLOB_ROOT, createHonoApp via Bun.serve, real fetch: (a) web key, documents 12 and 7 × each attached file → 200 with sha256 = content_hash; (b) after the real unshare_document executor, document 7 still 200 while /article/share-e2e-legacy/assets/<id> → 404; (c) the chart under document 11, a random uuid, a malformed id and a missing blob → 404; (d) no key 401; mcp and control keys 403; rn 200; web on /api/documents/<id> and /blobs/<hash> 403; web still reaches /mcp initialize; (e) no-store, and zero new origin-request-log lines. Extend the scope-table unit suite (UNIT_TEST_JUSTIFIED: pure zero-I/O table logic; the integration lane is the primary proof). Proof: gate steps 10, 11, 12, 20, 53-55 and 57.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Register the route below app.use('*', createScopedKeyMiddleware(keys)) at hono-app.ts:288, and prove it: an unkeyed request answers 401, never 200 or 404.
- NEVER: Never gate on is_public or share_token, and never call recordOriginAssetRequest from the new route.
- NEVER: Never touch holocron_nonprod or the shared 5432 cluster: the lane refuses any database other than holocron_test_s11_assets on 127.0.0.1:55411 before it writes.
- STRICTLY: The widening is exactly one anchored regex in the web branch of isScopeAllowedForPath; isProtectedPath is not edited, and web stays 403 on /api/documents/:id, every other /api path and /blobs.
- STRICTLY: UNIT_TEST_JUSTIFIED: the scope-table cases (AC-5) exercise isScopeAllowedForPath and isProtectedPath, pure zero-I/O path-to-boolean functions; the integration lane over real HTTP, Postgres and blobs (AC-1 to AC-4) is the primary proof.

## SPECIFICATION

**Objective:** Give the web key exactly one new device read, a document's attached figure bytes by document id, authorized by the document_assets join regardless of share state, so the operator's reading column can show the figures of unshared documents.

**Success state:** Through a real Bun-served createHonoApp over the lane's seeded database and blob root, the web key reads all 6 attached figures of documents 12 and 7 with Postgres-equal sha256 and no-store; still reads document 7's after it is unshared while the public route answers 404; gets 404 for an unattached, unknown or blob-less asset; stays 401/403 everywhere else exactly as the scope table says; and the origin request log gains 0 lines.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **default_world_assets** (cli): holocron_test_s11_assets, created by the lane on the private Postgres 18 cluster (127.0.0.1:55411) and seeded by the real seed CLI: `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets and HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs; the device app under test is createHonoApp served by a spawned Bun.serve child with the same DATABASE_URL and HOLO_BLOB_ROOT
  - seed report `documents: 19`, `document_assets: 6`; all 19 documents published and public
  - document 12 (00000000-0000-4000-8000-b0000000000c, share-e2e-figures) and document 7 (00000000-0000-4000-8000-b00000000007, share-e2e-legacy) each attach the same 3 file_objects
  - chart 00000000-0000-77cf-a990-297acca9f8ce: image/png, 69344 bytes, content_hash 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6 (e2e-chart-2400x1600.png)
  - figure-a 00000000-0000-78ef-ac20-a38380222349: image/png, 73622 bytes, content_hash 2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa; figure-b 00000000-0000-737e-9d49-1dffb4c2ef28: image/png, 16474 bytes, content_hash ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47
  - document 11 (00000000-0000-4000-8000-b0000000000b, share-e2e-plain) attaches 0 file_objects
  - lane keys passed to createHonoApp({keys}): rn, mcp, control and web, four distinct values; no key value is printed
- **doc7_unshared** (public_api): default_world_assets after document 7 is unshared through the real unshare_document executor (executePostgresMcpTool('unshare_document', {documentId}) on the lane database)
  - psql: document 7 `is_public = false` and `share_token IS NULL`
  - document_assets still `6` rows; document 7 still attaches the chart, figure-a and figure-b
- **empty_blob_root** (cli): default_world_assets served by a second createHonoApp child whose HOLO_BLOB_ROOT is an empty lane temp directory (the database rows are unchanged; the bytes are absent on disk)
  - 0 blob files under the second root
  - document_assets `6` rows and file_objects `3` rows unchanged
- **armed_request_log** (cli): default_world_assets served with HOLO_ORIGIN_REQUEST_LOG=1 and HOLO_ORIGIN_REQUEST_LOG_PATH=<lane temp>/origin-request-log.jsonl (the calibration log sprint-05/06 counts read)
  - the log file holds `0` lines before the first request
- **scope_table_inputs** (public_api): the exported isScopeAllowedForPath and isProtectedPath from packages/platform/src/http/middleware/scoped-key.ts, called with a fixed table of scope and path literals
  - asset shape path /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce
  - neighbours: /api/documents/00000000-0000-4000-8000-b0000000000c, /api/documents/00000000-0000-4000-8000-b0000000000c/assets, /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce/extra, /api/documents/not-a-uuid/assets/00000000-0000-77cf-a990-297acca9f8ce, /blobs/305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6, /api/missions, /mcp

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The web key reads every attached figure of documents 12 and 7 with Postgres-equal bytes

**GIVEN** the default seeded world served by the real device app with the lane's four keys  
**WHEN** the web key GETs /api/documents/<document>/assets/<file> for each of the 6 document_assets rows of documents 12 and 7  
**THEN** each answers 200 image/png with Content-Length equal to byte_size, Cache-Control no-store, and a body whose sha256 equals file_objects.content_hash

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` |
| Test function | `PLAT11-002 AC-1` |
| Tier | `integration` |
| Verification service | real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore
- **negative control** — would fail if:
  - the route is absent, so the web key keeps its sprint-start 403 (the scope regex omitted) or rn gets Hono's 404 text
  - the handler answers a stub or placeholder body instead of the BlobStore bytes, so a sha256 differs from content_hash
  - the response carries a shared-cacheable header instead of no-store
- **evidence**: api_response (capture required: True)
- **case 1** — start `default_world_assets` · actor: api_client
  - step: GET /api/documents/00000000-0000-4000-8000-b0000000000c/assets/{00000000-0000-77cf-a990-297acca9f8ce, 00000000-0000-78ef-ac20-a38380222349, 00000000-0000-737e-9d49-1dffb4c2ef28} and the same three under document 7 with `Authorization: Bearer <web key>`
  - step: for each response read status, content-type, content-length, cache-control and the sha256 of the body
  - step: read `SELECT a.document_id, f.id, f.byte_size, f.content_hash FROM document_assets a JOIN file_objects f ON f.id::text = a.file_object_id` with psql
  - must_observe: `6` responses with status `200` and `content-type: image/png`
  - must_observe: the chart under document 12 hashes to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6` with `content-length: 69344`
  - must_observe: figure-a hashes to `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa` (73622 bytes) and figure-b to `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47` (16474 bytes), under both documents
  - must_observe: `cache-control: no-store` on all `6`
  - must_not_observe: `403` with `"error":"forbidden"` for the web key (the sprint-start signature: the web key may call only /mcp)
  - must_not_observe: a `404 Not Found` text body (no route registered)
  - must_not_observe: an empty body or a 0-byte image
  - must_not_observe: `public` or `max-age` in any cache-control

</details>

### AC-2 — Authorization is the document_assets join, never the share state

**GIVEN** the default seeded world, then document 7 unshared through the real unshare_document executor  
**WHEN** the web key requests document 7's three figures, the public /article/share-e2e-legacy/assets/<chart>, the chart under document 11, the chart under a random document uuid, and document 12's chart through an app whose blob root is empty  
**THEN** document 7's figures still answer 200 with equal hashes while the public route answers 404; the other three answer 404 with the not-found JSON

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` |
| Test function | `PLAT11-002 AC-2` |
| Tier | `integration` |
| Verification service | real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore
- **negative control** — would fail if:
  - the query keeps the public selector's share_token or is_public predicate, so an unshared document's figures go 404 (the operator's archive is mostly private)
  - the document_assets predicate is omitted, so any file_objects id answers under any document id
  - a missing blob is not checked, so the route answers 200 with an empty body or throws 500
- **evidence**: api_response (capture required: True)
- **case 1** — start `doc7_unshared` · actor: api_client
  - step: GET /api/documents/00000000-0000-4000-8000-b00000000007/assets/{00000000-0000-77cf-a990-297acca9f8ce, 00000000-0000-78ef-ac20-a38380222349, 00000000-0000-737e-9d49-1dffb4c2ef28} with the web key
  - step: GET /article/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce with no key
  - must_observe: `3` responses `200` for document 7 after unshare_document
  - must_observe: the chart under document 7 still hashes to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`
  - must_observe: the public route /article/share-e2e-legacy/assets/<chart> answers `404` (the stranger's path is closed)
  - must_not_observe: `404` or `403` for document 7's figures once unshared (a share-gated route)
  - must_not_observe: an empty body for any of the 3
- **case 2** — start `default_world_assets` · actor: api_client
  - step: GET /api/documents/00000000-0000-4000-8000-b0000000000b/assets/00000000-0000-77cf-a990-297acca9f8ce with the web key
  - step: GET /api/documents/00000000-0000-4000-8000-0000000000ff/assets/00000000-0000-77cf-a990-297acca9f8ce with the web key
  - must_observe: the chart under document 11 answers `404` with body `{"error":"not_found","message":"document asset not found"}`
  - must_observe: the unknown document uuid answers `404` with the same body
  - must_not_observe: `200` with the chart bytes under document 11 (a file attached to another document)
  - must_not_observe: `500` from a SQL error
  - must_not_observe: an empty 200 body
- **case 3** — start `empty_blob_root` · actor: api_client
  - step: GET /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with the web key against the app whose blob root is empty
  - must_observe: `404` with body `{"error":"not_found","message":"document asset not found"}` while psql still shows `6` document_assets rows
  - must_not_observe: `200` with an empty body
  - must_not_observe: `500`

</details>

### AC-3 — Exactly one new web path; every other key and path keeps its answer

**GIVEN** the default seeded world served by the real device app  
**WHEN** the asset path is requested with no key and with the mcp, control, rn and web keys, and the web key is tried on /api/documents/<id>, /blobs/<sha>, a malformed shape, a 36-character non-UUID id and POST /mcp initialize  
**THEN** no key 401; mcp 403; control 403; rn 200; web 403 on every neighbour, 404 for the 36-character non-UUID, 200 on /mcp initialize

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` |
| Test function | `PLAT11-002 AC-3` |
| Tier | `integration` |
| Verification service | real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore
- **negative control** — would fail if:
  - the key gate is absent for the route because it is registered above app.use('*', createScopedKeyMiddleware(keys)) at hono-app.ts:288, so an unkeyed request is served instead of 401
  - the web branch is widened by prefix (e.g. startsWith('/api/documents')), so /api/documents/:id or /blobs answer the web key
  - the handler casts an unchecked id to ::uuid in SQL, so a 36-character non-UUID answers 500 instead of 404
- **evidence**: api_response (capture required: True)
- **case 1** — start `default_world_assets` · actor: api_client
  - step: GET /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with no Authorization, then with the mcp, control, rn and web keys
  - step: with the web key: GET /api/documents/00000000-0000-4000-8000-b0000000000c, GET /blobs/305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6, GET /api/documents/not-a-uuid/assets/00000000-0000-77cf-a990-297acca9f8ce, GET /api/documents/000000000000000000000000000000000000/assets/00000000-0000-77cf-a990-297acca9f8ce
  - step: with the web key: POST /mcp JSON-RPC initialize
  - must_observe: no key → `401`; mcp key → `403`; control key → `403`
  - must_observe: rn key → `200` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`
  - must_observe: web key → `403` on /api/documents/<id>, on /blobs/<sha> and on /api/documents/not-a-uuid/assets/<chart>
  - must_observe: web key → `404` with `"error":"not_found"` on the 36-character non-UUID id
  - must_observe: web key POST /mcp initialize → `200`
  - must_not_observe: an unkeyed `200` or `404` (the route registered above the middleware)
  - must_not_observe: a web `200` on /api/documents/<id> or /blobs (a prefix-wide widening)
  - must_not_observe: `500` for the 36-character non-UUID
  - must_not_observe: no 401 for the unkeyed request

</details>

### AC-4 — The private route never writes the origin request log

**GIVEN** the default seeded world served with the origin request log armed to a lane file  
**WHEN** the public asset route is requested once as a control, then the new route 6 times with the web key  
**THEN** the log gains exactly 1 line (the public asset request) and 0 lines naming /api/documents/

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` |
| Test function | `PLAT11-002 AC-4` |
| Tier | `integration` |
| Verification service | real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore |
| Surface policy | `None` |
| Verify | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore
- **negative control** — would fail if:
  - the new handler copies recordOriginAssetRequest from the public route, so sprint-05/06 calibration counts drift
  - the log was never armed (the control line absent), so a 0-line result would prove nothing
- **evidence**: file_artifact (capture required: True)
- **case 1** — start `armed_request_log` · actor: api_client
  - step: GET /article/share-e2e-figures/assets/00000000-0000-77cf-a990-297acca9f8ce with no key (control)
  - step: GET the 6 document_assets figures of documents 12 and 7 through /api/documents/<document>/assets/<file> with the web key
  - step: count the JSONL lines and the lines whose path starts with /api/documents/
  - must_observe: exactly `1` log line, with `"kind":"asset"` and path `/article/share-e2e-figures/assets/00000000-0000-77cf-a990-297acca9f8ce`
  - must_observe: `6` responses `200` from the new route in the same run
  - must_not_observe: any log line whose path starts with `/api/documents/`
  - must_not_observe: an empty log after the control request (the log was not armed)

</details>

### AC-5 — The scope table admits the web key to exactly the anchored asset shape

**GIVEN** the exported isScopeAllowedForPath and isProtectedPath  
**WHEN** they are called with the asset shape and its neighbours for the web, rn, mcp and control scopes  
**THEN** web is true for /mcp and the one anchored shape only; rn, mcp and control answers are unchanged; the shape is protected

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` |
| Test function | `PLAT11-002 scope table` |
| Tier | `unit` |
| Verification service | none (pure path-to-boolean table) |
| Surface policy | `None` |
| Verify | `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "PLAT11-002 scope table"` |

UNIT_TEST_JUSTIFIED: isScopeAllowedForPath and isProtectedPath are pure zero-I/O path-to-boolean functions; the table pins every neighbour cheaply, while AC-1 to AC-4 prove the same table over real HTTP, Postgres and blobs

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: unit · **service**: none (pure path-to-boolean table)
- **negative control** — would fail if:
  - the anchored regex is removed, so web answers the sprint-start false for the asset shape
  - the regex is unanchored or prefix-based, so web answers true on /api/documents/<id> or the /extra suffix
  - isProtectedPath is edited so /api stops failing closed
- **evidence**: stdout (capture required: True)
- **case 1** — start `scope_table_inputs` · actor: api_client
  - step: call isScopeAllowedForPath(scope, path) for scope in web, rn, mcp, control across the table
  - step: call isProtectedPath on the asset shape
  - must_observe: isScopeAllowedForPath('web', '/api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce') === `true`
  - must_observe: isScopeAllowedForPath('web', '/mcp') === `true`
  - must_observe: web === `false` on /api/documents/<id>, /api/documents/<id>/assets, the /extra suffix, the not-a-uuid shape, /blobs/<sha> and /api/missions
  - must_observe: rn === `true` and mcp === `false` and control === `false` on the asset shape; isProtectedPath(asset shape) === `true`
  - must_not_observe: web `false` on the asset shape (no admitted path: the sprint-start table)
  - must_not_observe: web `true` on any neighbour (a widening beyond the one shape)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | All 6 attached figures of documents 12 and 7 answer 200 image/png to the web key with no-store and sha256 equal to file_objects.content_hash. | AC-1 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-1"` |
| TC-2 | After unshare_document, document 7's 3 figures still answer 200 while /article/share-e2e-legacy/assets/<chart> answers 404; the chart under document 11, an unknown document and a missing blob answer 404 with the not-found JSON. | AC-2 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-2"` |
| TC-3 | The asset path answers 401/403/403/200/200 to no key/mcp/control/rn/web; the web key stays 403 on /api/documents/<id>, /blobs and the malformed shape, gets 404 for a 36-character non-UUID, and still initializes /mcp. | AC-3 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-3"` |
| TC-4 | With the origin request log armed, the public control adds exactly 1 line and 6 private-route requests add 0. | AC-4 | `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t "PLAT11-002 AC-4"` |
| TC-5 | isScopeAllowedForPath admits web to /mcp and the one anchored asset shape only, and isProtectedPath protects the shape. | AC-5 | `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t "PLAT11-002 scope table"` |
| TC-6 | Every pre-existing case in scoped-key.test.ts (SHELL07-002's web containment included) still passes unmodified in the same file. | AC-3 | `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` |

## READING LIST (canonical pattern first)

- `packages/platform/src/http/hono-app.ts` :246-291 — [PRIMARY PATTERN] the public asset route to mirror (UUID gate, sha check, blob existence, headers) and the middleware registration line the new route must sit below
- `packages/platform/src/http/article.ts` :52-73 — selectPublicArticleAsset: the join to reuse minus the share_token and is_public predicates; document_assets columns are TEXT
- `packages/platform/src/http/middleware/scoped-key.ts` :82-118 — isScopeAllowedForPath's web branch (the one line to widen) and isProtectedPath (unchanged: /api already fails closed)
- `packages/platform/tests/integration/sprint33-mcp-01-get-document-data-plane.test.ts` :80-210 — free-port lookup and the spawned `bun -e` Bun.serve(createHonoApp) child that a vitest (Node) lane uses for real HTTP
- `packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` :355-435 — SHELL07-002's web-containment describe; add the PLAT11-002 describe beside it (bun:test file)

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/platform/src/http/article.ts (MODIFY — selectDocumentAsset beside selectPublicArticleAsset)`
- `packages/platform/src/http/hono-app.ts (MODIFY — one GET route below the scoped-key middleware)`
- `packages/platform/src/http/middleware/scoped-key.ts (MODIFY — the web branch of isScopeAllowedForPath only)`
- `packages/platform/src/http/middleware/__tests__/scoped-key.test.ts (MODIFY)`
- `packages/platform/tests/integration/service/wrong-scope-403.test.ts (MODIFY — only if its path enumeration must name the new route)`
- `packages/platform/tests/integration/sprint-11/document-asset-route.test.ts (NEW)`
- `.tmp/PLAT11-002/** (NEW)`

**WRITE-PROHIBITED:**

- packages/platform/src/mcp/**
- the /article/* routes' behavior
- the /blobs route
- packages/web/**

**SUPERSEDES:** `packages/platform/src/http/middleware/__tests__/scoped-key.test.ts`

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-AUTH-03
- provides:
  - GET /api/documents/<uuid>/assets/<uuid> → bytes for any archive document, to the web key only
  - selectDocumentAsset(sql, documentId, fileObjectId) in packages/platform/src/http/article.ts (the public join minus share_token and is_public)
- consumes:
  - document_assets
  - file_objects
  - BlobStore

**Boundary contracts:**

- registered AFTER app.use('*', createScopedKeyMiddleware(keys)) (hono-app.ts:288); a route beside the /article routes would serve private bytes to anyone
- under /api, which isProtectedPath already protects fail-closed; isProtectedPath is NOT edited
- web may use exactly ^/api/documents/[0-9a-f-]{36}/assets/[0-9a-f-]{36}$ (GET); web still 403 on /api/documents/:id, every other /api path and /blobs
- authorization is the document_assets row, independent of is_public and share_token; a file attached to another document is 404
- never recorded in the origin request log (sprint-05/06 calibration counts)
- both ids pass a strict 8-4-4-4-12 lowercase-hex UUID check before any SQL; a failure, a missing row, a non-sha content_hash or a missing blob answers 404 JSON {"error":"not_found","message":"document asset not found"}, the same classification as the public asset route (hono-app.ts:254-257)
- 200 carries the BlobStore bytes read as the public route reads them (hono-app.ts:258-268), Content-Type = file_objects.mime_type or application/octet-stream, Content-Length, and Cache-Control: no-store
- GET only and read-only: no INSERT, UPDATE or DELETE, and no BlobStore write
- rn keeps its existing /api/* reach, so the route answers rn too; mcp and control stay 403 on it

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md

**Interaction notes:**

- Gate steps 10, 11 and 12 read this route directly; LIB11-002's Worker route fetches it with getDeviceMcpHeaders (web key plus, after LIB11-007, the Access pair), and steps 20 and 53-55 prove it through the Worker; PLAT11-003 deploys it and step 57 verifies it on production. The lane is a vitest file (Node), so it serves the app from a spawned `bun -e` child exactly as sprint33-mcp-01 does; it creates holocron_test_s11_assets itself (LIB10-001 feedback) and refuses any other database. scoped-key.test.ts is a bun:test file that NO vitest project includes, so its verify is `bun test`. SPRINT.md step 12's second command (`vitest run --project unit …scoped-key.test.ts`) finds no test files today and must read `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` (orchestrator fix, outside this task's write set). Production holds 0 document_assets rows (observed 2026-09-18), so this route has no production subject yet; its 200 leg is proven only on seeded worlds.

**Pattern:** One read-only Hono GET below the key gate, mirroring the public asset route's classification, over a selector that shares the public join minus the share predicates; one anchored regex in the web scope branch.

**Pattern source:** `packages/platform/src/http/hono-app.ts:246-288; packages/platform/src/http/article.ts:57-73; packages/platform/src/http/middleware/scoped-key.ts:90-93`

**Anti-pattern:** Registering the route beside /article (above the middleware), a prefix-wide web widening, editing isProtectedPath, keeping the is_public predicate, casting an unchecked id in SQL, calling recordOriginAssetRequest, or an MCP tool that returns base64.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **PLAT11-002 lane (own file)**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` — exit 0; `Test Files  1 passed (1)`; 4 tests passed, 0 skipped
- **scope table (own file, bun:test)**: `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` — exit 0; `0 fail` (the PLAT11-002 describe plus every pre-existing case)
- **RED evidence**: `env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` — on the sprint-start SHA with only the lane file added: AC-1, AC-2 and AC-4 fail on the web key's `403 forbidden`; AC-3 fails on the 36-character id (403 instead of 404); saved under .tmp/PLAT11-002/red/
- **typecheck**: `pnpm typecheck` — exit 0
- **lint**: `pnpm biome check packages/platform/src/http/article.ts packages/platform/src/http/hono-app.ts packages/platform/src/http/middleware/scoped-key.ts packages/platform/src/http/middleware/__tests__/scoped-key.test.ts packages/platform/tests/integration/sprint-11/document-asset-route.test.ts` — exit 0
- **boundaries**: `pnpm fallow:boundaries` — exit 0
- **scope**: `git diff --name-only main...HEAD` — a subset of write_allowed
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mastra-planner · implementer: mastra-implementer · reviewer: mastra-reviewer
- rationale: A Hono route and the scoped-key table on the device (packages/platform/src/http), the mastra suite's device HTTP surface; the scope widening is risk 22's named deploy and also goes past security review (security-reviewer's APPROVED verdict is a precondition of PLAT11-003's deploy).

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: PLAT11-003, LIB11-002

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/.rosetta/docs/mastra/README.md

## NOTES

- human_test_hook: private-document-figures-reach-the-operator

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "PLAT11-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "default_world_assets": {
   "description": "holocron_test_s11_assets, created by the lane on the private Postgres 18 cluster (127.0.0.1:55411) and seeded by the real seed CLI: `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets and HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs; the device app under test is createHonoApp served by a spawned Bun.serve child with the same DATABASE_URL and HOLO_BLOB_ROOT",
   "seed_method": "cli",
   "records": [
    "seed report `documents: 19`, `document_assets: 6`; all 19 documents published and public",
    "document 12 (00000000-0000-4000-8000-b0000000000c, share-e2e-figures) and document 7 (00000000-0000-4000-8000-b00000000007, share-e2e-legacy) each attach the same 3 file_objects",
    "chart 00000000-0000-77cf-a990-297acca9f8ce: image/png, 69344 bytes, content_hash 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6 (e2e-chart-2400x1600.png)",
    "figure-a 00000000-0000-78ef-ac20-a38380222349: image/png, 73622 bytes, content_hash 2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa; figure-b 00000000-0000-737e-9d49-1dffb4c2ef28: image/png, 16474 bytes, content_hash ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47",
    "document 11 (00000000-0000-4000-8000-b0000000000b, share-e2e-plain) attaches 0 file_objects",
    "lane keys passed to createHonoApp({keys}): rn, mcp, control and web, four distinct values; no key value is printed"
   ]
  },
  "doc7_unshared": {
   "description": "default_world_assets after document 7 is unshared through the real unshare_document executor (executePostgresMcpTool('unshare_document', {documentId}) on the lane database)",
   "seed_method": "public_api",
   "records": [
    "psql: document 7 `is_public = false` and `share_token IS NULL`",
    "document_assets still `6` rows; document 7 still attaches the chart, figure-a and figure-b"
   ]
  },
  "empty_blob_root": {
   "description": "default_world_assets served by a second createHonoApp child whose HOLO_BLOB_ROOT is an empty lane temp directory (the database rows are unchanged; the bytes are absent on disk)",
   "seed_method": "cli",
   "records": [
    "0 blob files under the second root",
    "document_assets `6` rows and file_objects `3` rows unchanged"
   ]
  },
  "armed_request_log": {
   "description": "default_world_assets served with HOLO_ORIGIN_REQUEST_LOG=1 and HOLO_ORIGIN_REQUEST_LOG_PATH=<lane temp>/origin-request-log.jsonl (the calibration log sprint-05/06 counts read)",
   "seed_method": "cli",
   "records": [
    "the log file holds `0` lines before the first request"
   ]
  },
  "scope_table_inputs": {
   "description": "the exported isScopeAllowedForPath and isProtectedPath from packages/platform/src/http/middleware/scoped-key.ts, called with a fixed table of scope and path literals",
   "seed_method": "public_api",
   "records": [
    "asset shape path /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce",
    "neighbours: /api/documents/00000000-0000-4000-8000-b0000000000c, /api/documents/00000000-0000-4000-8000-b0000000000c/assets, /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce/extra, /api/documents/not-a-uuid/assets/00000000-0000-77cf-a990-297acca9f8ce, /blobs/305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6, /api/missions, /mcp"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/document-asset-route.test.ts",
   "test_function": "PLAT11-002 AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-1\"",
   "test_tier": "integration",
   "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the route is absent, so the web key keeps its sprint-start 403 (the scope regex omitted) or rn gets Hono's 404 text",
      "the handler answers a stub or placeholder body instead of the BlobStore bytes, so a sha256 differs from content_hash",
      "the response carries a shared-cacheable header instead of no-store"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_world_assets",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /api/documents/00000000-0000-4000-8000-b0000000000c/assets/{00000000-0000-77cf-a990-297acca9f8ce, 00000000-0000-78ef-ac20-a38380222349, 00000000-0000-737e-9d49-1dffb4c2ef28} and the same three under document 7 with `Authorization: Bearer <web key>`",
        "for each response read status, content-type, content-length, cache-control and the sha256 of the body",
        "read `SELECT a.document_id, f.id, f.byte_size, f.content_hash FROM document_assets a JOIN file_objects f ON f.id::text = a.file_object_id` with psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`6` responses with status `200` and `content-type: image/png`",
        "the chart under document 12 hashes to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6` with `content-length: 69344`",
        "figure-a hashes to `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa` (73622 bytes) and figure-b to `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47` (16474 bytes), under both documents",
        "`cache-control: no-store` on all `6`"
       ],
       "must_not_observe": [
        "`403` with `\"error\":\"forbidden\"` for the web key (the sprint-start signature: the web key may call only /mcp)",
        "a `404 Not Found` text body (no route registered)",
        "an empty body or a 0-byte image",
        "`public` or `max-age` in any cache-control"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-002-AC-1",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the default seeded world served by the real device app with the lane's four keys WHEN the web key GETs /api/documents/<document>/assets/<file> for each of the 6 document_assets rows of documents 12 and 7 THEN each answers 200 image/png with Content-Length equal to byte_size, Cache-Control no-store, and a body whose sha256 equals file_objects.content_hash"
  },
  {
   "id": "AC-2",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/document-asset-route.test.ts",
   "test_function": "PLAT11-002 AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-2\"",
   "test_tier": "integration",
   "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the query keeps the public selector's share_token or is_public predicate, so an unshared document's figures go 404 (the operator's archive is mostly private)",
      "the document_assets predicate is omitted, so any file_objects id answers under any document id",
      "a missing blob is not checked, so the route answers 200 with an empty body or throws 500"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc7_unshared",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /api/documents/00000000-0000-4000-8000-b00000000007/assets/{00000000-0000-77cf-a990-297acca9f8ce, 00000000-0000-78ef-ac20-a38380222349, 00000000-0000-737e-9d49-1dffb4c2ef28} with the web key",
        "GET /article/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce with no key"
       ]
      },
      "end_state": {
       "must_observe": [
        "`3` responses `200` for document 7 after unshare_document",
        "the chart under document 7 still hashes to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`",
        "the public route /article/share-e2e-legacy/assets/<chart> answers `404` (the stranger's path is closed)"
       ],
       "must_not_observe": [
        "`404` or `403` for document 7's figures once unshared (a share-gated route)",
        "an empty body for any of the 3"
       ]
      }
     },
     {
      "start_ref": "default_world_assets",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /api/documents/00000000-0000-4000-8000-b0000000000b/assets/00000000-0000-77cf-a990-297acca9f8ce with the web key",
        "GET /api/documents/00000000-0000-4000-8000-0000000000ff/assets/00000000-0000-77cf-a990-297acca9f8ce with the web key"
       ]
      },
      "end_state": {
       "must_observe": [
        "the chart under document 11 answers `404` with body `{\"error\":\"not_found\",\"message\":\"document asset not found\"}`",
        "the unknown document uuid answers `404` with the same body"
       ],
       "must_not_observe": [
        "`200` with the chart bytes under document 11 (a file attached to another document)",
        "`500` from a SQL error",
        "an empty 200 body"
       ]
      }
     },
     {
      "start_ref": "empty_blob_root",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with the web key against the app whose blob root is empty"
       ]
      },
      "end_state": {
       "must_observe": [
        "`404` with body `{\"error\":\"not_found\",\"message\":\"document asset not found\"}` while psql still shows `6` document_assets rows"
       ],
       "must_not_observe": [
        "`200` with an empty body",
        "`500`"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-002-AC-2",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the default seeded world, then document 7 unshared through the real unshare_document executor WHEN the web key requests document 7's three figures, the public /article/share-e2e-legacy/assets/<chart>, the chart under document 11, the chart under a random document uuid, and document 12's chart through an app whose blob root is empty THEN document 7's figures still answer 200 with equal hashes while the public route answers 404; the other three answer 404 with the not-found JSON"
  },
  {
   "id": "AC-3",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/document-asset-route.test.ts",
   "test_function": "PLAT11-002 AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-3\"",
   "test_tier": "integration",
   "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the key gate is absent for the route because it is registered above app.use('*', createScopedKeyMiddleware(keys)) at hono-app.ts:288, so an unkeyed request is served instead of 401",
      "the web branch is widened by prefix (e.g. startsWith('/api/documents')), so /api/documents/:id or /blobs answer the web key",
      "the handler casts an unchecked id to ::uuid in SQL, so a 36-character non-UUID answers 500 instead of 404"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "default_world_assets",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with no Authorization, then with the mcp, control, rn and web keys",
        "with the web key: GET /api/documents/00000000-0000-4000-8000-b0000000000c, GET /blobs/305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6, GET /api/documents/not-a-uuid/assets/00000000-0000-77cf-a990-297acca9f8ce, GET /api/documents/000000000000000000000000000000000000/assets/00000000-0000-77cf-a990-297acca9f8ce",
        "with the web key: POST /mcp JSON-RPC initialize"
       ]
      },
      "end_state": {
       "must_observe": [
        "no key → `401`; mcp key → `403`; control key → `403`",
        "rn key → `200` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`",
        "web key → `403` on /api/documents/<id>, on /blobs/<sha> and on /api/documents/not-a-uuid/assets/<chart>",
        "web key → `404` with `\"error\":\"not_found\"` on the 36-character non-UUID id",
        "web key POST /mcp initialize → `200`"
       ],
       "must_not_observe": [
        "an unkeyed `200` or `404` (the route registered above the middleware)",
        "a web `200` on /api/documents/<id> or /blobs (a prefix-wide widening)",
        "`500` for the 36-character non-UUID",
        "no 401 for the unkeyed request"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-002-AC-3",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the default seeded world served by the real device app WHEN the asset path is requested with no key and with the mcp, control, rn and web keys, and the web key is tried on /api/documents/<id>, /blobs/<sha>, a malformed shape, a 36-character non-UUID id and POST /mcp initialize THEN no key 401; mcp 403; control 403; rn 200; web 403 on every neighbour, 404 for the 36-character non-UUID, 200 on /mcp initialize"
  },
  {
   "id": "AC-4",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/tests/integration/sprint-11/document-asset-route.test.ts",
   "test_function": "PLAT11-002 AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-4\"",
   "test_tier": "integration",
   "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the new handler copies recordOriginAssetRequest from the public route, so sprint-05/06 calibration counts drift",
      "the log was never armed (the control line absent), so a 0-line result would prove nothing"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "armed_request_log",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /article/share-e2e-figures/assets/00000000-0000-77cf-a990-297acca9f8ce with no key (control)",
        "GET the 6 document_assets figures of documents 12 and 7 through /api/documents/<document>/assets/<file> with the web key",
        "count the JSONL lines and the lines whose path starts with /api/documents/"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly `1` log line, with `\"kind\":\"asset\"` and path `/article/share-e2e-figures/assets/00000000-0000-77cf-a990-297acca9f8ce`",
        "`6` responses `200` from the new route in the same run"
       ],
       "must_not_observe": [
        "any log line whose path starts with `/api/documents/`",
        "an empty log after the control request (the log was not armed)"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-002-AC-4",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real device app (createHonoApp in a spawned `bun -e` Bun.serve child, real fetch, lane keys) over private Postgres 18 holocron_test_s11_assets (127.0.0.1:55411, real seed CLI) and the real BlobStore",
    "topology": "single-node"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the default seeded world served with the origin request log armed to a lane file WHEN the public asset route is requested once as a control, then the new route 6 times with the web key THEN the log gains exactly 1 line (the public asset request) and 0 lines naming /api/documents/"
  },
  {
   "id": "AC-5",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/platform/src/http/middleware/__tests__/scoped-key.test.ts",
   "test_function": "PLAT11-002 scope table",
   "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"PLAT11-002 scope table\"",
   "test_tier": "unit",
   "verification_service": "none (pure path-to-boolean table)",
   "surface_policy": null,
   "scenario": {
    "negative_control": {
     "would_fail_if": [
      "the anchored regex is removed, so web answers the sprint-start false for the asset shape",
      "the regex is unanchored or prefix-based, so web answers true on /api/documents/<id> or the /extra suffix",
      "isProtectedPath is edited so /api stops failing closed"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "scope_table_inputs",
      "action": {
       "actor": "api_client",
       "steps": [
        "call isScopeAllowedForPath(scope, path) for scope in web, rn, mcp, control across the table",
        "call isProtectedPath on the asset shape"
       ]
      },
      "end_state": {
       "must_observe": [
        "isScopeAllowedForPath('web', '/api/documents/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce') === `true`",
        "isScopeAllowedForPath('web', '/mcp') === `true`",
        "web === `false` on /api/documents/<id>, /api/documents/<id>/assets, the /extra suffix, the not-a-uuid shape, /blobs/<sha> and /api/missions",
        "rn === `true` and mcp === `false` and control === `false` on the asset shape; isProtectedPath(asset shape) === `true`"
       ],
       "must_not_observe": [
        "web `false` on the asset shape (no admitted path: the sprint-start table)",
        "web `true` on any neighbour (a widening beyond the one shape)"
       ]
      }
     }
    ],
    "id": "SC-PLAT11-002-AC-5",
    "primary": false,
    "tier": "visible",
    "test_tier": "unit",
    "verification_service": "none (pure path-to-boolean table)",
    "topology": "single-node",
    "unit_test_justified": "isScopeAllowedForPath and isProtectedPath are pure zero-I/O path-to-boolean functions; the table pins every neighbour cheaply, while AC-1 to AC-4 prove the same table over real HTTP, Postgres and blobs"
   },
   "type": "acceptance_criterion",
   "maps_to_ac": null,
   "unit_test_justified": "isScopeAllowedForPath and isProtectedPath are pure zero-I/O path-to-boolean functions; the table pins every neighbour cheaply, while AC-1 to AC-4 prove the same table over real HTTP, Postgres and blobs",
   "description": "GIVEN the exported isScopeAllowedForPath and isProtectedPath WHEN they are called with the asset shape and its neighbours for the web, rn, mcp and control scopes THEN web is true for /mcp and the one anchored shape only; rn, mcp and control answers are unchanged; the shape is protected"
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "All 6 attached figures of documents 12 and 7 answer 200 image/png to the web key with no-store and sha256 equal to file_objects.content_hash.",
   "maps_to_ac": "AC-1",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "After unshare_document, document 7's 3 figures still answer 200 while /article/share-e2e-legacy/assets/<chart> answers 404; the chart under document 11, an unknown document and a missing blob answer 404 with the not-found JSON.",
   "maps_to_ac": "AC-2",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The asset path answers 401/403/403/200/200 to no key/mcp/control/rn/web; the web key stays 403 on /api/documents/<id>, /blobs and the malformed shape, gets 404 for a 36-character non-UUID, and still initializes /mcp.",
   "maps_to_ac": "AC-3",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "With the origin request log armed, the public control adds exactly 1 line and 6 private-route requests add 0.",
   "maps_to_ac": "AC-4",
   "verify": "env PLATFORM_IT=1 HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL=postgres://127.0.0.1:55411/holocron_test_s11_assets HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs ./node_modules/.bin/vitest run --project integration packages/platform/tests/integration/sprint-11/document-asset-route.test.ts -t \"PLAT11-002 AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "isScopeAllowedForPath admits web to /mcp and the one anchored asset shape only, and isProtectedPath protects the shape.",
   "maps_to_ac": "AC-5",
   "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts -t \"PLAT11-002 scope table\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Every pre-existing case in scoped-key.test.ts (SHELL07-002's web containment included) still passes unmodified in the same file.",
   "maps_to_ac": "AC-3",
   "verify": "bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "PLAT11-002",
  "commit_sha": "155a8694263aad897820ec9408ca49450206ad62",
  "done": "Landed on main (approved, merged on top of d4294469396cff156198021ca4056e74ee61ec4a): GET /api/documents/:documentId/assets/:fileObjectId registered below the scoped-key gate in packages/platform/src/http/hono-app.ts (~line 300), selectDocumentAsset (the document_assets join minus share_token/is_public) in packages/platform/src/http/article.ts:83, exactly one anchored regex widening the web branch of isScopeAllowedForPath in packages/platform/src/http/middleware/scoped-key.ts:76, the PLAT11-002 scope-table describe in packages/platform/src/http/middleware/__tests__/scoped-key.test.ts:496, and the integration lane packages/platform/tests/integration/sprint-11/document-asset-route.test.ts that self-creates holocron_test_s11_assets on 127.0.0.1:55411, seeds via the real CLI, serves createHonoApp from spawned Bun children, and proved AC-1..AC-4 over real HTTP plus AC-5 under bun test, with RED and GREEN evidence committed under .tmp/PLAT11-002/.",
  "deviations": [
    "The lane bootstraps the 55411 cluster itself when nothing is listening (SPRINT.md gate step 2's exact idempotent initdb/pg_ctl commands at /tmp/holocron-s11-pg, guarded by a mkdir lock plus port poll) rather than assuming a pre-running cluster, because port 55411 was dead at task start and the verify command must work from a cold machine (document-asset-route.test.ts:150-190).",
    "AC-3's RED failed first on the rn key's 404 (route absent) instead of the task-predicted 36-character-id 403-vs-404 — same root cause, same proof, only the first assertion hit differs (lane-red.log)."
  ],
  "concerns": [
    "The lane's fixed blob root /tmp/holocron-s11-blobs is shared mutable state across lane runs (and would be shared with any sibling lane that adopts the same fixture path); CAS puts make stale bytes benign, but two lanes seeding concurrently into it is untested.",
    "Every lane verify command depends on HOLO_DANGEROUS_ALLOW_PROD_DB=1 because resolveHolocronNonprodDatabaseUrl (packages/platform/src/db/connection.ts:123) refuses any database name except holocron_nonprod — drop that env var and the spawned app child fails closed before serving, which looks like a lane bug but is the guard working.",
    "The two-layer id check is load-bearing for AC-3's semantics: the middleware regex deliberately admits any 36-char hex/dash shape (packages/platform/src/http/middleware/scoped-key.ts:76) so not-a-uuid 403s at the gate while a 36-char non-UUID 404s at the route's STRICT_UUID_RE (hono-app.ts) — a future 'simplification' of either layer changes observable status codes.",
    "Full-repo `biome check .` fails on pre-existing packages/mobile/* lint findings unrelated to this diff; only the task's targeted five-file biome command exits 0, so reviewers must not substitute the wholesale lint."
  ],
  "findings": [
    "The sprint's 'private Postgres 18 cluster (127.0.0.1:55411)' did not exist at task start — nothing was listening — and is provisioned either by human gate step 2 or now by the lane's own idempotent bootstrap at /tmp/holocron-s11-pg, which PLAT11-001's lane (holocron_test_s11_getdoc) and gate steps 4-13 also depend on.",
    "initdb must use -U $USER (as gate step 2 does) because the task's DATABASE_URL carries no username, so Postgres defaults to the OS user; a cluster initdb'd with -U postgres alone rejects the lane URL.",
    "A fresh task worktree ships without node_modules, so the verify command's ./node_modules/.bin/vitest only exists after `pnpm install --frozen-lockfile` (about a minute) — the runner or task should say so.",
    "initOriginRequestLog (packages/platform/src/http/origin-request-log.ts:117) is called only from src/index.ts, never from createHonoApp, so a spawned createHonoApp child never truncates the log at boot — the armed-log fixture must hand each run a fresh log path (the lane does, via mkdtemp) or it inherits stale lines.",
    "seed file_objects ids are deterministic (deterministicUuidV7(0, 'blob:<contentHash>') in packages/platform/src/blob/file-objects.ts:17), so the task's pinned UUIDs and sha256s reproduce byte-for-byte on any fresh seed — confirmed by the lane's live-SQL equality oracle.",
    "wrong-scope-403.test.ts enumerates only /api/missions and /mcp paths for rn/mcp/control keys, so the web-branch widening provably cannot reach it — it was left unmodified per the WRITE-ALLOWED conditional."
  ],
  "scope_impact": [
    {
      "target": "ROADMAP",
      "found": "SPRINT.md human-gate step 12's second command still reads `vitest run --project unit …scoped-key.test.ts`, which collects no test files because scoped-key.test.ts is a bun:test file excluded from every vitest project (the task file itself flags this at TASK-PLAT11-002.md line 330 as an orchestrator fix).",
      "change": "SPRINT.md step 12's second command should read `bun test packages/platform/src/http/middleware/__tests__/scoped-key.test.ts` (with PLATFORM_IT unset), matching what the lane and this task's verification actually run."
    }
  ],
  "feedback": [
    "The task's RED prediction for AC-3 ('fails on the 36-character id, 403 instead of 404') does not match the lane's assertion order — the rn 404 fires first — so the prediction should either name the earliest failing assertion or the lane should order AC-3's checks to match the prediction.",
    "The FIXTURES text says the lane creates the database 'on the private Postgres 18 cluster (127.0.0.1:55411)' without naming who starts the cluster on a cold machine; state the cluster's owner explicitly (lane bootstraps via gate step 2's commands, or the human gate pre-arms it) so parallel lanes don't each invent a different answer.",
    "The verify commands export HOLO_BLOB_ROOT=/tmp/holocron-s11-blobs which the lane also hardcodes by fixture, so a caller-supplied different blob root is silently ignored — either drop it from the verify env or state that the lane's fixed root wins.",
    "Task files whose verify commands assume ./node_modules/.bin/vitest should note the fresh-worktree `pnpm install --frozen-lockfile` prerequisite, or the first RED run dies on a missing binary instead of the missing route."
  ]
}
```
