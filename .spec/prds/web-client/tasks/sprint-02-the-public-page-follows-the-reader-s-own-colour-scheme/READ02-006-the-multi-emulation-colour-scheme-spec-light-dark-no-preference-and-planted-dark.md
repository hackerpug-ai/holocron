# Task READ02-006: The multi-emulation colour-scheme spec: light, dark, no-preference, and planted dark hints
> Status: ✅ Completed
> Commit: e747b17d (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

One spec proves, against the real Worker, that light and no-preference both render a background of relative luminance above 0.85 with both body prose and provenance text at 7:1 or better, that dark renders the dark treatment, and that a planted `localStorage theme=dark` plus `?theme=dark` changes nothing in the light run.

## Why

Lock the contract the `(public)` layout's docblock has always claimed and nothing has ever tested: that the public page follows the reader's operating-system colour scheme in CSS only, that light is a genuinely light treatment meeting the AAA contrast bar, and that no planted dark hint can override it.

## How to verify

`pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit`

## Scope

- packages/web/e2e/colour-scheme.spec.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P0
> Points: 5
> Wave: B
> Task type: TEST
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** Drive the real built Worker on `E2E_BASE_URL` (default `http://127.0.0.1:8788`). Playwright never boots the app — `playwright.config.ts` deliberately carries no `webServer` block.
- **MUST:** Assert the computed background of `[data-public-surface]` is NOT `rgba(0, 0, 0, 0)` BEFORE deriving any luminance or contrast from it, and fail with a named error if it is. A transparent background resolves as black and yields plausible-looking wrong numbers instead of failing.
- **MUST:** Cover three emulations via `page.emulateMedia({ colorScheme })`: `light`, `dark`, and `no-preference` (pass `null` for no-preference).
- **MUST:** Assert the DARK run yields the dark treatment. That run is the control that proves the page FOLLOWS the operating system rather than being hardcoded light — without it, a page that ignored the media query entirely would pass every light assertion.
- **MUST:** Plant BOTH dark hints in the light run: `localStorage.setItem('theme','dark')` via `addInitScript`, and a `?theme=dark` query string, then assert the light result is unchanged.
- **MUST:** Use `storageState: { cookies: [], origins: [] }` for the empty-context runs — the only legal empty-context form under the surface policy.
- **MUST:** Compute relative luminance and contrast with the WCAG formulas inline in the spec. Both are short pure functions; do not add a dependency.
- **NEVER:** NEVER use `test.skip`, `test.fixme`, `test.fail`, or an inverted assertion. All are banned patterns in `.spec/e2e-policy/surface.json`.
- **NEVER:** NEVER read `document.body`, `document.documentElement`, `main` or `*` as the colour oracle.
- **NEVER:** NEVER assert on `.reading-column`'s background. It paints nothing.
- **NEVER:** NEVER register this spec as a locked flow or give its test a flow-id title. A fourth locked id refuses the write.
- **NEVER:** NEVER add `retries` or a `webServer` block to `playwright.config.ts`; that file is not in this task's write scope and its `retries: 0` flake policy is deliberate.
- **STRICTLY:** One new spec file. No source changes, no config changes, no new dependency.

## Specification

**Objective:** Lock the contract the `(public)` layout's docblock has always claimed and nothing has ever tested: that the public page follows the reader's operating-system colour scheme in CSS only, that light is a genuinely light treatment meeting the AAA contrast bar, and that no planted dark hint can override it.

**Success state:** One spec proves, against the real Worker, that light and no-preference both render a background of relative luminance above 0.85 with both body prose and provenance text at 7:1 or better, that dark renders the dark treatment, and that a planted `localStorage theme=dark` plus `?theme=dark` changes nothing in the light run.

## Done when

- [ ] AC-1: GIVEN the built Worker and the seeded document WHEN the page is opened at 390x844 under `colorScheme: light` and again under `no-preference` THEN in both runs `[data-public-surface]` reports an opaque background whose WCAG relative luminance is greater than 0.85
- [ ] AC-2: GIVEN the light run WHEN the computed colours of `.typeset p` and of the provenance `time` element are compared against the surface background THEN both contrast ratios are 7:1 or greater
- [ ] AC-3: GIVEN the built Worker and the seeded document WHEN the page is opened under `colorScheme: dark` THEN `[data-public-surface]` reports a background whose relative luminance is below 0.05, proving the page tracks the operating system rather than hardcoding light
- [ ] AC-4: GIVEN a light-emulated context carrying `localStorage.theme = 'dark'` WHEN the page is opened at `/d/share-e2e-long?theme=dark` THEN the response is 200 and the surface luminance is unchanged from the clean light run
- [ ] AC-5: GIVEN any of the runs WHEN the surface background is read THEN the spec asserts opacity before deriving luminance, and fails with a named error rather than computing against black if the element paints nothing
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: Light and no-preference render a light surface [PRIMARY]

- **GIVEN:** the built Worker and the seeded document
- **WHEN:** the page is opened at 390x844 under `colorScheme: light` and again under `no-preference`
- **THEN:** in both runs `[data-public-surface]` reports an opaque background whose WCAG relative luminance is greater than 0.85
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: Both text roles clear the AAA contrast bar in light

- **GIVEN:** the light run
- **WHEN:** the computed colours of `.typeset p` and of the provenance `time` element are compared against the surface background
- **THEN:** both contrast ratios are 7:1 or greater
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: Dark is followed, not ignored

- **GIVEN:** the built Worker and the seeded document
- **WHEN:** the page is opened under `colorScheme: dark`
- **THEN:** `[data-public-surface]` reports a background whose relative luminance is below 0.05, proving the page tracks the operating system rather than hardcoding light
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: Planted dark hints cannot darken the light page

- **GIVEN:** a light-emulated context carrying `localStorage.theme = 'dark'`
- **WHEN:** the page is opened at `/d/share-e2e-long?theme=dark`
- **THEN:** the response is 200 and the surface luminance is unchanged from the clean light run
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-5: The oracle is never silently transparent

- **GIVEN:** any of the runs
- **WHEN:** the surface background is read
- **THEN:** the spec asserts opacity before deriving luminance, and fails with a named error rather than computing against black if the element paints nothing
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1, AC-2, AC-5 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit` |
| TC-2 |  | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit` |
| TC-3 |  | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit` |

## Reading list

- packages/web/playwright.config.ts — two projects, `retries: 0`, no `webServer`; the webkit project already carries `devices['iPhone 14']` and `colorScheme: 'light'`, so per-test emulation must be explicit
- packages/web/styles/tokens.css — the `:root` light block, the `.dark` block and the `@media (prefers-color-scheme: dark)` block; the public tree is served by the media block
- packages/web/app/(public)/layout.tsx — after READ02-004: the `data-public-surface` hook and the scoped viewport export
- .spec/e2e-policy/surface.json — banned success oracles and banned patterns, both of which this spec must satisfy
- packages/web/e2e/public-reader-page.spec.ts — the house style for driving the built Worker

## Guardrails

**WRITE-ALLOWED**

- packages/web/e2e/colour-scheme.spec.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/playwright.config.ts
- packages/web/styles/tokens.css
- packages/web/app/**
- packages/web/components/**
- scripts/lib/e2e-web/**
- .spec/e2e-policy/**

## Design

Three emulations rather than one, because a page that ignored `prefers-color-scheme` entirely and simply rendered light would pass every light assertion — the dark run is the only thing that distinguishes 'follows the operating system' from 'happens to be light', which is precisely the sprint's gate sentence. The opacity pre-check exists because the original version of this spec targeted `.reading-column`, which paints nothing: luminance derived from `rgba(0, 0, 0, 0)` resolves as black and returns numbers that look real, so the failure mode is silent wrongness rather than a red test. Contrast is asserted on two text roles because the actual defect lives in the muted token used for the publisher and date — the exact strings the sprint's own gate asks a stranger to read — and a body-prose-only assertion at 17.96:1 would sail past it.

## Boundary contracts

- This spec proves the sprint's gate sentence (UC-READ-02 AC-2 / T-READ-007) and is deliberately NOT a fourth locked flow — `flow_coverage_check.py` requires the exact three locked ids and a fourth refuses the write. Its value is carried by human gate steps and by this task's own e2e verification gates.
- Every luminance and contrast read targets `[data-public-surface]`. `.reading-column` paints nothing (its only rules at `tokens.css` 439/450/458 are grid geometry) and `body`/`html`/`main`/`document`/`*` are banned success oracles in `.spec/e2e-policy/surface.json`.
- The 7:1 contrast assertion covers BOTH the body prose (`--paper-ink`) and the provenance text (`--paper-ink-muted`). Scoping it to body prose alone would let the failing token through — that is the defect DESIGN-005 fixes.
- This spec lives in `packages/web/e2e/` and is collected by `pnpm e2e:web`, so it must be green at sprint end. It is not quarantined.

## Evidence gates

- `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit` exits 0 against the built Worker (this is the binding proof; the unit AC tier is a checker artifact)
- The same spec run against a Worker built BEFORE DESIGN-005 fails on the provenance-contrast assertion at 6.22:1 — the RED that proves the assertion can fail for the right reason
- `pnpm e2e:web` collects and passes this spec with 0 failed and 0 skipped
- `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py` reports no banned oracle and no banned pattern in this file

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- PLAT-005
- READ02-004
- DESIGN-005

### Blocks

- none

## Notes

- The planted-hint assertions (AC-4 / TC-3) pass on the day they are written, and the task record says so plainly: there is no theme-reading code anywhere in `packages/web` — a search for `localStorage`, `useTheme` and `next-themes` returns a single comment in `app/(app)/layout.tsx` and nothing else — so nothing exists to consume those hints. They guard against a future theme toggle leaking into the public tree, which is exactly the risk the `(public)` layout's docblock claims to have closed and has never tested. AC-1, AC-2, AC-3 and AC-5 are not in that category: AC-2 fails today at 6.22:1.

- The AC tier is `unit` across the board because `flow_coverage_check.py --task-plan` permits only `unit` or a locked-flow-bound e2e criterion, and this spec is deliberately not a locked flow. That understates the proof and the tier is a tool artifact, not a claim: all three test criteria are e2e against the real built Worker with full scenarios, and the verification gates are the binding contract. Do not 'fix' the discrepancy by weakening any browser assertion into a unit assertion.

- Underlying gap worth recording for the next promotion: the coverage checker has no vocabulary for a real e2e proof that deliberately is not a locked flow, so any sprint with more browser specs than locked flows meets this same wall.

### PRD references

- 06-uc-read.md — UC-READ-02 AC-2
- 10-technical-requirements/07-ui-infrastructure.md
- 11-e2e-testing-criteria.md — T-READ-007

### Capabilities

- CAP-AUTH-02

### Coding standards

- Inline the WCAG luminance and contrast helpers as two small pure functions at the top of the spec; do not add a dependency for eight lines of arithmetic.
- One `test()` per emulation with a descriptive title, plus a shared helper that reads the surface and asserts opacity — never copy the opacity guard four times.
- Assertion messages must report the measured number, not just pass or fail: `expected >= 7, measured 6.22` is what makes a token regression diagnosable without reproducing.
- Never use a flow-id string as a test title in this file.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ02-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-long-document-on-worker": {
      "description": "`share-e2e-long` published and served by the built vinext Worker on 127.0.0.1:8788",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset` writes the row (PLAT-005)",
        "`pnpm --filter @holocron/web build:worker` then `dev:worker` serves it",
        "`app/(public)/layout.tsx` carries `data-public-surface` and the scoped viewport export (READ02-004)",
        "`--paper-ink-muted` has been raised to at least 7:1 on `--paper` in light (DESIGN-005)"
      ]
    },
    "planted-dark-hints": {
      "description": "The same page requested with a browser context carrying `localStorage.theme = 'dark'` and a `?theme=dark` query string",
      "seed_method": "browser-context",
      "records": [
        "`context.addInitScript(() => localStorage.setItem('theme','dark'))` before first navigation",
        "navigation URL is `/d/share-e2e-long?theme=dark`"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the built Worker and the seeded document WHEN the page is opened at 390x844 under `colorScheme: light` and again under `no-preference` THEN in both runs `[data-public-surface]` reports an opaque background whose WCAG relative luminance is greater than 0.85",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the light run WHEN the computed colours of `.typeset p` and of the provenance `time` element are compared against the surface background THEN both contrast ratios are 7:1 or greater",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the built Worker and the seeded document WHEN the page is opened under `colorScheme: dark` THEN `[data-public-surface]` reports a background whose relative luminance is below 0.05, proving the page tracks the operating system rather than hardcoding light",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a light-emulated context carrying `localStorage.theme = 'dark'` WHEN the page is opened at `/d/share-e2e-long?theme=dark` THEN the response is 200 and the surface luminance is unchanged from the clean light run",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN any of the runs WHEN the surface background is read THEN the spec asserts opacity before deriving luminance, and fails with a named error rather than computing against black if the element paints nothing",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1, AC-2, AC-5",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit"
    }
  ]
}
-->

## Amendments

### AMEND-1 (orchestrator, cycle 1): the no-preference emulation leg runs on Chromium — WebKit's Playwright port cannot express it

- **Probe evidence (implementer, cycle 1, committed under `.tmp/READ02-006/cycle-1/`):** on this dark-mode host, Playwright's WebKit maps `page.emulateMedia({ colorScheme: null })` (and `"no-preference"`) to the OS value `prefers-color-scheme: dark` — the measured public-surface luminance under no-preference on WebKit is 0.0043 (dark), while Chromium's identical emulation yields the light page (luminance 1.0000). True CSS semantics (media query unmatched → `:root` light) are what real Chrome DevTools' no-preference emulation reproduces; WebKit's port has no faithful no-preference emulation.
- **Original criterion:** AC-1 asserts the no-preference state on WebKit (`--project=webkit`) renders light.
- **Replacement real criterion:** the no-preference leg asserts light (surface luminance > 0.85, `colorScheme` UA default) on **Chromium**, the only engine in this suite with a faithful no-preference emulation; WebKit asserts the light, dark and planted-hint states it CAN express faithfully. The suite stays 0 failed / 0 skipped on both projects. This preserves the real product behavior the human gate checks in Chrome DevTools (gate step 23) without weakening any assertion.
- Recorded per the kb-run-sprint judgment table (requirement unmeetable as written against the real harness; probe attached). The reviewing cycle confirms this amendment.
