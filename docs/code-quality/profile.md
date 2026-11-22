# Code-quality profile — holocron

Stack pages: `~/Projects/brain/docs/clean-code/stacks/typescript.md`, `bun.md`, `cloudflare-workers.md`.

## Architecture

A pnpm/Turborepo monorepo whose product code lives under `packages/`:

- `packages/archive` — Cloudflare Worker archive door (Bun, Hono, D1, R2). Product code in `src/door/`; tools in `src/door/tools/`; tests in `tests/` split by lane (`harness/`, `sprint-01/`).
- `packages/platform` — Mastra + Hono + Postgres backend; CLI in `src/cli/`. The `holo migrate`
  group's runner lives in `packages/platform/src/migrate/`, and its subcommands register in
  `MIGRATE_SUBCOMMANDS` in `packages/platform/src/cli/commands/migrate.ts` (the table
  `holo migrate --help` prints); the stage registry is `STAGES` in
  `packages/platform/src/migrate/stage-list.ts`.
- `packages/mcp` — unified MCP server.
- `packages/mobile` — Expo / React Native client.
- `packages/web` — Next.js on Cloudflare (BFF + UI); its e2e contracts live in `e2e/contracts/`.
- `packages/monitor` — Cloudflare Worker health watch: its own Worker, its own D1, its own crons. The watch code is `src/`; the operator's read is `scripts/status.mjs`.
- `packages/archive/scripts` — the archive's deploy tooling and probes — including `promote-archive.mjs`, `check-deploy-migrations.mjs`, `check-forward-only-migrations.mjs`, `candidate-door.ts` and `probe-limits.ts` — not product code.

Root `bin/` holds operator CLIs; `scripts/` holds install helpers; `tests/` holds repo-level gates.

## Where each kind of code goes

| Kind | Home |
|---|---|
| Worker request handling | `packages/archive/src/door/` |
| Tool implementations | `packages/archive/src/door/tools/<tool>.ts` |
| Search ranking and query planning (the two channels' weights, the title channel) | `packages/archive/src/search/` |
| Shared door rules (admission, auth, limits, catalog) | `packages/archive/src/door/*.ts` |
| DB migrations | `packages/archive/migrations/` |
| Node-pool integration tests | `packages/archive/tests/sprint-*/` |
| Workerd lane tests | `packages/archive/tests/sprint-*/` + `vitest.workers.config.ts` |
| Harness helpers | `packages/archive/tests/harness/` |
| Platform CLI commands | `packages/platform/src/cli/commands/` |
| Migration stages and the `holo migrate` runner | `packages/platform/src/migrate/` |
| Platform integration tests | `packages/platform/tests/integration/<area>/` |
| Web e2e contracts | `packages/web/e2e/contracts/` |
| Monitor Worker request and cron handlers | `packages/monitor/src/` |
| Monitor operator scripts | `packages/monitor/scripts/` |
| Monitor integration tests | `packages/monitor/tests/integration/` |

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

## Directory prompts

Every hand-edited prompt, what it governs, and what it must keep true. When one of these changes,
its row changes with it.

| File | Governs | Describes |
|---|---|---|
| `AGENTS.md` | the whole repo | the package map, the secret index, the deploy surfaces, the specialist roster |
| `packages/platform/AGENTS.md` | `packages/platform` | the `holo migrate` stage and subcommand registries, and the one place each registers |
| `packages/mcp/AGENTS.md` | `packages/mcp` | Bun as this package's runtime, the APIs to prefer, and its test command |
| `packages/mobile/components/AGENTS.md` | `packages/mobile/components` | React Native Reusables over NativeWind: components are copied in, not installed |
| `packages/web/AGENTS.md` | `packages/web` | the "this is not the Next.js you know" warning; `next dev` writes and re-adds it between its markers, so the block is edited only by hand outside them |
| `packages/monitor/AGENTS.md` | `packages/monitor` | the outside-probe rule and the package's two test lanes |

The `CLAUDE.md` files beside them are one-line aliases, not prompts of their own: `CLAUDE.md`,
`packages/mcp/CLAUDE.md` and `packages/mobile/components/CLAUDE.md` point at their `AGENTS.md`, and
`packages/web/CLAUDE.md` is `@AGENTS.md`. `packages/platform` and `packages/monitor` have none.
