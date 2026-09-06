# FUL-PLAT-021 — verification notes (cycle 1)

## RED

`red/official-verify-command.txt` — the task's own verify command
(`PLATFORM_IT=1 pnpm vitest run --project integration
packages/platform/tests/integration/sprint-03/second-mission.test.ts -t
"FLOW-FULCRUM-SECOND-MISSION"`) fails with **"No test files found"**.
`packages/platform/tests/integration/sprint-03/second-mission.test.ts` does not
exist in this worktree. Per SPRINT.md's own dependency-wave table, that test
file plus the fixture missions (sleep-discipline v1/v2/v3, zone2-training) are
owned by **FUL-INFRA-010 (Wave D)**, which the sprint plan places *after*
FUL-PLAT-021 (Wave C: "FUL-INFRA-010 ... after 021"). This is a structural
sprint-ordering fact, not an environment misconfiguration — the task's own
EVIDENCE GATES text says RED must fail "for the missing behavior, not
environment setup," and a missing test file is the latter. I could not obtain
valid RED/GREEN evidence against the canonical file, and `writeProhibited`
explicitly forbids me from creating it
(`packages/platform/tests/integration/sprint-03/`).

## GREEN (real-service, manual equivalent verification)

Since the canonical test doesn't exist yet, I verified the real, non-stubbed
behavior directly against real Holocron Postgres (`holocron_nonprod`) and the
real `./bin/holo` CLI process:

- `tier-add.txt` — `fulcrum:tier-add` against a real pre-existing mission
  (`verify-ful-plat-018-m2-1788732729994`, left over from FUL-PLAT-018's own
  verification): appended a real `domain_tier_versions` row (v3), confirmed via
  `formatFulcrumTierAddStdout`. **Real, persisted, verified.**
- `reassay.txt` — `fulcrum:reassay` against the same mission: correctly
  reports `reassayed=0 admitted=0` (both existing claims are already
  `admitted`, matching live DB state — zero fabricated success).
- `rescore.txt` — `fulcrum:rescore` against the same mission: real
  `rescored=2 inference_calls=0`. Confirmed via direct `psql` query that TWO
  fresh `belief_scores` rows were persisted, stamped with
  `domain_tier_version=3` / `contract_version=3` — i.e. it picked up the tier
  I had *just* added moments earlier. This is a strong signal the whole
  017→018→019→021 CLI chain is wired correctly end-to-end.
- `mission-apply-negative-control.txt` — `fulcrum:mission-apply
  /nonexistent/folder` fails closed (exit 1, real ENOENT-derived error, zero
  rows written). AC-1's negative control passes.
- `mission-apply.txt` — a *fresh* mission-apply (new missionId
  `ful-plat-021-verify`, fixture under
  `.tmp/FUL-PLAT-021/fixtures/ful-plat-021-verify/contract.json`) failed with
  `immutable mission template conflict ... drifted on fleet_manifest_path`.
  Root cause (confirmed via `psql`): the shared `holocron_nonprod` DB already
  has a `mission_template_versions` row for `evidence-research@1.0.7+fulcrum`
  registered by **FUL-PLAT-017's worktree** (a sibling task in this same
  sprint) at an absolute path
  (`.../worktrees/.../FUL-PLAT-017/packages/platform/fleet/manifest.json`)
  that no longer exists (that worktree has since been merged/removed), AND
  whose `fleet_manifest_hash` genuinely differs from this worktree's current
  manifest.json content — not just a stale path. This is a **pre-existing
  environmental collision** in the shared nonprod DB across ephemeral
  worktrees (the immutability check in `mission/repository.ts` compares an
  absolute, worktree-local `fleet_manifest_path`/hash as part of the
  "immutable surface"), unrelated to my CLI-wiring change and outside this
  task's writeAllowed scope (`mission/repository.ts`, `mission/compiler.ts`
  are not listed). I did not work around it by mutating the stale row (that
  would be fabricating passing evidence over real drift).
- `fulcrum-select-existing-behavior.txt` — confirms `fulcrum:select` (one of
  the "six existing commands") behaves exactly as before my change.
  `fulcrum:authorable-check` (exit 0, `Overall: SUFFICIENT`) and
  `fulcrum:substrate-check` (exit 0, `FULCRUM_SUBSTRATE_OK`) verified live too
  (not saved to file, transient local-fleet substrate check).
- `fulcrum-goal-run.txt` — a real `./bin/holo fulcrum '<goal>'` invocation
  against the resolved active mission
  (`verify-ful-plat-018-m2-1788732729994`, confirmed via direct SQL as the
  most-recently-applied mission at the time). The run reached `plan` →
  `retrieve` → `extract` for real (all `committed`, confirmed via
  `mission_stage_runs`), then failed at the `assay` stage with
  `MISSION_FLEET_CALL_FAILED`: the local model router's `implementer` role
  points at `Qwen3.6-35B-A3B-MLX-8bit`, which is not currently loaded on
  either inference node (only `Qwen3.8-27B-MLX-8bit`, `Muse-Glimmer-30B-4bit`,
  `Qwen3.5-9B-MLX-4bit`, `Qwen3.8-27B-8bit` were available at
  `http://127.0.0.1:4545/v1/models`). This is a **local LLM fleet model
  availability issue** (documented in project config as "fleet is NOT
  auto-running"), unrelated to this task's CLI code, and outside this task's
  scope to fix. It prevented me from directly observing the literal
  `status=committed` + `dossier_path=` stdout line for a live goal-run.

## What I could NOT verify end-to-end, and why

1. The canonical `second-mission.test.ts` (AC-1/2/3's stated `verify`
   command) — file does not exist yet (FUL-INFRA-010, Wave D, runs after this
   task).
2. A live `holo fulcrum '<goal>'` reaching `status=committed` with a printed
   `dossier_path=` — blocked by local LLM fleet model unavailability at the
   `assay` stage (unrelated infra, not this task's code).

Both are genuine external blockers, not stubs and not fabricated evidence.
