# TASK: FIX-EDGE-006-3 — Merge the diverged observability lineage into main so the strict production health gate can pass alongside the JSON branch

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** mastra-implementer · **Type:** INFRA · **Points:** 3 · **Wave:** B″ (gates FIX-EDGE-006-2 → EDGE-007)
> **Status:** ✅ Completed
> **Commit:** fd63530bf43b10472dfa8e1f0f050cf3c71de748
> **Priority:** P0 · **Assignee:** mastra-implementer · **Proposed by:** kb-run-sprint driver (from FIX-EDGE-006-2's blocked release attempt, 2026-09-12)
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

The production release attempt proved NO current lineage can ship the JSON branch:

- **local `main`** (this sprint's base) carries the platform JSON content-negotiation branch (`d82d791ce`, `packages/platform/src/http/hono-app.ts:203,216`) but NOT the observability wiring: its compose file (`6ab42e14`) sets neither `LANGFUSE_BASE_URL` nor `OTEL_COLLECTOR_METRICS_URL`, so `export-health.ts:138-155` never reaches `langfuseReachable && collectorMetricsReachable`, `externalState` stays `unknown`, `observability/health.ts:45-49` keeps `healthState != ready`, and `http/health.ts:459,477-483,571` returns strict 503 under `HOLO_PRODUCTION_READINESS=1` — forever, not warmup. Observed live on the failed apply: `/health 503 status:degraded`, `observability.ready=false`, db/fleet/queue all ready.
- **`origin/main`** (`292c8941`) carries the fix for exactly this — 23 mk6 observability/deploy commits including `148838372` ("fix(observability): wire mastra OTLP export to collector and stop false LANGFUSE_UNREACHABLE failures") and the compose wiring at the deployed lineage's `compose.yaml:108-111` (`OTEL_COLLECTOR_URL`, `OTEL_COLLECTOR_METRICS_URL`, `LANGFUSE_BASE_URL`, `LANGFUSE_PUBLIC_KEY` on the mastra service) — but lacks the JSON branch.

The lineages diverged at `99323094` (local ahead by 622, origin ahead by 23). Merge `origin/main` INTO the task branch (which branches off local `main`), resolving conflicts so BOTH capabilities exist on the merged tree: the observability compose/config wiring from origin, the JSON content negotiation from local.

## Why

The strict health gate is the production release's fail-closed safety contract — it did its job. But its precondition (the observability env) exists only on a lineage that lacks the one thing this sprint must ship. Reconciliation is the only path: this sprint's cutover needs a platform release that is BOTH healthy AND JSON-serving.

## How to verify

- **AC-1 (the merge is real and correct):** `git log` on the task branch shows a merge commit bringing `origin/main` in; the merged tree contains BOTH the origin observability wiring (compose env vars + `148838372`'s export-health logic) AND local's JSON branch (`hono-app.ts:203,216` content negotiation). List every conflict file and how it was resolved (whose content won, or how it was combined) in the report.
- **AC-2 (the health gate passes with the composed env):** locally reproduce the production gate — `docker compose` config with `HOLO_PRODUCTION_READINESS=1` and the merged compose env (or the strictest local equivalent documented in `packages/platform/deploy/compose/README.md`) — and observe `/health` return **200** with `observability.ready=true`, `exportReady=true`. A 200 from a build that lacks the strict gate does not count; the strict gate must be ON.
- **AC-3 (nothing regressed):** `pnpm typecheck` exit 0; `pnpm typecheck:tests` exit 0; the platform integration suites touched by this sprint still pass (`PLATFORM_IT=1 pnpm exec vitest run --project integration packages/platform/tests/integration/sprint06-share-url-lockstep.test.ts` → 3 passed (3)) and `packages/platform/tests/integration/service/sprint01-seeded-public-article.test.ts` → all passed against `postgres://127.0.0.1:5432/holocron_nonprod`.
- **AC-4 (the way is prepared):** `scripts/stage-holocron-release.sh`'s remote-build branch (per FIX-EDGE-006-2's committed runbook `docs/ops/release-platform-origin-docs.md`) can stage from the merged SHA — verify the runbook's stage step would resolve the merged SHA (no runbook edit required, or edit it if the merge changes the procedure).

## CRITICAL CONSTRAINTS (Never tier)

- NEVER weaken the strict health gate, the readiness contract, or any fail-closed behavior to make the release pass — the fix is providing the env the contract requires (from the origin lineage), not lowering the bar.
- Conflict resolutions must take the origin lineage's content for observability files and local content for the reader/JSON files; where a genuine semantic combination is required, document it per-file in the report.
- Do NOT push anything to origin. Do NOT touch the production host (that is FIX-EDGE-006-2's job, after you land).
- Local `main` must NOT move during this task — all work happens on the task branch; the orchestrator lands it.

## WRITE-ALLOWED:

- Files required to resolve the `origin/main` merge conflicts and their immediate build/type breakage (expect `packages/platform/deploy/compose/**`, `packages/platform/src/observability/**`, `packages/platform/src/http/**`, `packages/mcp/**`, root config) — every touched path listed in the report with the resolution direction taken
- `.tmp/FIX-EDGE-006-3/**` (evidence)

**WRITE-PROHIBITED:**

- `packages/web/**` sprint-06 lanes, `packages/platform/tests/**` assertions (run them, never edit them), the production host, `git push`
- Any file not required by the merge

## SPECIFICATION

**Objective.** One lineage on the task branch that is both strict-health-capable (observability wired) and JSON-serving (content negotiation present), proven by a live strict-gate 200 and a green platform suite.

**Success state.** AC-1..AC-4 hold with committed evidence; the report lists every conflict and resolution direction; FIX-EDGE-006-2 can re-run its runbook unchanged against the merged SHA.
