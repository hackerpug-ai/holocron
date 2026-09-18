# LIB11-007 — BFF device hop: one callDeviceTool carries every tools/call, and every Worker-to-device MCP request carries the Cloudflare Access pair beside the web key

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: A
> AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer
> POINTS: 3 · TYPE: INFRA · PRIORITY: P0
> Status: ✅ Completed

Commit: 3f7489475f645587d66c9ed7a56493953bf91636
> PROPOSED-BY: mcp-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=mcp-planner | implementer=mcp-implementer | reviewer=mcp-reviewer

## BACKGROUND

WHY (mcp-planner finding, probed 2026-09-18): the production Worker's ORIGIN_BASE_URL is https://origin-docs.holocrnlib.com, behind a Cloudflare Access app with a service-token-only policy that answers 403 text/html to /mcp and /health without the pair. device.status (status.ts:75) and the public reader (origin.ts:62-67) attach the pair; the MCP hop does not (mcp.ts uses getDeviceMcpHeaders, which sets only the bearer, env.server.ts:92-98). So the deployed Library and this sprint's reading column cannot load a document in production, while every local lane stays green because the local origin has no Access front. WHAT: (1) getDeviceMcpHeaders also sets CF-Access-Client-Id and CF-Access-Client-Secret from the bindings getOriginAccessHeaders reads, only when both are bound. (2) Extract callDeviceTool(name, args) from the two copies in fetchDocumentList and fetchDocumentSearch (env check, redirect manual, AbortSignal.timeout 10 s in the fetch wrapper, connect, callTool, isError → bad_response, transportFacts classification, close in finally); it returns the raw result and never collapses a missing structuredContent, so LIB11-001 can map the device's exact not-found shape. LIB11-002's REST asset fetch reuses getDeviceMcpHeaders and so inherits the pair. LANE mcp-011-device-hop.test.mjs on bff-003's private-stack boot with lane-scoped Access placeholders in the Worker's vars and a pass-through tap recording method, path and header names only: AC-1 (RED today) a signed-in documents.list answers 200 with 19 rows and every /mcp request carries cf-access-client-id, cf-access-client-secret and authorization; AC-2 the /health probe still carries the pair; AC-3 a cookie-less list is 401 with 0 /mcp requests. Regression: bff-003, bff-009, bff-010 unmodified. Proof: gate steps 13, 14 and first contact.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: getDeviceMcpHeaders is the single place that decides the Worker-to-device credentials: whenever CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are both bound, every /mcp request carries CF-Access-Client-Id and CF-Access-Client-Secret beside Authorization: Bearer <HOLO_KEY_WEB>.
- NEVER: Never record, log, return as a string or write a credential value: the tap stores header NAMES only, and the lane fails if a placeholder value or the lane web key appears anywhere under .tmp/LIB11-007/.
- NEVER: Never fail open or invent a header: a missing or partial pair sends the bearer alone, and product code defaults no placeholder tuple.
- STRICTLY: Behaviour-preserving extraction: list and search arguments, the 10 s AbortSignal budget in the fetch wrapper, redirect 'manual', close-in-finally and the classified failure literals stay identical; bff-003, bff-009 and bff-010 pass with their files unmodified (gate step 14).

## SPECIFICATION

**Objective:** Make the BFF's MCP hop pass the Cloudflare Access front the deployed device sits behind, and give the sprint one shared device-call helper: every Worker-to-device /mcp request carries the service-token pair beside the web key whenever the Worker binds it, and every tools/call goes through one callDeviceTool that returns the device's raw answer.

**Success state:** On a private stack with lane-scoped Access placeholders, every /mcp request the Worker sends carries cf-access-client-id, cf-access-client-secret and authorization (names only on record); device.status is unchanged; a cookie-less call spends no device hop; a missing or partial pair sends the bearer alone; callDeviceTool returns found records and the bare null untouched and classifies isError as BAD_GATEWAY; a refused connection is SERVICE_UNAVAILABLE. Gate steps 13 and 14 pass, and in production the operator's Library loads (first contact, step 61).

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **hop_lane_access_bound** (cli): The bff-003 private-stack boot (bff-003-documents-list.test.mjs:190-445): a lane-private Postgres 18 cluster with a database named holocron_nonprod, the real seed CLI, the real origin under the lane web key `mcp-011-lane-web-key-not-a-product-secret`, the real wire capture in front of it, and a lane-local pass-through tap in front of the wire capture (BFF → tap → wire capture → origin) that records, per request, only the method, the path and the lowercase NAMES of the headers present. The Worker env (proxy.env) binds ORIGIN_BASE_URL to the tap, HOLO_KEY_WEB to the lane web key, and the lane-scoped placeholders CF_ACCESS_CLIENT_ID=`mcp-011-lane-access-id-not-a-product-secret` and CF_ACCESS_CLIENT_SECRET=`mcp-011-lane-access-secret-not-a-product-secret`. The operator is created and signed in through the real mounted /api/auth routes.
  - seed report `documents: 19`, `document_assets: 6`
  - document 12 `00000000-0000-4000-8000-b0000000000c` titled `Edge Inference Cost Curves`
  - a signed-in operator session cookie for `operator@holocron.local`
  - tap log `.tmp/LIB11-007/tap.jsonl` holding method, path and header names only
- **hop_lane_pair_unbound** (cli): The same booted stack with the Worker env changed between legs (the bff-010 setOriginBaseUrl precedent): first only CF_ACCESS_CLIENT_SECRET deleted from proxy.env (a partial pair), then both CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET deleted. The seeded world is unchanged.
  - `19` seeded documents
  - HOLO_KEY_WEB still bound to the lane web key
  - partial pair: CF_ACCESS_CLIENT_ID bound, CF_ACCESS_CLIENT_SECRET absent; then neither bound
- **hop_lane_origin_closed** (cli): The same booted stack with proxy.env.ORIGIN_BASE_URL pointed at a loopback port the lane allocated and closed (no listener; no network is cut), then restored to the tap.
  - `19` seeded documents behind the tap
  - a closed loopback port such as `127.0.0.1:<allocated>` with no listener

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every Worker-to-device /mcp request carries the Access pair beside the bearer

**GIVEN** hop_lane_access_bound with a signed-in operator  
**WHEN** the operator calls documents.list through the real /api/trpc route  
**THEN** the call answers 200 with 19 rows, the tap records at least 2 POST /mcp requests for it, and every one carries the header names cf-access-client-id, cf-access-client-secret and authorization, while no header value reaches any evidence file

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` |
| Test function | `LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer` |
| Tier | `integration` |
| Verification service | real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP
- **negative control** — would fail if:
  - getDeviceMcpHeaders is unchanged and sets only the bearer
  - the pair is added to documents.list alone instead of to every tools/call hop (a static per-procedure header)
  - the list is answered by a stub instead of the real device, so the tap records no /mcp request
- **evidence**: event_log (capture required: True)
- **case 1** — start `hop_lane_access_bound` · actor: api_client
  - step: record the tap's /mcp count, then POST `/api/trpc/documents.list` with body `{}` and the session cookie
  - step: read the tap entries recorded for the call
  - step: scan every file under `.tmp/LIB11-007/` for the two placeholder values and the lane web key
  - must_observe: HTTP `200` with `19` rows in `result.data.documents`
  - must_observe: at least `2` POST `/mcp` entries recorded for the call (initialize and tools/call)
  - must_observe: every recorded `/mcp` entry's header-name set contains `cf-access-client-id`, `cf-access-client-secret` and `authorization`
  - must_observe: the evidence scan finds `0` occurrences of `mcp-011-lane-access-secret-not-a-product-secret`
  - must_not_observe: `0` of the recorded /mcp entries carrying `cf-access-client-id` (the pre-change signature: bearer only)
  - must_not_observe: a header VALUE in `.tmp/LIB11-007/tap.jsonl` or any other evidence file
  - must_not_observe: an empty rows array

</details>

### AC-2 — The device.status probe still carries the Access pair

**GIVEN** hop_lane_access_bound with a signed-in operator  
**WHEN** the operator calls device.status  
**THEN** the probe resolves reachable true, and its GET /health through the tap carries cf-access-client-id and cf-access-client-secret, unchanged from today

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` |
| Test function | `LIB11-007 AC-2 the device.status probe still carries the Access pair` |
| Tier | `integration` |
| Verification service | real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-2 the device.status probe still carries the Access pair"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP
- **negative control** — would fail if:
  - status.ts stops attaching getOriginAccessHeaders, so /health goes out bare
  - the probe is stubbed and never reaches the tap
- **evidence**: event_log (capture required: True)
- **case 1** — start `hop_lane_access_bound` · actor: api_client
  - step: POST `/api/trpc/device.status` with body `{}` and the session cookie
  - step: read the tap entries recorded for the call
  - must_observe: the answer carries `reachable: true` and a `state` of `'ok'` or `'degraded'`
  - must_observe: exactly `1` GET `/health` entry recorded for the call, whose header-name set contains `cf-access-client-id` and `cf-access-client-secret`
  - must_not_observe: `state: 'auth_failed'`
  - must_not_observe: `0` /health entries (a probe that never reached the tap)

</details>

### AC-3 — A cookie-less list is refused before any device hop

**GIVEN** hop_lane_access_bound  
**WHEN** a request with no cookie calls documents.list, right after a signed-in calibration call  
**THEN** the signed-in call moves the tap's /mcp count by at least 2, the cookie-less call answers 401 UNAUTHORIZED, and the /mcp count does not move

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` |
| Test function | `LIB11-007 AC-3 a cookie-less list is refused with zero device hops` |
| Tier | `integration` |
| Verification service | real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-3 a cookie-less list is refused with zero device hops"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP
- **negative control** — would fail if:
  - the hop runs before the session guard, so a rejected caller still reaches the device
  - the tap is disconnected, so no count moves on either call
- **evidence**: event_log (capture required: True)
- **case 1** — start `hop_lane_access_bound` · actor: api_client
  - step: POST `/api/trpc/documents.list` `{}` with the session cookie and note the /mcp delta
  - step: POST `/api/trpc/documents.list` `{}` with no cookie and note the /mcp delta
  - must_observe: the signed-in calibration call moves the /mcp count by at least `2`
  - must_observe: the cookie-less call answers HTTP `401` with `code: 'UNAUTHORIZED'`
  - must_observe: the cookie-less call's /mcp delta is `0` (count after equals count before)
  - must_not_observe: a non-zero /mcp delta for the cookie-less call (a device hop spent on a rejected caller)
  - must_not_observe: the title `Edge Inference Cost Curves` in the 401 body
  - must_not_observe: a `200` answer with rows (no session check before the hop)

</details>

### AC-4 — A missing or partial pair sends the bearer alone: attach-when-present, never fail-open

**GIVEN** hop_lane_pair_unbound  
**WHEN** the operator calls documents.list first with only CF_ACCESS_CLIENT_ID bound, then with neither half bound  
**THEN** both calls answer 200 with 19 rows from the local origin, every /mcp entry carries authorization, and none carries either cf-access name

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` |
| Test function | `LIB11-007 AC-4 a missing or partial pair sends the bearer alone` |
| Tier | `integration` |
| Verification service | real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-4 a missing or partial pair sends the bearer alone"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP
- **negative control** — would fail if:
  - getDeviceMcpHeaders sends a half pair or a hardcoded placeholder tuple when the bindings are absent
  - a missing pair is made fatal, so local and lane stacks without Access stop answering
  - the extraction stubs the list, so the 19 rows never come from the real device
- **evidence**: event_log (capture required: True)
- **case 1** — start `hop_lane_pair_unbound` · actor: api_client
  - step: delete `CF_ACCESS_CLIENT_SECRET` from proxy.env, POST `/api/trpc/documents.list` `{}` signed in, read the tap entries
  - step: delete `CF_ACCESS_CLIENT_ID` too, repeat the call, read the tap entries
  - must_observe: each call answers HTTP `200` with `19` rows
  - must_observe: every recorded /mcp entry carries `authorization`
  - must_observe: `0` recorded /mcp entries in either call carry `cf-access-client-id` or `cf-access-client-secret`
  - must_not_observe: HTTP `500` with `The device connection is not configured` (a missing pair treated as misconfiguration)
  - must_not_observe: a `cf-access-client-secret` name with no secret bound (an invented or defaulted header)
  - must_not_observe: an empty rows array

</details>

### AC-5 — callDeviceTool returns the device's raw answer and classifies only isError

**GIVEN** hop_lane_access_bound  
**WHEN** the lane imports callDeviceTool from server/device/mcp.ts in-process (the bff-003 Bun.plugin shims) and calls get_document for document 12, for an absent uuid, and with an empty argument object  
**THEN** document 12 comes back as its structuredContent, the absent id resolves without throwing to the bare null text with no structuredContent, and the invalid call rejects with TRPCError BAD_GATEWAY and the calm literal

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` |
| Test function | `LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError` |
| Tier | `integration` |
| Verification service | real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP; server/device/mcp.ts in-process via the bff-003 Bun.plugin shims |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP; server/device/mcp.ts in-process via the bff-003 Bun.plugin shims
- **negative control** — would fail if:
  - callDeviceTool parses or requires structuredContent, so the bare null becomes an error
  - an isError answer is returned instead of classified, leaking device text
  - the helper is absent or not exported, so the import fails (the RED signature)
- **evidence**: api_response (capture required: True)
- **case 1** — start `hop_lane_access_bound` · actor: api_client
  - step: `await callDeviceTool('get_document', {documentId: '00000000-0000-4000-8000-b0000000000c'})`
  - step: `await callDeviceTool('get_document', {documentId: '00000000-0000-4000-8000-b000000000ff'})`
  - step: `await callDeviceTool('get_document', {})` inside a try/catch
  - must_observe: the first resolves with `structuredContent.documentId` `'00000000-0000-4000-8000-b0000000000c'` and `title` `'Edge Inference Cost Curves'`
  - must_observe: the second resolves with `content` deep-equal `[{type: 'text', text: 'null'}]` and no `structuredContent` key
  - must_observe: the third rejects with a `TRPCError` whose `code` is `'BAD_GATEWAY'` and whose message is `The device sent a response we could not read`
  - must_observe: the tap records at least `6` POST `/mcp` entries for the three calls (initialize and tools/call each), every one carrying both Access pair names
  - must_not_observe: a thrown error for the absent id (a missing structuredContent collapsed into bad_response)
  - must_not_observe: the device's raw text `Input validation error` in the rejected message
  - must_not_observe: an empty object `{}` returned for the absent id

</details>

### AC-6 — A device that never answers is named SERVICE_UNAVAILABLE, never an empty archive

**GIVEN** hop_lane_origin_closed  
**WHEN** the operator calls documents.list while ORIGIN_BASE_URL points at a closed loopback port, then again after it is restored to the tap  
**THEN** the first call answers 503 SERVICE_UNAVAILABLE 'The device is not answering', and the restored call answers 200 with 19 rows

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` |
| Test function | `LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive` |
| Tier | `integration` |
| Verification service | real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP |
| Surface policy | `None` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP
- **negative control** — would fail if:
  - the extraction drops transportFacts, so a refused connection becomes INTERNAL_SERVER_ERROR
  - a failed hop returns an empty documents array instead of rejecting
- **evidence**: api_response (capture required: True)
- **case 1** — start `hop_lane_origin_closed` · actor: api_client
  - step: set proxy.env.ORIGIN_BASE_URL to the closed loopback port and POST `/api/trpc/documents.list` `{}` signed in
  - step: restore ORIGIN_BASE_URL to the tap and repeat the call
  - must_observe: the first call answers HTTP `503` with `code: 'SERVICE_UNAVAILABLE'` and message `The device is not answering`
  - must_observe: the restored call answers HTTP `200` with `19` rows
  - must_not_observe: HTTP `200` with `0` rows (an empty-archive masquerade)
  - must_not_observe: `NOT_FOUND` or `UNAUTHORIZED` for the refused connection
  - must_not_observe: `ECONNREFUSED` or the closed port number in the response body

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | For a signed-in documents.list, the tap records at least 2 POST /mcp entries and every entry's header-name set contains cf-access-client-id, cf-access-client-secret and authorization. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer"` |
| TC-2 | The same call answers 200 with 19 rows. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer"` |
| TC-3 | No file under .tmp/LIB11-007/ contains either placeholder value or the lane web key. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer"` |
| TC-4 | device.status resolves reachable true and its one GET /health carries both cf-access names. | AC-2 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-2 the device.status probe still carries the Access pair"` |
| TC-5 | A cookie-less documents.list answers 401 UNAUTHORIZED with a /mcp delta of 0, after a signed-in calibration delta of at least 2. | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-3 a cookie-less list is refused with zero device hops"` |
| TC-6 | With a partial pair and with no pair, documents.list answers 200 with 19 rows and no /mcp entry carries a cf-access name. | AC-4 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-4 a missing or partial pair sends the bearer alone"` |
| TC-7 | callDeviceTool returns document 12's structuredContent, resolves the absent id to content [{type:'text',text:'null'}] with no structuredContent, and rejects {} with TRPCError BAD_GATEWAY 'The device sent a response we could not read'. | AC-5 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError"` |
| TC-8 | With ORIGIN_BASE_URL on a closed loopback port, documents.list answers 503 SERVICE_UNAVAILABLE 'The device is not answering'; restored, it answers 200 with 19 rows. | AC-6 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t "LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive"` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :steps 13, 14, 61 — the lane run, the regression chain and first contact this task makes pass
- `packages/web/server/device/mcp.ts` :126-202, 380-509 — the failure taxonomy and transportFacts, and the two copied connect/callTool/close blocks to extract
- `packages/web/lib/env.server.ts` :64-98 — getOriginAccessHeaders (the pair, opaque Headers) and getDeviceMcpHeaders (bearer only today)
- `packages/web/server/device/status.ts` :50-110 — the attach-when-present precedent (:72-86); read-only for this task
- `packages/web/lib/public-reader/origin.ts` :62-67 — the public reader already sends the pair
- `packages/web/wrangler.jsonc` :58-61 — production ORIGIN_BASE_URL https://origin-docs.holocrnlib.com, the Access-fronted hostname (403 text/html without the pair, probed 2026-09-18)
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` :40-185, 190-460 — [PRIMARY PATTERN] the private-stack boot, getPlatformProxy env, Bun.plugin shims, route modules over Bun.serve, real sign-in
- `packages/web/e2e/sprint-10/bff-010-filters.test.mjs` :225-240, 540-642 — swapping proxy.env between legs and the pass-through tap (record header names instead of bodies)
- `packages/web/e2e/fixtures/origin-wire-capture.mjs` :1-35 — the wire capture the tap sits in front of
- `scripts/lib/e2e-web/devvars.mjs` :50-60, 95-102 — the held harness already binds local placeholder Access values, so the held stack also sends the pair after this change
- `.spec/prds/web-client/10-technical-requirements/05-architecture-diagram.md` :65-67 — two credentials on every Worker-to-device hop

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/server/device/mcp.ts (MODIFY — extract callDeviceTool; list and search route through it)`
- `packages/web/lib/env.server.ts (MODIFY — getDeviceMcpHeaders only)`
- `packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs (NEW)`
- `.tmp/LIB11-007/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/server/device/status.ts
- packages/web/lib/public-reader/**
- packages/web/server/trpc/**
- packages/web/e2e/sprint-07/**
- packages/web/e2e/sprint-09/**
- packages/web/e2e/sprint-10/**
- packages/platform/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-BFF-05, CAP-EDGE-01
- provides:
  - callDeviceTool(name, args): the one per-request MCP hop, returning the raw CallToolResult
  - getDeviceMcpHeaders() attaches CF-Access-Client-Id/Secret beside the bearer when both are bound
  - packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs: the private-stack lane with the header-name tap (gate step 13)
- consumes:
  - getOriginAccessHeaders (lib/env.server.ts:72-80)
  - HOLO_KEY_WEB

**Boundary contracts:**

- list and search wire bytes stay identical: bff-003, bff-009 and bff-010 pass unmodified
- exactly one StreamableHTTPClientTransport construction remains in server/device/mcp.ts
- credential values never returned, logged or recorded; the lane's tap records header NAMES only
- attach-when-present, never fail-open: without the pair the bearer still goes and the Access front refuses it (BAD_GATEWAY), exactly as today
- callDeviceTool is exported from the server-only module and returns the raw CallToolResult; it never parses structuredContent and never turns a missing one into an error, because LIB11-001 maps the device's exact not-found shape (content [{type:'text',text:'null'}], no structuredContent) to NOT_FOUND
- isError from the device → BAD_GATEWAY 'The device sent a response we could not read'; transport facts keep the sprint-08 taxonomy (timeout → TIMEOUT, refused connection → SERVICE_UNAVAILABLE, HTTP refusal such as Access's 403 → BAD_GATEWAY), never NOT_FOUND and never UNAUTHORIZED
- LIB11-002's REST asset fetch reuses getDeviceMcpHeaders, so the pair reaches the asset hop without a second decision point

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .tmp/kb-sprint-tasks-plan/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/promotion.consolidated.json
- .spec/prds/web-client/10-technical-requirements/05-architecture-diagram.md
- .spec/prds/web-client/10-technical-requirements/06-external-dependencies.md
- ~/Projects/brain/docs/mcp-rules/security.md

**Interaction notes:**

- Wave A, no dependencies. LIB11-001 (wave B) adds fetchDocumentById to the same mcp.ts on top of callDeviceTool, so this task must land first and must not add a byId path of its own. LIB11-002 (wave B) reuses getDeviceMcpHeaders for its REST asset fetch. EDGE11-001 deploys the Worker; the real Access admission of this hop is proven only in production, by EDGE11-001's credentialed probe (step 58) and the operator's first contact (step 61). The lane needs no fleet (list and get_document only); gate step 14's regression chain does (bff-009 and bff-010 embed). The lane binds lane-scoped placeholder strings, never a real Access token, and the local origin ignores the headers. Stop lane children by process group.

**Pattern:** Lift the per-request block out of fetchDocumentList into callDeviceTool(name, args) → CallToolResult, keep each fetchX's parse outside it, and mirror status.ts's attach-when-present rule inside getDeviceMcpHeaders by reading the same two bindings getOriginAccessHeaders reads.

**Pattern source:** `packages/web/server/device/mcp.ts:390-446; packages/web/server/device/status.ts:72-86; packages/web/lib/env.server.ts:72-98; packages/web/e2e/sprint-10/bff-010-filters.test.mjs:540-642`

**Anti-pattern:** Adding the pair in documents.ts or per procedure; a fetch wrapper that logs headers; a tap that stores header values; a hardcoded placeholder tuple in product code; making the pair mandatory (breaks every lane and the local stack); parsing structuredContent inside callDeviceTool.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **LIB11-007 lane, full run (gate step 13)**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` — exit 0; `6 pass`, `0 fail`; evidence under .tmp/LIB11-007/green/
- **RED evidence**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs` — run on the sprint-start SHA with only the lane file added: AC-1 fails (0 of the recorded /mcp entries carry cf-access-client-id) and AC-5 fails (callDeviceTool is not exported); output saved to .tmp/LIB11-007/red/
- **One transport construction**: `cd /Users/justinrich/Projects/holocron && grep -c 'new StreamableHTTPClientTransport(' packages/web/server/device/mcp.ts` — `1`
- **Web typecheck**: `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run typecheck` — exit 0
- **Web lint**: `cd /Users/justinrich/Projects/holocron/packages/web && BIOME_DAEMON_DISABLED=true ../../node_modules/.bin/biome check server/device/mcp.ts lib/env.server.ts e2e/sprint-11/mcp-011-device-hop.test.mjs` — exit 0
- **Web boundaries**: `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run fallow:boundaries` — exit 0
- **server-only fence on env.server.ts**: `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run verify:server-only` — exit 0 (the client-condition canary still throws)
- **Scope**: `cd /Users/justinrich/Projects/holocron && git diff --name-only main...HEAD` — only the write_allowed paths
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: mcp-planner · implementer: mcp-implementer · reviewer: mcp-reviewer
- rationale: server/device/mcp.ts is the BFF's per-request MCP client; extracting its one connect/callTool/close block and fixing its transport credentials is MCP-client work (fusion ruling 12). trpc-reviewer second-reviews, since the procedures sit on top of it.

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: LIB11-001, LIB11-002, EDGE11-001

## CODING STANDARDS

- AGENTS.md
- packages/web/AGENTS.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/mcp-rules/security.md

## NOTES

- human_test_hook: deployed-library-reaches-the-device

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-007",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "hop_lane_access_bound": {
   "description": "The bff-003 private-stack boot (bff-003-documents-list.test.mjs:190-445): a lane-private Postgres 18 cluster with a database named holocron_nonprod, the real seed CLI, the real origin under the lane web key `mcp-011-lane-web-key-not-a-product-secret`, the real wire capture in front of it, and a lane-local pass-through tap in front of the wire capture (BFF → tap → wire capture → origin) that records, per request, only the method, the path and the lowercase NAMES of the headers present. The Worker env (proxy.env) binds ORIGIN_BASE_URL to the tap, HOLO_KEY_WEB to the lane web key, and the lane-scoped placeholders CF_ACCESS_CLIENT_ID=`mcp-011-lane-access-id-not-a-product-secret` and CF_ACCESS_CLIENT_SECRET=`mcp-011-lane-access-secret-not-a-product-secret`. The operator is created and signed in through the real mounted /api/auth routes.",
   "seed_method": "cli",
   "records": [
    "seed report `documents: 19`, `document_assets: 6`",
    "document 12 `00000000-0000-4000-8000-b0000000000c` titled `Edge Inference Cost Curves`",
    "a signed-in operator session cookie for `operator@holocron.local`",
    "tap log `.tmp/LIB11-007/tap.jsonl` holding method, path and header names only"
   ]
  },
  "hop_lane_pair_unbound": {
   "description": "The same booted stack with the Worker env changed between legs (the bff-010 setOriginBaseUrl precedent): first only CF_ACCESS_CLIENT_SECRET deleted from proxy.env (a partial pair), then both CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET deleted. The seeded world is unchanged.",
   "seed_method": "cli",
   "records": [
    "`19` seeded documents",
    "HOLO_KEY_WEB still bound to the lane web key",
    "partial pair: CF_ACCESS_CLIENT_ID bound, CF_ACCESS_CLIENT_SECRET absent; then neither bound"
   ]
  },
  "hop_lane_origin_closed": {
   "description": "The same booted stack with proxy.env.ORIGIN_BASE_URL pointed at a loopback port the lane allocated and closed (no listener; no network is cut), then restored to the tap.",
   "seed_method": "cli",
   "records": [
    "`19` seeded documents behind the tap",
    "a closed loopback port such as `127.0.0.1:<allocated>` with no listener"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN hop_lane_access_bound with a signed-in operator WHEN the operator calls documents.list through the real /api/trpc route THEN the call answers 200 with 19 rows, the tap records at least 2 POST /mcp requests for it, and every one carries the header names cf-access-client-id, cf-access-client-secret and authorization, while no header value reaches any evidence file",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs",
   "test_function": "LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer\"",
   "test_tier": "integration",
   "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "getDeviceMcpHeaders is unchanged and sets only the bearer",
      "the pair is added to documents.list alone instead of to every tools/call hop (a static per-procedure header)",
      "the list is answered by a stub instead of the real device, so the tap records no /mcp request"
     ]
    },
    "evidence": {
     "artifact_type": "event_log",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "hop_lane_access_bound",
      "action": {
       "actor": "api_client",
       "steps": [
        "record the tap's /mcp count, then POST `/api/trpc/documents.list` with body `{}` and the session cookie",
        "read the tap entries recorded for the call",
        "scan every file under `.tmp/LIB11-007/` for the two placeholder values and the lane web key"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP `200` with `19` rows in `result.data.documents`",
        "at least `2` POST `/mcp` entries recorded for the call (initialize and tools/call)",
        "every recorded `/mcp` entry's header-name set contains `cf-access-client-id`, `cf-access-client-secret` and `authorization`",
        "the evidence scan finds `0` occurrences of `mcp-011-lane-access-secret-not-a-product-secret`"
       ],
       "must_not_observe": [
        "`0` of the recorded /mcp entries carrying `cf-access-client-id` (the pre-change signature: bearer only)",
        "a header VALUE in `.tmp/LIB11-007/tap.jsonl` or any other evidence file",
        "an empty rows array"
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
   "description": "GIVEN hop_lane_access_bound with a signed-in operator WHEN the operator calls device.status THEN the probe resolves reachable true, and its GET /health through the tap carries cf-access-client-id and cf-access-client-secret, unchanged from today",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs",
   "test_function": "LIB11-007 AC-2 the device.status probe still carries the Access pair",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-2 the device.status probe still carries the Access pair\"",
   "test_tier": "integration",
   "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "status.ts stops attaching getOriginAccessHeaders, so /health goes out bare",
      "the probe is stubbed and never reaches the tap"
     ]
    },
    "evidence": {
     "artifact_type": "event_log",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "hop_lane_access_bound",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST `/api/trpc/device.status` with body `{}` and the session cookie",
        "read the tap entries recorded for the call"
       ]
      },
      "end_state": {
       "must_observe": [
        "the answer carries `reachable: true` and a `state` of `'ok'` or `'degraded'`",
        "exactly `1` GET `/health` entry recorded for the call, whose header-name set contains `cf-access-client-id` and `cf-access-client-secret`"
       ],
       "must_not_observe": [
        "`state: 'auth_failed'`",
        "`0` /health entries (a probe that never reached the tap)"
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
   "description": "GIVEN hop_lane_access_bound WHEN a request with no cookie calls documents.list, right after a signed-in calibration call THEN the signed-in call moves the tap's /mcp count by at least 2, the cookie-less call answers 401 UNAUTHORIZED, and the /mcp count does not move",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs",
   "test_function": "LIB11-007 AC-3 a cookie-less list is refused with zero device hops",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-3 a cookie-less list is refused with zero device hops\"",
   "test_tier": "integration",
   "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the hop runs before the session guard, so a rejected caller still reaches the device",
      "the tap is disconnected, so no count moves on either call"
     ]
    },
    "evidence": {
     "artifact_type": "event_log",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "hop_lane_access_bound",
      "action": {
       "actor": "api_client",
       "steps": [
        "POST `/api/trpc/documents.list` `{}` with the session cookie and note the /mcp delta",
        "POST `/api/trpc/documents.list` `{}` with no cookie and note the /mcp delta"
       ]
      },
      "end_state": {
       "must_observe": [
        "the signed-in calibration call moves the /mcp count by at least `2`",
        "the cookie-less call answers HTTP `401` with `code: 'UNAUTHORIZED'`",
        "the cookie-less call's /mcp delta is `0` (count after equals count before)"
       ],
       "must_not_observe": [
        "a non-zero /mcp delta for the cookie-less call (a device hop spent on a rejected caller)",
        "the title `Edge Inference Cost Curves` in the 401 body",
        "a `200` answer with rows (no session check before the hop)"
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
   "description": "GIVEN hop_lane_pair_unbound WHEN the operator calls documents.list first with only CF_ACCESS_CLIENT_ID bound, then with neither half bound THEN both calls answer 200 with 19 rows from the local origin, every /mcp entry carries authorization, and none carries either cf-access name",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs",
   "test_function": "LIB11-007 AC-4 a missing or partial pair sends the bearer alone",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-4 a missing or partial pair sends the bearer alone\"",
   "test_tier": "integration",
   "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "getDeviceMcpHeaders sends a half pair or a hardcoded placeholder tuple when the bindings are absent",
      "a missing pair is made fatal, so local and lane stacks without Access stop answering",
      "the extraction stubs the list, so the 19 rows never come from the real device"
     ]
    },
    "evidence": {
     "artifact_type": "event_log",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "hop_lane_pair_unbound",
      "action": {
       "actor": "api_client",
       "steps": [
        "delete `CF_ACCESS_CLIENT_SECRET` from proxy.env, POST `/api/trpc/documents.list` `{}` signed in, read the tap entries",
        "delete `CF_ACCESS_CLIENT_ID` too, repeat the call, read the tap entries"
       ]
      },
      "end_state": {
       "must_observe": [
        "each call answers HTTP `200` with `19` rows",
        "every recorded /mcp entry carries `authorization`",
        "`0` recorded /mcp entries in either call carry `cf-access-client-id` or `cf-access-client-secret`"
       ],
       "must_not_observe": [
        "HTTP `500` with `The device connection is not configured` (a missing pair treated as misconfiguration)",
        "a `cf-access-client-secret` name with no secret bound (an invented or defaulted header)",
        "an empty rows array"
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
   "description": "GIVEN hop_lane_access_bound WHEN the lane imports callDeviceTool from server/device/mcp.ts in-process (the bff-003 Bun.plugin shims) and calls get_document for document 12, for an absent uuid, and with an empty argument object THEN document 12 comes back as its structuredContent, the absent id resolves without throwing to the bare null text with no structuredContent, and the invalid call rejects with TRPCError BAD_GATEWAY and the calm literal",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs",
   "test_function": "LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError\"",
   "test_tier": "integration",
   "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP; server/device/mcp.ts in-process via the bff-003 Bun.plugin shims",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP; server/device/mcp.ts in-process via the bff-003 Bun.plugin shims",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "callDeviceTool parses or requires structuredContent, so the bare null becomes an error",
      "an isError answer is returned instead of classified, leaking device text",
      "the helper is absent or not exported, so the import fails (the RED signature)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "hop_lane_access_bound",
      "action": {
       "actor": "api_client",
       "steps": [
        "`await callDeviceTool('get_document', {documentId: '00000000-0000-4000-8000-b0000000000c'})`",
        "`await callDeviceTool('get_document', {documentId: '00000000-0000-4000-8000-b000000000ff'})`",
        "`await callDeviceTool('get_document', {})` inside a try/catch"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first resolves with `structuredContent.documentId` `'00000000-0000-4000-8000-b0000000000c'` and `title` `'Edge Inference Cost Curves'`",
        "the second resolves with `content` deep-equal `[{type: 'text', text: 'null'}]` and no `structuredContent` key",
        "the third rejects with a `TRPCError` whose `code` is `'BAD_GATEWAY'` and whose message is `The device sent a response we could not read`",
        "the tap records at least `6` POST `/mcp` entries for the three calls (initialize and tools/call each), every one carrying both Access pair names"
       ],
       "must_not_observe": [
        "a thrown error for the absent id (a missing structuredContent collapsed into bad_response)",
        "the device's raw text `Input validation error` in the rejected message",
        "an empty object `{}` returned for the absent id"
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
   "description": "GIVEN hop_lane_origin_closed WHEN the operator calls documents.list while ORIGIN_BASE_URL points at a closed loopback port, then again after it is restored to the tap THEN the first call answers 503 SERVICE_UNAVAILABLE 'The device is not answering', and the restored call answers 200 with 19 rows",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs",
   "test_function": "LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive\"",
   "test_tier": "integration",
   "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
   "surface_policy": null,
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin (packages/platform/src/index.ts) on a lane-private Postgres 18 cluster seeded by the real seed CLI, behind the real wire capture and a header-name tap; workerd-local D1 with real BetterAuth sign-in; the real /api/trpc route modules over loopback HTTP",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the extraction drops transportFacts, so a refused connection becomes INTERNAL_SERVER_ERROR",
      "a failed hop returns an empty documents array instead of rejecting"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "hop_lane_origin_closed",
      "action": {
       "actor": "api_client",
       "steps": [
        "set proxy.env.ORIGIN_BASE_URL to the closed loopback port and POST `/api/trpc/documents.list` `{}` signed in",
        "restore ORIGIN_BASE_URL to the tap and repeat the call"
       ]
      },
      "end_state": {
       "must_observe": [
        "the first call answers HTTP `503` with `code: 'SERVICE_UNAVAILABLE'` and message `The device is not answering`",
        "the restored call answers HTTP `200` with `19` rows"
       ],
       "must_not_observe": [
        "HTTP `200` with `0` rows (an empty-archive masquerade)",
        "`NOT_FOUND` or `UNAUTHORIZED` for the refused connection",
        "`ECONNREFUSED` or the closed port number in the response body"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "For a signed-in documents.list, the tap records at least 2 POST /mcp entries and every entry's header-name set contains cf-access-client-id, cf-access-client-secret and authorization.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The same call answers 200 with 19 rows.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "No file under .tmp/LIB11-007/ contains either placeholder value or the lane web key.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-1 every Worker-to-device /mcp request carries the Access pair beside the bearer\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "device.status resolves reachable true and its one GET /health carries both cf-access names.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-2 the device.status probe still carries the Access pair\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "A cookie-less documents.list answers 401 UNAUTHORIZED with a /mcp delta of 0, after a signed-in calibration delta of at least 2.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-3 a cookie-less list is refused with zero device hops\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "With a partial pair and with no pair, documents.list answers 200 with 19 rows and no /mcp entry carries a cf-access name.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-4 a missing or partial pair sends the bearer alone\"",
   "maps_to_ac": "AC-4"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "callDeviceTool returns document 12's structuredContent, resolves the absent id to content [{type:'text',text:'null'}] with no structuredContent, and rejects {} with TRPCError BAD_GATEWAY 'The device sent a response we could not read'.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-5 callDeviceTool returns the raw answer and classifies only isError\"",
   "maps_to_ac": "AC-5"
  },
  {
   "id": "TC-8",
   "type": "test_criterion",
   "description": "With ORIGIN_BASE_URL on a closed loopback port, documents.list answers 503 SERVICE_UNAVAILABLE 'The device is not answering'; restored, it answers 200 with 19 rows.",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs -t \"LIB11-007 AC-6 a refused connection is SERVICE_UNAVAILABLE, never an empty archive\"",
   "maps_to_ac": "AC-6"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-007",
  "commit_sha": "3f7489475f645587d66c9ed7a56493953bf91636",
  "done": "getDeviceMcpHeaders (packages/web/lib/env.server.ts:101-108) now merges the Cloudflare Access pair beside the bearer whenever both CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are bound, read through getOriginAccessHeaders so the attach-when-present rule lives in one place; callDeviceTool(name, args) (packages/web/server/device/mcp.ts:396) is the extracted single device hop with exactly one StreamableHTTPClientTransport construction, returning the device's raw CallToolResult untouched and classifying only isError as BAD_GATEWAY, with fetchDocumentList and fetchDocumentSearch now thin wrappers; the new lane packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs boots the bff-003 private stack behind a lane-local header-NAME tap and holds all six ACs; RED and GREEN evidence sits under .tmp/LIB11-007/cycle-1/{red,green}/, bff-003/009/010 regression passed with their files unmodified, and the orchestrator merged the approved commit to main as 00e7d5951.",
  "deviations": [
    "The tap record carries two fields beyond the fixture's 'method, path and the lowercase NAMES of the headers present' — upstreamStatus and response header NAMES (packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs:441-452) — added because the upstream status is what distinguishes an origin refusal from a corrupted response leg; it still records zero credential values.",
    "The tap re-serves the response itself (forwards via headers.entries(), strips content-encoding and content-length, mcp-011-device-hop.test.mjs:500-516) rather than a byte-for-byte pass-through, because Bun's fetch auto-decompresses bodies and node:http must re-frame the re-served bytes.",
    "One documented `as CallToolResult` narrowing sits at packages/web/server/device/mcp.ts:428 — the task's never-tier bans any/@ts-ignore rather than all casts, and the SDK's callTool return type unions an experimental task variant a plain call cannot produce.",
    "AC-4's 'delete CF_ACCESS_CLIENT_SECRET from proxy.env' was implemented as live mutation of the getPlatformProxy env object with restore-in-finally (the bff-010 setOriginBaseUrl precedent) — no proxy.env file exists in the lane."
  ],
  "concerns": [
    "getDeviceMcpHeaders (packages/web/lib/env.server.ts:106) blindly merges every header getOriginAccessHeaders returns, so if that helper ever grows a header beyond the pair it silently rides the /mcp hop; a name allowlist would be stricter than the comment that currently pins the intent.",
    "The `as CallToolResult` cast at packages/web/server/device/mcp.ts:428 would mask a genuine type mismatch if callDeviceTool were ever reused for task-augmented (experimental) tool calls; LIB11-001's planned get_document consumption is unaffected.",
    "AC-4 and AC-6 mutate the live workerd env between legs with restore-in-finally (packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs), which is correct only because bun test runs a file's tests serially; a future parallel-within-file runner would interleave the unbound and closed-port legs.",
    "The lane's evidence scan reads every file under .tmp/LIB11-007/ during AC-1, so any debug script a future task parks there containing a lane literal fails the lane as a 'leak' — by design, but it will surprise whoever next debugs inside that directory."
  ],
  "findings": [
    "Bun's fetch Headers exposes no enumerable own properties — Object.keys/entries on a response Headers returns [] and only the iterator or headers.entries() works; my first tap transcription used Object.entries and forwarded an empty response header set, which the MCP SDK rejects as 'Unexpected content type: null' and the BFF surfaces as 502 BAD_GATEWAY.",
    "An upstream 200 can still surface as a client-visible 502: the origin answered initialize 200 while the tap corrupted the response leg, and adding upstreamStatus to the tap record (packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs:450) is what localized it in minutes.",
    "The origin's mcpHandler rejects any POST whose Origin header differs from its own origin (packages/platform/src/http/hono-app.ts:1283-1290, MCP_ORIGIN_REJECTED 403), so a future hop that ever injects an Origin header into the BFF-to-origin leg will 403 every /mcp request; Bun's server-side fetch adds none today, which is why the chain stays clean.",
    "The device's get_document shapes were confirmed live exactly as the boundary contracts describe — found rows as structuredContent, absent ids as bare content [{type:'text',text:'null'}] with no structuredContent key, and invalid input as isError 'Input validation error…' — so LIB11-001 can code against them without re-probing.",
    "A fleet-free lane (list and get_document only) boots end to end in roughly four to six seconds on this machine, so AC-level iteration on this lane is cheap and needs no fleet preflight."
  ],
  "scope_impact": [
    {
      "target": "LIB11-007",
      "found": "The fixture text says the tap records 'only the method, the path and the lowercase NAMES of the headers present', but the landed and approved tap also records the upstream response status and response header NAMES per request (packages/web/e2e/sprint-11/mcp-011-device-hop.test.mjs:441-452).",
      "change": "Amend the fixture wording to 'method, path, request header NAMES, upstream response status and response header NAMES — never a value' so the record shape the reviewer approved is what the text promises."
    }
  ],
  "feedback": [
    "The ORCHESTRATOR VERIFICATION PROTOCOL's RED predictions (AC-1 fails with 0 of N /mcp entries carrying cf-access-client-id, AC-5 fails on the missing export, the other four pass) matched the actual RED run assertion by assertion — keep writing that field, it makes RED verification mechanical.",
    "The cited pattern source bff-010:597 iterates `for (const [key, value] of upstream.headers)` and is correct under Bun; my 502 detour came from transcribing the tap from memory as Object.entries(upstream.headers) — future lane authors should copy the cited lines verbatim.",
    "The fixture phrase 'delete CF_ACCESS_CLIENT_SECRET from proxy.env' sent me looking for a file that does not exist; say 'delete the key from the Worker env bindings (the live getPlatformProxy env object, bff-010 precedent)'.",
    "State in FIXTURES that recording the upstream response status is allowed: it is not a credential value, and it is the single field that separates 'origin refused us' from 'the response leg was corrupted' when a hop misbehaves."
  ]
}
```
