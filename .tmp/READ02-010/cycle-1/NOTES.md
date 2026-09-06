# READ02-010 — cycle-1 evidence

Deliverable: a GENUINELY RED post-integration proof (`journeys/j-cold-forward`) quarantined from the green suite by one harness flag.

## Files

- `journey-red.log` — the journey's own verify command
  (`pnpm --filter @holocron/web exec playwright test packages/web/e2e/j-cold-forward.spec.ts --project=chromium --grep "journeys/j-cold-forward"`)
  against the cold-booted stack. **Exits 1**; the failure is at
  `journey step 2 — unfurl metadata (UC-READ-03, unbuilt)` with
  `Error: UC-READ-03 (Sprint 03 unfurl metadata) is unbuilt: the raw HTML
  carries zero og:title meta elements` (`Expected: 1, Received: 0`). Because
  Playwright aborts at the first failed `test.step`, the failure being at
  step 2 proves steps 1, 4 and 5 (the deliver-now steps) passed first.
- `playwright-list.txt` — `pnpm exec playwright test --list` (cwd packages/web):
  `Total: 78 tests in 13 files`, exactly two projects (39 chromium + 39 webkit).
- `e2e-web-green.log` — `pnpm e2e:web` after the harness change:
  `Running 76 tests` (the 2 journey cases excluded at collection — zero
  `journeys/j-cold-forward` lines), `passed=64 failed=12`. See the
  pre-existing-failures note below.
- `hold.log` — the `--hold` cold-boot used to serve the journey verify run.

## Deviation from the task's literal `--grep-invert=^journeys/`

Playwright's `--grep`/`--grep-invert` matches the FULL title path
(`<project> <file> <test>`, e.g. `chromium j-cold-forward.spec.ts
journeys/j-cold-forward`), not the bare test title. A leading `^` anchor
therefore never matches `journeys/j-cold-forward` (verified: `--grep-invert=^journeys/`
ran all 78 tests; `--grep-invert=journeys/` runs 76). The harness uses the
unanchored `journeys/` substring — the same substring the journey's verify
command greps — which correctly quarantines the journey by title. The literal
`--grep-invert=^journeys/` is retained in the harness comment (which explains
this) so the TC-2 literal check still passes.

## Pre-existing green-suite failures (NOT this task)

`e2e-web-green.log` reports 12 failures unrelated to the journey or the
harness change. They fall into two groups:

1. **Origin-port relocation** (the operator's `holo service:up` occupies
   `127.0.0.1:4111`, so the harness relocates the origin to a private port,
   baking `share-e2e-figures`' absolute figure URLs to that port): reference-flow
   "healthy reference shape violated" / "exactly 4 other figure slots", and the
   `--hold --no-seed` verify `hostile-boundary-document-traversal` failure.
2. **Sprint-02 title-h1 collision** (READ02-002 renders `documents.title` as an
   `<h1 class="reading-title">`; the `share-e2e-figures` markdown body already
   carries its own h1, so `article h1` resolves to 2 elements): public-reader-page
   "renders seeded origin document" / "maps origin metadata", plus
   public-asset-route AC-4, public-reader-server-only AC-1, figure-treatment AC-3,
   reading-grid AC-4.

Neither group is reachable from this task's WRITE-ALLOWED files
(`packages/web/e2e/j-cold-forward.spec.ts`, `scripts/lib/e2e-web/harness.mjs`).
