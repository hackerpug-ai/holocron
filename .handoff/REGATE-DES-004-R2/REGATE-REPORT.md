# REGATE-DES-004-R2 — Re-gate report (attempt 2)

**Task:** REGATE-DES-004-R2 (sprint-01-a-shared-document-renders-every-figure-it-carries)
**Branch:** `kb-run-sprint/sprint-01-a-shared-document-renders-every-figure-it-carries/REGATE-DES-004`
**Base:** rebased onto main `54fd1959` (carries FIX-GRID-PARSER `0327ba76`, FIX-E2E-HARNESS-BOOT `e32532bb`, FIX-SEED-ASSET-PATHS `3f7c2118`, FIX-VERIFIER-MARKER `e72a9854`)
**Verdict:** ✅ **DESIGN-004 gate GREEN — 4/4 scenario verifies exit 0** (chromium + webkit, retries=0, 0 skipped). ❌ Full `pnpm e2e:web` suite still RED on classified substrate defects outside DESIGN-004's change surface (attempt cap 2/2 respected, honest capture below).

---

## 1. What attempt 1 got wrong, and the flip

Attempt 1 (commit `59ebdd4b`) attributed the four red verifies to a NaN
`grid-template-columns` parser. FIX-GRID-PARSER (`0327ba76`) landed two things:
a robust named-line track parser in the spec, and a DocumentBody `p`-unwrap so a
lone-image paragraph becomes a direct grid child. Both are now proven live:

| Deferred requirement | Attempt 1 | R2 evidence | Status |
|---|---|---|---|
| named-line track parser (`parseUsedTracks`) | `trackWidths[0]=NaN`, every count 0 | `trackWidths=[384,672,384]`, `measureLeft=384`, `measureRight=1056` in both engines | **FLIPPED** |
| SC-DESIGN-004-1 (AC-1) wide breakout @1440 | exit 1 | exit 0 — `wideBreakoutCount=1`, `wideMinusMeasurePx=768`, `wideLeftPx=0`, `wideRightPx=1440`, `wideMarginInlineStartPx=0`, `wideTransform="none"`, `negativeMarginCount=0`, `wideParentChain="figure"` | **FLIPPED** |
| SC-DESIGN-004-2 (AC-2) only wide breaks measure | exit 1 | exit 0 — `fullBleedCount=1`, `normalFigureCount=4`, `normalChildrenOutsideMeasureCount=0`, children at 384..1056 | **FLIPPED** |
| SC-DESIGN-004-3 (AC-3) phone 0..390 zero radius (webkit) | exit 1 | exit 0 — `wideLeftPx=0`, `wideRightPx=390`, `wideImageBorderRadiusPx=0`, `documentScrollWidthPx=390` | **FLIPPED** |
| SC-DESIGN-004-4 (AC-4) measured prose both breakpoints | exit 1 | exit 0 — desktop measure 384..1056; phone inset 20px; wide figure alone escapes | **FLIPPED** |
| Gate 2 (one run, 4 scenarios, both engines, 0 failed/skipped/retried) | impossible | exit 0 — **8 passed / 0 failed / 0 skipped / retries=0** | **FLIPPED** |
| worker port pinned 8788 (attempt-1 sibling finding) | structural | harness resolves 8791/8793 from `E2E_BASE_URL` (FIX-E2E-HARNESS-BOOT) | **FLIPPED** |
| full `pnpm e2e:web` suite | red | red (2 attempts) — classified below | **not flipped** |

## 2. Scoped gate evidence (private ports, per-scenario artifacts)

Held stack: harness `--hold --no-seed`, origin `:4323` (operator-booted, explicit
`DATABASE_URL=postgres://127.0.0.1:5432/holocron_nonprod`), built workerd `:8793`
(harness identity gates passed). DB seeded immediately before via the real
entrypoint (`pnpm seed:e2e --reset --json`, `ok=true`, 17/3/5, `#wide` present).

| Scenario | Command | Exit | Result |
|---|---|---|---|
| AC-1 | `playwright --grep "DESIGN-004 AC-1" --project=chromium --project=webkit` | 0 | 2 passed (attempt 2 — attempt 1 was a shared-DB stomp, §4) |
| AC-2 | `playwright --grep "DESIGN-004 AC-2" --project=chromium --project=webkit` | 0 | 2 passed |
| AC-3 | `playwright --project=webkit --grep "DESIGN-004 AC-3"` | 0 | 1 passed |
| AC-4 | `playwright --grep "DESIGN-004 AC-4" --project=chromium --project=webkit` | 0 | 2 passed |
| Combined | `playwright --grep "DESIGN-004" --project=chromium --project=webkit` | 0 | **8 passed / 0 failed / 0 skipped** |

Screenshots (8, in `.tmp/REGATE-DES-004-R2/artifacts/`): `ac-1-desktop-{chromium,webkit}.png`,
`ac-3-phone-{chromium,webkit}.png`, `ac-4-{desktop,phone}-{chromium,webkit}.png`.
AC-1's desktop capture shows the wide figure edge-to-edge (0→1440, zero radius)
while normal figures and prose hold the 384..1056 measure.

## 3. Full-suite capture (AC "no authed-screen regression" net) — 2 attempts, classified

Run 1 — turnkey harness (harness-owned origin `:4321`, worker `:8791`):
infrastructure fully green (early/late identity gates, seed gate **17/3 in 6.0s**,
vinext build, wrangler-local workerd, `.dev.vars` provisioned+removed by the
harness). Summary **26 passed / 18 failed**.

Run 2 — same plus the spec headers' own documented remedies applied as operator
provisioning: `E2E_BLOB_ROOT` (figure-treatment AC-3's documented fallback chain
does not match the harness env), and the FIX-ASSET-ID-GUARD observation channels
(`origin-wire-capture.mjs` between worker and origin + `HOLO_ORIGIN_REQUEST_LOG`
on the origin + `E2E_ORIGIN_WIRE_URL/WIRE_LOG/REQUEST_LOG`), via
`E2E_ORIGIN_MODE=external`. Summary **25 passed / 19 failed**, with decisive flips:
**DESIGN-004 went 8/8 inside the full suite**; FIX-ASSET-ID-GUARD MEDIUM-2 (×2)
and WEB-006 AC-4 (chromium) flipped green (wire channels calibrated and enforced);
figure-treatment AC-3 progressed past blob resolution.

**Blocker classification (structural, test substrate — not a DESIGN-004 regression):**

1. **doc-12 multi-writer fixture race.** `document-body-golden.spec.ts`'s
   `beforeAll` (per browser project) rewrites the shared seeded document
   `share-e2e-figures` content (golden body, H1 "E2E Markdown Reading Fixture")
   and never restores it; `public-reader-page.spec.ts`'s `beforeAll` (per
   project) rewrites it again with a no-`#wide` body. Worse, the golden write is
   two-pass, and a page fetched between the passes serves `{{resolve:N}}`
   placeholder srcs, which the renderer drops — the trace HTML of the failed
   AC-1 shows exactly 2 `<img>` tags and the golden H1. Every doc-12-reading
   spec races these writes; pass/fail is scheduling luck. This is attempt-1's
   "public-reader-page beforeAll overwrite" sibling finding, now proven with the
   golden hijacker added. Owned by a new FIX task (single fixture owner or
   restore-on-afterAll + shared advisory lock across BOTH writers).
2. **Shared nonprod DB cross-run contention.** A sibling runner (live workerd in
   `.kb-run-sprint/worktrees/WEB-005`) executed its own suite against the same
   `holocron_nonprod` during this regate and stomped doc-12 mid-scoped-run —
   AC-1 attempt 1 went red in BOTH engines (`wideBreakoutCount=0`) because the
   content had been flipped to the no-`#wide` body seconds after my re-seed;
   the immediate re-seed + rerun went green. Private ports solved process
   contention (FIX-E2E-HARNESS-BOOT); the shared database remains a contention
   point for parallel gate runners.

Both are outside REGATE's write scope (spec files are read-only context; the
worktree was to receive no new code) and are captured for a follow-up FIX task.

## 4. Incidents

- **Sibling stomp (not operator data loss):** nonprod doc-12 content was
  rewritten by a parallel sprint runner during AC-1 attempt 1. No operator DB
  touched; every seed in this regate used the explicit nonprod URL (ENV LAW);
  `applyConsolidatedSecretsToEnv` skips keys already present in env, so
  secrets.yaml could not redirect any seed. Post-state: documents=17,
  document_assets=3, conversations=5 (pure seed output).
- **Tracked artifact regeneration:** my full-suite runs regenerated the 13
  tracked files under `.tmp/WEB-005/run/artifacts/` (document-body-golden writes
  its run artifacts into a tracked path — itself a substrate smell). Restored to
  WEB-005's bound state via `git restore`; this regate's evidence lives
  exclusively under `.tmp/REGATE-DES-004-R2/` (untracked) and `.handoff/`.

## 5. Hygiene

- Listeners terminated after capture: origins `:4321`/`:4323`, capture `:4322`,
  workers `:8791`/`:8793` — verified 0 listeners after each phase.
- Worktree clean of unintended changes; nothing merged to main, nothing pushed,
  primary checkout untouched. The regate branch was **rebased** (not merged)
  onto main tip to pick up FIX-GRID-PARSER; the orchestrator owns integration.
- Full-suite service logs retained at `.tmp/e2e-web/logs/` (per-run).

## 6. Sibling findings still open (for the orchestrator)

1. Full-suite doc-12 fixture race (§3.1) — needs a FIX task before any
   `pnpm e2e:web` green can be claimed on main.
2. Parallel-runner DB contention (§3.2) — consider per-runner DB namespaces or
   a cross-runner fixture lock convention.
3. Harness env contracts: `E2E_BLOB_ROOT` and the wire-capture channels are
   spec-documented but not harness-provisioned; the harness could deliver both
   the way it now delivers `.dev.vars` (WEB-009 substrate).
4. `pnpm e2e:web` still drops `--grep` (attempt-1 finding) — the harness ignores
   extra argv; scoped gates must use the hold+direct-playwright pattern.
5. document-body-golden writes run artifacts into a *tracked* path
   (`.tmp/WEB-005/run/artifacts/`), dirtying the tree on every run.
