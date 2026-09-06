# Task DESIGN-005: The public reader's colour-scheme state contract: declare color-scheme, give prose links and the bound title their ink, lift the band's contrast, and buy back the phone measure
> Status: ✅ Completed
> Commit: 108d22ea (reviewed APPROVED cycle 2; merged to main)
> Cycle: 1
> Updated: 2026-09-04T22:23:38Z
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

At 390x844 with `prefers-color-scheme: light`, `getComputedStyle(document.documentElement).colorScheme` reads `light`, `.typeset p a` computes `rgb(11, 95, 90)`, `[data-provenance-band] time` clears 7:1 against the painted surface, and the maximum full body-prose line measures at least 48 characters. Under dark emulation the same page's 97 custom properties are whitespace-normalised identical to a live `.dark` probe's, with a drift count of 0.

## Why

Make `tokens.css` express the public reader's three colour-scheme states completely and correctly, so that a light page is light everywhere including the UA-painted chrome, prose links resolve from the design system rather than the browser, the provenance band's ink clears 7:1, and the phone reading measure has real margin above the 45-character floor instead of sitting exactly on it.

## How to verify

`pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit`

## Scope

- packages/web/styles/tokens.css (MODIFY)
- .spec/prds/web-client/designs/concepts/public-reader-scheme-states.md (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `frontend-designer`
> Priority: P0
> Points: 5
> Wave: A
> Task type: FEATURE
> Proposed by: `frontend-designer`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** MUST declare `color-scheme: light` on `:root`, `color-scheme: dark` inside `.dark`, and `color-scheme: dark` inside the `@media (prefers-color-scheme: dark)` `:root` block, so all three token sources stay a matched set.
- **MUST:** MUST add `.typeset a, .typeset a:visited { color: var(--paper-link) }` so body-prose anchors stop inheriting the UA `-webkit-link` blue, which measures 9.40:1 on the light paper but 2.06:1 on the dark paper, with `:visited` purple at 1.76:1.
- **MUST:** MUST widen the existing `.typeset h1` rule's SELECTOR LIST to `.typeset h1, .reading-title` rather than duplicating its declarations, so the column-bound title rendered outside `.typeset` by READ02-002 keeps `--text-title`, `--leading-title`, weight 700 and `text-wrap: balance`.
- **MUST:** MUST retune the phone end of `--gutter` until the measured maximum full body-prose line at 390x844 is at least 48 characters, and MUST record the measured min, max and average in the design document.
- **MUST:** MUST reformat the `--facet-line` gradient identically in `.dark` and in the media block, so the two are byte-identical and not merely value-identical.
- **MUST:** MUST add `--band-block-phone: 64px` and `--band-block-desktop: 88px` for DESIGN-006 to consume.
- **MUST:** MUST write the design contract as ONE view with a light | dark | no-preference state matrix.
- **NEVER:** NEVER change `--text-body` or `--text-lead`. Their phone floors are CONSTITUTION values and lowering them is an operator decision.
- **NEVER:** NEVER introduce a hex, rgb() or hsl() literal in any file other than `tokens.css`.
- **NEVER:** NEVER add a second design file per colour scheme. Light, dark and no-preference are STATES of one view, not sibling screens.
- **NEVER:** NEVER add theming JavaScript, a theme class, a localStorage read or an inline theme script to the public tree.
- **NEVER:** NEVER edit `.spec/e2e-policy/surface.json` or `.spec/e2e-policy/coldboot.json`; they are landed plan-time artifacts.
- **NEVER:** NEVER widen `--measure` to chase line length. I measured it: `--measure` (68ch, 558px) is not the binding constraint at 390px — viewport-minus-gutters is, so raising it changes nothing.
- **STRICTLY:** STRICTLY verify every number in a real browser against the built Worker, never by reading the stylesheet and reasoning about it.
- **STRICTLY:** STRICTLY keep `--gutter` resolving to `32px` at a 1440px viewport; only the phone end moves.
- **STRICTLY:** STRICTLY leave the dark `--paper-ink-muted` (`#a6aebc`, measured 8.66:1) alone — only the light value is below 7:1.

## Specification

**Objective:** Make `tokens.css` express the public reader's three colour-scheme states completely and correctly, so that a light page is light everywhere including the UA-painted chrome, prose links resolve from the design system rather than the browser, the provenance band's ink clears 7:1, and the phone reading measure has real margin above the 45-character floor instead of sitting exactly on it.

**Success state:** At 390x844 with `prefers-color-scheme: light`, `getComputedStyle(document.documentElement).colorScheme` reads `light`, `.typeset p a` computes `rgb(11, 95, 90)`, `[data-provenance-band] time` clears 7:1 against the painted surface, and the maximum full body-prose line measures at least 48 characters. Under dark emulation the same page's 97 custom properties are whitespace-normalised identical to a live `.dark` probe's, with a drift count of 0.

## Done when

- [ ] AC-1: GIVEN GIVEN the built Worker serving `/d/share-e2e-long` at 390x844 with `prefers-color-scheme: light` WHEN WHEN `getComputedStyle(document.documentElement).colorScheme` is read, and read again from a second context created with `colorScheme: 'dark'` THEN THEN the light context prints `light` and the dark context prints `dark`, where both print `normal` today
- [ ] AC-2: GIVEN GIVEN the seeded document body carries at least one inline prose link WHEN WHEN `getComputedStyle(document.querySelector('.typeset p a')).color` is read in the light context and in a dark-emulated context THEN THEN the light context prints `rgb(11, 95, 90)` and the dark context prints `rgb(127, 220, 211)`, neither printing the browser default `rgb(0, 0, 238)` (2.06:1 on the dark paper) or `:visited` `rgb(85, 26, 139)` (1.76:1)
- [ ] AC-3: GIVEN GIVEN the light and dark token pair table in `tokens.css` WHEN WHEN each pair's WCAG contrast ratio is computed THEN THEN body ink measures 17.96:1 light and 16.11:1 dark against their papers, `--paper-link` measures 7.50:1 light and 12.05:1 dark, and `--paper-ink-muted` measures at least 7.0:1 light (7.47:1 at `#4f5563`) and 8.66:1 dark
- [ ] AC-4: GIVEN GIVEN the seeded 4,200-word document at a 390x844 WebKit viewport WHEN WHEN a DOM Range walk groups the first body paragraph over 300 characters into line boxes and drops the ragged final line THEN THEN the maximum full line measures at least 48 and at most 72 characters, the reading column is at least 360px wide, `--gutter` still resolves to `32px` at 1440px, and `.typeset p` font-size is unchanged at `17.32px`
- [ ] AC-5: GIVEN GIVEN the shipped stylesheet served by the built Worker WHEN WHEN every declared custom property is read from `:root` under dark emulation and from a live `.dark` probe on the same page, then compared with whitespace runs collapsed THEN THEN the enumerated count is 97 and the drift count is 0, where today it is 1 naming `--facet-line`
- [ ] AC-6: GIVEN GIVEN READ02-002 renders the `documents.title` value as an `<h1 class="reading-title">` outside `.typeset` WHEN WHEN its computed styles are read at 390px THEN THEN font-size resolves from `--text-title`, line-height from `--leading-title`, font-weight is 700 and `text-wrap` is `balance` — not the UA default 2em with 0.67em block margins
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: color-scheme is declared in all three token sources and the UA follows it

- **GIVEN:** GIVEN the built Worker serving `/d/share-e2e-long` at 390x844 with `prefers-color-scheme: light`
- **WHEN:** WHEN `getComputedStyle(document.documentElement).colorScheme` is read, and read again from a second context created with `colorScheme: 'dark'`
- **THEN:** THEN the light context prints `light` and the dark context prints `dark`, where both print `normal` today
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-2: Body-prose links resolve the reading-column ink in both states

- **GIVEN:** GIVEN the seeded document body carries at least one inline prose link
- **WHEN:** WHEN `getComputedStyle(document.querySelector('.typeset p a')).color` is read in the light context and in a dark-emulated context
- **THEN:** THEN the light context prints `rgb(11, 95, 90)` and the dark context prints `rgb(127, 220, 211)`, neither printing the browser default `rgb(0, 0, 238)` (2.06:1 on the dark paper) or `:visited` `rgb(85, 26, 139)` (1.76:1)
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: Every declared token pair meets its stated contrast floor

- **GIVEN:** GIVEN the light and dark token pair table in `tokens.css`
- **WHEN:** WHEN each pair's WCAG contrast ratio is computed
- **THEN:** THEN body ink measures 17.96:1 light and 16.11:1 dark against their papers, `--paper-link` measures 7.50:1 light and 12.05:1 dark, and `--paper-ink-muted` measures at least 7.0:1 light (7.47:1 at `#4f5563`) and 8.66:1 dark
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The phone reading measure clears the 45-character floor with margin

- **GIVEN:** GIVEN the seeded 4,200-word document at a 390x844 WebKit viewport
- **WHEN:** WHEN a DOM Range walk groups the first body paragraph over 300 characters into line boxes and drops the ragged final line
- **THEN:** THEN the maximum full line measures at least 48 and at most 72 characters, the reading column is at least 360px wide, `--gutter` still resolves to `32px` at 1440px, and `.typeset p` font-size is unchanged at `17.32px`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

#### Scenario contract

```json
{
  "id": "AC-4-measure",
  "test_tier": "e2e",
  "negative_control": {
    "would_fail_if": [
      "the `--gutter` change is removed and the column returns to a static 350 px",
      "`--text-body` is lowered instead, which is the CONSTITUTION edit this task must not make",
      "the measurement divides width by a hardcoded em factor instead of walking real Range rects"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-light-390",
      "action": {
        "actor": "system",
        "steps": [
          "Walk a DOM Range character by character across the first body paragraph longer than 300 characters, group by line-box top, drop the ragged final line"
        ]
      },
      "end_state": {
        "must_observe": [
          "the maximum characters on a full line is `>= 48` and `<= 72`",
          "the reading column width is `>= 360` px at a 390 px viewport",
          "`--gutter` still resolves to `32px` at a 1440 px viewport",
          "`getComputedStyle(document.querySelector('.typeset p')).fontSize` is unchanged at `17.32px`"
        ],
        "must_not_observe": [
          "a maximum of `45`, the value measured before the retune, which sits on the floor with 0 margin",
          "a reading column width of `350` px"
        ]
      }
    }
  ],
  "primary": false,
  "tier": "internal",
  "topology": "single-node"
}
```

### AC-5: The two dark token blocks do not drift, whitespace included

- **GIVEN:** GIVEN the shipped stylesheet served by the built Worker
- **WHEN:** WHEN every declared custom property is read from `:root` under dark emulation and from a live `.dark` probe on the same page, then compared with whitespace runs collapsed
- **THEN:** THEN the enumerated count is 97 and the drift count is 0, where today it is 1 naming `--facet-line`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-6: The column-bound title inherits the reading-column title treatment

- **GIVEN:** GIVEN READ02-002 renders the `documents.title` value as an `<h1 class="reading-title">` outside `.typeset`
- **WHEN:** WHEN its computed styles are read at 390px
- **THEN:** THEN font-size resolves from `--text-title`, line-height from `--leading-title`, font-weight is 700 and `text-wrap` is `balance` — not the UA default 2em with 0.67em block margins
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-2 |  | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-3 |  | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-4 |  | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-5 |  | AC-5 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-6 |  | AC-6 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-7 |  | AC-2 | `pnpm --filter @holocron/web lint` |

## Reading list

- packages/web/styles/tokens.css — the whole file; the `:root`, `.dark`, `@media (prefers-color-scheme: dark)`, `.measure` and `.typeset` blocks are all in scope
- packages/web/app/globals.css — the `@theme inline` mapping and the `@custom-variant dark (&:is(.dark *))` declaration
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md — 'Accessibility' table and enforcement #5, #6, #7
- .spec/scenarios/UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen.scenario.md
- .spec/e2e-policy/surface.json — the banned patterns this task must not make necessary
- brain/docs/TESTING-HIERARCHY.md

## Guardrails

**WRITE-ALLOWED**

- packages/web/styles/tokens.css (MODIFY)
- .spec/prds/web-client/designs/concepts/public-reader-scheme-states.md (NEW)

**WRITE-PROHIBITED**

- packages/web/app/(public)/layout.tsx — READ02-004 owns it, including the `viewport` export and the `data-public-surface` hook
- packages/web/app/globals.css — no mapping change is needed; every new token is consumed by name
- packages/web/components/** — DESIGN-006 owns ProvenanceHeader; no other component changes
- .spec/e2e-policy/*.json — landed plan-time artifacts
- packages/web/playwright.config.ts, scripts/lib/e2e-web/harness.mjs — READ02-010 owns the journey quarantine
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md — the stale 6.22:1 table entry is a filed follow-up, not this task's edit

## Design

- **Pattern:** One token file, three state blocks, one matched property set. Light is `:root`; dark is declared twice for two different consumers (`.dark` for the class-locked operator shell, the media block for the public tree) and the two must never diverge. No-preference is not a third block: it is the absence of the dark media match, which resolves to `:root` by construction.
- **Pattern Source:** packages/web/styles/tokens.css lines 1-17 (the file's own stated rules) and .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md enforcement #7
- **Anti Pattern:** A `.light` class, a third media block for `no-preference`, a per-scheme stylesheet, or any JavaScript that reads the preference and writes a class. All four reintroduce the flash and the hydration dependency the public reader exists without. Equally an anti-pattern: fixing the line-length shortfall by shrinking `--text-body`, which trades a measurable typographic gain for a legibility loss on the exact surface this sprint is about.
- **Interaction Notes:** There is no interaction here. The state matrix is driven entirely by the reader's operating system through `prefers-color-scheme`, with no control, no toggle and no persistence. The design document must say so explicitly, because the absence of an affordance is the design decision.
- **References:** .spec/prds/web-client/designs/concepts/Foundations.dc.html
- **References:** .spec/prds/web-client/designs/concepts/ReadingColumn.dc.html
- **References:** .spec/prds/web-client/designs/concepts/Public Reader.dc.html

## Boundary contracts

- The `.dark` block and the `@media (prefers-color-scheme: dark)` block declare an identical property SET with whitespace-normalised identical VALUES, `color-scheme` included. DESIGN-008 asserts this in a real browser against the shipped stylesheet, never by a source-text parse: I ran the comparison and 1 of 97 properties differs, `--facet-line`, by gradient indentation alone, so a naive string-equality test goes red on formatting while missing build-time drift.
- `--text-body` and `--text-lead` are NOT touched. Their phone floors (1.0625rem / 1.125rem) are CONSTITUTION values from `07-ui-infrastructure.md`; lowering them to chase a line-length average is an operator decision, not a task's. The measure is bought with `--gutter` alone.
- The `--paper-ink-muted` move from `#5a6170` to `#4f5563` is DISCRETIONARY, not a defect fix. The PRD's stated floor for secondary and caption text is >=4.5:1 and the current value measures 6.22:1, clearing it. It is proposed because the provenance band is the entire what/who/when budget on the surface this sprint is about, rendered at a measured 14.07px. Reverting costs nothing but one threshold in DESIGN-008 and gate step 20.
- IF the `--paper-ink-muted` move lands, `07-ui-infrastructure.md`'s accessibility table still reads 'light 6.22:1' and becomes stale. That PRD edit is OUTSIDE this task's write_allowed and must be filed as a follow-up rather than silently made.
- The forbidden dark-palette set that DESIGN-008 enforces is the dark blocks' literal values MINUS `#f5a623`, which is legitimately `--primary-surface` in the light palette too. This is not a luminance floor: `--edge-accent` `#8a4b00` has relative luminance 0.1044 and correctly paints the 3px reading rail on a compliant light page, so a naive 'nothing dark-looking anywhere' rule fails a correct render.
- No task in this sprint may implement the holdout scenario `dark-never-wins-over-the-reader-s-own-operating-system-preference`. The governed surface policy at `.spec/e2e-policy/surface.json` enforces this independently: `?theme=`, `localStorage.setItem` and `classList.add('dark')` are banned patterns.
- The two policy files at `.spec/e2e-policy/` are plan-time artifacts already landed. This task CONFORMS to them and does not create or edit them.

## Evidence gates

- Gate steps 11, 13, 15, 16, 19, 20, 21 and 36 in SPRINT.md are the human observations of this task's output.
- `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` passes against a Worker booted by `pnpm e2e:web` — the behavioural proof, at e2e tier, notwithstanding the `unit` label the coverage checker requires on the criteria above.
- `pnpm --filter @holocron/web lint` and the repo's stylelint pass with zero hex literals outside `tokens.css`.
- The design document records the MEASURED min, max and average characters per line before and after the `--gutter` retune, not the intended values.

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

The empirical tiebreak the coordinator is recording for the implementer: I measured this in real WebKit on the iPhone 14 descriptor at 390x844 with `-apple-system` resolving to SF and `-webkit-text-size-adjust: 100%` applied. Baseline is min 36 / MAX 45 / avg 40.4 in a 350px column at 17.32px. With `--gutter: 0px` — a full 390px column with no margins at all — it is max 49 / avg 43.6. That is the decisive bound: a 45-character AVERAGE is unreachable at 390px within the PRD's type scale no matter what the layout does, which is why the contract reads MAXIMUM and why `--text-body` stays where it is. Do the retune, then re-measure with the snippet in gate step 15 against the real seeded document before choosing the final `--gutter` value; do not pick a value from these numbers and skip the measurement, because character counts move with word length and the fixture prose is what the assertion will see.

### PRD references

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-2, AC-3)

### Capabilities

- CAP-AUTH-02

### Coding standards

- Every colour, size, radius and elevation resolves from a token in `tokens.css`. No hex, rgb() or hsl() literal in any component file.
- Widen an existing selector list rather than duplicating its declaration block.
- No arbitrary Tailwind values (`p-[13px]`, `h-[2px]`) introduced by this task.
- The two dark blocks are edited as a pair, in the same commit, with identical formatting.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-005",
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
      "description": "GIVEN GIVEN the built Worker serving `/d/share-e2e-long` at 390x844 with `prefers-color-scheme: light` WHEN WHEN `getComputedStyle(document.documentElement).colorScheme` is read, and read again from a second context created with `colorScheme: 'dark'` THEN THEN the light context prints `light` and the dark context prints `dark`, where both print `normal` today",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the seeded document body carries at least one inline prose link WHEN WHEN `getComputedStyle(document.querySelector('.typeset p a')).color` is read in the light context and in a dark-emulated context THEN THEN the light context prints `rgb(11, 95, 90)` and the dark context prints `rgb(127, 220, 211)`, neither printing the browser default `rgb(0, 0, 238)` (2.06:1 on the dark paper) or `:visited` `rgb(85, 26, 139)` (1.76:1)",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the light and dark token pair table in `tokens.css` WHEN WHEN each pair's WCAG contrast ratio is computed THEN THEN body ink measures 17.96:1 light and 16.11:1 dark against their papers, `--paper-link` measures 7.50:1 light and 12.05:1 dark, and `--paper-ink-muted` measures at least 7.0:1 light (7.47:1 at `#4f5563`) and 8.66:1 dark",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the seeded 4,200-word document at a 390x844 WebKit viewport WHEN WHEN a DOM Range walk groups the first body paragraph over 300 characters into line boxes and drops the ragged final line THEN THEN the maximum full line measures at least 48 and at most 72 characters, the reading column is at least 360px wide, `--gutter` still resolves to `32px` at 1440px, and `.typeset p` font-size is unchanged at `17.32px`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "AC-4-measure",
        "test_tier": "e2e",
        "negative_control": {
          "would_fail_if": [
            "the `--gutter` change is removed and the column returns to a static 350 px",
            "`--text-body` is lowered instead, which is the CONSTITUTION edit this task must not make",
            "the measurement divides width by a hardcoded em factor instead of walking real Range rects"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-light-390",
            "action": {
              "actor": "system",
              "steps": [
                "Walk a DOM Range character by character across the first body paragraph longer than 300 characters, group by line-box top, drop the ragged final line"
              ]
            },
            "end_state": {
              "must_observe": [
                "the maximum characters on a full line is `>= 48` and `<= 72`",
                "the reading column width is `>= 360` px at a 390 px viewport",
                "`--gutter` still resolves to `32px` at a 1440 px viewport",
                "`getComputedStyle(document.querySelector('.typeset p')).fontSize` is unchanged at `17.32px`"
              ],
              "must_not_observe": [
                "a maximum of `45`, the value measured before the retune, which sits on the floor with 0 margin",
                "a reading column width of `350` px"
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
      "id": "AC-5",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the shipped stylesheet served by the built Worker WHEN WHEN every declared custom property is read from `:root` under dark emulation and from a live `.dark` probe on the same page, then compared with whitespace runs collapsed THEN THEN the enumerated count is 97 and the drift count is 0, where today it is 1 naming `--facet-line`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-6",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN READ02-002 renders the `documents.title` value as an `<h1 class=\"reading-title\">` outside `.typeset` WHEN WHEN its computed styles are read at 390px THEN THEN font-size resolves from `--text-title`, line-height from `--leading-title`, font-weight is 700 and `text-wrap` is `balance` \u2014 not the UA default 2em with 0.67em block margins",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-5",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-6",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web lint"
    }
  ]
}
-->
