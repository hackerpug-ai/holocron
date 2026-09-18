# LIB11-002 — Authed asset route /library/[documentId]/assets/[id]: the handler is the session boundary (createContext first; 401 for an absent, forged, proxy-bypassed or revoked session with zero device requests), then streams the device's bytes for any archive document, private and no-store, with nosniff and a sandbox CSP

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: B
> AGENT: planner=betterauth-planner | implementer=nextjs-implementer | reviewer=betterauth-reviewer
> POINTS: 5 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 3510d9b3f12bf8d042fb69924e344f796a5cdff8
> PROPOSED-BY: betterauth-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=betterauth-planner | implementer=nextjs-implementer | reviewer=betterauth-reviewer

## BACKGROUND

(1) SESSION FIRST through createContext (server/trpc/context.ts:45-54, getSession in try/catch → null). (2) Do not lean on the proxy: a cookie-less request with `x-holocron-inner-render: 1` reaches the handler (observed today: it answers 404 13707 for lack of a route), and route handlers never pass the (app) layout's belt. (3) Both ids match the lowercase uuid grammar after the session check and before any device hop; a malformed or traversal-shaped id is 404 with 0 device requests. (4) fetchDocumentAsset GETs `${getOriginBaseUrl()}/api/documents/<documentId>/assets/<id>` with getDeviceMcpHeaders(), redirect 'manual', AbortSignal.timeout(10_000); it is REST and lives outside mcp.ts. (5) COST, and why there is no cache: better-auth 1.7.4 refuses a forged token at its HMAC with 0 D1 reads; a valid request inside the 300 s session_data window costs 0 D1 reads; after it, one findSession per request (3 per view of document 12), cheap for one operator; any memo would stretch CAP-AUTH-04. LANE lib11-002-operator-asset-route.test.mjs on the bff-003 private-stack boot with the origin wire capture: AC-1 signed in, document 12's three assets 200 with sha256 = content_hash, exactly the four contract headers, no Set-Cookie; AC-2 a forged token, a cookie-less request with the inner-render header and a token replayed after sign-out (primed by the same token-only replay answering 200 before sign-out) each 401 with a 0-byte private, no-store body and 0 origin requests; AC-3 the chart under document 1 → 404 after one origin request; malformed and `..%2F..%2Fmcp` ids → 404 with 0 origin requests; a forged token with a malformed id → 401; AC-4 origin stopped → 502 no-store; origin re-booted with a different HOLO_KEY_WEB → 502, never 401; AC-5 document 7, unshared through the real unshare_document in the lane's own cluster, still 200 for its three figures while /d/share-e2e-legacy/assets/<id> → 404. Flag for security-reviewer (not fixed here): the public /d/<token>/assets route serves the same stored mime types without nosniff. Proof: gate steps 15, 20-23, 32, 53-55 and 60.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: Make `const { session } = await createContext(request)` the handler's first act and answer a bodyless 401 with Cache-Control: private, no-store when it is null, before params are read and before any device request.
- NEVER: Never redirect, never cache (no module-level session memo, no caches.default, no Cloudflare-CDN-Cache-Control, no public or max-age Cache-Control), and never report a device refusal, a missing binding or an outage as the operator's 401.
- NEVER: Never boot or seed against the shared 5432 cluster or the held gate database: the lane creates its own run-scoped Postgres 18 cluster and stops every child by process group.
- STRICTLY: Every response carries Cache-Control: private, no-store; a 200 streams the device body untouched with the device Content-Type plus X-Content-Type-Options: nosniff and Content-Security-Policy: sandbox, and no response sets a cookie.

## SPECIFICATION

**Objective:** Serve an archive document's figure bytes to the signed-in operator at /library/<documentId>/assets/<fileObjectId>, for shared and unshared documents alike, with the route itself as the session boundary, so the reading column's assetBase is an authed path that no invalid session and no shared cache can use.

**Success state:** In a private-stack lane over the real route module, real BetterAuth on D1, the real origin behind the wire capture and the real seed: a signed-in operator gets document 12's 3 figures and unshared document 7's 3 figures with Postgres-equal bytes and exactly the four contract headers; an absent, bypassed, forged or revoked session gets a bodyless 401 with 0 device requests; ids outside the device grammar get a 404 with 0 device requests; and an unreachable, unconfigured or key-refusing device gets a 502, never a 401. On the held Worker, with the real proxy.ts in the path, gate steps 20-22 print the same answers.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **lane_world_signed_in** (cli): the lane's own private stack on the bff-003 boot shape: a run-scoped Postgres 18 cluster on a random loopback port with a database named holocron_nonprod, seeded by the real CLI `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with HOLO_BLOB_ROOT=<lane dir>/holocron-blobs; the real origin (packages/platform/src/index.ts) on the same database and blob root with lane HOLO_KEY_WEB and HOLO_KEY_MCP values, fronted by the real wire capture; getPlatformProxy workerd-local D1 with 0001_auth_tables.sql applied and lane vars BETTER_AUTH_SECRET, BETTER_AUTH_URL=https://docs.holocrnlib.com, AUTH_ALLOW_BOOTSTRAP=1, HOLO_KEY_WEB, ORIGIN_BASE_URL=<wire capture> and placeholder CF_ACCESS_CLIENT_ID/CF_ACCESS_CLIENT_SECRET (the local origin has no Access front); the operator created through the real POST /api/auth/sign-up/email and signed in through the real POST /api/auth/sign-in/email
  - seed report `documents: 19`, `document_assets: 6`
  - document 12 (00000000-0000-4000-8000-b0000000000c) attaches 3 file_objects: chart 00000000-0000-77cf-a990-297acca9f8ce (image/png, 69344 bytes, content_hash 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6), figure-a 00000000-0000-78ef-ac20-a38380222349 (73622 bytes, 2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa), figure-b 00000000-0000-737e-9d49-1dffb4c2ef28 (16474 bytes, ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47)
  - document 7 (00000000-0000-4000-8000-b00000000007, share-e2e-legacy, public) attaches the same 3 file_objects; document 1 (00000000-0000-4000-8000-b00000000001) attaches 0
  - the sign-in's Set-Cookie carries `__Secure-better-auth.session_token` and `__Secure-better-auth.session_data` (https BETTER_AUTH_URL); the lane records the minted session-token cookie name
  - the wire capture log holds `0` lines naming `/api/documents/` before the first asset request
- **revoked_session** (public_api): lane_world_signed_in plus a SECOND real sign-in through POST /api/auth/sign-in/email; the lane keeps ONLY its session-token cookie (no session_data snapshot), proves it answers 200 for the chart, then signs it out through the real POST /api/auth/sign-out
  - the token-only cookie answered `200` for the chart before sign-out
  - POST /api/auth/sign-out answered `200` (its D1 session row is deleted)
  - the first sign-in's cookies are untouched
- **bindings_swapped** (cli): lane_world_signed_in with one lane binding changed on proxy.env per leg and restored in a finally block: ORIGIN_BASE_URL pointed at a loopback port that was bound then released (connect refused for real, bff-005 precedent); HOLO_KEY_WEB replaced by a wrong lane value the running origin does not hold; HOLO_KEY_WEB deleted
  - the origin process and its database are unchanged; only the Worker-side binding differs
  - after each leg the original ORIGIN_BASE_URL and HOLO_KEY_WEB are restored
- **doc7_unshared** (public_api): lane_world_signed_in after document 7 is unshared through the real platform API: `node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id 00000000-0000-4000-8000-b00000000007 --token share-e2e-legacy` with VERIFY_ORIGIN_URL=<lane origin> and HOLO_KEY_MCP=<lane mcp key>
  - the driver prints `tools/call unshare_document via POST /mcp -> {"documentId":"00000000-0000-4000-8000-b00000000007","isPublic":false}`
  - psql: document 7 `is_public = f`, `share_token IS NULL`; document_assets still `6` rows

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A signed-in request streams the document's real figure bytes with exactly the four contract headers and no cookie

**GIVEN** the lane world, with the operator signed in through the real sign-in endpoint (both session cookies held)  
**WHEN** the operator's cookies GET /library/00000000-0000-4000-8000-b0000000000c/assets/<fileObjectId> for each of document 12's 3 document_assets files through the mounted route module  
**THEN** each answers 200 image/png whose sha256 equals file_objects.content_hash, with Cache-Control exactly private, no-store, X-Content-Type-Options nosniff and Content-Security-Policy sandbox, no Set-Cookie, no Cloudflare-CDN-Cache-Control and no x-holocron-cache, and the wire capture records exactly 3 /api/documents/ requests

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` |
| Test function | `LIB11-002 AC-1` |
| Tier | `integration` |
| Verification service | the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json` |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`
- **negative control** — would fail if:
  - the route is absent or a stub, so the answer is the sprint-start 404 instead of the figure bytes
  - the handler buffers, rewrites or hardcodes the body, so a sha256 differs from file_objects.content_hash
  - the device's Cache-Control or the public 60 s pair is forwarded instead of private, no-store
  - nosniff or the sandbox CSP is omitted
- **evidence**: api_response (capture required: True)
- **case 1** — start `lane_world_signed_in` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce, /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-78ef-ac20-a38380222349 and /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-737e-9d49-1dffb4c2ef28 with the signed-in cookie header
  - step: for each response read the status, content-type, cache-control, x-content-type-options, content-security-policy, set-cookie, cloudflare-cdn-cache-control and x-holocron-cache headers and the sha256 of the body
  - step: count the wire-capture lines whose path starts with /api/documents/
  - must_observe: `3` responses with status `200` and `content-type: image/png`
  - must_observe: the chart hashes to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`, figure-a to `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa` and figure-b to `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47`
  - must_observe: `cache-control: private, no-store`, `x-content-type-options: nosniff` and `content-security-policy: sandbox` on all `3`
  - must_observe: exactly `3` new wire-capture lines whose path starts with `/api/documents/00000000-0000-4000-8000-b0000000000c/assets/`
  - must_not_observe: a `404` or `307` (the sprint-start signature: no route, so the request falls through)
  - must_not_observe: an empty or 0-byte body
  - must_not_observe: any `set-cookie`, `cloudflare-cdn-cache-control` or `x-holocron-cache` header
  - must_not_observe: `public` or `max-age` in cache-control, or the device's own bare `no-store` forwarded

</details>

### AC-2 — Every request without a valid session is a bodyless 401 that never reaches the device

**GIVEN** the lane world, with a calibration request under the signed-in cookies registering exactly 1 wire line, and a second real sign-in whose token-only cookie answered 200 before a real sign-out  
**WHEN** the chart at /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce is requested with no cookie, with no cookie and `x-holocron-inner-render: 1`, with a forged session token under the minted cookie name, with the forged token and id `not-a-uuid`, and with the signed-out token  
**THEN** every one answers 401 with a 0-byte body, Cache-Control private, no-store and no Location header, and the wire capture gains 0 /api/documents/ lines across all of them

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` |
| Test function | `LIB11-002 AC-2` |
| Tier | `integration` |
| Verification service | the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json` |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`
- **negative control** — would fail if:
  - the handler relies on proxy.ts or the (app) layout, so a cookie-less or inner-render request is served when that guard is absent
  - the handler checks cookie presence instead of resolving the session, so a forged token is served
  - a module-level session memo or caches.default keeps honouring a token whose D1 session row was deleted
  - the handler redirects to /sign-in, handing the <img> an HTML page
  - the id is checked before the session, so an unauthenticated caller learns the grammar outcome (404 instead of 401)
- **evidence**: api_response (capture required: True)
- **case 1** — start `lane_world_signed_in` · actor: api_client
  - step: calibrate: GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with the signed-in cookies and count 1 new /api/documents/ wire line
  - step: GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with no cookie; again with header `x-holocron-inner-render: 1` and no cookie
  - step: GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with `<minted session-token cookie name>=forged.not-a-session`
  - step: GET /library/00000000-0000-4000-8000-b0000000000c/assets/not-a-uuid with the same forged cookie
  - must_observe: exactly `1` wire line from the calibration request
  - must_observe: `401` with a `0`-byte body and `cache-control: private, no-store` for the no-cookie, inner-render and forged requests
  - must_observe: `401` (not `404`) for the forged token with id `not-a-uuid`: the session is checked before the id
  - must_not_observe: a `302`, a `307` or any `location` header (a redirect handed to an <img>)
  - must_not_observe: a `200` or any image byte
  - must_not_observe: any new `/api/documents/` wire line after the calibration line (0 device requests expected)
  - must_not_observe: a `500`
- **case 2** — start `revoked_session` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with ONLY the second sign-in's session-token cookie, after its real sign-out
  - must_observe: the same token-only cookie answered `200` before sign-out (the calibration held)
  - must_observe: after sign-out it answers `401` with `cache-control: private, no-store` and a `0`-byte body
  - must_not_observe: a `200` after sign-out (a memo or a cache still honouring a deleted session)
  - must_not_observe: no calibration `200` before sign-out (the 401 would then prove nothing)

</details>

### AC-3 — Ids are checked against the device grammar, and the device's own 404 decides membership

**GIVEN** the lane world, with the operator signed in  
**WHEN** the operator requests the chart under document 1 (/library/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce), then document 12 with ids `not-a-uuid`, `..%2F..%2Fmcp` and `00000000-0000-77CF-A990-297ACCA9F8CE` (upper case)  
**THEN** document 1 answers 404 after exactly 1 /api/documents/ wire line; the three malformed ids answer 404 with 0 wire lines; all four 404s are bodyless and private, no-store

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` |
| Test function | `LIB11-002 AC-3` |
| Tier | `integration` |
| Verification service | the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json` |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`
- **negative control** — would fail if:
  - the grammar check is omitted, so a traversal-shaped id is concatenated into the device URL carrying the web key
  - the handler serves any file object id under any document id, so the chart under document 1 answers 200
  - the device's 404 body is forwarded instead of a bodyless 404
- **evidence**: api_response (capture required: True)
- **case 1** — start `lane_world_signed_in` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce with the signed-in cookies and count the new wire lines
  - step: GET /library/00000000-0000-4000-8000-b0000000000c/assets/not-a-uuid, /library/00000000-0000-4000-8000-b0000000000c/assets/..%2F..%2Fmcp and /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77CF-A990-297ACCA9F8CE with the signed-in cookies and count the new wire lines
  - must_observe: `404` for the chart under document 1 after exactly `1` wire line for `/api/documents/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce`
  - must_observe: `404` for `not-a-uuid`, `..%2F..%2Fmcp` and the upper-case id, with `0` new wire lines
  - must_observe: `cache-control: private, no-store` and a `0`-byte body on all `4` 404s
  - must_not_observe: a `200` with the chart bytes under document 1 (membership not enforced)
  - must_not_observe: any `/api/documents/` wire line for a malformed id (0 expected: a device URL built from an unchecked id)
  - must_not_observe: a `500`
  - must_not_observe: the device's JSON body `document asset not found` passed through

</details>

### AC-4 — An unreachable, unconfigured or key-refusing device is a 502, never the operator's 401

**GIVEN** the lane world, with the operator signed in and one Worker binding swapped per leg and restored after  
**WHEN** the chart at /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce is requested with ORIGIN_BASE_URL pointed at a closed loopback port, then with HOLO_KEY_WEB set to a wrong lane value, then with HOLO_KEY_WEB unset, then with the bindings restored  
**THEN** the closed port answers 502; the wrong key answers 502 after exactly 1 wire line (the real origin refused it with 401); the unset key answers 502 with 0 wire lines; each is bodyless and private, no-store; restored, the chart answers 200 again

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` |
| Test function | `LIB11-002 AC-4` |
| Tier | `integration` |
| Verification service | the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json` |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`
- **negative control** — would fail if:
  - the device's 401 is passed through as the route's 401, so the operator is told his own session failed
  - a missing HOLO_KEY_WEB still sends a keyless request instead of failing closed
  - failures are mapped to 404, so an outage reads as a missing figure
  - redirect: 'manual' or the AbortSignal timeout is removed, so a CF Access login page is followed or a stalled origin hangs the image
- **evidence**: api_response (capture required: True)
- **case 1** — start `bindings_swapped` · actor: api_client
  - step: with ORIGIN_BASE_URL at the closed port, GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with the signed-in cookies
  - step: with HOLO_KEY_WEB set to a wrong lane value, repeat the request and count the new wire lines
  - step: with HOLO_KEY_WEB deleted, repeat the request and count the new wire lines
  - step: restore both bindings and repeat the request
  - must_observe: `502` with `cache-control: private, no-store` and a `0`-byte body for the closed port
  - must_observe: `502` after exactly `1` wire line when the origin refuses the wrong key
  - must_observe: `502` with `0` wire lines when HOLO_KEY_WEB is unset
  - must_observe: `200` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6` once the bindings are restored
  - must_not_observe: a `401` for any of the three failures (a device refusal reported as the operator's session)
  - must_not_observe: a `404` for any of the three (an outage dressed as a missing figure)
  - must_not_observe: an empty `200`
  - must_not_observe: a request still pending after the 10 s timeout

</details>

### AC-5 — An unshared document's figures still reach the operator while the stranger's asset path is closed

**GIVEN** the lane world, with document 7 unshared through the real revoke driver against the lane origin  
**WHEN** the operator requests document 7's 3 figures at /library/00000000-0000-4000-8000-b00000000007/assets/<fileObjectId>, and the mounted public route module is asked for /d/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce with no cookie  
**THEN** the operator gets 3 answers of 200 with Postgres-equal hashes, and the public route answers 404

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` |
| Test function | `LIB11-002 AC-5` |
| Tier | `integration` |
| Verification service | the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json` |
| Surface policy | `None` |
| Verify | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`
- **negative control** — would fail if:
  - the operator route calls the public /article/<token> path instead of the document-id route, so unsharing removes the operator's figures
  - the operator assetBase is the public /d/<token>/assets, so private documents render text-only
  - the unshare is a no-op, so the public 404 never happens and the contrast proves nothing
- **evidence**: api_response (capture required: True)
- **case 1** — start `doc7_unshared` · actor: api_client
  - step: GET /library/00000000-0000-4000-8000-b00000000007/assets/00000000-0000-77cf-a990-297acca9f8ce, /library/00000000-0000-4000-8000-b00000000007/assets/00000000-0000-78ef-ac20-a38380222349 and /library/00000000-0000-4000-8000-b00000000007/assets/00000000-0000-737e-9d49-1dffb4c2ef28 with the signed-in cookies
  - step: GET /d/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce through the mounted app/(public)/d/[token]/assets/[id]/route.ts with no cookie
  - must_observe: `3` responses `200` for document 7 after unshare, the chart hashing to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`
  - must_observe: psql shows document 7 with `is_public = f` and `share_token IS NULL`
  - must_observe: the public route answers `404` for `/d/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce`
  - must_not_observe: a `404` or `502` for document 7's figures on the operator route (a route that borrowed the share boundary)
  - must_not_observe: an empty or 0-byte body
  - must_not_observe: a `200` on the public route after unshare

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | Document 12's 3 figures answer 200 image/png with sha256 equal to file_objects.content_hash and exactly Cache-Control private, no-store, X-Content-Type-Options nosniff and Content-Security-Policy sandbox, with no Set-Cookie. | AC-1 | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-1"` |
| TC-2 | No cookie, the inner-render header without a cookie, a forged token under the minted cookie name, and a signed-out token each answer 401 with a 0-byte private, no-store body, no Location header and 0 /api/documents/ wire lines. | AC-2 | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-2"` |
| TC-3 | A forged token with id not-a-uuid answers 401, not 404. | AC-2 | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-2"` |
| TC-4 | The chart under document 1 answers 404 after exactly 1 device request; not-a-uuid, ..%2F..%2Fmcp and the upper-case id answer 404 with 0 device requests. | AC-3 | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-3"` |
| TC-5 | A closed origin port, a wrong HOLO_KEY_WEB and an unset HOLO_KEY_WEB each answer 502 private, no-store and never 401, and the restored bindings answer 200. | AC-4 | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-4"` |
| TC-6 | After unshare_document, document 7's 3 figures answer 200 on the operator route while /d/share-e2e-legacy/assets/<chart> answers 404. | AC-5 | `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t "LIB11-002 AC-5"` |

## READING LIST (canonical pattern first)

- `packages/web/app/(public)/d/[token]/assets/[id]/route.ts` :1-85 — [PRIMARY PATTERN] the public twin: route-owned headers, streamed body, bodyless failure responses; this route differs by session-first, private no-store, nosniff and CSP sandbox
- `packages/web/lib/public-reader/origin.ts` :25-43, 194-247 — ORIGIN_ASSET_ID_RE to reuse (never re-declare) and fetchPublicAsset: grammar gate before any URL, redirect 'manual', AbortSignal.timeout, 404 vs any other status, body.cancel on failure; fetchDocumentAsset mirrors it
- `packages/web/server/trpc/context.ts` :45-54 — createContext: getSession inside try/catch, any throw -> session null; the only resolver the handler may use
- `packages/web/lib/env.server.ts` :59-98 — getOriginBaseUrl and getDeviceMcpHeaders (with LIB11-007 it also carries the CF Access pair); a null from either is a 502 with no fetch
- `packages/web/proxy.ts` :212-256 — why the handler cannot trust the proxy: presence-only getSessionCookie, and the operator gate skipped whenever x-holocron-inner-render: 1 (:218, :240)
- `packages/web/app/(app)/layout.tsx` :61-86 — the session belt pages get and route handlers do not
- `node_modules/better-auth/dist/api/routes/session.mjs` :32-165 — the cost model: HMAC check first (:40-47, 0 D1 reads for a forged token), the 300 s session_data path (:55-151), findSession (:153) after it; server-side calls discard the refreshed Set-Cookie
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :1-440 — the private-stack boot to copy: PG18 cluster, real seed with HOLO_BLOB_ROOT, wire capture, origin, getPlatformProxy, Bun.plugin shims for cloudflare:workers and server-only, loopback adapter, real sign-up and sign-in
- `packages/web/e2e/sprint-07/auth-revocation.test.mjs` :100-130, 195-260 — the minted cookie-name capture and the token-only replay calibrated before a real sign-out
- `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` :205-220, 500-515 — the closed-port origin swap (bound then released) for a real refused connection
- `packages/web/scripts/revoke-e2e-shared-document.mjs` :1-40 — the real unshare driver for AC-5 (VERIFY_ORIGIN_URL, HOLO_KEY_MCP, --document-id, --token)

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/app/(app)/library/[documentId]/assets/[id]/route.ts (NEW)`
- `packages/web/server/device/assets.ts (NEW — fetchDocumentAsset)`
- `packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs (NEW)`
- `.tmp/LIB11-002/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/proxy.ts
- packages/web/server/trpc/**
- packages/web/server/device/mcp.ts
- packages/web/lib/auth.ts
- packages/web/lib/env.server.ts
- packages/web/lib/public-reader/**
- packages/web/app/(public)/**
- packages/platform/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-AUTH-03, CAP-AUTH-04
- provides:
  - GET /library/<documentId>/assets/<fileObjectId> → 200 streamed bytes | 401 (no valid session) | 404 (malformed id, or asset not on this document) | 502 (device unreachable, or the device refused the Worker's key); every response Cache-Control: private, no-store
  - operator assetBase /library/<documentId>/assets
  - fetchDocumentAsset(documentId, id) in server/device/assets.ts: the REST twin of fetchPublicAsset, outside mcp.ts
- consumes:
  - PLAT11-002 device route
  - createContext (server/trpc/context.ts)
  - getOriginBaseUrl + getDeviceMcpHeaders (lib/env.server.ts; with LIB11-007 it carries the Access pair)
  - ORIGIN_ASSET_ID_RE (lib/public-reader/origin.ts:32)

**Boundary contracts:**

- session FIRST: `const { session } = await createContext(request)`; null → 401, empty body, Cache-Control: private, no-store, before params are read and with 0 device requests; never a raw getAuth().api.getSession (an unguarded throw is a 500) and never a second resolver
- 401, never a redirect: an <img> fetches this URL, and a 302 would hand the image decoder the sign-in page
- nothing relies on the proxy: its gate is presence-only and `x-holocron-inner-render: 1` skips it (proxy.ts:218, :240)
- no module-level session memo, no caches.default, no Cloudflare-CDN-Cache-Control: a revoked session is refused on the next request that carries no valid snapshot (CAP-AUTH-04's 300 s bound)
- device 404 → 404; device 401/403, a 3xx (redirect 'manual'), a timeout or a refused connection → 502 no-store, never the operator's 401
- 200 streams the device body untouched with its Content-Type plus X-Content-Type-Options: nosniff and Content-Security-Policy: sandbox; the origin's Cache-Control is discarded; zero Set-Cookie
- both ids are checked against ORIGIN_ASSET_ID_RE (lib/public-reader/origin.ts:32, the same lowercase canonical grammar the device checks) after the session check and before any device request; a malformed, traversal-shaped or upper-case id is a bodyless 404 with 0 device requests
- every non-200 answer (401, 404, 502) is bodyless, carries Cache-Control: private, no-store, and carries no Location header
- a missing ORIGIN_BASE_URL or HOLO_KEY_WEB binding is a bodyless 502 with 0 device requests: fail closed, never a keyless fetch
- authorization is 'any valid session reads any archive document': correct only while sign-up stays closed and the archive has one owner (CAP-AUTH-01); a second account would need per-user scoping at the device, not here

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/expansion/mastra-planner.json (PLAT11-002's device route contract)
- .spec/prds/web-client/10-technical-requirements/10-routing.md
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md

**Interaction notes:**

- ROUTE: app/(app)/library/[documentId]/assets/[id]/route.ts exports GET(request, { params }). Order: (1) createContext(request); null -> 401. (2) await params. (3) fetchDocumentAsset(documentId, id) in server/device/assets.ts (import "server-only"), which grammar-gates both ids with ORIGIN_ASSET_ID_RE and returns {ok:false, reason:'invalid-id'} without building a URL; takes getOriginBaseUrl() and getDeviceMcpHeaders() (either null -> reason 'unavailable' with no fetch); GETs `${base}/api/documents/${encodeURIComponent(documentId)}/assets/${encodeURIComponent(id)}` with redirect 'manual' and AbortSignal.timeout(10_000); device 404 -> 'not-found' (body cancelled); any other non-200 or a throw -> 'unavailable' (body cancelled); 200 -> {ok:true, body, contentType}. (4) invalid-id and not-found -> bodyless 404; unavailable -> bodyless 502; ok -> new Response(body, 200) with the four contract headers. Every response carries Cache-Control: private, no-store. The device contract (PLAT11-002): 200 bytes with the stored mime type and no-store, 404 JSON {error:'not_found'} for any miss, 401 without a key, 403 for a key outside the scope. CONSUMERS: LIB11-003 passes assetBase `/library/${documentId}/assets` into DocumentBody; resolveAssetSrc joins bare file ids onto it (lib/document-body/resolve-asset-src.ts:13-16). LIB11-004's flow-1 record at gate step 32 hashes these responses with the context's own cookies. EDGE11-001's reading-column-boundary case proves the 401 legs on the live zone without a credential (step 60), which works only because the session check comes first. LANE: the route module is mounted in-process behind the bff-003 loopback adapter, so proxy.ts is NOT in the path: that is CAP-AUTH-03's 'guard absent' condition, and the lane's cookie-less legs prove the handler alone refuses. The proxy-in-path legs (the real 302, the real inner-render bypass, the real App Router params) are gate steps 20-22 on the held Worker. The adapter extracts documentId and id from /library/<documentId>/assets/<id> with decodeURIComponent and passes params as a Promise, as the App Router does, and also mounts app/(public)/d/[token]/assets/[id]/route.ts and app/api/auth/[...all]/route.ts. Cookie names in the lane are __Secure- prefixed (https BETTER_AUTH_URL); the forged leg reuses the name the real sign-in minted (auth-revocation.test.mjs precedent), while the held-stack gate steps use the unprefixed local names. Each test self-calibrates its wire counts with one valid request before asserting a zero, so any `-t` filter runs alone. AC-4 swaps proxy.env bindings inside try/finally. Evidence JSON lands under .tmp/LIB11-002/cycle-<n>/{red,green}/. REGRESSION owned by the sprint gate: step 48 re-runs sprint-07's auth-gate and edge07 public-cache flows (the matcher and the /d/ cache boundary are unchanged). LATENT EDGE, flagged not fixed: the public /d/<token>/assets route serves the same stored mime types without nosniff (security-reviewer).

**Pattern:** Session first through the one fail-closed resolver, then a grammar-gated, redirect-manual, time-boxed REST hop through a server-only fetch module that mirrors fetchPublicAsset, then a streamed body with route-owned headers.

**Pattern source:** `packages/web/app/(public)/d/[token]/assets/[id]/route.ts:26-85; packages/web/lib/public-reader/origin.ts:194-247; packages/web/server/trpc/context.ts:45-54`

**Anti-pattern:** Trusting proxy.ts or the (app) layout for authentication; a raw getAuth().api.getSession outside the fail-closed wrapper; a redirect to /sign-in from an image route; any session memo or caches.default; forwarding the device's Cache-Control or the public 60 s pair; buffering the body; mapping a device 401/403 to the operator's 401; following an Access redirect; building the device URL from an unchecked id; a second UUID regex; putting the hop in server/device/mcp.ts.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **LIB11-002 lane (own file)**: `bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` — exit 0; a summary line reading `0 fail` with 5 pass (one test per AC)
- **RED evidence (held Worker, pre-task tree)**: `on a held stack built from the pre-task tree (wave A merged, this task's files absent), run the verbatim commands of SPRINT.md gate steps 20, 21 and 22; save the output under .tmp/LIB11-002/red/held-stack.log` — step 20's first line `404 text/html; charset=utf-8`; step 21's second line `307 0 ` and third line `404 <bytes> ` (an HTML page); step 22's second and fourth lines `404` and `307 `: each fails on a value, never on a refused connection
- **GREEN on the held Worker**: `the verbatim commands of SPRINT.md gate steps 15, 20, 21 and 22 against the held stack at the task's HEAD` — exactly the Expected lines those steps print (200 image/png with the four headers; 302, 401 0 private, no-store twice, 404, 404; 200, 200, 200, 401 private, no-store)
- **web typecheck**: `pnpm --filter @holocron/web run typecheck` — exit 0 (the root typecheck excludes packages/web)
- **web lint (touched files)**: `cd packages/web && pnpm biome check --max-diagnostics=100 'app/(app)/library/[documentId]/assets/[id]/route.ts' server/device/assets.ts e2e/sprint-11/lib11-002-operator-asset-route.test.mjs` — exit 0
- **web boundaries**: `cd packages/web && pnpm fallow:boundaries` — exit 0 (app-shell -> server and server -> shared are allowed edges)
- **scope**: `git diff --name-only main...HEAD` — a subset of write_allowed
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: betterauth-planner · implementer: nextjs-implementer · reviewer: betterauth-reviewer
- rationale: An App Router route handler plus a server-only device fetch module, shaped like the landed public twin, so nextjs-implementer builds it; its one failure mode that matters is the session boundary for operator-only bytes, so betterauth-planner owns the contract and betterauth-reviewer reviews it (fusion tally row 3). cloudflare-workers-reviewer is named as an additional reviewer for streaming and cache posture (cloudflare ruling 3).

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: PLAT11-002, LIB11-007 · blocks: LIB11-003, LIB11-004, EDGE11-001

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/ANTI-STUB-REVIEW.md
- ~/Projects/brain/.rosetta/docs/nextjs/proxy-and-middleware.md

## NOTES

- human_test_hook: operator-figures-need-a-live-session

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "lane_world_signed_in": {
   "description": "the lane's own private stack on the bff-003 boot shape: a run-scoped Postgres 18 cluster on a random loopback port with a database named holocron_nonprod, seeded by the real CLI `bun packages/platform/src/cli/holo.ts seed:e2e --reset --json` with HOLO_BLOB_ROOT=<lane dir>/holocron-blobs; the real origin (packages/platform/src/index.ts) on the same database and blob root with lane HOLO_KEY_WEB and HOLO_KEY_MCP values, fronted by the real wire capture; getPlatformProxy workerd-local D1 with 0001_auth_tables.sql applied and lane vars BETTER_AUTH_SECRET, BETTER_AUTH_URL=https://docs.holocrnlib.com, AUTH_ALLOW_BOOTSTRAP=1, HOLO_KEY_WEB, ORIGIN_BASE_URL=<wire capture> and placeholder CF_ACCESS_CLIENT_ID/CF_ACCESS_CLIENT_SECRET (the local origin has no Access front); the operator created through the real POST /api/auth/sign-up/email and signed in through the real POST /api/auth/sign-in/email",
   "seed_method": "cli",
   "records": [
    "seed report `documents: 19`, `document_assets: 6`",
    "document 12 (00000000-0000-4000-8000-b0000000000c) attaches 3 file_objects: chart 00000000-0000-77cf-a990-297acca9f8ce (image/png, 69344 bytes, content_hash 305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6), figure-a 00000000-0000-78ef-ac20-a38380222349 (73622 bytes, 2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa), figure-b 00000000-0000-737e-9d49-1dffb4c2ef28 (16474 bytes, ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47)",
    "document 7 (00000000-0000-4000-8000-b00000000007, share-e2e-legacy, public) attaches the same 3 file_objects; document 1 (00000000-0000-4000-8000-b00000000001) attaches 0",
    "the sign-in's Set-Cookie carries `__Secure-better-auth.session_token` and `__Secure-better-auth.session_data` (https BETTER_AUTH_URL); the lane records the minted session-token cookie name",
    "the wire capture log holds `0` lines naming `/api/documents/` before the first asset request"
   ]
  },
  "revoked_session": {
   "description": "lane_world_signed_in plus a SECOND real sign-in through POST /api/auth/sign-in/email; the lane keeps ONLY its session-token cookie (no session_data snapshot), proves it answers 200 for the chart, then signs it out through the real POST /api/auth/sign-out",
   "seed_method": "public_api",
   "records": [
    "the token-only cookie answered `200` for the chart before sign-out",
    "POST /api/auth/sign-out answered `200` (its D1 session row is deleted)",
    "the first sign-in's cookies are untouched"
   ]
  },
  "bindings_swapped": {
   "description": "lane_world_signed_in with one lane binding changed on proxy.env per leg and restored in a finally block: ORIGIN_BASE_URL pointed at a loopback port that was bound then released (connect refused for real, bff-005 precedent); HOLO_KEY_WEB replaced by a wrong lane value the running origin does not hold; HOLO_KEY_WEB deleted",
   "seed_method": "cli",
   "records": [
    "the origin process and its database are unchanged; only the Worker-side binding differs",
    "after each leg the original ORIGIN_BASE_URL and HOLO_KEY_WEB are restored"
   ]
  },
  "doc7_unshared": {
   "description": "lane_world_signed_in after document 7 is unshared through the real platform API: `node packages/web/scripts/revoke-e2e-shared-document.mjs --document-id 00000000-0000-4000-8000-b00000000007 --token share-e2e-legacy` with VERIFY_ORIGIN_URL=<lane origin> and HOLO_KEY_MCP=<lane mcp key>",
   "seed_method": "public_api",
   "records": [
    "the driver prints `tools/call unshare_document via POST /mcp -> {\"documentId\":\"00000000-0000-4000-8000-b00000000007\",\"isPublic\":false}`",
    "psql: document 7 `is_public = f`, `share_token IS NULL`; document_assets still `6` rows"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs",
   "test_function": "LIB11-002 AC-1",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-1\"",
   "test_tier": "integration",
   "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
   "surface_policy": null,
   "scenario": {
    "id": "SC-LIB11-002-AC-1",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the route is absent or a stub, so the answer is the sprint-start 404 instead of the figure bytes",
      "the handler buffers, rewrites or hardcodes the body, so a sha256 differs from file_objects.content_hash",
      "the device's Cache-Control or the public 60 s pair is forwarded instead of private, no-store",
      "nosniff or the sandbox CSP is omitted"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_world_signed_in",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce, /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-78ef-ac20-a38380222349 and /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-737e-9d49-1dffb4c2ef28 with the signed-in cookie header",
        "for each response read the status, content-type, cache-control, x-content-type-options, content-security-policy, set-cookie, cloudflare-cdn-cache-control and x-holocron-cache headers and the sha256 of the body",
        "count the wire-capture lines whose path starts with /api/documents/"
       ]
      },
      "end_state": {
       "must_observe": [
        "`3` responses with status `200` and `content-type: image/png`",
        "the chart hashes to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`, figure-a to `2f0e7d034a5d6f1b76c8c300d4c5149d1e1b86494e67a3c7d76b4c1b854c6dfa` and figure-b to `ae4b4abb62ac2aa7908db935b40fef9ba3d0915cc6f4f9afca66dbfce2f9da47`",
        "`cache-control: private, no-store`, `x-content-type-options: nosniff` and `content-security-policy: sandbox` on all `3`",
        "exactly `3` new wire-capture lines whose path starts with `/api/documents/00000000-0000-4000-8000-b0000000000c/assets/`"
       ],
       "must_not_observe": [
        "a `404` or `307` (the sprint-start signature: no route, so the request falls through)",
        "an empty or 0-byte body",
        "any `set-cookie`, `cloudflare-cdn-cache-control` or `x-holocron-cache` header",
        "`public` or `max-age` in cache-control, or the device's own bare `no-store` forwarded"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the lane world, with the operator signed in through the real sign-in endpoint (both session cookies held) WHEN the operator's cookies GET /library/00000000-0000-4000-8000-b0000000000c/assets/<fileObjectId> for each of document 12's 3 document_assets files through the mounted route module THEN each answers 200 image/png whose sha256 equals file_objects.content_hash, with Cache-Control exactly private, no-store, X-Content-Type-Options nosniff and Content-Security-Policy sandbox, no Set-Cookie, no Cloudflare-CDN-Cache-Control and no x-holocron-cache, and the wire capture records exactly 3 /api/documents/ requests"
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs",
   "test_function": "LIB11-002 AC-2",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-2\"",
   "test_tier": "integration",
   "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
   "surface_policy": null,
   "scenario": {
    "id": "SC-LIB11-002-AC-2",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the handler relies on proxy.ts or the (app) layout, so a cookie-less or inner-render request is served when that guard is absent",
      "the handler checks cookie presence instead of resolving the session, so a forged token is served",
      "a module-level session memo or caches.default keeps honouring a token whose D1 session row was deleted",
      "the handler redirects to /sign-in, handing the <img> an HTML page",
      "the id is checked before the session, so an unauthenticated caller learns the grammar outcome (404 instead of 401)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_world_signed_in",
      "action": {
       "actor": "api_client",
       "steps": [
        "calibrate: GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with the signed-in cookies and count 1 new /api/documents/ wire line",
        "GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with no cookie; again with header `x-holocron-inner-render: 1` and no cookie",
        "GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with `<minted session-token cookie name>=forged.not-a-session`",
        "GET /library/00000000-0000-4000-8000-b0000000000c/assets/not-a-uuid with the same forged cookie"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly `1` wire line from the calibration request",
        "`401` with a `0`-byte body and `cache-control: private, no-store` for the no-cookie, inner-render and forged requests",
        "`401` (not `404`) for the forged token with id `not-a-uuid`: the session is checked before the id"
       ],
       "must_not_observe": [
        "a `302`, a `307` or any `location` header (a redirect handed to an <img>)",
        "a `200` or any image byte",
        "any new `/api/documents/` wire line after the calibration line (0 device requests expected)",
        "a `500`"
       ]
      }
     },
     {
      "start_ref": "revoked_session",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with ONLY the second sign-in's session-token cookie, after its real sign-out"
       ]
      },
      "end_state": {
       "must_observe": [
        "the same token-only cookie answered `200` before sign-out (the calibration held)",
        "after sign-out it answers `401` with `cache-control: private, no-store` and a `0`-byte body"
       ],
       "must_not_observe": [
        "a `200` after sign-out (a memo or a cache still honouring a deleted session)",
        "no calibration `200` before sign-out (the 401 would then prove nothing)"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the lane world, with a calibration request under the signed-in cookies registering exactly 1 wire line, and a second real sign-in whose token-only cookie answered 200 before a real sign-out WHEN the chart at /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce is requested with no cookie, with no cookie and `x-holocron-inner-render: 1`, with a forged session token under the minted cookie name, with the forged token and id `not-a-uuid`, and with the signed-out token THEN every one answers 401 with a 0-byte body, Cache-Control private, no-store and no Location header, and the wire capture gains 0 /api/documents/ lines across all of them"
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs",
   "test_function": "LIB11-002 AC-3",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-3\"",
   "test_tier": "integration",
   "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
   "surface_policy": null,
   "scenario": {
    "id": "SC-LIB11-002-AC-3",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the grammar check is omitted, so a traversal-shaped id is concatenated into the device URL carrying the web key",
      "the handler serves any file object id under any document id, so the chart under document 1 answers 200",
      "the device's 404 body is forwarded instead of a bodyless 404"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "lane_world_signed_in",
      "action": {
       "actor": "api_client",
       "steps": [
        "GET /library/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce with the signed-in cookies and count the new wire lines",
        "GET /library/00000000-0000-4000-8000-b0000000000c/assets/not-a-uuid, /library/00000000-0000-4000-8000-b0000000000c/assets/..%2F..%2Fmcp and /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77CF-A990-297ACCA9F8CE with the signed-in cookies and count the new wire lines"
       ]
      },
      "end_state": {
       "must_observe": [
        "`404` for the chart under document 1 after exactly `1` wire line for `/api/documents/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce`",
        "`404` for `not-a-uuid`, `..%2F..%2Fmcp` and the upper-case id, with `0` new wire lines",
        "`cache-control: private, no-store` and a `0`-byte body on all `4` 404s"
       ],
       "must_not_observe": [
        "a `200` with the chart bytes under document 1 (membership not enforced)",
        "any `/api/documents/` wire line for a malformed id (0 expected: a device URL built from an unchecked id)",
        "a `500`",
        "the device's JSON body `document asset not found` passed through"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the lane world, with the operator signed in WHEN the operator requests the chart under document 1 (/library/00000000-0000-4000-8000-b00000000001/assets/00000000-0000-77cf-a990-297acca9f8ce), then document 12 with ids `not-a-uuid`, `..%2F..%2Fmcp` and `00000000-0000-77CF-A990-297ACCA9F8CE` (upper case) THEN document 1 answers 404 after exactly 1 /api/documents/ wire line; the three malformed ids answer 404 with 0 wire lines; all four 404s are bodyless and private, no-store"
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs",
   "test_function": "LIB11-002 AC-4",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-4\"",
   "test_tier": "integration",
   "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
   "surface_policy": null,
   "scenario": {
    "id": "SC-LIB11-002-AC-4",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the device's 401 is passed through as the route's 401, so the operator is told his own session failed",
      "a missing HOLO_KEY_WEB still sends a keyless request instead of failing closed",
      "failures are mapped to 404, so an outage reads as a missing figure",
      "redirect: 'manual' or the AbortSignal timeout is removed, so a CF Access login page is followed or a stalled origin hangs the image"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "bindings_swapped",
      "action": {
       "actor": "api_client",
       "steps": [
        "with ORIGIN_BASE_URL at the closed port, GET /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce with the signed-in cookies",
        "with HOLO_KEY_WEB set to a wrong lane value, repeat the request and count the new wire lines",
        "with HOLO_KEY_WEB deleted, repeat the request and count the new wire lines",
        "restore both bindings and repeat the request"
       ]
      },
      "end_state": {
       "must_observe": [
        "`502` with `cache-control: private, no-store` and a `0`-byte body for the closed port",
        "`502` after exactly `1` wire line when the origin refuses the wrong key",
        "`502` with `0` wire lines when HOLO_KEY_WEB is unset",
        "`200` with sha256 `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6` once the bindings are restored"
       ],
       "must_not_observe": [
        "a `401` for any of the three failures (a device refusal reported as the operator's session)",
        "a `404` for any of the three (an outage dressed as a missing figure)",
        "an empty `200`",
        "a request still pending after the 10 s timeout"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the lane world, with the operator signed in and one Worker binding swapped per leg and restored after WHEN the chart at /library/00000000-0000-4000-8000-b0000000000c/assets/00000000-0000-77cf-a990-297acca9f8ce is requested with ORIGIN_BASE_URL pointed at a closed loopback port, then with HOLO_KEY_WEB set to a wrong lane value, then with HOLO_KEY_WEB unset, then with the bindings restored THEN the closed port answers 502; the wrong key answers 502 after exactly 1 wire line (the real origin refused it with 401); the unset key answers 502 with 0 wire lines; each is bodyless and private, no-store; restored, the chart answers 200 again"
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs",
   "test_function": "LIB11-002 AC-5",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-5\"",
   "test_tier": "integration",
   "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
   "surface_policy": null,
   "scenario": {
    "id": "SC-LIB11-002-AC-5",
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the REAL mounted route module app/(app)/library/[documentId]/assets/[id]/route.ts behind a loopback Bun.serve adapter (proxy.ts is not in the path: the CAP-AUTH-03 'guard absent' condition), real BetterAuth on workerd-local D1 (getPlatformProxy, 0001_auth_tables.sql), the real Hono origin (packages/platform/src/index.ts) behind the real wire capture (e2e/fixtures/origin-wire-capture.mjs), and a private Postgres 18 cluster seeded by `holo seed:e2e --reset --json`",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the operator route calls the public /article/<token> path instead of the document-id route, so unsharing removes the operator's figures",
      "the operator assetBase is the public /d/<token>/assets, so private documents render text-only",
      "the unshare is a no-op, so the public 404 never happens and the contrast proves nothing"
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
        "GET /library/00000000-0000-4000-8000-b00000000007/assets/00000000-0000-77cf-a990-297acca9f8ce, /library/00000000-0000-4000-8000-b00000000007/assets/00000000-0000-78ef-ac20-a38380222349 and /library/00000000-0000-4000-8000-b00000000007/assets/00000000-0000-737e-9d49-1dffb4c2ef28 with the signed-in cookies",
        "GET /d/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce through the mounted app/(public)/d/[token]/assets/[id]/route.ts with no cookie"
       ]
      },
      "end_state": {
       "must_observe": [
        "`3` responses `200` for document 7 after unshare, the chart hashing to `305df7e093667c195c2fded8845d3464690ce886829ab6f02946c4ba2f55bbc6`",
        "psql shows document 7 with `is_public = f` and `share_token IS NULL`",
        "the public route answers `404` for `/d/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce`"
       ],
       "must_not_observe": [
        "a `404` or `502` for document 7's figures on the operator route (a route that borrowed the share boundary)",
        "an empty or 0-byte body",
        "a `200` on the public route after unshare"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null,
   "unit_test_justified": null,
   "description": "GIVEN the lane world, with document 7 unshared through the real revoke driver against the lane origin WHEN the operator requests document 7's 3 figures at /library/00000000-0000-4000-8000-b00000000007/assets/<fileObjectId>, and the mounted public route module is asked for /d/share-e2e-legacy/assets/00000000-0000-77cf-a990-297acca9f8ce with no cookie THEN the operator gets 3 answers of 200 with Postgres-equal hashes, and the public route answers 404"
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "Document 12's 3 figures answer 200 image/png with sha256 equal to file_objects.content_hash and exactly Cache-Control private, no-store, X-Content-Type-Options nosniff and Content-Security-Policy sandbox, with no Set-Cookie.",
   "maps_to_ac": "AC-1",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "No cookie, the inner-render header without a cookie, a forged token under the minted cookie name, and a signed-out token each answer 401 with a 0-byte private, no-store body, no Location header and 0 /api/documents/ wire lines.",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "A forged token with id not-a-uuid answers 401, not 404.",
   "maps_to_ac": "AC-2",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-2\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The chart under document 1 answers 404 after exactly 1 device request; not-a-uuid, ..%2F..%2Fmcp and the upper-case id answer 404 with 0 device requests.",
   "maps_to_ac": "AC-3",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-3\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A closed origin port, a wrong HOLO_KEY_WEB and an unset HOLO_KEY_WEB each answer 502 private, no-store and never 401, and the restored bindings answer 200.",
   "maps_to_ac": "AC-4",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-4\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "After unshare_document, document 7's 3 figures answer 200 on the operator route while /d/share-e2e-legacy/assets/<chart> answers 404.",
   "maps_to_ac": "AC-5",
   "verify": "bun test packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs -t \"LIB11-002 AC-5\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-002",
  "commit_sha": "3510d9b3f12bf8d042fb69924e344f796a5cdff8",
  "done": "Landed in the LIB11-002 worktree and merged to main as 2127866a: app/(app)/library/[documentId]/assets/[id]/route.ts whose first act is createContext(request) (bodyless 401, private no-store, no Location, zero device requests for an absent/forged/bypassed/revoked session), packages/web/server/device/assets.ts's fetchDocumentAsset as the REST twin of fetchPublicAsset outside mcp.ts (both ids gated by the reused ORIGIN_ASSET_ID_RE, fail-closed on missing URL/key, redirect manual + 10s timeout, device 404 -> bodyless 404, every other device failure -> bodyless 502), and packages/web/e2e/sprint-11/lib11-002-operator-asset-route.test.mjs proving all five ACs on the bff-003 private stack (run-scoped PG18 cluster, real seed:e2e, real origin behind the real wire capture, workerd D1 + real BetterAuth, proxy.ts out of the path) at 5 pass / 0 fail with RED evidence under .tmp/LIB11-002/cycle-1/red/ and per-AC GREEN captures under cycle-1/green/.",
  "deviations": [],
  "concerns": [
    "The lane needs host SysV shared-memory headroom (macOS SHMMNI is 32): stale zero-attachment segments from crashed lanes make initdb fail with a shared-memory error that reads like a code failure, so sweep `ipcs -a | awk '$1==\"m\" && $9==0'` with ipcrm before blaming the lane.",
    "AC-2's revoked_session leg signs the same operator in a second time without a distinct x-forwarded-for, so a future lane that adds several sign-ins inside the 60s window could tip the D1-counted 10-per-60s limiter and turn the leg into a 429.",
    "AC-4's closed port uses allocatePort()'s bind-then-release, so a fast recycle by another process between release and fetch would change the failure shape (bff-005-shaped race; never observed here).",
    "killChildren's SIGKILL pass leaves one stale SysV segment per killed run, and afterAll is only guaranteed because the route-module import check fails BEFORE any child spawn — keep that ordering if the beforeAll is ever restructured."
  ],
  "findings": [
    "Importing lib/public-reader/origin.ts under plain Bun works once the cloudflare:workers Bun.plugin shim is registered (the module-level `import { headers } from 'next/headers'` is never executed on this path), so any lane may mount route modules that reuse ORIGIN_ASSET_ID_RE without a Next runtime.",
    "The binding-swap mechanism for AC-4 needs no wrangler edits: getPlatformProxy plus Object.assign(proxy.env, ...)/delete proxy.env.X is visible to already-imported route modules because env.server.ts re-reads bindings on every call (bff-005's setOriginBaseUrl pattern).",
    "The lane boots end to end in roughly five seconds (PG18 initdb, 19-document seed, origin, D1), so the five per-AC -t verify commands each cost one cheap boot and the 600s beforeAll budget is generous.",
    "The wire capture records the raw request line per connection, so keep-alive is safe to count, and a zero-device-request assertion is only trustworthy after a same-run calibration request — the lane self-calibrates before every zero.",
    "PLAT11-002's origin serves the stored mime type as a bare 'image/png' with no charset, which let the lane assert Content-Type with exact equality, and the task fixture's three sha256 hashes matched the real seed byte-for-byte."
  ],
  "scope_impact": [],
  "feedback": [
    "The task file never names an evidence-directory convention, so LIB11_002_EVIDENCE_DIR was guessed from bff-003's SHELL07_008_EVIDENCE_DIR; stating it in the task file would remove a guess.",
    "The RED-evidence section mixes two levels (lane RED vs held-Worker RED); saying explicitly that the implementer owns only the lane RED and the orchestrator owns the held-stack steps would remove the one ambiguity I had to resolve by judgment.",
    "Everything else in the contract held exactly — the verify commands ran verbatim, the interaction notes' self-calibration and adapter-extraction prescriptions were load-bearing and correct, and the fixture block matched reality, which is worth preserving in future task files."
  ]
}
```
