# DESIGN-008 evidence — cycle 1 (RED → GREEN)

Task: `DESIGN-008 — the measurable light contract and the token-drift contract,
both proved against the shipped stylesheet in a real browser`.

Deliverable: `packages/web/e2e/theme-token-contract.spec.ts` (NEW, the only
WRITE-ALLOWED file changed by this task). Two tests, no mocks, no stubs, no
skips: every number is measured by WebKit against the built vinext Worker
serving the real `share-e2e-long` document out of `holocron_nonprod` Postgres.

## Service topology under test

- Hono origin: `http://127.0.0.1:4311` (`bun packages/platform/src/index.ts`,
  `DATABASE_URL` → `holocron_nonprod`, secrets overlay from the primary
  checkout via `HOLO_SECRETS_PATH`), kept alive by a restart wrapper after an
  unexplained mid-session death (`.tmp`-resident log retained, NOT committed).
- Built Worker: `http://127.0.0.1:8991` (wrangler-local workerd serving
  `packages/web/dist`), run-scoped `packages/web/.dev.vars`
  (`ORIGIN_BASE_URL=http://127.0.0.1:4311` + local CF Access placeholder
  tuple; gitignored, never committed), fresh `--persist-to` Cache API state
  per build so no stale asset hash can mask a rebuild.
- Fixture: `share-e2e-long` = `Edge Inference Cost Curves`, `published_at`
  `2026-03-12` (noon UTC), 18 seeded documents in `holocron_nonprod`; the
  document answers 200 through the Worker for every run below.

## PORT DEVIATION (documented, orchestrator contract amendment)

The task contract assigns Worker port 8988. A PARALLEL session (EDGE-003,
different worktree) was observed holding 8988 with its own supervised
wrangler-local workerd during this cycle — its worker answered /d/ traffic on
8988 while this task's worker was down, briefly grading the WRONG bundle
(captured as `RED-B-drift-mutation.txt` attempt 1, superseded). Rather than
fight a supervised process for the port, this task served every graded run on
**8991** via `E2E_BASE_URL` (env only — the committed Playwright config is
untouched). The isolation the port contract exists for is preserved; the
canonical verify command is otherwise verbatim.

## Cycle order

1. **RED-A — spec missing** (`red/RED-A-spec-missing.txt`): the canonical
   verify command with no spec file on disk → exit 1, `No tests found`.
2. **RED-B — drift mutation** (`red/RED-B-tokens.css-mutation.diff`,
   `red/RED-B-drift-mutation.txt`): the media block's `--paper-rule` mutated
   `#212c3c` → `#212c3d` (one nibble, `.dark` block untouched; diff recorded),
   Worker rebuilt from the mutated tree. Result: drift test FAILS naming
   exactly `--paper-rule` (`rootValue #212c3d` vs `probeValue #212c3c`),
   light contract PASSES (dark-only mutation). tokens.css then restored
   BYTE-IDENTICAL (verified against `red/tokens.css.PRE-MUTATION`).
   (First RED-B attempt hit the port-8988 co-occupancy above and was re-run.)
3. **RED-C — light mutation** (`red/RED-C-tokens.css-mutation.diff`,
   `red/RED-C-link-mutation.txt`): `:root` light `--paper-link` mutated
   `#0b5f5a` → `#0b5f5b` (diff recorded), Worker rebuilt. Result: light
   contract FAILS with `Expected "rgb(11, 95, 90)" — Received "rgb(11, 95,
   91)"`; drift test PASSES. tokens.css restored BYTE-IDENTICAL.
4. **GREEN** (`green/GREEN-theme-token-contract.txt`): restored Worker, both
   tests pass, exit 0. Measured (WebKit, 390x844, light + dark contexts):
   - light: surface `rgb(255, 255, 255)`, luminance 1.0000, min painted
     background luminance **0.8643** (`span.group/badge.inline-flex`) ≥ 0.850,
     `.typeset p` ink **17.96:1**, `[data-provenance-band] time` ink
     **7.47:1**, `.typeset p a` **rgb(11, 95, 90)**, `colorScheme` **light**,
     forbidden hits **0** (72 elements swept across 8 colour properties);
     the in-page sabotage (`.typeset p` painted `#1e2a3b`) is named exactly
     (`p` / `backgroundColor` / `rgb(30, 42, 59)`) and the reverted sweep is
     empty again — recorded on every run;
     AC-4 alpha-0 oracle: the SAME collector pointed at `.reading-column`
     throws naming the transparent background, never a black-derived number.
   - drift: **268** custom properties enumerated (recursive over both served
     stylesheets, `sheetsSkipped 0`), **drift 0**, `--paper`
     `rgb(10, 14, 20)` from both dark sources, `color-scheme` `dark` from
     both; AC-4 empty-enumeration guard asserted in-page and Node-side.
5. **TC-7 governed surface policy** (`green/GOVERNED-surface-check.txt`):
   `e2e_surface_check.py --policy .spec/e2e-policy/surface.json --governed`
   → exit 0, `surface_ok=true`.

## Enumerated-count note (97 → 102 → 268)

The task text says "measured 97"; the orchestrator note records DESIGN-005's
cycle-1 review measuring **102** (sibling merges + Lightning CSS-injected
names). The shipped spec enumerates the COMPLETE recursive declaration
surface — every custom property in every rule of every served stylesheet,
including rules nested in media/supports/layer groups (a strict superset of
the SPRINT gate-21 top-level probe, which measures 102 today) — and asserts
the INVARIANT (`drift == 0` over every declared property, count ≥ 90,
loud failure on an empty enumeration) while recording the actual count
(268) in run output and attached evidence. A top-level-only drift would be
blind to a token added inside a nested block; the recursive shape cannot be.

## Gate summary (all exit 0)

- Verify command (TC-1..TC-6): `E2E_BASE_URL=http://127.0.0.1:8991 pnpm
  --filter @holocron/web exec playwright test packages/web/e2e/
  theme-token-contract.spec.ts --project=webkit` → 2 passed.
- TC-7 governed surface check → exit 0.
- `pnpm typecheck` (root tsgo) → exit 0; `pnpm --filter @holocron/web
  typecheck` → exit 0.
- `pnpm lint` (root biome) → exit 0; package biome on the spec → clean.
- `pnpm test:unit` (the pre-commit repo-test job) → 92 files / 595 tests
  passed. (One worktree-environment failure — a generated `.tmp/S-UPLOAD-01`
  fixture absent from this worktree — was remedied by copying the primary
  checkout's byte-identical fixture; no tracked file involved.)
- `pnpm fallow:boundaries` (root + web) → exit 0.

Not committed (gitignored runtime state, retained on disk only):
`.tmp/DESIGN-008/logs/` (service logs — the origin banner embeds a local dev
DATABASE_URL, so it is deliberately excluded from the evidence commit) and
`.tmp/DESIGN-008/wrangler-state/` (per-boot Worker Cache API state).
