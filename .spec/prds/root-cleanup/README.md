# PRD — Root Directory Cleanup & Organization (post-monorepo-structure)

**Created** 2026-08-29 (post-cutover session, after handoff `handoff-20260829-2231` work completed)
**Status** Approved for execution as a goal
**Scope** Repo root `/Users/justinrich/Projects/holocron` only — tracked-file relocation/deletion, dead-state removal, untracked disk reclaim. No feature work.

---

## 1. Objective

The monorepo move landed all product code under `packages/`, but the repo root accumulated 27
orphan screenshots, misnamed files, dead harness state, legacy pre-move directories, and ~23 GB
of untracked leftovers. Clean and organize the root so that it contains **only**: workspace
configs, repo docs, cross-cutting `tests/`+`scripts/`+`docs/`+`bin/`+`patches/`+`skills/`,
`.spec/`+`.handoff/`, `e2e-artifacts/` (new evidence home), and accepted hidden runtime dirs.

## 2. Verified inventory (2026-08-29, prime checkout @ `43911d0e`)

### 2.1 Tracked junk / misplaced files at root

| Item | What it is | Evidence |
|---|---|---|
| 27 × `*.png` | Maestro/e2e evidence screenshots (S-REACTIVE-*, s24-*, sprint-26, whats-new, articles, reference-chat-reply). Names match `takeScreenshot:` labels in `.maestro/**` and `.e2e/maestro/reference-flow.yaml` — flows write via maestro's own output dir; these root copies are evidence from past runs | `ls *.png` = 27; `.maestro/reactive/token-streaming.yml:192` |
| `false` (5 KB) | A real markdown doc ("# Fulcrum unblock plan") saved under a garbage filename by a redirect accident. Content is NOT duplicated anywhere in `.spec/` | `rg -l "Fulcrum unblock plan"` → only `false` |
| `test-audit.txt`, `test-audit-categorization.md` | Old test-audit artifacts; `test-audit.txt` references dead paths (`./components/...`) | head of files |
| `go-no-go-report.json` | Generated report (2026-08-05, git_sha a688bb17) written to CWD by `holo cutover:go-no-go` default (`resolve(cwd, 'go-no-go-report.json')` — `packages/platform/src/cutover/go-no-go.ts:223`). Recurrence vector | file head |
| `deno.lock` | Supabase/Convex-era lockfile; no `supabase/` dir exists, no deno usage in scripts | `git log --follow` → US-062 era |
| `exportOptions.plist` | iOS IPA export options, referenced only by `scripts/prebuild-ios-release.sh` | `git grep exportOptions` |
| `agents.config.json` | **Dead nanocoder provider config containing a LIVE Z.ai API key in plaintext** (tracked!) | `cat agents.config.json` |

### 2.2 Tracked legacy directories

| Dir | Files | Status |
|---|---|---|
| `src/` | 5 | Explicit grep-oracle **stubs** ("Do not run this file as a test") from pipes-4; not collected by any vitest lane (`vitest.workspace.ts` lanes match `tests/**` + `packages/**` only) |
| `stories/` | 4 | LIVE — Storybook token stories, wired via `packages/mobile/.rnstorybook/main.ts`, but physically at root instead of in `packages/mobile/` |
| `types/voice-deps.d.ts` | 1 | Ambient type shim for RN voice deps, covered by root tsconfig `**/*.ts` include; belongs in `packages/mobile/` |
| `.validate-payloads/` | 14 | REDHAT-FIX/S-REACTIVE JSON payloads; **zero references** anywhere in tracked code |
| `.codex-swarm/` | 1 | Dead harness task state (S-REWRITE-06 revisions) |
| `.nanocoder/` | 1 | Dead harness task state |
| `skill-plan-output/` | 2 | Skill planning docs for `skills/holocron-bug-report` |
| `.pi/tasks/tasks-*.json` | 10 | pi runtime task state tracked before `.pi/` was gitignored |
| `.claude/settings.json.new` | 1 | Staged-settings leftover |
| `.claude/worktrees/agent-*` | 2 | 0-byte marker files |
| `.claude/evidence/os-*.txt` | 9 | Old observability sprint evidence |
| `.pi-subagents/artifacts/**` | 116 | 8.2 MB of subagent transcripts/input/output committed to git |
| `design/` | 2 (+ untracked) | Web-client design notes (`interaction-notes.md`, `manifest.yaml` + new untracked `manifest.json`); belongs under the web-client PRD area |
| `data/holocron-bug-reports.jsonl` | 1 | Platform eval input data, referenced by `packages/platform/src/evals/{index,deterministic-scorers,ci-gate}.ts`, `holo.ts`, `skills/holocron-bug-report/SKILL.md` |
| `examples/` | 1 | `whats-new-report-2026-04-10.md` — verify refs (evals/skills) |

### 2.3 Untracked disk hogs (prime checkout)

| Path | Size | Nature |
|---|---|---|
| `.claude/worktrees/` | 19 GB | 11 improvement worktrees w/ full node_modules (migration WT alone = 10 GB) |
| `.rogueone/` | 1.6 GB | rogueone runtime (runs/worktrees already gitignored; `agents.ts` tracked) |
| `ios/` | 1.6 GB | Pre-move Expo prebuild output (gitignored `/ios`); `packages/mobile/ios` does NOT exist; regenerable via prebuild |
| `holocron-mcp/` | 297 MB | Old MCP build tree (dist + node_modules, zero tracked files) |
| `services/` | 281 MB | Pre-move platform leftover (node_modules + `config/secrets.yaml`). Secrets already copied to canonical `packages/platform/config/secrets.yaml` (SHA-256 verified identical, 2026-08-29) |
| `.expo/`, `.pytest_cache/`, `.DS_Store` | small | Stale pre-move/caches |
| `.env.local` | 257 B | Convex-only names (`CONVEX_DEPLOYMENT`, `EXPO_PUBLIC_CONVEX_URL`, `EXPO_PUBLIC_CONVEX_SITE_URL`); Convex decommissioned 2026-08-28 |
| 67 git worktrees | — | Full `git worktree list` count; many merged |

### 2.4 Broken wiring found during audit

1. `scripts/prebuild-ios-release.sh` runs `expo prebuild --clean` + `cd ios` **from repo root** —
   broken since the move (no root `app.json`/`app.config.cjs`; Expo lives in `packages/mobile/`).
   `pnpm build:ios:standalone` is currently broken.
2. `go-no-go.ts` default report path = CWD → re-pollutes root whenever run from root.

## 3. Target root state

```
holocron/
├── packages/{mobile,platform,mcp,docs-reader,web}
├── tests/  scripts/  docs/  bin/  patches/  skills/
├── .spec/  .handoff/  .github/  .vscode/
├── e2e-artifacts/            ← ALL screenshot/e2e evidence (new maestro/ subdir)
├── standard configs: package.json, pnpm-workspace.yaml, pnpm-lock.yaml,
│   tsconfig.json, vitest.{config,workspace,setup}.ts, vitest-env.d.ts,
│   biome.json, lefthook.yml, .env.example, .npmrc, .dockerignore, .gitignore
├── README.md, AGENTS.md, CLAUDE.md, CONTRIBUTING.md, CODE_OF_CONDUCT.md, LICENSE
├── rogueone.config.ts        (tracked rogueone governance — keep)
└── hidden ignored runtime state (.expo under packages/, .firecrawl/, .kb-*/, .pi/, …)
```

## 4. Guardrails (NON-NEGOTIABLE)

1. **Never** `git push` / `git pull` / rebase onto origin (main is ahead 88 / behind 23; operator owns sync).
2. **Never** `--no-verify`. If hooks fail, fix or stop — never bypass.
3. **Never** create feature branches on the primary checkout. All work happens on `main` in
   small conventional commits (this is cleanup, not feature work; each phase = ≥1 commit).
4. **Concurrent session**: a web-client session is actively building `packages/web/`
   (dirty `packages/web/**`, `package.json`, `pnpm-lock.yaml`). **Do not touch those paths.**
   Phase ordering below avoids them entirely. Before each commit, `git status` — if unrelated
   WIP appears in the diff, stage ONLY your files (`git add <explicit paths>`), never `-A`.
5. **Secrets**: never print values, never commit them. Deleting a tracked file containing a
   secret is required; rotating it is an operator action.
6. **Do not modify**: `.tmp/` tracked gate evidence (referenced by task verify greps),
   `.spec/` historical content (only ADD to it), `.maestro/`+`.e2e/` flow definitions,
   `.handoff/`, `bin/`, `patches/`, running services (platform :4111 stays up — verify with
   `curl -fsS http://127.0.0.1:4111/health` at the end; expect `status: degraded` with only
   `observability` failing — that is the known baseline).
7. `git stash pop` of `stash@{0}` is FORBIDDEN (pre-existing overlap risk; operator owns it).
8. Network continuity rule (AGENTS.md): no network disruption techniques. File ops only.

## 5. Phases

### Phase 1 — SECURITY FIRST 🔴

**P1.1 Purge the committed API key**
```bash
# Confirm it's still the dead nanocoder config (nothing references it except an old brainstorm doc)
rg -ln "agents.config.json" --glob '!node_modules'   # expect: docs/plans/2026-07-13-holocron-mcp6-rewrite-brainstorm.md only
git rm agents.config.json
```
Commit: `fix(security): remove committed nanocoder provider config containing live API key`

**P1.2 OPERATOR ACTION (report, do not block on it): rotate the Z.ai key**
The key sits in git history (private repo — rotation is the remediation; history rewrite is
NOT in scope). Surface this in the final report; the goal is done when the file is gone.

**P1.3 Quick secret sweep of tracked files**
```bash
git grep -nE "(sk-[A-Za-z0-9]{20,}|apiKey\"?\s*[:=]\s*\"[A-Za-z0-9_-]{20,})" -- ':!pnpm-lock.yaml' ':!*.png' | head -40
```
Anything key-shaped in a non-ignored tracked file → same treatment as P1.1 (report + git rm
if it's clearly a credential in a dead file; if it looks load-bearing, STOP and report).

### Phase 2 — Root tracked-file purge & relocation

**P2.1 Screenshots → evidence home**
```bash
mkdir -p e2e-artifacts/maestro
git mv articles-list-loads.png articles-share-url-mastra.png reference-chat-reply.png \
       S-REACTIVE-*.png S-REWRITE-*.png s24-*.png sprint-26-upload-lifecycle.png \
       whats-new-loads-seeded.png e2e-artifacts/maestro/
```
Note: `.spec/**` gate logs reference these PNG *names* as log text, not resolvable paths —
safe. (`e2e-artifacts/` already tracks 4 PNGs; this is the existing convention, extended.)

**P2.2 Misnamed doc**
```bash
git mv false .spec/prds/fulcrum/unblock-plan.md
```

**P2.3 Audit artifacts → evidence**
```bash
mkdir -p .spec/evidence/tool-audit-legacy
git mv test-audit.txt test-audit-categorization.md go-no-go-report.json .spec/evidence/tool-audit-legacy/
```

**P2.4 Orphaned lockfile**
```bash
git rm deno.lock    # supabase-era orphan; no deno usage, no supabase/ dir
```

**P2.5 iOS export options + FIX THE BROKEN PREBUILD SCRIPT**
```bash
git mv exportOptions.plist packages/mobile/exportOptions.plist
```
Edit `scripts/prebuild-ios-release.sh`: run prebuild inside `packages/mobile` (e.g.
`cd packages/mobile && expo prebuild --clean`), and update `ios/...` output paths to
`packages/mobile/ios/...` (IPA output line + `cd ios`). Verify with a read-through — do NOT
run a full iOS build (slow); correctness check is the script's path logic only.

**P2.6 Optional recurrence fix (small, safe)**: `packages/platform/src/cutover/go-no-go.ts:223`
default output `resolve(cwd, ...)` → `resolve(cwd, '.tmp/go-no-go-report.json')` OR leave and
document. Prefer the `.tmp` default; update the doc comment at its usage example accordingly.
Skip if any test asserts the old default (check `packages/platform/tests/integration/sprint29-go-no-go.test.ts` first — it uses explicit EVIDENCE_DIR paths, so it should be unaffected).

Commit(s): `chore(root): relocate e2e screenshots to e2e-artifacts/maestro`, etc. — one logical
commit per group is fine.

**Gate**: `pnpm typecheck && pnpm test:unit && pnpm lint` all green.

### Phase 3 — Legacy tracked directories

Execute top-to-bottom; each numbered item: do the grep, then the move/rm, then continue.

**P3.1 `src/` stubs** — `rg -l "src/__tests__/integration/red-" .spec scripts tests` → if hits
are only historical logs/evidence (no live script or task pending), `git rm -r src/`.

**P3.2 `stories/` → mobile**
```bash
git mv stories packages/mobile/stories
```
Update `packages/mobile/.rnstorybook/main.ts` stories glob (`../stories` → `./stories` or
equivalent relative fix). Verify: storybook lane still collects
(`pnpm --filter @holocron/mobile exec -- vitest --project storybook --run` if that project
exists; otherwise `pnpm test:unit` + a storybook config dry check).

**P3.3 `types/voice-deps.d.ts` → mobile**
```bash
mkdir -p packages/mobile/types && git mv types/voice-deps.d.ts packages/mobile/types/
rmdir types
```
Gate: `pnpm typecheck` (root tsconfig `**/*.ts` still includes it; if typecheck regresses,
revert the move and leave at root — report it).

**P3.4 `.validate-payloads/`** — re-grep refs (`rg -ln "validate-payloads" --glob '!node_modules'
--glob '!.validate-payloads/*'`); if still zero → `git rm -r .validate-payloads/`.

**P3.5 Dead harness state** — `git rm -r .codex-swarm/ .nanocoder/`.

**P3.6 `skill-plan-output/`**
```bash
mkdir -p skills/holocron-bug-report/docs
git mv skill-plan-output/plans/plan-holocron-bug-report.md skills/holocron-bug-report/docs/
git mv skill-plan-output/plans/plan-holocron-bug-report-session-context.md skills/holocron-bug-report/docs/
git rm -r skill-plan-output/   # remove now-empty dir scaffolding if any remains
```

**P3.7 pi runtime state** — `git rm --cached .pi/tasks/tasks-*.json` (leave on disk; already
ignored going forward). Keep `.pi/agents/*`, `task-orchestrator.yaml`, `taskplane*.json` tracked.

**P3.8 `.claude` misc**
```bash
git rm .claude/settings.json.new
git rm .claude/worktrees/agent-a306e75a .claude/worktrees/agent-ad8bebcf   # 0-byte markers
mkdir -p .spec/evidence/claude-os && git mv .claude/evidence/*.txt .spec/evidence/claude-os/
```

**P3.9 `.pi-subagents/` transcripts (8.2 MB, 116 files)** — default action: untrack, keep history:
```bash
git rm -r --cached .pi-subagents
printf '\n# pi subagent session artifacts (runtime; retrievable from git history)\n.pi-subagents/\n' >> .gitignore
```
They remain on disk and in git history; historical task citations still resolve by SHA.
OPERATOR alternative: full `git rm -r` (delete from disk too). Default = untrack only.

**P3.10 `design/` → web-client PRD area** — ⚠️ coordinate: if the web-client session is still
active on `packages/web`, defer this item to the very end or skip with a note. Otherwise:
```bash
git mv design/interaction-notes.md design/manifest.yaml .spec/prds/web-client/designs/
# plus reconcile the untracked design/manifest.json + .spec/prds/web-client/design/ dir
# (operator's in-flight design work — if unclear, leave everything and report)
rg -n "design/manifest|design/interaction" docs/ .spec/prds/web-client/ # update any refs
```

**P3.11 `data/` + `examples/` (platform-owned inputs)**
```bash
rg -ln "holocron-bug-reports.jsonl|whats-new-report-2026-04-10" --glob '!node_modules'   # precise ref list
mkdir -p packages/platform/data
git mv data/holocron-bug-reports.jsonl packages/platform/data/
```
Update every referencing file (`packages/platform/src/evals/*.ts`, `holo.ts` path resolution,
`skills/holocron-bug-report/SKILL.md` docs) to the new path. `examples/`: if referenced as
eval input → move beside the data; if only doc-sample → `git mv examples/whats-new-report-2026-04-10.md docs/examples/`. Run the evals' unit tests after (`pnpm test:unit` covers them).

**P3.12 tsconfig stale excludes** — remove `supabase/**/*`, `convex/creators/**/*`,
`convex/subscriptions/links.ts`, `holocron-mcp.backup/**/*`, `holocron-general-mcp.old/**/*`
from root `tsconfig.json` exclude (all those paths are gone). Gate: `pnpm typecheck`.

**Gate**: `pnpm typecheck && pnpm test:unit && pnpm lint` green; `git status` shows only
intended changes.

### Phase 4 — Untracked disk reclaim (~23 GB expected)

**P4.1 Leftover trees** (all untracked/ignored; secrets already duplicated+verified at the
canonical path on 2026-08-29 — hash comparison recorded in session):
```bash
rm -rf services/          # 281 MB — contains a SECRETS COPY; deletion is the safe direction
rm -rf holocron-mcp/      # 297 MB — zero tracked files
rm -rf ios/               # 1.6 GB — regenerable via packages/mobile prebuild (P2.5 fixed wiring)
rm -rf .expo .pytest_cache .DS_Store    # root-level stale state only
rm .env.local             # Convex-only names; Convex decommissioned 2026-08-28
```
⚠️ `ios/`: if unsure, `tar` it to `/tmp` first. Default = delete (gitignored, generated).

**P4.2 Worktree pruning** (67 worktrees total; `.claude/worktrees/` = 19 GB)
For each non-prime worktree in `git worktree list`:
```bash
# CLEAN if: porcelain empty AND no unique commits vs main
git -C <wt> status --porcelain=v1 | wc -l          # must be 0
git rev-list --count main..<wt-branch>              # must be 0 (all merged)
git worktree remove <wt-path>                       # then optionally: git branch -d <branch>
```
- Never remove the prime checkout. Never `--force` unless porcelain is dirty ONLY with
  gitignored runtime state (node_modules/.expo) — inspect first.
- **OPERATOR CONFIRM** before removing the 10 GB migration WT
  (`.claude/worktrees/imp-migrate-repo-monorepo-structure-...` @ a3468207 — branch IS merged;
  prior handoff said don't force-remove *during that sprint*; that sprint is complete).
- Report the keep-list (unmerged worktrees) — do not touch them.

**P4.3 `.rogueone/`** — leave runs/worktrees in place (live orchestrator state, gitignored);
note size in report. Optional operator follow-up via rogueone's own ops.

**Gate**: `df -h .` before/after; `git worktree list | wc -l` reported; repo still
`git status`-clean.

### Phase 5 — Final verification & report

```bash
pnpm typecheck && pnpm test:unit && pnpm lint
curl -fsS http://127.0.0.1:4111/health | head -c 200    # platform unaffected; degraded/observability-only = OK
ls -la /Users/justinrich/Projects/holocron               # compare against §2 inventory
git log --oneline -15                                    # conventional commits, one per logical group
git status --porcelain=v1                                # only pre-existing unrelated WIP remains
```

Optional doc touch-up (skip if it risks conflicts): add one line to `AGENTS.md` package map —
"`e2e-artifacts/` — e2e/screenshot evidence home (maestro/ subdir)".

Final report must include: reclaimed disk, files moved/deleted/untracked, the kept-worktree
list, the API-key rotation reminder, anything deferred (P3.10 coordination, `.tmp/` evidence
left in place, root `package.json` dependency rebalancing).

## 6. Definition of Done

- [ ] `agents.config.json` gone from tracking; rotation flagged to operator
- [ ] Zero `*.png`, `false`, `test-audit*`, `go-no-go-report.json`, `deno.lock`,
      `exportOptions.plist` at repo root
- [ ] `src/`, `.validate-payloads/`, `.codex-swarm/`, `.nanocoder/`, `skill-plan-output/`,
      root `types/`, root `stories/` gone from root (moved or deleted per above)
- [ ] `.pi-subagents/` untracked; `.gitignore` updated
- [ ] `services/`, `holocron-mcp/`, root `ios/`, `.expo/`, `.pytest_cache/`, `.env.local` deleted
- [ ] Merged worktrees removed (keep-list reported; migration WT removal operator-confirmed)
- [ ] `scripts/prebuild-ios-release.sh` targets `packages/mobile`
- [ ] `pnpm typecheck && pnpm test:unit && pnpm lint` green
- [ ] Platform `:4111` healthy (baseline: degraded/observability-only)
- [ ] Every phase committed with conventional messages; no `--no-verify`; nothing pushed

## 7. Out of scope (explicit)

- Root `package.json` dependency rebalancing (40+ runtime deps on an "orchestrator-only"
  root) — separate follow-up; needs install/CI strategy.
- Git history rewrite for the leaked key (rotation suffices; private repo).
- `docs/` content reorganization; `.spec/` historical churn; `.tmp/` tracked evidence.
- `tests/integration` `services/platform` path debt (92 files — separate tracked task).
- Sprint-tracker close for PKG-05; `stash@{0}` disposition (operator owns both).
- Push/pull/rebase against origin.

## 8. Hazards & traps (from the audit)

- Maestro `takeScreenshot:` labels produce files named exactly like the root PNGs — if a flow
  is ever run with output-dir = repo root, root repollutes. The wrapper scripts
  (`scripts/e2e/run-maestro-*.sh`) already write to `$artifact_dir`; don't "fix" the flows.
- `.spec/**` logs cite PNG filenames as text — do NOT chase those as path references.
- `test-audit.txt` cites `./components/...` paths that died with the move — it's a fossil.
- Concurrent web-client session owns `packages/web/**` + root `package.json`/`pnpm-lock.yaml`
  right now. Stage explicitly; never `git add -A`; never `git add services/`.
- Pre-commit hooks gate every commit on full `tsc` + full `vitest` — with a concurrently
  mutating tree a hook may fail on THEIR WIP, not yours. If that happens: verify the failure
  is in their files (git stash is NOT allowed for cross-cutting state — instead stage only
  your files and retry once; if it still fails on their WIP, stop that phase's commit and
  report; resume after their session lands). NEVER bypass.
