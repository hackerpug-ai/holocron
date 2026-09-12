# FIX-MCP-004-1 cycle-1 evidence

Mutation (temporary, reverted before commit): `packages/mcp/src/tools/storage.ts`
`shareUrl: string` -> `shareUrl?: string`.

## red/ — the gap, before the gate existed (all under mutation, all PASS = gap proven)

- `01-root-typecheck.log` — `pnpm typecheck` exit 0 (root tsconfig excludes `tests/**`)
- `02-platform-typecheck.log` — `pnpm --filter platform typecheck` exit 0 (src only)
- `03-mcp-typecheck.log` — `pnpm --filter @holocron/mcp-unified typecheck` exit 0 (optional type is internally consistent)
- `04-vitest-unit.log` — vitest `Tests 4 passed (4)` (expectTypeOf pins are erased at runtime)

## green/ — with `pnpm typecheck:tests` (tsconfig.tests.json)

- `01-clean-tree-gate-pass.log` — clean tree, gate exit 0 (AC-1)
- `02-mutation-gate-fails.log` — same mutation as red/, gate exit 2:
  `tests/unit/public-share-mcp-tools.test.ts(101,67): error TS2344` (AC-2 tooth)
- `03-root-typecheck-still-green.log` — `pnpm typecheck` exit 0 (AC-3)
- `04-vitest-unit-still-green.log` — `Tests 4 passed (4)` (AC-3)
- `05-lint.log` — `pnpm lint` exit 0
