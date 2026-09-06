# Pre-Existing Issues Blocking TC-7 (and deferred-coverage notes for TC-1..TC-6)

Verified 2026-09-04 on branch
`kb-run-sprint/sprint-02-the-public-page-follows-the-reader-s-own-colour-scheme/DESIGN-005`.

## TC-7: `pnpm --filter @holocron/web lint` (biome check) — exit 1, PRE-EXISTING

15 biome diagnostics, none introduced by this task. Proof by construction:

- `git diff main --stat -- packages/web` = exactly 2 files:
  `packages/web/.dev.vars` (+3, orchestrator-committed recovery) and
  `packages/web/styles/tokens.css` (+55/−3, this task's scope).
- Every biome-failing file is byte-identical to `main`:
  `git diff main --quiet -- packages/web/components packages/web/scripts packages/web/app`
  → no diff.

Diagnostics (all on main-identical bytes):

- `scripts/verify-hostile-public-boundary.mjs:311` lint/complexity/noUselessEscapeInRegex
- `components/ui/ai-elements/prompt-input.tsx:320,354` lint/performance/noImgElement
- `components/ui/ai-elements/prompt-input.tsx:1070,1071,1073,1076` lint/suspicious/noExplicitAny
- `components/ui/ai-elements/prompt-input.tsx:736` lint/complexity/useOptionalChain
- `components/ui/scroll-area.tsx:4` lint/correctness/noUnusedImports
- `components/ui/sidebar.tsx:85` lint/suspicious/noDocumentCookie
- `scripts/verify-origin-boundary.mjs:646` lint/correctness/noUnusedVariables
- `styles/tokens.css:449:32` lint/complexity/noImportantStyles — the
  prefers-reduced-motion block, byte-identical to `main:400-403`
  (`animation-duration: 0.01ms !important;` et al.); this task's diff does not
  touch that block.

The repo-root `pnpm lint` gate passes (exit 0, 589 pre-existing warnings), so
the pre-commit path is green; only the TC-7 package-scoped verify fails, and it
fails identically against `main`.

## TC-1..TC-6: missing spec files — DEFERRED COVERAGE, not failures of this change

`packages/web/e2e/theme-token-contract.spec.ts` and
`packages/web/e2e/public-reader-first-screen.spec.ts` do not exist in this
worktree. They are the Wave-C deliverables owned by DESIGN-007/008 (the
contract's own evidence tooling notes this: `.tmp/DESIGN-005/probe.mjs`
header, "the repo-owned coverage is the Wave-C specs"). Playwright exits 1
with "no tests found"/argument-match errors — recorded verbatim in
`tc-{1..6}-output.txt`. Per supervisor decision this pass: no repo test files
from DESIGN-005; behavioural proof for the AC observables is the real-WebKit
probe pair (`probe-red.jsonl` / `probe-green.jsonl`) captured against the
built Worker serving the shipped stylesheet.
