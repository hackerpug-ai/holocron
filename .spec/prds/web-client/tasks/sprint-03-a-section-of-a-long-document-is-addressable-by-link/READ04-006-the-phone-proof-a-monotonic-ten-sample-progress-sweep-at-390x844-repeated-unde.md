# READ04-006: The phone proof: a monotonic ten-sample progress sweep at 390x844, repeated under reduced motion, with the rail outside the measure and the desktop outline absent

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `frontend-designer` · **Type:** FEATURE · **Points:** 3 · **Wave:** E
> **Status:** ✅ Completed
> **Commit:** ef43255c7a7c33158d9e935f9606be46b92eca28 · **Priority:** P0
> **Proposed By:** `frontend-designer`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Prove, on the real built Worker at a real WebKit phone viewport, that a reader can tell how far through the document they are: a progress signal that starts near zero, ends near complete, never goes backwards across ten samples, survives `prefers-reduced-motion: reduce` unchanged, lives outside the reading measure, and is not accompanied by any desktop-only navigation furniture on the phone.

**Success state.** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"` passes against the built Worker, having recorded ten scaleX samples whose first is <= 0.02, whose last is >= 0.98, which never decrease, and whose fifth is >= 0.40; the identical ten-sample shape under `reducedMotion: 'reduce'`; `[data-reading-progress].closest('.typeset') === null` with the rail box wider than and starting left of `.typeset`; and `[data-document-outline]` present, `display: none`, contributing 0 px of height at 390x844. A screenshot of the mid-sweep phone view is attached.


## Critical constraints

**MUST**
- This task OWNS the locked edge flow `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`. Exactly one AC (AC-1) carries `primary: true` with that `flow_ref`, and the test title must be that flow id character-for-character, following the landed sprint-02 pattern at `packages/web/e2e/first-paint-cold-cache.spec.ts:78`.
- Read progress from the PAINTED value: `getComputedStyle(el).transform` parsed as the matrix's scaleX. The rail is a pure CSS scroll-driven animation with NO JavaScript state to read, so the painted fill is the only thing the reader actually sees.
- Run on the `webkit` project. Its `devices['iPhone 14']` descriptor IS 390x844 — the phone lane the scenario describes — and no third project may be added to `playwright.config.ts` (the harness constitution pins exactly two).

**NEVER**
- Never `test.skip(`, `test.fixme(` or `test.fail(`, and never a chromium-only fallback. All three are `banned_patterns` in `.spec/e2e-policy/surface.json`. A scroll-timeline surprise in WebKit is a FINDING to escalate, not a skip. (De-risked: see the measured evidence in `fixtures` — both engines support it and both survive reduced motion.)
- Never seed or manufacture state: no `addInitScript`, no `page.route` / `context.route`, no `localStorage.setItem`, no `?theme=`, no `storageState` path, no direct `INSERT INTO documents`. Every one is in `.spec/e2e-policy/coldboot.json`'s forbidden list.
- Never assert a colour, luminance or contrast oracle on `body`, `html`, `main`, `document` or `*` — `banned_success_oracles` in the surface policy.

**STRICTLY**
- The only writable path is `packages/web/e2e/reading-progress-phone.spec.ts`. No product file, no config file, no policy file.
- The 10 sample positions are evenly spaced from `scrollY 0` to `document.documentElement.scrollHeight - window.innerHeight`, inclusive of both ends — the scenario's own 'top to bottom' sweep, not 10 arbitrary offsets.

## Acceptance criteria

#### AC-1 — Ten samples, monotonic, near-zero at the top and near-complete at the end

> **PRIMARY:** yes · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the seeded `share-e2e-long` served by the built Worker in the WebKit iPhone-14 context (390x844), with `[data-reading-progress]` present
**WHEN** the page is scrolled to 10 evenly spaced positions from `scrollY 0` to the document end and the fill's computed transform is parsed as scaleX at each
**THEN** the first sample is <= 0.02, the last is >= 0.98, the series never decreases, and the fifth sample is >= 0.40 — a real ramp, not a constant

- **TEST_FILE:** `packages/web/e2e/reading-progress-phone.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-READ04-006-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the rail is a static bar with no scroll timeline bound — every sample would read the same value (the scenario's own negative control)",
      "progress is a hardcoded percentage rather than computed from scroll position",
      "`data-reading-progress` is absent, so the sweep finds 0 elements and cannot be faked into passing",
      "the sweep reads an attribute or a JS variable instead of the painted `transform`, which would pass against a rail that renders nothing"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-phone-390",
      "action": {
        "actor": "user",
        "steps": [
          "Open `/d/share-e2e-long` on the built Worker at 390x844 in WebKit",
          "Scroll to 10 evenly spaced positions from `scrollY 0` to `scrollHeight - innerHeight`, settling at each",
          "At each position read `getComputedStyle('[data-reading-progress]').transform` and parse the matrix's scaleX",
          "Capture a screenshot at the mid-document sample with the rail painted"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly `1` element matches `[data-reading-progress]`",
          "`10` samples are collected",
          "sample 1 is `<= 0.02` (measured `0`)",
          "sample 10 is `>= 0.98` (measured `0.9999` in WebKit, `1` in Chromium)",
          "sample 5 is `>= 0.40` (measured `0.444`) — the non-degenerate mid-ramp value",
          "every adjacent pair satisfies `s[i+1] >= s[i]` across all 10 samples",
          "the number of DISTINCT values in the series is `>= 8`"
        ],
        "must_not_observe": [
          "`0` progress elements on the page",
          "a progress value that never changes across the 10 samples (all 10 identical)",
          "a first sample above `0.02`",
          "a last sample below `0.98`",
          "any adjacent pair where `s[i+1] < s[i]`"
        ]
      }
    }
  ]
}
```
</details>

#### AC-2 — The identical sweep survives prefers-reduced-motion: reduce

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit with reducedMotion: 'reduce'
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** a SECOND WebKit iPhone-14 context created with `reducedMotion: 'reduce'`, in which `tokens.css:445` forces `animation-duration: 0.01ms !important` onto every element including the rail fill
**WHEN** the identical 10-position sweep is repeated in that context
**THEN** the same ten-sample shape is observed — first <= 0.02, last >= 0.98, non-decreasing, >= 8 distinct values — proving the rail is a position indicator that reduced motion does not remove

- **TEST_FILE:** `packages/web/e2e/reading-progress-phone.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-READ04-006-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit with reducedMotion: 'reduce'",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the rail is removed entirely under reduced motion, leaving 0 signal (the scenario's own negative control)",
      "someone wraps `.reading-progress-rail-fill` in a `@media (prefers-reduced-motion: reduce)` block that sets `animation: none`, collapsing the series to ten zeroes",
      "the blanket `animation-duration: 0.01ms !important` were to apply to a progress-based timeline, collapsing the series to ten ones",
      "the reduce sweep silently reuses the first context instead of a genuinely reduced-motion one — asserted directly by checking the media query matches"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-phone-390-reduce",
      "action": {
        "actor": "user",
        "steps": [
          "Create a second WebKit iPhone-14 context with `reducedMotion: 'reduce'` and no storage state",
          "Open `/d/share-e2e-long` on the built Worker and confirm the reduce media query matches",
          "Repeat the identical 10-position sweep and record the series"
        ]
      },
      "end_state": {
        "must_observe": [
          "`matchMedia('(prefers-reduced-motion: reduce)').matches` is `true`",
          "`getComputedStyle('[data-reading-progress]').animationDuration` is `0.00001s` — the blanket override IS applied and the rail still tracks",
          "`10` samples, first `<= 0.02`, last `>= 0.98` (measured `0` and `0.9999`)",
          "sample 5 is `>= 0.40` (measured `0.444`)",
          "every adjacent pair satisfies `s[i+1] >= s[i]`, and the series has `>= 8` distinct values"
        ],
        "must_not_observe": [
          "`0` progress elements on the page under reduce",
          "a series of ten identical values under reduce",
          "a series where every sample is `1` (the duration-collapse signature)",
          "a series where every sample is `0` (the animation-removed signature)",
          "`matchMedia('(prefers-reduced-motion: reduce)').matches` returning `false` in the second context"
        ]
      }
    }
  ]
}
```
</details>

#### AC-3 — The rail is chrome, not column: it lives outside the reading measure

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the loaded phone page with the rail painted
**WHEN** the rail's ancestry and box are compared against `.typeset`
**THEN** `[data-reading-progress].closest('.typeset')` is null and `.closest('.measure')` is null, its box is wider than `.typeset`'s and starts strictly left of it

- **TEST_FILE:** `packages/web/e2e/reading-progress-phone.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-READ04-006-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the rail is moved inside `.typeset` or `.measure`, which is the scenario's `must_not_observe` 'the progress rail rendered inside the reading measure'",
      "the rail is constrained to the measure width, so it stops being a page-edge indicator",
      "the assertion is made against `.reading-column` (which computes rgba(0,0,0,0) and is NOT a legal product target) instead of `.typeset`",
      "the rail element is removed from the page entirely, so 0 elements match the hook and the geometry comparison has nothing to grade"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-phone-390",
      "action": {
        "actor": "user",
        "steps": [
          "On the loaded phone page, walk `[data-reading-progress]`'s ancestor chain",
          "Measure its bounding box and `.typeset`'s bounding box"
        ]
      },
      "end_state": {
        "must_observe": [
          "`[data-reading-progress].closest('.typeset')` is `null`",
          "`[data-reading-progress].closest('.measure')` is `null`",
          "the rail box width is `390` — the full viewport",
          "`.typeset`'s box width is `<= 360` at this viewport (the PRD's ~350px content inside a 20px gutter)",
          "the rail box `left` is `0` and is strictly less than `.typeset`'s `left`"
        ],
        "must_not_observe": [
          "a non-null `closest('.typeset')` result",
          "a rail box width equal to `.typeset`'s box width",
          "a rail `left` greater than or equal to `.typeset`'s `left`",
          "`0` elements matching `.typeset`"
        ]
      }
    }
  ]
}
```
</details>

#### AC-4 — No desktop furniture on the phone: the >=1440px outline computes display:none and adds zero height

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **FLOW_REF:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** READ04-002's `[data-document-outline]` nav, CSS-gated to the >=1440px gutter track
**WHEN** the phone page is loaded at 390x844
**THEN** exactly one `[data-document-outline]` element exists, its computed `display` is `none`, and its bounding box height is `0` — so nothing new sits between the provenance band and the first line of prose

- **TEST_FILE:** `packages/web/e2e/reading-progress-phone.spec.ts`
- **TEST_FUNCTION:** `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-READ04-006-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "READ04-002 mounts the outline in the flow at every viewport, pushing the first line of prose below the fold on the phone",
      "the outline is merely `visibility: hidden` or `opacity: 0`, leaving its 14 links in the accessibility tree and its height in the flow",
      "READ04-002 ships a server-side viewport branch so the element is absent from the phone DOM — the count assertion would read 0 and this AC would fail loudly rather than silently pass"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-phone-390",
      "action": {
        "actor": "user",
        "steps": [
          "Load `/d/share-e2e-long` at 390x844 in WebKit",
          "Query `[data-document-outline]`, read its computed `display`, and measure its bounding box"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly `1` element matches `[data-document-outline]`",
          "its computed `display` is exactly `\"none\"`",
          "its bounding-box height is `0`",
          "`.typeset` still resolves to exactly `1` element and its first paragraph's box top is within the first `844` px of the page"
        ],
        "must_not_observe": [
          "`0` elements matching `[data-document-outline]`",
          "a computed `display` of `block`, `flex` or `grid` at 390x844",
          "a bounding-box height greater than `0`",
          "an outline exposing 14 visible links at this viewport"
        ]
      }
    }
  ]
}
```
</details>

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | Exactly one `[data-reading-progress]` element exists and ten scaleX samples are collected from its painted transform. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"` |
| TC-2 | Sample 1 <= 0.02, sample 10 >= 0.98, sample 5 >= 0.40, no adjacent pair decreases, and the series carries at least 8 distinct values. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"` |
| TC-3 | In a `reducedMotion: 'reduce'` context the reduce media query matches, `animationDuration` reads `0.00001s`, and the ten-sample shape is unchanged. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"` |
| TC-4 | `[data-reading-progress].closest('.typeset')` and `.closest('.measure')` are both null; the rail box is 390 wide at left 0 while `.typeset` is at most 360 wide and starts right of it. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"` |
| TC-5 | `[data-document-outline]` resolves to exactly 1 element with computed `display: none` and a bounding-box height of 0 at 390x844. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are"` |
| TC-6 | The governed surface and coldboot checkers pass on the new spec. | AC-1 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/reading-progress-phone.spec.ts --policy .spec/e2e-policy/surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/reading-progress-phone.spec.ts --policy .spec/e2e-policy/coldboot.json --governed` |
| TC-7 | The spec contains zero occurrences of `test.skip(`, `test.fixme(`, `test.fail(`, `addInitScript(`, `page.route(` and `context.route(`. | AC-2 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/reading-progress-phone.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## Reading list

- `packages/web/e2e/first-paint-cold-cache.spec.ts` (40-80) — PRIMARY PATTERN — the landed sprint-02 flow-owning spec. `const BASE_URL = (process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8788')`, `test.use({ viewport: { width: 390, height: 844 }, ... })`, and the test title that IS the locked flow id character-for-character.
- `packages/web/app/globals.css` (132-152) — The rail's scroll-driven animation and its explicit doc comment that it is 'deliberately not wrapped in a reduced-motion query: this is a position indicator, not decoration'. This is the contract AC-2 pins.
- `packages/web/styles/tokens.css` (319-345, 445-454) — `.measure` / `.typeset` (AC-3's comparison target) and the blanket reduced-motion block whose `animation-duration: 0.01ms !important` AC-2 proves harmless to a progress-based timeline.
- `packages/web/e2e/reading-grid.spec.ts` (47-110) — `artifactDir(suite)` for run-scoped artifacts under the untracked `.tmp/e2e-web/run-artifacts/` tree, `attachScreenshot`, and the shared viewport constants. Shape, not content.
- `.spec/scenarios/UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are.scenario.md` (whole file) — The locked edge scenario. Every must_observe, must_not_observe and negative_control in this task is taken from it. Read it; do not edit it (operator ruling 3).

## Guardrails

**WRITE-ALLOWED**
- packages/web/e2e/reading-progress-phone.spec.ts (NEW)

**WRITE-PROHIBITED**
- packages/web/components/ReadingProgressRail.tsx — READ04-003 owns the `data-reading-progress` hook. If it is missing or wrong, escalate; do not add it here.
- packages/web/components/molecules/TableOfContents.tsx and packages/web/components/screens/PublicReaderScreen.tsx — READ04-002 owns the outline and its placement.
- packages/web/app/globals.css and packages/web/styles/tokens.css — this task proves the CSS contract, it does not change it.
- packages/web/playwright.config.ts — the harness constitution pins exactly two projects; no third, no `webServer` block.
- .spec/scenarios/**, .spec/e2e-policy/** — locked inputs. A spec that needs a policy amendment to pass is a finding, not a policy edit.
- Any file not explicitly listed in write_allowed.

## Design

**References**
- .spec/scenarios/UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are.scenario.md — the locked oracle
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:381 — reduced motion: 'ONE documented carve-out ... the rail is STILL PRESENT'
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:118 — phone geometry: 20px gutter, ~350px content at a 390px viewport
- packages/web/components/ReadingProgressRail.tsx doc comment — the rail as position indicator, not decoration
- frontend-designer DESIGN-009 (adopted by READ04-002) — the outline is absolute in the >=1440px left gutter and `display: none` below it

**Interaction notes.** The phone reader's whole orientation is two things: the 3px rail at the top edge, and the provenance band's `25 min · 4,924 words`. This spec grades exactly that. It reads the PAINTED value because there is nothing else to read — the rail is a pure CSS scroll-driven animation with no JavaScript state, so `getComputedStyle(el).transform` parsed as the matrix's scaleX is the same number the reader's eye sees. Ten evenly spaced samples from the top of the document to its end give a shape, not a snapshot: a static bar reads the same value ten times, a hardcoded percentage never moves, and a broken timeline pins to 0 or 1 — all three die on the monotonic ramp. The reduced-motion repeat is not a nicety: `tokens.css:445` sets `animation-duration: 0.01ms !important` on `*`, and the whole question is whether that collapses a scroll timeline. It does not (measured, both engines), so the carve-out holds and the rail stays a position indicator. The last two assertions are the chrome-vs-column rule seen from the phone: the rail belongs to the page edge, never inside the measure; and the >=1440px outline must be nowhere near the first screen, so nothing new comes between the provenance band and the first line of prose.

**Pattern.** Grade the painted value, not the state: for a declarative CSS mechanism with no JavaScript to inspect, the computed style IS the product's output, and a monotonic multi-sample series is the un-fakeable shape.

**Pattern source.** `packages/web/e2e/first-paint-cold-cache.spec.ts — the landed sprint-02 flow-owning spec: one test titled with the locked flow id, a fail-open-to-127.0.0.1 base URL, `test.use` for the phone viewport, and two independent witnesses for one claim.`

**Anti-pattern.** Do NOT bind to `.reading-progress-rail-fill` — it is a styling class and a restyle would silently kill the measurement, which is precisely why READ04-003 exists. Do NOT settle for `expect(rail).toBeVisible()`: a static bar is visible. Do NOT assert on `.reading-column` (it computes rgba(0,0,0,0) and is excluded from the policy's product targets) or on `body`/`html`/`document`. Do NOT sample fewer than ten positions or use `page.mouse.wheel` without settling — an unsettled read is the flake this suite's run-once policy refuses to absorb.

## Verification gates

- Gate 1 — RED first, before READ04-003 lands: run the spec against HEAD and capture the failure. `[data-reading-progress]` does not exist today, so AC-1 fails on a 0-element locator, and `[data-document-outline]` does not exist either, so AC-4 fails on a 0-count. Both failures are recorded as `red_proof`. A spec green before its dependencies land is decorative.
- Gate 2 — the flow binds exactly: the test title equals `UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are` character-for-character, and the AC `verify` string equals the locked `run_cmd` in `human-flows.json` byte-for-byte.
- Gate 3 — governed policies bite: `e2e_surface_check.py --governed` prints `surface_ok=true` and `coldboot_check.py --governed` prints `coldboot_ok=true`, both exit 0.
- Gate 4 — evidence captured: the screenshot named in `flow_execution.artifact` exists after a green run and shows the rail partially filled at a mid-document sample, not an empty page.
- Gate 5 — scope: `git diff --name-only` contains exactly one path, `packages/web/e2e/reading-progress-phone.spec.ts`.
- Gate 6 — no skips: the spec contains zero `test.skip(`, `test.fixme(`, `test.fail(`. A WebKit surprise is escalated to the sprint, never absorbed by the spec.

## Capability & boundary

- **touches_capabilities:** —
- **provides:** ["UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are — the sprint's edge flow proof, primary-owned here", 'packages/web/e2e/reading-progress-phone.spec.ts: the ten-sample monotonic pin, the reduced-motion repeat, the rail-outside-the-measure pin and the phone-side chrome-vs-column pin', "the locked scenario's required screenshot artifact"]
- **consumes:** ["READ04-003's `data-reading-progress` attribute on the scroll-driven fill element (Wave A)", "READ04-002's `[data-document-outline]` nav, CSS-gated to >=1440px (Wave C)", ".reading-progress-rail-fill's scroll-driven animation in app/globals.css:147-152", 'the seeded document share-e2e-long (PLAT-005, landed in sprint 02)']

**Boundary contracts**
- READ04-006 reads progress ONLY through `[data-reading-progress]`, never through `.reading-progress-rail-fill`. READ04-003 owns that attribute and must not bind any CSS rule to it, so a restyle can never silently kill the measurement hook.
- READ04-006 asserts `[data-document-outline]` resolves to exactly ONE element whose computed `display` is `none` at 390x844. READ04-002 must therefore ship the outline as a CSS-gated element (present in the DOM at every viewport, hidden below 1440px), not as a viewport-conditional render — a server-side `width >= 1440` branch would make this assertion unwritable.
- The rail element must remain a sibling of `.reading-column`, never a descendant of `.typeset` or `.measure`. Any task that moves it inside the reading column turns this spec red, which is the intended alarm.
- This task writes NO product code. If an assertion cannot pass, the finding is escalated to the owning task (READ04-002 or READ04-003) — it is never fixed by relaxing the assertion.

## Coding standards

- One test, titled with the locked flow id; the four ACs are four assertion blocks inside it, mirroring the landed sprint-02 pattern where one flow test carries the whole oracle.
- `const BASE_URL = (process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8788').replace(/\/+$/, '')` — the package's existing base-URL idiom; never assign `E2E_BASE_URL` inside the spec (it is a banned pattern in both policies).
- Artifacts through `artifactDir('READ04-006')` so captures land in the untracked `.tmp/e2e-web/run-artifacts/` tree and never dirty `git status`.
- Parse scaleX defensively: `transform === 'none'` means the animation has not applied and must be treated as a failure to investigate, not silently coerced to 1.
- Settle each scroll position before reading (an explicit wait or a `requestAnimationFrame`-based settle), and read every sample through `getComputedStyle`, never a cached handle.
- Biome formatting; no `@ts-nocheck` — `@playwright/test` is provisioned in this package today.

## Dependencies

- **depends_on:** ['READ04-003', 'READ04-002']
- **blocks:** —

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ04-006",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "share-e2e-long-phone-390": {
      "description": "`share-e2e-long` published from the committed long-form fixture (PLAT-005, landed) and served by the BUILT vinext Worker on `http://127.0.0.1:8788`, opened in a Playwright WebKit context using `devices['iPhone 14']` (390x844) with an empty storage state. The rendered page carries READ04-003's `[data-reading-progress]` fill element and READ04-002's `[data-document-outline]` nav.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-long` prints `200`",
        "`document.documentElement.scrollHeight - window.innerHeight` is greater than `16880` — more than 20 viewports of 844 px, which is the scenario's own start_state record",
        "`document.querySelectorAll('[data-reading-progress]').length` is `1` (READ04-003) and `document.querySelectorAll('[data-document-outline]').length` is `1` (READ04-002)",
        "MEASURED AT HEAD on Playwright 1.62.1 against an equivalent scroll-timeline page: WebKit iPhone-14 reports `CSS.supports('animation-timeline','scroll(root block)')` true, `animation-duration` `auto`, and the ten-sample sweep `[0, 0.111, 0.222, 0.333, 0.444, 0.556, 0.667, 0.778, 0.889, 0.9999]`"
      ]
    },
    "share-e2e-long-phone-390-reduce": {
      "description": "The identical document, Worker and WebKit iPhone-14 viewport, in a SECOND context created with `reducedMotion: 'reduce'`, so `tokens.css:445`'s blanket `animation-duration: 0.01ms !important` applies to every element including the rail fill.",
      "seed_method": "cli",
      "records": [
        "`matchMedia('(prefers-reduced-motion: reduce)').matches` is `true` in this context",
        "`getComputedStyle(document.querySelector('[data-reading-progress]')).animationDuration` prints `0.00001s` — the blanket override IS applied to the rail",
        "MEASURED AT HEAD on Playwright 1.62.1: the sweep is UNCHANGED under reduce — WebKit iPhone-14 `[0, 0.111, 0.222, 0.333, 0.444, 0.556, 0.667, 0.778, 0.889, 0.9999]`, Chromium 390x844 `[0, 0.1111, 0.2222, 0.3333, 0.4444, 0.5556, 0.6667, 0.7778, 0.8889, 1]`. A progress-based (scroll) timeline ignores the time duration, so the carve-out in ReadingProgressRail's doc comment holds in both engines without a product change."
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded `share-e2e-long` served by the built Worker in the WebKit iPhone-14 context (390x844) with `[data-reading-progress]` present WHEN the page is scrolled to 10 evenly spaced positions from scrollY 0 to the document end and the fill's computed transform is parsed as scaleX at each THEN the first sample is <= 0.02, the last is >= 0.98, the series never decreases, and the fifth sample is >= 0.40",
      "flow_ref": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "test_file": "packages/web/e2e/reading-progress-phone.spec.ts",
      "test_function": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-READ04-006-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the rail is a static bar with no scroll timeline bound — every sample would read the same value (the scenario's own negative control)",
            "progress is a hardcoded percentage rather than computed from scroll position",
            "`data-reading-progress` is absent, so the sweep finds 0 elements and cannot be faked into passing",
            "the sweep reads an attribute or a JS variable instead of the painted `transform`, which would pass against a rail that renders nothing"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-phone-390",
            "action": {
              "actor": "user",
              "steps": [
                "Open `/d/share-e2e-long` on the built Worker at 390x844 in WebKit",
                "Scroll to 10 evenly spaced positions from `scrollY 0` to `scrollHeight - innerHeight`, settling at each",
                "At each position read `getComputedStyle('[data-reading-progress]').transform` and parse the matrix's scaleX",
                "Capture a screenshot at the mid-document sample with the rail painted"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly `1` element matches `[data-reading-progress]`",
                "`10` samples are collected",
                "sample 1 is `<= 0.02` (measured `0`)",
                "sample 10 is `>= 0.98` (measured `0.9999` in WebKit, `1` in Chromium)",
                "sample 5 is `>= 0.40` (measured `0.444`) — the non-degenerate mid-ramp value",
                "every adjacent pair satisfies `s[i+1] >= s[i]` across all 10 samples",
                "the number of DISTINCT values in the series is `>= 8`"
              ],
              "must_not_observe": [
                "`0` progress elements on the page",
                "a progress value that never changes across the 10 samples (all 10 identical)",
                "a first sample above `0.02`",
                "a last sample below `0.98`",
                "any adjacent pair where `s[i+1] < s[i]`"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN a second WebKit iPhone-14 context created with `reducedMotion: 'reduce'`, in which tokens.css:445 forces `animation-duration: 0.01ms !important` onto the rail fill WHEN the identical 10-position sweep is repeated THEN the same ten-sample shape is observed — first <= 0.02, last >= 0.98, non-decreasing, >= 8 distinct values",
      "flow_ref": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "test_file": "packages/web/e2e/reading-progress-phone.spec.ts",
      "test_function": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit with reducedMotion: 'reduce'",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-READ04-006-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit with reducedMotion: 'reduce'",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the rail is removed entirely under reduced motion, leaving 0 signal (the scenario's own negative control)",
            "someone wraps `.reading-progress-rail-fill` in a `@media (prefers-reduced-motion: reduce)` block that sets `animation: none`, collapsing the series to ten zeroes",
            "the blanket `animation-duration: 0.01ms !important` were to apply to a progress-based timeline, collapsing the series to ten ones",
            "the reduce sweep silently reuses the first context instead of a genuinely reduced-motion one — asserted directly by checking the media query matches"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-phone-390-reduce",
            "action": {
              "actor": "user",
              "steps": [
                "Create a second WebKit iPhone-14 context with `reducedMotion: 'reduce'` and no storage state",
                "Open `/d/share-e2e-long` on the built Worker and confirm the reduce media query matches",
                "Repeat the identical 10-position sweep and record the series"
              ]
            },
            "end_state": {
              "must_observe": [
                "`matchMedia('(prefers-reduced-motion: reduce)').matches` is `true`",
                "`getComputedStyle('[data-reading-progress]').animationDuration` is `0.00001s` — the blanket override IS applied and the rail still tracks",
                "`10` samples, first `<= 0.02`, last `>= 0.98` (measured `0` and `0.9999`)",
                "sample 5 is `>= 0.40` (measured `0.444`)",
                "every adjacent pair satisfies `s[i+1] >= s[i]`, and the series has `>= 8` distinct values"
              ],
              "must_not_observe": [
                "`0` progress elements on the page under reduce",
                "a series of ten identical values under reduce",
                "a series where every sample is `1` (the duration-collapse signature)",
                "a series where every sample is `0` (the animation-removed signature)",
                "`matchMedia('(prefers-reduced-motion: reduce)').matches` returning `false` in the second context"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the loaded phone page with the rail painted WHEN the rail's ancestry and box are compared against `.typeset` THEN `closest('.typeset')` and `closest('.measure')` are both null, the rail box is 390 wide at left 0, and `.typeset` is at most 360 wide and starts right of it",
      "flow_ref": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "test_file": "packages/web/e2e/reading-progress-phone.spec.ts",
      "test_function": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-READ04-006-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the rail is moved inside `.typeset` or `.measure`, which is the scenario's `must_not_observe` 'the progress rail rendered inside the reading measure'",
            "the rail is constrained to the measure width, so it stops being a page-edge indicator",
            "the assertion is made against `.reading-column` (which computes rgba(0,0,0,0) and is NOT a legal product target) instead of `.typeset`",
            "the rail element is removed from the page entirely, so 0 elements match the hook and the geometry comparison has nothing to grade"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-phone-390",
            "action": {
              "actor": "user",
              "steps": [
                "On the loaded phone page, walk `[data-reading-progress]`'s ancestor chain",
                "Measure its bounding box and `.typeset`'s bounding box"
              ]
            },
            "end_state": {
              "must_observe": [
                "`[data-reading-progress].closest('.typeset')` is `null`",
                "`[data-reading-progress].closest('.measure')` is `null`",
                "the rail box width is `390` — the full viewport",
                "`.typeset`'s box width is `<= 360` at this viewport (the PRD's ~350px content inside a 20px gutter)",
                "the rail box `left` is `0` and is strictly less than `.typeset`'s `left`"
              ],
              "must_not_observe": [
                "a non-null `closest('.typeset')` result",
                "a rail box width equal to `.typeset`'s box width",
                "a rail `left` greater than or equal to `.typeset`'s `left`",
                "`0` elements matching `.typeset`"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN READ04-002's `[data-document-outline]` nav, CSS-gated to the >=1440px gutter track WHEN the phone page is loaded at 390x844 THEN exactly one such element exists, its computed `display` is `none`, and its bounding-box height is 0",
      "flow_ref": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "test_file": "packages/web/e2e/reading-progress-phone.spec.ts",
      "test_function": "UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-READ04-006-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "READ04-002 mounts the outline in the flow at every viewport, pushing the first line of prose below the fold on the phone",
            "the outline is merely `visibility: hidden` or `opacity: 0`, leaving its 14 links in the accessibility tree and its height in the flow",
            "READ04-002 ships a server-side viewport branch so the element is absent from the phone DOM — the count assertion would read 0 and this AC would fail loudly rather than silently pass"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-phone-390",
            "action": {
              "actor": "user",
              "steps": [
                "Load `/d/share-e2e-long` at 390x844 in WebKit",
                "Query `[data-document-outline]`, read its computed `display`, and measure its bounding box"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly `1` element matches `[data-document-outline]`",
                "its computed `display` is exactly `\"none\"`",
                "its bounding-box height is `0`",
                "`.typeset` still resolves to exactly `1` element and its first paragraph's box top is within the first `844` px of the page"
              ],
              "must_not_observe": [
                "`0` elements matching `[data-document-outline]`",
                "a computed `display` of `block`, `flex` or `grid` at 390x844",
                "a bounding-box height greater than `0`",
                "an outline exposing 14 visible links at this viewport"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "Exactly one `[data-reading-progress]` element exists and ten scaleX samples are collected from its painted transform.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Sample 1 <= 0.02, sample 10 >= 0.98, sample 5 >= 0.40, no adjacent pair decreases, and the series carries at least 8 distinct values.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "In a `reducedMotion: 'reduce'` context the reduce media query matches, `animationDuration` reads `0.00001s`, and the ten-sample shape is unchanged.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "`[data-reading-progress].closest('.typeset')` and `.closest('.measure')` are both null; the rail box is 390 wide at left 0 while `.typeset` is at most 360 wide and starts right of it.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "`[data-document-outline]` resolves to exactly 1 element with computed `display: none` and a bounding-box height of 0 at 390x844.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/reading-progress-phone.spec.ts --project=webkit --grep \"UC-READ-04/a-phone-reader-can-tell-how-far-through-a-long-document-they-are\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The governed surface and coldboot checkers pass on the new spec.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/reading-progress-phone.spec.ts --policy .spec/e2e-policy/surface.json --governed && python3 ~/Projects/brain/tools/e2e-surface/coldboot_check.py --test packages/web/e2e/reading-progress-phone.spec.ts --policy .spec/e2e-policy/coldboot.json --governed"
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The spec contains zero occurrences of `test.skip(`, `test.fixme(`, `test.fail(`, `addInitScript(`, `page.route(` and `context.route(`.",
      "maps_to_ac": "AC-2",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/reading-progress-phone.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    }
  ]
}
-->

## Amendments

### Amendment 1 (cycle 1, 2026-09-08) — AC-3's `.typeset <= 360px` literal is stale against DESIGN-006's shipped phone measure

**Original criterion.** At 390x844, `.typeset`'s bounding box is at most 360px wide and the rail's
left edge is strictly less than `.typeset`'s left edge.

**Probe evidence (implementer cycle 1, measured on the real built Worker).** `.typeset` is the
reading grid CONTAINER: its box is the full 390px viewport and its `gridTemplateColumns` carries
the measure track `[measure-start] min(var(--measure), 100% - 2*var(--gutter)) [measure-end]`,
which resolves to 382px at 390px (gutter 4px each side). `packages/web/styles/tokens.css:138-148`
records why: DESIGN-006 (sprint 02, reviewed and landed) deliberately bought the phone column back
from 350px to ~382px because 350px pinned the longest full body-prose line exactly on the
45-character floor. The 360px literal in this task and in gate step 21 predates that decision.

**Replacement real criterion.** At 390x844: the rail element's box spans the full viewport
(width 390, left 0); the prose measure track — the grid column that contains the body prose,
derived from `.typeset`'s own computed `gridTemplateColumns` and equal to
`min(var(--measure), 100% - 2*var(--gutter))` — is strictly narrower than the viewport, strictly
right of the rail's left edge, and symmetric with the shipped gutter (4px at 390px, measured
382px). No assertion is relaxed: the rail-vs-prose relationship is asserted exactly, against the
element that actually carries the measure. Assumption recorded per the two-honest-options rule:
keeping DESIGN-006's real 382px measure over re-narrowing prose to satisfy a stale literal.
