# Task READ02-004: Give the public surface a stable colour oracle, and declare color-scheme on the public tree only
> Status: ✅ Completed
> Commit: 10db3cd3 (reviewed APPROVED cycle; merged to main)
> Cycle: 1
> Updated: 2026-09-04T22:23:41Z
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

On every public route — the document at `/d/<token>`, the withdrawn page and the error page — a single element carrying `data-public-surface` resolves and reports a real painted background (`rgb(255, 255, 255)` in light, `rgb(10, 14, 20)` in dark), never `rgba(0, 0, 0, 0)`. The public page emits `<meta name="color-scheme" content="light dark">`; no page under `/library` does.

## Why

Make the public page's painted surface addressable by name so the colour contract can be measured, and make the browser's own chrome participate in that contract, without either change leaking into the dark-locked operator shell.

## How to verify

`pnpm --filter @holocron/web exec vitest run styles/__tests__ app/\(public\)/__tests__`

## Scope

- packages/web/app/(public)/layout.tsx (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P0
> Points: 2
> Wave: A
> Task type: FEATURE
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** Add `data-public-surface` to the existing wrapper in `app/(public)/layout.tsx` — the `<div className="min-h-svh bg-paper text-paper-ink">` at line 14. It must go on THAT element, because it is the only ancestor common to all three public states.
- **MUST:** Add `export const viewport: Viewport = { colorScheme: 'light dark' }` to `app/(public)/layout.tsx`, importing `type { Viewport } from 'next'`.
- **MUST:** Leave the existing `min-h-svh bg-paper text-paper-ink` classes exactly as they are. This task adds a hook to the painter; it does not move the paint.
- **NEVER:** NEVER put the `viewport` export on `app/layout.tsx` (the root layout) or declare `color-scheme` on `:root` in `styles/tokens.css`. Both leak into the dark-locked `(app)` shell.
- **NEVER:** NEVER move `bg-paper` down onto `.reading-column`. `.reading-column` exists only inside `PublicReaderScreen`, so an oracle bound to it can never observe the withdrawn (`not-found.tsx`) or error (`error.tsx`) states.
- **NEVER:** NEVER add a `"use client"` directive, a hook, or any client-side theme read. The public tree ships no client JavaScript beyond `error.tsx`, enforced by `pnpm --filter @holocron/web verify:public-tree`.
- **NEVER:** NEVER add a `dark` class anywhere in the `(public)` tree. The public page follows `prefers-color-scheme` in CSS only.
- **STRICTLY:** Exactly two additions to exactly one file. This task writes no CSS, no component and no test.

## Specification

**Objective:** Make the public page's painted surface addressable by name so the colour contract can be measured, and make the browser's own chrome participate in that contract, without either change leaking into the dark-locked operator shell.

**Success state:** On every public route — the document at `/d/<token>`, the withdrawn page and the error page — a single element carrying `data-public-surface` resolves and reports a real painted background (`rgb(255, 255, 255)` in light, `rgb(10, 14, 20)` in dark), never `rgba(0, 0, 0, 0)`. The public page emits `<meta name="color-scheme" content="light dark">`; no page under `/library` does.

## Done when

- [ ] AC-1: GIVEN the `(public)` layout module WHEN its default export is rendered THEN the returned element tree contains exactly one element carrying the `data-public-surface` attribute, and it is the same element carrying `min-h-svh bg-paper text-paper-ink`
- [ ] AC-2: GIVEN the `(public)` layout module WHEN its `viewport` export is read THEN it is an object whose `colorScheme` is the string `light dark`
- [ ] AC-3: GIVEN `app/layout.tsx` and `styles/tokens.css` WHEN both are read after this change THEN neither declares `color-scheme` or exports a `viewport` carrying `colorScheme`, so the dark-locked `(app)` shell is unaffected
- [ ] AC-4: GIVEN the changed `(public)` layout WHEN `pnpm --filter @holocron/web verify:public-tree` runs THEN it exits 0, `error.tsx` remaining the only client-directive file in the tree
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: The layout wrapper carries the oracle hook [PRIMARY]

- **GIVEN:** the `(public)` layout module
- **WHEN:** its default export is rendered
- **THEN:** the returned element tree contains exactly one element carrying the `data-public-surface` attribute, and it is the same element carrying `min-h-svh bg-paper text-paper-ink`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: The segment declares color-scheme

- **GIVEN:** the `(public)` layout module
- **WHEN:** its `viewport` export is read
- **THEN:** it is an object whose `colorScheme` is the string `light dark`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The declaration does not leak upward

- **GIVEN:** `app/layout.tsx` and `styles/tokens.css`
- **WHEN:** both are read after this change
- **THEN:** neither declares `color-scheme` or exports a `viewport` carrying `colorScheme`, so the dark-locked `(app)` shell is unaffected
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The public tree stays free of client JavaScript

- **GIVEN:** the changed `(public)` layout
- **WHEN:** `pnpm --filter @holocron/web verify:public-tree` runs
- **THEN:** it exits 0, `error.tsx` remaining the only client-directive file in the tree
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1 | `pnpm --filter @holocron/web exec vitest run styles/__tests__ app/\(public\)/__tests__` |
| TC-2 |  | AC-2, AC-3 | `pnpm --filter @holocron/web exec vitest run app/\(public\)/__tests__` |
| TC-3 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit` |

## Reading list

- packages/web/app/(public)/layout.tsx — the file being changed; its docblock already claims the contract this task makes measurable
- packages/web/app/(public)/d/[token]/not-found.tsx:13 and error.tsx:24 — the other two `bg-paper` painters; read these to understand why the hook goes on the layout, not the screen
- packages/web/styles/tokens.css:439,450,458 — the only `.reading-column` rules; all grid geometry, zero background
- packages/web/app/layout.tsx — the root layout, deliberately minimal; do not add the viewport export here
- .spec/e2e-policy/surface.json — where `data-public-surface` is registered as a product target

## Guardrails

**WRITE-ALLOWED**

- packages/web/app/(public)/layout.tsx (MODIFY)

**WRITE-PROHIBITED**

- packages/web/app/layout.tsx
- packages/web/styles/tokens.css
- packages/web/app/(public)/d/[token]/not-found.tsx
- packages/web/app/(public)/d/[token]/error.tsx
- packages/web/components/**
- packages/web/e2e/**

## Design

The public tree paints `bg-paper` in three places: the layout wrapper (which covers the document state, where `.reading-column` paints nothing) and each of `not-found.tsx` and `error.tsx`, which carry their own. The layout wrapper is the single common ancestor of all three, so a hook there is the one oracle that works in every public state — and it hands the later withdrawn-page sprint a ready-made oracle instead of making it invent a second one. For `color-scheme`, Next.js's `viewport` export is the framework-native mechanism and it is segment-scoped, which is the property that matters here: declaring it in CSS on `:root` would be one line shorter and would leak into the dark-locked `(app)` shell, giving light-mode scrollbars to an always-dark UI.

## Boundary contracts

- `[data-public-surface]` is the colour-state oracle for the ENTIRE public tree — document, withdrawn and error alike. It is the element that paints. `.reading-column` paints nothing and must never be used as a colour oracle by any spec in any sprint.
- The attribute is registered in `.spec/e2e-policy/surface.json` under `require_product_target_any`. It is a product-owned named element and clears the banned-oracle list (`body`, `html`, `main`, `document`, `*`).
- `color-scheme` is declared on the `(public)` segment ONLY. The `(app)` shell is dark-locked by a class; inheriting this declaration would give it OS-following scrollbars and form controls against an always-dark UI whenever the operator's OS is light.
- Consumed by READ02-006, DESIGN-007 and READ02-010 as their colour oracle. Renaming the attribute breaks all three.

## Evidence gates

- `pnpm --filter @holocron/web verify:public-tree` exits 0
- `pnpm --filter @holocron/web typecheck` exits 0 (the `Viewport` type import must resolve)
- Against the built Worker: `[data-public-surface]` resolves exactly once and paints opaquely on the document, withdrawn and error pages (TC-3, e2e tier — this is the binding proof, not the unit ACs)
- `document.querySelector('meta[name="color-scheme"]').content` returns `light dark` on `/d/share-e2e-long` and `null` on any `/library` page

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- none

### Blocks

- none

## Notes

- This task exists because of a defect found during promotion: every colour assertion originally written against `.reading-column` would have computed luminance from `rgba(0, 0, 0, 0)`, which resolves as black and returns plausible-looking wrong numbers instead of failing. That is the worst class of bad oracle — it fails silently — and it is why TC-3 asserts non-transparency explicitly rather than only asserting a colour.

- The AC tier is `unit` because the coverage checker permits only `unit` or a locked-flow-bound e2e criterion, and this task owns no locked flow. The binding proof is TC-3 at e2e tier against the real Worker.

### PRD references

- 06-uc-read.md — UC-READ-02 AC-2
- 10-technical-requirements/07-ui-infrastructure.md
- 10-technical-requirements/10-routing.md
- 11-e2e-testing-criteria.md — T-READ-007

### Capabilities

- CAP-AUTH-02

### Coding standards

- Server Component only. No `"use client"`, no hooks, no browser API access.
- Use the framework's `Viewport` type rather than an untyped object literal.
- Leave the existing docblock's claims intact and extend it with one line naming `data-public-surface` as the colour oracle, so the next reader learns the contract from the file.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ02-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-public-document": {
      "description": "`share-e2e-long` published and reachable at `/d/share-e2e-long` on the built Worker",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset` writes the row (PLAT-005)",
        "`pnpm --filter @holocron/web build:worker` then `dev:worker` serves it on 127.0.0.1:8788"
      ]
    },
    "unminted-token": {
      "description": "`share-e2e-neverminted` was never minted, so `/d/share-e2e-neverminted` renders the withdrawn state at HTTP 404",
      "seed_method": "cli",
      "records": [
        "absence is the fixture: no documents row carries that share_token"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the `(public)` layout module WHEN its default export is rendered THEN the returned element tree contains exactly one element carrying the `data-public-surface` attribute, and it is the same element carrying `min-h-svh bg-paper text-paper-ink`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the `(public)` layout module WHEN its `viewport` export is read THEN it is an object whose `colorScheme` is the string `light dark`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN `app/layout.tsx` and `styles/tokens.css` WHEN both are read after this change THEN neither declares `color-scheme` or exports a `viewport` carrying `colorScheme`, so the dark-locked `(app)` shell is unaffected",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the changed `(public)` layout WHEN `pnpm --filter @holocron/web verify:public-tree` runs THEN it exits 0, `error.tsx` remaining the only client-directive file in the tree",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec vitest run styles/__tests__ app/\\(public\\)/__tests__"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2, AC-3",
      "verify": "pnpm --filter @holocron/web exec vitest run app/\\(public\\)/__tests__"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/colour-scheme.spec.ts --project=webkit"
    }
  ]
}
-->

## Amendments

### AMEND-1 (orchestrator, cycle 1, per APPROVED review rulings): TC-1/TC-2/TC-3 letter vs real criteria

- **TC-1/TC-2 (nextjs-reviewer ruling):** the pinned vitest commands cannot run — the vitest harness under `packages/web` is FIX-WEB-VITEST-CONFIG's deliverable (now landed on main), and this task is explicitly forbidden from writing tests. The real criteria behind them (exactly one oracle element that paints; viewport export shape; no upward leak) were verified by source reads, typecheck, and live browser probes. The literal command's exit-0 demonstration is owned by READ02-011's review, whose verify command is exactly that shape.
- **TC-3:** `packages/web/e2e/colour-scheme.spec.ts` is owned by READ02-006 (not yet landed; e2e/** is WRITE-PROHIBITED here). The reviewer reproduced the equivalent binding proof via Playwright colorScheme emulation against the built Worker. READ02-006's spec must target the client-boundary error DOM (the hard-outage 502 is a pre-existing plain-text worker downgrade in a WRITE-PROHIBITED file).
- No code gap in this task's scope; documentation amendment only.
