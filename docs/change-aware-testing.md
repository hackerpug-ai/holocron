# Change-aware test execution — this repository's strategy

Owner direction (2026-11-09): stop spending time and budget rerunning unaffected tests in
development and CI. General policy: `brain/docs/CHANGE-AWARE-TESTING.md`. This file is the
project-specific half: the runner, the baselines, the shared inputs, the reuse rules, the fallback,
and what CI can and cannot do today. Every command below was verified against the installed runner
(`vitest/4.1.0 darwin-arm64 node-v24.14.0`) or the repository configuration; nothing here is
invented.

## 1. The runner and its lanes

| Lane | Command | Scope |
|---|---|---|
| unit | `npx vitest run --project unit` | no infra; ~100 files |
| integration | `npx vitest run --project integration` | real Postgres / Cloudflare / fleet; `PLATFORM_IT=1` gating |
| live | `npx vitest run --project live` | CLI subprocess + DB rows; `PLATFORM_IT=1` + `DATABASE_URL` |
| archive (workerd) | `pnpm -C packages/archive test:workerd` | `vitest.workers.config.ts` |
| monitor (workerd) | `pnpm -C packages/monitor test:workerd` | `vitest.workers.config.ts` |
| web e2e | `.github/workflows/e2e-web.yml` (Playwright) | dispatch / push / PR |

**Selector support — verified in `vitest --help`:** `related [...filters]`, `--changed [since]`,
`--project <name>`, and the named-case filter `-t "<case name>"`. There is no separate affected
selector beyond these.

## 2. Commands by need

- **Focused per-AC/TC proof (preferred, most specific):**
  `npx vitest run --project <lane> <test file> -t "<named case>"`
- **Affected regression after a code change (next):**
  `npx vitest related --run --project <lane> <changed source files…>`
  *Measured on 2026-11-09 in this repository, so nobody has to guess the payoff:*
  - `vitest related --run packages/platform/src/fleet/manifest.ts` → **108 files / 477 tests**
    (46 failed, 25 passed, 37 skipped locally). A central module selects almost the whole suite —
    for these, selection buys little and the enclosing lane is the honest choice.
  - `vitest related --run packages/platform/src/migrate/counts.ts` → **"No test files found,
    exiting with code 0"**. The only tests that cover it are `PLATFORM_IT=1` lanes, which are
    locally omitted (§7). **A zero-test exit 0 is never a pass**: report that area BLOCKED until the
    infra lane runs.
  - `vitest related --run packages/platform/src/cli/commands/hive.ts` → same zero-test result, same
    rule.
  *Limitation, stated honestly:* `related` follows the module graph. It does not know about dynamic
  imports, workerd binding configuration, SQL migrations, or shell-driven flows. When a change
  touches those, escalate rather than trust the selection.
- **Smallest enclosing suite (fallback):** the package's own suite
  (`pnpm -C packages/<pkg> test`, `pnpm -C packages/archive test:e2e`), then the lane
  (`--project integration`).
- **Never** a whole-repo run for a single-task change, and never a per-task copy of a full-suite
  command.

## 3. Shared inputs that widen selection to their consumers

A change to any of these runs the consumers, not a single file:

- Runner/build: `vitest.config.ts`, `vitest.workspace.ts`, `tsconfig*.json`, `package.json` of any
  workspace package, `pnpm-lock.yaml`, `biome.json`, `lefthook.yml`.
- Bindings and services: `wrangler.jsonc` (any package), `migrations/*.sql`,
  `packages/archive/wrangler.jsonc`, `packages/monitor/wrangler.jsonc`, `packages/web/wrangler.jsonc`.
- Harness and fixtures: `packages/platform/tests/integration/**/harness/**`,
  `packages/monitor/tests/integration/harness/**`, any `*.contract.json` fixture world.
- Environment contract: `.env` schema changes (names, not values), `packages/*/.dev.vars` shape.
- CI: `.github/workflows/*.yml` (path filters are **not** a selector; see §6).

## 4. Baselines by context

| Context | Baseline |
|---|---|
| Local development | the working tree, including staged, unstaged **and untracked** inputs (`git status --porcelain`) |
| Pull request | the whole proposed change against the merge-base with `main`, re-evaluated when `main` moves |
| Push to main | every change since the last successful lane result, including intervening failures |
| Candidate / gate | the exact commit and tree the gate freezes; a gate receipt is exact-candidate and cannot be satisfied by reusing an earlier run |

## 5. Evidence reuse and freshness

- A retained result is reusable only when the existing currentness check says its declared inputs
  are unchanged **and** the execution context still holds. Record the original command, exit,
  observed values, artifact hash and subject commit. Never edit a retained artifact to imply it ran
  later.
- **Service-backed proof expires without a source change.** Anything under `PLATFORM_IT=1` (D1, R2,
  Vectorize, Workers AI, private Postgres, the local fleet) and every human-gate step is fresh per
  execution. Re-run it; do not cite an older green.
- Changing `brain` guidance, a hook, or a CI workflow invalidates nothing by itself; it invalidates
  when it changes the *command* that produces the evidence.

## 6. CI — what exists, and what is broken

| Workflow | Trigger | Runs |
|---|---|---|
| `ci-fast.yml` | every push / PR | actionlint, architecture boundaries, typecheck + lint + unit |
| `ci-integration.yml` | `workflow_dispatch`, nightly cron, PR touching `packages/platform/**` or `tests/**` | the integration lane with `PLATFORM_IT=1` |
| `e2e-web.yml` | `workflow_dispatch`, push, PR | Playwright web e2e |

- **No workflow implements an affected selector.** Path filters in `ci-integration.yml` are not a
  dependency selector and must not be treated as one: they can suppress a required status entirely.
- **Enforcement today** (`lefthook.yml`): pre-commit = biome + `pnpm typecheck` + `pnpm fallow:boundaries`;
  pre-push = `pnpm test:unit`. These stay in force until changed through the normal delivery path.
- **BLOCKER, verified 2026-11-09:** this workstation cannot reach the GitHub remote —
  `git ls-remote https://github.com/justinrich/holocron.git` → `Repository not found`; the only
  remote is `holocron:Projects/holocron`. The last `ci-fast` run was 2026-08-30 and the last
  `ci-integration` was a scheduled run 29 h stale and cancelled. **A hosted CI pass therefore cannot
  be claimed from this machine.** The local equivalent of `ci-fast` is
  `npx tsgo --noEmit` + `npx biome check .` + `npx vitest run --project unit`.
- To make CI change-aware for real, the required work is: a selector step (`vitest related` against
  the event's baseline), a required aggregate status that always reports (so an empty selection is
  distinguishable from a selection failure), and a push/runner path to GitHub. Owner + infra, not a
  plan amendment.

## 7. Local omission of infra-bound lanes (owner ruling 2026-11-09)

Files that call `requirePlatformIt()` fail closed — they throw "refusing skip-to-green" — without
real infrastructure. Locally, `vitest.workspace.ts` now omits exactly those files (discovered at
config time, so a new one cannot silently re-redden the local lane). Nothing is deleted or stubbed:
`PLATFORM_IT=1 npx vitest run --project integration` still runs every one of them, and CI keeps
running them. This is a **differ**, and it must be reported as such in every gate result.

## 8. Reporting shape

Every gate and review result reports counts separately: **executed**, **reused** (with the cited
original proof and the currentness decision), **unaffected** (supplies no new pass), **failed**,
**blocked** (with the reason). No estimated savings percentages; elapsed time and selected/executed
counts only.
