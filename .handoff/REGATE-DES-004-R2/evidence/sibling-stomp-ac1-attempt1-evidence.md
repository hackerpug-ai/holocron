# Sibling-stomp evidence — scoped AC-1 attempt 1 (REGATE-DES-004-R2)

## Timeline (all times local 2026-09-01)

1. `pnpm seed:e2e --reset --json` (explicit `postgres://127.0.0.1:5432/holocron_nonprod`)
   → exit 0, `documents=17 document_assets=3`, `share-e2e-figures` title
   "E2E Document 12 (ai-roi)", `position('#wide' in content) > 0` = true.
2. Immediate post-seed DB check:
   `E2E Document 12 (ai-roi) | t | # E2E Markdown Reading Fixture`
   — title column = ai-roi, `#wide` present, but the content H1 was already the
   golden-corpus body: a sibling runner had rewritten doc-12 within seconds of
   the seed. (Golden pass-2 body preserves `#wide` and the seed captions, so the
   state was still AC-compatible at that instant.)
3. Worker page probe through the held stack (`http://127.0.0.1:8793`):
   `1 × <figure ... [grid-column:full]" data-full-bleed="true">`,
   `4 × <figure ... [grid-column:measure]">` — geometry-compatible.
4. Scoped AC-1 run attempt 1 → **FAILED in both engines**:
   `expect(geo.wideBreakoutCount).toBe(1)` → Received 0
   (`.tmp/REGATE-DES-004-R2/scoped-ac1.log`).
5. Post-failure DB check — doc-12 content had been flipped AGAIN, now to the
   public-reader-page body (no `#wide` anywhere):
   ```
   title: E2E Document 12 (ai-roi)
   content h1: # E2E Document 12 (ai-roi)
   prose: "This seeded public document prov…"   ← public-reader-page fixture prose
   worker page: 5 × <figure ... [grid-column:measure]"> — NO data-full-bleed
   ```
6. Sibling runner identified live at the same moment: two `workerd` processes
   serving from `.kb-run-sprint/worktrees/WEB-005/` (its own e2e stack) plus the
   foreign `bun :4111` origin — i.e. a parallel sprint agent running its suite
   against the SAME shared `holocron_nonprod` database, whose
   document-body-golden / public-reader-page `beforeAll`s rewrite doc-12.
7. Re-seed + immediate rerun (attempt 2): **exit 0, 2 passed** — same bundle,
   same DB, same stack. The only variable was the sibling's write timing.

## Classification

Not a DESIGN-004 regression and not a flake of the spec: the reading grid
renders exactly what the database carries. The blocker is shared-database
contention between parallel gate runners (private ports solved process
contention; the DB remains shared). See REGATE-REPORT.md §3.2.
