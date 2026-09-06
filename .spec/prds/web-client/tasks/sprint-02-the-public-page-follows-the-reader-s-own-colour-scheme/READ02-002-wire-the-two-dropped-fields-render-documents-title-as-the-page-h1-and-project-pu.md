# Task READ02-002: Render documents.title as the page h1 and the publication date as a UTC-pinned label
> Status: ✅ Completed
> Commit: 29a3b5e9 (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

A stranger opening `/d/share-e2e-long` at 390x844 reads `Edge Inference Cost Curves` as the page's single `<h1>`, sees `12 March 2026` in the provenance band with a `datetime="2026-03-12"` attribute behind it, and gets the same date whether the Worker runs in UTC, Los Angeles or Tokyo. The raw server response already contains the title, with no client JavaScript involved.

## Why

Reconnect two fields the database already holds and the page silently drops: render the document title, which today appears nowhere on the public page, and render the publication date as a readable label that is correct in every deployment timezone.

## How to verify

`pnpm --filter @holocron/web exec vitest run app/\(public\)/__tests__`

## Scope

- packages/web/app/(public)/d/[token]/page.tsx (MODIFY)
- packages/web/components/screens/PublicReaderScreen.tsx (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `nextjs-implementer`
> Priority: P0
> Points: 3
> Wave: B
> Task type: FEATURE
> Proposed by: `nextjs-planner`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** Format the visible date with EXACTLY `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })`. The `timeZone: 'UTC'` argument is a constraint, not a preference — `published_at` is a timestamptz, so a runtime west of UTC renders a `2026-03-12` instant as `11 March 2026`, which is a valid-looking wrong date that a substring match would pass. DESIGN-007's assertion (b) is the only automated detector for this defect.
- **MUST:** Add `title` and `publishedAtLabel` to `PublicReaderScreenProps` and map `article.title` and the formatted `article.publishedAt` through `publicReaderProps()`.
- **MUST:** Render the title as an `<h1>` inside `.reading-measure-pad`, ABOVE the provenance band — `ProvenanceHeader` carries `max-h-16` at 390px width, so a title placed inside it would be clipped.
- **MUST:** Keep the existing hardcoded `PUBLIC_READER_PUBLISHER = 'Shared from Holocron'` exactly as it is (see notes: recorded divergence).
- **MUST:** Run all formatting on the server. This route renders on the Worker and must produce identical output on every request.
- **NEVER:** NEVER edit `packages/platform/src/http/article.ts` — PLAT-006 owns it and is landing the `publishedAt` projection in the same sprint.
- **NEVER:** NEVER edit `packages/web/components/molecules/ProvenanceHeader.tsx` — DESIGN-006 owns it.
- **NEVER:** NEVER format a date without `timeZone: 'UTC'`, and never call `toLocaleDateString()` without it either.
- **NEVER:** NEVER add a `#` heading to the fixture body or strip one from the markdown. PLAT-005's body carries zero `#` headings by agreement; `stripLeadingTitle()` in `article.ts` is a defensive de-duplicator for legacy bodies and is not this task's concern.
- **NEVER:** NEVER add a `"use client"` directive or a hook. This is a Server Component render and `Intl` runs server-side only.
- **NEVER:** NEVER emit a second `<h1>`. `DocumentBody` renders markdown headings from `##` down; exactly one `h1` must exist on the page.
- **STRICTLY:** Two files in `packages/web`. No platform edits, no component edits outside the screen, no test files.

## Specification

**Objective:** Reconnect two fields the database already holds and the page silently drops: render the document title, which today appears nowhere on the public page, and render the publication date as a readable label that is correct in every deployment timezone.

**Success state:** A stranger opening `/d/share-e2e-long` at 390x844 reads `Edge Inference Cost Curves` as the page's single `<h1>`, sees `12 March 2026` in the provenance band with a `datetime="2026-03-12"` attribute behind it, and gets the same date whether the Worker runs in UTC, Los Angeles or Tokyo. The raw server response already contains the title, with no client JavaScript involved.

## Done when

- [ ] AC-1: GIVEN an `ArticleDoc` whose `title` is `Edge Inference Cost Curves` WHEN `publicReaderProps()` maps it THEN the returned object's `title` is exactly that string, unmodified and untruncated
- [ ] AC-2: GIVEN an `ArticleDoc` whose `publishedAt` is `2026-03-12T00:00:00.000Z` WHEN `publicReaderProps()` maps it with the process timezone set to `America/Los_Angeles` THEN `publishedAtLabel` is `12 March 2026` and `publishedAt` is an ISO instant whose date part is `2026-03-12` — never `11 March 2026`
- [ ] AC-3: GIVEN `PublicReaderScreen` rendered with a title WHEN its element tree is inspected THEN exactly one `h1` exists, its text is the title, and it precedes the `ProvenanceHeader` element in document order
- [ ] AC-4: GIVEN an `ArticleDoc` with an empty `title` and an absent `publishedAt` WHEN `publicReaderProps()` maps it THEN neither returned value contains the strings `undefined`, `NaN` or `Invalid Date`, and the mapping does not throw
- [ ] AC-5: GIVEN the changed page and screen WHEN `pnpm --filter @holocron/web verify:public-tree` runs THEN it exits 0, `error.tsx` remaining the only client-directive file in the tree
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: The title reaches the props [PRIMARY]

- **GIVEN:** an `ArticleDoc` whose `title` is `Edge Inference Cost Curves`
- **WHEN:** `publicReaderProps()` maps it
- **THEN:** the returned object's `title` is exactly that string, unmodified and untruncated
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: The date label is UTC-pinned

- **GIVEN:** an `ArticleDoc` whose `publishedAt` is `2026-03-12T00:00:00.000Z`
- **WHEN:** `publicReaderProps()` maps it with the process timezone set to `America/Los_Angeles`
- **THEN:** `publishedAtLabel` is `12 March 2026` and `publishedAt` is an ISO instant whose date part is `2026-03-12` — never `11 March 2026`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The screen renders exactly one h1, above the band

- **GIVEN:** `PublicReaderScreen` rendered with a title
- **WHEN:** its element tree is inspected
- **THEN:** exactly one `h1` exists, its text is the title, and it precedes the `ProvenanceHeader` element in document order
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: Missing metadata degrades without emitting placeholder text

- **GIVEN:** an `ArticleDoc` with an empty `title` and an absent `publishedAt`
- **WHEN:** `publicReaderProps()` maps it
- **THEN:** neither returned value contains the strings `undefined`, `NaN` or `Invalid Date`, and the mapping does not throw
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-5: The public tree stays free of client JavaScript

- **GIVEN:** the changed page and screen
- **WHEN:** `pnpm --filter @holocron/web verify:public-tree` runs
- **THEN:** it exits 0, `error.tsx` remaining the only client-directive file in the tree
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1, AC-2 | `pnpm --filter @holocron/web exec vitest run app/\(public\)/__tests__` |
| TC-2 |  | AC-2 | `TZ=America/Los_Angeles pnpm --filter @holocron/web exec vitest run app/\(public\)/__tests__` |
| TC-3 |  | AC-3 | `pnpm --filter @holocron/web exec vitest run components/screens/__tests__` |
| TC-4 |  | AC-1, AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-5 |  | AC-2 | `TZ=America/Los_Angeles pnpm --filter @holocron/web dev:worker & curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c '12 March 2026'` |

## Reading list

- packages/web/app/(public)/d/[token]/page.tsx — `publicReaderProps()` is where `article.title` is currently discarded; read the docblock's documented mapping before changing it
- packages/web/components/screens/PublicReaderScreen.tsx — the props type and the `.reading-measure-pad` wrapper the h1 goes inside
- packages/web/components/molecules/ProvenanceHeader.tsx — READ ONLY. Note `max-h-16` at phone width and its docblock's 'every value arrives as a prop' contract, which is why the label is formatted upstream
- packages/web/styles/tokens.css:308 — `.typeset h1` styling already exists and is currently reachable by nothing
- packages/platform/src/http/article.ts — READ ONLY, PLAT-006's file; read the `ArticleDoc` shape you are consuming
- DESIGN-007's spec — assertion (b) is the only automated detector for a missing UTC pin

## Guardrails

**WRITE-ALLOWED**

- packages/web/app/(public)/d/[token]/page.tsx (MODIFY)
- packages/web/components/screens/PublicReaderScreen.tsx (MODIFY)

**WRITE-PROHIBITED**

- packages/platform/src/http/article.ts
- packages/platform/src/db/seed-e2e.ts
- packages/web/components/molecules/ProvenanceHeader.tsx
- packages/web/components/organisms/DocumentBody.tsx
- packages/web/styles/tokens.css
- packages/web/e2e/**

## Design

Both changes are reconnections, not new surface. The origin has always returned `title` and the page has always thrown it away, so the fix is a prop rather than a feature — which is also why the title must bind to the column rather than to a markdown heading: Sprint 03's `og:title` asserts equality with `documents.title` read from Postgres, and a title duplicated into the body would make that assertion pass by coincidence of seeding rather than by wiring. The date is formatted upstream and passed down as a finished string so `ProvenanceHeader` stays the pure display composition its own docblock promises, keeping this task and DESIGN-006 on opposite sides of a clean line. The h1 sits above the band rather than inside it because `ProvenanceHeader` is capped at `max-h-16` at phone width and the scenario requires the header band to stay under 25% of viewport height.

## Boundary contracts

- The public `<h1>` text is exactly `documents.title` for the token, arriving via `ArticleDoc.title`. Sprint 03's `og:title` reads the same source, so the binding is shared rather than duplicated — this is why PLAT-005's fixture body carries zero `#` headings and the title has exactly one source.
- `article.ts` belongs to PLAT-006. This task consumes `ArticleDoc.publishedAt` as a given and never edits the projection. The field name is the handover contract.
- `ProvenanceHeader.tsx` belongs to DESIGN-006. This task passes a pre-formatted `publishedAtLabel` string plus a machine-readable ISO `publishedAt`, and never edits that component. Design owns the render; this task owns the wire.
- The formatted label and the `datetime` attribute are two different values from one instant: the attribute stays machine-readable (`2026-03-12`), the label is human-readable (`12 March 2026`).

## Evidence gates

- `pnpm --filter @holocron/web verify:public-tree` exits 0
- `pnpm --filter @holocron/web typecheck` exits 0
- Against the built Worker: `curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Edge Inference Cost Curves'` prints at least 1 (TC-4, e2e tier — this is the binding proof, not the unit ACs)
- Against a Worker started with `TZ=America/Los_Angeles`: the same page still renders `12 March 2026` (TC-5, the regression gate for the UTC pin)
- `document.querySelectorAll('h1').length` is 1 on the rendered page

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- PLAT-005
- PLAT-006

### Blocks

- none

## Notes

- RECORDED DIVERGENCE, carried forward from the dropped READ02-001. The locked scenario's `start_state` prose says the seed writes a row with 'a non-null title, publisher and published_at'. This sprint deliberately adds no publisher column and renders the `Shared from Holocron` system identity instead, because nothing in the product writes a publisher — no UI sets one, no publish pipeline populates one, and `documents` has no such column (0 matches in `schema/documents.ts`). A column written only by the seed script would make the prose literally true while every real document held NULL, which launders a constant through Postgres rather than adding a capability. Both enforceable clauses still hold: `must_observe` asks only for a publisher identity of at least 2 characters, and the negative control 'a static band with no document fields bound to it' is defeated by this very task binding title and published_at into that band. REMEDY: amend that scenario's start_state to 'a non-null title and published_at, with the publisher rendered as the system identity'. Whichever sprint introduces a real per-author publisher designs the column with the pipeline that writes it.

- The AC tier is `unit` because the coverage checker permits only `unit` or a locked-flow-bound e2e criterion, and this task owns no locked flow — DESIGN-007 owns the flow this task's behaviour is proved through. TC-4 and TC-5 at e2e tier are the binding proofs.

- TC-5 is unusual and deliberate: it is the only test in the sprint that varies the process timezone, and it exists because a missing UTC pin produces a wrong date that looks entirely plausible. Do not delete it as redundant with TC-4 — TC-4 cannot detect this defect.

### PRD references

- 06-uc-read.md — UC-READ-02 AC-1
- 10-technical-requirements/07-ui-infrastructure.md
- 10-technical-requirements/10-routing.md
- 11-e2e-testing-criteria.md — T-READ-006

### Capabilities

- CAP-AUTH-02

### Coding standards

- Server Component only. No `"use client"`, no hooks.
- Construct the `Intl.DateTimeFormat` instance once at module scope, not per request.
- Every mapped value stays a pure function of the origin response — no fabricated defaults, matching the existing docblock's stated rule.
- Extend the page docblock's documented origin-to-props mapping table with the two new fields, so the file keeps explaining itself.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ02-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-long-document": {
      "description": "`share-e2e-long` published: title `Edge Inference Cost Curves`, `published_at` 2026-03-12T00:00:00Z, at least 4,000 words, exactly 14 `##` headings and zero `#` headings",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset` writes the row with a non-null title and published_at (PLAT-005)",
        "`GET /article/share-e2e-long` with `Accept: application/json` returns `title` and `publishedAt` (PLAT-006)"
      ]
    },
    "worker-west-of-utc": {
      "description": "The same Worker started with `TZ=America/Los_Angeles`, eight hours behind UTC",
      "seed_method": "process-env",
      "records": [
        "`TZ=America/Los_Angeles pnpm --filter @holocron/web dev:worker` on 127.0.0.1:8788 against the same seeded database"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN an `ArticleDoc` whose `title` is `Edge Inference Cost Curves` WHEN `publicReaderProps()` maps it THEN the returned object's `title` is exactly that string, unmodified and untruncated",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN an `ArticleDoc` whose `publishedAt` is `2026-03-12T00:00:00.000Z` WHEN `publicReaderProps()` maps it with the process timezone set to `America/Los_Angeles` THEN `publishedAtLabel` is `12 March 2026` and `publishedAt` is an ISO instant whose date part is `2026-03-12` \u2014 never `11 March 2026`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN `PublicReaderScreen` rendered with a title WHEN its element tree is inspected THEN exactly one `h1` exists, its text is the title, and it precedes the `ProvenanceHeader` element in document order",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN an `ArticleDoc` with an empty `title` and an absent `publishedAt` WHEN `publicReaderProps()` maps it THEN neither returned value contains the strings `undefined`, `NaN` or `Invalid Date`, and the mapping does not throw",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the changed page and screen WHEN `pnpm --filter @holocron/web verify:public-tree` runs THEN it exits 0, `error.tsx` remaining the only client-directive file in the tree",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1, AC-2",
      "verify": "pnpm --filter @holocron/web exec vitest run app/\\(public\\)/__tests__"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "TZ=America/Los_Angeles pnpm --filter @holocron/web exec vitest run app/\\(public\\)/__tests__"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec vitest run components/screens/__tests__"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1, AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "TZ=America/Los_Angeles pnpm --filter @holocron/web dev:worker & curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c '12 March 2026'"
    }
  ]
}
-->
