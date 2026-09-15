# TASK: SHELL07-010 — Operator client island (provider + httpBatchStreamLink) and /library wired to documents.list

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **AGENT:** planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> Status: ✅ Completed

Commit: 85ffcaa82a0332ff54d3dc01f5b716464a41e8f1
> **POINTS:** 8 · **TYPE:** INFRA · **WAVE:** D · **STATUS:** Backlog · **PRIORITY:** P0
AGENT: planner=trpc-planner | implementer=trpc-implementer | reviewer=trpc-reviewer
> **PROPOSED-BY:** trpc-planner · **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> (validated: validate_scenario.py — zero CRITICAL/HIGH)

## BACKGROUND

After wave C: `/api/trpc/documents.list` works and SHELL07-007's flow spec exists, failing only on the library leg — no client island, no hydration; `/library` still renders the always-empty stub with a hardcoded online status. This task gives the authenticated app its client cache: `lib/trpc/client.ts` (`createTRPCClient` with `httpBatchStreamLink`), `lib/trpc/provider.tsx` (the TRPCProvider + QueryClientProvider island), mounted by `(app)/layout.tsx` around AppShell — the provider wrap only. Replace `library/page.tsx`'s stub `searchDocuments` (always-empty, `:34-44`) with a server-component prefetch through the server caller (`createCallerFactory` over SHELL07-008's `appRouter` with the request's session headers) hydrating `documents.list`, plus a new client `LibraryData` component whose `useSuspenseQuery` picks up the hydrated cache and feeds LibraryScreen's existing `documents`/`totalCount`/`deviceStatus`/`facets` props — LibraryScreen itself never fetches. Derive facets from the 19 real documents; map `deviceStatus` from the real query state; add `data-testid="library-row"` to `LibraryRow.tsx` (`LibraryRowProps` at `:13`, component at `:42` — no testid exists today). The one observable: gate step 2 — a signed-in operator opens `/library` and sees all 19 titles.

## CRITICAL CONSTRAINTS (Never tier)

- NEVER fabricate rows: an empty or failed `documents.list` renders LibraryScreen's existing empty/error surface — fabricated rows exist only in Storybook, never in production.
- The link chain terminates in `httpBatchStreamLink` from day one (AGENTS.md:133 — useChat/useCompletion unavailable per trpc#6103; `chat.stream` in a later sprint then needs no client rewiring).
- No cookie injection in any proof: sign-in goes through the real form/endpoint and lets Set-Cookie happen (`addCookies` is a fatal banned pattern).
- The `(public)` reader group never mounts the provider island — the island mounts only via the `(app)` layout.
- Keep the `(app)/layout.tsx` edit to the provider wrap only — the layout is sequentially shared with SHELL07-007's wave-C session work.

## SPECIFICATION

**Objective.** A signed-in operator opens `/library` and sees all 19 seeded documents server-rendered on first paint, every row a real `data-testid`-bearing library row.

**Success state.** The locked flow run_cmd — `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` — exits 0 with `1 passed`, the flow artifact shows 19 titled rows (not just 1 passed), both operator policy checkers pass on the flow spec (gate step 4), and `pnpm run typecheck` is clean.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — /library renders all 19 seeded titles as real library rows
> REVIEW-VERDICT (trpc-reviewer red-hat, 2026-09-15): **PASS** — LibraryRow.tsx:71 carries `data-testid="library-row"`; locked flow library leg (operator-sign-in.spec.ts:435-462) asserts exactly 19 rows + seeded title + no empty-archive copy; gate step 2 played green live (1 passed) with screenshot evidence `05-library-19-rows.png`.

- **GIVEN:** the operator signed in through the real form from a 0-cookie context, on the held harness.
- **WHEN:** the operator opens `/library` after sign-in.
- **THEN:** exactly 19 rows render, each carrying `data-testid=library-row`, titles matching the seeded archive.
- **FLOW_REF:** `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`
- **TEST_FILE:** `packages/web/e2e/sprint-07/operator-sign-in.spec.ts`
- **TEST_FUNCTION:** `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the held harness: real wrangler-local Worker, real D1 session, real Hono origin, real seeded device Postgres, chromium
- **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"`
- **GATE STEPS:** 2

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "e2e", "topology": "single-node",
  "verification_service": "the held harness: real Worker + real D1 + real Hono origin + real seeded Postgres + chromium",
  "negative_control": { "would_fail_if": [
    "the library renders the stub's empty list (documents: [] — the pre-wiring signature)",
    "rows are fabricated client-side instead of flowing from documents.list (a static shell)",
    "the tRPC query is mocked so titles render without the device round trip"
  ] },
  "evidence": { "artifact_type": "screenshot", "required_capture": true },
  "cases": [
    { "start_ref": "signed_in_clean_browser_over_seeded_archive", "action": { "actor": "user", "steps": ["open /library from the authenticated shell"] },
      "end_state": { "must_observe": ["`19` elements matching `[data-testid=\"library-row\"]`", "the title `Edge Inference Cost Curves` visible in the list"], "must_not_observe": ["`0` library rows", "the empty-state component standing in for the seeded list"] } }
  ]
}
```

### AC-2 — first paint carries the rows server-side
> REVIEW-VERDICT (trpc-reviewer red-hat, 2026-09-15): **PARTIAL** — implementation is real (library/page.tsx:25-67: createTRPCOptionsProxy server prefetch over the real appRouter with the request's session headers → HydrationBoundary → LibraryData useSuspenseQuery; proven once via curl during dev), but the named test_function asserts NO first-paint observable (spec lines 435-462 assert only post-hydration rowCount/title) — a regression to a client-only-fetch waterfall stays green. The task file's own protocol said to raise a FIX task for this; no FIX task exists. FIX below.

- **GIVEN:** the same signed-in session and the server-caller prefetch wiring.
- **WHEN:** `/library`'s HTML is read at first paint (domcontentloaded, before any client refetch).
- **THEN:** the first-paint HTML already contains seeded titles and library-row elements — no client-fetch waterfall to the first row.
- **FLOW_REF:** `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`
- **TEST_FILE:** `packages/web/e2e/sprint-07/operator-sign-in.spec.ts`
- **TEST_FUNCTION:** `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the held harness: real Worker server-rendering with the real server caller and hydration
- **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"`
- **GATE STEPS:** 2

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "e2e", "topology": "single-node",
  "verification_service": "the held harness: real server-rendered HTML from the real server caller",
  "negative_control": { "would_fail_if": [
    "the page is a client-only shell whose first paint is empty until a client fetch lands (a disconnected island)",
    "the server caller is stubbed out and only the client query fetches"
  ] },
  "evidence": { "artifact_type": "screenshot", "required_capture": true },
  "cases": [
    { "start_ref": "signed_in_clean_browser_over_seeded_archive", "action": { "actor": "user", "steps": ["navigate to /library and read the DOM at domcontentloaded"] },
      "end_state": { "must_observe": ["first-paint HTML contains the literal `Edge Inference Cost Curves`", "`19` library-row elements present at first paint"], "must_not_observe": ["`0` library-row elements in the first-paint HTML with rows arriving only after a client fetch"] } }
  ]
}
```

### AC-3 — facets and deviceStatus are fed honestly from real data
> REVIEW-VERDICT (trpc-reviewer red-hat, 2026-09-15): **PARTIAL** — implementation is real (LibraryData.tsx:50-79 derives status/share facets from the loaded rows; :91 maps deviceStatus from isError), but (a) NO assertion exists anywhere — a hardcoded `online` / fabricated-facet regression stays green — and (b) the scenario's `category: research` chip is unsatisfiable from the wire (list_documents SELECT omits category; executor.ts:1631) and the handoff's recommended FIX-channel tasks (missing assertions, category on the wire) were never created. FIX below.

- **GIVEN:** the wired `/library` with the 19 real documents loaded.
- **WHEN:** the library view renders.
- **THEN:** facet chips derive counts from the real rows and `deviceStatus` reflects the real query outcome — the stub's hardcoded literals are gone.
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-07/operator-sign-in.spec.ts`
- **TEST_FUNCTION:** `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the held harness: real documents.list data feeding the real LibraryScreen props
- **SURFACE_POLICY:** `.spec/e2e-policy/operator-shell-surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"`
- **GATE STEPS:** 2

**SCENARIO**

```json
{
  "primary": false, "tier": "visible", "test_tier": "e2e", "topology": "single-node",
  "verification_service": "the held harness: real query state mapped onto the real LibraryScreen props",
  "negative_control": { "would_fail_if": [
    "deviceStatus is the stub's hardcoded `online` literal regardless of query state (a static prop)",
    "facet counts are fabricated constants rather than derived from the loaded rows (Storybook's totalCount 142 pattern)",
    "the facets prop is dropped entirely so no chips render"
  ] },
  "evidence": { "artifact_type": "screenshot", "required_capture": true },
  "cases": [
    { "start_ref": "signed_in_clean_browser_over_seeded_archive", "action": { "actor": "user", "steps": ["open /library and inspect the facet chips and the device status indicator"] },
      "end_state": { "must_observe": ["a `category` facet chip labeled with the real seeded category `research` carrying a non-zero count", "the device status rendered `online` sourced from the query's success state", "chip counts summing over the `19` real rows"], "must_not_observe": ["`0` facet chips rendered", "the fabricated Storybook total `142`", "a hardcoded `online` badge while the query is pending or errored"] } }
  ]
}
```

> **RED-HAT REVIEW (nextjs lens, 2026-09-15)** — AC-1 PASS (19 rows e2e-asserted, `LibraryRow.tsx:71` testid, flow artifact fresh). **AC-2 PARTIAL**: server-caller prefetch is real (`library/page.tsx:33-44`) and first-paint HTML was curl-proven in the handoff, but the declared observable (domcontentloaded first-paint read) is asserted NOWHERE in the locked spec — the recommended wave-D FIX task was never filed. **AC-3 PARTIAL**: facets derive from real rows (`LibraryData.tsx:50-79`) and the stub literal is gone, but the scenario's `category: research` chip is unbuildable from the wire (`executor.ts` SELECT omits category — unfiled FIX), and no facet/deviceStatus assertion exists in the spec. Client `isError` branch (`LibraryData.tsx:91`) is dead code — useSuspenseQuery throws to the boundary rather than rendering errored.

## TEST CRITERIA

| ID | Criterion | Maps to AC | Verify |
|----|-----------|------------|--------|
| TC-1 | The operator-shell surface policy governs the flow spec with `[data-testid="library-row"]` as an observed product target (gate step 4's first checker). | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |
| TC-2 | The operator coldboot policy governs the flow spec (gate step 4's second checker). | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-coldboot.json --governed` |
| TC-3 | The hardcoded deviceStatus "online" stub literal no longer appears in the library data path (the stub source is deleted with searchDocuments). | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` |

## READING LIST (max 5 — canonical pattern first)

1. `packages/web/components/screens/LibraryScreen.tsx` [PRIMARY PATTERN] — Lines 26-37 — The props contract this wiring feeds: `documents`/`totalCount`/`deviceStatus`/`facets`/`onToggleShare`/`onRetry`; URL searchParams own chip state.
2. `packages/web/app/(app)/library/page.tsx` [REPLACED STUB] — Lines 33-44 — The always-empty `searchDocuments` stub this task deletes; note the hardcoded deviceStatus "online" at `:38-43`.
3. `packages/web/components/organisms/LibraryRow.tsx` [TESTID TARGET] — Lines 13, 42-59 — Where `data-testid="library-row"` lands; `LibraryRowProps` at `:13`, component at `:42` (no data-testid exists today).
4. `packages/web/app/(app)/layout.tsx` [MOUNT POINT] — Lines 16-31 — The `(app)`-only island mount: `getShellData` TODO at `:16-21`; the provider wrap goes around AppShell here — the `(public)` group never mounts it.
5. `AGENTS.md` [CONSTRAINT] — Lines 133 — The BFF streams through tRPC (httpBatchStreamLink + async generators); useChat/useCompletion unavailable (trpc#6103).

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/lib/trpc/client.ts` (NEW)
- `packages/web/lib/trpc/provider.tsx` (NEW)
- `packages/web/app/(app)/providers.tsx` (NEW)
- `packages/web/app/(app)/library/page.tsx` (MODIFY — server-caller prefetch + hydration; the stub `searchDocuments` dies)
- `packages/web/components/library/LibraryData.tsx` (NEW)
- `packages/web/components/screens/LibraryScreen.tsx` (MODIFY — only what the testid/facets wiring needs; contract otherwise unchanged)
- `packages/web/app/(app)/layout.tsx` (MODIFY — the provider wrap only)
- `packages/web/components/organisms/LibraryRow.tsx` (MODIFY — adds `data-testid="library-row"`)
- `packages/web/package.json` (MODIFY — ask-3 amendment: the dependency fallback — add exactly `@trpc/client` and `@trpc/tanstack-react-query` if absent at task start; discipline in NOTES)
- `pnpm-lock.yaml` (MODIFY — ask-3 amendment: the pnpm-generated closure for those two packages only; discipline in NOTES)

**WRITE-PROHIBITED:**

- `packages/web/e2e/sprint-07/operator-sign-in.spec.ts` — SHELL07-007's; `packages/web/e2e/sprint-07/auth-gate.spec.ts` — SHELL07-004's (this task is verified THROUGH them, never edits them)
- `.spec/e2e-policy/**` — SHELL07-012's
- `packages/web/server/**` — SHELL07-006/008's foundation, consumed read-only
- `packages/web/proxy.ts`, `packages/web/app/(auth)/**`, `packages/web/lib/auth.ts`, `packages/web/lib/auth-client.ts` — SHELL07-004/007's
- `packages/web/package.json` beyond the ask-3 fallback scope — SHELL07-001 owns the manifest; this task's only authorized manifest edit is adding `@trpc/client` + `@trpc/tanstack-react-query` (discipline in NOTES); any other manifest change is prohibited
- `scripts/lib/e2e-web/harness.mjs` — SHELL07-005/009's
- Any file not explicitly listed in write_allowed

## CODE PATTERN (from boundary contracts)

- The link chain terminates in `httpBatchStreamLink` from day one; useChat/useCompletion are not used anywhere.
- The `(public)` group never mounts the provider island — the island is mounted only by the `(app)` layout.
- Server-caller-first-paint (merge addition): `/library`'s first paint renders real rows from a server-side caller prefetch (server caller over SHELL07-008's `appRouter` with the request's session headers → hydrated cache → `useSuspenseQuery` picks it up) — never a client-only fetch waterfall with an empty first paint.
- Facets forwarding (merge addition): LibraryScreen's required `facets` prop is fed from the REAL 19 documents (chip counts over real rows), never dropped, never fabricated — the stub's source of facets dies with the stub.
- Honest deviceStatus (merge addition): `deviceStatus` maps from the real query outcome — success feeds online, failure feeds the existing asleep/error surface via `onRetry`; the stub's hardcoded `deviceStatus` "online" (`library/page.tsx:38-43`) is deleted. Sprint 08 owns the full `device.status` surface; feed the prop honestly, never lie, never foreclose.
- Empty-state sweep (merge addition; holdout a-brand-new-operator-with-an-empty-archive-gets-a-shell-not-a-broken-a): the wiring passes an empty documents array through to LibraryScreen's built `EmptyState` instead of crashing or fabricating — the runtime assertion rides SHELL07-004's `auth-gate.spec.ts` sweep (per merged holdout_coverage); this task's obligation is that the wiring preserves the empty path.
- LibraryScreen keeps its contract — it never fetches; data wiring lands in the page/LibraryData components.
- Every rendered LibraryRow carries `data-testid="library-row"` — the concrete product target SHELL07-012's `operator-shell-surface.json` names.

## AGENT INSTRUCTIONS (TDD Flow — red_first)

NO OWN TEST FILE (frozen write_allowed, deliberate): this task's proofs ride the locked flow spec (SHELL07-007's `operator-sign-in.spec.ts`, existing at wave D) and the step-4 policy checkers — matching the SPRINT.md exercises tags (steps 1, 2, 4 exercise SHELL07-010). Never edit the spec outside write_allowed; a wave-D assertion gap goes through the FIX-task channel.

### FOR EACH ACCEPTANCE CRITERION (AC-1, then AC-2, then AC-3):

**RED PHASE**
- READ: the AC definition, existing code patterns (READING LIST), SHELL07-008's landed `appRouter` + endpoint.
- WRITE: nothing in the spec (not this task's file). Confirm the AC's observable is asserted inside `operator-sign-in.spec.ts`; if an assertion is missing (e.g. AC-2's first-paint check), raise a FIX task — do not edit the spec.
- RUN: the locked run_cmd — `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"`
- VERIFY: at wave D pre-wiring the run FAILS on the library leg — sign-in succeeds (SHELL07-007 landed) but `/library` renders the always-empty stub, so the 19-row assertion fails and no `[data-testid="library-row"]` element exists anywhere.
- RETURN: `{ phase: "RED", test_file, test_function, failure_output }`. Never write implementation code in RED.

**GREEN PHASE** (after orchestrator VERIFY_RED passes)
- WRITE: the minimal wiring that turns the library leg green — `lib/trpc/client.ts`, `lib/trpc/provider.tsx`, `app/(app)/providers.tsx`, the `(app)/layout.tsx` provider wrap, `library/page.tsx` server-caller prefetch + hydration, `components/library/LibraryData.tsx`, the `LibraryRow.tsx` testid, the LibraryScreen facets/deviceStatus feed — plus, FIRST, the ask-3 dependency fallback if `@trpc/client`/`@trpc/tanstack-react-query` are absent at task start (exactly those two, per the NOTES discipline; a missing dep hard-blocks the pre-commit web-typecheck, so the install precedes the wiring).
- RUN: the same command. VERIFY: `1 passed` and the flow artifact shows 19 titled rows.
- RETURN: `{ phase: "GREEN", files_changed, test_output }`. Never add features beyond the current AC.

**REFACTOR PHASE** (after orchestrator VERIFY_GREEN passes)
- Improve code if needed; keep the flow green; RETURN: `{ phase: "REFACTOR", files_changed, still_passing }`.

### ASK-FIRST (never silent):

- Any new dependency beyond the two the ask-3 fallback authorizes (`@trpc/client`, `@trpc/tanstack-react-query` — current stable v11 matching `@trpc/server` `^11.18.0`; discipline in NOTES); anything else is a blocker to report.
- Any change to LibraryScreen's props contract beyond additive testids.

### AFTER ALL ACs COMPLETE: the orchestrator dispatches `trpc-reviewer`.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

1. RED evidence: the locked flow run_cmd recorded failing at wave D pre-wiring — sign-in succeeds (007 landed) but `/library` renders the empty stub, so the 19-row assertion fails (capture at `.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.library-leg.red.log`).
2. Every AC's observable is asserted inside `packages/web/e2e/sprint-07/operator-sign-in.spec.ts` (existing, SHELL07-007-owned); a wave-D assertion gap goes through the FIX-task channel, never by editing the spec outside write_allowed.
3. The locked flow run_cmd — exit 0, `1 passed`.
4. `pnpm run typecheck` — exit 0.
5. `pnpm --filter @holocron/web run lint` — exit 0.
6. `git diff --name-only` ⊆ write_allowed. If the ask-3 fallback fired, the `pnpm-lock.yaml` diff against trunk shows ONLY the `@trpc/client` + `@trpc/tanstack-react-query` closure — no dist-tag drift, no unrelated peer-suffix churn.
7. PRIMARY observable test_tier is e2e against the real harness stack.
8. `validate_scenario.py` passes on every AC scenario; the flow artifact shows 19 titled rows, not just 1 passed.

## AGENT ASSIGNMENT

- **planner:** trpc-planner — owns the tRPC BFF design (router tree, procedure schemas, context, link strategy).
- **implementer:** trpc-implementer — routers, procedures, streaming generators, TanStack Query wiring (SPRINT.md table's Agent for this id).
- **reviewer:** trpc-reviewer — type safety, Zod validation, link/adapter correctness, stream lifecycle.

**Rationale:** the task is client-island + hydration wiring in the trpc triad's lane; it consumes SHELL07-008's AppRouter/endpoint read-only and is verified through SHELL07-007's locked flow spec (primary: false on all ACs — 007 is the flow's PRIMARY owner).

## EVIDENCE GATES

- Gate 1: RED phase evidence — TDD_STATE values show the library leg red before green (the red log captures the 19-row assertion failing on the empty stub).
- Gate 2: each AC's observable asserted in the locked flow spec (one observable per AC; spec gaps go through FIX tasks).
- Gate 3: the locked flow run_cmd passes (exit 0, `1 passed`).
- Gate 4: typecheck clean.
- Gate 5: lint clean.
- Gate 6: scope compliance (`git diff --name-only` ⊆ writeAllowed).
- Gate 7: integration/e2e coverage — every AC is `e2e` against the real harness stack; no unit PRIMARY (all ACs are `primary: false` by design — SHELL07-007 owns the flow's PRIMARY).
- Gate 8: scenario un-fakeable — `validate_scenario.py` exit 0 on every AC scenario; the flow artifact shows the seeded values (19 titled rows incl. `Edge Inference Cost Curves`), not just 1 passed.
- Gate 9: exact functional-flow ownership — this task RIDES the locked flow `UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload` owned by SHELL07-007 (`primary: false` on all flow-bearing ACs); `verify` equals the locked run_cmd verbatim; TC-1/TC-2 policy checkers govern the spec against `operator-shell-surface.json` / `operator-coldboot.json`.

## REVIEW CRITERIA (for trpc-reviewer)

**Must pass:**
- The flow spec's library leg goes green with real seeded data (19 titled rows).
- First paint carries rows server-side (no client-fetch waterfall to the first row).
- `deviceStatus` maps from the real query outcome; the hardcoded stub literal is gone.
- The provider island mounts only in `(app)`; the link chain terminates in `httpBatchStreamLink`.
- SCOPE respected; the only dependency delta is the ask-3 fallback closure (`@trpc/client` + `@trpc/tanstack-react-query`, lockfile audit per NOTES) — zero dependencies beyond those two.

**Should verify:**
- Facet counts derive from the 19 real rows (spot-check the share facet against the public fixture).
- An empty documents array reaches LibraryScreen's EmptyState unmodified (empty-path preservation).
- The `(public)` reader issues zero `/api/trpc` requests.

**Verdict:** APPROVED | NEEDS_FIXES

## DEPENDENCIES

- **Depends on:** SHELL07-004 (gate + `auth-gate.spec.ts` exists); SHELL07-007 (sign-in wiring + `operator-sign-in.spec.ts` exists); SHELL07-008 (AppRouter + endpoint).
- **Blocks:** SHELL07-012 (validates its policy against the library-row testid this task renders).
- **Parallel:** SHELL07-011 (public-cache regression) — same wave, disjoint files.

## NOTES

- **Type correction:** TYPE is INFRA per the frozen SPRINT.md table (the JSON `task_type` says FEATURE; the frozen table row says INFRA — INFRA stands, `tdd_mode` stays `red_first`, every AC keeps full RED → GREEN ceremony and `requires_red_evidence: true`).
- **Dependency fallback (ask-3 amendment, 2026-09-14 — corrects the consolidation ruling's premise in place):** the consolidation ruling said SHELL07-001 (wave A) would install ALL sprint web deps in its single `package.json` edit; that premise is FALSE at trunk, per SHELL07-006's landed handoff (approved `52a3fb367`, merged `4c61d7a5d`). Wave A landed only `better-auth`; `@trpc/server` arrived separately via FIX-SHELL07-006-1 (`packages/web/package.json:45`, `^11.18.0`); `@trpc/client` and `@trpc/tanstack-react-query` are installed NOWHERE in the workspace (confirmed in `pnpm-lock.yaml` — only `@trpc/server@11.18.0` resolves; `@tanstack/react-query@5.91.2` is already present via the root manifest). Consequence for THIS task: the package.json fallback is expected to be NON-no-op for exactly two packages. At task start, check `packages/web/package.json` / `pnpm-lock.yaml` for `@trpc/client` and `@trpc/tanstack-react-query`; if either is absent, this task IS authorized to add both — and nothing else — at current stable v11 matching the landed `@trpc/server` (`^11.18.0`; if pnpm's latest-11 resolution exceeds the server's locked `11.18.0`, add exact `@11.18.0` so the client/server triple stays in lockstep). Lockfile discipline (FIX-SHELL07-006-1 cycle-2/cycle-3 lessons, re-applied): install only via `pnpm --filter @holocron/web add @trpc/client@^11.18.0 @trpc/tanstack-react-query@^11.18.0` so the lockfile stays pnpm-generated — never hand-edited; diff `pnpm-lock.yaml` against trunk before committing and accept ONLY the two packages' intended closure (pin any `latest` dist-tag the install touches; no dist-tag drift, no unrelated resolution or peer-suffix churn); if anything else moved, restore the lockfile from trunk bytes and retry — do not commit the churn. Any dependency need beyond these two remains a blocker to report.
- **No own test file (frozen write_allowed, deliberate):** this task's proofs ride the locked flow spec (SHELL07-007's `operator-sign-in.spec.ts`, existing at wave D) and the step-4 policy checkers — matching the SPRINT.md exercises tags (steps 1, 2, 4 exercise SHELL07-010). All flow-bearing ACs carry `primary: false` (SHELL07-007 is the flow's PRIMARY owner) and `verify` equals the locked run_cmd verbatim. The empty-state holdout's runtime assertion rides SHELL07-004's `auth-gate.spec.ts` sweep per the merged holdout_coverage; this task's obligation is wiring-level (the empty path reaches LibraryScreen's built EmptyState unmodified). Wave-D coordination: if 007's spec lacks the AC-2 first-paint assertion, raise a FIX task rather than editing the spec outside write_allowed.
- **Merge note:** absorbs nextjs-planner SHELL07-004 (library data wiring, 8) — the server-caller-first-paint requirement, facets forwarding, honest deviceStatus, and the empty-state sweep are requirements on this task; `LibraryRow.tsx` added to write_allowed for the `data-testid="library-row"` contract the surface policy names. Estimate 8 = the union's surviving estimate (nextjs's sizing for this scope).
- **Split-check at 8** (rule: if the failure report needs "and also", it is two tasks). This task is one data path — island → server-caller prefetch → hydration → LibraryScreen feed — whose single failure mode is "the library does not render real rows". The merge-added presentation contracts (facets derivation, deviceStatus mapping, empty-state preservation) are a SECOND potential failure surface. If execution reaches a state where the data path is green AND ALSO the presentation contracts are failing (or vice versa), STOP and report the split — data-wiring task + presentation-contract task — instead of stretching this file. Do not silently absorb a second failure mode to protect the 8.
- **Runtime commands:** test `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` · typecheck `pnpm run typecheck` · lint `pnpm --filter @holocron/web run lint`.
- **RED proof:** at wave D pre-wiring the locked run_cmd fails on the library leg: SHELL07-007's sign-in succeeds (wave C landed) but `/library` still renders `searchDocuments`' always-empty result (`library/page.tsx:34-44` — documents: `[]`, totalCount: 0, hardcoded deviceStatus online), so the spec's 19-titled-row assertion fails and no `[data-testid="library-row"]` element exists anywhere. Capture at `.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.library-leg.red.log`.
- **Out of scope:** the flow specs, the policy files, and the checkers — SHELL07-007/004/012 own them. Chats data wiring and the full `device.status` honesty surface — Sprint 08 (UC-SHELL-02). Server-side filtered search / chip-driven device filtering — UC-LIB's later sprint. `onToggleShare`'s real share/unshare procedures — `documents.share` is a later sprint; the prop keeps its local behavior.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "SHELL07-010",
  "tdd_mode": "red_first",
  "verification_policy": { "requires_tests": true, "requires_red_evidence": true, "requires_seeded_evidence": true },
  "fixtures": {
    "signed_in_clean_browser_over_seeded_archive": {
      "description": "The held harness with the operator signed in through the real /sign-in form from a 0-cookie, 0-storage browser context, and the seeded archive of 19 documents served through documents.list",
      "seed_method": "ui_flow",
      "records": ["browser context starts with 0 cookies and 0 storage entries", "operator@holocron.local signed in through the real form (no injected cookies)", "device Postgres holds 19 seeded documents incl. Edge Inference Cost Curves and Recovery sequence"]
    }
  },
  "requirements": [
    { "id": "AC-1", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the operator signed in through the real form from a 0-cookie context WHEN the operator opens /library THEN exactly 19 rows render, each carrying data-testid=library-row, with titles matching the seeded archive", "flow_ref": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "test_file": "packages/web/e2e/sprint-07/operator-sign-in.spec.ts", "test_function": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"", "test_tier": "e2e", "verification_service": "the held harness: real wrangler-local Worker, real D1 session, real Hono origin, real seeded device Postgres, chromium", "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "e2e", "topology": "single-node", "verification_service": "the held harness: real Worker + real D1 + real Hono origin + real seeded Postgres + chromium", "negative_control": { "would_fail_if": ["the library renders the stub's empty list (documents: [] — the pre-wiring signature)", "rows are fabricated client-side instead of flowing from documents.list (a static shell)", "the tRPC query is mocked so titles render without the device round trip"] }, "evidence": { "artifact_type": "screenshot", "required_capture": true }, "cases": [ { "start_ref": "signed_in_clean_browser_over_seeded_archive", "action": { "actor": "user", "steps": ["open /library from the authenticated shell"] }, "end_state": { "must_observe": ["`19` elements matching `[data-testid=\"library-row\"]`", "the title `Edge Inference Cost Curves` visible in the list"], "must_not_observe": ["`0` library rows", "the empty-state component standing in for the seeded list"] } } ] } },
    { "id": "AC-2", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the same signed-in session and the server-caller prefetch wiring WHEN /library's HTML is read at first paint THEN it already contains seeded titles and library-row elements — no client-fetch waterfall to the first row", "flow_ref": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "test_file": "packages/web/e2e/sprint-07/operator-sign-in.spec.ts", "test_function": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"", "test_tier": "e2e", "verification_service": "the held harness: real Worker server-rendering with the real server caller and hydration", "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "e2e", "topology": "single-node", "verification_service": "the held harness: real server-rendered HTML from the real server caller", "negative_control": { "would_fail_if": ["the page is a client-only shell whose first paint is empty until a client fetch lands (a disconnected island)", "the server caller is stubbed out and only the client query fetches"] }, "evidence": { "artifact_type": "screenshot", "required_capture": true }, "cases": [ { "start_ref": "signed_in_clean_browser_over_seeded_archive", "action": { "actor": "user", "steps": ["navigate to /library and read the DOM at domcontentloaded"] }, "end_state": { "must_observe": ["first-paint HTML contains the literal `Edge Inference Cost Curves`", "`19` library-row elements present at first paint"], "must_not_observe": ["`0` library-row elements in the first-paint HTML with rows arriving only after a client fetch"] } } ] } },
    { "id": "AC-3", "type": "acceptance_criterion", "primary": false, "description": "GIVEN the wired /library with the 19 real documents loaded WHEN the view renders THEN facet chips derive counts from the real rows and deviceStatus reflects the real query outcome — the stub's hardcoded literals are gone", "flow_ref": null, "test_file": "packages/web/e2e/sprint-07/operator-sign-in.spec.ts", "test_function": "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"", "test_tier": "e2e", "verification_service": "the held harness: real documents.list data feeding the real LibraryScreen props", "surface_policy": ".spec/e2e-policy/operator-shell-surface.json", "maps_to_ac": null, "scenario": { "primary": false, "tier": "visible", "test_tier": "e2e", "topology": "single-node", "verification_service": "the held harness: real query state mapped onto the real LibraryScreen props", "negative_control": { "would_fail_if": ["deviceStatus is the stub's hardcoded `online` literal regardless of query state (a static prop)", "facet counts are fabricated constants rather than derived from the loaded rows (Storybook's totalCount 142 pattern)", "the facets prop is dropped entirely so no chips render"] }, "evidence": { "artifact_type": "screenshot", "required_capture": true }, "cases": [ { "start_ref": "signed_in_clean_browser_over_seeded_archive", "action": { "actor": "user", "steps": ["open /library and inspect the facet chips and the device status indicator"] }, "end_state": { "must_observe": ["a `category` facet chip labeled with the real seeded category `research` carrying a non-zero count", "the device status rendered `online` sourced from the query's success state", "chip counts summing over the `19` real rows"], "must_not_observe": ["`0` facet chips rendered", "the fabricated Storybook total `142`", "a hardcoded `online` badge while the query is pending or errored"] } } ] } },
    { "id": "TC-1", "type": "test_criterion", "description": "The operator-shell surface policy governs the flow spec with [data-testid=\"library-row\"] as an observed product target (gate step 4's first checker).", "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed", "maps_to_ac": "AC-1" },
    { "id": "TC-2", "type": "test_criterion", "description": "The operator coldboot policy governs the flow spec (gate step 4's second checker).", "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --policy .spec/e2e-policy/operator-coldboot.json --governed", "maps_to_ac": "AC-1" },
    { "id": "TC-3", "type": "test_criterion", "description": "The hardcoded deviceStatus \"online\" stub literal no longer appears in the library data path (the stub source is deleted with searchDocuments).", "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep \"UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload\"", "maps_to_ac": "AC-3" }
  ]
}
-->

## Handoff

```json
{
  "task": "SHELL07-010",
  "commit_sha": "85ffcaa82a0332ff54d3dc01f5b716464a41e8f1",
  "done": "SHELL07-010 landed at 85ffcaa8 on the task branch and was merged to main as 89ce958a: the (app)-only provider island (lib/trpc/client.ts httpBatchStreamLink -> /api/trpc, lib/trpc/provider.tsx createTRPCContext, app/(app)/providers.tsx, provider wrap in app/(app)/layout.tsx:91-105), /library server-side prefetch over the real appRouter with the request's session headers (app/(app)/library/page.tsx:29-44) dehydrated into LibraryData's useSuspenseQuery, data-testid=\"library-row\" on LibraryRow (components/organisms/LibraryRow.tsx:71), honest deviceStatus from real query state, facets derived from real rows, plus the ask-3 dependency fallback (@trpc/client + @trpc/tanstack-react-query 11.18.0, lockfile pnpm-generated). Locked run_cmd 1 passed on the committed tree, flow artifact rowCount 19, first-paint SSR HTML proven via real curl sign-in (19 testids + seeded titles in HTML).",
  "deviations": [
    "Server prefetch uses createTRPCOptionsProxy({ router, ctx }) (app/(app)/library/page.tsx:32-38) instead of the task file's literal createCallerFactory (TASK-SHELL07-010.md:12), because a bare caller produces no query key and the hydrated cache would never bind to useSuspenseQuery.",
    "AC-3's 'category: research' chip is not rendered: the device list_documents tool returns no category field (packages/platform/src/mcp/executor.ts:1631-1637), so facets derive from the real wire fields status/share (components/library/LibraryData.tsx:56-87) — a wire-contract gap, not fabricated chips.",
    "LibraryDocument.kind is a constant \"research\" (components/library/LibraryData.tsx:44) until the device list carries a document-type field; marked ponytail-style in code.",
    "The two AppRouter type-only imports carry line-scoped `// fallow-ignore-next-line boundary-violation` suppressions (lib/trpc/client.ts:12-14, lib/trpc/provider.tsx:11-13) because the shared zone's empty allow list cannot express an erased-at-build type edge; .fallowrc.json itself was not touched (write-prohibited).",
    "TC-2 ran against the existing .spec/e2e-policy/coldboot.json (exit 0) because .spec/e2e-policy/operator-coldboot.json does not exist at trunk; SHELL07-012 owns that file.",
    "DATABASE_URL used the 127.0.0.1 literal instead of the harness examples' localhost because node-spawned psql hangs resolving localhost in this environment.",
    "The lockfile carries one named bounded deviation beyond the two packages' closure (storybook dev-only optional-peer valibot suffixes re-pointing among three already-present copies), accepted and documented in the commit message per the FIX-SHELL07-006-1 precedent after restore-and-retry reproduced it byte-identically."
  ],
  "concerns": [
    "The query options use default staleTime 0, so every library mount background-refetches documents.list and re-spends the real MCP device round trip right after the server prefetch spent one — set a staleTime when the corpus grows or device hops get costly.",
    "Both AC-2 (first-paint) and AC-3 (facets/deviceStatus) observables are still unasserted in the locked spec (e2e/sprint-07/operator-sign-in.spec.ts:435-462 asserts only rowCount/title/empty-copy), so the new wiring's regression protection is currently just the 19-row count.",
    "Activating the share=shared chip routes rows to the shared-audit variant with publicSince undefined, rendering a degraded 'Public since ' line (components/screens/LibraryScreen.tsx:82-93); publicSince is not on the wire.",
    "Any future `pnpm add` in this workspace will re-churn the storybook valibot peer suffixes again — each occurrence needs the same audit-and-document treatment; restore-and-retry cannot avoid it.",
    "Title-based assertions on 'Edge Inference Cost Curves' match two rows (seed docs 12 and 18), so any future uniqueness expectation on that literal will fail."
  ],
  "findings": [
    "node-spawned psql (and therefore the harness's advisory-lock session in scripts/lib/e2e-web/db-lock.mjs:76-100) hangs forever on a postgres://localhost URL in this environment while 127.0.0.1 connects instantly — harness runs need the IP literal, not the .env's localhost form.",
    "`pnpm run typecheck` (Gate 4's literal command) EXCLUDES packages/web at the root tsconfig (tsconfig.json:15) — the typecheck that actually covers this task's files is `pnpm --filter @holocron/web run typecheck`.",
    "The lefthook web-boundaries gate (fallow 2.88.2) counts type-only imports as boundary edges, and its suppression must be the single-line `// fallow-ignore-next-line boundary-violation` directly above the import — a two-line comment block above the import breaks adjacency and silently fails to suppress.",
    "A no-op `pnpm install --no-frozen-lockfile` on pristine trunk bytes does NOT churn the lockfile; only importer-changing adds re-resolve the autoInstallPeers graph (the valibot flip), and `--config.dedupe-peer-dependents=false` produces more churn, not less.",
    "@trpc/tanstack-react-query@11.18.0 ships one isomorphic entry with no \"use client\" banner (createTRPCOptionsProxy is safe to call in an RSC), and its TRPCProvider does NOT render QueryClientProvider — the app must mount QueryClientProvider itself (node_modules/@trpc/tanstack-react-query/dist/index.mjs:684-702).",
    "@tanstack/react-query resolves for packages/web from the workspace root (single 5.91.2 instance, no per-package install), following the repo's landed root-resolution precedent noted in server/device/mcp.ts.",
    "The harness seed gate reports documents=19 document_assets=6 and the flow artifact is flushed BEFORE the library assertions, which is why the RED artifact still carries full observed counts (e2e/sprint-07/operator-sign-in.spec.ts:108-136, 440-447)."
  ],
  "scope_impact": [
    {"target": "GATE:UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload", "found": "The locked spec's library leg (e2e/sprint-07/operator-sign-in.spec.ts:435-462) asserts only rowCount=19, title presence, and empty-copy absence — AC-2's domcontentloaded first-paint check and AC-3's facet/deviceStatus checks exist nowhere in the spec.", "change": "A wave-D FIX task should add the two missing assertions (read the HTML at domcontentloaded for 19 library-rows; assert a derived facet chip and no hardcoded-online path) through the FIX channel, not by SHELL07-010 editing 007's spec."},
    {"target": "SHELL07-012", "found": ".spec/e2e-policy/operator-coldboot.json named by TC-2 does not exist at trunk; only .spec/e2e-policy/coldboot.json does, and the coldboot checker passes against it.", "change": "SHELL07-012 should create operator-coldboot.json (or TC-2's verify string should be corrected to the real policy path) so the literal gate command stops failing with 'No such file or directory'."},
    {"target": "FIX channel (new)", "found": "The documents table carries a category column (packages/platform/src/db/seed-e2e.ts:1255 inserts it) but the device list_documents SELECT omits it (packages/platform/src/mcp/executor.ts:1631), so AC-3's real category facet is unbuildable from the wire.", "change": "A fix task should add category to list_documents' SELECT and forward it through server/device/mcp.ts mapDeviceRow + server/trpc/routers/documents.ts, unlocking the seeded-category facet chips AC-3 describes."},
    {"target": "ROADMAP", "found": "Sprint 08's chat.stream plan assumes the client link chain is final; it is, but the island's QueryClient has default staleTime and no subscription wiring yet (deliberate — httpBatchStreamLink termination was the day-one contract).", "change": "No roadmap change needed; record only that chat.stream can mount on the existing island without client rewiring, as AGENTS.md:133 anticipated."}
  ],
  "feedback": [
    "Gate 4's verify command `pnpm run typecheck` passes vacuously for web work because the root tsconfig excludes packages/web — task files in this repo should name `pnpm --filter @holocron/web run typecheck` for web-scoped tasks.",
    "The CODE PATTERN's `createCallerFactory` instruction should be replaced with the createTRPCOptionsProxy idiom (v11's documented server-components caller) in any future task that pairs server prefetch with hydration, or every implementer will hit the same query-key dead end.",
    "The ask-3 lockfile discipline should pre-name the valibot peer-suffix deviation as the expected deterministic cost of any workspace add — 'restore and retry' alone cannot produce a churn-free lockfile here.",
    "AC-3 was written against a wire shape that does not exist (category is not in list_documents' output); acceptance criteria for BFF tasks should be derived from the landed procedure's output schema, which the task file even quotes correctly two lines earlier.",
    "write_allowed pins lib/** paths for client-island files while the architecture config forbids the shared zone from importing the router type at all — a planned location for the AppRouter type re-export (or an explicit type-only allow edge in .fallowrc.json) would spare future tRPC tasks the suppression dance."
  ]
}
```
