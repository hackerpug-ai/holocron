# Code-quality profile — holocron

Stack pages: `~/Projects/brain/docs/clean-code/stacks/typescript.md`, `bun.md`, `cloudflare-workers.md`.

## Architecture

A pnpm/Turborepo monorepo whose product code lives under `packages/`:

- `packages/archive` — Cloudflare Worker archive door (Bun, Hono, D1, R2). Product code in `src/door/`; tools in `src/door/tools/`; tests in `tests/` split by lane (`harness/`, `sprint-01/`).
- `packages/platform` — Mastra + Hono + Postgres backend; CLI in `src/cli/`. The `holo migrate` group and its runner live in `src/migrate/` (27 modules); the stage registry is `STAGES` in `src/migrate/stage-list.ts`.
- `packages/mcp` — unified MCP server.
- `packages/mobile` — Expo / React Native client.
- `packages/web` — Next.js on Cloudflare (BFF + UI); its e2e contracts live in `e2e/contracts/`.
- `packages/archive/scripts` — measurement and probe scripts, not product code.

Root `bin/` holds operator CLIs; `scripts/` holds install helpers; `tests/` holds repo-level gates.

## Where each kind of code goes

| Kind | Home |
|---|---|
| Worker request handling | `packages/archive/src/door/` |
| Tool implementations | `packages/archive/src/door/tools/<tool>.ts` |
| Shared door rules (admission, auth, limits, catalog) | `packages/archive/src/door/*.ts` |
| DB migrations | `packages/archive/migrations/` |
| Node-pool integration tests | `packages/archive/tests/sprint-*/` |
| Workerd lane tests | `packages/archive/tests/sprint-*/` + `vitest.workers.config.ts` |
| Harness helpers | `packages/archive/tests/harness/` |
| Platform CLI commands | `packages/platform/src/cli/commands/` |
| Migration stages and the `holo migrate` runner | `packages/platform/src/migrate/` |
| Platform integration tests | `packages/platform/tests/integration/<area>/` |
| Web e2e contracts | `packages/web/e2e/contracts/` |

## What clean means here

- One admission decision point per Worker request; no second gate or bypass path.
- Tool handlers stay thin: admission/limits in the shared layer, tool logic in its own file.
- Tests exercise the real service (workerd, D1, R2, `wrangler dev`) or a real recorded fixture; no mocks of the thing under test.
- Every test names its token and asserts observed values, not just exit codes.
- No key or credential value appears in source, logs, or evidence.
- Config stays declarative in `wrangler.jsonc`; environment differences are vars, not code branches.
- Prefer named exports, small modules, and composition over inheritance.

## Conventions

- Commits: conventional prefixes (`feat:`, `fix:`, `test:`, `task:`).
- Tests: `DOOR-NNN-TOKEN` names and `zq<RUN>` markers in live e2e.
- Lint: Biome. Types: `tsgo --noEmit`.
- Worktrees under `.kb-run-sprint/worktrees/`; never work in the primary checkout during a sprint.
