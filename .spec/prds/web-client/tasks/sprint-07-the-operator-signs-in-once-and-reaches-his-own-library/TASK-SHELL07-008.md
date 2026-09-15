# TASK: SHELL07-008 — documents.list procedure, per-request MCP DeviceClient, and the /api/trpc/[trpc] fetch-adapter mount

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **AGENT:** planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> Status: ✅ Completed

Commit: 23c91894ce45cb4f4610e71a7fab68bc0379a6ac
> **POINTS:** 5 · **TYPE:** INFRA · **WAVE:** C · **STATUS:** Backlog · **PRIORITY:** P0
> **PROPOSED-BY:** trpc-planner · **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> (validated: validate_scenario.py — zero CRITICAL/HIGH)

## BACKGROUND

After waves A–B the BFF has a foundation but no data path: the web scope accepts `e2e-web-bff-key` on `/mcp`, `lib/auth.ts` + D1 sessions exist, `protectedProcedure` exists — but `/api/trpc` still 404s and no DeviceClient exists, so `/library` has nothing to render from. This task builds that data path. `documents.list` (04-api-design.md:89-106) takes `{ limit: 1-50 default 25, cursor: z.string().nullish() }` — filters are deliberately NOT forwarded this sprint (the device `list_documents` tool takes none; server-side filtered search is UC-LIB's sprint) — and returns `{ documents: DocumentRow[], nextCursor: string|null }` with the null terminator REQUIRED at the end. The real device tool is `packages/platform/src/mcp/executor.ts:1629-1637`: it honors limit (default 50, capped 100), orders by `created_at` DESC, returns rows `{id,title,content,status,isPublic,date,createdAt}` and always `nextCursor:null` (cursor accepted-but-ignored — the declared latent gap). The DeviceClient (`server/device/mcp.ts`) creates a per-request Streamable-HTTP MCP client against `${ORIGIN_BASE_URL}/mcp` using `@ai-sdk/mcp` (`ai@7` already in packages/web at `package.json:45`; fall back to `@modelcontextprotocol/sdk` only if the wrangler-local workerd run rejects it — decided by this task's test against the real worker, never by type-check). Extend `lib/env.server.ts` with `HOLO_KEY_WEB` consumed through a Headers-returning getter following the `:71` pattern (never return the raw key). The one observable: bff-003 passes against the held harness — 19 rows, null `nextCursor`, and 401 with zero `/mcp` wire entries when unauthenticated.

## CRITICAL CONSTRAINTS (Never tier)

- An unauthenticated request performs ZERO device calls — the session check rejects before any tunnel hop (CAP-AUTH-03: the round trip is never spent on a rejected caller).
- Every procedure in the router is `protectedProcedure`; no `publicProcedure` exists anywhere in the router tree.
- `nextCursor` is JSON null (not absent, not undefined) at the end of the list — `getNextPageParam` maps it to undefined so the list terminates (04-api-design.md:103).
- The `HOLO_KEY_WEB` value never leaves server code, is never logged, and is consumed only through a Headers-returning getter in `env.server.ts` — never returned raw.
- Fail closed without cause leakage: a device/origin failure surfaces as a tRPC error, never as an empty-documents 200 masquerade, and never with internal diagnostics in the client shape.

## SPECIFICATION

**Objective.** An authenticated POST `/api/trpc/documents.list` returns all 19 seeded documents with a null `nextCursor`; an unauthenticated POST answers 401 having made zero device calls.

**Success state.** `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` passes against the held harness — the captured artifact shows `documents: 19` and `nextCursor: null` (not just exit 0), the 401 case reads the harness's real origin wire log, and `pnpm run typecheck` is clean.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — authenticated documents.list returns the 19 seeded documents with a null nextCursor [PRIMARY]
> REVIEW-VERDICT (trpc-reviewer red-hat, 2026-09-15): **PASS** — documents.ts:20-32 + device/mcp.ts:120-168; bff-003 re-run live on this tree 3 pass/0 fail (160 expects): documents 19, raw-wire `"nextCursor":null`, mcp wire delta >0 on the happy path, limit-51 → 400 BAD_REQUEST with ZERO /mcp delta (Zod rejects before the device hop).

- **GIVEN:** the held harness (real Worker on 8788, real Hono origin on 4111, real seeded device Postgres with 19 documents, real D1 session) and the operator signed in through the real `/api/auth/sign-in/email`.
- **WHEN:** the driver POSTs `/api/trpc/documents.list` with the harvested session cookie, plus a Zod boundary probe with limit 51.
- **THEN:** the call returns all 19 seeded documents with `nextCursor` JSON null, and the out-of-range limit is rejected by input validation.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs`
- **TEST_FUNCTION:** `SHELL07-008/authenticated documents.list returns the 19 seeded documents with a null nextCursor`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the held e2e harness: real wrangler-local Worker, real D1 session, real Hono origin, real seeded device Postgres, real MCP list_documents over /mcp under the web-scoped key
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/authenticated documents.list returns the 19 seeded documents with a null nextCursor"`
- **GATE STEPS:** 2, 11

**SCENARIO**

```json
{
  "primary": true, "tier": "visible", "test_tier": "integration", "topology": "single-node",
  "verification_service": "the held harness: real Worker + real D1 + real Hono origin + real seeded Postgres + real MCP list_documents",
  "negative_control": { "would_fail_if": [
    "the procedure returns an empty or fabricated list (a stub resolver disconnected from the device)",
    "the DeviceClient never performs the real MCP initialize + tools/call round trip under the web key",
    "nextCursor is absent or non-null so TanStack Query's getNextPageParam never terminates the list"
  ] },
  "evidence": { "artifact_type": "api_response", "required_capture": true },
  "cases": [
    { "start_ref": "signed_in_operator_over_seeded_archive", "action": { "actor": "api_client", "steps": ["sign in through the real POST /api/auth/sign-in/email and harvest the Set-Cookie session", "POST /api/trpc/documents.list with the session cookie and default input"] },
      "end_state": { "must_observe": ["result.data.documents has length `19`", "result.data.nextCursor is JSON `null`", "the title `Edge Inference Cost Curves` is present among the returned rows"], "must_not_observe": ["documents is `[]` (an empty list — the stub signature)", "HTTP `404` (the route absent)", "a nextCursor string pointing at a phantom second page"] } },
    { "start_ref": "signed_in_operator_over_seeded_archive", "action": { "actor": "api_client", "steps": ["POST /api/trpc/documents.list with the session cookie and limit `51`"] },
      "end_state": { "must_observe": ["a tRPC input-validation error rejecting limit `51` (Zod boundary, 1-50)"], "must_not_observe": ["a successful 200 accepting the out-of-range limit", "a device call made for the invalid input (`0` /mcp round trips — validation rejects first)"] } }
  ]
}
```

### AC-2 — unauthenticated documents.list answers 401 with zero device calls
> REVIEW-VERDICT (trpc-reviewer red-hat, 2026-09-15): **PASS** — live bff-003 run: 401 / UNAUTHORIZED / `result` undefined / no `"documents"` in the raw body / origin wire-log delta 0 (counted from the real wire capture JSONL, not a mock counter). NOTE: gate-results.json step 10's recorded "pass" replays auth-gate.spec.ts, which contains NO /api/trpc coverage — the step-10 observable is proven by this lane, not by the gate's evidence.

- **GIVEN:** the same held harness with the origin wire-log observation channel running.
- **WHEN:** the driver POSTs `/api/trpc/documents.list` with no session cookie.
- **THEN:** HTTP 401 (tRPC `UNAUTHORIZED`) and zero new `/mcp` entries in the origin wire log — the tunnel round trip is never spent on a rejected caller.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs`
- **TEST_FUNCTION:** `SHELL07-008/unauthenticated documents.list answers 401 with zero device calls`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the held harness: real Worker + real D1 + real Hono origin whose real request log is the observation channel
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/unauthenticated documents.list answers 401 with zero device calls"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node",
  "verification_service": "the held harness: real Worker + real D1 + real Hono origin with its real wire log",
  "negative_control": { "would_fail_if": [
    "the guard is a stub that forwards to the device before rejecting (device calls appear in the wire log for a rejected caller)",
    "an unauthenticated request is answered with an empty-documents 200 masquerade instead of a 401",
    "the rejection is counted by a mock instead of the harness's real origin request log"
  ] },
  "evidence": { "artifact_type": "api_response", "required_capture": true },
  "cases": [
    { "start_ref": "held_harness_cold_stack", "action": { "actor": "api_client", "steps": ["snapshot the origin wire log", "POST /api/trpc/documents.list with no cookie header", "read the origin wire log again"] },
      "end_state": { "must_observe": ["HTTP status `401`", "a tRPC error body with code `UNAUTHORIZED`", "`0` new `/mcp` entries in the origin wire log across the request"], "must_not_observe": ["an empty-documents `200` response", "any `/mcp` request from the worker in the delta", "HTTP `404` (the pre-sprint signature)"] } }
  ]
}
```

### AC-3 — document rows map onto the LibraryScreen contract
> REVIEW-VERDICT (trpc-reviewer red-hat, 2026-09-15): **PARTIAL** — the satisfiable row contract is fully asserted and live-green (camelCase keys, no `is_public`, no `content`, figures row isPublic true; device/mcp.ts:72-92 fails closed on a malformed row), but the scenario's `Recovery sequence` must_observe is UNSATISFIABLE (the literal exists only on a document_assets row, seed-e2e.ts:267) and remains uncorrected in this file's REQUIREMENT-CONTRACT scenario JSON. FIX below.

- **GIVEN:** the authenticated `documents.list` response from AC-1.
- **WHEN:** the driver inspects the returned row objects.
- **THEN:** every row carries camelCase `id`/`title`/`status`/`isPublic`/`date`/`createdAt` with no raw device field names leaking through.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs`
- **TEST_FUNCTION:** `SHELL07-008/document rows map onto the LibraryScreen contract`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the held harness: real MCP list_documents rows mapped through the real procedure output
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/document rows map onto the LibraryScreen contract"`
- **GATE STEPS:** 2

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node",
  "verification_service": "the held harness: real device rows through the real procedure mapping",
  "negative_control": { "would_fail_if": [
    "the mapping is a pass-through stub that leaks raw device rows (snake_case is_public) the LibraryScreen cannot render",
    "dates arrive as unparsed strings without the createdAt field SHELL07-010's rows need"
  ] },
  "evidence": { "artifact_type": "api_response", "required_capture": true },
  "cases": [
    { "start_ref": "signed_in_operator_over_seeded_archive", "action": { "actor": "api_client", "steps": ["POST /api/trpc/documents.list with the session cookie", "inspect each returned row's keys and values"] },
      "end_state": { "must_observe": ["every row carries `title`, `status`, `isPublic`, `createdAt`", "the share-e2e-figures row has `isPublic: true`", "a title literal `Recovery sequence` present among the rows"], "must_not_observe": ["a raw device key `is_public` (snake_case) on any row", "a row missing `createdAt` (no createdAt key — an incomplete mapping)", "the raw `content` blob on every row (rows are list-shaped, not full documents)"] } }
  ]
}
```

## TEST CRITERIA

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | The same curl that prints 404 pre-sprint prints 401 after this task (gate step 10's observable). | AC-2 | `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/unauthenticated documents.list answers 401 with zero device calls"` |
| TC-2 | The zero-device-call count reads the harness's real origin wire log, not a mock counter. | AC-2 | `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/unauthenticated documents.list answers 401 with zero device calls"` |
| TC-3 | nextCursor is literal JSON null at the end of the list (present key, null value — not absent, not undefined). | AC-1 | `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/authenticated documents.list returns the 19 seeded documents with a null nextCursor"` |
| TC-4 | The share-e2e-figures row reports isPublic true and every row carries createdAt. | AC-3 | `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t "SHELL07-008/document rows map onto the LibraryScreen contract"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/web/lib/public-reader/origin.ts` [PRIMARY PATTERN] — Lines 9-16, 115-118 — The single-origin-client discipline: fetch construction gated on env credentials, per-request sharing memoized — the DeviceClient follows this shape for the authed `/mcp` surface.
2. `packages/web/lib/env.server.ts` [PATTERN] — Lines 26-71 — The Headers-returning getter at `:71` — `HOLO_KEY_WEB` joins credentials here; the raw key is never exported.
3. `packages/platform/src/mcp/executor.ts` [CONSUMED CONTRACT] — Lines 1629-1637 — The REAL `list_documents` tool: limit honored (default 50, cap 100), rows `{id,title,content,status,isPublic,date,createdAt}`, `nextCursor` always null — map this shape onto `DocumentRow`.
4. `packages/platform/src/http/middleware/scoped-key.ts` [CONSUMED CONTRACT] — Lines 17, 74-92 — SHELL07-002's web scope: `/mcp` and `/mcp/*` only — the DeviceClient's key is rejected everywhere else by design.
5. `scripts/lib/e2e-web/harness.mjs` [TEST INFRA] — Lines 167, 1477-1503 — `EXPECTED_SEED` pins documents:19; the harness's real origin observation channels the zero-device-call proof reads.

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/server/device/mcp.ts` (NEW)
- `packages/web/server/trpc/routers/documents.ts` (NEW)
- `packages/web/server/trpc/routers/_app.ts` (NEW)
- `packages/web/app/api/trpc/[trpc]/route.ts` (NEW)
- `packages/web/lib/env.server.ts` (MODIFY)
- `packages/web/package.json` (MODIFY — no-op fallback only per the consolidation ruling; SHELL07-001's wave-A edit installs all sprint web deps)
- `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` (NEW)

**WRITE-PROHIBITED:**

- `packages/web/server/trpc/trpc.ts`, `packages/web/server/trpc/context.ts` — SHELL07-006's foundation, consumed read-only
- `packages/platform/src/http/middleware/scoped-key.ts` — SHELL07-002's
- `packages/web/proxy.ts` — SHELL07-004's
- `packages/web/app/(app)/**` — SHELL07-007/010's
- `scripts/lib/e2e-web/harness.mjs`, `scripts/lib/e2e-web/devvars.mjs` — SHELL07-005/009's
- Any file not explicitly listed in write_allowed

## CODE PATTERN (from boundary contracts)

- Every procedure in the router is `protectedProcedure`; no `publicProcedure` exists (runtime proof is AC-2's 401-before-device-call case).
- `documents.list` returns `nextCursor: null` (JSON null, REQUIRED) when the device reports no further page.
- The DeviceClient carries `Authorization: Bearer HOLO_KEY_WEB` on `/mcp`; the key value never leaves server code and is never logged; credentials flow only through the Headers-returning `env.server.ts` getter (never a raw-string export).
- An unauthenticated request performs ZERO device calls.
- DeviceClient hardening (cloudflare lens, MERGE-ANALYSIS): every origin fetch carries `AbortSignal.timeout` (a bounded request budget), `redirect: 'manual'` (a 3xx from the origin is a failure, never followed), and on failure the procedure fails closed without leaking the cause to the client.
- Module-scope caching is allowed ONLY for public tool-list data (risk 21) — never for session-derived or per-request state.
- Next 16: read `node_modules/next/dist/docs` route-handler conventions from packages/web before writing `route.ts` (repo AGENTS.md warning) — the mount is `fetchRequestHandler` from `@trpc/server/adapters/fetch`, the only adapter valid on Workers.

## AGENT INSTRUCTIONS (TDD Flow — red_first)

### FOR EACH ACCEPTANCE CRITERION (AC-1, then AC-2, then AC-3):

**RED PHASE**
- READ: the AC definition, existing code patterns (READING LIST), SHELL07-006's landed `server/trpc/trpc.ts` + `context.ts`.
- WRITE: ONE test in `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` exercising the GIVEN-WHEN-THEN (the initial RED for AC-1 is the 404 — `POST /api/trpc/documents.list` answers 404 today because no api/trpc route exists; capture the driver output as the RED artifact).
- RUN: `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs`
- VERIFY: the test FAILS (recorded failure output, not just a hunch).
- RETURN: `{ phase: "RED", test_file, test_function, failure_output }`. Never write implementation code in RED.

**GREEN PHASE** (after orchestrator VERIFY_RED passes)
- WRITE: the minimal code in `server/device/mcp.ts` / `server/trpc/routers/documents.ts` / `server/trpc/routers/_app.ts` / `app/api/trpc/[trpc]/route.ts` / `lib/env.server.ts` that turns the test green. If a dependency is missing at wave C, that is a blocker to report — the consolidation ruling installs everything at wave A; `package.json` here is the no-op fallback only.
- RUN: the same command. VERIFY: the test PASSES.
- RETURN: `{ phase: "GREEN", files_changed, test_output }`. Never add features beyond the current AC.

**REFACTOR PHASE** (after orchestrator VERIFY_GREEN passes)
- Improve code if needed; keep tests green; RETURN: `{ phase: "REFACTOR", files_changed, still_passing }`.

### ASK-FIRST (never silent):

- Falling back from `@ai-sdk/mcp` to `@modelcontextprotocol/sdk` requires one line in the task artifact naming the workerd rejection that forced it.
- Any dependency beyond the six named in the brief.

### AFTER ALL ACs COMPLETE: the orchestrator dispatches `trpc-reviewer`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. RED evidence: bff-003 recorded failing before implementation — `POST /api/trpc/documents.list` answers 404 today (no api/trpc route); the driver output is captured at `.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/bff-003-documents-list.red.log`.
2. One test per AC in `packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs`.
3. `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` — exit 0 (held harness).
4. `pnpm run typecheck` — exit 0.
5. `pnpm --filter @holocron/web run lint` — exit 0.
6. `git diff --name-only` ⊆ write_allowed.
7. PRIMARY AC test_tier is integration against the real harness stack.
8. `validate_scenario.py` passes on every AC scenario; the captured artifact shows `documents: 19` and `nextCursor: null`, not just exit 0.
9. The 401 case reads the harness's real origin wire log (no mock counting).

## AGENT ASSIGNMENT

- **planner:** trpc-planner — owns the tRPC BFF design (router tree, procedure schemas, context, link strategy).
- **implementer:** trpc-implementer — routers, procedures, streaming generators, TanStack Query wiring (SPRINT.md table's Agent for this id).
- **reviewer:** trpc-reviewer — type safety, Zod validation, link/adapter correctness, stream lifecycle.

**Rationale:** the task is the BFF data path in the trpc triad's lane — the `documents.list` procedure, the per-request DeviceClient, and the fetch-adapter mount; it consumes SHELL07-002's key scope and SHELL07-006's foundation read-only.

## EVIDENCE GATES

- Gate 1: RED phase evidence — TDD_STATE values show each test went red before green.
- Gate 2: each AC has one test.
- Gate 3: all tests pass (test command, exit 0, against the held harness).
- Gate 4: typecheck clean.
- Gate 5: lint clean.
- Gate 6: scope compliance (`git diff --name-only` ⊆ writeAllowed).
- Gate 7: integration/e2e coverage — PRIMARY AC is `integration`; no unit PRIMARY.
- Gate 8: scenario un-fakeable — `validate_scenario.py` exit 0 on every AC scenario; captured artifact shows the seeded values (`documents: 19`, `nextCursor: null`).
- Gate 9: exact functional-flow ownership — this task owns no locked flow (`flow_ref: null` on all ACs); `verify` selects this task's own test file with a per-AC grep token (no broad commands).

## REVIEW CRITERIA (for trpc-reviewer)

**Must pass:**
- One test per AC; the 401 case counts real origin wire-log entries.
- RED evidence present in TDD_STATE history.
- Every router procedure is `protectedProcedure`; input is Zod-validated before any device call.
- Timeout/redirect-manual/fail-closed hardening present on every origin fetch (cloudflare-lens boundary contracts).
- SCOPE respected; the key value appears in no file, log, or artifact.

**Should verify:**
- `nextCursor` is literal JSON null at the end (absent-key vs null distinguishes termination).
- Module-scope cache holds public tool-list data only.
- The `route.ts` mount follows Next 16 conventions read from `node_modules/next/dist/docs`.

**Verdict:** APPROVED | NEEDS_FIXES

## DEPENDENCIES

- **Depends on:** SHELL07-002 (web scope + `HOLO_KEY_WEB`); SHELL07-006 (`protectedProcedure` + `createContext`). All sprint web deps are installed at wave A by SHELL07-001 per the consolidation ruling — this task's `package.json` edit is the no-op fallback.
- **Blocks:** SHELL07-009 (first-contact driver consumes the mounted surface); SHELL07-010 (AppRouter type + endpoint).
- **Parallel:** SHELL07-007 (sign-in wiring), SHELL07-009 (harness web-key) — same wave, disjoint files.

## NOTES

- **Type correction:** TYPE is INFRA per the frozen SPRINT.md table (the proposal's dispatch-label note claiming the table reads FEATURE is stale — the frozen table row says INFRA; INFRA stands, `tdd_mode` stays `red_first`, every AC keeps full RED → GREEN ceremony and `requires_red_evidence: true`).
- **Dependency ruling (consolidation):** SHELL07-001 (wave A) installs ALL sprint web deps — `@trpc/server`, `@trpc/client`, `@trpc/tanstack-react-query`, `@tanstack/react-query`, `zod`, the MCP client — in its single `package.json` edit. The proposal's brief ("add ALL new deps in one package.json edit") is superseded: this task's `package.json` edit is a no-op fallback — a missing dependency at wave C is a blocker to report, not a reason to expand the edit.
- **Merge note:** cloudflare-planner endorses the per-request DeviceClient with additions (now boundary contracts): `AbortSignal.timeout`, `redirect: 'manual'`, fail-closed without cause leakage, credentials only through the Headers-returning `env.server.ts` getter, and module-scope caching limited to public tool-list data (risk 21), never session-derived state.
- **Runtime commands:** test `bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs` · typecheck `pnpm run typecheck` · lint `pnpm --filter @holocron/web run lint`.
- **RED proof:** before this task, `POST /api/trpc/documents.list` answers 404 (`packages/web/app` has no api/trpc route; gate step 10 documents the same curl printing 404 today), zero DeviceClient code exists, and zero `@trpc/*` dependencies are installed — the driver fails at its first status assertion. Capture at `.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/bff-003-documents-list.red.log`.
- **Out of scope:** `documents.byId`/`search`/`share`, `conversations.*`, `device.status`, `chat.stream` — the fuller 04-api-design surface belongs to later sprints; do not gold-plate. Filter/query forwarding into the device call — UC-LIB's sprint (the device tool takes none today). Cursor pagination beyond page 1 — the device tool ignores cursor (declared latent gap, correct at 19 docs). Any proxy.ts, harness, or UI change — other tasks' frozen boundaries.
- **Scenario annotation:** three `must_not_observe` entries carry the empty/start-state signature in parentheses ("an empty list — the stub signature"; "`0` /mcp round trips — validation rejects first"; "no createdAt key — an incomplete mapping") — wording added to satisfy the scenario validator's NEG_OBSERVE_WEAK check; no assertion semantics changed.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SHELL07-008",
  "tdd_mode": "red_first",
  "verification_policy": { "requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true },
  "fixtures": {
    "held_harness_cold_stack": {
      "description": "The managed e2e harness cold-booted: real wrangler-local Worker on 127.0.0.1:8788, real Hono origin on 4111 serving /mcp under the web-scoped key e2e-web-bff-key, real device Postgres seeded by holo.ts seed:e2e --reset, real local D1, origin wire log running",
      "seed_method": "cli",
      "records": ["seed self-report documents: 19", "origin accepts the web key on /mcp (initialize 200)", "no session cookies in the requesting context"]
    },
    "signed_in_operator_over_seeded_archive": {
      "description": "The held harness plus the D1-bootstrapped operator signed in through the real /api/auth/sign-in/email",
      "seed_method": "ui_flow",
      "records": ["D1 user row operator@holocron.local (bootstrapped via real sign-up)", "a live better-auth session cookie harvested from real Set-Cookie", "device Postgres still holds the 19 seeded documents"]
    }
  },
  "requirements": [
    { "id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the held harness with 19 seeded documents and the operator signed in through the real sign-in WHEN the driver POSTs /api/trpc/documents.list with the session cookie (plus a limit-51 boundary probe) THEN the call returns all 19 documents with nextCursor JSON null and the out-of-range limit is rejected by Zod input validation", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs", "test_function": "SHELL07-008/authenticated documents.list returns the 19 seeded documents with a null nextCursor", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/authenticated documents.list returns the 19 seeded documents with a null nextCursor\"", "test_tier": "integration", "verification_service": "the held e2e harness: real wrangler-local Worker, real D1 session, real Hono origin, real seeded device Postgres, real MCP list_documents over /mcp under the web-scoped key", "surface_policy": "n/a (not a governed Playwright spec)", "maps_to_ac": null, "scenario": { "primary": true, "tier": "visible", "test_tier": "integration", "topology": "single-node", "verification_service": "the held harness: real Worker + real D1 + real Hono origin + real seeded Postgres + real MCP list_documents", "negative_control": { "would_fail_if": ["the procedure returns an empty or fabricated list (a stub resolver disconnected from the device)", "the DeviceClient never performs the real MCP initialize + tools/call round trip under the web key", "nextCursor is absent or non-null so TanStack Query's getNextPageParam never terminates the list"] }, "evidence": { "artifact_type": "api_response", "required_capture": true }, "cases": [ { "start_ref": "signed_in_operator_over_seeded_archive", "action": { "actor": "api_client", "steps": ["sign in through the real POST /api/auth/sign-in/email and harvest the Set-Cookie session", "POST /api/trpc/documents.list with the session cookie and default input"] }, "end_state": { "must_observe": ["result.data.documents has length `19`", "result.data.nextCursor is JSON `null`", "the title `Edge Inference Cost Curves` is present among the returned rows"], "must_not_observe": ["documents is `[]` (an empty list — the stub signature)", "HTTP `404` (the route absent)", "a nextCursor string pointing at a phantom second page"] } }, { "start_ref": "signed_in_operator_over_seeded_archive", "action": { "actor": "api_client", "steps": ["POST /api/trpc/documents.list with the session cookie and limit `51`"] }, "end_state": { "must_observe": ["a tRPC input-validation error rejecting limit `51` (Zod boundary, 1-50)"], "must_not_observe": ["a successful 200 accepting the out-of-range limit", "a device call made for the invalid input (`0` /mcp round trips — validation rejects first)"] } } ] } },
    { "id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the held harness with the origin wire log running WHEN the driver POSTs /api/trpc/documents.list with no cookie THEN the Worker answers 401 (tRPC UNAUTHORIZED) and the wire log shows zero /mcp requests", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs", "test_function": "SHELL07-008/unauthenticated documents.list answers 401 with zero device calls", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/unauthenticated documents.list answers 401 with zero device calls\"", "test_tier": "integration", "verification_service": "the held harness: real Worker + real D1 + real Hono origin whose real request log is the observation channel", "surface_policy": "n/a (not a governed Playwright spec)", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node", "verification_service": "the held harness: real Worker + real D1 + real Hono origin with its real wire log", "negative_control": { "would_fail_if": ["the guard is a stub that forwards to the device before rejecting (device calls appear in the wire log for a rejected caller)", "an unauthenticated request is answered with an empty-documents 200 masquerade instead of a 401", "the rejection is counted by a mock instead of the harness's real origin request log"] }, "evidence": { "artifact_type": "api_response", "required_capture": true }, "cases": [ { "start_ref": "held_harness_cold_stack", "action": { "actor": "api_client", "steps": ["snapshot the origin wire log", "POST /api/trpc/documents.list with no cookie header", "read the origin wire log again"] }, "end_state": { "must_observe": ["HTTP status `401`", "a tRPC error body with code `UNAUTHORIZED`", "`0` new `/mcp` entries in the origin wire log across the request"], "must_not_observe": ["an empty-documents `200` response", "any `/mcp` request from the worker in the delta", "HTTP `404` (the pre-sprint signature)"] } } ] } },
    { "id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the authenticated documents.list response WHEN the driver inspects each row THEN every row carries camelCase id/title/status/isPublic/date/createdAt with no raw device field names leaking", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs", "test_function": "SHELL07-008/document rows map onto the LibraryScreen contract", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/document rows map onto the LibraryScreen contract\"", "test_tier": "integration", "verification_service": "the held harness: real MCP list_documents rows mapped through the real procedure output", "surface_policy": "n/a (not a governed Playwright spec)", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node", "verification_service": "the held harness: real device rows through the real procedure mapping", "negative_control": { "would_fail_if": ["the mapping is a pass-through stub that leaks raw device rows (snake_case is_public) the LibraryScreen cannot render", "dates arrive as unparsed strings without the createdAt field SHELL07-010's rows need"] }, "evidence": { "artifact_type": "api_response", "required_capture": true }, "cases": [ { "start_ref": "signed_in_operator_over_seeded_archive", "action": { "actor": "api_client", "steps": ["POST /api/trpc/documents.list with the session cookie", "inspect each returned row's keys and values"] }, "end_state": { "must_observe": ["every row carries `title`, `status`, `isPublic`, `createdAt`", "the share-e2e-figures row has `isPublic: true`", "a title literal `Recovery sequence` present among the rows"], "must_not_observe": ["a raw device key `is_public` (snake_case) on any row", "a row missing `createdAt` (no createdAt key — an incomplete mapping)", "the raw `content` blob on every row (rows are list-shaped, not full documents)"] } } ] } },
    { "id": "TC-1", "type": "test_criterion", "description": "The same curl that prints 404 pre-sprint prints 401 after this task (gate step 10's observable).", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/unauthenticated documents.list answers 401 with zero device calls\"", "maps_to_ac": "AC-2" },
    { "id": "TC-2", "type": "test_criterion", "description": "The zero-device-call count reads the harness's real origin wire log, not a mock counter.", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/unauthenticated documents.list answers 401 with zero device calls\"", "maps_to_ac": "AC-2" },
    { "id": "TC-3", "type": "test_criterion", "description": "nextCursor is literal JSON null at the end of the list (present key, null value — not absent, not undefined).", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/authenticated documents.list returns the 19 seeded documents with a null nextCursor\"", "maps_to_ac": "AC-1" },
    { "id": "TC-4", "type": "test_criterion", "description": "The share-e2e-figures row reports isPublic true and every row carries createdAt.", "verify": "bun test packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs -t \"SHELL07-008/document rows map onto the LibraryScreen contract\"", "maps_to_ac": "AC-3" }
  ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-008",
  "commit_sha": "23c91894ce45cb4f4610e71a7fab68bc0379a6ac",
  "done": "SHELL07-008 landed on the task branch at 23c91894ce45cb4f4610e71a7fab68bc0379a6ac and was merged to main as 0761ef24b1c6de5e9001a258090ee45974f9f486: the protectedProcedure-only documents router with `list` (Zod {limit 1-50 default 25, cursor nullish}) in packages/web/server/trpc/routers/documents.ts plus the root router in packages/web/server/trpc/routers/_app.ts, the per-request MCP DeviceClient (real initialize + list_documents tools/call, AbortSignal.timeout + redirect:manual, fail-closed list-shaped row mapping) in packages/web/server/device/mcp.ts, the /api/trpc/[trpc] fetchRequestHandler mount in packages/web/app/api/trpc/[trpc]/route.ts, the Headers-returning getDeviceMcpHeaders getter for HOLO_KEY_WEB in packages/web/lib/env.server.ts, and the bff-003 lane packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs with RED/GREEN evidence under .tmp/SHELL07-008/cycle-1/{red,green}/ and the protocol RED copy at .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/bff-003-documents-list.red.log; all three per-AC verify commands pass with 0 failures, typecheck exits 0, and biome reports zero diagnostics on the touched files.",
  "deviations": [
    "The DeviceClient uses @modelcontextprotocol/sdk 1.30.0 (packages/web/server/device/mcp.ts:18-25) instead of the task's primary choice @ai-sdk/mcp, because @ai-sdk/mcp is absent from the workspace install and ai@7 ships no MCP client; this is the task's own named fallback, and package.json stayed untouched per the consolidation no-op ruling.",
    "The mount passes allowMethodOverride: true (packages/web/app/api/trpc/[trpc]/route.ts, handle()), which the task file never mentions, because tRPC v11 rejects POST-to-query with 405 METHOD_NOT_SUPPORTED by default while every AC drives POSTs.",
    "AC-3's 'a title literal `Recovery sequence` present among the rows' is not asserted against document rows because the seed inserts that title only as a document_assets figure title (packages/platform/src/db/seed-e2e.ts:267), never as a documents row; the test asserts the full satisfiable row contract and records the literal's true home in .tmp/SHELL07-008/cycle-1/green/ac3-row-contract.json.",
    "The lane boots its own run-scoped real stack (private Postgres 18 cluster, real Hono origin, real wire-capture fixture, workerd D1) following bff-002's proven shape per the orchestrator handoff, instead of attaching to the orchestrator-held 8788 harness the AC GIVEN describes.",
    "The test drives the raw v11 non-batch POST wire format directly because @trpc/client is not installed anywhere in the workspace, so no typed client could format the calls."
  ],
  "concerns": [
    "allowMethodOverride also admits GET for queries and subscriptions (mutations stay POST-only), so when chat.stream subscriptions land the mount will accept GET subscription requests unless revisited.",
    "documents.list forwards cursor strings to a device that ignores them (the declared latent gap in packages/platform/src/mcp/executor.ts:1629-1637), so once the archive exceeds the limit the procedure will keep returning the first page with nextCursor null — correct at 19 documents, silently wrong when the device grows real cursors.",
    "The wire-capture fixture's request-line sniffer glues pipelined requests (seq 2/3 in .tmp/SHELL07-008/cycle-1/green/ac2-unauthenticated-401.json show corrupted method fields), so consumers must count /mcp paths only and never read the method field literally.",
    "The lane depends on Homebrew postgresql@18 binaries (packages/web/e2e/sprint-07/bff-003-documents-list.test.mjs:65-77 pg18Bin) because PATH postgres is @16 and cannot CREATE EXTENSION vector; hosts without that formula need the SHELL07_008_PG18_BIN override.",
    "Trunk lint remains red with 13 pre-existing errors and 19 warnings unrelated to this diff; my files contribute zero diagnostics but the merge baseline is still not clean."
  ],
  "findings": [
    "The wave-A consolidation ruling did not actually install the MCP client or @trpc/client: @ai-sdk/mcp appears in no package.json or lockfile entry, and ai@7.0.84 exports no MCP subpath, so 'ai@7 already in packages/web' implied a client that does not exist.",
    "tRPC v11's server default method map is GET-only for queries (node_modules/@trpc/server/src/unstable-core-do-not-import/http/resolveResponse.ts:57) and only the allowMethodOverride map admits POST (:66), so a POST-first BFF wire needs the handler option explicitly.",
    "The shared :5432 nonprod cluster runs Homebrew postgresql@18 with pgvector 0.8.5, but PATH initdb/postgres resolve to postgresql@16, so any fresh private cluster must be created with @18 binaries or the seed dies on 'extension vector is not available' (captured at .tmp/SHELL07-008/cycle-1/red/infra-pg16-pgvector-failure.log).",
    "The MCP SDK transport overwrites any requestInit.signal with its own per-message AbortController (node_modules/@modelcontextprotocol/sdk/dist/esm/client/streamableHttp.js:301), so timeout hardening must ride a custom fetch wrapper rather than requestInit.",
    "tRPC v11's non-batch POST body is the raw Zod input JSON (node_modules/@trpc/server/src/unstable-core-do-not-import/http/contentType.ts:108-118) with a {result:{data}}/{error:{...}} response envelope — no JSON-RPC client envelope is required server-side.",
    "HOLO_ORIGIN_REQUEST_LOG records only /article and asset routes (packages/platform/src/http/origin-request-log.ts), so the wire-capture fixture is the only honest origin-side channel for /mcp zero-device-call counts.",
    "Seed fixture detail the plan did not encode: documents 12 (share-e2e-figures) and 18 (share-e2e-long) both carry the title 'Edge Inference Cost Curves' (packages/platform/src/db/seed-e2e.ts:233, :317), so title-based assertions on that literal match two rows."
  ],
  "scope_impact": [
    {"target": "SHELL07-009", "found": "The held harness still has no web-key provisioning: neither scripts/lib/e2e-web/harness.mjs nor scripts/lib/e2e-web/devvars.mjs mentions HOLO_KEY_WEB or e2e-web-bff-key at this trunk.", "change": "SHELL07-009 should add the run-scoped web key to the .dev.vars provisioning and the origin boot env (this lane proved the origin accepts HOLO_KEY_WEB from process env and the built worker reads it through env.server.ts), exporting it to the lane that drives /mcp."},
    {"target": "SHELL07-010", "found": "@trpc/client and @tanstack/react-query are still absent from the workspace despite the consolidation ruling assigning their install to wave A.", "change": "Before SHELL07-010 assumes a typed client, the wave-A dependency list needs re-checking and the missing packages installing via a proper package.json edit owned by a task allowed to touch it."},
    {"target": "TASK-SHELL07-008.md", "found": "AC-3's must_observe entry 'a title literal `Recovery sequence` present among the rows' is unsatisfiable against list_documents output because the title exists only on a document_assets row.", "change": "Annotate the entry in the task file the way the existing NEG_OBSERVE_WEAK annotations were handled (state it is a document_assets title, not a documents row) so reruns and validators stop chasing a phantom assertion."},
    {"target": "ROADMAP", "found": "The sprint-07 roadmap's tRPC BFF surface assumes POST-to-query works on a default tRPC mount.", "change": "Record the allowMethodOverride: true requirement (and its GET-subscription caveat) as a BFF boundary contract in the api-design technical requirement so later stream/subscription tasks inherit it deliberately."}
  ],
  "feedback": [
    "The task file's reading-list note 'ai@7 already in packages/web at package.json:45' reads as if an MCP client ships with ai@7; a wave-A dependency audit (grep the lockfile for @ai-sdk/mcp and @trpc/client) would have surfaced the gap before wave C and avoided a forced fallback.",
    "The scenario validator passed 'a title literal `Recovery sequence` present among the rows' even though the seed's documents table never carries that title; seeding EXPECTED_SEED-style title fixtures into the validator would let it reject unsatisfiable literals at plan time.",
    "Nothing in the task file or 04-api-design.md mentions that POST-to-query requires allowMethodOverride on the tRPC mount; one line in the api-design document would save the next BFF task the 405 debugging loop this task went through."
  ]
}
```
