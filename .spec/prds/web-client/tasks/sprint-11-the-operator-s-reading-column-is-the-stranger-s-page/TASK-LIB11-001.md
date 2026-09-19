# LIB11-001 — BFF documents.byId: strict uuid input before any device hop, one get_document call through callDeviceTool, the device's exact bare null to NOT_FOUND, device failures to the sprint-08 taxonomy (never NOT_FOUND, never UNAUTHORIZED), and Cache-Control: private, no-store on every /api/trpc response

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: B
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: c4dd2a3515556bf54ee6c5ae187756b16da37af4
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer

## BACKGROUND

Add `byId: protectedProcedure.input(z.object({ id: z.uuid() }).strict()).query(...)`; fetchDocumentById is written on callDeviceTool, with no second connect/callTool/close block. The router turns the device null into TRPCError NOT_FOUND 'This document is not in your archive' (an unregistered procedure also answers NOT_FOUND today, so the lane asserts the message literal). Required output fields: id, title, content, status, createdAt (strings) and isPublic (boolean); category, researchType, shareToken, shareUrl, publishedAt, date and updatedAt pass through as string or null (`date` is a declared addition to the PRD shape so the page's provenance cascade matches the public page's). responseMeta sets Cache-Control 'private, no-store' on every /api/trpc response (the mount sets none today; allowMethodOverride also admits GET). LANE bff-011-documents-byid.test.mjs on bff-003's default-world private stack (holocron_nonprod on a random loopback port, the real seed, the real origin behind the wire capture, workerd D1 with a real sign-in): AC-1 documents 12 and 18 equal psql (content md5, title, category, research_type, share_token, is_public, published_at, date, created_at, updated_at), shareUrl https://docs.holocrnlib.com/d/<token>, exactly one tools/call per call; AC-2 no cookie and a forged session_token each 401 with 0 /mcp POSTs and no title or body sentence in the raw text; AC-3 'not-a-uuid', '', '../../api/documents', 'documents_abc' and {id, extra} each 400 with 0 /mcp POSTs; AC-4 an absent uuid and a seeded conversation id each 404 after one get_document, error keys exactly {message, code, data{code, httpStatus, path}}; AC-5 origin stopped → 503, black-hole listener → 408 after 9-12 s, neither 404; an origin booted with a different HOLO_KEY_WEB → 502, never 401; AC-6 a missing content, a documentId mismatch and a non-null text-only answer (lane-local malformed responder, bff-009/010 precedent) each 502; AC-7 every response the lane receives carries Cache-Control private, no-store, and documents.list/search still pass their own lanes. Proof: gate steps 8, 15-19, 24 and 60.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Build byId on LIB11-007's callDeviceTool: server/device/mcp.ts gains only fetchDocumentById and the DocumentRecord type, still holds exactly one `new StreamableHTTPClientTransport(`, and fetchDocumentList and fetchDocumentSearch are not edited.
- NEVER: Never map anything but the exact single bare-null shape to NOT_FOUND, and never map a device failure or a device-side key refusal to NOT_FOUND or UNAUTHORIZED: a 404 on documents.byId means the archive holds no such document, and a 401 means only that the operator's own session is missing.
- NEVER: Never construct, rewrite, trim or default a device value: shareUrl, content and dates pass through verbatim, an absent key is BAD_GATEWAY, and data_plane and source never leave the BFF.
- STRICTLY: The Zod input and the session guard both run before any device hop: every refused input or session spends 0 /mcp POSTs, proven by a structural wire count trusted only after a signed-in calibration call moved it.
- STRICTLY: Every lane leg runs against the real device except the five malformed-shape legs of AC-6, which use the lane-local responder because the real device cannot emit those shapes without editing platform code.

## SPECIFICATION

**Objective:** Give the operator's reading column its one truth source: a protectedProcedure documents.byId that asks the real device for one document through LIB11-007's callDeviceTool and answers exactly what the device stores; NOT_FOUND only for the device's exact bare null; the sprint-08 classified errors for every device failure; and Cache-Control: private, no-store on every /api/trpc response.

**Success state:** On the held stack, a signed-in POST /api/trpc/documents.byId for document 18 answers title 'Edge Inference Cost Curves', category 'research', publishedAt '2026-03-12T12:00:00.000Z', shareToken 'share-e2e-long' and the device's shareUrl 'https://docs.holocrnlib.com/d/share-e2e-long', with cache-control 'private, no-store' (gate step 16). An absent id is NOT_FOUND and 'not-a-document-id' is 400 (step 17). No cookie and a forged cookie each answer '401 private, no-store' with no document text (step 18). The bff-011 lane reads '0 fail' (step 19). LIB11-003's page and EDGE11-001's live-zone case consume it (steps 24 and 60).

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **byid_lane_default_world** (cli): bff-003's private-stack boot (bff-003-documents-list.test.mjs:190-445), run-scoped: a lane-private Postgres 18 cluster (pgvector) on a random loopback port with a database named exactly holocron_nonprod, seeded by the REAL `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` (default world; the self-report must read documents=19 and document_assets=6 or the lane fails closed in beforeAll); the REAL origin (packages/platform/src/index.ts) under the lane web key `bff-011-lane-web-key-not-a-product-secret`, behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs) with a lane-local body-recording pass-through tap in front of it (BFF -> tap -> wire capture -> origin; bff-010-filters.test.mjs:547-600) that records each tools/call's name and arguments and answers nothing itself; wrangler's local platform (getPlatformProxy -> workerd + real sqlite D1 with the BetterAuth migrations); the operator created and signed in through the REAL mounted /api/auth routes; the REAL /api/trpc route module served over loopback HTTP by Bun.serve.
  - seed self-report `documents: 19`, `document_assets: 6`
  - document 18 `00000000-0000-4000-8000-b00000000012`: title `Edge Inference Cost Curves`, category `research`, research_type NULL, status `published`, is_public `true`, share_token `share-e2e-long`, published_at `2026-03-12T12:00:00.000Z`, date `2026-03-12`
  - document 12 `00000000-0000-4000-8000-b0000000000c`: title `Edge Inference Cost Curves`, category `ai-roi`, status `published`, is_public `true`, share_token `share-e2e-figures`, published_at NULL, date NULL
  - conversation `00000000-0000-4000-8000-0000000000e1` (a real uuid that is not a document)
  - no documents row with id `00000000-0000-4000-8000-b000000000ff`
  - a signed-in operator session cookie for `operator@holocron.local`
- **byid_lane_origin_faults** (cli): The same booted stack with the Worker binding changed per leg through proxy.env (bff-005-device-status.test.mjs:172-182 setOriginBaseUrl precedent) and restored in finally: (a) ORIGIN_BASE_URL on a loopback port the lane bound and then released, so nothing listens (the device process is unreachable; no network is cut); (b) ORIGIN_BASE_URL on a lane-local TCP listener that accepts and never answers (black hole); (c) ORIGIN_BASE_URL back on the real tap with the Worker's HOLO_KEY_WEB swapped to `bff-011-unknown-key-not-a-product-secret`, a bearer the real origin does not hold, so the real scoped-key middleware refuses it (the wire-level equivalent of an origin booted with a different key).
  - `19` seeded documents behind the real origin
  - a released loopback port `127.0.0.1:<allocated>` with no listener
  - a black-hole listener on `127.0.0.1:<allocated>`
  - the real origin holding `bff-011-lane-web-key-not-a-product-secret` while the Worker sends `bff-011-unknown-key-not-a-product-secret`
- **byid_lane_malformed_device** (cli): The same booted stack with ORIGIN_BASE_URL pointed, for the five fail-closed legs ONLY, at a lane-local MCP Streamable-HTTP responder (bff-010-filters.test.mjs:404-545 precedent) that completes a real initialize and answers tools/call get_document with one malformed shape per mode, derived from the real document 18 record the lane first read through the real device: `no-content` (structuredContent without content); `id-mismatch` (structuredContent whose documentId is document 12's while document 18 was asked for); `no-shareurl` (structuredContent without the shareUrl key: the pre-PLAT11-001 device shape); `text-only` (content one text item holding the record's JSON, no structuredContent); `double-null` (content two text items each `null`, no structuredContent). The real device cannot be made to emit these without editing platform code; every success, not-found and refusal leg in this lane runs against the real device.
  - the real document 18 record read through the real device before the swap
  - responder modes `no-content`, `id-mismatch`, `no-shareurl`, `text-only`, `double-null`
  - the tap restored after each mode

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A signed-in byId returns the stored document exactly

**GIVEN** byid_lane_default_world with a signed-in operator  
**WHEN** documents.byId is called over the real /api/trpc route for document 18 (00000000-0000-4000-8000-b00000000012) and document 12 (00000000-0000-4000-8000-b0000000000c), and each answer is compared with a psql read of the same row  
**THEN** both answer 200 with every field equal to Postgres (content byte for byte, dates as instants), shareUrl is the device's https://docs.holocrnlib.com/d/<token>, the key set is exactly the 13 documented keys, and the tap records exactly one tools/call get_document {documentId} per call

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-1 a signed-in byId returns the stored document exactly` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-1 a signed-in byId returns the stored document exactly"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP
- **negative control** — would fail if:
  - byId answers from a stub or a hardcoded record instead of the real get_document call, so the tap records 0 tools/call
  - a field is omitted or renamed by the mapper (category or publishedAt absent), or shareUrl is hardcoded from PUBLIC_DOCS_ORIGIN or the request host instead of passed through
  - content is trimmed or rewritten, so its md5 differs from Postgres
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_default_world` · actor: api_client
  - step: POST `/api/trpc/documents.byId` with body `{"id":"00000000-0000-4000-8000-b00000000012"}` and the session cookie
  - step: POST the same with body `{"id":"00000000-0000-4000-8000-b0000000000c"}`
  - step: read the tap's tools/call records for each call, and run psql `SELECT md5(content), length(content), title, category, research_type, share_token, is_public, status, published_at, date, created_at, updated_at FROM documents WHERE id = <id>` for each
  - must_observe: HTTP `200` for both calls
  - must_observe: document 18: `title` `'Edge Inference Cost Curves'`, `category` `'research'`, `researchType` `null`, `status` `'published'`, `isPublic` `true`, `shareToken` `'share-e2e-long'`, `shareUrl` `'https://docs.holocrnlib.com/d/share-e2e-long'`, `publishedAt` `'2026-03-12T12:00:00.000Z'`, `date` `'2026-03-12'`
  - must_observe: document 12: `category` `'ai-roi'`, `shareToken` `'share-e2e-figures'`, `shareUrl` `'https://docs.holocrnlib.com/d/share-e2e-figures'`, `publishedAt` `null`, `date` `null`
  - must_observe: for both, the md5 of `result.data.content` equals psql `md5(content)`, and `createdAt` and `updatedAt` equal psql as instants
  - must_observe: `result.data` keys are exactly the 13 documented keys: `id, title, content, category, researchType, status, isPublic, shareToken, shareUrl, date, publishedAt, createdAt, updatedAt`
  - must_observe: the tap records exactly `1` tools/call per byId call, named `get_document`, with arguments exactly `{"documentId": <the requested id>}`
  - must_not_observe: a `data_plane` or `source` key in `result.data`
  - must_not_observe: an empty `content` string, or a content length different from psql `length(content)`
  - must_not_observe: `0` tools/call recorded for a call (an answer that never reached the device)
  - must_not_observe: a `shareUrl` beginning `http://127.0.0.1`

</details>

### AC-2 — No valid session is refused 401 with zero device hops

**GIVEN** byid_lane_default_world  
**WHEN** documents.byId for document 12 is called with no cookie and with a forged better-auth.session_token, after a signed-in calibration call  
**THEN** both answer 401 UNAUTHORIZED with Cache-Control private, no-store, no word of the document, and a /mcp POST delta of 0, while the calibration call moved the count by at least 2

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-2 no valid session is refused 401 with zero device hops` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-2 no valid session is refused 401 with zero device hops"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP
- **negative control** — would fail if:
  - protectedProcedure is removed from byId, so an absent session reaches the device
  - the device is called before the session guard, so the /mcp POST count moves on a refused call
  - the refusal body carries document text, or the procedure is absent and the path answers 404 (the RED signature)
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_default_world` · actor: api_client
  - step: record the structural /mcp POST count, POST a signed-in byId for document 12, and record the count again (calibration)
  - step: POST `/api/trpc/documents.byId` with body `{"id":"00000000-0000-4000-8000-b0000000000c"}` and no cookie
  - step: POST the same with header `Cookie: better-auth.session_token=forged.not-a-session`
  - step: record the /mcp POST count after both refused calls
  - must_observe: the calibration call moved the /mcp POST count by at least `2`
  - must_observe: both refused calls answer HTTP `401` with `error.data.code` `'UNAUTHORIZED'` and `error.data.path` `'documents.byId'`
  - must_observe: both carry `cache-control` exactly `private, no-store`
  - must_not_observe: any /mcp POST during the two refused calls (a delta above `0`)
  - must_not_observe: `Edge Inference Cost Curves`, `E2E Markdown Reading Fixture` or `Native document fidelity` in either raw body
  - must_not_observe: a `404` or `NOT_FOUND` answer (the pre-sprint signature: no such procedure)

</details>

### AC-3 — Malformed input is refused 400 before any device hop

**GIVEN** byid_lane_default_world with a signed-in operator  
**WHEN** documents.byId is called with 7 malformed inputs: 'not-a-uuid', 'not-a-document-id', '', '../../api/documents', 'documents_abc', a valid id with an extra key, and an empty object  
**THEN** each answers 400 BAD_REQUEST with Cache-Control private, no-store and no Zod detail in the body, and the /mcp POST count does not move across all 7, after a calibration call moved it

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-3 malformed input is refused 400 before any device hop` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-3 malformed input is refused 400 before any device hop"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP
- **negative control** — would fail if:
  - the input schema is absent or not strict (a z.string() id, or an extra key stripped), so a malformed or legacy id reaches the device
  - Zod runs after the device hop, so the /mcp POST count moves
  - the errorFormatter is removed, so a zodError payload leaks into the body
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_default_world` · actor: api_client
  - step: calibrate the /mcp POST count with one signed-in byId for document 12
  - step: POST `/api/trpc/documents.byId` with each body in turn: `{"id":"not-a-uuid"}`, `{"id":"not-a-document-id"}`, `{"id":""}`, `{"id":"../../api/documents"}`, `{"id":"documents_abc"}`, `{"id":"00000000-0000-4000-8000-b0000000000c","extra":1}`, `{}`
  - step: record the /mcp POST count after the seventh call
  - must_observe: the calibration call moved the /mcp POST count by at least `2`
  - must_observe: each of the `7` inputs answers HTTP `400` with `error.data.code` `'BAD_REQUEST'`
  - must_observe: each of the `7` answers carries `cache-control` exactly `private, no-store`
  - must_not_observe: any /mcp POST across the 7 refused calls (a delta above `0`)
  - must_not_observe: a `zodError` or `issues` key in any error body
  - must_not_observe: a `200` for the extra-key input (a stripped, non-strict schema)

</details>

### AC-4 — Only the device's exact bare null becomes NOT_FOUND

**GIVEN** byid_lane_default_world with a signed-in operator  
**WHEN** documents.byId is called for 00000000-0000-4000-8000-b000000000ff (a well-formed id no row carries) and for 00000000-0000-4000-8000-0000000000e1 (a real conversation id, not a document)  
**THEN** each answers 404 NOT_FOUND with the message 'This document is not in your archive' after exactly one get_document, the error body has exactly the formatter's keys, and it holds no id, title or body fragment

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-4 only the device bare null becomes NOT_FOUND` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-4 only the device bare null becomes NOT_FOUND"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP
- **negative control** — would fail if:
  - the procedure is absent, so the path answers NOT_FOUND with `No procedure found on path` (the RED signature the message literal separates)
  - the device null is returned as a 200 null or an empty document instead of NOT_FOUND
  - NOT_FOUND is thrown before the device is asked, so the tap records 0 tools/call
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_default_world` · actor: api_client
  - step: POST `/api/trpc/documents.byId` with body `{"id":"00000000-0000-4000-8000-b000000000ff"}` and the session cookie
  - step: POST the same with body `{"id":"00000000-0000-4000-8000-0000000000e1"}`
  - step: read the tap's tools/call records for each call
  - must_observe: both answer HTTP `404` with `error.data.code` `'NOT_FOUND'`, `error.data.httpStatus` `404`, `error.data.path` `'documents.byId'` and `error.message` exactly `'This document is not in your archive'`
  - must_observe: each error body's keys are exactly `message`, `code`, `data`, and `data`'s keys are exactly `code`, `httpStatus`, `path`
  - must_observe: the tap records exactly `1` tools/call `get_document` per request
  - must_not_observe: `No procedure found` in either message (the unregistered-procedure signature)
  - must_not_observe: a `200` whose data is `null` or an empty document
  - must_not_observe: the requested id, `Edge Inference Cost Curves` or a `stack` key in either raw body

</details>

### AC-5 — Device transport failures keep the sprint-08 taxonomy

**GIVEN** byid_lane_origin_faults with a signed-in operator  
**WHEN** documents.byId for document 12 is called with the Worker pointed at a released port, then at a black-hole listener, then at the real origin with a web key it does not hold, then with everything restored  
**THEN** the answers are 503 SERVICE_UNAVAILABLE, 408 TIMEOUT within 9000 to 12000 ms, and 502 BAD_GATEWAY, none of them NOT_FOUND or UNAUTHORIZED, and the restored call answers 200

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; Worker bindings repointed per leg (bff-005 precedent) |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; Worker bindings repointed per leg (bff-005 precedent)
- **negative control** — would fail if:
  - the classifier is removed and every failure collapses to NOT_FOUND or an empty 200
  - a device-side 401 is forwarded as the operator's 401 UNAUTHORIZED
  - the 10 s budget is absent, so the black-hole leg hangs past 12000 ms
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_origin_faults` · actor: api_client
  - step: point the Worker's ORIGIN_BASE_URL at the released loopback port and POST a signed-in byId for document 12
  - step: point it at the black-hole listener, POST the same, and time the call
  - step: restore the tap, swap the Worker's HOLO_KEY_WEB to `bff-011-unknown-key-not-a-product-secret`, and POST the same
  - step: restore the key and POST the same again
  - must_observe: released port: HTTP `503`, `error.data.code` `'SERVICE_UNAVAILABLE'`, `error.message` `'The device is not answering'`
  - must_observe: black hole: HTTP `408`, `error.data.code` `'TIMEOUT'`, `error.message` `'The device took too long to answer'`, elapsed between `9000` and `12000` ms
  - must_observe: unknown key: HTTP `502`, `error.data.code` `'BAD_GATEWAY'`, `error.message` `'The device refused this connection'`, after the /mcp wire count moved by at least `1`
  - must_observe: restored: HTTP `200` with `result.data.title` `'Edge Inference Cost Curves'`
  - must_not_observe: `NOT_FOUND` or `UNAUTHORIZED` in any of the three failure answers
  - must_not_observe: a `200` with an empty `content` during any failure leg
  - must_not_observe: an elapsed time above `12000` ms on the black-hole leg

</details>

### AC-6 — Malformed device answers fail closed as BAD_GATEWAY

**GIVEN** byid_lane_malformed_device with a signed-in operator  
**WHEN** documents.byId for document 18 is called once per responder mode: no-content, id-mismatch, no-shareurl, text-only and double-null  
**THEN** each of the five answers 502 BAD_GATEWAY with the message 'The device sent a response we could not read', and a byId after restoring the real device answers 200

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; a lane-local malformed-answer MCP responder for the five fail-closed legs only (bff-010 precedent) |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; a lane-local malformed-answer MCP responder for the five fail-closed legs only (bff-010 precedent)
- **negative control** — would fail if:
  - the mapper is a passthrough that omits the required-field and id checks
  - any structuredContent-less answer is treated as not-found (a static rule instead of the exact single bare null)
  - an absent key is defaulted to null instead of refused
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_malformed_device` · actor: api_client
  - step: read document 18 once through the real device (HTTP `200`) to derive the responder's records
  - step: for each mode `no-content`, `id-mismatch`, `no-shareurl`, `text-only`, `double-null`: point ORIGIN_BASE_URL at the responder, POST a signed-in byId for document 18, then restore the tap
  - step: POST a signed-in byId for document 18 against the real device
  - must_observe: each of the `5` modes answers HTTP `502` with `error.data.code` `'BAD_GATEWAY'` and `error.message` exactly `'The device sent a response we could not read'`
  - must_observe: the responder records exactly `1` tools/call `get_document` per mode
  - must_observe: the final call answers HTTP `200` with `result.data.shareToken` `'share-e2e-long'`
  - must_not_observe: `NOT_FOUND` for the `text-only` or `double-null` mode (only the exact single bare null is not-found)
  - must_not_observe: a `200` whose `shareUrl` is `null` for the `no-shareurl` mode (an absent key defaulted)
  - must_not_observe: a `200` carrying `id` `'00000000-0000-4000-8000-b0000000000c'` for a document 18 request
  - must_not_observe: an empty `content` string returned for the `no-content` mode

</details>

### AC-7 — Every tRPC response is private, no-store

**GIVEN** byid_lane_default_world with a signed-in operator (and the released port of byid_lane_origin_faults for the one 5xx leg)  
**WHEN** ten requests cover the handler's success, refusal, not-found, unregistered-path, list, probe, GET, batch-stream and device-failure paths  
**THEN** every one of the ten responses carries exactly one Cache-Control value, 'private, no-store', and documents.list still answers its 19 rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` |
| Test function | `LIB11-001 AC-7 every tRPC response is private no-store` |
| Tier | `integration` |
| Verification service | real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-7 every tRPC response is private no-store"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP
- **negative control** — would fail if:
  - responseMeta is absent, so responses carry no cache-control (the RED signature)
  - the header is set only on success responses or only on byId
  - the value is appended twice or hardcoded per procedure, reading `private, no-store, private, no-store`
- **evidence**: api_response (capture required: True)
- **case 1** — start `byid_lane_default_world` · actor: api_client
  - step: signed in: POST byId `00000000-0000-4000-8000-b0000000000c`
  - step: signed in: GET `/api/trpc/documents.byId?input=%7B%22id%22%3A%2200000000-0000-4000-8000-b0000000000c%22%7D`
  - step: signed in: POST byId `not-a-uuid`
  - step: no cookie: POST byId `00000000-0000-4000-8000-b0000000000c`
  - step: signed in: POST byId `00000000-0000-4000-8000-b000000000ff`
  - step: signed in: POST `/api/trpc/documents.nope` with body `{}`
  - step: signed in: POST `/api/trpc/documents.list` with body `{}`
  - step: signed in: POST `/api/trpc/device.status` with body `{}`
  - step: signed in: GET `/api/trpc/documents.list,device.status?batch=1&input=%7B%220%22%3A%7B%7D%2C%221%22%3A%7B%7D%7D` with header `trpc-accept: application/jsonl`, reading the stream to its end
  - step: signed in, ORIGIN_BASE_URL on the released port: POST byId `00000000-0000-4000-8000-b0000000000c`, then restore
  - must_observe: statuses `200, 200, 400, 401, 404, 404, 200, 200, 200, 503` in that order
  - must_observe: every one of the `10` responses has `cache-control` exactly `private, no-store`
  - must_observe: `documents.list` returns `19` rows
  - must_not_observe: a response with no cache-control header (the pre-sprint signature)
  - must_not_observe: `public`, `max-age` or `s-maxage` in any cache-control value
  - must_not_observe: a duplicated value such as `private, no-store, private, no-store`

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | Document 18's byId answer equals the psql row in all 13 fields, including md5(content), category 'research' and publishedAt '2026-03-12T12:00:00.000Z'. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-1 a signed-in byId returns the stored document exactly"` |
| TC-2 | Each byId call produces exactly one tools/call named get_document whose arguments are exactly {documentId: <id>}. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-1 a signed-in byId returns the stored document exactly"` |
| TC-3 | result.data carries no data_plane or source key, and shareUrl equals the device's 'https://docs.holocrnlib.com/d/<token>'. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-1 a signed-in byId returns the stored document exactly"` |
| TC-4 | A no-cookie and a forged-cookie byId each answer 401 UNAUTHORIZED with a /mcp POST delta of 0, after a signed-in calibration delta of at least 2. | AC-2 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-2 no valid session is refused 401 with zero device hops"` |
| TC-5 | The 7 malformed inputs each answer 400 BAD_REQUEST with a /mcp POST delta of 0 and no zodError key. | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-3 malformed input is refused 400 before any device hop"` |
| TC-6 | An absent uuid and a conversation uuid each answer 404 NOT_FOUND with the message 'This document is not in your archive' after exactly one get_document. | AC-4 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-4 only the device bare null becomes NOT_FOUND"` |
| TC-7 | A released port answers 503, a black hole answers 408 within 9000-12000 ms, an unknown web key answers 502, and none of the three is NOT_FOUND or UNAUTHORIZED. | AC-5 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy"` |
| TC-8 | The 5 malformed device shapes each answer 502 BAD_GATEWAY 'The device sent a response we could not read'. | AC-6 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY"` |
| TC-9 | All 10 responses in the matrix carry cache-control exactly 'private, no-store'. | AC-7 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t "LIB11-001 AC-7 every tRPC response is private no-store"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :steps 8, 15-19, 24, 60 — the held-stack curls and the lane run this task makes pass, and the page and zone steps that consume it
- `.tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/expansion/mcp-planner.json` :LIB11-007 boundary_contracts and AC-5 — callDeviceTool's contract: returns the raw CallToolResult, never parses structuredContent, isError to BAD_GATEWAY
- `packages/web/server/trpc/routers/documents.ts` :1-79 — the router byId joins; list and search stay untouched
- `packages/web/server/device/mcp.ts` :126-202, 204-245, 266-299 — the failure taxonomy and deviceError; the strict row mapper and the separate-checks fail-closed parse to mirror
- `packages/web/server/trpc/trpc.ts` :13-44 — the errorFormatter's exact client shape {message, code, data{code, httpStatus, path}} and protectedProcedure
- `packages/web/app/api/trpc/[trpc]/route.ts` :1-32 — the fetch-adapter mount that gains responseMeta; allowMethodOverride admits POST queries and GET stays native
- `node_modules/@trpc/server/src/unstable-core-do-not-import/http/resolveResponse.ts` :110-135, 226-231, 740-775 — responseMeta headers are appended on every built response, caught errors included; HEAD returns a bodyless 204 first
- `packages/platform/src/mcp/executor.ts` :1672-1695 — get_document's two return-null paths and the record shape (read-only for this task)
- `packages/platform/src/mcp/gateway.ts` :45-52 — structuredContent only for record results, so a missing document is text 'null' with no structuredContent
- `.spec/prds/web-client/10-technical-requirements/04-api-design.md` :53-67 — the documents.byId request and response contract
- `.spec/prds/web-client/10-technical-requirements/08-technical-risks.md` :280-284 — risk 31: hand-written allowlist over an opaque record plus a real-device contract test (AC-1)
- `packages/web/lib/public-reader/unfurl.ts` :28-52 — the published-instant cascade that needs `date`, the declared addition to the PRD shape
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :40-185, 190-445 — [PRIMARY PATTERN] the private-stack boot, getPlatformProxy env, Bun.plugin shims, the route module over Bun.serve, real sign-in
- `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` :187-240, 404-600 — structural /mcp POST counting, setOriginBaseUrl, the malformed-answer responder and the body-recording tap
- `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` :546-600, 732-780 — the black-hole budget leg and the released-port leg

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/server/trpc/routers/documents.ts (MODIFY — add byId)`
- `packages/web/server/device/mcp.ts (MODIFY — fetchDocumentById on callDeviceTool + the DocumentRecord type)`
- `packages/web/app/api/trpc/[trpc]/route.ts (MODIFY — responseMeta returning Cache-Control: private, no-store for every response)`
- `packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs (NEW)`
- `.tmp/LIB11-001/** (NEW)`

**WRITE-PROHIBITED:**

- documents.list/search behavior
- packages/web/server/trpc/trpc.ts
- packages/web/server/trpc/context.ts
- packages/web/lib/**
- packages/web/app/(app)/**
- packages/platform/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-AUTH-03, CAP-BFF-05
- provides:
  - documents.byId({id}) → {id, title, content, category, researchType, status, isPublic, shareToken, shareUrl, date, publishedAt, createdAt, updatedAt}
  - Cache-Control: private, no-store on every /api/trpc response
  - fetchDocumentById(id) and the DocumentRecord type in server/device/mcp.ts
  - packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs: the seven-AC private-stack lane (gate step 19)
- consumes:
  - LIB11-007 callDeviceTool
  - PLAT11-001 get_document payload
  - protectedProcedure (SHELL07-006)

**Boundary contracts:**

- z.object({ id: z.uuid() }).strict() runs before the hop: malformed, empty, traversal-shaped, legacy or extra-key input is BAD_REQUEST with 0 /mcp POSTs
- NOT_FOUND only for the exact device-null shape (no structuredContent, isError falsy, content exactly [{type:'text',text:'null'}]); a documentId mismatch, a missing required field or any other structuredContent-less answer is BAD_GATEWAY
- a device that refuses the web key (401/403, an Access redirect) is BAD_GATEWAY, never UNAUTHORIZED: a 401 on /api/trpc only ever means the operator's own session
- shareUrl passes through from the device verbatim; data_plane and source never leave the BFF; content is never trimmed or rewritten
- the seven nullable keys (category, researchType, shareToken, shareUrl, date, publishedAt, updatedAt) must be PRESENT on the device record as a string or null; an absent key is the pre-PLAT11-001 device shape and answers BAD_GATEWAY, never a fabricated null (risk 31; the deploy order PLAT11-003 before EDGE11-001 makes this safe)
- the answer's key set is exactly the 13 documented keys; the NOT_FOUND message is the calm literal 'This document is not in your archive' and echoes no id, title or body
- Cache-Control is exactly one value, `private, no-store`, on every response the /api/trpc handler builds for GET and POST, errors and batch streams included; tRPC answers HEAD with a bodyless 204 before responseMeta runs (resolveResponse.ts:226-231), which carries no document data and is left as is

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .spec/prds/web-client/10-technical-requirements/04-api-design.md
- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md

**Interaction notes:**

- Wave B. Starts after LIB11-007 (callDeviceTool, same mcp.ts) and PLAT11-001 (the widened get_document record) are merged; it adds nothing to the hop itself. LIB11-003 calls byId server-side from /library/[documentId] and maps NOT_FOUND to notFound() and TIMEOUT/SERVICE_UNAVAILABLE/BAD_GATEWAY to the asleep state, so these codes are its contract. EDGE11-001's reading-column-boundary case asserts on the live zone that a cookie-less POST documents.byId answers 401 private, no-store (step 60). Gate step 14 (LIB11-007) re-runs the list and search lanes on the merged tree. The lane needs no fleet (get_document and list only). It writes evidence under LIB11_001_EVIDENCE_DIR=.tmp/LIB11-001/cycle-N and stops its children by process group. RED: on main after wave A merges, with only the lane file added, all seven tests fail: byId answers 404 `No procedure found on path "documents.byId"` before any session check, and no response carries cache-control. Save that output under .tmp/LIB11-001/red/. Latent edge, flagged and not fixed: a row whose title or content is NULL answers BAD_GATEWAY (no seeded row has one).

**Pattern:** fetchDocumentById(id): `const result = await callDeviceTool('get_document', { documentId: id })`; if result has no structuredContent, return null only when result.content is exactly one item {type:'text', text:'null'}, else throw deviceError({kind:'bad_response'}); otherwise parse the record with separate checks like parseDeviceList, one deviceError per miss. The router: `byId: protectedProcedure.input(z.object({ id: z.uuid() }).strict()).query(async ({ input }) => { const doc = await fetchDocumentById(input.id); if (!doc) throw new TRPCError({ code: 'NOT_FOUND', message: 'This document is not in your archive' }); return doc; })`. The mount: `responseMeta: () => ({ headers: new Headers([['cache-control', 'private, no-store']]) })`.

**Pattern source:** `packages/web/server/device/mcp.ts:214-245, 278-299; packages/web/server/trpc/routers/documents.ts:47-62; node_modules/@trpc/server/src/unstable-core-do-not-import/http/resolveResponse.ts:110-135`

**Anti-pattern:** A second connect/callTool/close block; treating any missing structuredContent as not-found; resolving a 200 null instead of throwing NOT_FOUND; forwarding a device 401 as UNAUTHORIZED; building shareUrl from PUBLIC_DOCS_ORIGIN or the request host; defaulting an absent key to null; `.passthrough()` output that leaks data_plane or source; adding wordCount or readingTime to the BFF (they are computed at render); setting the cache header per procedure or only on success; asserting tool arguments through the wire capture, which never sees bodies.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **LIB11-001 lane, full run (gate step 19)**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` — exit 0; `7 pass`, `0 fail`; evidence under .tmp/LIB11-001/green/
- **RED evidence**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs` — run on main after wave A merges, with only the lane file added: all 7 fail, each on `No procedure found on path "documents.byId"` (404) or a missing cache-control header; output saved under .tmp/LIB11-001/red/
- **Held-stack BFF curls**: `SPRINT.md gate steps 15, 16, 17 and 18, verbatim, against the stack held by steps 1-4` — each step's Expected, byte for byte
- **One transport construction**: `cd /Users/justinrich/Projects/holocron && grep -c 'new StreamableHTTPClientTransport(' packages/web/server/device/mcp.ts` — `1`
- **Web typecheck**: `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run typecheck` — exit 0
- **Web lint**: `cd /Users/justinrich/Projects/holocron/packages/web && BIOME_DAEMON_DISABLED=true ../../node_modules/.bin/biome check server/trpc/routers/documents.ts server/device/mcp.ts 'app/api/trpc/[trpc]/route.ts' e2e/sprint-11/bff-011-documents-byid.test.mjs` — exit 0
- **Web boundaries**: `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run fallow:boundaries` — exit 0
- **Scope**: `cd /Users/justinrich/Projects/holocron && git diff --name-only main...HEAD` — only the write_allowed paths
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: trpc-planner · implementer: trpc-implementer · reviewer: trpc-reviewer
- rationale: The tRPC BFF router and the /api/trpc mount are the trpc suite's (SHELL07-008, LIB09-003, LIB10-004); the device hop it rides is LIB11-007's.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: PLAT11-001, LIB11-007 · blocks: LIB11-003, EDGE11-001

## CODING STANDARDS

- AGENTS.md
- packages/web/AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md

## NOTES

- human_test_hook: document-opens-from-real-device-data

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "byid_lane_default_world": {
   "description": "bff-003's private-stack boot (bff-003-documents-list.test.mjs:190-445), run-scoped: a lane-private Postgres 18 cluster (pgvector) on a random loopback port with a database named exactly holocron_nonprod, seeded by the REAL `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` (default world; the self-report must read documents=19 and document_assets=6 or the lane fails closed in beforeAll); the REAL origin (packages/platform/src/index.ts) under the lane web key `bff-011-lane-web-key-not-a-product-secret`, behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs) with a lane-local body-recording pass-through tap in front of it (BFF -> tap -> wire capture -> origin; bff-010-filters.test.mjs:547-600) that records each tools/call's name and arguments and answers nothing itself; wrangler's local platform (getPlatformProxy -> workerd + real sqlite D1 with the BetterAuth migrations); the operator created and signed in through the REAL mounted /api/auth routes; the REAL /api/trpc route module served over loopback HTTP by Bun.serve.",
   "seed_method": "cli",
   "records": [
    "seed self-report `documents: 19`, `document_assets: 6`",
    "document 18 `00000000-0000-4000-8000-b00000000012`: title `Edge Inference Cost Curves`, category `research`, research_type NULL, status `published`, is_public `true`, share_token `share-e2e-long`, published_at `2026-03-12T12:00:00.000Z`, date `2026-03-12`",
    "document 12 `00000000-0000-4000-8000-b0000000000c`: title `Edge Inference Cost Curves`, category `ai-roi`, status `published`, is_public `true`, share_token `share-e2e-figures`, published_at NULL, date NULL",
    "conversation `00000000-0000-4000-8000-0000000000e1` (a real uuid that is not a document)",
    "no documents row with id `00000000-0000-4000-8000-b000000000ff`",
    "a signed-in operator session cookie for `operator@holocron.local`"
   ]
  },
  "byid_lane_origin_faults": {
   "description": "The same booted stack with the Worker binding changed per leg through proxy.env (bff-005-device-status.test.mjs:172-182 setOriginBaseUrl precedent) and restored in finally: (a) ORIGIN_BASE_URL on a loopback port the lane bound and then released, so nothing listens (the device process is unreachable; no network is cut); (b) ORIGIN_BASE_URL on a lane-local TCP listener that accepts and never answers (black hole); (c) ORIGIN_BASE_URL back on the real tap with the Worker's HOLO_KEY_WEB swapped to `bff-011-unknown-key-not-a-product-secret`, a bearer the real origin does not hold, so the real scoped-key middleware refuses it (the wire-level equivalent of an origin booted with a different key).",
   "seed_method": "cli",
   "records": [
    "`19` seeded documents behind the real origin",
    "a released loopback port `127.0.0.1:<allocated>` with no listener",
    "a black-hole listener on `127.0.0.1:<allocated>`",
    "the real origin holding `bff-011-lane-web-key-not-a-product-secret` while the Worker sends `bff-011-unknown-key-not-a-product-secret`"
   ]
  },
  "byid_lane_malformed_device": {
   "description": "The same booted stack with ORIGIN_BASE_URL pointed, for the five fail-closed legs ONLY, at a lane-local MCP Streamable-HTTP responder (bff-010-filters.test.mjs:404-545 precedent) that completes a real initialize and answers tools/call get_document with one malformed shape per mode, derived from the real document 18 record the lane first read through the real device: `no-content` (structuredContent without content); `id-mismatch` (structuredContent whose documentId is document 12's while document 18 was asked for); `no-shareurl` (structuredContent without the shareUrl key: the pre-PLAT11-001 device shape); `text-only` (content one text item holding the record's JSON, no structuredContent); `double-null` (content two text items each `null`, no structuredContent). The real device cannot be made to emit these without editing platform code; every success, not-found and refusal leg in this lane runs against the real device.",
   "seed_method": "cli",
   "records": [
    "the real document 18 record read through the real device before the swap",
    "responder modes `no-content`, `id-mismatch`, `no-shareurl`, `text-only`, `double-null`",
    "the tap restored after each mode"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_default_world with a signed-in operator WHEN documents.byId is called over the real /api/trpc route for document 18 (00000000-0000-4000-8000-b00000000012) and document 12 (00000000-0000-4000-8000-b0000000000c), and each answer is compared with a psql read of the same row THEN both answer 200 with every field equal to Postgres (content byte for byte, dates as instants), shareUrl is the device's https://docs.holocrnlib.com/d/<token>, the key set is exactly the 13 documented keys, and the tap records exactly one tools/call get_document {documentId} per call",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-1 a signed-in byId returns the stored document exactly",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-1 a signed-in byId returns the stored document exactly\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "byId answers from a stub or a hardcoded record instead of the real get_document call, so the tap records 0 tools/call",
      "a field is omitted or renamed by the mapper (category or publishedAt absent), or shareUrl is hardcoded from PUBLIC_DOCS_ORIGIN or the request host instead of passed through",
      "content is trimmed or rewritten, so its md5 differs from Postgres"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST `/api/trpc/documents.byId` with body `{\"id\":\"00000000-0000-4000-8000-b00000000012\"}` and the session cookie",
        "POST the same with body `{\"id\":\"00000000-0000-4000-8000-b0000000000c\"}`",
        "read the tap's tools/call records for each call, and run psql `SELECT md5(content), length(content), title, category, research_type, share_token, is_public, status, published_at, date, created_at, updated_at FROM documents WHERE id = <id>` for each"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP `200` for both calls",
        "document 18: `title` `'Edge Inference Cost Curves'`, `category` `'research'`, `researchType` `null`, `status` `'published'`, `isPublic` `true`, `shareToken` `'share-e2e-long'`, `shareUrl` `'https://docs.holocrnlib.com/d/share-e2e-long'`, `publishedAt` `'2026-03-12T12:00:00.000Z'`, `date` `'2026-03-12'`",
        "document 12: `category` `'ai-roi'`, `shareToken` `'share-e2e-figures'`, `shareUrl` `'https://docs.holocrnlib.com/d/share-e2e-figures'`, `publishedAt` `null`, `date` `null`",
        "for both, the md5 of `result.data.content` equals psql `md5(content)`, and `createdAt` and `updatedAt` equal psql as instants",
        "`result.data` keys are exactly the 13 documented keys: `id, title, content, category, researchType, status, isPublic, shareToken, shareUrl, date, publishedAt, createdAt, updatedAt`",
        "the tap records exactly `1` tools/call per byId call, named `get_document`, with arguments exactly `{\"documentId\": <the requested id>}`"
       ],
       "must_not_observe": [
        "a `data_plane` or `source` key in `result.data`",
        "an empty `content` string, or a content length different from psql `length(content)`",
        "`0` tools/call recorded for a call (an answer that never reached the device)",
        "a `shareUrl` beginning `http://127.0.0.1`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_default_world WHEN documents.byId for document 12 is called with no cookie and with a forged better-auth.session_token, after a signed-in calibration call THEN both answer 401 UNAUTHORIZED with Cache-Control private, no-store, no word of the document, and a /mcp POST delta of 0, while the calibration call moved the count by at least 2",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-2 no valid session is refused 401 with zero device hops",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-2 no valid session is refused 401 with zero device hops\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "protectedProcedure is removed from byId, so an absent session reaches the device",
      "the device is called before the session guard, so the /mcp POST count moves on a refused call",
      "the refusal body carries document text, or the procedure is absent and the path answers 404 (the RED signature)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "record the structural /mcp POST count, POST a signed-in byId for document 12, and record the count again (calibration)",
        "POST `/api/trpc/documents.byId` with body `{\"id\":\"00000000-0000-4000-8000-b0000000000c\"}` and no cookie",
        "POST the same with header `Cookie: better-auth.session_token=forged.not-a-session`",
        "record the /mcp POST count after both refused calls"
       ]
      },
      "end_state": {
       "must_observe": [
        "the calibration call moved the /mcp POST count by at least `2`",
        "both refused calls answer HTTP `401` with `error.data.code` `'UNAUTHORIZED'` and `error.data.path` `'documents.byId'`",
        "both carry `cache-control` exactly `private, no-store`"
       ],
       "must_not_observe": [
        "any /mcp POST during the two refused calls (a delta above `0`)",
        "`Edge Inference Cost Curves`, `E2E Markdown Reading Fixture` or `Native document fidelity` in either raw body",
        "a `404` or `NOT_FOUND` answer (the pre-sprint signature: no such procedure)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_default_world with a signed-in operator WHEN documents.byId is called with 7 malformed inputs: 'not-a-uuid', 'not-a-document-id', '', '../../api/documents', 'documents_abc', a valid id with an extra key, and an empty object THEN each answers 400 BAD_REQUEST with Cache-Control private, no-store and no Zod detail in the body, and the /mcp POST count does not move across all 7, after a calibration call moved it",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-3 malformed input is refused 400 before any device hop",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-3 malformed input is refused 400 before any device hop\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the input schema is absent or not strict (a z.string() id, or an extra key stripped), so a malformed or legacy id reaches the device",
      "Zod runs after the device hop, so the /mcp POST count moves",
      "the errorFormatter is removed, so a zodError payload leaks into the body"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "calibrate the /mcp POST count with one signed-in byId for document 12",
        "POST `/api/trpc/documents.byId` with each body in turn: `{\"id\":\"not-a-uuid\"}`, `{\"id\":\"not-a-document-id\"}`, `{\"id\":\"\"}`, `{\"id\":\"../../api/documents\"}`, `{\"id\":\"documents_abc\"}`, `{\"id\":\"00000000-0000-4000-8000-b0000000000c\",\"extra\":1}`, `{}`",
        "record the /mcp POST count after the seventh call"
       ]
      },
      "end_state": {
       "must_observe": [
        "the calibration call moved the /mcp POST count by at least `2`",
        "each of the `7` inputs answers HTTP `400` with `error.data.code` `'BAD_REQUEST'`",
        "each of the `7` answers carries `cache-control` exactly `private, no-store`"
       ],
       "must_not_observe": [
        "any /mcp POST across the 7 refused calls (a delta above `0`)",
        "a `zodError` or `issues` key in any error body",
        "a `200` for the extra-key input (a stripped, non-strict schema)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_default_world with a signed-in operator WHEN documents.byId is called for 00000000-0000-4000-8000-b000000000ff (a well-formed id no row carries) and for 00000000-0000-4000-8000-0000000000e1 (a real conversation id, not a document) THEN each answers 404 NOT_FOUND with the message 'This document is not in your archive' after exactly one get_document, the error body has exactly the formatter's keys, and it holds no id, title or body fragment",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-4 only the device bare null becomes NOT_FOUND",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-4 only the device bare null becomes NOT_FOUND\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the procedure is absent, so the path answers NOT_FOUND with `No procedure found on path` (the RED signature the message literal separates)",
      "the device null is returned as a 200 null or an empty document instead of NOT_FOUND",
      "NOT_FOUND is thrown before the device is asked, so the tap records 0 tools/call"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST `/api/trpc/documents.byId` with body `{\"id\":\"00000000-0000-4000-8000-b000000000ff\"}` and the session cookie",
        "POST the same with body `{\"id\":\"00000000-0000-4000-8000-0000000000e1\"}`",
        "read the tap's tools/call records for each call"
       ]
      },
      "end_state": {
       "must_observe": [
        "both answer HTTP `404` with `error.data.code` `'NOT_FOUND'`, `error.data.httpStatus` `404`, `error.data.path` `'documents.byId'` and `error.message` exactly `'This document is not in your archive'`",
        "each error body's keys are exactly `message`, `code`, `data`, and `data`'s keys are exactly `code`, `httpStatus`, `path`",
        "the tap records exactly `1` tools/call `get_document` per request"
       ],
       "must_not_observe": [
        "`No procedure found` in either message (the unregistered-procedure signature)",
        "a `200` whose data is `null` or an empty document",
        "the requested id, `Edge Inference Cost Curves` or a `stack` key in either raw body"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_origin_faults with a signed-in operator WHEN documents.byId for document 12 is called with the Worker pointed at a released port, then at a black-hole listener, then at the real origin with a web key it does not hold, then with everything restored THEN the answers are 503 SERVICE_UNAVAILABLE, 408 TIMEOUT within 9000 to 12000 ms, and 502 BAD_GATEWAY, none of them NOT_FOUND or UNAUTHORIZED, and the restored call answers 200",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; Worker bindings repointed per leg (bff-005 precedent)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; Worker bindings repointed per leg (bff-005 precedent)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the classifier is removed and every failure collapses to NOT_FOUND or an empty 200",
      "a device-side 401 is forwarded as the operator's 401 UNAUTHORIZED",
      "the 10 s budget is absent, so the black-hole leg hangs past 12000 ms"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_origin_faults",
      "action": {
       "actor": "api_client",
       "steps": [
        "point the Worker's ORIGIN_BASE_URL at the released loopback port and POST a signed-in byId for document 12",
        "point it at the black-hole listener, POST the same, and time the call",
        "restore the tap, swap the Worker's HOLO_KEY_WEB to `bff-011-unknown-key-not-a-product-secret`, and POST the same",
        "restore the key and POST the same again"
       ]
      },
      "end_state": {
       "must_observe": [
        "released port: HTTP `503`, `error.data.code` `'SERVICE_UNAVAILABLE'`, `error.message` `'The device is not answering'`",
        "black hole: HTTP `408`, `error.data.code` `'TIMEOUT'`, `error.message` `'The device took too long to answer'`, elapsed between `9000` and `12000` ms",
        "unknown key: HTTP `502`, `error.data.code` `'BAD_GATEWAY'`, `error.message` `'The device refused this connection'`, after the /mcp wire count moved by at least `1`",
        "restored: HTTP `200` with `result.data.title` `'Edge Inference Cost Curves'`"
       ],
       "must_not_observe": [
        "`NOT_FOUND` or `UNAUTHORIZED` in any of the three failure answers",
        "a `200` with an empty `content` during any failure leg",
        "an elapsed time above `12000` ms on the black-hole leg"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-6",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_malformed_device with a signed-in operator WHEN documents.byId for document 18 is called once per responder mode: no-content, id-mismatch, no-shareurl, text-only and double-null THEN each of the five answers 502 BAD_GATEWAY with the message 'The device sent a response we could not read', and a byId after restoring the real device answers 200",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; a lane-local malformed-answer MCP responder for the five fail-closed legs only (bff-010 precedent)",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP; a lane-local malformed-answer MCP responder for the five fail-closed legs only (bff-010 precedent)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the mapper is a passthrough that omits the required-field and id checks",
      "any structuredContent-less answer is treated as not-found (a static rule instead of the exact single bare null)",
      "an absent key is defaulted to null instead of refused"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_malformed_device",
      "action": {
       "actor": "api_client",
       "steps": [
        "read document 18 once through the real device (HTTP `200`) to derive the responder's records",
        "for each mode `no-content`, `id-mismatch`, `no-shareurl`, `text-only`, `double-null`: point ORIGIN_BASE_URL at the responder, POST a signed-in byId for document 18, then restore the tap",
        "POST a signed-in byId for document 18 against the real device"
       ]
      },
      "end_state": {
       "must_observe": [
        "each of the `5` modes answers HTTP `502` with `error.data.code` `'BAD_GATEWAY'` and `error.message` exactly `'The device sent a response we could not read'`",
        "the responder records exactly `1` tools/call `get_document` per mode",
        "the final call answers HTTP `200` with `result.data.shareToken` `'share-e2e-long'`"
       ],
       "must_not_observe": [
        "`NOT_FOUND` for the `text-only` or `double-null` mode (only the exact single bare null is not-found)",
        "a `200` whose `shareUrl` is `null` for the `no-shareurl` mode (an absent key defaulted)",
        "a `200` carrying `id` `'00000000-0000-4000-8000-b0000000000c'` for a document 18 request",
        "an empty `content` string returned for the `no-content` mode"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-7",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN byid_lane_default_world with a signed-in operator (and the released port of byid_lane_origin_faults for the one 5xx leg) WHEN ten requests cover the handler's success, refusal, not-found, unregistered-path, list, probe, GET, batch-stream and device-failure paths THEN every one of the ten responses carries exactly one Cache-Control value, 'private, no-store', and documents.list still answers its 19 rows",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs",
   "test_function": "LIB11-001 AC-7 every tRPC response is private no-store",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-7 every tRPC response is private no-store\"",
   "test_tier": "integration",
   "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin on a lane-private Postgres 18 holocron_nonprod seeded by the real seed CLI, behind the real wire capture and a body-recording tap; workerd D1 with a real BetterAuth sign-in; the real /api/trpc route over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "responseMeta is absent, so responses carry no cache-control (the RED signature)",
      "the header is set only on success responses or only on byId",
      "the value is appended twice or hardcoded per procedure, reading `private, no-store, private, no-store`"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "byid_lane_default_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "signed in: POST byId `00000000-0000-4000-8000-b0000000000c`",
        "signed in: GET `/api/trpc/documents.byId?input=%7B%22id%22%3A%2200000000-0000-4000-8000-b0000000000c%22%7D`",
        "signed in: POST byId `not-a-uuid`",
        "no cookie: POST byId `00000000-0000-4000-8000-b0000000000c`",
        "signed in: POST byId `00000000-0000-4000-8000-b000000000ff`",
        "signed in: POST `/api/trpc/documents.nope` with body `{}`",
        "signed in: POST `/api/trpc/documents.list` with body `{}`",
        "signed in: POST `/api/trpc/device.status` with body `{}`",
        "signed in: GET `/api/trpc/documents.list,device.status?batch=1&input=%7B%220%22%3A%7B%7D%2C%221%22%3A%7B%7D%7D` with header `trpc-accept: application/jsonl`, reading the stream to its end",
        "signed in, ORIGIN_BASE_URL on the released port: POST byId `00000000-0000-4000-8000-b0000000000c`, then restore"
       ]
      },
      "end_state": {
       "must_observe": [
        "statuses `200, 200, 400, 401, 404, 404, 200, 200, 200, 503` in that order",
        "every one of the `10` responses has `cache-control` exactly `private, no-store`",
        "`documents.list` returns `19` rows"
       ],
       "must_not_observe": [
        "a response with no cache-control header (the pre-sprint signature)",
        "`public`, `max-age` or `s-maxage` in any cache-control value",
        "a duplicated value such as `private, no-store, private, no-store`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Document 18's byId answer equals the psql row in all 13 fields, including md5(content), category 'research' and publishedAt '2026-03-12T12:00:00.000Z'.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-1 a signed-in byId returns the stored document exactly\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Each byId call produces exactly one tools/call named get_document whose arguments are exactly {documentId: <id>}.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-1 a signed-in byId returns the stored document exactly\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "result.data carries no data_plane or source key, and shareUrl equals the device's 'https://docs.holocrnlib.com/d/<token>'.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-1 a signed-in byId returns the stored document exactly\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A no-cookie and a forged-cookie byId each answer 401 UNAUTHORIZED with a /mcp POST delta of 0, after a signed-in calibration delta of at least 2.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-2 no valid session is refused 401 with zero device hops\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The 7 malformed inputs each answer 400 BAD_REQUEST with a /mcp POST delta of 0 and no zodError key.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-3 malformed input is refused 400 before any device hop\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "An absent uuid and a conversation uuid each answer 404 NOT_FOUND with the message 'This document is not in your archive' after exactly one get_document.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-4 only the device bare null becomes NOT_FOUND\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "A released port answers 503, a black hole answers 408 within 9000-12000 ms, an unknown web key answers 502, and none of the three is NOT_FOUND or UNAUTHORIZED.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-5 device transport failures keep the sprint-08 taxonomy\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "The 5 malformed device shapes each answer 502 BAD_GATEWAY 'The device sent a response we could not read'.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-6 malformed device answers fail closed as BAD_GATEWAY\"",
   "maps_to_ac": "AC-6"
  },
  {
   "id": "TC-9",
   "type": "test_criterion",
   "description": "All 10 responses in the matrix carry cache-control exactly 'private, no-store'.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs -t \"LIB11-001 AC-7 every tRPC response is private no-store\"",
   "maps_to_ac": "AC-7"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-001",
  "commit_sha": "c4dd2a3515556bf54ee6c5ae187756b16da37af4",
  "done": "documents.byId landed as a protectedProcedure with a strict uuid input in packages/web/server/trpc/routers/documents.ts:67-79, backed by fetchDocumentById and the DocumentRecord type (13 documented keys) in packages/web/server/device/mcp.ts:399-521, which map only the device's exact bare null (no structuredContent, isError falsy, content [{type:'text',text:'null'}]) to null and fail every other structuredContent-less shape closed as BAD_GATEWAY through separate identity/required-field/nullable-key checks; the /api/trpc mount in packages/web/app/api/trpc/[trpc]/route.ts:28-32 gained responseMeta stamping exactly one Cache-Control: private, no-store on every response; the seven-AC bff-011 lane packages/web/e2e/sprint-11/bff-011-documents-byid.test.mjs proves it all against the real private stack (RED 0 pass / 7 fail on the predicted signature, GREEN 7 pass / 0 fail, evidence committed under .tmp/LIB11-001/cycle-1), with bff-003 (3 pass) and bff-010 (6 pass) re-run as sibling regressions.",
  "deviations": [
    "The byId input uses z.string().uuid() rather than the task's literal z.uuid() (packages/web/server/trpc/routers/documents.ts:68) because packages/web resolves zod 3.25.76 where the v4 top-level z.uuid() factory does not exist; the strict-uuid contract is identical and AC-3's seven malformed inputs prove the same refuse behavior."
  ],
  "concerns": [
    "The NOT_FOUND gate matches the SDK-parsed content array exactly (packages/web/server/device/mcp.ts:489-503), so any gateway change in how it serializes a null result (packages/platform/src/mcp/gateway.ts:48-52) silently turns every absent document into BAD_GATEWAY — the lane's real-device not-found leg is the tripwire.",
    "parseDeviceRecord requires all seven nullable keys present, so an origin built before PLAT11-001 behind an updated Worker answers 502 on every byId until the origin deploys — the task's PLAT11-003-before-EDGE11-001 deploy ordering is load-bearing, not optional.",
    "The black-hole leg's 9000-12000 ms window is timed against the real 10 s AbortSignal budget (packages/web/server/device/mcp.ts DEVICE_TIMEOUT_MS); a heavily loaded host could push the wall time past the ceiling and flake AC-5.",
    "The flagged latent edge stands: a row with NULL title or content answers BAD_GATEWAY because a JSON null fails the required-string typeof checks (packages/web/server/device/mcp.ts:462-471); no seeded row has one, and the task says to leave it."
  ],
  "findings": [
    "psql renders an explicit `is_public::text` cast as 'true'/'false', not the 't'/'f' of the bool display form — the lane's first GREEN run failed on exactly this and the oracle now accepts both.",
    "PLAT11-001's committed evidence (.tmp/PLAT11-001/green/ac-2-reading-fields.json) pins the live HTTP get_document record keys exactly (documentId, title, content, status, isPublic, shareToken, date, createdAt, category, researchType, publishedAt, updatedAt, shareUrl, data_plane, source) and confirmed date serializes as the bare '2026-03-12' over HTTP — it is the canonical wire-shape reference for any downstream consumer.",
    "responseMeta returning a fresh Headers instance is appended once per built response by resolveResponse (node_modules/@trpc/server/src/unstable-core-do-not-import/http/resolveResponse.ts:118-123), which is why the batch-stream and error responses each carry exactly one cache-control value with no duplication.",
    "A fleet-free bff-003-style private stack boots and runs the full seven-AC lane in roughly 15-20 s, so per-AC iteration is far cheaper than the lane's 600-900 s beforeAll deadlines suggest.",
    "The subagent git guard pattern-matches 'merge' and blocks even read-only `git merge-base --is-ancestor`, so dependency-ancestry checks inside a task worktree must be done by reading the files instead."
  ],
  "scope_impact": [],
  "feedback": [
    "The task's Pattern section writes `z.uuid()` without noting the workspace's split zod majors (web 3.25.76 vs root/platform 4.4.3); future task files should name the validation contract ('strict uuid') or the v3-compatible spelling to avoid the trap.",
    "The seven per-AC verify commands each reboot the entire private stack; a single full-lane verify plus the seven -t filters is redundant evidence — one full-lane verify would serve most gates at a seventh of the cost.",
    "Everything else in the file held byte-for-byte against the real device — fixture ids, message literals, fault-leg specs, and the 13-key answer shape — no other corrections needed."
  ]
}
```
