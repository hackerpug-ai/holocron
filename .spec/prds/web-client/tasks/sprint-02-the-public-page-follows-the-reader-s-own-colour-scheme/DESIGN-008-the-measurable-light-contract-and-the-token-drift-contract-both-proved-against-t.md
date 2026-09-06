# Task DESIGN-008: The measurable light contract and the token-drift contract, both proved against the shipped stylesheet in a real browser
> Status: ✅ Completed
> Commit: 95821d13 (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

One spec file with two tests: the light contract passes with a minimum background luminance at or above 0.850, both ink ratios at or above 7.0, the link at `rgb(11, 95, 90)`, `colorScheme` at `light`, and zero forbidden-palette hits; and the drift contract passes with 97 properties enumerated and a drift count of 0.

## Why

Turn 'visibly light with no dark treatment anywhere' from a sentence into a set of measured numbers, and give `tokens.css` the drift test its own header comment has always claimed exists.

## How to verify

`pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit`

## Scope

- packages/web/e2e/theme-token-contract.spec.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `frontend-designer`
> Priority: P0
> Points: 5
> Wave: C
> Task type: FEATURE
> Proposed by: `frontend-designer`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** MUST assert the minimum relative luminance across every painted background under `[data-public-surface]` is at least 0.850, counting the surface element itself.
- **MUST:** MUST assert `.typeset p` ink is at least 7.0:1 against that surface and `[data-provenance-band] time` ink is at least 7.0:1.
- **MUST:** MUST assert `.typeset p a` computes `rgb(11, 95, 90)`.
- **MUST:** MUST assert `getComputedStyle(document.documentElement).colorScheme` equals `light`.
- **MUST:** MUST sweep `color`, `background-color`, all four border colours, `outline-color` and `fill` across every element and assert zero members of the 17-value forbidden set.
- **MUST:** MUST compare the media-block token set against a live `.dark` probe on the same page, whitespace-normalised, and assert a drift count of 0 across the enumerated properties.
- **MUST:** MUST fail loudly if the enumerated property count is 0, which would mean the stylesheet was never parsed and the drift check is vacuous.
- **NEVER:** NEVER assert on `body`, `html`, `main`, `document` or `*`.
- **NEVER:** NEVER read a luminance from an alpha-zero value.
- **NEVER:** NEVER plant a theme key, append `?theme=`, or add the `dark` class to simulate a preference — emulate the media feature through the browser context instead.
- **NEVER:** NEVER replace the browser comparison with a source-text parse of `tokens.css`: it fails on whitespace and misses build-time drift.
- **NEVER:** NEVER assert the dark READER PAGE renders correctly; that is a holdout scenario and out of scope.
- **STRICTLY:** STRICTLY derive the forbidden set from the literal values in the dark blocks, excluding `#f5a623`, and keep the exclusion commented with its reason.
- **STRICTLY:** STRICTLY run both halves against the built Worker's served stylesheet, not against a locally imported CSS file.

## Specification

**Objective:** Turn 'visibly light with no dark treatment anywhere' from a sentence into a set of measured numbers, and give `tokens.css` the drift test its own header comment has always claimed exists.

**Success state:** One spec file with two tests: the light contract passes with a minimum background luminance at or above 0.850, both ink ratios at or above 7.0, the link at `rgb(11, 95, 90)`, `colorScheme` at `light`, and zero forbidden-palette hits; and the drift contract passes with 97 properties enumerated and a drift count of 0.

## Done when

- [ ] AC-1: GIVEN GIVEN the seeded document served by the built Worker at 390x844 with `prefers-color-scheme: light` WHEN WHEN computed styles are read from `[data-public-surface]` and every descendant THEN THEN the surface paints `rgb(255, 255, 255)`, the minimum painted-background luminance is at least 0.850, `.typeset p` ink measures at least 7.0:1 (17.96), `[data-provenance-band] time` ink measures at least 7.0:1 (7.47), `.typeset p a` computes `rgb(11, 95, 90)`, and `colorScheme` reads `light`
- [ ] AC-2: GIVEN GIVEN the stylesheet served by the built Worker and a browser context created with `colorScheme: 'dark'` WHEN WHEN every declared custom property is read from `:root` and from a live `.dark` probe on the same page and compared with whitespace runs collapsed THEN THEN the enumerated count is at least 90 (measured 97) and the drift count is 0, where today it is 1 naming `--facet-line`
- [ ] AC-3: GIVEN GIVEN the 17-value forbidden set derived from the dark blocks minus `#f5a623` WHEN WHEN the sweep runs on a compliant light page and again on a page with one element deliberately painted `#1e2a3b` THEN THEN the compliant page yields an empty array — including the `--edge-accent` reading rail at luminance 0.1044, which is a light-palette token and must not be flagged — and the sabotaged page names that one element and property
- [ ] AC-4: GIVEN GIVEN a computed background whose alpha is 0, and separately an enumeration that returns 0 properties WHEN WHEN either occurs THEN THEN the spec throws naming the offending element or the empty enumeration, rather than reporting a luminance derived from black or a drift count of 0 over an empty set
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: Every painted surface and every ink on the light page meets its measured floor

- **GIVEN:** GIVEN the seeded document served by the built Worker at 390x844 with `prefers-color-scheme: light`
- **WHEN:** WHEN computed styles are read from `[data-public-surface]` and every descendant
- **THEN:** THEN the surface paints `rgb(255, 255, 255)`, the minimum painted-background luminance is at least 0.850, `.typeset p` ink measures at least 7.0:1 (17.96), `[data-provenance-band] time` ink measures at least 7.0:1 (7.47), `.typeset p a` computes `rgb(11, 95, 90)`, and `colorScheme` reads `light`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

#### Scenario contract

```json
{
  "id": "AC-1-light-contract",
  "test_tier": "e2e",
  "negative_control": {
    "would_fail_if": [
      "the `color-scheme` declaration is removed from `:root`",
      "`.typeset a` loses its `--paper-link` rule and falls back to the static browser default",
      "a dark-palette hex is hardcoded into any component file"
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
          "Read computed styles from every element under `[data-public-surface]` on the loaded page"
        ]
      },
      "end_state": {
        "must_observe": [
          "`getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` equals `rgb(255, 255, 255)`",
          "the minimum relative luminance across every painted background under that element is `>= 0.850`",
          "the contrast of `.typeset p` ink against that background is `>= 7.0`, measured `17.96`",
          "the contrast of `[data-provenance-band] time` ink against that background is `>= 7.0`, measured `7.47`",
          "`getComputedStyle(document.querySelector('.typeset p a')).color` equals `rgb(11, 95, 90)`",
          "`getComputedStyle(document.documentElement).colorScheme` equals `light`",
          "the count of elements painting any of the 17 dark-palette values across 8 colour properties equals `0`"
        ],
        "must_not_observe": [
          "a computed background of `rgba(0, 0, 0, 0)` on `[data-public-surface]`, which would be read as black and yield a wrong luminance",
          "a link colour of `rgb(0, 0, 238)`, the browser default that means no token resolved",
          "`getComputedStyle(document.documentElement).colorScheme` equal to `normal`"
        ]
      }
    }
  ],
  "primary": false,
  "tier": "internal",
  "topology": "single-node"
}
```

### AC-2: The two dark token blocks do not drift, whitespace excluded from the comparison

- **GIVEN:** GIVEN the stylesheet served by the built Worker and a browser context created with `colorScheme: 'dark'`
- **WHEN:** WHEN every declared custom property is read from `:root` and from a live `.dark` probe on the same page and compared with whitespace runs collapsed
- **THEN:** THEN the enumerated count is at least 90 (measured 97) and the drift count is 0, where today it is 1 naming `--facet-line`
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

#### Scenario contract

```json
{
  "id": "AC-2-drift",
  "test_tier": "e2e",
  "negative_control": {
    "would_fail_if": [
      "a token is added to `.dark` and omitted from the media block",
      "the comparison is made against a hardcoded expected list instead of the two live sources",
      "the stylesheet is stubbed so both sources read from the same block"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-dark-emulated-390",
      "action": {
        "actor": "system",
        "steps": [
          "Enumerate every custom property declared in the served stylesheet, read each from `:root` under dark emulation and from a live `.dark` probe element on the same page, then compare after collapsing whitespace runs"
        ]
      },
      "end_state": {
        "must_observe": [
          "the enumerated custom-property count is `>= 90`, measured `97`",
          "the count of properties whose whitespace-normalised values differ between the two sources equals `0`",
          "`--paper` reads `rgb(10, 14, 20)` from both sources",
          "`color-scheme` reads `dark` from both sources"
        ],
        "must_not_observe": [
          "a drift count of `1` naming `--facet-line`",
          "an enumerated property count of 0, which would mean the stylesheet was never parsed"
        ]
      }
    }
  ],
  "primary": false,
  "tier": "internal",
  "topology": "single-node"
}
```

### AC-3: The forbidden-palette sweep is specific enough to be useful and loose enough to be correct

- **GIVEN:** GIVEN the 17-value forbidden set derived from the dark blocks minus `#f5a623`
- **WHEN:** WHEN the sweep runs on a compliant light page and again on a page with one element deliberately painted `#1e2a3b`
- **THEN:** THEN the compliant page yields an empty array — including the `--edge-accent` reading rail at luminance 0.1044, which is a light-palette token and must not be flagged — and the sabotaged page names that one element and property
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The oracle refuses to guess and the drift check refuses to be vacuous

- **GIVEN:** GIVEN a computed background whose alpha is 0, and separately an enumeration that returns 0 properties
- **WHEN:** WHEN either occurs
- **THEN:** THEN the spec throws naming the offending element or the empty enumeration, rather than reporting a luminance derived from black or a drift count of 0 over an empty set
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-2 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-3 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-4 |  | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-5 |  | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-6 |  | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit` |
| TC-7 |  | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/theme-token-contract.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## Reading list

- packages/web/styles/tokens.css — the `.dark` block and the media block, read side by side
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md — enforcement #5 (the computed-style sweep this extends) and #7 (the drift claim this finally implements)
- .spec/scenarios/UC-READ-02/dark-never-wins-over-the-reader-s-own-operating-system-preference.scenario.md — READ IT TO KNOW WHAT NOT TO BUILD; it is tier: holdout
- .spec/e2e-policy/surface.json
- packages/web/e2e/reading-grid.spec.ts — house style for computed-style assertions against the built Worker

## Guardrails

**WRITE-ALLOWED**

- packages/web/e2e/theme-token-contract.spec.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/styles/tokens.css — DESIGN-005 owns it; this spec measures, it does not fix
- packages/web/e2e/public-reader-first-screen.spec.ts — DESIGN-007
- packages/web/playwright.config.ts and scripts/lib/e2e-web/harness.mjs — READ02-010
- .spec/e2e-policy/*.json — landed plan-time artifacts
- any application source under packages/web/app or packages/web/components

## Design

- **Pattern:** Two tests in one file, both measuring the shipped stylesheet through a real browser: one sweeps the light page, one compares the two dark token sources on a single page using a live `.dark` probe. Every threshold is a measured number with its expected value recorded next to it.
- **Pattern Source:** 07-ui-infrastructure.md enforcement #5, which already specifies a Playwright computed-style sweep over `.measure`; this extends the same mechanism to luminance and the forbidden set
- **Anti Pattern:** A source-text parse of `tokens.css` (fails on whitespace, misses build-time drift), a luminance floor applied to inks instead of a forbidden-value set (fails the correct `--edge-accent` rail), a page-average luminance (drowns a single stray dark chip), and any assertion on `document.body` (banned oracle, and not the element that paints).
- **Interaction Notes:** No interaction. Both tests read computed styles on a loaded page; the dark half changes the browser context's `colorScheme`, never the page's state.
- **References:** .spec/prds/web-client/designs/concepts/Foundations.dc.html
- **References:** .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md

## Boundary contracts

- The luminance helper MUST throw on an alpha-zero input rather than coerce it. A transparent background silently read as black is how this contract would have shipped a plausible wrong number instead of a failure.
- The forbidden set is the dark blocks' literal values MINUS `#f5a623`, which is legitimately `--primary-surface` in the light palette. It is NOT a luminance floor on arbitrary inks: `--edge-accent` `#8a4b00` has relative luminance 0.1044 and correctly paints the 3px reading rail on a compliant light page, so a naive 'nothing dark-looking anywhere' rule fails a correct render while missing a single stray `#1e2a3b` chip that a page average would drown.
- This task must NOT implement the holdout scenario `dark-never-wins-over-the-reader-s-own-operating-system-preference`: no planted `localStorage theme=dark`, no `?theme=dark`, no three-emulation reader sweep, no 4,200-word dark legibility pass. It reads token VALUES under dark emulation; it does not assert the dark reader page. The surface policy enforces this independently — `?theme=`, `localStorage.setItem` and `classList.add('dark')` are banned patterns.
- Success oracles are `[data-public-surface]`, `[data-provenance-band]`, `.typeset`, `.typeset p`, `.typeset p a` and the document element's custom properties — never `body` or `document` as the assertion subject.
- The band-contrast threshold is 7.0 IF DESIGN-005's discretionary `--paper-ink-muted` move lands, and 4.5 if it is reverted. The two must be decided together; do not assert 7.0 against a reverted token.

## Evidence gates

- Gate steps 17 through 21 in SPRINT.md are the human observations of this task's assertions.
- Both tests pass in the webkit project against a Worker booted by `pnpm e2e:web` — the behavioural proof, at e2e tier, notwithstanding the `unit` label the coverage checker requires on the criteria above.
- A sabotage run must be performed once and recorded: paint one element `#1e2a3b`, confirm the sweep names it, then revert. A sweep that has never failed has never been shown to work.
- Both governed policy checks exit 0 for this spec.

## Review criteria

- Every AC has real RED evidence and independently reproducible GREEN evidence.
- Tests exercise the named real service and fail if that integration breaks.
- No core behavior is mocked, stubbed, skipped, or replaced with test-only instrumentation.
- The implementation stays within WRITE-ALLOWED and preserves every critical constraint.
- The reviewer records `APPROVED` or actionable `NEEDS_FIXES` findings tied to evidence.

## Dependencies

### Depends on

- DESIGN-005
- DESIGN-006
- READ02-004

### Blocks

- none

## Notes

Both scenarios in this task validate clean against `~/Projects/brain/tools/validate-scenario/validate_scenario.py` (`ok: true`, 0 violations), as do DESIGN-005 AC-4, DESIGN-006 AC-1 and DESIGN-007 AC-1 — five scenarios, one run, no findings. On the tier label: I am recording, once, that calling this task's criteria `unit` is a checker artifact and not a description. The spec boots no fixture, imports no CSS file and mocks nothing; it reads a stylesheet a Worker served over HTTP, in a browser, on a document that came out of Postgres. If anyone later audits this sprint for stubbed tests, this note is where the answer is.

### PRD references

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md (enforcement #5 and #7, 'Accessibility')
- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-2)

### Capabilities

- CAP-AUTH-02

### Coding standards

- TypeScript strict; the luminance and contrast helpers are pure functions with explicit numeric returns.
- The forbidden set is a single named const with the `#f5a623` exclusion commented and reasoned inline.
- Every assertion message names the element, the property and the measured value.
- Helpers stay local to this file; do not extract a shared module for two specs.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-008",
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
    },
    "share-e2e-long-dark-emulated-390": {
      "description": "the same seeded `share-e2e-long` document served by the same built Worker, requested from a second WebKit context created with `colorScheme: 'dark'` so the `@media (prefers-color-scheme: dark)` block is the active token source",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18`",
        "the browser context is created with `colorScheme: 'dark'` and `storageState: { cookies: [], origins: [] }`"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the seeded document served by the built Worker at 390x844 with `prefers-color-scheme: light` WHEN WHEN computed styles are read from `[data-public-surface]` and every descendant THEN THEN the surface paints `rgb(255, 255, 255)`, the minimum painted-background luminance is at least 0.850, `.typeset p` ink measures at least 7.0:1 (17.96), `[data-provenance-band] time` ink measures at least 7.0:1 (7.47), `.typeset p a` computes `rgb(11, 95, 90)`, and `colorScheme` reads `light`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "AC-1-light-contract",
        "test_tier": "e2e",
        "negative_control": {
          "would_fail_if": [
            "the `color-scheme` declaration is removed from `:root`",
            "`.typeset a` loses its `--paper-link` rule and falls back to the static browser default",
            "a dark-palette hex is hardcoded into any component file"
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
                "Read computed styles from every element under `[data-public-surface]` on the loaded page"
              ]
            },
            "end_state": {
              "must_observe": [
                "`getComputedStyle(document.querySelector('[data-public-surface]')).backgroundColor` equals `rgb(255, 255, 255)`",
                "the minimum relative luminance across every painted background under that element is `>= 0.850`",
                "the contrast of `.typeset p` ink against that background is `>= 7.0`, measured `17.96`",
                "the contrast of `[data-provenance-band] time` ink against that background is `>= 7.0`, measured `7.47`",
                "`getComputedStyle(document.querySelector('.typeset p a')).color` equals `rgb(11, 95, 90)`",
                "`getComputedStyle(document.documentElement).colorScheme` equals `light`",
                "the count of elements painting any of the 17 dark-palette values across 8 colour properties equals `0`"
              ],
              "must_not_observe": [
                "a computed background of `rgba(0, 0, 0, 0)` on `[data-public-surface]`, which would be read as black and yield a wrong luminance",
                "a link colour of `rgb(0, 0, 238)`, the browser default that means no token resolved",
                "`getComputedStyle(document.documentElement).colorScheme` equal to `normal`"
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
      "description": "GIVEN GIVEN the stylesheet served by the built Worker and a browser context created with `colorScheme: 'dark'` WHEN WHEN every declared custom property is read from `:root` and from a live `.dark` probe on the same page and compared with whitespace runs collapsed THEN THEN the enumerated count is at least 90 (measured 97) and the drift count is 0, where today it is 1 naming `--facet-line`",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null,
      "scenario": {
        "id": "AC-2-drift",
        "test_tier": "e2e",
        "negative_control": {
          "would_fail_if": [
            "a token is added to `.dark` and omitted from the media block",
            "the comparison is made against a hardcoded expected list instead of the two live sources",
            "the stylesheet is stubbed so both sources read from the same block"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-dark-emulated-390",
            "action": {
              "actor": "system",
              "steps": [
                "Enumerate every custom property declared in the served stylesheet, read each from `:root` under dark emulation and from a live `.dark` probe element on the same page, then compare after collapsing whitespace runs"
              ]
            },
            "end_state": {
              "must_observe": [
                "the enumerated custom-property count is `>= 90`, measured `97`",
                "the count of properties whose whitespace-normalised values differ between the two sources equals `0`",
                "`--paper` reads `rgb(10, 14, 20)` from both sources",
                "`color-scheme` reads `dark` from both sources"
              ],
              "must_not_observe": [
                "a drift count of `1` naming `--facet-line`",
                "an enumerated property count of 0, which would mean the stylesheet was never parsed"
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
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the 17-value forbidden set derived from the dark blocks minus `#f5a623` WHEN WHEN the sweep runs on a compliant light page and again on a page with one element deliberately painted `#1e2a3b` THEN THEN the compliant page yields an empty array \u2014 including the `--edge-accent` reading rail at luminance 0.1044, which is a light-palette token and must not be flagged \u2014 and the sabotaged page names that one element and property",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN a computed background whose alpha is 0, and separately an enumeration that returns 0 properties WHEN WHEN either occurs THEN THEN the spec throws naming the offending element or the empty enumeration, rather than reporting a luminance derived from black or a drift count of 0 over an empty set",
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
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/theme-token-contract.spec.ts --project=webkit"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/theme-token-contract.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    }
  ]
}
-->
