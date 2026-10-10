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

## 2. Local toolchain availability (read-only, verified)

| Tool | Version | Notes |
|---|---|---|
| `corepack` | 0.34.6 | at `/Users/justinrich/.nvm/versions/node/v24.14.0/bin/corepack` |
| `pnpm` | 9.15.4 | at `/Users/justinrich/Library/Application Support/dsh-desktop/harness/.desktop-bin/pnpm` |
| `node` | v24.17.0 | — |
| `corepack pnpm@9.15.4 --version` | 9.15.4 | resolves correctly (exit 0) |

## 3. SSH alias resolution (read-only, verified)

| Alias | HostName | User | IdentityFile |
|---|---|---|---|
| `holocron` | `holocron.tail011a51.ts.net` | `holocron` | `~/.ssh/id_ed25519` |
| `inference1` | `100.102.3.85` | `inference1` | `~/.ssh/id_ed25519` |

`~/.ssh/config` exists. `~/.ssh/known_hosts` contains 11 matching entries. **No connection made; no secrets read.**

## 4. Service URLs (contract requirements, not live verified)

Worker `http://127.0.0.1:8788`, origin `http://127.0.0.1:14112`, PG `127.0.0.1:55414`, fleet `http://127.0.0.1:4545`, production `https://docs.holocrnlib.com`, production DB `holocron-production-postgres-1` (via `ssh holocron`). **Labelled contract requirements from SPRINT.md; live availability not verified in this investigation.**

## 5. taskIds parity (check and land select same entries)

Every verification entry with `taskIds` lists the **same task IDs** for check and land. There is **no "land-only" taskIds configuration mode**. The prior "land-only" proposal for `s14v3-plat-002`/`s14v3-edge-002`/`s14v3-edge-001` is **invalid**.

## 6. B1 — The exact unresolved contract decision

### The contract's own words (TASK-DESIGN14-001.md, `PROOF_SEQUENCING` block)

> "the product renders this component only after BFF14-002 calls the helpers (wave B) and LIB14-001 passes the prop (wave C). **depends_on stays [] as approved; adding BFF14-002 would be a cycle, because it imports this module.** The code and the RED land in wave A. AC-2 and AC-4 can go GREEN after wave B, and AC-1, AC-3 and AC-5 after wave C. **Hold this task's GREEN run and review verdict until LIB14-001 merges.**"

### The contract also says

- `TDD_MODE: red_first` · `RED_GREEN_REQUIRED: yes`
- GREEN proof label: `"GREEN (only after LIB14-001 merges)"`
- Acceptance: `5 passed` after LIB14-001 merges

### The precise problem

The contract **already resolves** the dependency question ("depends_on stays [] as approved; adding BFF14-002 would be a cycle"). It prescribes a **proof sequencing** rule: land code+RED in wave A, defer GREEN until wave C (after LIB14-001 merges), and **hold the review verdict** until then.

But the land gate runs **at the task's own merge**, not at wave C. So at design-001's merge point:
- AC-1, AC-3, AC-5 (wave C) **cannot** be GREEN — LIB14-001 has not merged
- AC-2, AC-4 (wave B) **cannot** be GREEN — BFF14-002 has not merged
- The only GREEN proof the contract prescribes (`5 passed` after LIB14-001 merges) is **not available at merge time**

**The exact unresolved decision:** The contract says "hold the GREEN run and review verdict until LIB14-001 merges" but does **not** say what the **land gate** should do at design-001's merge. Three options:

| Option | What happens at design-001 merge | Preserves "failing proof prevents merge"? |
|---|---|---|
| **A. Integration unit** | Land design+BFF+LIB as one candidate; run the combined GREEN proof before merge | **Yes** |
| **B. Post-merge verification** | Land design with static checks only; run GREEN after LIB merges; the land gate passes without behavior proof | **No** — waives pre-merge behavior proof |
| **C. Revised contract** | Split GREEN into pre-merge static + post-integration behavioral; require post-integration before human gate ticks | **Partially** — pre-merge behavior proof waived, but post-integration is mandatory before gate |

The contract's `PROOF_SEQUENCING` block implies **Option B** (hold GREEN, land code+RED first), but the goal's rule "failing proof prevents merge" requires **Option A or C**.

**This is the one decision needed from the owner.** Options A and C are executable; Option B waives pre-merge behavior proof.

## 7. B5 — Environment/service/SSH facts (read-only)

**Required env names** (from SPRINT.md, contract requirements):

| Name | Purpose | Count |
|---|---|---|
| `DATABASE_URL` | Postgres connection | 35 |
| `PG18` | Postgres 18 binary path | 22 |
| `HOLO_DANGEROUS_ALLOW_PROD_DB` | Allow non-prod DB name | 11 |
| `E2E_ORIGIN_URL` | Device origin URL | 10 |
| `S14PG` | Private PG cluster dir | 9 |
| `E2E_BASE_URL` | Worker URL | 8 |
| `HOLO_KEY_WEB` | Web BFF key | 5 |
| `E2E_REVOCATION_GATED` | Lane gate flag | 5 |
| `HOLO_REVOCATION_LIVE` | Production opt-in | 3 |
| `HOLO_KEY_MCP` | MCP key | 3 |
| `CI` | CI flag (must be != true) | 3 |
| `PLATFORM_IT` | Integration test flag | 2 |
| `E2E_SHARE_AUDIT_GATED` | Sprint-13 lane gate | 2 |
| `E2E_SEED_MODE` | Seed mode | 2 |
| `E2E_ORIGIN_MODE` | External origin mode | 2 |
| `FLEET_URL` | Inference fleet URL | 1 |
| `E2E_ORIGIN_PID_FILE` | Origin PID file | 1 |
| `E2E_HOLO_KEY_WEB` | Journey web key | 1 |

**SSH identity (verified to resolve locally):** `holocron` → `holocron.tail011a51.ts.net`, `inference1` → `100.102.3.85`, both using `~/.ssh/id_ed25519`.

**Missing authorization/identity (ask only for these):**
1. BatchMode SSH authorization from the contributor environment for `holocron` and `inference1`
2. Confirmation that `HOLO_KEY_WEB`/`HOLO_KEY_MCP` are fixture-owned (not operator secrets)

## 8. B6 — AC → proof step mapping (complete, 61 ACs + 112 proof commands)

Each task's **actual ACs** and **secondary proofs** are assigned to concrete proof steps. The primary lane alone does not prove every AC.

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
| AC-1 | `playwright design14-001-revocation-statement.spec.ts` | — | **B1 decision needed** |
| AC-2 | same (toast) | module purity | **B1 decision needed** |
| AC-3 | same (repeat) | — | **B1 decision needed** |
| AC-4 | same (refusal toast) | governed surface policy | **B1 decision needed** |
| AC-5 | same (retry) | sprint 13 pip regression (gate step 12) | **B1 decision needed** |
| All | lint, typecheck, boundaries (web) | scope, world restored | check + land |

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

## 9. Canary ownership/deployment plan (respecting taskIds parity)

Since check and land select the same entries (no "land-only" mode):

1. **Exclusive canary lock:** File-based mutex at `.tmp/PLAT14-002/.canary-lock`. Acquired before any production call; released after `canaryEnd.isPublic === false` is confirmed.
2. **Explicit production opt-in:** `HOLO_REVOCATION_LIVE=1` and `HOLO_DEPLOY_LIVE=1` are **never set by verification entry commands**. They are inherited from the operator's environment. Without them, lanes refuse by name.
3. **Exactly one driver-owned land attempt:** The driver owns land, runs it once per non-voided settlement. The canary lock ensures no two land attempts overlap.
4. **Deployment sequencing:** `s14v3-edge-001`'s lane runs in both check and land. The check run is a dry-run (no `HOLO_DEPLOY_LIVE=1`); the land run performs the actual deploy. Enforced by the lane's first-statement guard.

## 10. Narrow reviewable next decision

**One decision (B1):** `s14v3-design-001`'s `PROOF_SEQUENCING` block says "hold the GREEN run and review verdict until LIB14-001 merges" but does not say what the **land gate** should do at design-001's merge. The goal's rule "failing proof prevents merge" is not satisfied by the contract's implied Option B (land code+RED first, verify GREEN later).

**Choose:**
- **Option A (integration unit):** Land design+BFF+LIB as one candidate; run the combined GREEN proof before merge. Preserves "failing proof prevents merge."
- **Option B (post-merge verification):** Land design with static checks only; run GREEN after LIB merges. **Waives pre-merge behavior proof.**
- **Option C (revised contract):** Split GREEN into pre-merge static + post-integration behavioral; require post-integration before human gate ticks. Partially preserves the rule.

**Also needed (B5):** BatchMode SSH authorization for `holocron`/`inference1`; fixture ownership of `HOLO_KEY_WEB`/`HOLO_KEY_MCP`.

**Also needed (B6):** Accept the AC→proof mapping above, or supply a revised one.

---

*Generated from read-only investigation. No system/config/holdout change. No diagnostic request. No task reset. No candidate edit. No mission resume. No connection to production.*
