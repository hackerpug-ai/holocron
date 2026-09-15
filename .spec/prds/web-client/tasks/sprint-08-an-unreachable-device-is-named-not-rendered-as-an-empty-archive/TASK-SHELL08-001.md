# TASK: SHELL08-001 — device.status procedure with a 3s probe and a classified device-failure taxonomy

> **Sprint:** [sprint-08-an-unreachable-device-is-named-not-rendered-as-an-empty-archive](./SPRINT.md)
> **AGENT:** planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> Status: ✅ Completed

Commit: 1ecb09381466046497b35786fe6804b12b2ccb60
> **POINTS:** 3 · **TYPE:** INFRA · **WAVE:** A · **STATUS:** Backlog · **PRIORITY:** P0
> **PROPOSED-BY:** trpc-planner · **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> (validated: validate_scenario.py — zero CRITICAL/HIGH; flow closure — owned/verified)

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- MUST: Every procedure declares explicit .input() — device.status uses z.object({}) even though it takes no input
- MUST: The probe is a plain fetch against GET ${ORIGIN_BASE_URL}/health — the MCP SDK is never imported by server/device/status.ts
- MUST: classifyDeviceFailure() replaces deviceFailure() at EVERY call site in server/device/mcp.ts — no residual single-collapse path
- MUST: The lane runs against a run-scoped PRIVATE Postgres 18 cluster seeded by the real holo seed:e2e --reset --json (self-reports documents:19) — DATABASE_URL never points at the shared :5432 holocron_nonprod (e2e seed-collision rule)
- MUST: Sign-in goes through the real mounted /api/auth sign-up + sign-in routes and the minted session cookie — no cookie injection
- MUST: The auth_failed transport input is the REAL deployed zone's 403 text/html (https://origin-docs.holocrnlib.com/health) — the Access error page is fetched live, never synthesized

- NEVER: Never resolve a failed documents.list with a 200 empty array (FR-BFF-08's forbidden masquerade)
- NEVER: Never let device.status reject on device failure — it reports the failure in-band
- NEVER: Never touch server/trpc/trpc.ts's errorFormatter (FROZEN — the client shape keeps stripping cause/diagnostics)
- NEVER: Never leak device internals (URLs, errno, Access headers, stack) into any client-visible message
- NEVER: Never mock fetch, the MCP client, or the origin in the lane — every mapping is exercised against a real transport outcome

- STRICTLY: bun:test lane at packages/web/e2e/sprint-08/bff-005-device-status.test.mjs following the bff-003 boot shape (initdb/pg18 → seed → wire capture → origin → getPlatformProxy → migrations → route modules over Bun.serve loopback → real sign-in)
- STRICTLY: RED before GREEN: the lane is written first and fails on the unmounted device router before any implementation lands
- STRICTLY: Process-group kill of all spawned children in afterAll (the seed-collision rule's kill discipline)

## SPECIFICATION

**Objective:** Give the operator BFF an honest device-failure taxonomy: a 3-second reachability probe exposed as device.status (the only device-touching procedure that resolves on failure) and a classified error taxonomy for every other device hop, so an unreachable device is NAMED (TIMEOUT / SERVICE_UNAVAILABLE / BAD_GATEWAY) instead of collapsing into one opaque INTERNAL_SERVER_ERROR after the full 10s budget.

**Success state:** Gate steps 1 and 2 of SPRINT.md are green: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` exits 0 with every mapping case passing (dead port → unreachable with latencyMs; black hole → probe ≤3500ms while documents.list rejects TIMEOUT ≥9000ms; deployed-zone 403 text/html → auth_failed; failing_dependency → degraded reachable:true; documents.list dead port → SERVICE_UNAVAILABLE never a 200 []; unauthenticated → 401), and `curl -sS -m 8 -o /dev/null -w '%{http_code} %{content_type}\n' https://origin-docs.holocrnlib.com/health` answers exactly '403 text/html'.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — dead-port probe resolves unreachable with measured latencyMs

**GIVEN** the bff-005 lane is booted (live_origin fixture) and ORIGIN_BASE_URL is pointed at dead_port  
**WHEN** the signed-in operator calls POST /api/trpc/device.status over real HTTP  
**THEN** the procedure RESOLVES (HTTP 200, result.data present) with reachable exactly false, state exactly 'unreachable', a numeric latencyMs ≥ 0 measured across the real refused connect, and a checkedAt timestamp — never an error envelope

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| Test function | `SHELL08-001/dead-port probe resolves unreachable with measured latencyMs` |
| Tier | `integration` |
| Verification service | `the bff-005 lane: private pg18 Postgres, real Hono origin + wire capture, wrangler getPlatformProxy workerd D1, real BetterAuth sign-in, real /api/trpc route modules over loopback HTTP` |
| Surface policy | `n/a (not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/dead-port probe resolves unreachable with measured latencyMs"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: the bff-005 lane over a real refused TCP connect
- **negative control** — would fail if: - probeDeviceHealth is stubbed to always return ok (the canned-probe fake)
- the probe is built on the MCP SDK so a dead port burns the 10s budget and rejects instead of resolving quickly
- state is collapsed to a boolean so 'unreachable' and 'auth_failed' are indistinguishable
- device.status rejects like every other device procedure (the resolving-only-on-this-probe contract broken)
- **evidence**: api_response (capture required: True)
- **case 1** — start `dead_port`: signed_in_operator → - point ORIGIN_BASE_URL at the dead port
- POST /api/trpc/device.status with the minted session cookie and body {}
  - must_observe:   * HTTP status 200
  * "reachable":false
  * "state":"unreachable"
  * latencyMs is a number ≥ 0
  * checkedAt starts with "20" and contains "T" (ISO-8601 instant)
  - must_not_observe:   * "state":"ok"
  * "state":"auth_failed"
  * an "error" envelope
  * "reachable":true
  * latencyMs exactly 0 with no measured connect (a canned-instant stub)

</details>

### AC-2 — black-hole budget split — probe ≤3500ms while documents.list rejects TIMEOUT ≥9000ms

**GIVEN** the lane is booted and ORIGIN_BASE_URL is pointed at blackhole_listener (a real TCP socket that accepts and never answers)  
**WHEN** device.status and documents.list are called concurrently against the same black hole  
**THEN** device.status resolves 'unreachable' with latencyMs ≤ 3500 (the 3s abort plus overhead) while documents.list REJECTS with error.data.code exactly 'TIMEOUT' at ≥ 9000ms elapsed (the 10s DEVICE_TIMEOUT_MS budget) — the two budgets are structurally independent

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| Test function | `SHELL08-001/black-hole budget split — probe <=3500ms, documents.list TIMEOUT >=9000ms` |
| Tier | `integration` |
| Verification service | `the bff-005 lane against a real silent TCP socket with real wall-clock timing` |
| Surface policy | `n/a (not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/black-hole budget split"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: the bff-005 lane: real black-hole TCP listener, real abort budgets, Date.now() wall clock
- **negative control** — would fail if: - the probe shares the documents 10s budget (both legs resolve/reject at ~10s — the budget split is the assertion)
- latencyMs is computed from a fake timer instead of the real clock (a mocked-timer probe)
- classifyDeviceFailure maps AbortError/TimeoutError to SERVICE_UNAVAILABLE instead of TIMEOUT (the taxonomy leg)
- documents.list resolves or answers before 9000ms (a shortened or stubbed MCP connect)
- **evidence**: stdout (capture required: True)
- **case 1** — start `blackhole_listener`: signed_in_operator → - point ORIGIN_BASE_URL at the black-hole listener
- start device.status and documents.list concurrently
- record wall-clock elapsed for both
  - must_observe:   * device.status resolves "state":"unreachable"
  * device.status latencyMs ≤ 3500
  * documents.list error.data.code "TIMEOUT"
  * documents.list elapsed ≥ 9000
  - must_not_observe:   * device.status latencyMs > 3500
  * documents.list error.data.code "SERVICE_UNAVAILABLE"
  * documents.list error.data.code "INTERNAL_SERVER_ERROR"
  * documents.list resolving with any 200 data
  * device.status answering "reachable":true (the healthy-origin start signature)
  * probe latencyMs 0 (an unmeasured canned instant)

</details>

### AC-3 — auth_failed on the real deployed zone's 403 text/html (and on missing ORIGIN_BASE_URL)

**GIVEN** the lane is booted; the real deployed zone https://origin-docs.holocrnlib.com answers unauthenticated GET /health with 403 text/html (Cloudflare Access error page — gate step 2's curl input)  
**WHEN** ORIGIN_BASE_URL is pointed at the real deployed zone (no Access credentials in the lane env, matching the operator-visible failure) and device.status is called; separately, documents.list is called against the same zone (/mcp also answers 403 Access HTML); separately, ORIGIN_BASE_URL is unset  
**THEN** device.status resolves {reachable:false, state:'auth_failed'} against the real zone; documents.list against the zone REJECTS with error.data.code 'BAD_GATEWAY' and message exactly 'The device refused this connection'; the unset-ORIGIN_BASE_URL leg also resolves {reachable:false, state:'auth_failed'} — the device ANSWERED and refused us, which is never 'unreachable'

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| Test function | `SHELL08-001/deployed-zone 403 text/html resolves auth_failed` |
| Tier | `integration` |
| Verification service | `the real deployed Cloudflare zone https://origin-docs.holocrnlib.com (live 403 text/html Access page) plus the lane's mounted /api/trpc over loopback HTTP` |
| Surface policy | `n/a (not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/deployed-zone 403 text/html resolves auth_failed"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: live deployed zone + lane BFF
- **negative control** — would fail if: - auth_failed is collapsed into unreachable (the zone ANSWERS — the states must stay distinct)
- the 403 is classified from a synthesized fixture instead of the real zone (a canned-HTML classifier would pass a mock and fail the real Access page's shape)
- the /mcp 403 maps to SERVICE_UNAVAILABLE or INTERNAL_SERVER_ERROR instead of BAD_GATEWAY (the refused-connection taxonomy leg)
- a redirect from the zone is followed (redirect:'manual' missing — the probe would chase the Access login and misclassify)
- **evidence**: api_response (capture required: True)
- **case 1** — start `deployed_zone`: signed_in_operator → - point ORIGIN_BASE_URL at https://origin-docs.holocrnlib.com
- POST /api/trpc/device.status
- POST /api/trpc/documents.list against the same zone
  - must_observe:   * device.status HTTP 200 with "state":"auth_failed"
  * "reachable":false
  * documents.list error.data.code "BAD_GATEWAY"
  * documents.list message exactly "The device refused this connection"
  - must_not_observe:   * "state":"unreachable"
  * "state":"degraded"
  * "reachable":true (the healthy-origin start signature)
  * any Access page fragment, zone URL, or header name inside any client-visible payload
  * latencyMs 0 (a canned unmeasured response)
- **case 2** — start `live_origin`: signed_in_operator → - unset ORIGIN_BASE_URL in the lane env
- POST /api/trpc/device.status
  - must_observe:   * HTTP 200
  * "state":"auth_failed"
  * "reachable":false
  - must_not_observe:   * an "error" envelope
  * "state":"unreachable"
  * "reachable":true (the healthy-origin start signature)
  * latencyMs 0 (a canned unmeasured response)

</details>

### AC-4 — degraded-but-reachable — a 200 /health with a failing dependency maps to state 'degraded', reachable true, and NEVER banners

**GIVEN** the lane is booted and ORIGIN_BASE_URL is pointed at degraded_health_responder (a real loopback HTTP server answering GET /health with 200 application/json {"status":"degraded","failing_dependency":"fleet"})  
**WHEN** the signed-in operator calls POST /api/trpc/device.status  
**THEN** the procedure resolves {reachable:true, state:'degraded'} with a latencyMs — the device answered HTTP, so it is reachable; only its self-reported health is not 'ok'. A failing dependency must never surface as 'unreachable' (the banner state SHELL08-002/004 render on)

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| Test function | `SHELL08-001/failing_dependency answers degraded reachable true` |
| Tier | `integration` |
| Verification service | `the bff-005 lane against a real answering HTTP server carrying a real degraded health body` |
| Surface policy | `n/a (not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/failing_dependency answers degraded reachable true"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: lane BFF + real loopback degraded-health HTTP responder
- **negative control** — would fail if: - any non-'ok' 2xx body is mapped to 'unreachable' (a failing dependency would then raise the asleep banner — exactly the false alarm this taxonomy exists to kill)
- reachable is hardcoded false outside the 'ok' state
- the probe requires body.status==='ok' AND nothing else, folding 'degraded' into 'auth_failed'
- the classifier inspects only the HTTP status and ignores the body (state would be 'ok' — a lying probe)
- **evidence**: api_response (capture required: True)
- **case 1** — start `degraded_health_responder`: signed_in_operator → - point ORIGIN_BASE_URL at the degraded responder
- POST /api/trpc/device.status
  - must_observe:   * HTTP 200
  * "reachable":true
  * "state":"degraded"
  * latencyMs is a number ≥ 0
  - must_not_observe:   * "state":"unreachable"
  * "state":"auth_failed"
  * "reachable":false
  * an "error" envelope
  * latencyMs 0 with no measured round trip (a canned response)

</details>

### AC-5 — documents.list against a dead port rejects SERVICE_UNAVAILABLE — never INTERNAL_SERVER_ERROR, never a 200 empty array

**GIVEN** the lane is booted (real signed-in session, real 19-document seed behind a HEALTHY origin for calibration) and ORIGIN_BASE_URL is then pointed at dead_port  
**WHEN** the signed-in operator calls POST /api/trpc/documents.list against the dead port  
**THEN** the call REJECTS with HTTP 503, error.data.code exactly 'SERVICE_UNAVAILABLE', message exactly 'The device is not answering' (the connect-level refusal leg of classifyDeviceFailure) — the response carries NO documents key, NO result.data, and never HTTP 200 with documents:[] (FR-BFF-08's forbidden empty-archive masquerade)

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| Test function | `SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE never a 200 empty array` |
| Tier | `integration` |
| Verification service | `the bff-005 lane: real MCP client over a real refused TCP connect, real /api/trpc envelope` |
| Surface policy | `n/a (not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: lane BFF over a real ECONNREFUSED
- **negative control** — would fail if: - the old single-collapse deviceFailure() survives anywhere (connect refusal would still surface as INTERNAL_SERVER_ERROR)
- a 200 with "documents":[] stands in for the failed hop (the empty-array-on-failure masquerade FR-BFF-08 forbids)
- the message carries device internals (URL, errno, 'ECONNREFUSED') instead of the calm literal
- classifyDeviceFailure maps connect-level to TIMEOUT or BAD_GATEWAY (wrong taxonomy leg)
- **evidence**: api_response (capture required: True)
- **case 1** — start `dead_port`: signed_in_operator → - calibrate: documents.list against the healthy origin returns 19 rows
- point ORIGIN_BASE_URL at the dead port
- POST /api/trpc/documents.list
  - must_observe:   * HTTP status 503
  * error.data.code "SERVICE_UNAVAILABLE"
  * message exactly "The device is not answering"
  - must_not_observe:   * HTTP 200
  * "documents":[]
  * error.data.code "INTERNAL_SERVER_ERROR"
  * the raw text containing "documents"
  * any URL or errno in the payload

</details>

### AC-6 — protectedProcedure — unauthenticated device.status answers 401 with zero device probes

**GIVEN** the lane is booted with the healthy origin behind the wire capture and NO session cookie on the caller  
**WHEN** POST /api/trpc/device.status is called unauthenticated  
**THEN** the response is HTTP 401 with error.data.code 'UNAUTHORIZED' and error.data.httpStatus 401, and the wire capture's /health entry count is UNCHANGED — the session guard rejects before any probe is spent (the device round trip is never spent on a rejected caller)

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla` |
| Test file | `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| Test function | `SHELL08-001/unauthenticated device.status answers 401 with zero probes` |
| Tier | `integration` |
| Verification service | `the bff-005 lane: real protectedProcedure guard + real wire-capture /health counting` |
| Surface policy | `n/a (not a governed Playwright spec)` |
| Verify | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/unauthenticated device.status answers 401"` |

<details><summary>SCENARIO (validated: zero CRITICAL/HIGH)</summary>

- **tier**: integration · **topology**: single-node · **service**: lane BFF + real wire capture (JSONL /health entries)
- **negative control** — would fail if: - device.status is mounted on a publicProcedure (the structural guard this repo builds with — trpc.ts exports no publicProcedure)
- the probe runs before the session check (the /health count would move on a rejected caller)
- the 401 masquerades as a resolved reachable:false state (a static probe stub standing in for the auth rejection)
- **evidence**: api_response (capture required: True)
- **case 1** — start `live_origin`: anonymous_caller → - count /health entries in the wire-capture JSONL
- POST /api/trpc/device.status with NO cookie
- re-count /health entries
  - must_observe:   * HTTP status 401
  * error.data.code "UNAUTHORIZED"
  * error.data.httpStatus 401
  * /health wire entries unchanged (delta 0)
  - must_not_observe:   * HTTP 200
  * any "reachable" field in the response
  * HTTP 404
  * /health wire delta > 0

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|---|---|---|---|
| TC-1 | device.status resolves (HTTP 200 with result.data) for every failure transport — dead port, black hole, deployed-zone 403, degraded body, missing ORIGIN_BASE_URL — it never rejects on device failure. | AC-1 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` |
| TC-2 | The probe's 3s budget is structurally independent of the 10s DEVICE_TIMEOUT_MS budget: black-hole probe latencyMs ≤ 3500 while concurrent documents.list rejects TIMEOUT at ≥ 9000ms elapsed. | AC-2 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/black-hole budget split"` |
| TC-3 | The real deployed zone's 403 text/html classifies auth_failed on /health and BAD_GATEWAY 'The device refused this connection' on /mcp — auth_failed is never collapsed into unreachable. | AC-3 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/deployed-zone 403 text/html resolves auth_failed"` |
| TC-4 | A 200 /health body that is not status 'ok' (failing_dependency fleet) maps to {reachable:true, state:'degraded'} — a failing dependency never surfaces as the banner-worthy 'unreachable'. | AC-4 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/failing_dependency answers degraded reachable true"` |
| TC-5 | documents.list against a dead port rejects 503 SERVICE_UNAVAILABLE with the calm literal message — never INTERNAL_SERVER_ERROR, never HTTP 200, never a documents key (FR-BFF-08). | AC-5 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE"` |
| TC-6 | Unauthenticated device.status answers 401 UNAUTHORIZED with zero /health probes spent (wire-capture delta 0). | AC-6 | `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/unauthenticated device.status answers 401"` |

## READING LIST (canonical pattern first)

- `packages/web/server/device/mcp.ts` lines 33, 60-62, 128-168 — DEVICE_TIMEOUT_MS 10_000 and the single-collapse deviceFailure() this task replaces with classifyDeviceFailure(); the fetch-wrapper shape (redirect manual + AbortSignal.timeout) the probe mirrors at 3s; every call site the classifier must reach
- `packages/web/server/trpc/trpc.ts` lines 13-28, 37-44 — The FROZEN errorFormatter (touch nothing here — it already strips cause/diagnostics) and the protectedProcedure guard device.status mounts on
- `packages/web/server/trpc/routers/_app.ts` lines 10-14 — The mount point: add `device: deviceRouter` beside documentsRouter
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` lines 1-128, 190-455 — [PRIMARY LANE PATTERN] The exact bff-005 boot shape: private pg18 cluster, real seed gate, wire capture, getPlatformProxy, Bun.serve loopback dispatch to the real route modules, real sign-up/sign-in, driveTrpc, process-group kill
- `.spec/prds/web-client/10-technical-requirements/04-api-design.md` lines 251-267 — The device.status contract: z.object({}) in, {reachable, state, latencyMs, checkedAt} out, REST GET /health with a 3000ms timeout, and the resolves-on-failure uniqueness clause

## GUARDRAILS

**WRITE-ALLOWED:**
- packages/web/server/device/status.ts (NEW)
- packages/web/server/trpc/routers/device.ts (NEW)
- packages/web/server/trpc/routers/_app.ts (MODIFY)
- packages/web/server/device/mcp.ts (MODIFY)
- packages/web/e2e/sprint-08/bff-005-device-status.test.mjs (NEW)

**WRITE-PROHIBITED:**
- packages/web/server/trpc/trpc.ts — errorFormatter FROZEN; the protectedProcedure guard is consumed, not edited
- packages/web/server/trpc/context.ts, packages/web/server/trpc/routers/documents.ts — SHELL07-006/008's, consumed read-only (documents.list's new rejection codes arrive through mcp.ts's classifier, not through the router)
- packages/web/lib/env.server.ts — getOriginBaseUrl/getOriginAccessHeaders consumed read-only
- packages/web/e2e/fixtures/origin-wire-capture.mjs — imported, never edited
- packages/web/e2e/sprint-07/** — landed lanes, frozen
- .spec/** — SPRINT.md/policy files owned by the sprint planner
- scripts/lib/e2e-web/** — harness owners' lane
- packages/web/app/**, packages/web/components/** — SHELL08-002/003/004's surface
- Any file not explicitly listed in write_allowed

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Pattern:** Probe/classify split: one short-budget transport probe (plain fetch, 3s abort, manual redirects) that always resolves into a four-state discriminable result, plus one classifier that maps every other device hop's transport failure onto a three-code calm taxonomy — the probe never touches the MCP SDK and the classifier never leaks transport facts past the frozen errorFormatter.

**Source:** bff-003 lane boot pattern (private pg18 + wire capture + getPlatformProxy + loopback route modules) and 04-api-design.md §device.status; taxonomy replaces mcp.ts's single-collapse deviceFailure() documented at SPRINT.md RED item (3)

**Anti-pattern:** The single-collapse deviceFailure() (every failure → opaque INTERNAL_SERVER_ERROR, no cause) — the exact code this task deletes; the 200 empty-documents masquerade (FR-BFF-08); probing /health through the MCP SDK's 10s budget; a canned/synthesized 403 fixture standing in for the real deployed zone

**References:** - packages/web/server/device/mcp.ts (the fetch-wrapper hardening idiom at :134-139 — redirect manual + AbortSignal.timeout — reused at 3_000 in the probe)
- packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs (the lane boot + driveTrpc + wire-counting calibration idiom)
- knowledge block: fetch adapter (Next.js) — device.status rides the same /api/trpc/[trpc] fetch-adapter mount; no new adapter or link is introduced by this task

**Interaction notes:**
- probeDeviceHealth reads ORIGIN_BASE_URL via getOriginBaseUrl() and attaches getOriginAccessHeaders() ONLY when the tuple is present — in the lane's zone leg the tuple is absent, which is precisely the operator-visible 403 condition being classified
- classifyDeviceFailure() is a pure mapper from caught transport facts (error name, HTTP status, content-type, body shape on /mcp) onto {code, message} — mcp.ts's fetch wrapper must stop swallowing the distinguishing facts before the classifier sees them; the wrapper currently erases everything into deviceFailure() at :156-159, so the error facts must flow to classifyDeviceFailure while the CLIENT shape stays stripped by the frozen errorFormatter
- SHELL08-002 consumes device.status to render the honest banner and SHELL08-004's locked flows consume the taxonomy's codes — this task lands the procedure and classifier only, no UI, no flow-spec edits

## AGENT INSTRUCTIONS (TDD Flow)

Follow the TDD flow per AC bead (red_first); RED evidence before GREEN; every AC's verify command is its GREEN proof.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. **RED evidence (per-AC)** — `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t "SHELL08-001/dead-port probe resolves unreachable with measured latencyMs"`
   - Expected: fails pre-implementation — the lane is written first and the device router is not mounted, so the call answers with no such procedure / a non-resolving shape; capture the failing output as RED evidence before writing status.ts/device.ts
1. **GREEN full lane (sprint gate step 1)** — `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs`
   - Expected: exit 0, all cases pass; stdout carries every mapping literal (unreachable/auth_failed/degraded/TIMEOUT budget split/SERVICE_UNAVAILABLE/401)
1. **real-zone auth_failed input (sprint gate step 2)** — `curl -sS -m 8 -o /dev/null -w '%{http_code} %{content_type}\n' https://origin-docs.holocrnlib.com/health`
   - Expected: exactly '403 text/html' — the transport outcome the lane's auth_failed leg must classify
1. **typecheck** — `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run typecheck`
   - Expected: exit 0 (the web-scoped typecheck — the root `pnpm run typecheck` excludes packages/web)
1. **lint** — `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web run lint`
   - Expected: exit 0
1. **scope compliance** — `cd /Users/justinrich/Projects/holocron && git diff --name-only`
   - Expected: ⊆ write_allowed (5 files: status.ts, device.ts, _app.ts, mcp.ts, bff-005-device-status.test.mjs — nothing else)

## AGENT ASSIGNMENT

- **planner**: `trpc-planner`
- **implementer**: `trpc-implementer` — Pure tRPC-triad lane: one new protectedProcedure (device.status), one new transport probe module (server/device/status.ts), one classifier rewrite in server/device/mcp.ts, one router mount in _app.ts — all inside the BFF the trpc triad owns. The taxonomy's observable (TIMEOUT vs SERVICE_UNAVAILABLE vs BAD_GATEWAY vs the four resolved probe states) is only provable over real transports, which is exactly the bff-003 lane pattern this repo already runs. Wave A because SHELL08-002 (probe-first /library) and SHELL08-004 (the lane spec + locked flows) consume the procedure and the classifier this task lands.
- **reviewer**: `trpc-reviewer`

## REVIEW CRITERIA

**Must pass:**
—

**Should verify:**
—

## DEPENDENCIES

- **depends_on**: —
- **blocks**: ['SHELL08-002', 'SHELL08-004']

**Boundary contracts:**
- No device-touching procedure other than device.status resolves on device failure — documents.list and every future device hop REJECTS through classifyDeviceFailure()
- unreachable and auth_failed are distinct resolved states — never collapsed into one another or into a boolean
- Error messages carry no device internals: no cause, no errno, no URL, no Access diagnostic — the three calm literals only
- Empty-array-on-failure forbidden (FR-BFF-08): a failed device hop never yields a 200 with documents:[]
- The 3s probe budget is structurally separate from the 10s DEVICE_TIMEOUT_MS documents budget

## NOTES

—

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "SHELL08-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "live_origin": {
   "description": "The bff-003 lane shape, re-provisioned run-scoped: private Postgres 18 cluster on an allocated 127.0.0.1 port, real holo seed:e2e --reset --json (documents:19, document_assets:6), real Hono origin (packages/platform/src/index.ts) behind the real wire-capture fixture, wrangler getPlatformProxy workerd D1 with the 0001 auth migrations, operator signed in through the real /api/auth routes, the real /api/trpc/[trpc] and /api/auth route modules served over a Bun.serve loopback — ORIGIN_BASE_URL pointed at the wire capture in front of the healthy origin",
   "seed_method": "cli",
   "records": [
    "private pg cluster (never shared :5432 holocron_nonprod) with seed report documents=19 document_assets=6",
    "origin /health answering 200 with body.status 'ok'",
    "session cookie minted by real sign-in for operator@holocron.local"
   ]
  },
  "dead_port": {
   "description": "An allocated 127.0.0.1 port with nothing listening (the allocatePort server closed after binding) — ORIGIN_BASE_URL pointed at http://127.0.0.1:{port} so every fetch and MCP connect gets a real ECONNREFUSED",
   "seed_method": "cli",
   "records": [
    "port bound then released before use",
    "no listener — connect refused"
   ]
  },
  "blackhole_listener": {
   "description": "A real TCP server (node:net createServer) that accepts connections and never writes a byte — the local hanging-tunnel equivalent; ORIGIN_BASE_URL pointed at it so both the probe and the MCP hop hang until their respective abort budgets fire",
   "seed_method": "cli",
   "records": [
    "socket accepts and stays silent",
    "no HTTP response ever sent"
   ]
  },
  "deployed_zone": {
   "description": "The real deployed tunnel origin https://origin-docs.holocrnlib.com — unauthenticated GET /health answers 403 text/html (Cloudflare Access error page), the real auth_failed transport input; same zone answers 403 Access HTML on /mcp for the BAD_GATEWAY documents.list leg",
   "seed_method": "public_api",
   "records": [
    "GET /health → 403 text/html (verified 2026-09-15, re-verified by gate step 2's curl)",
    "GET /mcp → 403 Access HTML"
   ]
  },
  "degraded_health_responder": {
   "description": "A real loopback node:http listener answering GET /health with 200 application/json {\"status\":\"degraded\",\"failing_dependency\":\"fleet\"} — a real answering HTTP server whose body is NOT status 'ok'; the code under test is the probe/classifier, the responder is the transport input fixture",
   "seed_method": "cli",
   "records": [
    "200 application/json",
    "body {\"status\":\"degraded\",\"failing_dependency\":\"fleet\"}"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "primary": false,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/bff-005-device-status.test.mjs",
   "test_function": "SHELL08-001/dead-port probe resolves unreachable with measured latencyMs",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/dead-port probe resolves unreachable with measured latencyMs\"",
   "test_tier": "integration",
   "verification_service": "the bff-005 lane: private pg18 Postgres, real Hono origin + wire capture, wrangler getPlatformProxy workerd D1, real BetterAuth sign-in, real /api/trpc route modules over loopback HTTP",
   "unit_test_justified": null,
   "surface_policy": "n/a (not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "the bff-005 lane over a real refused TCP connect",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "probeDeviceHealth is stubbed to always return ok (the canned-probe fake)",
      "the probe is built on the MCP SDK so a dead port burns the 10s budget and rejects instead of resolving quickly",
      "state is collapsed to a boolean so 'unreachable' and 'auth_failed' are indistinguishable",
      "device.status rejects like every other device procedure (the resolving-only-on-this-probe contract broken)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "dead_port",
      "action": {
       "actor": "signed_in_operator",
       "steps": [
        "point ORIGIN_BASE_URL at the dead port",
        "POST /api/trpc/device.status with the minted session cookie and body {}"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status 200",
        "\"reachable\":false",
        "\"state\":\"unreachable\"",
        "latencyMs is a number ≥ 0",
        "checkedAt starts with \"20\" and contains \"T\" (ISO-8601 instant)"
       ],
       "must_not_observe": [
        "\"state\":\"ok\"",
        "\"state\":\"auth_failed\"",
        "an \"error\" envelope",
        "\"reachable\":true",
        "latencyMs exactly 0 with no measured connect (a canned-instant stub)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the bff-005 lane is booted (live_origin fixture) and ORIGIN_BASE_URL is pointed at dead_port WHEN the signed-in operator calls POST /api/trpc/device.status over real HTTP THEN the procedure RESOLVES (HTTP 200, result.data present) with reachable exactly false, state exactly 'unreachable', a numeric latencyMs ≥ 0 measured across the real refused connect, and a checkedAt timestamp — never an error envelope",
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "primary": false,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/bff-005-device-status.test.mjs",
   "test_function": "SHELL08-001/black-hole budget split — probe <=3500ms, documents.list TIMEOUT >=9000ms",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/black-hole budget split\"",
   "test_tier": "integration",
   "verification_service": "the bff-005 lane against a real silent TCP socket with real wall-clock timing",
   "unit_test_justified": null,
   "surface_policy": "n/a (not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "the bff-005 lane: real black-hole TCP listener, real abort budgets, Date.now() wall clock",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the probe shares the documents 10s budget (both legs resolve/reject at ~10s — the budget split is the assertion)",
      "latencyMs is computed from a fake timer instead of the real clock (a mocked-timer probe)",
      "classifyDeviceFailure maps AbortError/TimeoutError to SERVICE_UNAVAILABLE instead of TIMEOUT (the taxonomy leg)",
      "documents.list resolves or answers before 9000ms (a shortened or stubbed MCP connect)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "blackhole_listener",
      "action": {
       "actor": "signed_in_operator",
       "steps": [
        "point ORIGIN_BASE_URL at the black-hole listener",
        "start device.status and documents.list concurrently",
        "record wall-clock elapsed for both"
       ]
      },
      "end_state": {
       "must_observe": [
        "device.status resolves \"state\":\"unreachable\"",
        "device.status latencyMs ≤ 3500",
        "documents.list error.data.code \"TIMEOUT\"",
        "documents.list elapsed ≥ 9000"
       ],
       "must_not_observe": [
        "device.status latencyMs > 3500",
        "documents.list error.data.code \"SERVICE_UNAVAILABLE\"",
        "documents.list error.data.code \"INTERNAL_SERVER_ERROR\"",
        "documents.list resolving with any 200 data",
        "device.status answering \"reachable\":true (the healthy-origin start signature)",
        "probe latencyMs 0 (an unmeasured canned instant)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the lane is booted and ORIGIN_BASE_URL is pointed at blackhole_listener (a real TCP socket that accepts and never answers) WHEN device.status and documents.list are called concurrently against the same black hole THEN device.status resolves 'unreachable' with latencyMs ≤ 3500 (the 3s abort plus overhead) while documents.list REJECTS with error.data.code exactly 'TIMEOUT' at ≥ 9000ms elapsed (the 10s DEVICE_TIMEOUT_MS budget) — the two budgets are structurally independent",
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "primary": false,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/bff-005-device-status.test.mjs",
   "test_function": "SHELL08-001/deployed-zone 403 text/html resolves auth_failed",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/deployed-zone 403 text/html resolves auth_failed\"",
   "test_tier": "integration",
   "verification_service": "the real deployed Cloudflare zone https://origin-docs.holocrnlib.com (live 403 text/html Access page) plus the lane's mounted /api/trpc over loopback HTTP",
   "unit_test_justified": null,
   "surface_policy": "n/a (not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "live deployed zone + lane BFF",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "auth_failed is collapsed into unreachable (the zone ANSWERS — the states must stay distinct)",
      "the 403 is classified from a synthesized fixture instead of the real zone (a canned-HTML classifier would pass a mock and fail the real Access page's shape)",
      "the /mcp 403 maps to SERVICE_UNAVAILABLE or INTERNAL_SERVER_ERROR instead of BAD_GATEWAY (the refused-connection taxonomy leg)",
      "a redirect from the zone is followed (redirect:'manual' missing — the probe would chase the Access login and misclassify)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "deployed_zone",
      "action": {
       "actor": "signed_in_operator",
       "steps": [
        "point ORIGIN_BASE_URL at https://origin-docs.holocrnlib.com",
        "POST /api/trpc/device.status",
        "POST /api/trpc/documents.list against the same zone"
       ]
      },
      "end_state": {
       "must_observe": [
        "device.status HTTP 200 with \"state\":\"auth_failed\"",
        "\"reachable\":false",
        "documents.list error.data.code \"BAD_GATEWAY\"",
        "documents.list message exactly \"The device refused this connection\""
       ],
       "must_not_observe": [
        "\"state\":\"unreachable\"",
        "\"state\":\"degraded\"",
        "\"reachable\":true (the healthy-origin start signature)",
        "any Access page fragment, zone URL, or header name inside any client-visible payload",
        "latencyMs 0 (a canned unmeasured response)"
       ]
      }
     },
     {
      "start_ref": "live_origin",
      "action": {
       "actor": "signed_in_operator",
       "steps": [
        "unset ORIGIN_BASE_URL in the lane env",
        "POST /api/trpc/device.status"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP 200",
        "\"state\":\"auth_failed\"",
        "\"reachable\":false"
       ],
       "must_not_observe": [
        "an \"error\" envelope",
        "\"state\":\"unreachable\"",
        "\"reachable\":true (the healthy-origin start signature)",
        "latencyMs 0 (a canned unmeasured response)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the lane is booted; the real deployed zone https://origin-docs.holocrnlib.com answers unauthenticated GET /health with 403 text/html (Cloudflare Access error page — gate step 2's curl input) WHEN ORIGIN_BASE_URL is pointed at the real deployed zone (no Access credentials in the lane env, matching the operator-visible failure) and device.status is called; separately, documents.list is called against the same zone (/mcp also answers 403 Access HTML); separately, ORIGIN_BASE_URL is unset THEN device.status resolves {reachable:false, state:'auth_failed'} against the real zone; documents.list against the zone REJECTS with error.data.code 'BAD_GATEWAY' and message exactly 'The device refused this connection'; the unset-ORIGIN_BASE_URL leg also resolves {reachable:false, state:'auth_failed'} — the device ANSWERED and refused us, which is never 'unreachable'",
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "primary": false,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/bff-005-device-status.test.mjs",
   "test_function": "SHELL08-001/failing_dependency answers degraded reachable true",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/failing_dependency answers degraded reachable true\"",
   "test_tier": "integration",
   "verification_service": "the bff-005 lane against a real answering HTTP server carrying a real degraded health body",
   "unit_test_justified": null,
   "surface_policy": "n/a (not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "lane BFF + real loopback degraded-health HTTP responder",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "any non-'ok' 2xx body is mapped to 'unreachable' (a failing dependency would then raise the asleep banner — exactly the false alarm this taxonomy exists to kill)",
      "reachable is hardcoded false outside the 'ok' state",
      "the probe requires body.status==='ok' AND nothing else, folding 'degraded' into 'auth_failed'",
      "the classifier inspects only the HTTP status and ignores the body (state would be 'ok' — a lying probe)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "degraded_health_responder",
      "action": {
       "actor": "signed_in_operator",
       "steps": [
        "point ORIGIN_BASE_URL at the degraded responder",
        "POST /api/trpc/device.status"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP 200",
        "\"reachable\":true",
        "\"state\":\"degraded\"",
        "latencyMs is a number ≥ 0"
       ],
       "must_not_observe": [
        "\"state\":\"unreachable\"",
        "\"state\":\"auth_failed\"",
        "\"reachable\":false",
        "an \"error\" envelope",
        "latencyMs 0 with no measured round trip (a canned response)"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the lane is booted and ORIGIN_BASE_URL is pointed at degraded_health_responder (a real loopback HTTP server answering GET /health with 200 application/json {\"status\":\"degraded\",\"failing_dependency\":\"fleet\"}) WHEN the signed-in operator calls POST /api/trpc/device.status THEN the procedure resolves {reachable:true, state:'degraded'} with a latencyMs — the device answered HTTP, so it is reachable; only its self-reported health is not 'ok'. A failing dependency must never surface as 'unreachable' (the banner state SHELL08-002/004 render on)",
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "primary": false,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/bff-005-device-status.test.mjs",
   "test_function": "SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE never a 200 empty array",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE\"",
   "test_tier": "integration",
   "verification_service": "the bff-005 lane: real MCP client over a real refused TCP connect, real /api/trpc envelope",
   "unit_test_justified": null,
   "surface_policy": "n/a (not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "lane BFF over a real ECONNREFUSED",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the old single-collapse deviceFailure() survives anywhere (connect refusal would still surface as INTERNAL_SERVER_ERROR)",
      "a 200 with \"documents\":[] stands in for the failed hop (the empty-array-on-failure masquerade FR-BFF-08 forbids)",
      "the message carries device internals (URL, errno, 'ECONNREFUSED') instead of the calm literal",
      "classifyDeviceFailure maps connect-level to TIMEOUT or BAD_GATEWAY (wrong taxonomy leg)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "dead_port",
      "action": {
       "actor": "signed_in_operator",
       "steps": [
        "calibrate: documents.list against the healthy origin returns 19 rows",
        "point ORIGIN_BASE_URL at the dead port",
        "POST /api/trpc/documents.list"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status 503",
        "error.data.code \"SERVICE_UNAVAILABLE\"",
        "message exactly \"The device is not answering\""
       ],
       "must_not_observe": [
        "HTTP 200",
        "\"documents\":[]",
        "error.data.code \"INTERNAL_SERVER_ERROR\"",
        "the raw text containing \"documents\"",
        "any URL or errno in the payload"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the lane is booted (real signed-in session, real 19-document seed behind a HEALTHY origin for calibration) and ORIGIN_BASE_URL is then pointed at dead_port WHEN the signed-in operator calls POST /api/trpc/documents.list against the dead port THEN the call REJECTS with HTTP 503, error.data.code exactly 'SERVICE_UNAVAILABLE', message exactly 'The device is not answering' (the connect-level refusal leg of classifyDeviceFailure) — the response carries NO documents key, NO result.data, and never HTTP 200 with documents:[] (FR-BFF-08's forbidden empty-archive masquerade)",
   "maps_to_ac": null
  },
  {
   "id": "AC-6",
   "primary": false,
   "flow_ref": "UC-SHELL-02/an-unreachable-device-is-named-on-both-destinations-and-retried-in-pla",
   "test_file": "packages/web/e2e/sprint-08/bff-005-device-status.test.mjs",
   "test_function": "SHELL08-001/unauthenticated device.status answers 401 with zero probes",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/unauthenticated device.status answers 401\"",
   "test_tier": "integration",
   "verification_service": "the bff-005 lane: real protectedProcedure guard + real wire-capture /health counting",
   "unit_test_justified": null,
   "surface_policy": "n/a (not a governed Playwright spec)",
   "scenario": {
    "tier": "integration",
    "test_tier": "integration",
    "verification_service": "lane BFF + real wire capture (JSONL /health entries)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "device.status is mounted on a publicProcedure (the structural guard this repo builds with — trpc.ts exports no publicProcedure)",
      "the probe runs before the session check (the /health count would move on a rejected caller)",
      "the 401 masquerades as a resolved reachable:false state (a static probe stub standing in for the auth rejection)"
     ]
    },
    "evidence": {
     "artifact_type": "api_response",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "live_origin",
      "action": {
       "actor": "anonymous_caller",
       "steps": [
        "count /health entries in the wire-capture JSONL",
        "POST /api/trpc/device.status with NO cookie",
        "re-count /health entries"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status 401",
        "error.data.code \"UNAUTHORIZED\"",
        "error.data.httpStatus 401",
        "/health wire entries unchanged (delta 0)"
       ],
       "must_not_observe": [
        "HTTP 200",
        "any \"reachable\" field in the response",
        "HTTP 404",
        "/health wire delta > 0"
       ]
      }
     }
    ]
   },
   "type": "acceptance_criterion",
   "description": "GIVEN the lane is booted with the healthy origin behind the wire capture and NO session cookie on the caller WHEN POST /api/trpc/device.status is called unauthenticated THEN the response is HTTP 401 with error.data.code 'UNAUTHORIZED' and error.data.httpStatus 401, and the wire capture's /health entry count is UNCHANGED — the session guard rejects before any probe is spent (the device round trip is never spent on a rejected caller)",
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "device.status resolves (HTTP 200 with result.data) for every failure transport — dead port, black hole, deployed-zone 403, degraded body, missing ORIGIN_BASE_URL — it never rejects on device failure.",
   "maps_to_ac": "AC-1",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The probe's 3s budget is structurally independent of the 10s DEVICE_TIMEOUT_MS budget: black-hole probe latencyMs ≤ 3500 while concurrent documents.list rejects TIMEOUT at ≥ 9000ms elapsed.",
   "maps_to_ac": "AC-2",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/black-hole budget split\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The real deployed zone's 403 text/html classifies auth_failed on /health and BAD_GATEWAY 'The device refused this connection' on /mcp — auth_failed is never collapsed into unreachable.",
   "maps_to_ac": "AC-3",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/deployed-zone 403 text/html resolves auth_failed\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A 200 /health body that is not status 'ok' (failing_dependency fleet) maps to {reachable:true, state:'degraded'} — a failing dependency never surfaces as the banner-worthy 'unreachable'.",
   "maps_to_ac": "AC-4",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/failing_dependency answers degraded reachable true\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "documents.list against a dead port rejects 503 SERVICE_UNAVAILABLE with the calm literal message — never INTERNAL_SERVER_ERROR, never HTTP 200, never a documents key (FR-BFF-08).",
   "maps_to_ac": "AC-5",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/documents.list dead-port rejects SERVICE_UNAVAILABLE\""
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "Unauthenticated device.status answers 401 UNAUTHORIZED with zero /health probes spent (wire-capture delta 0).",
   "maps_to_ac": "AC-6",
   "verify": "cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-08/bff-005-device-status.test.mjs -t \"SHELL08-001/unauthenticated device.status answers 401\""
  }
 ]
}
-->

## Handoff

```json
{
  "task": "SHELL08-001",
  "commit_sha": "1ecb09381466046497b35786fe6804b12b2ccb60",
  "done": "SHELL08-001 landed device.status as a protectedProcedure with explicit z.object({}) input at packages/web/server/trpc/routers/device.ts:13, mounted beside documents in packages/web/server/trpc/routers/_app.ts:11, backed by probeDeviceHealth (packages/web/server/device/status.ts:50) — a plain fetch (no MCP SDK import) against GET ${ORIGIN_BASE_URL}/health with a 3s abort budget, redirect:'manual', and Access headers attached only when the credential tuple exists, which always resolves a four-state {reachable, state, latencyMs, checkedAt} contract (ok / degraded / auth_failed / unreachable) and never rejects on device failure; packages/web/server/device/mcp.ts now routes every failure through classifyDeviceFailure (mcp.ts:72) fed by transportFacts (mcp.ts:118), deleting the single-collapse deviceFailure and mapping TIMEOUT 'The device took too long to answer', SERVICE_UNAVAILABLE/503 'The device is not answering', and BAD_GATEWAY/502 'The device refused this connection' plus classified bad_response and misconfigured legs; the bff-005 lane packages/web/e2e/sprint-08/bff-005-device-status.test.mjs proves all six ACs over real transports (private pg18 + real seed 19 docs, real origin behind the real wire capture, real sign-in, real route modules over loopback HTTP) with RED 0/6 evidence at .tmp/SHELL08-001/cycle-1/red/ and GREEN 6/6 at cycle-1/green/, merged to main as 0a20d2e432ec4db9f6b8c981676ce29e952c9b11.",
  "deviations": [
    "The task pinned only two calm literals, so the TIMEOUT leg reads 'The device took too long to answer' and the non-transport legs got their own internals-free literals (bad_response → BAD_GATEWAY 'The device sent a response we could not read'; misconfigured → INTERNAL_SERVER_ERROR 'The device connection is not configured').",
    "AC-6's lane strengthens the AC: the /health wire-count zero is trusted only after a calibrated authenticated probe moves the count, and the calibration asserts reachable:true with state in {ok,degraded} instead of literal 'ok' because the real origin self-reports degraded with the fleet down (gate step 1's own wording).",
    "AC-5's 'raw text containing documents' must_not is asserted on the quoted '\"documents\"' payload key (bff-003 precedent) because the tRPC error envelope legitimately carries the metadata key \"path\":\"documents.list\".",
    "pnpm install --frozen-lockfile was run to bootstrap the worktree's node_modules (environment setup, no tracked-file change)."
  ],
  "concerns": [
    "probeDeviceHealth maps ANY 2xx whose body is not status:'ok' — including a non-JSON or HTML 200 — to {reachable:true, state:'degraded'}, so a future endpoint that answers 200 with a lying body reads degraded rather than auth_failed; acceptable today, worth remembering if /health's contract ever changes.",
    "transportFacts classifies by elimination and depends on the MCP SDK's unusual convention that StreamableHTTPError carries the HTTP status as its numeric .code (no .status, no .name) — an SDK upgrade that changes that shape would silently demote refused-by-device to the bad_response literal (same BAD_GATEWAY code, different message).",
    "Bun-specific facts are load-bearing: Bun 1.4.2 connect-refused is a TypeError coded 'ConnectionRefused' and aborts are DOMException TimeoutError; the walk also covers Node-style cause.code 'ECONNREFUSED' and AbortError names, but a runtime shift should be re-proven empirically.",
    "By AC-3's contract a MISSING ORIGIN_BASE_URL resolves auth_failed — deliberately conflating 'binding absent' with 'Access refused'; SHELL08-002's unauthorized copy must not claim the tunnel answered."
  ],
  "findings": [
    "The real Hono origin on this machine answers /health with 200 status:'degraded' (fleet not started), not 'ok' — any future lane or gate step asserting literal state 'ok' against the healthy origin will false-fail; reachable:true with state in {ok,degraded} is the honest healthy signature.",
    "MCP SDK 1.30.0's StreamableHTTPError (node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js:13) carries the HTTP status as numeric .code and sets no .name, so error-chain walks must check name BEFORE numeric .code because DOMException TimeoutError also carries numeric .code 23.",
    "Empirical Bun 1.4.2 fetch facts: dead port rejects with TypeError code 'ConnectionRefused' (no ECONNREFUSED cause chain), black-hole abort rejects with DOMException TimeoutError at the budget deadline (+2ms observed).",
    "tRPC v11 maps the taxonomy to TIMEOUT→408, BAD_GATEWAY→502, SERVICE_UNAVAILABLE→503, and the lane pins those HTTP statuses as evidence.",
    "macOS SysV shared-memory segments orphaned by SIGKILL'd lane Postgres accumulate past kern.sysv.shmmni=32 and break later lane boots with initdb 'shared memory IDs have been taken' — 31 unattached orphans had to be reaped mid-run (no live postgres existed) before the focused GREEN verifies would boot."
  ],
  "scope_impact": [
    {"target": "SHELL08-002", "found": "device.status is live at POST /api/trpc/device.status with the four-state contract and a 3s budget.", "change": "Render the banner from state: only 'unreachable' is the asleep banner, 'auth_failed' (including missing ORIGIN_BASE_URL) gets the distinct unauthorized render, and 'degraded' (reachable:true) must never raise the asleep banner."},
    {"target": "SHELL08-004", "found": "Gate step 1's live-origin wording (reachable:true, state in {ok,degraded}) and step 2's curl (re-verified this session as exactly '403 text/html') both match reality.", "change": "Keep the {ok,degraded} wording verbatim when the gate is re-run; a literal 'ok' assertion would false-fail on this machine."},
    {"target": "ROADMAP", "found": "The bff-005 lane (private pg18 + real transports + calibrated wire counting) is a reusable BFF-level verification idiom landed at packages/web/e2e/sprint-08/bff-005-device-status.test.mjs.", "change": "Future BFF tasks can extend this lane instead of booting new ones, subject to the SysV shared-memory pre-boot reap noted above."}
  ],
  "feedback": [
    "The per-AC RED protocol (six focused -t runs) costs six full lane boots; the full-lane run already exercises every AC, so sanction one full-lane RED plus a single focused sample for tasks whose failures share one boot.",
    "AC-6 as written permits a meaningless 0→0 wire-delta on a cold capture — write the calibration requirement (a known request must move the count before any zero is trusted) into the AC itself next time.",
    "AC-5's must_not 'the raw text containing \"documents\"' is unimplementable literally against a tRPC envelope that carries data.path; phrase such negatives as exact payload-key checks.",
    "The task was otherwise exceptionally runnable: exact test-function strings made -t filtering reliable, the reading-list line numbers were accurate at HEAD, and the fixture contract block predicted every transport's observable behavior."
  ]
}
```
