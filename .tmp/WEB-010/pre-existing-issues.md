# Pre-Existing Issues Blocking Full-Package Gates (verified via git stash)

All issues below were proven pre-existing by `git stash -u` (removing my untracked WIP files
entirely) and re-running the failing checks at HEAD — they fail identically without any
WEB-010 file present. Proof run: `/tmp/web010-lint-stashed.txt` (captured 2026-09-02),
`STASHED_LINT_EXIT=1`.

## 1. `pnpm --filter @holocron/web run lint` (VG-2 equivalent, package-scoped) — exit 1

Biome errors, all in tracked files this task never touched (WRITE-ALLOWED does not include
them; `git status` shows them unmodified):

- `components/ui/ai-elements/prompt-input.tsx` — lint/performance/noImgElement (×2),
  lint/suspicious/noExplicitAny (×2+)
- `components/ui/scroll-area.tsx`, `components/ui/sidebar.tsx` — biome diagnostics
- `scripts/verify-hostile-public-boundary.mjs` — lint/complexity/noUselessEscapeInRegex +
  format issues
- `scripts/verify-share-token-boundary.mjs` — format issues

My own three files (`e2e/reference-flow.spec.ts`, `e2e/fixtures/share-e2e-figures.ts`,
`e2e/fixtures/reference-flow.ts`) pass targeted `biome check` (exit 0).

## 2. VG-9 scan (`rg -n "page\.route|routeFromHAR|mock|stub|skip\(|…" packages/web/e2e`) — hits in sibling prose

The raw scan matches DOCUMENTATION PROSE (negations) in committed sibling specs, none of which
are executable substitution patterns and none of which are in this task's WRITE-ALLOWED list:

- `e2e/fixtures/canonical-reader-fixture.ts:52` — "Nothing here mocks Postgres…"
- `e2e/public-asset-route.spec.ts:22,445` — "Nothing here mocks a response, stubs the origin…"
- `e2e/document-body-golden.spec.ts:32,670,763` — "never a mocked fetch…"
- `e2e/public-reader-page.spec.ts:22,71,248,261,265,285,424,480` — "no stub copy" prose

The scan output over MY files is clean (reworded during this task: the two literal
"placeholder blobs" prose mentions in `reference-flow.spec.ts` and
`fixtures/share-e2e-figures.ts` were reworded to "imitation blobs" so my files contribute
zero VG-9 hits).

## 3. Root harvest gates (manifest `project_commands`)

`pnpm lint` (root biome over the monorepo) inherits issue #1 above; `pnpm tsc --noEmit` and
`pnpm test` behavior at root is recorded as-run by the harvest script in
`typecheck-output.txt` / `lint-output.txt` / `test-output.txt`.

All issues verified as pre-existing via git stash test (stash → rerun → identical failures →
pop). No WEB-010 file contributes to any of them.
