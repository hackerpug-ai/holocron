# FIX TASK: FIX-SHELL07-006-1 — Add @trpc/server sprint-web dependency (consolidation-ruling gap in SHELL07-001's wave-A package.json edit)

> **Sprint:** [sprint-07-the-operator-signs-in-once-and-reaches-his-own-library](./SPRINT.md)
> **Fixes:** SHELL07-006 · **TYPE:** INFRA · **WAVE:** B-remediation · **STATUS:** Backlog · **PRIORITY:** P0
> **PROPOSED-BY:** orchestrator (remediation authorization) · **AGENT:** trpc-implementer

## BACKGROUND

TASK-SHELL07-006's NOTES record the consolidation ruling: SHELL07-001 (wave A) installs ALL sprint web deps — `@trpc/server`, `@trpc/client`, `@trpc/tanstack-react-query`, `@tanstack/react-query`, `zod`, the MCP client — in its single package.json edit, "so wave B never blocks on a missing dependency and SHELL07-008's package.json edit is a no-op fallback." The landed wave-A edit (commit `8ac86d4b9`) added only `better-auth ^1.7.4`. At trunk `010c72ed0`, `pnpm-lock.yaml` contains zero `trpc` entries, so the wave-B tRPC foundation cannot load, and SHELL07-008's fallback edit is not a no-op.

Evidence: SHELL07-006's blocked report (`.tmp/SHELL07-006/cycle-1/blocked-dep/summary.json` in the SHELL07-006 worktree) — lane failure `Cannot find module '@trpc/server' from 'packages/web/server/trpc/trpc.ts'` and `server/trpc/trpc.ts(10,37) TS2307`. TASK-SHELL07-006's write boundary forbids the package.json edit, so the orchestrator authorized this narrow FIX doc.

## ACCEPTANCE CRITERIA

### AC-1 — the dependency exists and the staged bff-002 lane passes green [PRIMARY]

- **GIVEN:** the SHELL07-006 worktree with its implementation and lane test staged.
- **WHEN:** `@trpc/server` is added to `packages/web/package.json` at the current stable major (tRPC v11 line per TASK-SHELL07-006's contract), with pnpm-generated `pnpm-lock.yaml` changes.
- **THEN:** `pnpm install --frozen-lockfile` exits 0, and `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs` passes all three tests with NO test-file edits.
- **TEST_FILE:** `packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`
- **VERIFY:** `bun test packages/web/e2e/sprint-07/bff-002-protected-context.test.mjs`

## CONSTRAINTS

- Lockfile changes must be pnpm-generated (`pnpm --filter @holocron/web add @trpc/server`); no hand-editing.
- Diff `pnpm-lock.yaml` against trunk before committing: ONLY the `@trpc/server` closure may move (no dist-tag drift, no unrelated resolution changes — cycle-2 lesson). Restore and retry if anything else moved.
- WRITE-ALLOWED: `packages/web/package.json`, `pnpm-lock.yaml`, this FIX doc.
- Everything else stays as staged by SHELL07-006 (one remediation commit).
