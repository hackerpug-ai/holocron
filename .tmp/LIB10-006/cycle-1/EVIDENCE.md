# LIB10-006 cycle-1 evidence (2026-09-17/18)

Worktree: .kb-run-sprint/worktrees/sprint-10-filter-chips-cut-the-archive-down-to-the-row-he-wants/LIB10-006
Base: cfd2b1703 (fast-forwarded to main) · Checkpoint: 9030d050 (lane code) · This commit: final spec + evidence

## RED (per-AC + gate seal)

| AC | Evidence | Result |
|---|---|---|
| AC-2 case 1 (default world, 19 docs) | `red/ac2-default-world-run_cmd.log` | exit 1; `1 failed`; failure names `E2E_SEED_MODE=search`, `holocron_test_s10_gate`, observed `19` vs required `200`, before any chip press |
| AC-4 case 1 (gate RED, pre-sprint product) | locked `red.log` + `red/red-seal-run_flow-console.log` (first seal) | run_flow `--expect red` exit 0, `1/1 flows RED`; `@@GATE-EXIT=1@@`; named failure: `locator.click` waiting for `getByRole('group', { name: 'Category', exact: true }).getByRole('button', { name: 'deep-research', exact: true })`; NO boot/connection/world-check error |

RED surface: the orchestrator-declared `/tmp/s10-red-overlay` was never provisioned. The seal ran against the
orchestrator-provisioned `/tmp/s09-red-overlay` @ f8a37ffc0 (sprint-09 start; the same pre-sprint /library: no chip
groups, no no-query count — `library-result-count` and `aria-label="Category"` both absent, verified by curl before
the run). Its stack was booted `E2E_SEED_MODE=search … --hold --no-seed` over the already-seeded holocron_test_s10_gate
facet world per the fixture recipe, stopped after the seal, and the checkout left in place for the orchestrator.
World check PASSED on the red run (DB carried the 200-doc facet world), so the failure is the named chip locator.

## GREEN

| Gate | Evidence | Result |
|---|---|---|
| World re-hold (gate steps 1-5) | `/tmp/s10-lib006-stack-search2.log`, psql proof in console | seed gate documents=200 document_assets=6; `104\|68\|35\|26\|174\|1`; `deep,quick,web\|archived,draft,published`; fleet lists `qwen3-embedding` |
| AC-2 case 2 (re-held world) | `green/ac2-case2-reheld-run_cmd.log` | exit 0, `1 passed` |
| GREEN run 1 (run_flow) | run_flow console (in handoff) | exit=0 artifact_fresh=True surface_ok=True coldboot_ok=True red_proof_ok=True → PASS |
| GREEN run 2 (run_flow) | `green/green-run-2-run_flow-console.log` | PASS, same four flags |
| Gate steps 24-28 greps | final artifact (5 pinned records) | `1` for each of the five `grep -cF` lines; artifact is valid JSON |
| AC-3 case 1 (default collection) | `green/ac3-default-list.log` | `No tests found.` + flow-id grep count 0 |
| AC-3 case 2 (gated collection) | `green/ac3-gated-list.log` | `Total: 1 test in 1 file`, exactly the flow id |
| Gate step 33 (sprint-09 regression) | `green/step33-hybrid-fragment-regression.log` | exit 0, `1 passed` |
| Gate step 34 (sprint-09 regression) | `green/step34-exact-phrase-regression.log` | exit 0, `1 passed` |

## Checkers

- `e2e_surface_check.py --governed` (operator-shell-surface.json with the SPRINT-10 amendment): exit 0 (`checks/surface-final.json`)
- `coldboot_check.py --governed` (coldboot.json, unedited): exit 0 (`checks/coldboot-final.json`)
- `pnpm --filter @holocron/web run typecheck` (tsgo): clean
- `biome check` on spec + library-world + playwright.config.ts: clean

## Deviations (declared, never silent)

1. RED overlay: `/tmp/s10-red-overlay` (sprint-10 start SHA) was not provisioned by the orchestrator; the seal used the
   orchestrator's existing `/tmp/s09-red-overlay` @ f8a37ffc0. Materially identical for the named failure: both trees
   predate LIB10-001/PLAT10-001/LIB10-005, so /library has no Category group, no Research type group, and no no-query
   count. The red.log's cmd_sha binds the LOCKED run_cmd; head records this worktree's checkpoint commit.
2. The first red seal (kept at `red/red-seal-run_flow-console.log`) rode the 600s test timeout before the same named
   failure; the click timeout was pinned to 15s and the RED re-sealed with the final spec bytes.
3. The overlay stack's stop printed `exit 1 — owned service hono-origin died while holding` (SIGINT to the process
   group raced the origin); all owned services were cleaned, ports freed, checkout intact.
