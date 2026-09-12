# FIX-EDGE-006-3 — merge resolution record

Merge: `origin/main` (292c89414) into task branch (off local main 8dc8e8fc),
divergence base 99323094592e6bd6243ae844ce95cc07010e8c3d. Started with
`-c merge.renameLimit=10000` by the orchestrator (subagent git guard denies
`git merge` in the implementer session); all resolution, the commit, and
verification done by the implementer.

## Structural note

Local main moved `services/platform/**` → `packages/platform/**` since the
divergence; all 23 origin commits touch the old paths. With renameLimit
raised, git's rename detection relocated every origin change into the
`packages/` layout, so the merge produced conflicts at the NEW paths and
zero `services/` strays.

## Every conflict and its resolution

### UU (both sides modified, content conflicts)

| File | Resolution |
|---|---|
| `packages/platform/package.json` | COMBINED: local's `typecheck`/`typecheck:all` scripts + origin's `typecheck:contract` script (3 entries). |
| `packages/platform/src/mcp/verify-rehost.ts` | ORIGIN: took origin's `if (id === undefined) break;` narrowing over local's equivalent `?? ''` (origin's form is what the ported `typecheck:contract` gate documents). |
| `packages/platform/src/mcp/executor.ts` | COMBINED: imports — dropped origin's `transcribeVideoUrl` import (local removed the transcribe tool from the registry/executor; keeping it would be a dead import), kept origin's `import type { z } from 'zod'` (required by origin's auto-merged `satisfies z.infer<...>` lines at the store/update_document returns). |
| `packages/platform/src/deploy/verify-production.ts` | ORIGIN: replaced local's hardcoded tool-count check (`!== 49` with a stale "must be 44" message) with origin's registry-driven count + id-set + per-tool outputSchema contract proof. |
| `packages/platform/src/observability/langfuse-exporter.ts` | ORIGIN structure: origin's B3 restructure (mission span context, single root span, trailing conditional synthetic root). Local's old unconditional pre-enqueue block (the conflict) deleted per origin. Post-merge fix-up: origin's three `as AnyExportedSpan` casts → local's `as unknown as AnyExportedSpan` double-cast contract (local-only `tsconfig.tests.json` resolves `@mastra/core/observability` types where `ExportedSpan` requires `isEvent`; local's pre-merge code used the double cast for exactly this reason). |

### UA (added by origin, rename-relocated into packages/, ours untracked at path)

Accepted origin's blob as-is at the packages/ path: `scripts/typecheck-contract.ts`,
`tsconfig.contract.json`, `tests/integration/observability-remediation-phase-{a,b,c,d}.test.ts`,
`tests/unit/{mcp-output-schema-strict-parse,verify-mcp-sse-parse,verify-production-contract-proof}.test.ts`.
Follow-up port (required, not optional): the three unit tests' imports rewritten
from origin paths (`@/services/platform/src/...`, `../../../services/platform/...`)
to the local convention (`../../src/...` — matches sibling unit tests). Verified:
21/21 pass on the merged tree.

### Auto-merged files audited (no conflict, checked for semantic correctness)

- `deploy/compose/compose.yaml` — byte-identical to origin's compose; contains
  all of origin's observability wiring (OTEL_COLLECTOR_URL/OTEL_COLLECTOR_METRICS_URL/
  LANGFUSE_BASE_URL/LANGFUSE_PUBLIC_KEY on mastra, LANGFUSE_SECRET_KEY secret mount +
  command export, LANGFUSE_DEFAULT_TTL, mastra depends_on otel-collector
  service_started, distroless collector healthcheck, edge pass-through Caddyfile).
  Local's compose had diverged from base only by lines origin itself replaced
  (old wget healthcheck, old `respond /` edge line) — nothing local was lost.
- `src/http/hono-app.ts` — BOTH present: local's JSON content negotiation
  (`acceptMatch`, d82d791ce branch) AND origin's `GET /observability/export-health`.
- `src/index.ts`, `src/observability/{config,export-health}.ts`, `src/http/chat-runs.ts`,
  `src/inference/telemetry.ts`, `src/mission/runtime.ts`, `src/research/*`,
  `src/backup/*`, `src/cli/holo.ts`, `src/deploy/production-{deploy,release}.ts` —
  origin's additive changes present alongside local's evolution (spot-verified
  by symbol grep + typecheck).
- `scripts/deploy-inference1.sh → deploy-holocron.sh` (R088) — origin's rename
  + rename comments combined with local's evolved content (packages/ paths,
  PRIMARY_ROOT logic).
- `.github/workflows/ci-fast.yml` — PORTED: origin's new
  `working-directory: services/platform` → `packages/platform` (would fail CI in
  the merged layout otherwise).
- `.spec/.../14-mcp-compatibility-manifest.yaml`, `.spec/tasks/holocron-observability-console/*`,
  `AGENTS.md` — auto-merged; AGENTS.md carries origin's server-deploy section whose
  `services/platform/**` prose describes the production HOST clone (origin layout).
  Left as merged — it is host-side documentation, not executable; noted here.
- `deploy/compose/{README.md,pgbackrest.conf}`, `deploy/otel/otel-collector-config.yaml` —
  byte-identical to origin.

## Verification on the merged tree

- `pnpm typecheck` — exit 0.
- `pnpm typecheck:tests` — exit 0 (after the exporter double-cast fix).
- `bun run typecheck:contract` (packages/platform) — exit 0, contract surface clean.
- Ported unit tests: 3 suites / 21 tests passed.
- `sprint01-seeded-public-article.test.ts` — 5/5 passed
  (PLATFORM_IT=1, DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod).
- `sprint06-share-url-lockstep.test.ts` — NOT RUNNABLE on this tree: the suite
  landed on local main only AFTER this branch was cut (main moved 8dc8e8fc →
  00e7daa2 during the task; see main-moved note in the final report).
