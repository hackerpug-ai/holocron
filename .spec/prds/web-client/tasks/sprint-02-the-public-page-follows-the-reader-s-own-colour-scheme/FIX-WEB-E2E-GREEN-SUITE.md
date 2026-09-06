# Task FIX-WEB-E2E-GREEN-SUITE: Restore the web e2e green suite to 0 failed / 0 skipped after Sprint 02's landing
> Status: ✅ Completed
> Commit: 6589700f (reviewed APPROVED cycle 2; merged to main; e2e:web 76/0/0)
> Cycle: 1
> Sprint: [Sprint 02](./SPRINT.md)
> Depends on: [READ02-010](./READ02-010-own-journeys-j-cold-forward-as-a-genuinely-red-post-integration-proof-excluded-f.md) (merges first; do not touch `scripts/lib/e2e-web/harness.mjs` if its `--grep-invert` + seed-count delta is present on your trunk)
> Blocks: READ02-010 re-review (gate step 34 requires `pnpm e2e:web` = 0 failed / 0 skipped)

## What this does

Repairs the Sprint 01 web e2e suites that Sprint 02's landed changes broke, so `pnpm e2e:web`
from the repo root reports **0 failed / 0 skipped**. Two failure groups were diagnosed by
READ02-010 cycle 1:

1. **Title-h1 collision (this sprint's real integration debt).** READ02-002 renders
   `documents.title` as the page's `<h1 class="reading-title">`. The Sprint 01 reference
   document `share-e2e-figures` carries its own markdown h1 in the body, so suites asserting a
   singular `article h1` now see 2 elements and fail: `public-reader-page`
   (renders-seeded-origin-document / maps-origin-metadata), `public-asset-route` (AC-4),
   `public-reader-server-only` (AC-1), `figure-treatment` (AC-3), `reading-grid` (AC-4).
   Product intent (READ02-002/DESIGN-007, approved): the title h1 is the PAGE h1; body
   markdown h1s are CONTENT. Scope the affected assertions to their intended element
   (e.g. `.reading-title` for the page title, body-scoped locators for content headings)
   WITHOUT weakening what each suite actually verifies.
2. **Origin-port relocation churn (environment-shaped, spec-reachable).** When the operator's
   origin occupies `127.0.0.1:4111`, the harness relocates the origin to a private port and the
   seeded `share-e2e-figures` figure URLs bake for that port; reference-flow "healthy reference
   shape" / "exactly 4 other figure slots" assertions then fail against a stale baked origin.
   Make the affected assertions judge shape against the origin the CURRENT run actually seeded
   (derive the expected origin from the run's own seed/harness state, never a hardcoded port),
   or make the harness-seeded bake consistent for the run — within the files listed below.

## How to verify

- `pnpm e2e:web` from the repo root — summary reports **0 failed / 0 skipped** (the
  deliberately-red `journeys/j-cold-forward` stays excluded at collection per READ02-010).
- Every suite you touched still fails when its original defect is simulated (teeth preserved):
  for one h1-assertion suite, temporarily render a second title h1 in a working-copy probe or
  argue teeth from the assertion's new specificity; record which you did.
- `pnpm typecheck`, `pnpm lint` pass.

## Scope

- packages/web/e2e/public-reader-page.spec.ts (MODIFY)
- packages/web/e2e/public-asset-route.spec.ts (MODIFY)
- packages/web/e2e/public-reader-server-only.spec.ts (MODIFY)
- packages/web/e2e/figure-treatment.spec.ts (MODIFY)
- packages/web/e2e/reading-grid.spec.ts (MODIFY)
- any additional packages/web/e2e/*.spec.ts file the run names as failing (list each in the commit message)
- scripts/lib/e2e-web/*.mjs ONLY IF a failure's fix requires it (e.g. reference-flow verify scripts); name each and why

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P1
> Points: 3
> Wave: D (follow-up, orchestrator-written per kb-run-sprint judgment table)
> Task type: FIX
> Proposed by: READ02-010 cycle 1 blockers; written by the orchestrator
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** every repaired assertion keeps its original verification strength — scoping a
  locator is a fix; deleting an assertion, loosening a count to `>=1`, or wrapping a check in a
  conditional is NOT. Deletion of any test is forbidden.
- **MUST:** the page-title h1 remains `.reading-title` (READ02-002's approved contract); body
  markdown h1s are content, not a duplicate-title defect.
- **MUST:** no change to `packages/web/e2e/j-cold-forward.spec.ts`, the colour/first-screen/
  theme-token specs, or any product source (`app/`, `components/`, `styles/`).
- **NEVER:** never edit committed product code to appease a stale Sprint 01 assertion.
- **STRICTLY:** if a failure's true fix belongs in product code or the harness (outside your
  allowed files), stop, record it precisely in `blockers`, and land everything else.

## Done when

- [ ] AC-1: GIVEN the trunk with this change WHEN `pnpm e2e:web` runs from the repo root THEN its summary reports 0 failed and 0 skipped, with `journeys/j-cold-forward` absent from collection (excluded, not skipped)
- [ ] AC-2: GIVEN each suite touched by this fix WHEN its original defect scenario is re-examined THEN the repaired assertion still detects that defect (teeth preserved; method recorded per suite)
- [ ] AC-3: GIVEN the repaired suites WHEN `pnpm typecheck` and `pnpm lint` run THEN both exit 0
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass without skips, mocks, or stubs.

## Guardrails

**WRITE-ALLOWED**

- the failing `packages/web/e2e/*.spec.ts` files named above (and any other failing spec the run names, disclosed per file)
- `scripts/lib/e2e-web/*.mjs` only if a failure's fix requires it (disclose each file + reason)

**WRITE-PROHIBITED**

- `packages/web/e2e/j-cold-forward.spec.ts`
- `packages/web/e2e/public-reader-first-screen.spec.ts`, `colour-scheme.spec.ts`, `theme-token-contract.spec.ts`, `first-paint-cold-cache.spec.ts`
- all product source under `packages/web/app/`, `components/`, `styles/`
- committed configs (`playwright.config.ts`)

## Design

- **Pattern:** Sprint 01 suites assert the DOCUMENT's shape; Sprint 02 added the PAGE's title
  chrome. Assertions distinguish page chrome (`.reading-title`, provenance band) from document
  content (body headings) — exactly the distinction DESIGN-007's locked scenario already encodes
  for `share-e2e-long`.
- **Anti Pattern:** deleting or loosening Sprint 01 assertions to make the suite green; editing
  the fixtures so both h1s disappear; hardcoding an origin port in a shape assertion.
</details>
