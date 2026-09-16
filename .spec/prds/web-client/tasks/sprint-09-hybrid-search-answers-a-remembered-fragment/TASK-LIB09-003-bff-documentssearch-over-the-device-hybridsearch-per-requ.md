# LIB09-003 — BFF documents.search over the device hybrid_search: per-request MCP client, verbatim order, classified failures, and the T-LIB-018 five-query parity lane

> Sprint: [`sprint-09-hybrid-search-answers-a-remembered-fragment`](./SPRINT.md) · Sequence: 9 · Wave: C
> AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> POINTS: 5 · TYPE: FEATURE · STATUS: Backlog · PRIORITY: P1
> PROPOSED-BY: trpc-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Status: ✅ Completed

Commit: 04c57cf5039806377863f153b360f4af6a3d6fa4
> Validated: flow-closure exit 0 (2026-09-16) · validate_scenario zero CRITICAL · projection invariant PASS

## BACKGROUND



## CRITICAL CONSTRAINTS (Never tier)

- NEVER re-rank, re-order, filter, or merge device output — results, order, totalResults, and searchMethod leave the BFF exactly as the device produced them; any BFF-side sort/filter/merge breaks the T-LIB-018 parity lane by construction
- NEVER an empty-results 200 masquerade (FR-BFF-08) and never the device's ROLE_UNAVAILABLE text crossing the seam — every failure routes through classifyDeviceFailure's existing calm literals (TIMEOUT / SERVICE_UNAVAILABLE / BAD_GATEWAY / INTERNAL_SERVER_ERROR), consumed unmodified
- STRICTLY Zod-validate before any device round trip — query z.string().min(1).max(512), filters forwarded VERBATIM as hybrid_search tool arguments (the fusion settlement, PRD-verbatim 04-api-design.md:77); no filter interpretation, no Worker-side post-query filtering (risk #9)
- STRICTLY one per-request MCP client per search — fresh StreamableHTTPClientTransport with the timeout living in the custom fetch wrapper (the SDK overwrites requestInit.signal), redirect:'manual', close in finally; no module-scope client, no new dependency
- MUST fail closed on half-rows — a device row missing id/title/snippet/category/status/isPublic/updatedAt rejects as bad_response (classified BAD_GATEWAY), and the row id is always the document id, never the source _id

## SPECIFICATION

**Objective:** Add the BFF search hop for CAP-BFF-04 hop 1: a documents.search protectedProcedure whose resolver opens one per-request MCP client against the device hybrid_search tool with scope:'documents', forwards {query, limit, filters} verbatim, and maps the device rows 1:1 onto the PRD DocumentRow without re-ranking, re-ordering, filtering, or merging; prove it with the bff-009 bun lane over a private real stack whose T-LIB-018 parity block compares the app path against direct hybrid_search tools/calls through packages/web/scripts/lib/platform-mcp-call.mjs in throwing mode.

**Success state:** cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-09/bff-009-search.test.mjs exits 0 with every leg green: five parity queries with 0 id mismatches and 0 order mismatches against direct device calls (one filter-carrying query proving verbatim passthrough); the wire-capture sink showing ZERO /mcp round trips for the Zod-rejected over-512 query and exactly the one-tools/call handshake per accepted search; the dead-origin leg rejecting with the classified SERVICE_UNAVAILABLE/TIMEOUT code and never an empty-results 200; the half-row and isError legs failing closed BAD_GATEWAY with ROLE_UNAVAILABLE never in the client payload. pnpm --filter @holocron/web exec tsc --noEmit clean; git diff --name-only confined to the three write_allowed files.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — T-LIB-018 five-query parity — documents.search ids and order equal the direct hybrid_search tools/call

**GIVEN the bff-009 lane is booted on a private real stack (search_corpus_world seeded via the real seed CLI with the fleet preflighted at http://127.0.0.1:4545/v1/models listing an embed model; the real Hono origin behind the real wire-capture fixture under the lane's web-scoped key; wrangler getPlatformProxy + BetterAuth migrations; signed_in_operator holding a real session cookie), WHEN documents.search is driven over /api/trpc for the five fixed queries — (1) 'cost per token across providers' (the fragment gate query), (2) 'Batch size above 32 stops improving throughput on the smaller node' (the eleven-word exact-phrase gate query), (3) 'quarterly amphibian logistics' (no-match), (4) 'q' (single character), (5) 'batch "throughput":*' (hostile double-quote + colon-asterisk) — and each query is ALSO issued directly to the device through mcpCallTool (packages/web/scripts/lib/platform-mcp-call.mjs, throwOnError:true because its default die() is process.exit — fatal inside a test process) under the lane's web key with byte-identical arguments built from the same literal object ({query, limit, scope:'documents'}; the fragment query carries filters:{category:'research'} on BOTH sides to prove verbatim filter passthrough), THEN the app path's result id list AND its order are exactly equal to the direct call's for all five queries — mismatches === 0 — and totalResults and searchMethod equal the direct call's on every query; the no-match query returns {results:[], totalResults:0} cleanly on both sides without throw.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** private Postgres 18 + pgvector with the real 200-doc search corpus, real Hono origin serving real MCP hybrid_search, real LiteLLM fleet (:4545) for query-time embedding, workerd-local D1 + real BetterAuth session, real mounted /api/trpc route over real HTTP · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": true,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real seed CLI + real Postgres/origin/MCP hybrid_search + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
 "start_ref": "search_corpus_world",
 "cases": [
  {
   "start_ref": "search_corpus_world",
   "action": {
    "actor": "api_client",
    "steps": [
     "driveTrpc('documents.search', {query:'cost per token across providers', limit:20, filters:{category:'research'}}, sessionCookie) over the real mounted /api/trpc route",
     "driveTrpc('documents.search', {query:'Batch size above 32 stops improving throughput on the smaller node', limit:20}, sessionCookie)",
     "driveTrpc('documents.search', {query:'quarterly amphibian logistics', limit:20}, sessionCookie)",
     "driveTrpc('documents.search', {query:'q', limit:20}, sessionCookie)",
     "driveTrpc('documents.search', {query:'batch \"throughput\":*', limit:20}, sessionCookie)",
     "for each of the five, mcpCallTool({name:'hybrid_search', args:{query, limit:20, scope:'documents', filters-when-carried}, throwOnError:true}) against the same origin under the lane's web key"
    ]
   },
   "end_state": {
    "must_observe": [
     "5 queries compared, 0 id mismatches, 0 order mismatches (the lane evidence records \"queries\": 5, \"mismatches\": 0)",
     "the fragment query's result ids contain document 18's id ('Edge Inference Cost Curves') on BOTH the app path and the direct call",
     "searchMethod equals the direct call's value on every query ('hybrid')",
     "totalResults on every one of the 5 queries equals the direct call's totalResults integer, recorded per-query in the evidence artifact; totalResults mismatch count === 0",
     "the filter-carrying query ({filters:{category:'research'}}) returns only rows with category 'research' on both paths — set equality with the direct filtered call, row-set mismatch count === 0"
    ],
    "must_not_observe": [
     "any of the 5 queries whose app-path id order differs from the direct call's order",
     "an empty results array for the verbatim eleven-word query on either path",
     "a row id that is a source _id rather than the document id",
     "0 results for the verbatim eleven-word query on either path — the empty results array [] empty/start signature"
    ]
   }
  }
 ],
 "negative_control": {
  "would_fail_if": [
   "the BFF re-ranks, re-orders, filters, or merges the device rows (order diverges on at least one query)",
   "the app path calls a lexical-only or semantic-only endpoint instead of the real hybrid_search with scope:'documents'",
   "filters are interpreted or applied Worker-side instead of forwarded verbatim (the filter-carrying query's set diverges)",
   "the search is stubbed with a static or recency ordering disconnected from the query",
   "a device failure is masked by an empty-results 200 masquerade instead of the classified rejection"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true,
  "detail": "the lane writes parity evidence (per-query id lists app-vs-direct, mismatch counts, filter-passthrough record) to LIB09_003_EVIDENCE_DIR when set, mirroring SHELL08-001's writeEvidence"
 }
}
```
### AC-2 — Wire capture — one tools/call per accepted search, zero /mcp round trips on Zod rejection

**GIVEN the same booted lane with the wire-capture sink in front of the origin (the origin request log records only article|asset kinds, origin-request-log.ts:72 — the capture sink is the only honest /mcp channel; SHELL07-008 precedent), WHEN the capture is first calibrated by driving ONE direct mcpCallTool hybrid_search through the same capture (recording the POST /mcp count c of the initialize + tools/call handshake, asserted c >= 2) and then the signed-in operator performs exactly one accepted documents.search, THEN the /mcp POST delta is exactly c — one real tools/call, no double-search, no retry storm; and WHEN documents.search is called with a 513-character query (and, as the boundary sibling, an empty-string query), THEN tRPC rejects with code BAD_REQUEST and the /mcp POST delta is exactly 0 — Zod validation ran before any device round trip.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real wire-capture TCP pass-through in front of the real Hono origin (packages/web/e2e/fixtures/origin-wire-capture.mjs), real /api/trpc round trips · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real origin wire-capture fixture + real Hono origin + real BetterAuth session",
 "start_ref": "search_corpus_world",
 "cases": [
  {
   "start_ref": "search_corpus_world",
   "action": {
    "actor": "api_client",
    "steps": [
     "read the /mcp POST count from the wire log, then drive ONE direct mcpCallTool hybrid_search through the capture to calibrate the handshake count c (assert c >= 2: initialize + tools/call)",
     "driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie) exactly once",
     "driveTrpc('documents.search', {query:'x'.repeat(513), limit:20}, sessionCookie)",
     "driveTrpc('documents.search', {query:'', limit:20}, sessionCookie)"
    ]
   },
   "end_state": {
    "must_observe": [
     "accepted search: /mcp POST delta === c (the calibrated one-tools/call handshake count, c >= 2)",
     "over-512 query: tRPC error code 'BAD_REQUEST'",
     "over-512 query: /mcp POST delta === 0",
     "empty-string query: tRPC error code 'BAD_REQUEST' with /mcp POST delta === 0"
    ],
    "must_not_observe": [
     "any /mcp POST recorded for the Zod-rejected queries",
     "a 2c delta for one accepted search (a double search or retry storm)",
     "a 200 result payload on the rejected queries",
     "0 /mcp POSTs recorded for the Zod-rejected queries (the wire-log count reads 0 — the empty signature)"
    ]
   }
  }
 ],
 "negative_control": {
  "would_fail_if": [
   "Zod validation runs after the device hop (the rejected query burns a /mcp round trip)",
   "the resolver issues more than one tools/call per search (delta exceeds the calibrated handshake)",
   "the wire-capture channel is stubbed or the count fabricated without the direct-call calibration",
   "a device failure is masked by an empty-results 200 masquerade instead of a classified or BAD_REQUEST rejection"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true,
  "detail": "wire-log /mcp counts before/after each leg plus the calibration count, written to LIB09_003_EVIDENCE_DIR"
 }
}
```
### AC-3 — Dead-origin search rejects with the classified code, never an empty-results 200

**GIVEN the booted lane with a healthy-origin calibration first (one accepted documents.search proving the channel live), WHEN ORIGIN_BASE_URL is repointed to a dead port (bound then released — real connect refusal) and documents.search is called, THEN the response is HTTP 503 with tRPC code SERVICE_UNAVAILABLE and the calm literal 'The device is not answering', and no result payload; and WHEN ORIGIN_BASE_URL is repointed to a real black-hole TCP listener (accepts, never answers) and documents.search is called, THEN the response rejects with tRPC code TIMEOUT at >= 9000ms elapsed (the 10s DEVICE_TIMEOUT_MS budget); in BOTH legs the body never carries a results array, never says INTERNAL_SERVER_ERROR as a collapse, and never leaks device internals (no 127.0.0.1, no ECONNREFUSED).**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real dead port (connect refusal) + real black-hole TCP listener + real fetch path through the mounted /api/trpc route · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real refusal and black-hole transports against the real fetchDocumentSearch client path",
 "start_ref": "search_corpus_world",
 "cases": [
  {
   "start_ref": "search_corpus_world",
   "action": {
    "actor": "api_client",
    "steps": [
     "calibrate: one accepted documents.search against the healthy origin returns a real result payload",
     "setOriginBaseUrl(dead port); driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie)",
     "setOriginBaseUrl(black-hole listener); driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie)"
    ]
   },
   "end_state": {
    "must_observe": [
     "dead port: HTTP 503, tRPC code 'SERVICE_UNAVAILABLE', message 'The device is not answering'",
     "black hole: tRPC code 'TIMEOUT' with elapsed >= 9000ms",
     "both legs: body.result undefined"
    ],
    "must_not_observe": [
     "HTTP 200 (the empty-results 200 masquerade)",
     "the string \"results\" as a payload key on either failure leg",
     "tRPC code 'INTERNAL_SERVER_ERROR' (the single-collapse regression)",
     "'ECONNREFUSED' or '127.0.0.1' anywhere in the client payload"
    ]
   }
  }
 ],
 "negative_control": {
  "would_fail_if": [
   "an unreachable device is masked by an empty-results 200 masquerade instead of the classified rejection",
   "the old single-collapse path returns (connect refusal collapses into INTERNAL_SERVER_ERROR)",
   "the timeout is attached via requestInit.signal (the SDK overwrites it) so the black-hole leg hangs or rejects with the wrong code",
   "device internals (URL, errno) cross the seam"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true,
  "detail": "per-leg status/code/message/elapsed plus the healthy calibration, written to LIB09_003_EVIDENCE_DIR"
 }
}
```
### AC-4 — Half-row and isError device answers fail closed BAD_GATEWAY — ROLE_UNAVAILABLE never crosses

**GIVEN the booted lane plus a lane-local loopback MCP responder over real HTTP (a real node http server answering the StreamableHTTP JSON-RPC envelope: initialize then tools/call), WHEN the responder's tools/call returns structuredContent whose row is missing a required DocumentRow field (e.g. updatedAt) and documents.search is driven against it, THEN the response rejects with HTTP 502, tRPC code BAD_GATEWAY, the calm literal 'The device sent a response we could not read', and no result payload — the half-row never renders partially; and WHEN the responder returns an isError:true tool result carrying the device's ROLE_UNAVAILABLE text (the fleet-down shape), THEN documents.search rejects with the same classified BAD_GATEWAY literal and the client payload never contains the string 'ROLE_UNAVAILABLE' — the device's internal error text never crosses the seam.**

- **PRIMARY:** False · **FLOW_REF:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document` · **TEST_TIER:** integration
- **TEST_FILE:** `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` · **TEST_FUNCTION:** `UC-LIB-01/a-half-remembered-fragment-finds-the-document`
- **VERIFY:** `E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep "UC-LIB-01/a-half-remembered-fragment-finds-the-document"`
- **VERIFICATION_SERVICE:** real loopback HTTP transport speaking the real MCP streamable envelope into the real SDK client and the real fetchDocumentSearch parse path · **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`

**SCENARIO:**
```json
{
 "primary": false,
 "tier": "visible",
 "test_tier": "integration",
 "verification_service": "real HTTP + real MCP JSON-RPC envelope + real SDK client parse path",
 "start_ref": "search_corpus_world",
 "cases": [
  {
   "start_ref": "search_corpus_world",
   "action": {
    "actor": "api_client",
    "steps": [
     "setOriginBaseUrl(loopback MCP responder); driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie) against a tools/call answer whose row omits updatedAt",
     "driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie) against an isError:true answer carrying ROLE_UNAVAILABLE text",
     "restore the healthy origin and confirm one accepted search still returns real rows"
    ]
   },
   "end_state": {
    "must_observe": [
     "half-row: HTTP 502, tRPC code 'BAD_GATEWAY', message 'The device sent a response we could not read'",
     "isError/ROLE_UNAVAILABLE: tRPC code 'BAD_GATEWAY' with the same calm literal",
     "restore leg: the healthy origin still returns a real result payload (the repointing left no residue)"
    ],
    "must_not_observe": [
     "HTTP 200 with a partially-rendered row (the half-row fail-closed boundary)",
     "the string 'ROLE_UNAVAILABLE' anywhere in either client payload",
     "an empty-results 200 masquerade standing in for the malformed answer"
    ]
   }
  }
 ],
 "negative_control": {
  "would_fail_if": [
   "a half-row renders partially instead of failing closed as bad_response",
   "the device's ROLE_UNAVAILABLE text crosses the seam into the client payload",
   "a malformed device answer is masked by an empty-results 200 masquerade",
   "the parse path is stubbed (no real SDK client round trip through the responder)"
  ]
 },
 "evidence": {
  "artifact_type": "file_artifact",
  "required_capture": true,
  "detail": "per-leg status/code/message and the ROLE_UNAVAILABLE-absence check, written to LIB09_003_EVIDENCE_DIR"
 }
}
```

## TEST CRITERIA

| ID | Criterion | Maps to |
|----|-----------|---------|
| TC-1 | The bff-009 parity block reports 5 queries compared with 0 id mismatches and 0 order mismatches, with the filter-carrying query's set equal on both pa | AC-1 |
| TC-2 | The over-512 and empty-string queries reject BAD_REQUEST with a /mcp POST delta of exactly 0, and one accepted search produces exactly the calibrated  | AC-2 |
| TC-3 | documents.search against a dead port rejects HTTP 503 SERVICE_UNAVAILABLE and against a black-hole listener rejects TIMEOUT at >= 9000ms, with no resu | AC-3 |
| TC-4 | A device row missing updatedAt and an isError ROLE_UNAVAILABLE answer both reject BAD_GATEWAY with the calm literal, and 'ROLE_UNAVAILABLE' never appe | AC-4 |

## READING LIST (canonical pattern first)

- `packages/web/server/device/mcp.ts` :194-248 — [PRIMARY PATTERN] fetchDocumentList's per-request client lifecycle — one StreamableHTTPClientTransport, timeout + redirect:'manual' living in the custom fetch wrapper (the SDK overwrites requestInit.signal), real initialize + tools/call, isError => bad_response, structuredContent parsed fail-closed, close in finally. fetchDocumentSearch mirrors this exactly with hybrid_search + {query, limit, scope:'documents', filters}. Also read :36-49 (type discipline), :51-53 (isRecord), :72-140 (classifyDeviceFailure + transportFacts — consumed unmodified, never extended), :150-192 (mapDeviceRow/parseDeviceList — the 1:1 fail-closed row-mapper shape the search mapper imitates).
- `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs` :211-504 (boot) and 506-828 (test pattern) — The lane shape bff-009 copies: run-scoped private pg18 cluster (never shared :5432), real seed CLI spawn with self-report gating, wire-capture fixture spawn, real Hono origin under the lane web key, getPlatformProxy + BetterAuth migrations + Bun.plugin cloudflare:workers shim, Bun.serve mounting the REAL /api/trpc and /api/auth route handlers, real sign-up/sign-in minting the session cookie; then setOriginBaseUrl repointing, wireEntries counting, driveTrpc, writeEvidence, process-group killChildren cleanup.
- `packages/web/scripts/lib/platform-mcp-call.mjs` :142-186 and 36-40 — mcpCallTool with throwOnError:true — the direct-call leg of every parity query goes through THIS helper (its default die() is process.exit, fatal inside a test process); initialize + tools/call over POST {origin}/mcp with Bearer <key>, SSE and JSON envelopes. keyFingerprint for log-safe output. CONSUMED — write_prohibited.
- `packages/web/server/trpc/routers/documents.ts` :1-33 — Where 'search' chains in beside 'list' — protectedProcedure by construction (no publicProcedure exists), the house comment style citing the PRD section, and the existing list schema's Zod-before-device-hop discipline the search schema repeats with query min(1).max(512), filters default {}, limit 1-50 default 20 (04-api-design.md:77 PRD-verbatim, filters ship per the fusion settlement).
- `.spec/prds/web-client/10-technical-requirements/04-api-design.md` :70-90 — The documents.search request/response contract shipped verbatim: query z.string().min(1).max(512), filters {category, researchType, status, isPublic}.default({}), limit 1-50 default 20; output {results: DocumentRow[], totalResults, searchMethod} with DocumentRow = {id, title, snippet, score, category, researchType, status, isPublic, updatedAt} — every field the row must render; the 512 cap exists so a GET batch never overflows maxURLLength.

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/server/device/mcp.ts (MODIFY)`
- `packages/web/server/trpc/routers/documents.ts (MODIFY)`
- `packages/web/e2e/sprint-09/bff-009-search.test.mjs (NEW)`
- `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/web/app/**`
- `packages/web/components/**`
- `packages/web/lib/**`
- `packages/web/scripts/lib/platform-mcp-call.mjs`
- `packages/platform/**`
- `packages/web/playwright.config.ts`

**SUPERSEDES:** —

## CODE PATTERN (from boundary contracts)

**Boundary contracts:**

- ZERO BFF re-ranking, re-ordering, filtering, or merging: results, order, totalResults, and searchMethod are the device's verbatim output (T-LIB-018 — the parity lane exists to break any violation)
- Zod validation runs BEFORE any device round trip; query capped at 512 so a GET batch can never overflow maxURLLength (CAP-BFF-04 failure mode)
- Failures surface ONLY through the existing taxonomy (TIMEOUT / SERVICE_UNAVAILABLE / BAD_GATEWAY / INTERNAL_SERVER_ERROR) with calm literals — the device's ROLE_UNAVAILABLE text never crosses the seam (a fleet-down query surfaces as the classified BAD_GATEWAY literal); never an empty-results 200 masquerade
- Row id is the document id; a half-row (missing id/title/snippet/category/status/isPublic/updatedAt) fails closed as bad_response, never renders partially
- No new dependency: @modelcontextprotocol/sdk already resolves from the workspace root (mcp.ts:28-29)

**Pattern:** bff-005 lane (SHELL08-001): self-provisioned private real stack, real seed CLI with self-report gating, wire-capture counting with direct-call calibration, setOriginBaseUrl transport repointing, driveTrpc over the real mounted route handler, real sign-in cookie, writeEvidence. Implementation side: fetchDocumentList (mcp.ts:198-248) is the exact per-request client shape; mapDeviceRow/parseDeviceList (:150-192) is the exact fail-closed mapper shape.

**Pattern source:** `packages/web/e2e/sprint-08/bff-005-device-status.test.mjs:211-504; packages/web/server/device/mcp.ts:194-248`

**Anti-pattern:** ["Worker-side post-query list filtering or any BFF re-rank/re-order/merge of device rows (risk #9's forbidden workaround — the parity lane exists to break it)", 'The empty-results 200 masquerade (FR-BFF-08): an unreachable or failing device surfacing as {results:[], totalResults:0} instead of the classified rejection', 'A module-scope cached MCP client shared across requests (SHELL07-008 rejected it — session-derived traffic, per-request lifecycle only)', 'Attaching the timeout via requestInit.signal (the SDK overwrites it — the timeout must live in the custom fetch wrapper)', "Passing the device's ROLE_UNAVAILABLE text (or any URL/errno/diagnostic) through to the client instead of classifyDeviceFailure's calm literals", 'Calling platform-mcp-call.mjs without throwOnError in a test process

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify — every behavioral AC fails today (the page ignores `q`; the search world does not exist).
2. GREEN: implement within WRITE-ALLOWED only; iterate until each AC's scenario must_observe holds against REAL services.
3. REFACTOR: keep boundaries; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **test**: `cd /Users/justinrich/Projects/holocron && bun test packages/web/e2e/sprint-09/bff-009-search.test.mjs`
- **test_preconditions**: `fleet-start first (the lane preflights GET http://127.0.0.1:4545/v1/models and fails closed naming the remedy when no embed model is listed — query-time embedding is fleet-only); postgresql@18 resolvable via brew (SHELL07_008_PG18_BIN override honored, bff-005 pattern); the lane self-provisions the `
- **typecheck**: `cd /Users/justinrich/Projects/holocron && pnpm --filter @holocron/web exec tsc --noEmit`
- **lint**: `pre-commit gates (lint-staged + tsc + vitest) run on commit — never bypass`
- **scope**: `cd /Users/justinrich/Projects/holocron && git diff --name-only (must be a subset of guardrails.write_allowed)`

## AGENT ASSIGNMENT

- planner: trpc-planner · implementer: trpc-implementer · reviewer: trpc-reviewer
- rationale: The tRPC procedure, the DeviceClient extension in server/device/mcp.ts, and the bun parity lane are the BFF surface this specialist landed in sprints 07/08; the parity lane consumes the helper at packages/web/scripts/lib/platform-mcp-call.mjs this task's own package owns.

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe literals observed; must_not_observe absent.
- Boundary contracts upheld (order preserved verbatim; classified failures; no Worker-side filtering).
- Scope: `git diff --name-only` ⊆ write_allowed.

## DEPENDENCIES

- depends_on: LIB09-001, LIB09-002 · blocks: LIB09-004

## NOTES

- human_test_hook: the app's ranked rows equal the platform's own hybrid_search rows for the same typed query
- LIB09-001 provides the scope:'documents' output contract (documentId/category/status/isPublic/updatedAt/researchType fields declared and emitted); LIB09-002 provides the --search-corpus seed mode the lane's five queries run against. LIB09-004 (browser wiring) and LIB09-005 (gate lane) consume this task's DocumentRow contract.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB09-003",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "search_corpus_world": {
   "description": "A run-scoped PRIVATE Postgres 18 cluster (postgresql@18 + pgvector, database satisfying the runtime name guard — NEVER the shared :5432 holocron_nonprod, the e2e seed-collision rule) holding the 200-document search corpus: the standing 19 e2e fixtures intact plus 181 authored documents, every document chunked into passages and embedded through the REAL local inference fleet (LiteLLM 127.0.0.1:4545, Qwen3-Embedding 1024-dim, zero null embeddings), seeded by the REAL CLI entrypoint 'bun packages/platform/src/cli/holo.ts seed:e2e --reset --search-corpus --json' whose self-report must read documents=200, document_assets=6 (LIB09-002's flag and gate).",
   "seed_method": "cli",
   "records": [
    "seed self-report: documents=200, document_assets=6",
    "'Edge Inference Cost Curves' (document 18, category research) present with passages and real embeddings",
    "the eleven-word sentence 'Batch size above 32 stops improving throughput on the smaller node' present in exactly 1 body",
    "categories research, transcript, and digest all present in documents.category"
   ]
  },
  "signed_in_operator": {
   "description": "An operator account created and signed in through the REAL mounted /api/auth routes over the lane's workerd-local D1 (getPlatformProxy + BetterAuth migrations), yielding a real better-auth session cookie for the /api/trpc calls — never addCookies, never INSERT INTO.",
   "seed_method": "public_api",
   "records": [
    "operator@holocron.local signed up and signed in via /api/auth/sign-up/email then /api/auth/sign-in/email",
    "a minted better-auth session cookie jar driving documents.search over /api/trpc"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "Five-query T-LIB-018 parity: documents.search over /api/trpc returns ids AND order equal to direct hybrid_search tools/calls (mcpCallTool throwing mode, byte-identical {query, limit, scope:'documents'} input, one filter-carrying query) — 0 mismatches; totalResults and searchMethod verbatim.",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "private Postgres 18 + pgvector with the real 200-doc search corpus, real Hono origin serving real MCP hybrid_search, real LiteLLM fleet (:4545) for query-time embedding, workerd-local D1 + real BetterAuth session, real mounted /api/trpc route over real HTTP",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real seed CLI + real Postgres/origin/MCP hybrid_search + real LiteLLM fleet + real BetterAuth session over the lane's mounted /api/trpc",
    "start_ref": "search_corpus_world",
    "cases": [
     {
      "start_ref": "search_corpus_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "driveTrpc('documents.search', {query:'cost per token across providers', limit:20, filters:{category:'research'}}, sessionCookie) over the real mounted /api/trpc route",
        "driveTrpc('documents.search', {query:'Batch size above 32 stops improving throughput on the smaller node', limit:20}, sessionCookie)",
        "driveTrpc('documents.search', {query:'quarterly amphibian logistics', limit:20}, sessionCookie)",
        "driveTrpc('documents.search', {query:'q', limit:20}, sessionCookie)",
        "driveTrpc('documents.search', {query:'batch \"throughput\":*', limit:20}, sessionCookie)",
        "for each of the five, mcpCallTool({name:'hybrid_search', args:{query, limit:20, scope:'documents', filters-when-carried}, throwOnError:true}) against the same origin under the lane's web key"
       ]
      },
      "end_state": {
       "must_observe": [
        "5 queries compared, 0 id mismatches, 0 order mismatches (the lane evidence records \"queries\": 5, \"mismatches\": 0)",
        "the fragment query's result ids contain document 18's id ('Edge Inference Cost Curves') on BOTH the app path and the direct call",
        "searchMethod equals the direct call's value on every query ('hybrid')",
        "totalResults on every one of the 5 queries equals the direct call's totalResults integer, recorded per-query in the evidence artifact; totalResults mismatch count === 0",
        "the filter-carrying query ({filters:{category:'research'}}) returns only rows with category 'research' on both paths — set equality with the direct filtered call, row-set mismatch count === 0"
       ],
       "must_not_observe": [
        "any of the 5 queries whose app-path id order differs from the direct call's order",
        "an empty results array for the verbatim eleven-word query on either path",
        "a row id that is a source _id rather than the document id",
        "0 results for the verbatim eleven-word query on either path — the empty results array [] empty/start signature"
       ]
      }
     }
    ],
    "negative_control": {
     "would_fail_if": [
      "the BFF re-ranks, re-orders, filters, or merges the device rows (order diverges on at least one query)",
      "the app path calls a lexical-only or semantic-only endpoint instead of the real hybrid_search with scope:'documents'",
      "filters are interpreted or applied Worker-side instead of forwarded verbatim (the filter-carrying query's set diverges)",
      "the search is stubbed with a static or recency ordering disconnected from the query",
      "a device failure is masked by an empty-results 200 masquerade instead of the classified rejection"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true,
     "detail": "the lane writes parity evidence (per-query id lists app-vs-direct, mismatch counts, filter-passthrough record) to LIB09_003_EVIDENCE_DIR when set, mirroring SHELL08-001's writeEvidence"
    }
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "Wire-capture counting: one accepted documents.search produces exactly the calibrated one-tools/call /mcp handshake delta; a 513-char or empty-string query rejects BAD_REQUEST with ZERO /mcp round trips — Zod before any device hop.",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "real wire-capture TCP pass-through in front of the real Hono origin (packages/web/e2e/fixtures/origin-wire-capture.mjs), real /api/trpc round trips",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real origin wire-capture fixture + real Hono origin + real BetterAuth session",
    "start_ref": "search_corpus_world",
    "cases": [
     {
      "start_ref": "search_corpus_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "read the /mcp POST count from the wire log, then drive ONE direct mcpCallTool hybrid_search through the capture to calibrate the handshake count c (assert c >= 2: initialize + tools/call)",
        "driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie) exactly once",
        "driveTrpc('documents.search', {query:'x'.repeat(513), limit:20}, sessionCookie)",
        "driveTrpc('documents.search', {query:'', limit:20}, sessionCookie)"
       ]
      },
      "end_state": {
       "must_observe": [
        "accepted search: /mcp POST delta === c (the calibrated one-tools/call handshake count, c >= 2)",
        "over-512 query: tRPC error code 'BAD_REQUEST'",
        "over-512 query: /mcp POST delta === 0",
        "empty-string query: tRPC error code 'BAD_REQUEST' with /mcp POST delta === 0"
       ],
       "must_not_observe": [
        "any /mcp POST recorded for the Zod-rejected queries",
        "a 2c delta for one accepted search (a double search or retry storm)",
        "a 200 result payload on the rejected queries",
        "0 /mcp POSTs recorded for the Zod-rejected queries (the wire-log count reads 0 — the empty signature)"
       ]
      }
     }
    ],
    "negative_control": {
     "would_fail_if": [
      "Zod validation runs after the device hop (the rejected query burns a /mcp round trip)",
      "the resolver issues more than one tools/call per search (delta exceeds the calibrated handshake)",
      "the wire-capture channel is stubbed or the count fabricated without the direct-call calibration",
      "a device failure is masked by an empty-results 200 masquerade instead of a classified or BAD_REQUEST rejection"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true,
     "detail": "wire-log /mcp counts before/after each leg plus the calibration count, written to LIB09_003_EVIDENCE_DIR"
    }
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "Dead-origin classified rejection: dead port -> HTTP 503 SERVICE_UNAVAILABLE with the calm literal; black-hole listener -> TIMEOUT at >= 9000ms; never an empty-results 200, never INTERNAL_SERVER_ERROR, never device internals in the payload.",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "real dead port (connect refusal) + real black-hole TCP listener + real fetch path through the mounted /api/trpc route",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real refusal and black-hole transports against the real fetchDocumentSearch client path",
    "start_ref": "search_corpus_world",
    "cases": [
     {
      "start_ref": "search_corpus_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "calibrate: one accepted documents.search against the healthy origin returns a real result payload",
        "setOriginBaseUrl(dead port); driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie)",
        "setOriginBaseUrl(black-hole listener); driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie)"
       ]
      },
      "end_state": {
       "must_observe": [
        "dead port: HTTP 503, tRPC code 'SERVICE_UNAVAILABLE', message 'The device is not answering'",
        "black hole: tRPC code 'TIMEOUT' with elapsed >= 9000ms",
        "both legs: body.result undefined"
       ],
       "must_not_observe": [
        "HTTP 200 (the empty-results 200 masquerade)",
        "the string \"results\" as a payload key on either failure leg",
        "tRPC code 'INTERNAL_SERVER_ERROR' (the single-collapse regression)",
        "'ECONNREFUSED' or '127.0.0.1' anywhere in the client payload"
       ]
      }
     }
    ],
    "negative_control": {
     "would_fail_if": [
      "an unreachable device is masked by an empty-results 200 masquerade instead of the classified rejection",
      "the old single-collapse path returns (connect refusal collapses into INTERNAL_SERVER_ERROR)",
      "the timeout is attached via requestInit.signal (the SDK overwrites it) so the black-hole leg hangs or rejects with the wrong code",
      "device internals (URL, errno) cross the seam"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true,
     "detail": "per-leg status/code/message/elapsed plus the healthy calibration, written to LIB09_003_EVIDENCE_DIR"
    }
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "Malformed device output fails closed: a row missing a required field rejects BAD_GATEWAY 'The device sent a response we could not read' (never a partial row); an isError ROLE_UNAVAILABLE answer rejects the same classified way and 'ROLE_UNAVAILABLE' never appears in the client payload.",
   "flow_ref": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "test_file": "packages/web/e2e/sprint-09/hybrid-fragment.spec.ts",
   "test_function": "UC-LIB-01/a-half-remembered-fragment-finds-the-document",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "test_tier": "integration",
   "verification_service": "real loopback HTTP transport speaking the real MCP streamable envelope into the real SDK client and the real fetchDocumentSearch parse path",
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "real HTTP + real MCP JSON-RPC envelope + real SDK client parse path",
    "start_ref": "search_corpus_world",
    "cases": [
     {
      "start_ref": "search_corpus_world",
      "action": {
       "actor": "api_client",
       "steps": [
        "setOriginBaseUrl(loopback MCP responder); driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie) against a tools/call answer whose row omits updatedAt",
        "driveTrpc('documents.search', {query:'cost per token across providers', limit:20}, sessionCookie) against an isError:true answer carrying ROLE_UNAVAILABLE text",
        "restore the healthy origin and confirm one accepted search still returns real rows"
       ]
      },
      "end_state": {
       "must_observe": [
        "half-row: HTTP 502, tRPC code 'BAD_GATEWAY', message 'The device sent a response we could not read'",
        "isError/ROLE_UNAVAILABLE: tRPC code 'BAD_GATEWAY' with the same calm literal",
        "restore leg: the healthy origin still returns a real result payload (the repointing left no residue)"
       ],
       "must_not_observe": [
        "HTTP 200 with a partially-rendered row (the half-row fail-closed boundary)",
        "the string 'ROLE_UNAVAILABLE' anywhere in either client payload",
        "an empty-results 200 masquerade standing in for the malformed answer"
       ]
      }
     }
    ],
    "negative_control": {
     "would_fail_if": [
      "a half-row renders partially instead of failing closed as bad_response",
      "the device's ROLE_UNAVAILABLE text crosses the seam into the client payload",
      "a malformed device answer is masked by an empty-results 200 masquerade",
      "the parse path is stubbed (no real SDK client round trip through the responder)"
     ]
    },
    "evidence": {
     "artifact_type": "file_artifact",
     "required_capture": true,
     "detail": "per-leg status/code/message and the ROLE_UNAVAILABLE-absence check, written to LIB09_003_EVIDENCE_DIR"
    }
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The bff-009 parity block reports 5 queries compared with 0 id mismatches and 0 order mismatches, with the filter-carrying query's set equal on both paths.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-1"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The over-512 and empty-string queries reject BAD_REQUEST with a /mcp POST delta of exactly 0, and one accepted search produces exactly the calibrated one-tools/call handshake delta.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-2"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "documents.search against a dead port rejects HTTP 503 SERVICE_UNAVAILABLE and against a black-hole listener rejects TIMEOUT at >= 9000ms, with no results payload in either body.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-3"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A device row missing updatedAt and an isError ROLE_UNAVAILABLE answer both reject BAD_GATEWAY with the calm literal, and 'ROLE_UNAVAILABLE' never appears in the client payload.",
   "verify": "E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-09/hybrid-fragment.spec.ts --project=chromium --grep \"UC-LIB-01/a-half-remembered-fragment-finds-the-document\"",
   "maps_to_ac": "AC-4"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB09-003",
  "commit_sha": "04c57cf5039806377863f153b360f4af6a3d6fa4",
  "done": "The BFF search hop landed and was merged to main as 63c70b945: documents.search is a protectedProcedure in packages/web/server/trpc/routers/documents.ts (Zod query 1-512, filters {category,researchType,status,isPublic}, limit 1-50 default 20) whose resolver calls fetchDocumentSearch in packages/web/server/device/mcp.ts:360 \u2014 a per-request MCP Streamable HTTP client (real initialize + tools/call hybrid_search scope 'documents' + close-in-finally, AbortSignal.timeout(10s), redirect manual) that forwards {query, limit, filters} verbatim and maps rows 1:1 with no re-rank/re-order/filter/merge, failing closed through the classifyDeviceFailure taxonomy (mcp.ts:104) on timeout, refusal, or malformed answers. Proven by packages/web/e2e/sprint-09/bff-009-search.test.mjs over a private real stack (run-scoped PG18 cluster, real seed CLI --search-corpus with real fleet embeddings, real Hono origin behind the real wire-capture fixture, workerd D1 + BetterAuth real sign-in cookie, real mounted /api/trpc): 4/4 pass, 110 expects, RED sealed under .tmp/LIB09-003/cycle-1/red/ and evidence under cycle-1/{evidence,green}. The concurrent-session race resolved cleanly: a parallel session holding the same dispatch made the two commits bundling my validated work (ad896d40c, 04c57cf5), the committed content was byte-identical to my independently verified state (my own 4/4 lane run, biome, tsc), and the independent trpc-reviewer re-confirmed end to end.",
  "deviations": [
    "The task's AC-1 premise that 'quarterly amphibian logistics' returns {results:[], totalResults:0} is false about the real device, so the lane pins parity for that query (both paths return the same full page) and discharges the empty-passthrough clause structurally instead \u2014 the same query under a category no document carries is a genuinely empty device answer, proven on both sides (packages/web/e2e/sprint-09/bff-009-search.test.mjs:864-911).",
    "The task's primary client @ai-sdk/mcp is absent from the workspace and ai@7 ships no MCP client, so the named fallback @modelcontextprotocol/sdk 1.30.0 is what shipped, documented in the ASK-FIRST record at packages/web/server/device/mcp.ts:21-27.",
    "A filters object with no defined entries omits the filters key entirely rather than sending {} \u2014 byte-equivalent to unfiltered, one deliberate interpretation of 'verbatim' recorded at packages/web/server/device/mcp.ts:369-371.",
    "AC-2 POST counting is structural (non-GET /mcp channel entries) rather than exact method === \"POST\", because the WRITE-PROHIBITED wire-capture fixture mislabels entries under keep-alive connection reuse (bff-009-search.test.mjs:190-225, probe evidence at .tmp/LIB09-003/wire-probe-output.log)."
  ],
  "concerns": [
    "The structural wire counter's JSON-prefixed-method channel fallback (bff-009-search.test.mjs:201-210) is coupled to the fixture's current body-fusion behavior \u2014 if the fixture is ever made body-aware or Bun's fetch changes reuse behavior, the counter still works but the next lane that naively counts exact \"POST\" strings will silently undercount to ~1 per search on a warm pool.",
    "The structural-empty leg depends on the device's category filter being a post-fusion SQL equality (packages/platform/src/search/rrf.ts:364) \u2014 a platform refactor that pre-filters categories inside the candidate CTEs keeps the same empty answer, but any change that made the vector arm ignore category filters would break the leg honestly, which is the assertion working as intended.",
    "Per-request clients mean every search costs 3 POSTs + 1 GET SSE probe on the origin (the stateless gateway 405s the probe), so a future origin-side rate limit on handshakes or slower fleet embedding could press against the 10s DEVICE_TIMEOUT_MS budget that only the black-hole leg asserts (>=9s).",
    "Because the vector arm has no score floor, the LibraryScreen will render a full page of loosely-related hits for any non-blank nonsense query \u2014 fine for parity, but any UX copy or gate step expecting a 'no results' empty state for gibberish input will not see one."
  ],
  "findings": [
    "The device's only built-in empty path is a blank (whitespace-only) query \u2014 rrfHybridDocumentSearch returns {results:[], totalResults:0} without touching fleet/SQL (packages/platform/src/search/rrf.ts:263-266) \u2014 while any non-blank query returns a full limit-capped page because websearch_to_tsquery ANDs terms (zero lexical hits for absent terms) and the kNN vector arm ranks unconditional nearest neighbours with no score floor.",
    "The shared wire-capture fixture is a body-blind TCP head-sniffer: under Bun fetch keep-alive reuse it fuses the previous request's JSON body onto the next request line, so recorded method becomes '{...}POST' and a body containing spaces truncates path \u2014 any lane that counts methods on the /mcp channel must count structurally (true method is always the entry's suffix).",
    "Running hybrid_search against a private cluster requires the two platform DB-name guards' sanctioned intersection \u2014 a holocron_test* database name plus HOLO_DANGEROUS_ALLOW_PROD_DB=1 on the origin, because the corpus seed refuses holocron_nonprod while the executor refuses everything else (bff-009-search.test.mjs:461-469).",
    "The MCP SDK client emits a GET SSE probe after the initialized notification (~node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js:371-379), which a stateless gateway 405s \u2014 one real search is exactly 4 wire entries / 3 POSTs.",
    "The orchestrator's resumption machinery double-dispatched LIB09-003: a second session was started on the same worktree while mine was compacted-but-alive, producing interleaved edits and commits bundling each other's work \u2014 session liveness (socket presence) should be checked before re-dispatching a task."
  ],
  "scope_impact": [
    {
      "target": "LIB09-004",
      "found": "The device returns a full page of loose vector-arm matches for any non-blank query, so the search UI's only true empty state is a structurally-impossible filter, not gibberish input",
      "change": "Design the empty/no-match UI state around 'loose matches' rather than expecting zero rows for nonsense queries, and cover the filtered-empty shape in its tests"
    },
    {
      "target": "LIB09-005",
      "found": "If either locked flow spec contains a step asserting zero results after a no-match query, it will fail against the real device for the same no-score-floor reason",
      "change": "Check the two locked flow specs for any empty-results expectation on non-blank queries and re-derive it from the seeded corpus before the gate lane runs"
    },
    {
      "target": "ROADMAP",
      "found": "The origin-wire-capture fixture cannot record request methods reliably under connection reuse, forcing every POST-counting lane to re-derive a structural heuristic",
      "change": "Add a small fixture task to make origin-wire-capture.mjs body-aware (or record the true request line), so future lanes can count POSTs exactly"
    },
    {
      "target": "ROADMAP",
      "found": "Hybrid document search has no similarity floor on the vector arm, so relevance and emptiness are purely rank-based",
      "change": "Decide product-intent: either accept unconditional nearest-neighbour pages as intended hybrid semantics or schedule a platform task to add a score floor in rrf.ts (platform is WRITE-PROHIBITED for this sprint)"
    }
  ],
  "feedback": [
    "The task file asserted an empirical fact about the device ('quarterly amphibian logistics' returns empty) that the seeded corpus contradicts \u2014 no-match expectations should be derived from LIB09-002's corpus generator or explicitly marked to-be-verified against the real device at implementation time.",
    "The task named @ai-sdk/mcp as the primary client without verifying it exists in the wave-A workspace install (it does not, and ai@7 has no MCP client) \u2014 verify dependency availability at plan time or list the fallback as primary.",
    "AC-2's 'count the POSTs' wording assumed the wire fixture records methods faithfully; specify the counting contract (or fix the fixture first) so each lane does not have to discover the body-fusion limitation independently.",
    "Verification commands should note the invocation quirks that cost real time here: biome must run from packages/web with a worktree-absolute binary path, pnpm exec drops inline env prefixes (export first), and redirect targets must be absolute or zsh aborts the command."
  ]
}
```
