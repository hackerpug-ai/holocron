# TASK: SHELL07-006 — tRPC foundation: initTRPC context resolving the BetterAuth session, protectedProcedure, and NO publicProcedure

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **AGENT:** planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> **POINTS:** 3 · **TYPE:** INFRA · **WAVE:** B · **STATUS:** Backlog · **PRIORITY:** P0
> **PROPOSED-BY:** trpc-planner · **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## BACKGROUND

CAP-AUTH-03's real boundary is per-call, in the tRPC context. Nothing auth-shaped exists in the tRPC layer today: zero `@trpc/*` code anywhere in the repo, no `server/trpc/` directory. SHELL07-001 (wave A, immediately before this task) lands `lib/auth.ts` (the BetterAuth instance over real D1) — this task builds the tRPC foundation that consumes it: `server/trpc/trpc.ts` (`initTRPC.context<TrpcContext>().create({ errorFormatter })` with `protectedProcedure = t.procedure.use(...)` throwing `TRPCError` UNAUTHORIZED when `ctx.session` is null) and `server/trpc/context.ts` (`createContext` receiving the Request, calling SHELL07-001's `lib/auth.ts` `getSession` with `req.headers`, returning `{ session, user }`). The lane test (`bff-002-protected-context.test.mjs`) runs in-process under bun: it constructs the real D1-backed auth via wrangler's local platform (real sqlite D1 with SHELL07-001's BetterAuth migrations), creates its own account through BetterAuth's real `signUpEmail` API, mints a real session cookie, and drives `createContext` with real Request objects — real services, no HTTP mount needed. The one observable: the test file passes — cookie-less and tampered contexts resolve session null, `protectedProcedure` rejects, and no `publicProcedure` export exists.

## CRITICAL CONSTRAINTS (Never tier)

- `createContext` maps a `getSession` throw or invalid cookie to `session: null` — NEVER a truthy swallowed-error context (CAP-AUTH-03's named failure mode).
- The trpc module exports `protectedProcedure` and exports NO `publicProcedure` — the router has no public surface by construction.
- `errorFormatter` strips stack traces and device diagnostic fields before the shape reaches any client.
- No `any`: context and procedure types derive from `initTRPC.context<TrpcContext>()` end to end.
- Workers bindings are read lazily inside function bodies (`env.server.ts:40` pattern) — importing `server/trpc/*` must never throw at module scope.

## SPECIFICATION

**Objective.** Every operator procedure fails closed without a session: the context resolves the real BetterAuth session from request headers, `protectedProcedure` rejects a null session with `TRPCError` code `UNAUTHORIZED` before any resolver work, and the module surface exposes no public procedure builder.

**Success state.** `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` reports all three tests passing over a real local D1 with a real BetterAuth account created through real `signUpEmail` — the captured output shows the seeded literal (`bff-002-op@holocron.local` session), the `UNAUTHORIZED` rejection, and the export-surface enumeration.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — createContext resolves the real session and fails closed [PRIMARY]

- **GIVEN:** the real D1-backed BetterAuth instance from `lib/auth.ts` (SHELL07-001) with BetterAuth's migrations applied and one account created through BetterAuth's own `signUpEmail` API against real local D1.
- **WHEN:** `createContext` is called with (a) a Request carrying that account's real session cookie, (b) a Request with zero cookies, and (c) a Request carrying a malformed `better-auth.session_token` value.
- **THEN:** (a) resolves the real session with the account's email; (b) and (c) resolve session null — never a thrown error, never a truthy swallowed-error context.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`
- **TEST_FUNCTION:** `SHELL07-006/createContext resolves the real BetterAuth session and fails closed`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real better-auth instance over real local D1 (wrangler local platform sqlite) with BetterAuth's real signUpEmail/signIn API
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t "SHELL07-006/createContext resolves the real BetterAuth session and fails closed"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "primary": true, "tier": "visible", "test_tier": "integration", "topology": "single-node",
  "verification_service": "real better-auth over real local D1 (wrangler local platform sqlite); real BetterAuth sign-up/sign-in",
  "negative_control": { "would_fail_if": [
    "createContext SWALLOWS a getSession error into a truthy context (fail-open stub — the CAP-AUTH-03 named failure mode)",
    "the session resolution is STUBBED (mock) to return a fixed object regardless of cookies",
    "the auth instance is DISCONNECTED from the D1 store (empty store) so even a real cookie resolves nothing (static result)"
  ] },
  "evidence": { "artifact_type": "stdout", "required_capture": true },
  "cases": [
    { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["mint a real session cookie through BetterAuth's real sign-in for bff-002-op@holocron.local", "call createContext with a Request whose headers carry that cookie"] },
      "end_state": { "must_observe": ["ctx.session.user.email equals the literal `bff-002-op@holocron.local`", "ctx.user.email equals the literal `bff-002-op@holocron.local` (the same account row)"], "must_not_observe": ["ctx.session is null despite the valid cookie", "an empty `{}` context"] } },
    { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["call createContext with a Request carrying zero cookie headers"] },
      "end_state": { "must_observe": ["the context object serializes with `\"session\": null` — exactly `1` session key holding JSON null", "the call returns normally: `0` exceptions, `1` context object"], "must_not_observe": ["a truthy session object (`1` session with fields)", "an empty `{}` context", "an error sentinel like `{ session: { error: true } }`"] } },
    { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["call createContext with a Request carrying a malformed `better-auth.session_token` value"] },
      "end_state": { "must_observe": ["the context object serializes with `\"session\": null` — exactly `1` session key holding JSON null", "`0` exceptions escape createContext — the call returns `1` context object"], "must_not_observe": ["a thrown error reaching the caller (`>= 1` exception)", "a truthy session derived from the tampered cookie (`1` session with fields)", "an empty `{}` context"] } }
  ]
}
```

### AC-2 — protectedProcedure rejects a null session with UNAUTHORIZED

- **GIVEN:** a null session in context (the cookie-less or tampered outcome of AC-1).
- **WHEN:** a probe procedure built with `protectedProcedure` is invoked.
- **THEN:** it throws `TRPCError` with code `UNAUTHORIZED` (httpStatus 401) before any resolver work.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`
- **TEST_FUNCTION:** `SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** real better-auth instance over real local D1; the real @trpc/server middleware chain
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t "SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node",
  "verification_service": "real better-auth over real local D1; the real @trpc/server middleware chain",
  "negative_control": { "would_fail_if": [
    "the middleware is a no-op STUB pass-through that lets a null session reach the resolver",
    "the procedure is authored as bare t.procedure instead of protectedProcedure — an EMPTY guard, the CAP-AUTH-03 named failure mode invisible in review",
    "the rejection is MOCKED (a hardcoded thrown error with no session check) rather than derived from the real null session"
  ] },
  "evidence": { "artifact_type": "stdout", "required_capture": true },
  "cases": [
    { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["invoke a probe procedure built with protectedProcedure under a context whose session is null"] },
      "end_state": { "must_observe": ["a TRPCError with code `UNAUTHORIZED`", "error.data.httpStatus `401`", "the probe's sentinel counter reads `0` (the resolver never ran)"], "must_not_observe": ["a successful resolver return (the unguarded start state)", "code `INTERNAL_SERVER_ERROR`", "the probe's sentinel counter reading `1` (resolver executed)", "an empty `{}` error shape"] } }
  ]
}
```

### AC-3 — the module surface exports no publicProcedure

- **GIVEN:** the compiled module surface of `packages/web/server/trpc/trpc.ts`.
- **WHEN:** the test enumerates the module's exports.
- **THEN:** `protectedProcedure` (and the `trpc` builder) are exported; no export named `publicProcedure` exists.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`
- **TEST_FUNCTION:** `SHELL07-006/the trpc module exports no publicProcedure`
- **TEST_TIER:** `integration`
- **VERIFICATION_SERVICE:** the real compiled module surface (import of server/trpc/trpc.ts under bun)
- **SURFACE_POLICY:** `n/a (not a governed Playwright spec)`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t "SHELL07-006/the trpc module exports no publicProcedure"`
- **GATE STEPS:** 10

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node",
  "verification_service": "the real compiled module surface of server/trpc/trpc.ts",
  "negative_control": { "would_fail_if": [
    "a publicProcedure export exists — a STATIC structural hole giving the router a public surface by construction (the guarantee CAP-AUTH-03 requires)",
    "the export enumeration is MOCKED to a fixed list instead of importing the real module"
  ] },
  "evidence": { "artifact_type": "stdout", "required_capture": true },
  "cases": [
    { "start_ref": "d1_auth_with_real_account", "action": { "actor": "cli_user", "steps": ["import the trpc module and enumerate its export names"] },
      "end_state": { "must_observe": ["an export named `protectedProcedure`", "an export named `trpc` (the initTRPC builder)"], "must_not_observe": ["an export named `publicProcedure`", "`0` exports (the empty-module start signature)"] } }
  ]
}
```

## TEST CRITERIA

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | createContext never returns a truthy session for a zero-cookie or malformed-cookie request. | AC-1 | `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t "SHELL07-006/createContext resolves the real BetterAuth session and fails closed"` |
| TC-2 | The rejection shape that reaches a caller carries no stack trace and no device diagnostic fields (errorFormatter strip). | AC-2 | `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t "SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED"` |
| TC-3 | No export named publicProcedure exists on the trpc module surface. | AC-3 | `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t "SHELL07-006/the trpc module exports no publicProcedure"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/web/lib/env.server.ts` [PRIMARY PATTERN] — Lines 26-71 — Lazy per-call binding reads; the comment at :40 explains why reads live inside function bodies; the Headers-returning getter at :71 is the shape every credential access follows.
2. `packages/web/lib/auth.ts` (SHELL07-001's wave-A deliverable; read it first in wave B) — whole file — The `auth.api.getSession({ headers })` surface createContext consumes; its D1 binding and secret sourcing.
3. `packages/platform/src/http/middleware/scoped-key.ts` — Lines 17, 74-92 — The repo's fail-closed auth-boundary precedent: a scope table that rejects before any work runs.
4. `brain/docs/TDD-METHODOLOGY.md` — Sections: TDD Cycle, Integration TDD, Verification Gates — RED → GREEN → REFACTOR for an in-process integration test.
5. `brain/docs/TESTING-HIERARCHY.md` — Sections: The Hierarchy, Task-Level Enforcement — Integration-first policy; this task's proofs are tier-1 integration against real D1.

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/server/trpc/trpc.ts` (NEW)
- `packages/web/server/trpc/context.ts` (NEW)
- `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` (NEW)

**WRITE-PROHIBITED:**

- `packages/web/lib/auth.ts` — SHELL07-001's deliverable, consumed read-only
- `packages/web/package.json` — owned by SHELL07-001 (wave A, per the consolidation ruling) with SHELL07-008 as no-op fallback only
- `packages/web/proxy.ts` — SHELL07-004's
- `packages/web/server/trpc/routers/**` — SHELL07-008's (wave C)
- `scripts/lib/e2e-web/harness.mjs`, `scripts/lib/e2e-web/devvars.mjs` — SHELL07-005/009's
- Any file not explicitly listed in write_allowed

## CODE PATTERN (from boundary contracts)

- `createContext` calls `auth.api.getSession({ headers })` against the real `lib/auth.ts` singleton; a thrown error maps to `session: null`, never a truthy context.
- The trpc module exports `protectedProcedure` and does NOT export any `publicProcedure` — no public surface by construction.
- `errorFormatter` strips stack traces and device diagnostic fields before the shape reaches the client.
- This task adds NO dependency and edits NO package.json (frozen boundary — see NOTES); it consumes whatever wave A installed.

## AGENT INSTRUCTIONS (TDD Flow — red_first)

### FOR EACH ACCEPTANCE CRITERION (AC-1, then AC-2, then AC-3):

**RED PHASE**
- READ: the AC definition, existing code patterns (READING LIST), SHELL07-001's landed `lib/auth.ts`.
- WRITE: ONE test in `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` exercising the GIVEN-WHEN-THEN (the initial RED for AC-1 is the missing-module import failure — capture the bun output as the RED artifact).
- RUN: `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`
- VERIFY: the test FAILS (recorded failure output, not just a hunch).
- RETURN: `{ phase: "RED", test_file, test_function, failure_output }`. Never write implementation code in RED.

**GREEN PHASE** (after orchestrator VERIFY_RED passes)
- WRITE: the minimal code in `server/trpc/context.ts` / `server/trpc/trpc.ts` that turns the test green.
- RUN: the same command. VERIFY: the test PASSES.
- RETURN: `{ phase: "GREEN", files_changed, test_output }`. Never add features beyond the current AC.

**REFACTOR PHASE** (after orchestrator VERIFY_GREEN passes)
- Improve code if needed; keep tests green; RETURN: `{ phase: "REFACTOR", files_changed, still_passing }`.

### AFTER ALL ACs COMPLETE: the orchestrator dispatches `trpc-reviewer`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. RED evidence: bff-002 recorded failing before implementation (missing-module import failure captured).
2. One test per AC in `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`.
3. `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` — exit 0.
4. `pnpm run typecheck` — exit 0.
5. `pnpm --filter @holocron/web run lint` — exit 0.
6. `git diff --name-only` ⊆ write_allowed.
7. PRIMARY AC test_tier is integration (real local D1 via the wrangler local platform).
8. `validate_scenario.py` passes on every AC scenario; the captured artifact shows the seeded literal (`bff-002-op@holocron.local` session) not just exit 0.

## AGENT ASSIGNMENT

- **planner:** trpc-planner — owns the tRPC BFF design (router tree, procedure schemas, context, link strategy).
- **implementer:** trpc-implementer — routers, procedures, streaming generators, TanStack Query wiring (SPRINT.md table's Agent for this id).
- **reviewer:** trpc-reviewer — type safety, Zod validation, link/adapter correctness, stream lifecycle.

**Rationale:** the task is pure tRPC-foundation work in the trpc triad's lane; no UI, no platform code, no auth-instance authoring (consumed read-only from SHELL07-001).

## EVIDENCE GATES

- Gate 1: RED phase evidence — TDD_STATE values show each test went red before green.
- Gate 2: each AC has one test.
- Gate 3: all tests pass (test command, exit 0).
- Gate 4: typecheck clean.
- Gate 5: lint clean.
- Gate 6: scope compliance (`git diff --name-only` ⊆ writeAllowed).
- Gate 7: integration/e2e coverage — PRIMARY AC is `integration`; no unit PRIMARY.
- Gate 8: scenario un-fakeable — `validate_scenario.py` exit 0 on every AC scenario; RED-against-start recorded; captured artifact shows the seeded value.
- Gate 9: exact functional-flow ownership — this task owns no locked flow (`flow_ref: null` on all ACs); `verify` selects this task's own test file with a per-AC grep token (no broad commands).

## REVIEW CRITERIA (for trpc-reviewer)

**Must pass:**
- One test per AC; tests verify the fail-closed boundary, not implementation shape.
- RED evidence present in TDD_STATE history.
- `createContext` never returns a truthy context on error/invalid cookie.
- No `publicProcedure` export; no `any`.
- SCOPE respected (`git diff --name-only` ⊆ writeAllowed).

**Should verify:**
- errorFormatter output carries no stack or device diagnostics.
- Types flow from `initTRPC.context<TrpcContext>()` with no casts.
- The test's D1 mechanism is a real sqlite D1 (wrangler local platform), not an in-memory stub.

**Verdict:** APPROVED | NEEDS_FIXES

## DEPENDENCIES

- **Depends on:** SHELL07-001 (lib/auth.ts BetterAuth instance + D1 migrations + all sprint web deps installed at wave A per the consolidation ruling).
- **Blocks:** SHELL07-008 (consumes protectedProcedure + createContext); SHELL07-010 (consumes the AppRouter contract transitively).
- **Parallel:** SHELL07-004 (proxy.ts gate), SHELL07-005 (operator bootstrap) — same wave, disjoint files.

## NOTES

- **Type correction (consolidation):** TYPE is INFRA per the consolidation type-correction; `tdd_mode` stays `red_first` — every AC keeps full RED → GREEN ceremony and `requires_red_evidence: true`.
- **Dependency ruling (consolidation):** SHELL07-001 (wave A) installs ALL sprint web deps — `@trpc/server`, `@trpc/client`, `@trpc/tanstack-react-query`, `@tanstack/react-query`, `zod`, the MCP client — in its single package.json edit, so wave B never blocks on a missing dependency and SHELL07-008's package.json edit is a no-op fallback. This task edits NO package.json.
- **Runtime commands:** test `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` · typecheck `pnpm run typecheck` · lint `pnpm --filter @holocron/web run lint`.
- **RED proof:** before this task, `packages/web/server/trpc/` does not exist, so the test file's import of `server/trpc/trpc.ts` fails outright (module not found — the captured bun output is the RED artifact), and zero `@trpc/*` dependencies exist in packages/web.
- **Out of scope:** any router or procedure (SHELL07-008, wave C); the client island and /library wiring (SHELL07-010, wave D); streaming, links, or chat surfaces (later sprints).

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SHELL07-006",
  "tdd_mode": "red_first",
  "verification_policy": { "requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true },
  "fixtures": {
    "d1_auth_with_real_account": {
      "description": "The real D1-backed BetterAuth stack from SHELL07-001 with migrations applied, plus one account created through BetterAuth's own signUpEmail API",
      "seed_method": "public_api",
      "records": ["D1 carries BetterAuth's migrated auth tables", "one real account row bff-002-op@holocron.local with a real scrypt hash", "a real session minted through BetterAuth's sign-in"]
    }
  },
  "requirements": [
    { "id": "AC-1", "type": "acceptance_criterion", "primary": true, "description": "GIVEN the real D1-backed BetterAuth instance with an account created via real signUpEmail WHEN createContext receives a real session cookie, zero cookies, and a malformed cookie THEN the real session resolves with the account email and the other two resolve session null, never a truthy swallowed-error context", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs", "test_function": "SHELL07-006/createContext resolves the real BetterAuth session and fails closed", "verify": "bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t \"SHELL07-006/createContext resolves the real BetterAuth session and fails closed\"", "test_tier": "integration", "verification_service": "real better-auth instance over real local D1 (wrangler local platform sqlite) with BetterAuth's real signUpEmail/signIn API", "surface_policy": "n/a (not a governed Playwright spec)", "maps_to_ac": null, "scenario": { "primary": true, "tier": "visible", "test_tier": "integration", "topology": "single-node", "verification_service": "real better-auth over real local D1 (wrangler local platform sqlite); real BetterAuth sign-up/sign-in", "negative_control": { "would_fail_if": ["createContext SWALLOWS a getSession error into a truthy context (fail-open stub — the CAP-AUTH-03 named failure mode)", "the session resolution is STUBBED (mock) to return a fixed object regardless of cookies", "the auth instance is DISCONNECTED from the D1 store (empty store) so even a real cookie resolves nothing (static result)"] }, "evidence": { "artifact_type": "stdout", "required_capture": true }, "cases": [ { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["mint a real session cookie through BetterAuth's real sign-in for bff-002-op@holocron.local", "call createContext with a Request whose headers carry that cookie"] }, "end_state": { "must_observe": ["ctx.session.user.email equals the literal `bff-002-op@holocron.local`", "ctx.user.email equals the literal `bff-002-op@holocron.local` (the same account row)"], "must_not_observe": ["ctx.session is null despite the valid cookie", "an empty `{}` context"] } }, { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["call createContext with a Request carrying zero cookie headers"] }, "end_state": { "must_observe": ["the context object serializes with `\"session\": null` — exactly `1` session key holding JSON null", "the call returns normally: `0` exceptions, `1` context object"], "must_not_observe": ["a truthy session object (`1` session with fields)", "an empty `{}` context", "an error sentinel like `{ session: { error: true } }`"] } }, { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["call createContext with a Request carrying a malformed `better-auth.session_token` value"] }, "end_state": { "must_observe": ["the context object serializes with `\"session\": null` — exactly `1` session key holding JSON null", "`0` exceptions escape createContext — the call returns `1` context object"], "must_not_observe": ["a thrown error reaching the caller (`>= 1` exception)", "a truthy session derived from the tampered cookie (`1` session with fields)", "an empty `{}` context"] } } ] } },
    { "id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN a null session in context WHEN a probe protectedProcedure is invoked THEN it throws TRPCError code UNAUTHORIZED (httpStatus 401) before any resolver work", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs", "test_function": "SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED", "verify": "bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t \"SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED\"", "test_tier": "integration", "verification_service": "real better-auth instance over real local D1; the real @trpc/server middleware chain", "surface_policy": "n/a (not a governed Playwright spec)", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node", "verification_service": "real better-auth over real local D1; the real @trpc/server middleware chain", "negative_control": { "would_fail_if": ["the middleware is a no-op STUB pass-through that lets a null session reach the resolver", "the procedure is authored as bare t.procedure instead of protectedProcedure — an EMPTY guard, the CAP-AUTH-03 named failure mode invisible in review", "the rejection is MOCKED (a hardcoded thrown error with no session check) rather than derived from the real null session"] }, "evidence": { "artifact_type": "stdout", "required_capture": true }, "cases": [ { "start_ref": "d1_auth_with_real_account", "action": { "actor": "api_client", "steps": ["invoke a probe procedure built with protectedProcedure under a context whose session is null"] }, "end_state": { "must_observe": ["a TRPCError with code `UNAUTHORIZED`", "error.data.httpStatus `401`", "the probe's sentinel counter reads `0` (the resolver never ran)"], "must_not_observe": ["a successful resolver return (the unguarded start state)", "code `INTERNAL_SERVER_ERROR`", "the probe's sentinel counter reading `1` (resolver executed)", "an empty `{}` error shape"] } } ] } },
    { "id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the compiled module surface of server/trpc/trpc.ts WHEN exports are enumerated THEN protectedProcedure and trpc are exported and no publicProcedure export exists", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs", "test_function": "SHELL07-006/the trpc module exports no publicProcedure", "verify": "bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t \"SHELL07-006/the trpc module exports no publicProcedure\"", "test_tier": "integration", "verification_service": "the real compiled module surface (import of server/trpc/trpc.ts under bun)", "surface_policy": "n/a (not a governed Playwright spec)", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "integration", "topology": "single-node", "verification_service": "the real compiled module surface of server/trpc/trpc.ts", "negative_control": { "would_fail_if": ["a publicProcedure export exists — a STATIC structural hole giving the router a public surface by construction (the guarantee CAP-AUTH-03 requires)", "the export enumeration is MOCKED to a fixed list instead of importing the real module"] }, "evidence": { "artifact_type": "stdout", "required_capture": true }, "cases": [ { "start_ref": "d1_auth_with_real_account", "action": { "actor": "cli_user", "steps": ["import the trpc module and enumerate its export names"] }, "end_state": { "must_observe": ["an export named `protectedProcedure`", "an export named `trpc` (the initTRPC builder)"], "must_not_observe": ["an export named `publicProcedure`", "`0` exports (the empty-module start signature)"] } } ] } },
    { "id": "TC-1", "type": "test_criterion", "description": "createContext never returns a truthy session for a zero-cookie or malformed-cookie request.", "verify": "bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t \"SHELL07-006/createContext resolves the real BetterAuth session and fails closed\"", "maps_to_ac": "AC-1" },
    { "id": "TC-2", "type": "test_criterion", "description": "The rejection shape that reaches a caller carries no stack trace and no device diagnostic fields (errorFormatter strip).", "verify": "bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t \"SHELL07-006/protectedProcedure rejects a null session with UNAUTHORIZED\"", "maps_to_ac": "AC-2" },
    { "id": "TC-3", "type": "test_criterion", "description": "No export named publicProcedure exists on the trpc module surface.", "verify": "bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs -t \"SHELL07-006/the trpc module exports no publicProcedure\"", "maps_to_ac": "AC-3" }
  ]
}
-->
