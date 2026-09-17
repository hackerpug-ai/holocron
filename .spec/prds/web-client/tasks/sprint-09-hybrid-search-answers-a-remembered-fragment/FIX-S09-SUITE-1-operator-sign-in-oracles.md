# FIX TASK: FIX-S09-SUITE-1 — operator-sign-in oracles: engine-stable Set-Cookie parsing, shared-DB-honest rows assertion

> **Sprint:** [sprint-09-hybrid-search-answers-a-remembered-fragment](../SPRINT.md)
> **Fixes:** the default suite's `packages/web/e2e/sprint-07/operator-sign-in.spec.ts` · **STATUS:** In Progress
> **PROPOSED-BY:** orchestrator (remediation authorization, diagnostician's CONFIRMED findings) · **TYPE:** TEST-ORACLE

**Objective:** make `UC-SHELL-01`'s two flaky oracles honest — parse sign-out Set-Cookie lines engine-stably (WebKit comma-folds them) and stop asserting global row exclusivity on the shared `holocron_nonprod` database.

## BACKGROUND

Two independently CONFIRMED failure modes (retained artifact: `.tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/UC-SHELL-01-*.json`, recordedAt 2026-09-16T23:12:01.775Z):

1. **WebKit comma-folding** — `headers['set-cookie'].split('\n')` truncates every line at the first comma inside `Expires=Thu, 01 Jan 1970 00:00:00 GMT` (artifact lines end `Expires=Thu` while `liveJarCookiesAfter: 0` — sign-out WORKED; only the parsing oracle diverged). Never green on webkit in any retained run since Sep 14.
2. **Shared-DB race** — the 20th library row is an AMBIENT INSERT mid-suite (no suite spec mutates documents; most likely a concurrent session's MCP `store_document` — draft rows render because `list_documents`' SELECT has no status filter, newest-first; `packages/platform/src/mcp/executor.ts:1686-1694`).

## ACCEPTANCE CRITERIA

### AC-1 — sign-out cookie oracle is engine-stable and NOT weakened

- **GIVEN** the sign-out POST's Set-Cookie lines on ANY engine (chromium, firefox, webkit),
- **WHEN** the spec captures them via `response.headersArray()` (name/value pairs) plus a comma-boundary split that never splits inside the Expires date,
- **THEN** the set of expired names is still exactly `better-auth.session_data` + `better-auth.session_token`, every expiring line is asserted to carry `Max-Age=0` (engine-agnostic), and the epoch-timestamp assertion is engine-honest — NOT weakened, but bounded by what each engine's driver actually delivers: on chromium/firefox every line is asserted against the FULL `Expires=Thu, 01 Jan 1970 00:00:00 GMT`; on webkit — whose driver truncates the Set-Cookie VALUE itself at the Expires comma (cycle-2 finding: the retained artifact's lines end `Expires=Thu` even under `headersArray()` capture, so the full timestamp is unsatisfiable there) — every line is asserted to TERMINATE at `Expires=Thu` with nothing after the truncation point that could reanimate the cookie, never fabricating the missing bytes. The engine-agnostic behavioral anchors (`liveJarCookiesAfter === 0`, `/chats` revisit → `/sign-in`) stay asserted on BOTH engines.

### AC-2 — library rows oracle is shared-database-honest

- **GIVEN** the shared `holocron_nonprod` (ambient inserts possible mid-suite),
- **WHEN** `/library` renders,
- **THEN** the spec asserts ALL 19 seeded titles are present (the duplicated `Edge Inference Cost Curves` title pinned at ≥2 rows for documents 12 AND 18), the rendered count is within `[19, 50]` (the `LIBRARY_LIST_INPUT` limit), the actual count is recorded to the artifact, and extra ambient rows do NOT fail the spec. A comment names the ambient-writer mechanism with the `executor.ts:1686-1694` citation. `packages/platform` is untouched (a product-side drafts filter is a separate human decision).

## CONSTRAINTS

- WRITE-ALLOWED: this FIX doc + `packages/web/e2e/sprint-07/operator-sign-in.spec.ts`. Nothing else.
- **VERIFY (static only — a 2-6h fleet assay is running; no e2e stacks, no playwright):**
  - `pnpm --filter @holocron/web run typecheck`
  - `pnpm --filter @holocron/web exec biome check e2e/sprint-07/operator-sign-in.spec.ts`
- GREEN verification (both projects, held stack) is **deferred: post-assay** — a later cycle runs the real suite once the assay completes.
