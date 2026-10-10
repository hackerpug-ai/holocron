# Sprint 14 — Precise Verification Diagnosis

## 1. Verification account (corrected)

| Revision | `.ship-commander/config.ts` entries | Stage |
|---|---|---|
| `9854ee245` (pinned by retained r-5 intents d-17/d-21/d-22/d-25) | `unit` only | test |
| `38f1c88df` (Holocron main, current) | `typecheck`, `lint`, `boundaries`, `unit` | verify, verify, verify, test |

The six `verification entry refs must be a nonempty array` denials are **historical receipts** from the old shape (`9854ee245`). They do **not** prove the new config (`38f1c88df`) failed.

Main-checkout checks (`pnpm typecheck`, `pnpm lint`, `pnpm fallow:boundaries` — all exit 0 at `38f1c88df`) do **not** prove fresh land preparation, because:
- The land stage runs in a **checkout** (worktree), not the main checkout
- The proposed `checkoutPreparation` command (`corepack pnpm@9.15.4 install --frozen-lockfile`) has never run in a fresh land checkout
- The proposed task-specific verification entries (`taskIds` field) have never been exercised

## 2. Retained clone configs

| Clone | HEAD | Config entries | Config SHA-256 |
|---|---|---|---|
| d-17 | `58ad81c1efbd1b95267bdd363e48b10a44ed0e21` | `unit` only (test) | pinned to `9854ee245` |
| d-21 | `3f42a9cf0b80ac941ada7841da8a90582d652f1d` | `unit` only (test) | pinned to `9854ee245` |
| d-22 | absent | — | — |
| d-25 | `9854ee2459f098ec4c6a7d37939d463c2eb9fa03` | `unit` only (test) | pinned to `9854ee245` |

All retained clones carry the **old config shape** (no verify entries). Fresh land will use the new config (`38f1c88df`) but the `checkoutPreparation` and task-specific entries are unproven.

## 3. Proposed config candidate (holocron-config.proposed.ts)

From `ship-commander-ds/.spec/reviews/recovery-evidence-20261010T111333Z-sprint14/holocron-config.proposed.ts`:

**checkoutPreparation:** `corepack pnpm@9.15.4 install --frozen-lockfile && mkdir -p node_modules/.cache/ship-commander` (timeout 900000ms)

**Global verify entries** (all tasks):
- `typecheck`: `corepack pnpm@9.15.4 run typecheck`
- `lint`: `corepack pnpm@9.15.4 run lint`
- `boundaries`: `corepack pnpm@9.15.4 run fallow:boundaries`

**Task-scoped verify entries** (11 web-affecting tasks):
- `web-typecheck`: `corepack pnpm@9.15.4 --filter @holocron/web run typecheck`
- `web-lint`: `corepack pnpm@9.15.4 --filter @holocron/web run lint`
- `web-boundaries`: `corepack pnpm@9.15.4 --filter @holocron/web run fallow:boundaries`

**Global test entry:**
- `unit`: `corepack pnpm@9.15.4 exec vitest run --project unit --reporter=json --outputFile=...`

**Task-specific test entries** (12 tasks, each `stage: test`):
- `s14v3-*-proof`: the task's primary lane command (bun test or playwright)

**Schema support:** `checkoutPreparation` and `taskIds` fields are present in `src/host/config-schema.ts` (lines 98, 262-275). The proposed config passes `validateProjectConfig` shape validation (per the recovery review). Runtime acceptance is **unverified**.

## 4. Dependency preparation

- Root `packageManager`: `pnpm@9.15.4`
- Proposed `checkoutPreparation` uses `corepack pnpm@9.15.4 install --frozen-lockfile`
- **Unverified:** whether Corepack and the pinned release are available on the harness host
- **Unverified:** whether `install --frozen-lockfile` succeeds in a fresh land checkout
- **Unverified:** whether the `node_modules/.cache/ship-commander` directory is created correctly

## 5. Task-specific proof requirements

Each of the 12 tasks has a primary lane command. The 8 document-200 lanes require fixture environment (`E2E_BASE_URL`, `E2E_ORIGIN_URL`, `DATABASE_URL`, `PG18`, `HOLO_DANGEROUS_ALLOW_PROD_DB`). The 2 platform lanes require `PLATFORM_IT=1` or `HOLO_REVOCATION_LIVE=1`. The 2 edge lanes require `HOLO_DEPLOY_LIVE=1` or `HOLO_REVOCATION_LIVE=1`.

**B6 mapping (AC → proof step):**

| Task | ACs | Primary lane | Regression/secondary evidence | Where proven |
|---|---|---|---|---|
| s14v3-bff-001 | AC-1..5 + 2 holdouts | `bun test bff14-001-revocation-bound.test.mjs` | 5 pass / 0 fail; header equality; permanence | check + land |
| s14v3-design-001 | AC-1..5 | `playwright design14-001-revocation-statement.spec.ts` | row sentence, toast, refusal toast | check + land (post-LIB14-001) |
| s14v3-e2e-001 | AC-1..5 | `playwright revocation-world.self-check.spec.ts` | self-heal, probe, world reader | check + land |
| s14v3-plat-001 | AC-1..6 + 1 holdout | `vitest permanent-revocation.test.ts` | device boundary permanence | check + land |
| s14v3-plat-002 | AC-1..6 | `bun test plat14-002-revocation-canary-live.test.mjs` | production canary (6 pass / 0 fail) | land only (B3) |
| s14v3-bff-002 | AC-1..4 + 1 holdout | `playwright bff14-002-refused-unshare.spec.ts` | refusal toast, retry | check + land |
| s14v3-lib-001 | AC-1..4 | `playwright revocation-world.self-check.spec.ts` | row sentence in address slot | check + land |
| s14v3-e2e-002 | AC-1..4 | `playwright one-action-revokes.spec.ts` | core locked flow (5 records) | check + land |
| s14v3-e2e-003 | AC-1..4 | `playwright saved-link-stays-withdrawn.spec.ts` | AC-5 locked flow (5 records) | check + land |
| s14v3-edge-001 | AC-1..5 | `bun test edge14-deploy-live.test.mjs` | deploy + withdrawn-bound verifier | land only (B3) |
| s14v3-e2e-004 | AC-1..5 | `playwright j-audit-and-revoke.spec.ts` | journey (9 records) | check + land |
| s14v3-edge-002 | AC-1..4 | `bun test edge14-002-real-zone-revocation-live.test.mjs` | real-zone 60s bound | land only (B3) |

**Not covered by primary lanes (B6):** one-time header regressions, surface checks, cold-boot checks, negative controls, flow-evidence commands, independent database checks. These are listed in `holocron-proposal.json` under `proofCommandsFromContract` per task.

## 6. B5 — Required environment names and service/SSH facts

**Required env names** (from SPRINT.md gate steps):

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

**Service facts:**
- Local Postgres 18 cluster on port 55414 (`holocron_test_s14_gate`)
- Local Postgres 18 cluster on port 55414 (`holocron_test_s14_revoke` for PLAT14-001)
- Inference fleet on `http://127.0.0.1:4545`
- Worker on `http://127.0.0.1:8788`
- Device origin on `http://127.0.0.1:14112`

**SSH identity facts:**
- `ssh -o BatchMode=yes holocron` (production canary, database reads)
- `ssh holocron` (real-zone vantage)
- `ssh inference1` (real-zone vantage)
- `ssh -o BatchMode=yes holocron "/usr/local/bin/docker exec holocron-production-postgres-1 ..."` (production DB read)

**Missing authorization/identity (ask only for these):**
1. SSH identity for `holocron` and `inference1` (key-based, BatchMode)
2. Authorization to run `ssh holocron` and `ssh inference1` from the contributor environment
3. Confirmation that `HOLO_KEY_WEB` and `HOLO_KEY_MCP` are fixture-owned (not operator secrets)

## 7. Narrow reviewable next decision

**For B1 (design proof cycle):** Approve a revised proof boundary: `s14v3-design-001` runs its **static checks** (typecheck, lint, boundaries) at check/land time; its **5-case GREEN proof** (`design14-001-revocation-statement.spec.ts`) runs as a **post-integration unit** after `s14v3-lib-001` merges. This preserves all task/AC IDs and the requirement that applicable failing proof prevents merge.

**For B2 (fixture ownership):** Approve a fixture owner wrapper: a single command that starts/holds the R5 world for a specific checkout, binds the database/Worker/origin to the candidate identity, and releases serially. The wrapper is owned by the fixture owner (operator or designated agent), not by individual contributors.

**For B3 (production ownership):** Approve the invocation split: `s14v3-plat-002` and `s14v3-edge-002` run **land-only** (not from local check), serialized by an exclusive canary ownership lock. `s14v3-edge-001` runs **land-only** after product tasks merge, not from local check.

**For B5 (environment identity):** Supply SSH identity for `holocron` and `inference1`, and confirm fixture ownership of `HOLO_KEY_WEB`/`HOLO_KEY_MCP`.

**For B6 (evidence assignment):** Accept the mapping above, or supply a revised mapping.

---

*Generated from read-only investigation. No system/config/holdout change. No diagnostic request. No task reset. No candidate edit. No mission resume.*
