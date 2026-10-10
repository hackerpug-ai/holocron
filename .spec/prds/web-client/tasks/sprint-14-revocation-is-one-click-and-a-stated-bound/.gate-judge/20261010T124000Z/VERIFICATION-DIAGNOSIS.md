# Sprint 14 — Precise Verification Diagnosis (corrected)

## 1. Verification account (corrected)

| Revision | `.ship-commander/config.ts` entries | Stage |
|---|---|---|
| `9854ee245` (pinned by retained r-5 intents d-17/d-21/d-22/d-25) | `unit` only | test |
| `38f1c88df` (Holocron main, current) | `typecheck`, `lint`, `boundaries`, `unit` | verify×3, test |

The six `"verification entry refs must be a nonempty array"` denials are **historical receipts** from the old shape (`9854ee245`). They do **not** prove the new config (`38f1c88df`) failed.

**Qualification on "fresh land will use 38f1c88df":** Existing dispatches (d-17/d-21/d-22/d-25) stay pinned to `9854ee245` and cannot be reconfigured. Only a **newly admitted and dispatched shape** receives the newer committed config (`38f1c88df`). No such dispatch has occurred yet.

Main-checkout checks (`pnpm typecheck`, `pnpm lint`, `pnpm fallow:boundaries` — all exit 0 at `38f1c88df`) do **not** prove fresh land preparation, because:
- The land stage runs in a **checkout** (worktree), not the main checkout
- The proposed `checkoutPreparation` command (`corepack pnpm@9.15.4 install --frozen-lockfile`) has never run in a fresh land checkout
- The proposed task-specific verification entries (`taskIds` field) have never been exercised

## 2. Retained clone configs

| Clone | HEAD | Config entries | Pinned revision |
|---|---|---|---|
| d-17 | `58ad81c1efbd1b95267bdd363e48b10a44ed0e21` | `unit` only (test) | `9854ee245` |
| d-21 | `3f42a9cf0b80ac941ada7841da8a90582d652f1d` | `unit` only (test) | `9854ee245` |
| d-22 | absent | — | — |
| d-25 | `9854ee2459f098ec4c6a7d37939d463c2eb9fa03` | `unit` only (test) | `9854ee245` |

All retained clones carry the **old config shape** (no verify entries). Fresh land will use `38f1c88df` only for a **newly admitted and dispatched** shape.

## 3. Local toolchain availability (read-only, verified)

| Tool | Version | Notes |
|---|---|---|
| `corepack` | 0.34.6 | at `/Users/justinrich/.nvm/versions/node/v24.14.0/bin/corepack` |
| `pnpm` | 9.15.4 | at `/Users/justinrich/Library/Application Support/dsh-desktop/harness/.desktop-bin/pnpm` |
| `node` | v24.17.0 | — |
| `corepack pnpm@9.15.4 --version` | 9.15.4 | resolves correctly (exit 0) |

**Conclusion:** Corepack and the pinned release `pnpm@9.15.4` are available locally. The proposed `checkoutPreparation` command (`corepack pnpm@9.15.4 install --frozen-lockfile`) is runnable in a fresh checkout. **Not yet verified:** whether `install --frozen-lockfile` succeeds in a fresh land checkout (no lockfile drift, no missing dependencies).

## 4. SSH alias resolution (read-only, verified)

| Alias | HostName | User | IdentityFile |
|---|---|---|---|
| `holocron` | `holocron.tail011a51.ts.net` | `holocron` | `~/.ssh/id_ed25519` |
| `inference1` | `100.102.3.85` | `inference1` | `~/.ssh/id_ed25519` |
| `inference1.lan` | `192.168.1.160` | `inference1` | `~/.ssh/id_ed25519` |

`~/.ssh/config` exists (1318 bytes, dated 2026-08-17). `~/.ssh/known_hosts` contains 11 entries matching `holocron` or `inference1`. **No connection was made; no secrets were read.**

**Conclusion:** SSH aliases resolve locally. **Missing authorization/identity:** confirmation that BatchMode SSH from the contributor environment is authorized for `holocron` and `inference1`, and that `HOLO_KEY_WEB`/`HOLO_KEY_MCP` are fixture-owned (not operator secrets).

## 5. Service URLs (contract requirements, not live verified)

From SPRINT.md gate steps (labelled **contract requirements** — live availability not verified):

| Service | URL/Port | Contract source |
|---|---|---|
| Worker | `http://127.0.0.1:8788` | SPRINT.md step 1 |
| Device origin | `http://127.0.0.1:14112` | SPRINT.md step 1 |
| Postgres cluster | `127.0.0.1:55414` | SPRINT.md step 2 |
| Inference fleet | `http://127.0.0.1:4545` | SPRINT.md step 3 |
| Production zone | `https://docs.holocrnlib.com` | SPRINT.md steps 35-42 |
| Production DB | `holocron-production-postgres-1` (via `ssh holocron`) | SPRINT.md step 39 |

**Not live verified** in this investigation. These are contract requirements from the sprint's gate steps.

## 6. taskIds parity (check and land select same entries)

From `holocron-config.proposed.ts`: every verification entry with `taskIds` lists the **same task IDs** for check and land. The `taskIds` field is read identically by `resolveStageChecks(taskId)` for both check and land paths. **There is no "land-only" taskIds configuration mode.** The prior "land-only" proposal for `s14v3-plat-002`/`s14v3-edge-002`/`s14v3-edge-001` is **invalid** — those tasks' entries will run in both check and land.

## 7. B6 — AC → proof step mapping (complete)

Each task's **actual ACs** and **secondary proofs** are mapped below. The primary lane alone does not prove every AC.

### s14v3-bff-001 (7 reqs: AC-1..5 + holdout-uc-share-03-2 + holdout-uc-share-03-4)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `bun test bff14-001-revocation-bound.test.mjs` (lane) | header-byte regression ×3, human wire check (gate step 11) | check + land |
| AC-2 | lane (permanence) | world restored | check + land |
| AC-3 | lane (repeat unshare, absent uuid) | — | check + land |
| AC-4 | lane (source checks: `public-cache-policy.ts`) | superseded lane (sprint 12) | check + land |
| AC-5 | lane (tools/list description) | — | check + land |
| holdout-2 | hidden check (evaluator: `holdout-uc-share-03-2`) | — | holdout stage |
| holdout-4 | hidden check (evaluator: `holdout-uc-share-03-4`) | — | holdout stage |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-design-001 (5 reqs: AC-1..5)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright design14-001-revocation-statement.spec.ts` | — | check + land |
| AC-2 | same (toast) | module purity | check + land |
| AC-3 | same (repeat) | — | check + land |
| AC-4 | same (refusal toast) | governed surface policy | check + land |
| AC-5 | same (retry) | sprint 13 pip regression (gate step 12) | check + land |
| All | lint, typecheck, boundaries (web) | scope, world restored | check + land |

**B1 unresolved contract decision:** The GREEN proof label says "only after LIB14-001 merges" but the declared dependencies are `[]`. The task contract cannot support either an executable pre-consumer proof (the row sentence exists only after LIB14-001 lands) or a pre-merge integration boundary (the combined candidate is not available until BFF+LIB merge). **The exact unresolved decision:** whether `s14v3-design-001`'s GREEN proof is a **pre-merge integration unit** (land design+BFF+LIB as one candidate and verify before merge) or a **post-merge verification** (land design first with static checks, verify GREEN after LIB merges). The former preserves "failing proof prevents merge"; the latter does not.

### s14v3-e2e-001 (5 reqs: AC-1..5)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright revocation-world.self-check.spec.ts` | default collection (gate step 9) | check + land |
| AC-2 | same (world reader) | governed surface policy, cold-boot policy | check + land |
| AC-3 | same (probe) | — | check + land |
| AC-4 | same (gate) | — | check + land |
| AC-5 | same (world reader refusal) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-plat-001 (7 reqs: AC-1..6 + holdout-uc-share-03-7)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `vitest permanent-revocation.test.ts` | evidence (gate step 6) | check + land |
| AC-2 | same | — | check + land |
| AC-3 | same | — | check + land |
| AC-4 | same | — | check + land |
| AC-5 | same | — | check + land |
| AC-6 | same (PLATFORM_IT guard) | device untouched, CI closed gate | check + land |
| holdout-7 | hidden check (evaluator: `holdout-uc-share-03-7`) | — | holdout stage |
| All | lint, typecheck, boundaries (root) | scope | check + land |

### s14v3-plat-002 (6 reqs: AC-1..6)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `bun test plat14-002-revocation-canary-live.test.mjs` (ungated) | gate step 38 | check + land |
| AC-2 | same (live) | gate step 39 | check + land |
| AC-3 | same (share/unshare) | gate step 42 (after EDGE14-002) | check + land |
| AC-4 | same (permanent revocation) | canary record committed | check + land |
| AC-5 | same (guards) | no key in evidence | check + land |
| AC-6 | same (opt-in/CI guard) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-bff-002 (5 reqs: AC-1..4 + holdout-uc-share-03-5)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright bff14-002-refused-unshare.spec.ts` | evidence (gate step 32) | check + land |
| AC-2 | same (refusal) | hook contract | check + land |
| AC-3 | same (retry) | sprint-13 row flow unmodified (gate step 12) | check + land |
| AC-4 | same (success) | sprint-13 invalidation lane unmodified (gate step 13) | check + land |
| holdout-5 | hidden check (evaluator: `holdout-uc-share-03-5`) | — | holdout stage |
| All | lint, typecheck, boundaries (web) | scope, world restored | check + land |

### s14v3-lib-001 (4 reqs: AC-1..4)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright revocation-world.self-check.spec.ts` | no client literal | check + land |
| AC-2 | same | sprint 13's pinned pip (gate step 12) | check + land |
| AC-3 | same | governed surface policy | check + land |
| AC-4 | same | governed cold-boot policy | check + land |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-e2e-002 (4 reqs: AC-1..4)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright one-action-revokes.spec.ts` (run_flow) | world restored (gate step 19) | check + land |
| AC-2 | same (records) | governed surface policy | check + land |
| AC-3 | same (polling) | governed cold-boot policy | check + land |
| AC-4 | same (arrange) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-e2e-003 (4 reqs: AC-1..4)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright saved-link-stays-withdrawn.spec.ts` (run_flow) | world restored (gate step 22) | check + land |
| AC-2 | same (records) | governed surface policy | check + land |
| AC-3 | same (re-share) | governed cold-boot policy | check + land |
| AC-4 | same (arrange) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-edge-001 (5 reqs: AC-1..5)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `bun test edge14-deploy-live.test.mjs` (rollback) | raw ungated lane | check + land |
| AC-2 | same (deploy) | — | check + land |
| AC-3 | same (withdrawn-bound) | — | check + land |
| AC-4 | same (secret surface) | — | check + land |
| AC-5 | same (ungated self-test) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope: nothing widened | check + land |

### s14v3-e2e-004 (5 reqs: AC-1..5)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `playwright j-audit-and-revoke.spec.ts` (run_flow) | world restored (gate step 29) | check + land |
| AC-2 | same (shared set) | governed surface policy | check + land |
| AC-3 | same (chips) | governed cold-boot policy | check + land |
| AC-4 | same (audit) | — | check + land |
| AC-5 | same (re-share) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope | check + land |

### s14v3-edge-002 (4 reqs: AC-1..4)

| AC | Primary proof | Secondary proofs | Where proven |
|---|---|---|---|
| AC-1 | `bun test edge14-002-real-zone-revocation-live.test.mjs` (ungated refusal) | evidence read-back | check + land |
| AC-2 | same (real-zone lane) | — | check + land |
| AC-3 | same (re-share) | — | check + land |
| AC-4 | same (canary end) | — | check + land |
| All | lint, typecheck, boundaries (web) | scope: write_allowed | check + land |

## 8. Canary ownership/deployment plan (respecting taskIds parity)

Since check and land select the same entries (no "land-only" mode), the canary ownership plan must work within that constraint:

1. **Exclusive canary lock:** `s14v3-plat-002` and `s14v3-edge-002` share one production canary. A **mutex** (file-based lock at `.tmp/PLAT14-002/.canary-lock`) ensures serial execution. The lock is acquired before any production call and released after `canaryEnd.isPublic === false` is confirmed.

2. **Explicit production opt-in:** `HOLO_REVOCATION_LIVE=1` and `HOLO_DEPLOY_LIVE=1` are **never set by the verification entry commands**. They are inherited from the operator's environment. Without them, the lanes refuse by name (AC-1 of both tasks).

3. **Exactly one driver-owned land attempt:** The driver owns land and runs it exactly once per non-voided settlement. The canary lock ensures no two land attempts overlap on the production canary. If a land attempt is voided (cancel/reset), the lock is released and the next attempt re-acquires it.

4. **Deployment sequencing:** `s14v3-edge-001` deploys the tree. Its lane requires the product tasks to be landed. Since check and land run the same entries, `s14v3-edge-001`'s lane runs in both check and land. The **check** run is a dry-run (no `HOLO_DEPLOY_LIVE=1`); the **land** run performs the actual deploy. This is enforced by the lane's first-statement guard: without `HOLO_DEPLOY_LIVE=1`, it refuses by name.

## 9. Narrow reviewable next decision

**The exact unresolved contract decision (B1):** `s14v3-design-001`'s GREEN proof label says "only after LIB14-001 merges" but the declared dependencies are `[]`. The task contract cannot support either:
- **Pre-consumer proof:** The row sentence exists only after LIB14-001 lands, so design's GREEN proof cannot run before LIB merges.
- **Pre-merge integration boundary:** The combined candidate (design+BFF+LIB) is not available until all three merge, so there is no single pre-merge boundary.

**Required decision:** Choose one of:
1. **Integration unit:** Land design+BFF+LIB as one candidate and verify the combined behavior before merge (preserves "failing proof prevents merge")
2. **Post-merge verification:** Land design first with static checks, verify GREEN after LIB merges (does NOT preserve "failing proof prevents merge" — waives pre-merge behavior proof)
3. **Revised contract:** Amend `TASK-DESIGN14-001.md` to split its GREEN proof into pre-merge static checks and a post-integration behavioral proof, with the post-integration proof required before the sprint's human gate ticks

**Other decisions:**
- **B5:** Confirm BatchMode SSH authorization for `holocron`/`inference1`, and fixture ownership of `HOLO_KEY_WEB`/`HOLO_KEY_MCP`
- **B6:** Accept the AC→proof mapping above, or supply a revised mapping

---

*Generated from read-only investigation. No system/config/holdout change. No diagnostic request. No task reset. No candidate edit. No mission resume. No connection to production.*
