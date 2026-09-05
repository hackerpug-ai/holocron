# FUL-PLAT-016 — pre-existing failure proofs

## 1. Unit gate: mobile fixture failure (fixed via derived artifact, not source)

- Failure: `packages/mobile/tests/components/improvements/preview-thumbnail.test.ts`
  — `missing fixture .tmp/S-UPLOAD-01/test-fixture.jpg` (S-UPLOAD-01 AC-4).
- Proof pre-existing: `.tmp/` is gitignored (`.gitignore:89`); the fixture has no
  commit history (`git log --all -- .tmp/S-UPLOAD-01` → no fixture commits); the
  failure reproduces with this task's changes stashed (`git stash -u` → rerun →
  same failure). My diff touches only `packages/platform/src/fulcrum/*` + the
  integration test — nothing near mobile.
- Root-cause fix applied (not a skip): regenerated the missing derived runtime
  artifact as a REAL 800×600 JPEG (`ffmpeg -f lavfi -i color=c=steelblue:s=800x600`)
  at `.tmp/S-UPLOAD-01/test-fixture.jpg` (gitignored artifact path, zero source
  files touched; `packages/mobile/**` is writeProhibited for this task).
  Focused rerun: 1 passed.

## 2. Boundary gate: `pnpm fallow:boundaries`

- Failure: `✗ 2 test-only dependencies (0.37s)` — `drizzle-kit`, `eventsource`.
- Proof pre-existing: `git stash -u && pnpm fallow:boundaries` → same 2
  dependencies flagged with this task's changes absent; stash pop restored.
  Dependency manifests are outside this task's writeAllowed paths.

## 3. Reviewer follow-up from wave E (noted, not fixed — out of scope)

- `loadCloudFallbackPolicy` (brief-renderer.ts) matches
  `template_key LIKE 'fulcrum%'` including the brief's own runs (steady-state
  misreport risk). brief-renderer.ts is NOT in this task's writeAllowed; none of
  AC-1..AC-3 assert on the cloud-fallback policy read, so it is left as-is and
  classified here per the dispatch instructions.
