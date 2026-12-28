# Holocron Project Rules

This file is the single source of truth for all project rules, conventions, and policies. This file is the directory system prompt.

---

## Package map

Installable product modules live under `packages/`. Root `package.json` is the private workspace
orchestrator only.

| Path | Role |
|------|------|
| `packages/mobile` | Expo / React Native client (`@holocron/mobile`) |
| `packages/platform` | Mastra + Hono + Postgres backend. **Fulcrum** is in-process here (`holo.ts` instantiation `fulcrum`), not a separate package |
| `packages/mcp` | Unified MCP server (`@holocron/mcp-unified`) |
| `packages/docs-reader` | Cloudflare public document reader (`holocron-docs-reader`) |
| `packages/web` | Next.js on Cloudflare (`@holocron/web`, deployed as `holocron-web`) — the public reader at `docs.holocrnlib.com`, its BFF and UI |
| `packages/archive` | Cloudflare Worker archive door (`@holocron/archive`, deployed as `holocron-archive`) — the MCP surface at `/mcp` that writes document metadata to D1 and bytes to R2 |
| `packages/monitor` | Cloudflare Worker health watch (`@holocron/monitor`, deployed as `holocron-monitor`) — its own Worker, its own D1 and its own cron: probes the canary page and the archive door every minute from outside, alerts on two consecutive failures, and posts its own daily sign of life. `pnpm -C packages/monitor run status` reads it |

---

## Network Continuity (Non-negotiable)

Never disconnect the agent, host, simulator, or test device from the internet. Do not disable Wi-Fi, change network settings, toggle interfaces, or use network disruption as a test technique unless the user explicitly authorizes that exact action for a one-off run.

---

## Secret index

This is a value-free index. Never put secret values, tokens, passwords, or private keys in
`AGENTS.md`, source code, commits, or review artifacts.

### Canonical local sources

- Doppler, project `holocron`, config `dev` (bound in `doppler.yaml`) — the operator's live
  credentials. Run a gate or restore command that needs them under `doppler run -p holocron -c dev --`,
  or read one name with `doppler secrets get <NAME> -p holocron -c dev --plain`. It holds
  `CANARY_DOCUMENT_ID`, `CANARY_TOKEN`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`,
  `CLOUDFLARE_API_TOKEN`, `DATABASE_URL`, `HOLO_KEY_MCP`, `HOLO_OPERATOR_EMAIL` and
  `HOLO_OPERATOR_PASSWORD`. Machine-wide model keys live in project `shared`, config `dev`.
- `.env` — retired. On 2026-11-23 its nine names moved to Doppler `holocron`/`dev` and the file left
  the checkout; nothing loads it. Do not recreate it.
- `packages/platform/config/secrets.yaml` — ignored application/operator secret store. Prefer an
  explicit `HOLOCRON_SECRETS_PATH` or `HOLO_SECRETS_PATH` when running from a worktree.
- `.env.example` and `packages/platform/config/secrets.example.yaml` — templates only; they contain
  names/placeholders, not live credentials.
- `.tmp/**/restore-target.env` — generated ephemeral restore credentials; treat as sensitive and do
  not use as a substitute for the operator's live restore tuple unless the task explicitly requires it.

### Archive promotion keys

The archive promotion reads only the process environment. A nonblank `PROMOTE_KEY` takes
precedence. The `archive-preview` and `archive-production` GitHub environments each supply
their own read-only `archive:read` key under that name.

The fallback, `HOLO_KEY_PROMOTION`, belongs to the production `promotion` door client.
Step 13 of the oc-updates-and-trouble gate issues it once with `holo clients issue promotion`
and stores it in Doppler project `holocron`, config `dev`. It becomes available through
`doppler run -p holocron -c dev --` after that step. Use a preview key for preview.

The promotion passes the selected key to `pnpm -C packages/archive run check:candidate-door`
only through `DOOR_TARGET_KEY`. Never pass the key as an argument, print it or save it to a file.
DPRB-002's proofs use run-scoped preview clients.

### Names earlier listed for `.env`

These names were listed here for the old `.env`, but the file held none of them except
`CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` and `CLOUDFLARE_API_TOKEN` when it was retired
(2026-11-23). Some model keys are in Doppler `shared`/`dev`; the R2 restore, backup R2, R2 scope-probe
and Langfuse names are in no Doppler config for this repo (checked 2026-12-09). A task that needs
one must say where it gets it.

`ANTHROPIC_API_KEY`, `BACKUP_R2_ACCESS_KEY_ID`, `BACKUP_R2_SECRET_ACCESS_API_TOKEN`,
`BACKUP_R2_SECRET_ACCESS_KEY`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET`,
`CF_TUNNEL_TOKEN`, `CLOUDFLARE_API_TOKEN`, `DEEPGRAM_API_KEY`, `DEEPSEEK_API_KEY`,
`ELEVENLABS_API_KEY`, `EXPO_PUBLIC_RN_API_KEY`, `EXPO_TOKEN`, `HOLO_KEY_PROMOTION`,
`LANGFUSE_AUTH_HEADER`, `LANGFUSE_CLICKHOUSE_PASSWORD`, `LANGFUSE_ENCRYPTION_KEY`,
`LANGFUSE_INIT_USER_PASSWORD`, `LANGFUSE_NEXTAUTH_SECRET`, `LANGFUSE_POSTGRES_PASSWORD`,
`LANGFUSE_PUBLIC_KEY`, `LANGFUSE_REDIS_AUTH`, `LANGFUSE_S3_ACCESS_KEY_ID`,
`LANGFUSE_S3_SECRET_ACCESS_KEY`, `LANGFUSE_SALT`, `LANGFUSE_SECRET_KEY`, `OPENAI_API_KEY`,
`OPENROUTER_API_KEY`, `R2_RESTORE_ACCESS_KEY_ID`,
`R2_RESTORE_SECRET_ACCESS_KEY`, `R2_SCOPE_PROBE_IN_KEY`, `R2_SCOPE_PROBE_OUT_KEY`,
`YOUTUBE_API_KEY`, and `ZAI_API_KEY`.

Associated R2 connection identifiers once listed for `.env` are `R2_ENDPOINT`, `R2_ACCOUNT_ID`, and
`R2_BUCKET_NAME`; like the restore tuple, they are in no Doppler config for this repo.

### Credential-bearing names in `secrets.yaml`

`DATABASE_URL`, `FLEET_KEY`, `HOLO_KEY_CONTROL`, `HOLO_KEY_MCP`, `HOLO_KEY_RN`,
`LANGFUSE_AUTH_HEADER`, `LANGFUSE_CLICKHOUSE_PASSWORD`, `LANGFUSE_DATABASE_URL`,
`LANGFUSE_ENCRYPTION_KEY`, `LANGFUSE_INIT_USER_PASSWORD`, `LANGFUSE_NEXTAUTH_SECRET`,
`LANGFUSE_POSTGRES_PASSWORD`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_REDIS_AUTH`,
`LANGFUSE_S3_ACCESS_KEY_ID`, `LANGFUSE_S3_SECRET_ACCESS_KEY`, `LANGFUSE_SALT`,
`LANGFUSE_SECRET_KEY`, `MASTRA_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`,
`R2_RESTORE_ACCESS_KEY_ID`, `R2_RESTORE_SECRET_ACCESS_KEY`, `R2_RESTORE_SESSION_TOKEN`,
`R2_REPO_CIPHER_PASS`, `RESTIC_PASSWORD`, `TAILSCALE_AUTH_KEY`, and `ZERO_ADMIN_PASSWORD`.

Associated R2 connection/policy names are `R2_ENDPOINT`, `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`,
`R2_CREDENTIAL_POLICY`, `R2_PGBACKREST_PREFIX`, and `R2_RESTIC_PREFIX`.

### Credential-bearing names on the web Worker (`packages/web`, sprint 07)

`BETTER_AUTH_SECRET` — signs BetterAuth sessions on the web Worker. Deployed it arrives only via
`wrangler secret put` (SHELL07-013); locally it is the fixed run-scoped `.dev.vars` value the
e2e-web harness provisions (SHELL07-005) — never a real secret in any file. `HOLO_KEY_WEB` —
run-scoped web BFF key (SHELL07-009), never committed. The production operator credential for
`operator@holocron.local` lives ONLY in the operator's password manager; its local e2e counterpart
is the run-scoped harness value, the exact `HOLO_KEY_MCP` precedent. Routing names that are not
secrets: `BETTER_AUTH_URL` (auth base URL) and `AUTH_ALLOW_BOOTSTRAP` (the one-time
operator-bootstrap flag — set only while bootstrapping, deleted after).

For Sprint 28 live restore validation, the required distinct tuple is
`R2_RESTORE_ACCESS_KEY_ID` + `R2_RESTORE_SECRET_ACCESS_KEY` (and optional
`R2_RESTORE_SESSION_TOKEN`). These are in no Doppler config for this repo (checked 2026-12-09), so a
live restore gate needs the owner to supply them first. The human-gate runner loads no credentials on
its own; dispatch a live gate under `doppler run -p holocron -c dev --`.

### Credential-bearing names on the monitor Worker (`packages/monitor`, sprint 06)

The monitor reads three Worker secrets, and only their names appear here:
`ALERT_WEBHOOK_URL` (the operator's alert channel), `CANARY_URL` (the canary page
the watch opens) and `DOOR_PROBE_KEY` (the `archive:read` bearer presented to the
archive door). All three are installed with `wrangler secret put`; none is a
`vars` entry, none is in `wrangler.jsonc`, and none is in a file here.

`DOOR_PROBE_KEY` — the production `monitor` door client's `archive:read` secret, presented to the
archive door as a bearer by `packages/monitor/src/door-probe.ts` on every cron tick. It exists ONLY
as a Worker secret, put once by `wrangler secret put DOOR_PROBE_KEY` (merged gate step 7); it is
never a `vars` entry, never in `wrangler.jsonc`, never in a file here, and never inside a door
verdict or a log line — a verdict is quoted in an alert and stored in D1, so it carries `reason`
and a scrubbed `detail` instead. To replace it: `holo clients revoke monitor`, then run the
issue-and-pipe step again. Its run-scoped counterparts in this package's lanes are `dprb-<run>`
clients minted and revoked by the tests themselves; they are never issued outside the preview
environment.

Deploy and read it through the monitor's entry in § Deploy Policy, which carries the deploy command
and the status verdict names. It is a separate Worker with its own D1 and its own crons, so no
archive deploy can stop the watch.

---

## Local Domain Experts

When dispatching subagents for planning, review, or implementation, prefer these project-local experts over generic agents. They understand this project's stack, patterns, and conventions.

| Agent | Role | When to Use |
|-------|------|-------------|
| **Web client — Next.js on Cloudflare** *(see `docs/plans/webclient-design-brief.md`)* | | |
| `nextjs-planner` | Web app architecture | Route/segment design, Server vs Client boundary, the public `/d/<token>` reader, caching strategy |
| `nextjs-implementer` | Web app implementation | Server Components, route handlers, Server Actions; TDD per AC |
| `nextjs-reviewer` | Web app review | Server/Client boundary correctness, data fetching, caching, security |
| `trpc-planner` | BFF design | Router tree, procedure schemas, context, link strategy (`httpBatchStreamLink` + async generators) |
| `trpc-implementer` | BFF implementation | Routers, procedures, streaming generators, TanStack Query wiring |
| `trpc-reviewer` | BFF review | Type safety, Zod validation, link/adapter correctness, stream lifecycle |
| `cloudflare-workers-planner` | Edge deployment design | Worker entry, bindings, cache semantics, custom-domain routing |
| `cloudflare-workers-implementer` | Edge deployment | Wrangler config, bindings, cache headers; TDD against real `wrangler dev` |
| `cloudflare-workers-reviewer` | Edge deployment review | Binding usage, CPU/memory limits, cache correctness, anti-patterns |
| `aisdk-planner` | Agent loop design | AI SDK v7 surface, model/provider strategy, tool loop, structured output |
| `aisdk-implementer` | Agent loop implementation | `streamText`/Agent, MCP client attach; verified against a REAL provider stream |
| `aisdk-reviewer` | Agent loop review | v7 correctness, real-provider verification, stub detection |
| `betterauth-planner` | Auth design | Session strategy, plugin selection, schema, route protection |
| `betterauth-implementer` | Auth implementation | Config, handler mounting, Drizzle migrations, client instance |
| `betterauth-reviewer` | Auth review | Session security, handler mounting, token handling, migration safety |
| `shadcn-ai-elements-planner` | Web UI + chat surface design | shadcn `init`/registry choices, which AI Elements items to add, how the chat transcript / tool / reasoning parts map onto the copied components |
| `shadcn-ai-elements-implementer` | Web UI + chat surface implementation | Real `shadcn` + `ai-elements` CLI installs edited in place; Conversation/Message/PromptInput/Tool trees over a REAL stream |
| `shadcn-ai-elements-reviewer` | Web UI + chat surface review | Open Code installs (no npm-library imports), Tailwind v4 + `components.json`, `Message from` vs `role`, PromptInput submit rules, deprecated `Loader`/`ConversationMessage` |
| `frontend-designer` | Visual presentation | Layout, styling, animation — owns the chrome-vs-column rule. NOT logic or state |
| **Device platform — Bun + Hono + Postgres on the tailnet mini** | | |
| `mastra-planner` | **Backend + agent platform planning** | Mastra server architecture, mission-engine workflows, agents/tools/processors, Postgres+Drizzle data layer, local-fleet wiring, MCP rehost. **Primary backend planner.** |
| `mastra-implementer` | Backend + agent platform implementation | Mastra agents, tools, workflows, processors, memory; Hono services; Postgres/Drizzle; TDD against a REAL Mastra server + REAL Postgres + REAL fleet |
| `mastra-reviewer` | Backend + agent platform review | Agent/tool/workflow correctness, mission-engine determinism seams, stub detection, tripwire coverage, TDD evidence |
| `mastra-evals-implementer` | Evals + observability | Datasets, scorers, CI eval gating, live eval, drift tracking (Langfuse + local judge) |
| `mcp-planner` | MCP surface planning | Tool/resource/prompt surface, transport, Zod schemas, semver. Also the BFF's MCP **client** attach |
| `mcp-implementer` | MCP implementation | Tool handlers, transport wiring, `isError` patterns, stdio-safe logging, TDD |
| `mcp-reviewer` | MCP review | Protocol compliance, Zod rigor, auth enforcement, path traversal, stdio logging audit |
| **Mobile — Expo / React Native** | | |
| `react-native-ui-planner` | Mobile state/network planning | Expo, react-native-paper, mobile state and data fetching patterns |
| `react-native-ui-implementer` | Mobile state/network implementation | RN components, state, **Zero (Rocicorp) reactive hooks**, navigation; TDD with Expo |
| `react-native-ui-reviewer` | Mobile state/network review | Theme compliance, accessibility, state patterns, TDD quality |
| **Standing** | | |
| `security-reviewer` | Security validation | Any change touching auth, share tokens, the public reader, or the tunnel boundary |

**Dispatch priority**: Always check this table first. Only fall back to generic `general-purpose` agents when no domain expert matches the task.

### Declared suites (cross-family)

Same-name suites (`X-planner` / `X-implementer` / `X-reviewer`) need no declaration unless one of their agents also appears in a cross-family row below: the task-assignment resolver then requires the same-name suite to be declared too, so the `nextjs` and `betterauth` suites are listed. The two cross-family pairings were approved for web-client sprint 11 (2026-09-18):

| Domain | Planner | Implementer | Reviewer |
|---|---|---|---|
| Web design (screens, layout, the chrome-vs-column rule) | `frontend-designer` | `frontend-designer` | `nextjs-reviewer` |
| Session-boundary route handlers (operator-only bytes) | `betterauth-planner` | `nextjs-implementer` | `betterauth-reviewer` |
| Web app (Next.js) | `nextjs-planner` | `nextjs-implementer` | `nextjs-reviewer` |
| Auth (Better Auth) | `betterauth-planner` | `betterauth-implementer` | `betterauth-reviewer` |

**MK-VI platform (2026-07-13):** Holocron runs a **Mastra (Bun) + Postgres** platform on the tailnet mini, with the RN app syncing via **Zero (Rocicorp)** and reasoning on the **local inference fleet** (LiteLLM `:4545`, Claude API as a budgeted escape hatch only). The `mastra-*` suite are the platform experts for all backend and agentic work on the device. Scoped in `.spec/prds/mk6-migration/`, which **precedes and contains** `.spec/prds/fulcrum/`.

**Convex is decommissioned (verified 2026-08-28).** `convex-*` and `pi-agent-*` were removed from this table — they no longer map to live work. Two build gates enforce it: `bun run verify:no-convex-client` and `verify:no-convex-env`. Only `legacyConvexId` columns remain.

**Both former knowledge gaps closed 2026-08-28** (the entries below replace them — one of them recorded the wrong answer):

1. **AI Elements (web)** — CLOSED. Brain now carries a `shadcn-ai-elements` Rosetta KB (upstream AI Elements `6.0.0`) plus the planner/implementer/reviewer triad listed above. Note the reason that KB exists: **shadcn/ui and AI Elements are Open Code, not importable packages.** Their CLIs copy source into this repo (`components/ui/`, `components/ai-elements/`) and you edit the copies; AI Elements is a shadcn *registry*, not a second design system. An import from an npm component package named for either library is wrong by construction.
2. **Next.js on Cloudflare Workers** — CLOSED, and the previous entry was wrong. The `nextjs` KB was refreshed to 16.3.3 with a `cloudflare-hosting.md` lens: Cloudflare's **default** path is now **vinext** (a Vite plugin reimplementing the Next API surface), and `@opennextjs/cloudflare` is the fallback for existing apps that cannot migrate — explicitly **not** the default for new work. vinext is beta: run `npx vinext check` before committing to it. Bindings are server-only (`import { env } from 'cloudflare:workers'`, never from a Client Component) and image optimization is only partial, so the public `/d/<token>` reader serves document assets from the origin asset route.

**Project constraint the AI Elements agents must respect:** the BFF streams through tRPC (`httpBatchStreamLink` + async generators), and per [trpc#6103](https://github.com/trpc/trpc/issues/6103) tRPC transforms all outputs, so **`useChat`/`useCompletion` are unavailable here**. AI Elements components take plain props (`ToolHeader` → `type`/`state`, `ToolInput` → `input`, `ToolOutput` → `output`/`errorText`) and are driven from our own `UIMessage`-shaped state. Do not restructure the BFF to make `useChat` work.

## Codex Runtime Overrides

When running in a Codex session backed by a ChatGPT account, some built-in specialist `spawn_agent` roles may be pinned to models that are unavailable in that environment. Preserve the logical specialist mapping above, but dispatch through these supported runtime overrides instead of the unavailable pinned roles.

Verified working model overrides in this environment:
- `gpt-5.3-codex`
- `gpt-5.4-mini`

Do not use these unsupported model overrides in this environment:
- `gpt-5.2-codex`
- `gpt-5.1-codex-mini`

Runtime dispatch rules for Codex:

| Logical Specialist | Runtime Agent Type | Model Override | When to Use |
|---|---|---|---|
| any `*-planner` | `default` | `gpt-5.4-mini` | Architecture, schema, API, agent-loop planning |
| any `*-implementer` | `worker` | `gpt-5.3-codex` | Implementation — `worker` lets the orchestrator enforce file ownership |
| any `*-reviewer` | `default` | `gpt-5.3-codex` | Adversarial review, TDD evidence review |

Runtime policy:
- Keep the logical specialist ownership in task specs, plans, and ledgers.
- Apply the runtime override only at dispatch time.
- For implementation tasks, prefer `worker` so the orchestrator can enforce file ownership and non-revert rules.
- For review tasks, prefer `default` plus an explicit adversarial review prompt.
- If `gpt-5.3-codex` is unavailable, fall back to `gpt-5.4-mini` before falling back to an untyped generic worker with no model override.

<!-- kb-skills-config begin -->
```yaml
kb-orchestrate:
  stage-models:
    run: opencode:deepseek/deepseek-v4-pro
    plan: grok:grok-4.5@high
    review: grok:grok-4.6@high
    qa: codex:gpt-5.6-terra@high
```
<!-- kb-skills-config end -->

---

# ATTENTION ALL REVIEWERS
- this is a personal app that will NEVER be published to the app store, our keys are the security, you don't need to worry about production hardening for RLS or multi tennant.

---

# Planning & Execution Workflow

## Plan Storage
All plans (PRDs, specs, design docs) MUST be stored in `.spec/prds/` — each plan in its own subdirectory:
```
.spec/prds/{feature-name}/
├── README.md          # The plan/PRD itself
└── ...                # Supporting artifacts
```

**Never write to `.spec/prd/` (singular).** That path is legacy and still holds a root-level PRD plus 18 older subfolders; writing there collides with existing content. Leave what's there alone — don't migrate it unasked — but every new plan goes to `.spec/prds/{feature-name}/`.

## Plan → Task Pipeline
After generating a plan, ALWAYS run `/kb-sprint-tasks-plan` to create task files from the plan. This produces structured task files in `.spec/tasks/{sprint-id}/` that are compatible with `/kb-run-sprint` for execution.

**Workflow:**
1. Create plan in `.spec/prds/{feature-name}/`
2. Run `/kb-sprint-plan` to generate the sprint roadmap
3. Run `/kb-sprint-tasks-plan` to generate task files
4. Run `/kb-run-sprint` to execute tasks

---

# Git Commit Policy
- Commit automatically whenever you complete a meaningful change (feature, fix, refactor, etc.) — don't wait to be asked.
- Write a descriptive commit message that explains **what** changed and **why**, not just "save" or "wip".
- Follow conventional commit format: `feat:`, `fix:`, `refactor:`, `chore:`, `docs:`, etc.

## Checkout-preparation recovery

Ship Commander runs `checkoutPreparation.command` (from `.ship-commander/config.ts`) in a sandboxed checkout before verify. When it fails, the refusal carries a `class` and the captured `stdout` / `stderr` / `admission` text. Read that class before changing anything:

- `class: command` — the command ran and produced output; fix the command or the project state it depends on.
- `class: environment` — the command produced no output. The shell failed before the command ran (missing executable on PATH, or a sandbox file-access denial). Declare the dependency: add the executable to `checkoutPreparation.executables` and use its absolute path in `command`; add the denied path to `checkoutPreparation.writePaths` so the sandbox is widened for exactly that path.
- `class: spawn_failed` — the process could not be started. Check the checkout path.
- `class: timeout` — raise `timeoutMs` or make the command faster.
- `class: output_overflow` — narrow the command's output.
- `class: aborted` — the run was cancelled; nothing to diagnose.

Do **not** work around a checkout-preparation failure with `--no-verify`, `LEFTHOOK=0`, or by skipping hooks. Those skip enforcement, not installation, and this project's rules forbid them. If the failure is `environment`, declare the dependency; if it is `command`, fix the command. See `ship-commander-ds/README.md` §Drive it for the full table.

## Commit hooks and Ship Commander verification

Normal-checkout Lefthook runs root typecheck on commit and applicable lint and
boundary checks. Package hooks own their package checks. Tests run at pre-push,
and `wt land` runs the due checks of `.spec/checks.json` before it pushes. GitHub
Actions only deploys (`docs/change-aware-testing.md`, section 6). Read `lefthook.yml` and the package hook files for exact commands.

Contributor hooks do not establish host verification. Ship Commander's host Git
invoker disables hooks in governed clone operations. `.ship-commander/config.ts`
declares root and applicable web checks. The mounted `check` tool and driver land
select the same task-specific entries after host-owned checkout preparation.
Baseline admission runs global entries only. Settings changes use
`propose_config` and confirmation; editing the file alone does not admit them.

After implementation, invoke the mounted `check` tool. `pnpm run check` is not
an alias. Capture each real command exit before formatting logs:

```sh
if corepack pnpm@9.15.4 run typecheck > typecheck.log 2>&1; then
  check_exit=0
else
  check_exit=$?
fi
tail -n 80 typecheck.log
printf 'typecheck exit %s\n' "$check_exit"
exit "$check_exit"
```

Commit the contribution, then submit the strict mounted handoff schema once.
Required fields are `status`, `summary`, `requirements`, `deviations`,
`assumptions`, `concerns`, `blockers`, `discoveries`, `questions`, and
`scope_impact`. Status is `done|partial|blocked`; requirement claims are
`met|not_met|unsure`, with `id` and `evidence`. Read the mounted schema before
calling it. Use empty arrays when appropriate. Do not add undeclared fields or
retry a rejected single-attempt handoff as if the retry could be accepted.

The driver owns land and its scope, verify, test, holdout, review, and merge
stages. A contributor commit is not a landed task. Fixture proof does not close
an operator testing gate. For Sprint 14, use the owned verification wrapper
specified in the task contract; do not reuse an unidentified local server,
write a shared database, or deploy from a repeated check.

## Agent Commit Discipline (Orchestrators & Subagents)

**Completing work without committing is a FAILURE, not a success.** A Claude Code `SubagentStop` hook enforces this — agents with uncommitted changes will be told to fix and commit before they can finish.

### The Contract
1. **You MUST commit your work.** Reporting "done" with uncommitted changes is not acceptable. The SubagentStop hook will catch this and send you back to fix it.
2. **Fix what the hooks catch.** If `tsc`, `eslint`, or `vitest` fail on commit, that is YOUR work to fix — not a reason to stop. Read the errors, fix them, commit again.
3. **Never skip hooks.** Do not use `--no-verify`. Ever. For any reason.
4. **Scope is flexible.** If fixing a hook failure requires touching files outside your immediate task, do it. If it's a large cleanup, spawn a subagent for it. Either way, get to a green commit.
5. **Commit early and often.** Each meaningful unit of work gets its own commit. Don't batch unrelated changes.
6. **Clean up what you touch.** If you edit a file with pre-existing lint/type errors, fix them. Leave every file better than you found it.
7. **Orchestrators: plan for commit success.** When scoping work for subagents, include "pass all hooks and commit" as an explicit requirement, not an afterthought.

---

# Deploy Policy

## When to Deploy

Four deploy surfaces for product code — the platform, the archive Worker, the web Worker and the
mobile client — plus the monitor Worker, which deploys on its own. Identify which your change
touches **before reporting any work complete**.

### Server (platform) changes — deploy is MANDATORY and agent-owned

Any change to the running holocron services — `packages/platform/**`, `packages/platform/deploy/**`, `packages/mcp/**`, the edge worker — is **NOT done until it is rebuilt, deployed on the holocron host, and verified live**. Committed ≠ done. Merged ≠ done. A platform fix that is not deployed is a fix that does not exist.

*Incident of record (2026-08-27): `store_document`'s declared output schema drifted from the actual async-embedding return payload. The code fix was trivial, but every MCP client kept failing until the image was rebuilt and redeployed — because the running server kept serving the stale schema. The agent's job includes the redeploy.*

The agent that makes a platform change **owns its deploy end-to-end** and must not report completion before the live service exhibits the fix. "Ready to deploy" is not a completion state.

Pipeline (run ON the holocron host — it has Docker and the registry; the laptop has neither):

```bash
# 0. Land the commit on the canonical line. The host clone ~/Projects/holocron IS canonical —
#    it runs ahead of GitHub origin/main and CANNOT reach GitHub. Never deploy from a
#    laptop-only SHA (it silently rolls back deployed production commits). From a laptop:
#      git remote add holocron "holocron:Projects/holocron"
#      git push holocron <sha>:refs/heads/tmp/<name>    # then cherry-pick on the host
# 1. Stage (requires a clean tree at the exact SHA; fails closed):
cd ~/Projects/holocron
scripts/stage-holocron-release.sh \
  --source-revision "$(git rev-parse HEAD)" \
  --out ".tmp/DEPLOY-<slug>/stage-$(git rev-parse --short HEAD)" \
  --previous-image "$(docker inspect holocron-production-mastra-1 --format '{{.Config.Image}}')"
# 2. Apply (volume-preserving cold recreate of the 12 services, ~1 min blip; NEVER `down -v`):
export HOLO_SECRET_STORE_ROOT="$HOME/Projects/holocron/packages/platform/config"
bun packages/platform/src/cli/holo.ts deploy:apply --authorize \
  --release <staged>/image-lock.json \
  --base-url "https://holocron.tail011a51.ts.net:44111" \
  --target holocron --json
# 3. Verify LIVE before claiming done: observe the changed behavior on the running server
#    (e.g. tools/list shows the new outputSchema), then:
#      bun packages/platform/src/cli/holo.ts deploy:verify --portable --json
# 4. Publish the host line back to GitHub from a laptop (the host cannot push):
#      git fetch holocron && git push origin holocron/main:main
```

### Worker deployment credentials

The shared Cloudflare deployment workflow gets short-lived Doppler access through GitHub OIDC.
Keep each GitHub environment restricted to the main branch. Set two nonsecret environment
variables under Settings → Environments → Environment variables. `DOPPLER_IDENTITY_ID` is
the service account identity UUID. `DOPPLER_CONFIG` is its config slug in project `holocron`.
Give each identity its own read-only access to a dedicated config containing only the entries
listed below. The fetch action reads the entire config. A secret reference in Doppler can
reuse the original value without giving the job access to the whole production config.

| GitHub environment | Doppler config entries | Caller workflow |
|---|---|---|
| archive-preview | CLOUDFLARE_API_TOKEN, PROMOTE_KEY | release-archive.yml |
| archive-production | CLOUDFLARE_API_TOKEN, PROMOTE_KEY | release-archive.yml |
| web-production | CLOUDFLARE_API_TOKEN, CANARY_TOKEN | release-web.yml |
| monitor-production | CLOUDFLARE_API_TOKEN | release-monitor.yml |

Use the GitHub provider in Doppler. Bind each identity to the exact claims below, substituting
the environment and caller from the same row. Check the repository's OIDC subject template
before saving. The example uses the original default subject format for this repository.

- `aud` = `https://github.com/hackerpug-ai`
- `sub` = `repo:hackerpug-ai/holocron:environment:<environment>`
- `repository_id` = `1168577831`
- `ref` = `refs/heads/main`
- `workflow_ref` = `hackerpug-ai/holocron/.github/workflows/<caller>@refs/heads/main`
- `job_workflow_ref` = `hackerpug-ai/holocron/.github/workflows/cloudflare-deploy.yml@refs/heads/main`

Configure all four environments before activating the workflow. Missing settings, rejected
identities and missing credentials stop the deployment. Confirm OIDC at the next approved
release for each environment before retiring its old GitHub secrets.

### Archive Worker changes — Cloudflare Workers

The archive Worker releases through `release-archive`. Sprint implementation ends at landing.
Run `/kb-run-product-verification --service archive` to judge one commit of `main`. After
verification and operator approval, the session dispatches that exact commit. The workflow accepts
`repository_dispatch` or `workflow_dispatch` from main. Use a fresh dispatch for a retry.

Each Doppler config for `archive-preview` and `archive-production` needs a
`CLOUDFLARE_API_TOKEN` scoped to the target and its own `PROMOTE_KEY` with `archive:read`.
The release workflow runs these commands in separate jobs in `packages/archive`.
The production job starts only after preview passes.

```bash
# Preview job
pnpm run promote -- --env preview
# Production job
pnpm run promote
```

Use promotion for every update to either stack. `pnpm run deploy` runs the same gate as
`pnpm run promote` with the same flags and exit codes. Both read `PROMOTE_KEY` first, then
`HOLO_KEY_PROMOTION`, from the environment only. For an approved local production run, Doppler
supplies the latter via `doppler run -p holocron -c dev -- pnpm run promote`. For preview, supply
its own `PROMOTE_KEY`. With neither key set to a nonblank value the gate exits 2 before calling
Cloudflare.

Only when creating a stack that has **no version yet**, use `npx wrangler deploy --env preview`
for preview or `npx wrangler deploy` for production. Promotion needs an existing version to
roll back to.

The promotion checks the remote migration state before uploading. An operator can check it with
`pnpm -C packages/archive run check:deploy-migrations`.

`pnpm run promote` is the whole deploy, in the order CAP-DEPL-01 requires. In one run it:

1. records the version serving now, which is the rollback target;
2. runs `check:deploy-migrations` for the target, then refuses if any migration is not
   forward-only (a version that needs a schema rollback cannot be rolled back at all);
3. runs `wrangler versions upload`, so the new code is a version that takes **no** traffic;
4. judges that version on its own Version Preview URL with `pnpm run check:candidate-door`
   (a write-free door contract: default deny, handshake, stateless, catalog, admission);
5. only on a pass, moves traffic `10%`, `50%`, `100%`, with the same check after each step; and
6. on a failed check after any step, runs a real `wrangler rollback <previous>` and exits 1.

Exit `0` prints `PROMOTED <version id>`; a candidate that fails prints `PROMOTION REFUSED: <version
id> was not deployed` and leaves the deployment list exactly as it was; a step that fails prints
`<n>%: candidate door: FAIL` then `ROLLED BACK to <version id>`. Flags: `--name <worker>`,
`--env <name>`, `--config <path>` (a run-scoped copy of the stack, which is how the automated
proofs promote a throwaway `hm-ship-<run>` Worker instead of this one), `--var K:V` (repeatable),
and anything after `--` goes to `wrangler versions upload`. Never put the key in those arguments.

If the migration check reports a missing migration, apply it to the affected stack before promoting.

```bash
npx wrangler d1 migrations apply DB --env preview --remote   # preview
npx wrangler d1 migrations apply DB --remote                 # production
```

A migration is not content: it may add tables, indexes and triggers to production, but it must
never insert rows while production is read-only.

`wrangler.jsonc` does declare `env.preview` (`holocron-archive-preview`, its own D1 id, R2 bucket
and `DOOR_URL`), so `pnpm run promote -- --env preview` promotes it today — the command above is the
procedure, not a claim that the environment still needs creating. Both blocks set `preview_urls`,
which is what gives every uploaded version the address the gate judges it on; without it an upload
prints no Version Preview URL and the promotion stops before it can guess.

Roll back rather than forward-fix when the live door regresses. A failed promotion rolls back by
itself; for a regression found after one, do it by hand:

```bash
# List deployed versions, newest first.
npx wrangler versions list
# Roll back to the previous known-good version.
npx wrangler rollback
```

**Every release must be verified live at the door.** The promotion's check is that verification
for the contract the door owes every caller — it lists tools, compiles every advertised outputSchema
and compares the set with this checkout's catalog on the promoted address. A changed tool still has
to be read back by hand, with a real key, to see the behavior you changed:

```bash
# The key is the secret `holo clients issue` prints once; it is presented as a bearer token.
curl -sS "$DOOR_URL" \
  -H 'content-type: application/json' \
  -H "Authorization: Bearer $HOLO_CLIENT_SECRET" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Read the tool back from the live door after promotion. The verification session advances the deployed
tag after the gated release succeeds.

### Web Worker changes — holocrón-web

The web Worker releases through `release-web`. Sprint implementation ends at landing.
Run `/kb-run-product-verification --service web` to judge one commit of `main`. After
verification and operator approval, the session dispatches that exact commit. Use a fresh dispatch
for a retry.

Set up the Doppler config for `web-production` with `CLOUDFLARE_API_TOKEN` scoped to
`holocron-web` and the `CANARY_TOKEN` for `docs.holocrnlib.com`. The release calls
`pnpm -C packages/web run deploy` from the verified checkout.

That command builds, uploads a version that takes no reader traffic, enters it at 0%, judges it by
reading the canary page through a version override, and only then moves readers to it. It fails closed
before uploading anything when `CANARY_TOKEN` is unset, so a run with no canary to judge promotes
nothing. A refusal takes the candidate back out of the deployment and leaves readers on the previous
version. The printed record — which lines mean `refused`, which mean `promoted`, and the rollback
command — is documented at the top of `packages/web/scripts/promote-web-version.mjs`; read it instead
of inferring the outcome from the exit code alone.

The web release workflow starts from `repository_dispatch` or `workflow_dispatch`; a GitHub Release
is only a record.

### Monitor Worker — deployed and read on its own

The monitor is a separate Worker from the archive, with its own database and crons. Sprint
implementation ends at landing. Run `/kb-run-product-verification --service monitor` to judge one
commit of `main`. After verification and operator approval, the session dispatches
`release-monitor` with that exact commit. Use a fresh dispatch for a retry.

Set up the Doppler config for `monitor-production` with `CLOUDFLARE_API_TOKEN` scoped
to the monitor Worker and its D1 database. The release calls `pnpm -C packages/monitor run deploy`
from the verified checkout. That command applies the D1 migration and deploys the Worker. The
monitor has no public route; the cron triggers keep it running. `pnpm -C packages/monitor run
status` reads the deployed monitor and prints `pages <class>`, `door <class>`, `last probe <N>s
ago`, a `heartbeat <UTC time> (<H> h ago)` line (or `heartbeat none yet (first at 15:00 UTC)`), and
one verdict: `monitor alive` (exit 0), `monitor SILENT` with the last heartbeat it managed (exit 1),
or `monitor UNCONFIGURED (missing: <names>)` (exit 1). `--since 30m` adds `probes since 30m: <N>
(failed <N>)`. Silence is computed from the last `heartbeats` row and the `expected_every_s` stored
beside it, or after two days from the first probe if no heartbeat has ever been recorded.
This makes a stopped cron visible without a second watcher. The status read is
`packages/monitor/scripts/status.mjs`.

### Client code changes — EAS release

When an orchestrator completes a plan or series of tasks that includes **client code changes** (files under `packages/mobile/`), it MUST trigger the client deploy below before reporting completion.

## How to Deploy (client — EAS)
The build is two package scripts, and nothing else: `pnpm -C packages/mobile run eas:ios` (the
`production` profile, `--auto-submit` to the App Store) and `pnpm -C packages/mobile run eas:android`
(the same profile, no submit). A GitHub Release no longer builds the app — no workflow under
`.github/workflows/` triggers on one. The release records which version shipped:

```bash
# 1. Make sure all changes are committed and pushed to main
git push origin main

# 2. Determine the next version tag (check latest)
git tag --sort=-v:refname | head -5

# 3. Create the release (bumps patch by default, use minor/major as appropriate)
gh release create v{X.Y.Z} --generate-notes --title "v{X.Y.Z}"
```

**Version bumping rules:**
- **Patch** (`v1.0.1`): Bug fixes, small UI tweaks
- **Minor** (`v1.1.0`): New features, new screens, significant UI changes
- **Major** (`v2.0.0`): Breaking changes, major redesigns

**Do NOT:**
- Ship a client EAS release for backend-only changes (`packages/platform/**` follows the server pipeline above instead)
- Deploy if quality gates (typecheck, tests) are failing locally
- Skip pushing to `main` before creating the release

---

# React & React Native Rules

This document consolidates all React and React Native development rules, patterns, and standards.

**Source of Truth**: `brain/docs/REACT-RULES.md`, `brain/docs/THEME-RULES.md`, `brain/docs/vite-rules/README.md`

---

## Quick Reference: Platform Differences

| Aspect | React Vite (Web) | React Native (Expo) |
|--------|------------------|---------------------|
| Routing | react-router-dom | React Navigation / Expo Router |
| Styling | CSS Modules | StyleSheet.create |
| Testing | @testing-library/react | @testing-library/react-native |
| HTML Elements | Semantic HTML (`<button>`, `<nav>`) | View/Text (no HTML) |
| Test Attribute | `data-testid` | `testID` |
| Text Component | Native HTML elements | `react-native-paper` Text |
| Config | vite.config.ts | app.json |
| Build | pnpm build | pnpm build / eas build |
| Dev Server | pnpm dev:client | pnpm start / Expo Go |

---

## Universal React Rules

### Hook Usage Guidelines

#### useCallback - AVOID Unless Necessary

`useCallback` creates more overhead than it prevents in most cases. Only use when:
1. Passing to `React.memo` components with expensive renders
2. Function is a dependency of `useEffect`, `useMemo`, or custom hooks

```typescript
// ❌ DON'T: Unnecessary useCallback
const handleClick = useCallback(() => {
  setCount(count + 1);
}, [count]);

// ✅ DO: Regular function
const handleClick = () => {
  setCount(count + 1);
};

// ✅ DO: When passing to React.memo component
const ExpensiveChild = React.memo(({ onClick }) => {
  // Expensive rendering logic
  return <div onClick={onClick}>Expensive Component</div>;
});

const Parent = () => {
  const handleClick = useCallback(() => {
    // logic that doesn't depend on frequently changing state
  }, []);

  return <ExpensiveChild onClick={handleClick} />;
};
```

#### useMemo - AVOID Unless Necessary

Only use for expensive calculations, not simple object creation.

```typescript
// ❌ DON'T: useMemo for simple object creation
const style = useMemo(() => ({ color: 'red' }), []);

// ✅ DO: Just create the object normally
const style = { color: 'red' };

// ✅ DO: Use for expensive calculations
const expensiveValue = useMemo(() => {
  return heavyComputation(data);
}, [data]);
```

#### useReducer - For Coordinated State Changes

Use when a single action causes multiple state changes.

```typescript
// ❌ SMELL: Multiple setState calls in handlers
const handlePageChange = (pageIndex: number) => {
  setCurrentPageIndex(pageIndex)
  setSelectedFieldId(null)
  setSheetVisible(false)
  setIsEditing(false)
}

// ✅ GOOD: Single action, atomic state change
const handlePageChange = (pageIndex: number) => {
  dispatch({ type: 'PAGE_CHANGED', pageIndex })
}

// Reducer handles all coordinated changes
case 'PAGE_CHANGED':
  return {
    ...state,
    currentPageIndex: action.pageIndex,
    selectedFieldId: null,
    sheetVisible: false,
    isEditing: false,
  }
```

#### Custom Hooks - Avoid State Syncing Anti-Pattern

**NEVER** use local state + useEffect to sync query data.

```typescript
// ❌ AVOID: State syncing with useEffect
export function useCustomers() {
  const [allCustomers, setAllCustomers] = useState<Customer[]>([])
  const queryResult = useQuery(api.db.accounts.list, args)

  useEffect(() => {
    if (data?.customers) {
      setAllCustomers(data.customers)  // Stale state bugs!
    }
  }, [data])

  return { customers: allCustomers }
}

// ✅ PREFER: Return data directly from query
export function useCustomers() {
  const queryResult = useQuery(api.db.accounts.list, args)
  const customers = queryResult?.data?.customers ?? []

  return {
    customers,
    loading: queryResult?.isLoading ?? false,
    error: queryResult?.error ?? null,
  }
}
```

### Import Guidelines

- Prefer **named exports** for better tree-shaking and refactoring
- **Exception**: Default exports for Expo Router / Next.js pages (required by framework)

```typescript
// ✅ DO: Named exports for components, hooks, utilities
export const MyComponent = () => <div>Hello</div>;

// ✅ DO: Default exports for Expo Router pages (app/ directory)
export default function HomeScreen() {
  return <View>...</View>;
}

// ❌ DON'T: Default exports for non-page components
export default function MyComponent() {
  return <div>Hello</div>;
}
```

### State Management

- Keep state **as close to where it's used** as possible
- **Local UI state** (form input, toggles, visibility): `useState`
- **Coordinated state** (multiple changes per action): `useReducer`
- **Shared data** (users, jobs, entities): Convex `useQuery`/`useMutation`
- **NO prop drilling** beyond 1 level (use Context for deeper nesting)

---

## Storybook Story Co-location

**RULE**: Every UI component MUST have a co-located story file.

### File Convention
- Component: `components/ui/foo.tsx`
- Story: `components/ui/foo.stories.tsx` (sibling, same directory)

### Required Story Structure
```typescript
import type { Meta, StoryObj } from '@storybook/react'
import { ComponentName } from './component-name'

const meta = {
  title: 'UI/ComponentName',
  component: ComponentName,
} satisfies Meta<typeof ComponentName>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { /* minimal props */ },
}

// REQUIRED if component has variants
export const AllVariants: Story = {
  render: () => ( /* grid of all variants */ ),
}
```

### Interactive Components MUST Include Play Functions
```typescript
import { within, userEvent, expect } from '@storybook/test'

export const ClickToggle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const toggle = canvas.getByRole('switch')
    await userEvent.click(toggle)
    await expect(toggle).toBeChecked()
  },
}
```

---

## React Native Specific Rules

### Text Component - CRITICAL

**ALWAYS** use `react-native-paper` Text, **NEVER** `react-native` Text.

```typescript
// ✅ CORRECT: Paper Text component with variants
import { Text } from 'react-native-paper'

<Text variant="titleLarge">Title</Text>
<Text variant="bodyMedium">Body text</Text>
<Text variant="labelSmall">LABEL</Text>

// ❌ WRONG: React Native Text component
import { Text } from 'react-native'

<Text style={{ fontSize: 22 }}>Title</Text>
```

### Styling: StyleSheet + Array Syntax

Use `StyleSheet.create()` for static layout, inline for dynamic theme values.

```typescript
import { View, StyleSheet } from 'react-native'
import { Text } from 'react-native-paper'
import { useSemanticTheme } from '@/hooks/use-semantic-theme'

export const Card = ({ title, children }) => {
  const { semantic } = useSemanticTheme()

  return (
    <View style={[
      styles.container,
      {
        backgroundColor: semantic.color.card.default,
        borderColor: semantic.color.border.default,
        borderRadius: semantic.radius.lg,
        padding: semantic.space.lg,
      }
    ]}>
      <Text variant="titleMedium" style={{ color: semantic.color.onSurface.default }}>
        {title}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    borderWidth: 1,
  },
})
```

### testID Requirements

**Every interactive element gets a `testID`.**

```typescript
<Button testID="feature-card-primary-button" onPress={onPress}>
<TextInput testID="email-input" />
<Pressable testID="card-pressable">

// Pattern: {screen}-{component}-{element}
// Example: "login-screen-email-input"
```

### Project Structure (Expo Router)

Expo Router uses **file-based routing** in the `app/` directory.

```
app/
├── _layout.tsx           # Root layout (navigation container, providers)
├── index.tsx             # Home screen (/)
├── +not-found.tsx        # 404 page
├── (tabs)/               # Tab group (grouped routes)
│   ├── _layout.tsx       # Tab navigator layout
│   ├── index.tsx         # First tab (default)
│   ├── explore.tsx       # Second tab
│   └── settings.tsx      # Third tab
├── (drawer)/             # Drawer group (drawer navigation screens)
│   ├── _layout.tsx       # Drawer navigator layout
│   ├── articles.tsx      # Articles screen
│   ├── improvements.tsx  # Improvements screen
│   └── whats-new/        # What's New screen group
│       └── index.tsx     # What's New list
├── (auth)/               # Auth group (shared layout)
│   ├── _layout.tsx       # Auth layout (e.g., no tabs)
│   ├── login.tsx         # /login
│   └── register.tsx      # /register
├── [id].tsx              # Dynamic route (/123, /abc)
├── user/
│   ├── _layout.tsx       # Nested layout
│   ├── index.tsx         # /user
│   └── [userId].tsx      # /user/123
components/               # Reusable components (outside app/)
├── ui/                   # UI primitives
│   └── FeatureCard.tsx
└── forms/                # Form components
    └── LoginForm.tsx
hooks/                    # Custom hooks (outside app/)
└── useFeature.ts
```

**Key Conventions:**
- `_layout.tsx` - Layout wrapper for route group
- `(groupName)/` - Route groups (URL not affected)
- `[param].tsx` - Dynamic segments
- `+not-found.tsx` - 404 handler
- Files in `app/` = routes (use default exports)
- Files outside `app/` = components (use named exports)

### Drawer Subview Layout Requirement (MANDATORY)

**ALL screens in the `(drawer)/` group MUST use `ScreenLayout` with header navigation.**

This ensures consistent UX across all drawer-accessible screens with:
- Proper back navigation to chat/new or previous screen
- Consistent header styling
- Safe area handling

```typescript
// ✅ CORRECT: All drawer screens use ScreenLayout
import { ScreenLayout } from '@/components/ui/screen-layout'
import { useRouter } from 'expo-router'

export default function MyDrawerScreen() {
  const router = useRouter()

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back()
    } else {
      router.navigate('/chat/new')
    }
  }

  return (
    <ScreenLayout
      header={{
        title: 'Screen Title',
        showBack: true,
        onBack: handleBack,
      }}
      edges="bottom"
      testID="my-screen-layout"
    >
      {/* Screen content */}
    </ScreenLayout>
  )
}

// ❌ WRONG: Direct View without ScreenLayout
export default function MyDrawerScreen() {
  return (
    <View className="flex-1 bg-background">
      {/* Content */}
    </View>
  )
}
```

**Examples of compliant drawer screens:**
- `app/(drawer)/articles.tsx`
- `app/(drawer)/improvements.tsx`
- `app/(drawer)/whats-new/index.tsx`

---

## React Vite (Web) Specific Rules

### Verify Vite Project First
```bash
# Check for Vite config
if [ -f "vite.config.ts" ] || [ -f "vite.config.js" ]; then
  # Vite patterns apply
fi
```

### Routing: react-router-dom

```typescript
import { Link, useNavigate } from 'react-router-dom'

// Declarative navigation
<Link to="/dashboard">Dashboard</Link>

// Programmatic navigation
const navigate = useNavigate()
<button onClick={() => navigate('/dashboard')}>Go</button>
```

### Styling: CSS Modules

```typescript
// Component.tsx
import styles from './Component.module.css'

export const Component = () => (
  <div className={styles.container}>
    <h1 className={styles.title}>Title</h1>
  </div>
)
```

```css
/* Component.module.css */
.container {
  display: flex;
  flex-direction: column;
}
```

### Semantic HTML - REQUIRED

```typescript
// ❌ BAD: Div soup
<div className="header">
  <div className="title">Title</div>
  <div className="button">Click</div>
</div>

// ✅ GOOD: Semantic HTML
<header className="container">
  <h1>Title</h1>
  <button>Click</button>
</header>
```

Common semantic elements: `<header>`, `<nav>`, `<main>`, `<article>`, `<section>`, `<aside>`, `<footer>`, `<button>`, `<input>`, `<form>`

### data-testid Requirements

**Every interactive element gets a `data-testid`.**

```typescript
<button data-testid="feature-card-primary-button" onClick={onPress}>
<input data-testid="email-input" />
<div data-testid="card-pressable" role="button">

// Pattern: {screen}-{component}-{element}
```

**Note**: Web uses `data-testid`, NOT `testID` (React Native)

### Project Structure
```
src/
├── components/     # Reusable React components
│   ├── FeatureCard.tsx
│   └── FeatureCard.module.css
├── pages/          # Route pages
│   └── login.tsx
├── routes/         # Route definitions
│   └── index.tsx
├── hooks/          # Custom React hooks
│   └── useFeature.ts
├── App.tsx         # Root component
└── main.tsx        # Entry point
tests/
└── components/     # Component tests
    └── FeatureCard.test.tsx
```

---

## Theme Rules - Semantic Tokens

### NEVER Hardcode Values

```typescript
// ❌ BAD
style={{ padding: 16, backgroundColor: '#FFFFFF' }}

// ✅ GOOD
style={{
  padding: semantic.space.md,
  backgroundColor: semantic.color.surface.default,
  borderRadius: semantic.radius.lg,
}}
```

### Theme Structure

```typescript
theme.semantic = {
  color: {
    // Brand colors with states
    primary: { default, hover, pressed, disabled, focus }
    secondary: { default, hover, pressed, disabled, focus }
    tertiary: { default, hover, pressed, disabled, focus }

    // Intent colors
    success: { default, hover, pressed, disabled }
    warning: { default, hover, pressed, disabled }
    danger: { default, hover, pressed, disabled }
    info: { default, hover, pressed, disabled }

    // Surface layers
    surface: { default, hover, pressed, disabled }
    background: { default, hover, pressed, disabled }

    // Text colors
    onSurface: { default, hover, pressed, disabled, muted, subtle }
    onPrimary: { default, hover, pressed, disabled }

    // UI elements
    border: { default, hover, pressed, disabled }
    card: { default, hover, pressed, disabled }
  },

  space: { xs, sm, md, lg, xl, '2xl', '3xl', '4xl' },
  radius: { none, sm, md, lg, xl, '2xl', full },

  type: {
    label: { sm, md, lg },
    body: { sm, md, lg },
    title: { sm, md, lg },
    heading: { sm, md, lg },
    display: { sm, md, lg }
  },

  elevation: { 0, 1, 2, 3, 4, 5 }
}
```

### Spacing Scale Reference

| Token | Value | Usage |
|-------|-------|-------|
| `xs` | 4px | Tiny gaps |
| `sm` | 8px | Small gaps |
| `md` | 12px | Medium gaps |
| `lg` | 16px | Standard padding |
| `xl` | 24px | Large padding |
| `2xl` | 32px | Extra large padding |
| `3xl` | 48px | Section spacing |
| `4xl` | 64px | Major section spacing |

### Interactive States

```typescript
<Pressable onPress={onPress} disabled={disabled}>
  {({ pressed }) => (
    <View style={{
      backgroundColor: disabled
        ? semantic.color.primary.disabled
        : pressed
        ? semantic.color.primary.pressed
        : semantic.color.primary.default,
    }}>
      <Text>Press Me</Text>
    </View>
  )}
</Pressable>
```

---

## Validation Gates (ALL BLOCKING)

### 6 Universal Production Quality Gates

#### Gate 1: Component File Organization
- File name matches exported component name
- Single component per file (except index.tsx for re-exports)
- Located in correct directory
- NO commented-out code blocks

#### Gate 2: Hook Patterns
- useQuery/useMutation handle loading/error states
- Custom hooks follow `use*` naming convention
- useEffect has complete dependency array
- NO conditional hook calls

#### Gate 3: Component Props Validation
- All props are TypeScript types (no PropTypes)
- NO `any` types in props interface
- Optional props marked with `?`
- Event handlers follow `on{Event}` naming

#### Gate 4: State Management Pattern
- Local UI state: ONLY useState
- Shared data: ONLY Convex useQuery/useMutation
- NO prop drilling beyond 1 level

#### Gate 5: Import Completeness
- All imported modules exist
- NO circular dependencies
- Import order: React/external → local → types

#### Gate 6: Accessibility Standards
- Form inputs have associated labels
- Images have alt text
- Interactive elements are keyboard accessible
- Semantic HTML used (not `<div onClick>`)

---

## Mandatory Verification Commands

```bash
# 1. Type check (always)
pnpm tsc --noEmit

# 2. App startup (for UI changes)
pnpm dev  # Must start without errors

# 3. Storybook tests (for DESIGN tasks)
vitest --project=storybook --run

# 4. Build verification
pnpm build  # Must pass with zero warnings
```

**Exit Code 0 = Pass. ANY error = Task REJECTED.**

---

## Theme Validation Checklist

Before committing component code:

- [ ] **Text component is from Paper** (React Native only): `import { Text } from 'react-native-paper'`
- [ ] **Text uses Paper variants**: `variant="titleLarge"`, `variant="bodyMedium"`, etc.
- [ ] **NEVER hardcode colors** — no hex (`#6750A4`), no `rgba()`, no color strings in inline styles or Animated.View styles. Use `className` with Tailwind tokens (`text-primary`, `bg-muted`, `border-border`) or `useTheme()` colors (`themeColors.primary`) for dynamic/animated styles. This includes highlight colors, active states, borders, and backgrounds.
- [ ] No hardcoded spacing values (`16`, `24`, `padding: 8`, etc.)
- [ ] No hardcoded typography (`fontSize: 16`, `fontWeight: '500'`, etc.)
- [ ] All colors use `semantic.color.*`
- [ ] All spacing uses `semantic.space.*`
- [ ] All typography uses `semantic.type.*` (when Paper variant unavailable)
- [ ] All border radius uses `semantic.radius.*`
- [ ] Interactive states use appropriate state colors
- [ ] Component works in both light and dark modes

---

## Testing

### React Vite (Web)
```typescript
import { render, screen, fireEvent } from '@testing-library/react'

describe('FeatureCard', () => {
  it('renders title', () => {
    render(<FeatureCard title="Test" description="Desc" onPress={jest.fn()} />)
    expect(screen.getByText('Test')).toBeInTheDocument()
  })

  it('calls onPress', () => {
    const onPress = jest.fn()
    render(<FeatureCard title="Test" description="Desc" onPress={onPress} />)
    fireEvent.click(screen.getByTestId('feature-card-button'))
    expect(onPress).toHaveBeenCalled()
  })
})
```

### React Native
```typescript
import { render, screen, fireEvent } from '@testing-library/react-native'

describe('FeatureCard', () => {
  it('renders title', () => {
    render(<FeatureCard title="Test" description="Desc" onPress={jest.fn()} />)
    expect(screen.getByText('Test')).toBeTruthy()
  })

  it('calls onPress', () => {
    const onPress = jest.fn()
    render(<FeatureCard title="Test" description="Desc" onPress={onPress} />)
    fireEvent.press(screen.getByTestId('feature-card-button'))
    expect(onPress).toHaveBeenCalled()
  })
})
```

---

## References

- `brain/docs/REACT-RULES.md` - React patterns, hooks
- `brain/docs/THEME-RULES.md` - Semantic theme system
- `brain/docs/vite-rules/README.md` - Vite-specific patterns
- `brain/skills/react-validation-gates/SKILL.md` - Validation gates
- `brain/skills/react-native-implement/SKILL.md` - React Native implementation
- `brain/skills/react-native-review/SKILL.md` - React Native review
- `brain/skills/react-vite-implement/SKILL.md` - React Vite implementation

---

## "Pre-existing" claims require proof

Before dismissing a failure as "pre-existing" or "unrelated":
1. `git stash` your changes
2. Re-run the failing check
3. If it ALSO fails → note in commit body, proceed
4. If it PASSES → you caused the regression, fix before committing
5. Document the proof in your response (show both outputs)

"I didn't change that file" is not proof. `git stash && rerun` is proof.
Never bypass pre-commit hooks — the bypass flag is blocked by `.claude/settings.json`.

---

## Code quality

The repo's organization plan is [`docs/code-quality/profile.md`](docs/code-quality/profile.md) and
its cleaning plan is [`docs/code-quality/roadmap.md`](docs/code-quality/roadmap.md). Current
known problems live in [`docs/code-quality/known-problems.md`](docs/code-quality/known-problems.md).

---

## Verification

The archive's verification system, `archive`, covers `packages/archive/**`. Its runbook is
[`packages/archive/verify/system.md`](packages/archive/verify/system.md). It is a draft: it has no
driver yet, so verify the archive as you do today.
