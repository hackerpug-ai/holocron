# Task DESIGN-007: The cold reader's first screen at 390x844: geometry, typography, and nothing asked of the reader
> Status: ✅ Completed
> Commit: 21b87d24 (reviewed APPROVED; merged to main)
> Sprint: [Sprint 02](./SPRINT.md)

## What this does

One Playwright test titled with the flow id passes in the webkit project: title, publisher and date all above the fold, the band under 25% of the viewport and inside its own box, at least three lines of prose visible, the maximum full line between 45 and 75 characters, no horizontal scroll, exactly one h1, zero gate affordances, and no Set-Cookie.

## Why

Prove, against the real built Worker and the real seeded document, that a stranger arriving cold on a 390x844 phone in light mode gets what, who and when inside the first screen at a comfortable measure — and is asked for nothing.

## How to verify

`pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"`

## Scope

- packages/web/e2e/public-reader-first-screen.spec.ts (NEW)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

> Sprint: [Sprint 02](./SPRINT.md)
> Status: Backlog
> Assignee: `frontend-designer`
> Priority: P0
> Points: 8
> Wave: C
> Task type: FEATURE
> Proposed by: `frontend-designer`
> TDD mode: `red_first`
> RED/GREEN required: yes

## Critical constraints

- **MUST:** MUST title the test exactly `UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen`.
- **MUST:** MUST run at a 390x844 viewport with `colorScheme: 'light'` and `storageState: { cookies: [], origins: [] }` — the only empty-context form the coldboot policy permits.
- **MUST:** MUST measure characters per line by walking a DOM Range over real rendered text and grouping by line-box top, dropping the ragged final line.
- **MUST:** MUST assert the MAXIMUM full line is between 45 and 75 inclusive, and report min and average in the failure message as evidence.
- **MUST:** MUST carry all five transferred assertions (a) through (e).
- **MUST:** MUST capture the screenshot artifact the locked scenario requires.
- **MUST:** MUST pass `e2e_surface_check.py --governed` and `coldboot_check.py --governed` against the two landed policy files.
- **NEVER:** NEVER use `body`, `html`, `main`, `document` or `*` as a success oracle. They remain legal for navigation and waiting only.
- **NEVER:** NEVER use `.reading-column` as a colour oracle. It paints nothing.
- **NEVER:** NEVER call `page.route`, `context.route`, `addInitScript`, `addCookies`, `localStorage.setItem`, or set `x-holocron-inner-render` — all are banned patterns that would make this spec test a path no reader can reach.
- **NEVER:** NEVER use `test.skip`, `test.fixme` or `test.fail`.
- **NEVER:** NEVER seed from inside the spec or write `documents` / `citations` rows from anywhere but `seed-e2e.ts`.
- **NEVER:** NEVER derive a luminance from a computed value whose alpha is 0; throw instead.
- **NEVER:** NEVER compute characters per line by dividing a width by an assumed em factor.
- **STRICTLY:** STRICTLY run against the externally started built Worker; the config carries no `webServer` block and this spec must not add one.
- **STRICTLY:** STRICTLY keep `retries: 0` behaviour — a flaky assertion here is a broken assertion, not a retryable one.
- **STRICTLY:** STRICTLY assert `Set-Cookie` absence on the navigation response object, not by reading `document.cookie` alone.

## Specification

**Objective:** Prove, against the real built Worker and the real seeded document, that a stranger arriving cold on a 390x844 phone in light mode gets what, who and when inside the first screen at a comfortable measure — and is asked for nothing.

**Success state:** One Playwright test titled with the flow id passes in the webkit project: title, publisher and date all above the fold, the band under 25% of the viewport and inside its own box, at least three lines of prose visible, the maximum full line between 45 and 75 characters, no horizontal scroll, exactly one h1, zero gate affordances, and no Set-Cookie.

## Done when

- [ ] AC-1: GIVEN GIVEN the seeded `share-e2e-long` document served by the built Worker, opened at 390x844 with `prefers-color-scheme: light` and an empty storage state WHEN WHEN the page is loaded and no scroll action is taken THEN THEN the title, publisher and date are all fully inside the 844px viewport, the provenance band's bottom is at most 211px and its content is inside its own box, at least three lines of prose are above the fold, the maximum full body-prose line is between 45 and 75 characters, there is no horizontal scroll, exactly one h1 exists, zero sign-in anchors and zero `[role=dialog]` elements are present, and the navigation response carries no `Set-Cookie`
- [ ] AC-2: GIVEN GIVEN the spec reads a computed background to derive a luminance or contrast WHEN WHEN that value is `rgba(0, 0, 0, 0)` THEN THEN the spec throws naming the element and the value, rather than proceeding to compute against black
- [ ] AC-3: GIVEN GIVEN the two landed policy files at `.spec/e2e-policy/` WHEN WHEN `e2e_surface_check.py --governed` and `coldboot_check.py --governed` are run against this spec THEN THEN both print `ok=true` and exit 0, with at least one `require_product_target_any` pattern matched inside an assertion region and no banned pattern anywhere
- [ ] AC-4: GIVEN GIVEN the line-length assertion fails WHEN WHEN its message is read THEN THEN it names MAXIMUM explicitly and prints the measured min, max and average, so a reader seeing an average near 43 does not conclude the gate is broken
- [ ] Only WRITE-ALLOWED files changed.
- [ ] All Evidence Gates pass against real services without skips, mocks, or stubs.

## Acceptance criteria

### AC-1: A cold reader gets what, who and when inside the first screen at a comfortable measure, and is asked for nothing [PRIMARY]

- **GIVEN:** GIVEN the seeded `share-e2e-long` document served by the built Worker, opened at 390x844 with `prefers-color-scheme: light` and an empty storage state
- **WHEN:** WHEN the page is loaded and no scroll action is taken
- **THEN:** THEN the title, publisher and date are all fully inside the 844px viewport, the provenance band's bottom is at most 211px and its content is inside its own box, at least three lines of prose are above the fold, the maximum full body-prose line is between 45 and 75 characters, there is no horizontal scroll, exactly one h1 exists, zero sign-in anchors and zero `[role=dialog]` elements are present, and the navigation response carries no `Set-Cookie`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** the built vinext Cloudflare Worker on real workerd, the real Hono origin, real Postgres, and a real WebKit browser at a 390x844 viewport
- **FLOW_REF:** `UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen`
- **TEST_FILE:** `packages/web/e2e/public-reader-first-screen.spec.ts`
- **TEST_FUNCTION:** `UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen`
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **TDD_STATE:** `red`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"`

#### Scenario contract

```json
{
  "id": "AC-1",
  "test_tier": "e2e",
  "negative_control": {
    "would_fail_if": [
      "the provenance band is a static band with no document fields bound to it",
      "the title is hardcoded in the template instead of read from the `documents.title` column",
      "the date formatter omits `timeZone: 'UTC'`, so the visible string is `11 March 2026`",
      "the `--gutter` retune is removed and the maximum line falls back to 45, on the floor"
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
        "actor": "user",
        "steps": [
          "Open `http://127.0.0.1:8788/d/share-e2e-long` at 390x844 with `prefers-color-scheme: light`, take no scroll action"
        ]
      },
      "end_state": {
        "must_observe": [
          "the level-1 heading text equals `Edge Inference Cost Curves` with `y + height <= 844` at `scrollY == 0`",
          "the publisher string `Shared from Holocron` has length `>= 2` inside the same 844px band",
          "`[data-provenance-band] time` text equals `12 March 2026` and its `datetime` attribute equals `2026-03-12T00:00:00.000Z`",
          "`[data-provenance-band]` bottom edge `<= 211` px, which is `25%` of 844",
          "`[data-provenance-band].scrollHeight <= Math.ceil(height)`, so 0 px of content escapes the band",
          "at least `3` line boxes of `.typeset` prose have `bottom <= 844`",
          "the maximum characters on a full body-prose line measured by Range rects is `>= 45` and `<= 75`",
          "`document.documentElement.scrollWidth <= clientWidth` at 390 px",
          "`document.querySelectorAll('h1').length` equals `1`",
          "`[...document.querySelectorAll('a')].filter(a => /sign ?in/i.test(a.textContent)).length` equals `0` and `document.querySelectorAll('[role=dialog]').length` equals `0`",
          "the navigation response carries `0` `set-cookie` headers"
        ],
        "must_not_observe": [
          "an empty header band with 0 characters of provenance text",
          "0 characters of body prose above the fold",
          "the strings `undefined`, `Invalid Date` or `11 March 2026` anywhere in the band",
          "`document.scrollWidth > window.innerWidth`"
        ]
      }
    }
  ],
  "primary": true,
  "tier": "visible",
  "topology": "single-node",
  "verification_service": "the built vinext Cloudflare Worker on real workerd, the real Hono origin, real Postgres, and a real WebKit browser at a 390x844 viewport"
}
```

### AC-2: The colour oracle refuses to guess

- **GIVEN:** GIVEN the spec reads a computed background to derive a luminance or contrast
- **WHEN:** WHEN that value is `rgba(0, 0, 0, 0)`
- **THEN:** THEN the spec throws naming the element and the value, rather than proceeding to compute against black
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-3: The spec passes both governed policy checks

- **GIVEN:** GIVEN the two landed policy files at `.spec/e2e-policy/`
- **WHEN:** WHEN `e2e_surface_check.py --governed` and `coldboot_check.py --governed` are run against this spec
- **THEN:** THEN both print `ok=true` and exit 0, with at least one `require_product_target_any` pattern matched inside an assertion region and no banned pattern anywhere
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

### AC-4: The measure failure message cannot be misread

- **GIVEN:** GIVEN the line-length assertion fails
- **WHEN:** WHEN its message is read
- **THEN:** THEN it names MAXIMUM explicitly and prints the measured min, max and average, so a reader seeing an average near 43 does not conclude the gate is broken
- **TEST_TIER:** `unit`
- **TDD_STATE:** `red`

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-2 |  | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-3 |  | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-4 |  | AC-3 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/surface.json --governed` |
| TC-5 |  | AC-3 | `python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-6 |  | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen"` |
| TC-7 |  | AC-1 | `pnpm e2e:web` |

## Reading list

- .spec/scenarios/UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen.scenario.md — the locked source of every number
- .spec/e2e-policy/surface.json and .spec/e2e-policy/coldboot.json — read before writing a single assertion
- packages/web/e2e/reference-flow.spec.ts and packages/web/e2e/reading-grid.spec.ts — the house style for a Worker-facing spec in this repo
- packages/web/playwright.config.ts — no webServer block; the Worker is started outside
- brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- brain/docs/FUNCTIONAL-FLOW-COVERAGE.md — the governed surface and coldboot rules

## Guardrails

**WRITE-ALLOWED**

- packages/web/e2e/public-reader-first-screen.spec.ts (NEW)

**WRITE-PROHIBITED**

- packages/web/playwright.config.ts — READ02-010 owns the journey quarantine and the config stays at exactly two projects
- scripts/lib/e2e-web/harness.mjs — READ02-010
- packages/platform/src/db/seed-e2e.ts — PLAT-005 owns the fixture; this spec never seeds
- .spec/e2e-policy/*.json — landed plan-time artifacts this spec conforms to
- packages/web/e2e/theme-token-contract.spec.ts — DESIGN-008
- any application source under packages/web/app or packages/web/components — this task adds no product code

## Design

- **Pattern:** One test, one flow id as its title, product-owned oracles only, every number from the locked scenario. Measurement helpers are local to the file — there is no shared assertion library to build for a single spec.
- **Pattern Source:** packages/web/e2e/reading-grid.spec.ts (sprint 01, DESIGN-004) for computed-geometry assertions against the built Worker
- **Anti Pattern:** Reading `document.body` because it is convenient, using `.reading-column` because it sounds like the page, dividing a width by 0.5em instead of walking Range rects, or softening the maximum-line bound to whatever the first run happens to produce. Also: extracting a shared helpers module for two specs — that is an abstraction with one real consumer and it hides which spec owns which oracle.
- **Interaction Notes:** The scenario's action is explicitly 'take no scroll action'. Every assertion is on the initial paint at `scrollY === 0`. Do not scroll, do not wait for an animation, do not interact.
- **References:** .spec/scenarios/UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen.scenario.md
- **References:** .spec/prds/web-client/designs/concepts/Public Reader.dc.html

## Boundary contracts

- (a) TRANSFERRED FROM THE WEB LENS ON CEDE: no `undefined` and no `Invalid Date` anywhere in the provenance band's text. This is the locked scenario's own `must_not_observe` and exists nowhere else in the sprint.
- (b) TRANSFERRED: the date assertion checks the literal `2026-03-12` in the `datetime` attribute AND explicitly rejects the visible string `11 March 2026`. A substring match alone passes a missing `timeZone: 'UTC'` pin, which renders a valid-looking wrong date. This is the ONLY automated detector for that defect in the sprint.
- (c) TRANSFERRED, AND IT SITS SLIGHTLY OUTSIDE THIS LENS — CARRY IT ANYWAY: the gate affordances must be asserted ABSENT — zero `[role=dialog]`, zero anchors matching `/sign ?in/i`, and no `Set-Cookie` on the navigation response. Both other specs that could have carried these are owned elsewhere and neither asserts them. Without this, UC-READ-02 AC-4 and the CAP-AUTH-02 no-identity claim have no automated proof anywhere in this sprint, only a human step. A capability the sprint claims and nothing tests is worse than one point of scope drift.
- (d) Every colour or background read targets `[data-public-surface]`, never `.reading-column` (which paints nothing and computes `rgba(0, 0, 0, 0)`) and never `document.body` (a banned success oracle). The read MUST throw on an alpha-zero value rather than derive a luminance from it: a transparent background resolves as black and returns a plausible wrong number, which is exactly how the 6.22:1 band-contrast defect would have shipped green.
- (e) The Playwright test TITLE is the flow id verbatim, slash included, because the run command greps on it.
- The measure assertion's failure message states MAXIMUM explicitly and reports min and average alongside as evidence. The average reads around 43 by design; without that message a later reader sees 43 against '45-75' and files a bug against a passing gate.

## Evidence gates

- Gate steps 11 through 20, 32, 33, 35 and 36 in SPRINT.md are the human observations of this task's assertions.
- `run_flow.py` must resolve this task as the single primary owner of the locked flow, with `verify` matching the locked command exactly.
- Both governed policy checks pass, and a deliberately faked variant of the spec (asserting on `body`) must be confirmed to FAIL them — a policy that never bites is not a policy.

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
- PLAT-005
- READ02-004
- READ02-002

### Blocks

- none

## Notes

This task grew from 5 to 8 points absorbing the web lens's READ02-008 on cede. The single most likely thing to fall through the merge is assertion (c): the no-gate affordances. Both other specs that could have carried them are owned elsewhere, and neither does. If a reviewer trims this spec for scope, (c) is the assertion that must not be the one removed — it is the entire automated basis for the sprint's CAP-AUTH-02 claim.

### PRD references

- .spec/prds/web-client/06-uc-read.md (UC-READ-02 AC-1, AC-3, AC-4)
- .spec/prds/web-client/11-e2e-testing-criteria.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md

### Capabilities

- CAP-AUTH-02

### Coding standards

- TypeScript strict; no `any` in the measurement helpers.
- Every assertion carries a message naming what was measured and what was expected.
- No conditional assertions and no try/catch that swallows a failed expectation.
- Helpers stay local to the file until a second spec genuinely needs them.

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-007",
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
      "primary": true,
      "description": "GIVEN GIVEN the seeded `share-e2e-long` document served by the built Worker, opened at 390x844 with `prefers-color-scheme: light` and an empty storage state WHEN WHEN the page is loaded and no scroll action is taken THEN THEN the title, publisher and date are all fully inside the 844px viewport, the provenance band's bottom is at most 211px and its content is inside its own box, at least three lines of prose are above the fold, the maximum full body-prose line is between 45 and 75 characters, there is no horizontal scroll, exactly one h1 exists, zero sign-in anchors and zero `[role=dialog]` elements are present, and the navigation response carries no `Set-Cookie`",
      "test_tier": "e2e",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\"",
      "maps_to_ac": null,
      "flow_ref": "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen",
      "test_file": "packages/web/e2e/public-reader-first-screen.spec.ts",
      "test_function": "UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen",
      "verification_service": "the built vinext Cloudflare Worker on real workerd, the real Hono origin, real Postgres, and a real WebKit browser at a 390x844 viewport",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "id": "AC-1",
        "test_tier": "e2e",
        "negative_control": {
          "would_fail_if": [
            "the provenance band is a static band with no document fields bound to it",
            "the title is hardcoded in the template instead of read from the `documents.title` column",
            "the date formatter omits `timeZone: 'UTC'`, so the visible string is `11 March 2026`",
            "the `--gutter` retune is removed and the maximum line falls back to 45, on the floor"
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
              "actor": "user",
              "steps": [
                "Open `http://127.0.0.1:8788/d/share-e2e-long` at 390x844 with `prefers-color-scheme: light`, take no scroll action"
              ]
            },
            "end_state": {
              "must_observe": [
                "the level-1 heading text equals `Edge Inference Cost Curves` with `y + height <= 844` at `scrollY == 0`",
                "the publisher string `Shared from Holocron` has length `>= 2` inside the same 844px band",
                "`[data-provenance-band] time` text equals `12 March 2026` and its `datetime` attribute equals `2026-03-12T00:00:00.000Z`",
                "`[data-provenance-band]` bottom edge `<= 211` px, which is `25%` of 844",
                "`[data-provenance-band].scrollHeight <= Math.ceil(height)`, so 0 px of content escapes the band",
                "at least `3` line boxes of `.typeset` prose have `bottom <= 844`",
                "the maximum characters on a full body-prose line measured by Range rects is `>= 45` and `<= 75`",
                "`document.documentElement.scrollWidth <= clientWidth` at 390 px",
                "`document.querySelectorAll('h1').length` equals `1`",
                "`[...document.querySelectorAll('a')].filter(a => /sign ?in/i.test(a.textContent)).length` equals `0` and `document.querySelectorAll('[role=dialog]').length` equals `0`",
                "the navigation response carries `0` `set-cookie` headers"
              ],
              "must_not_observe": [
                "an empty header band with 0 characters of provenance text",
                "0 characters of body prose above the fold",
                "the strings `undefined`, `Invalid Date` or `11 March 2026` anywhere in the band",
                "`document.scrollWidth > window.innerWidth`"
              ]
            }
          }
        ],
        "primary": true,
        "tier": "visible",
        "topology": "single-node",
        "verification_service": "the built vinext Cloudflare Worker on real workerd, the real Hono origin, real Postgres, and a real WebKit browser at a 390x844 viewport"
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the spec reads a computed background to derive a luminance or contrast WHEN WHEN that value is `rgba(0, 0, 0, 0)` THEN THEN the spec throws naming the element and the value, rather than proceeding to compute against black",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the two landed policy files at `.spec/e2e-policy/` WHEN WHEN `e2e_surface_check.py --governed` and `coldboot_check.py --governed` are run against this spec THEN THEN both print `ok=true` and exit 0, with at least one `require_product_target_any` pattern matched inside an assertion region and no banned pattern anywhere",
      "test_tier": "unit",
      "verify": null,
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN GIVEN the line-length assertion fails WHEN WHEN its message is read THEN THEN it names MAXIMUM explicitly and prints the measured min, max and average, so a reader seeing an average near 43 does not conclude the gate is broken",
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
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-3",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/public-reader-first-screen.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/public-reader-first-screen.spec.ts --project=webkit --grep \"UC-READ-02/a-cold-reader-gets-what-who-and-when-inside-the-first-screen\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "",
      "maps_to_ac": "AC-1",
      "verify": "pnpm e2e:web"
    }
  ]
}
-->
