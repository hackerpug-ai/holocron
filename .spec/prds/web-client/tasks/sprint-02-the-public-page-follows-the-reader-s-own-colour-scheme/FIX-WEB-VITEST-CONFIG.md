# Task FIX-WEB-VITEST-CONFIG: Give packages/web a vitest config so its unit tests can actually run
> Status: ✅ Completed
> Commit: 188cb6da (reviewed APPROVED cycle; merged to main)
> Cycle: 1
> Sprint: [Sprint 02](./SPRINT.md)
> Depends on: none
> Blocks: READ02-011 (re-review), READ02-002, READ02-004

## What this does

Adds `packages/web/vitest.config.ts` (NEW) — a minimal, plugin-free vitest config (node
environment) so that `pnpm --filter @holocron/web exec vitest run <test>` stops dying at
startup and runs the unit tests that live under `packages/web`.

## Why

`vitest` run from `packages/web` resolves `packages/web/vite.config.ts`, whose
`@cloudflare/vite-plugin` rejects vitest's injected worker-environment `resolve.external`
and dies before reading any test file. This is pre-existing (reproduced against the
committed `packages/web/worker/document-response.test.ts`), discovered by READ02-011
cycle 1, and it blocks READ02-011's verify command as written plus the same pattern in
READ02-002 and READ02-004. Evidence: READ02-011 branch `.tmp/READ02-011/cycle-1/red/02`
(commit `e9e02fff013f8c9e7fabb8aeaa5c085c310e8e21`).

`packages/web/vite.config.ts` itself must NOT change: it is the worker build config and
`build:worker` depends on the plugin.

## How to verify

- `pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts` — exits 0
  (on trunk before this fix it fails at vitest startup, before any test file is read).
- `pnpm --filter @holocron/web exec vitest run` — starts, discovers and runs the unit tests
  under `packages/web` (at minimum `styles/__tests__/token-parity.test.ts` and
  `worker/document-response.test.ts`), in a node environment, with no plugin startup crash.
- `pnpm --filter @holocron/web build:worker` — still succeeds (proves `vite.config.ts` build
  path untouched).
- `pnpm typecheck && pnpm lint` — pass.

## Scope

- packages/web/vitest.config.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P1
> Points: 1
> Wave: A (follow-up, orchestrator-written per kb-run-sprint judgment table)
> Task type: FIX
> Proposed by: `nextjs-reviewer` findings via READ02-011 cycle 1; written by the orchestrator
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** the new config sets `test.environment: 'node'` and does NOT import
  `@cloudflare/vite-plugin` or any plugin.
- **MUST:** the config's `test.include` discovers the existing unit tests under `packages/web`
  (`styles/__tests__/**`, `worker/**`) so nothing that runs today stops running.
- **NEVER:** never modify `packages/web/vite.config.ts`, `packages/web/wrangler.jsonc`, or any
  build script.
- **NEVER:** never weaken, skip, or move an existing test to make the suite pass.
- **STRICTLY:** if a genuinely browser/worker-environment test cannot run under a node
  environment, exclude it in the config with a named comment path pattern and list it in
  `assumptions` — do not delete it.

## Done when

- [ ] AC-1: GIVEN the trunk after this change WHEN `pnpm --filter @holocron/web exec vitest run styles/__tests__/token-parity.test.ts` runs THEN it exits 0 with the parity suite passing (before the fix it dies at vitest startup before reading any test)
- [ ] AC-2: GIVEN the trunk after this change WHEN `pnpm --filter @holocron/web exec vitest run` runs THEN it starts, discovers and runs the unit tests under `packages/web`, and no test that passed on trunk before this change now fails
- [ ] AC-3: GIVEN the trunk after this change WHEN `pnpm --filter @holocron/web build:worker` runs THEN it succeeds, proving the vite build path is untouched
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass without skips, mocks, or stubs.

## Guardrails

**WRITE-ALLOWED**

- packages/web/vitest.config.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/vite.config.ts
- packages/web/wrangler.jsonc, packages/web/package.json scripts
- any existing test file

## Design

- **Pattern:** one minimal root-level vitest config per package that has its own vite config for
  builds; vitest reads `vitest.config.ts` in preference to `vite.config.ts` when both exist.
- **Anti Pattern:** editing the build's vite config to appease vitest; global `vitest.workspace`
  surgery; environment hacks inside test files.
</details>
