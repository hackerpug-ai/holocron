# Task DESIGN-006: Provenance band: a token-owned ceiling, a product-owned selector, and the absolute date rendered without losing the machine instant
> Status: ✅ Completed
> Commit: 97fcd491 (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

At 390x844 the band resolves to exactly one `[data-provenance-band]` element, its bottom edge is at most 211px (measured ~96), its content is 62px inside a 63.2px box with zero overflow, and its `<time>` reads `12 March 2026` with `datetime="2026-03-12T00:00:00.000Z"`.

## Why

Give the provenance band a height ceiling that comes from a token rather than a magic number, an unambiguous product-owned selector so its 25%-of-viewport budget can be measured without arguing about what 'header band' means, and a visible date a stranger can read — while keeping the machine-readable instant intact.

## How to verify

`pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"`

## Scope

- packages/web/components/molecules/ProvenanceHeader.tsx (MODIFY)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `frontend-designer`
> Priority: P0
> Points: 3
> Wave: B
> Task type: FEATURE
> Proposed by: `frontend-designer`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** MUST add `data-provenance-band` to the `<header>` element as a data attribute with no CSS bound to it, so nothing can style it and no one can remove it as an unused class.
- **MUST:** MUST replace the `max-h-16 sm:max-h-[88px]` pair with the `--band-block-phone` / `--band-block-desktop` tokens from DESIGN-005.
- **MUST:** MUST add a `publishedAtLabel: string` prop carrying the pre-formatted display date and render it as the `<time>` element's text.
- **MUST:** MUST keep `publishedAt` as the ISO instant feeding the `dateTime` attribute.
- **NEVER:** NEVER format the date inside this component. READ02-002 owns the formatting and its UTC pin; this component displays what it is given.
- **NEVER:** NEVER make the band sticky, add a second rule, or add a sign-in, share, nav or CTA affordance of any kind.
- **NEVER:** NEVER add the holocron mark or wordmark in this task.
- **NEVER:** NEVER introduce a colour literal or an arbitrary Tailwind size value.
- **STRICTLY:** STRICTLY measure the band's overflow in a real browser at 390x844: `scrollHeight <= Math.ceil(getBoundingClientRect().height)`. Today the same measurement returns 71 against 64 on `share-e2e-figures`.
- **STRICTLY:** STRICTLY keep the component free of state, hooks and any `"use client"` directive.

## Specification

**Objective:** Give the provenance band a height ceiling that comes from a token rather than a magic number, an unambiguous product-owned selector so its 25%-of-viewport budget can be measured without arguing about what 'header band' means, and a visible date a stranger can read — while keeping the machine-readable instant intact.

**Success state:** At 390x844 the band resolves to exactly one `[data-provenance-band]` element, its bottom edge is at most 211px (measured ~96), its content is 62px inside a 63.2px box with zero overflow, and its `<time>` reads `12 March 2026` with `datetime="2026-03-12T00:00:00.000Z"`.

## Done when

- [ ] AC-1: GIVEN GIVEN the seeded document rendered at 390x844 with `prefers-color-scheme: light` WHEN WHEN `[data-provenance-band]` is queried and its box measured THEN THEN exactly one element matches, its `scrollHeight` is at most `Math.ceil(height)` (measured 62 inside 63.2), and its bottom edge is at most 211px (measured ~96)
- [ ] AC-2: GIVEN GIVEN the band rendered below 640px and again at 1440px WHEN WHEN its computed `max-block-size` is read THEN THEN it resolves from `--band-block-phone` to `64px` on the phone and from `--band-block-desktop` to `88px` on the desktop, and the strings `max-h-16` and `max-h-[88px]` appear nowhere in the component
- [ ] AC-3: GIVEN GIVEN `publishedAtLabel` = `12 March 2026` and `publishedAt` = `2026-03-12T00:00:00.000Z` WHEN WHEN the band's `<time>` element is read THEN THEN its text equals `12 March 2026` and its `datetime` attribute equals `2026-03-12T00:00:00.000Z`, with neither `undefined`, `Invalid Date`, `11 March 2026`, nor a `T`-separated timestamp in the visible text
- [ ] AC-4: GIVEN GIVEN the public tree's zero-client-JS constraint WHEN WHEN `pnpm --filter @holocron/web verify:public-tree` runs and the rendered band is inspected THEN THEN it exits 0 with `error.tsx` still the only client-directive file, and the band contains 0 sign-in, share, nav, cookie or CTA affordances
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: The band is addressable and stays inside its own box

- **GIVEN:** GIVEN the seeded document rendered at 390x844 with `prefers-color-scheme: light`
- **WHEN:** WHEN `[data-provenance-band]` is queried and its box measured
- **THEN:** THEN exactly one element matches, its `scrollHeight` is at most `Math.ceil(height)` (measured 62 inside 63.2), and its bottom edge is at most 211px (measured ~96)
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

#### Scenario contract

```json
{
  "id": "AC-1-band",
  "test_tier": "e2e",
  "negative_control": {
    "would_fail_if": [
      "the `--band-block-*` tokens are removed and the hardcoded `max-h-16` returns",
      "the date is rendered from a static placeholder instead of the document row",
      "the formatter omits `timeZone: 'UTC'`"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-light-390",
      "action": {
        "actor": "system",
        "steps": [
          "Measure the provenance band's own box against its content on the loaded page"
        ]
      },
      "end_state": {
        "must_observe": [
          "`[data-provenance-band]` resolves to exactly `1` element",
          "its `scrollHeight` is `<= Math.ceil(getBoundingClientRect().height)`, measured `62` inside `63.2`",
          "its bottom edge is `<= 211` px, measured `96`",
          "its `max-block-size` resolves from `--band-block-phone` to `64px` below 640 px",
          "`[data-provenance-band] time` text equals `12 March 2026` and its `datetime` equals `2026-03-12T00:00:00.000Z`"
        ],
        "must_not_observe": [
          "an empty band with (0) characters of provenance text and no bound document fields",
          "`scrollHeight` of `71` against a height of `64`, the 7 px overflow the raw ISO instant produces today",
          "the visible date string `2026-03-12T00:00:00.000Z`",
          "the visible date string `11 March 2026`"
        ]
      }
    }
  ],
  "primary": false,
  "tier": "internal",
  "topology": "single-node"
}
```

### AC-2: The height ceiling comes from a token, not a Tailwind literal

- **GIVEN:** GIVEN the band rendered below 640px and again at 1440px
- **WHEN:** WHEN its computed `max-block-size` is read
- **THEN:** THEN it resolves from `--band-block-phone` to `64px` on the phone and from `--band-block-desktop` to `88px` on the desktop, and the strings `max-h-16` and `max-h-[88px]` appear nowhere in the component
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The visible date is absolute and human, the machine value is intact

- **GIVEN:** GIVEN `publishedAtLabel` = `12 March 2026` and `publishedAt` = `2026-03-12T00:00:00.000Z`
- **WHEN:** WHEN the band's `<time>` element is read
- **THEN:** THEN its text equals `12 March 2026` and its `datetime` attribute equals `2026-03-12T00:00:00.000Z`, with neither `undefined`, `Invalid Date`, `11 March 2026`, nor a `T`-separated timestamp in the visible text
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The band still ships zero client JavaScript and no new affordance

- **GIVEN:** GIVEN the public tree's zero-client-JS constraint
- **WHEN:** WHEN `pnpm --filter @holocron/web verify:public-tree` runs and the rendered band is inspected
- **THEN:** THEN it exits 0 with `error.tsx` still the only client-directive file, and the band contains 0 sign-in, share, nav, cookie or CTA affordances
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-2 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-3 |  | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-4 |  | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-5 |  | AC-4 | `pnpm --filter @holocron/web verify:public-tree` |
| TC-6 |  | AC-3 | `pnpm --filter @holocron/web typecheck` |

## Reading list

- packages/web/components/molecules/ProvenanceHeader.tsx — the whole file
- packages/web/components/screens/PublicReaderScreen.tsx — read only; it is the caller and READ02-002 owns it
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md — 'Public-page identity budget', both the carries and must-not-carry lists
- .spec/scenarios/UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen.scenario.md
- packages/web/styles/tokens.css — the `--band-block-*` tokens DESIGN-005 adds and the `.reading-measure-pad` rule the band sits inside

## Guardrails

**WRITE-ALLOWED**

- packages/web/components/molecules/ProvenanceHeader.tsx (MODIFY)

**WRITE-PROHIBITED**

- packages/web/styles/tokens.css — DESIGN-005 owns it; consume `--band-block-*` by name
- packages/web/app/(public)/layout.tsx — READ02-004
- packages/web/app/(public)/d/[token]/page.tsx and components/screens/PublicReaderScreen.tsx — READ02-002 owns the title wire and the date formatting
- packages/web/components/ui/badge.tsx — the badge variant deliberately does not change

## Design

- **Pattern:** A slim, non-sticky display band whose height ceiling is a token and whose measurable identity is a data attribute. Everything it shows arrives as a prop; it formats nothing and decides nothing.
- **Pattern Source:** packages/web/components/molecules/ProvenanceHeader.tsx as it stands, plus the named-track precedent set by DESIGN-004's `figure[data-full-bleed]` in sprint 01
- **Anti Pattern:** Formatting the date in the component (splits the UTC pin across two files), styling the `data-provenance-band` attribute (turns a measurement hook into a style dependency), or fixing the overflow with `overflow: hidden` — that hides the symptom, clips real provenance text, and would pass a height assertion while failing the reader.
- **Interaction Notes:** The band carries no interactive element on the public page. The `action` slot exists for the authed reader's ShareControl and stays empty here. Nothing in the band is focusable, so no focus treatment is needed.
- **References:** .spec/prds/web-client/designs/concepts/Public Reader.dc.html
- **References:** .spec/prds/web-client/designs/concepts/Foundations.dc.html

## Boundary contracts

- HAND TO READ02-002 VERBATIM, INTO ITS CRITICAL CONSTRAINTS, NOT AS A NOTE: the date formatter MUST pin `timeZone: 'UTC'` — `Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })`. `new Date('2026-03-12')` is midnight UTC; formatted in a US-local runtime it renders `11 March 2026`, a valid-LOOKING wrong date that a substring match on `2026-03` would happily pass. DESIGN-007 assertion (b) is the only automated detector for it anywhere in this sprint.
- The band stays NON-STICKY, keeps its single 1px `--border` closing hairline, and does NOT gain the title. The PRD places the band above the title; moving the title in would push the measured band bottom from 96px to roughly 145px and buy nothing.
- `publishedAt` keeps its existing ISO contract and keeps feeding `<time dateTime>`. The machine value must not be discarded to make the human one readable.
- The mark and the wordmark listed in the PRD's band spec are deliberately NOT added: no locked flow observes them and they are not what makes this gate red. Filed, not built.
- The badge stays `variant="secondary"`. The PRD names `--muted`/`--muted-foreground`, but I checked the values: `--secondary` and `--muted` are both `#f1efeb` light and `#1e2a3b` dark, so the swap is a naming nit with zero pixel consequence.

## Evidence gates

- Gate steps 11, 12, 13 and 14 in SPRINT.md are the human observations of this task's output.
- The before/after measurement must be recorded: `share-e2e-figures` today gives `scrollHeight` 71 against height 64; the same snippet on `share-e2e-long` after this task must give content within its box.
- `pnpm --filter @holocron/web typecheck` and `verify:public-tree` both exit 0.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- DESIGN-005

### Blocks

- none

## Notes

The 7px overflow is not theoretical — I measured it in WebKit at 390x844 by reproducing the component's computed CSS: with the raw ISO instant the flex content is 71px inside a 64px border-box, so the last wrapped row crosses the closing hairline. With `12 March 2026` it is 62px inside 63.2px. The date format IS the fix; the token swap is what stops the next magic number from reintroducing it.

### PRD references

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md ('Public-page identity budget')
- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-1)

### Capabilities

- CAP-AUTH-02

### Coding standards

- No `"use client"`, no hooks, no state. The public tree ships zero client JavaScript beyond `error.tsx`.
- No arbitrary Tailwind values where a token exists; use `max-block-size: var(--band-block-phone)` via an arbitrary property reference rather than a numeric literal.
- Props are explicitly typed with no index signature.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "share-e2e-long-light-390": {
      "description": "`share-e2e-long` published with `documents.title` = `Edge Inference Cost Curves`, `published_at` = `2026-03-12`, body of at least 4200 words with 0 markdown h1 headings and 14 `##` headings, containing the sentence `Batch size above 32 stops improving throughput on the smaller node` and one inline prose link, served by the built vinext Worker on `http://127.0.0.1:8788` at a 390x844 WebKit viewport with `prefers-color-scheme: light` and an empty storage state",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`psql -tAc \"SELECT title, published_at::date FROM documents WHERE share_token = 'share-e2e-long'\"` prints `Edge Inference Cost Curves|2026-03-12`",
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-long` prints `200`"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the seeded document rendered at 390x844 with `prefers-color-scheme: light` WHEN WHEN `[data-provenance-band]` is queried and its box measured THEN THEN exactly one element matches, its `scrollHeight` is at most `Math.ceil(height)` (measured 62 inside 63.2), and its bottom edge is at most 211px (measured ~96)",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "AC-1-band",
        "test_tier": "e2e",
        "negative_control": {
          "would_fail_if": [
            "the `--band-block-*` tokens are removed and the hardcoded `max-h-16` returns",
            "the date is rendered from a static placeholder instead of the document row",
            "the formatter omits `timeZone: 'UTC'`"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-light-390",
            "action": {
              "actor": "system",
              "steps": [
                "Measure the provenance band's own box against its content on the loaded page"
              ]
            },
            "end_state": {
              "must_observe": [
                "`[data-provenance-band]` resolves to exactly `1` element",
                "its `scrollHeight` is `<= Math.ceil(getBoundingClientRect().height)`, measured `62` inside `63.2`",
                "its bottom edge is `<= 211` px, measured `96`",
                "its `max-block-size` resolves from `--band-block-phone` to `64px` below 640 px",
                "`[data-provenance-band] time` text equals `12 March 2026` and its `datetime` equals `2026-03-12T00:00:00.000Z`"
              ],
              "must_not_observe": [
                "an empty band with (0) characters of provenance text and no bound document fields",
                "`scrollHeight` of `71` against a height of `64`, the 7 px overflow the raw ISO instant produces today",
                "the visible date string `2026-03-12T00:00:00.000Z`",
                "the visible date string `11 March 2026`"
              ]
            }
          }
        ],
        "primary": false,
        "tier": "internal",
        "topology": "single-node"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the band rendered below 640px and again at 1440px WHEN WHEN its computed `max-block-size` is read THEN THEN it resolves from `--band-block-phone` to `64px` on the phone and from `--band-block-desktop` to `88px` on the desktop, and the strings `max-h-16` and `max-h-[88px]` appear nowhere in the component",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN `publishedAtLabel` = `12 March 2026` and `publishedAt` = `2026-03-12T00:00:00.000Z` WHEN WHEN the band's `<time>` element is read THEN THEN its text equals `12 March 2026` and its `datetime` attribute equals `2026-03-12T00:00:00.000Z`, with neither `undefined`, `Invalid Date`, `11 March 2026`, nor a `T`-separated timestamp in the visible text",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the public tree's zero-client-JS constraint WHEN WHEN `pnpm --filter @holocron/web verify:public-tree` runs and the rendered band is inspected THEN THEN it exits 0 with `error.tsx` still the only client-directive file, and the band contains 0 sign-in, share, nav, cookie or CTA affordances",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web verify:public-tree"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web typecheck"
    }
  ]
}
-->
