# DESIGN-010: The anchor affordance at both pointer types: keep the coarse-pointer glyph and give it the 44px floor it never had

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `frontend-designer` · **Type:** DESIGN · **Points:** 2 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** 6d2b41982caa15291fe57981c03d8e22a87f6dca · **Priority:** P1
> **Proposed By:** `frontend-designer`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Give the heading anchor a >=44x44 CSS px hit area wherever the pointer is coarse, without changing one pixel of its appearance where the pointer is fine, and without the component ever ceasing to be a zero-JavaScript `<a href>`.

**Success state.** On the built Worker at a 390x844 WebKit iPhone-14 context, all 14 `.typeset h2 a[href^="#"]` anchors on `/d/share-e2e-long` measure at least 44 x 44 CSS px and compute `opacity: 0.6`; on Chromium Desktop at 1440px each measures under 44 px in both axes, computes `opacity: 0` at rest and reveals on hover; `pnpm --filter @holocron/web verify:public-tree` still exits 0 with `error.tsx` the only client-directive file; and the PRD's truncated line 383 is quoted, unresolved, in the PR body with zero `.spec/prds/` files touched.


## Dark task

> DARK: no human gate step exercises DESIGN-010 this sprint. The 44x44 floor serves the phone reader, for whom the always-dim `#` beside a heading is the ONLY route to a section address — no product JavaScript writes a clipboard on the public tree, so a long-press on that glyph is the whole affordance, and at 17 x 32 CSS px it is too small to hit reliably. Nothing in the locked flow set covers tap-target geometry or touch activation: all seven `.spec/scenarios/UC-READ-04/` files were checked and none mentions either, the core scenario pins `Open the public page at 1440px, hover the heading` — hover is fine-pointer, and the edge flow's subject is the progress rail, which merely shares the 390x844 viewport. So `flow_ref` is null on all four ACs, and binding these steps through READ04-005's `depends_on` closure was refused: that spec runs `--project=chromium` at 1440x900 where `(pointer: coarse)` is never evaluated, so the closure would report the steps covered while no assertion in that flow could fail if the floor regressed. An honest gap beats a green closure over an unexercised path. The requirement is not speculative: `07-ui-infrastructure.md:383` sets `>=44x44 CSS px (--tap-min)` and names this task's exact method, and `packages/web/components/Citation.tsx:17-22` already documents the same floor as a live constraint it could not meet. Dark means unexercised by a human step, NOT untested: DESIGN-010 keeps its own automated proof — four e2e ACs in `packages/web/e2e/heading-anchor-tap-target.spec.ts` against the built Worker and the seeded `share-e2e-long`, all passing `validate_scenario.py` clean. It stops being dark the moment a scenario names touch.

## Critical constraints

**MUST**
- FLAG, DO NOT RESOLVE, the PRD contradiction. `07-ui-infrastructure.md:383` is truncated mid-word in the source file ('at coarse pointers no gl') and, read to its apparent end, forbids the very glyph this task keeps and sizes. HeadingAnchor's own doc comment decided the opposite, and no product JavaScript writes a clipboard on this tree — so removing the coarse glyph leaves a phone reader with NO route to a section address at all. Record the contradiction verbatim in the PR body and in HeadingAnchor's doc comment, name the file and line, and leave the ruling to the PRD authority.
- Prove the floor at `(pointer: coarse)`, which the pinned `webkit` project already reports true: measured at HEAD on Playwright 1.62.1, `devices['iPhone 14']` gives `matchMedia('(pointer: coarse)').matches === true`, `(hover: none) === true`, and the un-floored anchor box measures 17 x 32 CSS px against a faithful replica of `.typeset h2`. No config change and no third project is needed.

**NEVER**
- Never edit any file under `.spec/prds/**` to make the contradiction go away. `git diff --name-only` must contain zero paths under `.spec/prds/`.
- Never add `"use client"`, a React hook, an event handler, or a clipboard call to this component or any file it imports.
- Never use `test.skip(`, `test.fixme(` or `test.fail(` in the new spec — all three are `banned_patterns` in `.spec/e2e-policy/surface.json` and a coarse-pointer engine that surprises you is a finding, not a skip.

**STRICTLY**
- Only the three paths in `guardrails.write_allowed` may change. `DocumentBody.tsx`, `tokens.css`, and `PublicReaderScreen.tsx` are all owned by other tasks this sprint.
- `--tap-min` is consumed, never redefined. It already reads `44px` at `styles/tokens.css:150`; a hardcoded `44px` literal in the component is a review failure.

## Acceptance criteria

#### AC-1 — Every heading anchor clears the 44px tap floor at coarse pointers

> **PRIMARY:** yes · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the seeded `share-e2e-long` served by the built Worker and opened in the pinned WebKit iPhone-14 context (390x844), where `(pointer: coarse)` matches
**WHEN** every `.typeset h2 a[href^="#"]` element's `getBoundingClientRect()` is measured
**THEN** all 14 anchors report `width >= 44` and `height >= 44`, and the smallest of the 14 is still `>= 44` in both axes

- **TEST_FILE:** `packages/web/e2e/heading-anchor-tap-target.spec.ts`
- **TEST_FUNCTION:** `DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-DESIGN-010-1",
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the `pointer-coarse:min-w-[var(--tap-min)]` / `min-h-[var(--tap-min)]` utilities are removed and the bare 17 x 32 text glyph returns",
      "the floor is applied unconditionally instead of under `(pointer: coarse)`, which would also fail AC-2's fine-pointer control",
      "`--tap-min` is replaced by a literal that resolves to less than 44px, or the token is dropped so the arbitrary value resolves to nothing",
      "HeadingAnchor stops rendering at coarse pointers entirely (the truncated-line-383 reading), leaving 0 anchors to measure",
      "the spec measures a static Storybook frame or a `page.setContent` fixture instead of the Worker-served seeded document"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-coarse-390",
      "action": {
        "actor": "user",
        "steps": [
          "Open `/d/share-e2e-long` on the built Worker in the WebKit iPhone-14 context",
          "Collect `getBoundingClientRect()` for every `.typeset h2 a[href^=\"#\"]` element",
          "Capture a full-page screenshot of the first screen with the anchors in place"
        ]
      },
      "end_state": {
        "must_observe": [
          "`matchMedia('(pointer: coarse)').matches` is `true`",
          "exactly `14` elements match `.typeset h2 a[href^=\"#\"]`",
          "the MINIMUM width across those 14 boxes is `>= 44` (target 44, today 17)",
          "the MINIMUM height across those 14 boxes is `>= 44` (target 44, today 32)",
          "`a[href=\"#memory-bandwidth-the-quiet-ceiling\"]` resolves to exactly `1` element and is one of the 14 measured"
        ],
        "must_not_observe": [
          "`0` elements matching `.typeset h2 a[href^=\"#\"]`",
          "any anchor box narrower than `44` px",
          "any anchor box shorter than `44` px",
          "a computed `min-width` of `auto` on the anchor while `(pointer: coarse)` matches"
        ]
      }
    }
  ]
}
```
</details>

#### AC-2 — The fine-pointer inline glyph is untouched, so the floor never leaks into the measure

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real Chromium
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the same seeded document opened in Chromium Desktop at 1440x900, where `(pointer: fine)` matches and `(pointer: coarse)` does not
**WHEN** the first `.typeset h2 a[href^="#"]` is measured at rest, and then the heading is hovered
**THEN** at rest the anchor box is under 44px in BOTH axes and computes `opacity: 0`; on hover it computes `opacity: 1` with the SAME box, and the parent `h2`'s own bounding box is byte-identical before and after the change

- **TEST_FILE:** `packages/web/e2e/heading-anchor-tap-target.spec.ts`
- **TEST_FUNCTION:** `DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=chromium --grep "DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-DESIGN-010-2",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the min-size utilities are applied unconditionally rather than under `pointer-coarse:`, growing the desktop glyph to a 44px block inside the reading measure",
      "the hover-reveal classes are dropped so the glyph is permanently visible at fine pointers",
      "the anchor is switched from `inline-flex` to a block-level box and pushes the heading's baseline",
      "the `pointer-coarse:` prefix is removed so the min-size utilities apply at every pointer type, or the anchor is replaced by a static decorative span with no href and nothing measurable is left"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-fine-1440",
      "action": {
        "actor": "user",
        "steps": [
          "Open `/d/share-e2e-long` on the built Worker in Chromium Desktop at 1440x900",
          "Measure the first `.typeset h2 a[href^=\"#\"]` at rest",
          "Hover its parent `h2` and re-read the computed opacity and the same box"
        ]
      },
      "end_state": {
        "must_observe": [
          "`matchMedia('(pointer: fine)').matches` is `true` and `matchMedia('(pointer: coarse)').matches` is `false`",
          "at rest the anchor width is `< 44` and the height is `< 44` (measured 12 x 28 at HEAD)",
          "at rest the computed `opacity` is exactly `\"0\"`",
          "after hovering the parent `h2` the computed `opacity` is exactly `\"1\"`",
          "the anchor `width` and `height` are IDENTICAL at rest and on hover (measured `12` x `28` in both states)"
        ],
        "must_not_observe": [
          "an anchor width of `44` or more at fine pointers",
          "an anchor height of `44` or more at fine pointers",
          "a computed `opacity` of `\"0.6\"` at fine pointers (the coarse value leaking across the media query)",
          "`0` elements matching `.typeset h2 a[href^=\"#\"]`"
        ]
      }
    }
  ]
}
```
</details>

#### AC-3 — Still a zero-JavaScript link: the floor survives with JavaScript disabled

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) with JavaScript disabled in the browser context, plus the `verify:public-tree` guard over the packages/web source tree
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** a WebKit iPhone-14 context created with `javaScriptEnabled: false` and an empty storage state
**WHEN** `/d/share-e2e-long` is opened and the anchors are measured, and `pnpm --filter @holocron/web verify:public-tree` is run
**THEN** all 14 anchors are present with the same >=44x44 coarse box and intact `#`-fragment hrefs, and the public-tree guard exits 0 with `error.tsx` still the only client-directive file

- **TEST_FILE:** `packages/web/e2e/heading-anchor-tap-target.spec.ts`
- **TEST_FUNCTION:** `DESIGN-010/the-tap-floor-holds-with-javascript-disabled`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/the-tap-floor-holds-with-javascript-disabled"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-DESIGN-010-3",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) with JavaScript disabled in the browser context, plus the `verify:public-tree` guard over the packages/web source tree",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "HeadingAnchor is turned back into a `\"use client\"` component with a `navigator.clipboard` write — the anchors would still render but `verify:public-tree` would exit non-zero and the JS-off measurement would lose the reveal",
      "the tap floor is applied by a client-side script rather than CSS, so it disappears when JavaScript is off",
      "the href is rewritten to `#` or to an absolute URL, breaking fragment resolution on the JS-off surface",
      "the affordance is mounted by a client component, so with JavaScript disabled the anchors are absent and 0 elements are left to measure"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-coarse-390",
      "action": {
        "actor": "user",
        "steps": [
          "Create a WebKit iPhone-14 context with `javaScriptEnabled: false` and no storage state",
          "Open `/d/share-e2e-long` on the built Worker and measure every `.typeset h2 a[href^=\"#\"]`",
          "Run `pnpm --filter @holocron/web verify:public-tree` and record its exit code and output"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly `14` elements match `.typeset h2 a[href^=\"#\"]` with JavaScript disabled",
          "the minimum width and minimum height across those 14 boxes are both `>= 44`",
          "every one of the 14 `href` values starts with `#` and has a fragment of length `>= 1` after the `#`",
          "`verify:public-tree` exits `0` and names `error.tsx` as the only client-directive file"
        ],
        "must_not_observe": [
          "`0` anchors on the JavaScript-disabled render",
          "an `href` equal to exactly `\"#\"` (an empty fragment)",
          "a second file carrying `\"use client\"` under `app/(public)/`",
          "any anchor box under 44 px in either axis with JavaScript disabled"
        ]
      }
    }
  ]
}
```
</details>

#### AC-4 — The coarse glyph is not removed, and the PRD contradiction is flagged rather than resolved

> **PRIMARY:** no · **TDD_STATE:** none · **TEST_TIER:** `e2e`
> **VERIFICATION_SERVICE:** built vinext Worker (wrangler --local, 127.0.0.1:8788) driven by real WebKit, plus `git diff --name-only` over the landed change
> **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`

**GIVEN** the truncated PRD line `07-ui-infrastructure.md:383` ('at coarse pointers no gl') which, read to its apparent end, forbids any coarse-pointer glyph
**WHEN** the phone context renders the page and the change's own diff is inspected
**THEN** all 14 anchors are visible with a computed `opacity` of `0.6` (never `0`, never `display: none`), and the diff contains zero files under `.spec/prds/` while HeadingAnchor's doc comment quotes the truncated line and names it unresolved

- **TEST_FILE:** `packages/web/e2e/heading-anchor-tap-target.spec.ts`
- **TEST_FUNCTION:** `DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed"`

<details><summary>SCENARIO</summary>

```json
{
  "id": "SC-DESIGN-010-4",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) driven by real WebKit, plus `git diff --name-only` over the landed change",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "someone resolves the truncated line by adding `pointer-coarse:hidden` or `pointer-coarse:opacity-0`, which would leave a phone reader with 0 routes to a section address",
      "the glyph is kept in the DOM but painted at `opacity: 0`, passing a naive presence check while being invisible and unusable",
      "the contradiction is silently resolved by editing `07-ui-infrastructure.md` instead of being reported",
      "the glyph is removed at coarse pointers (the apparent truncated-line-383 reading), leaving 0 routes to a section address on a phone"
    ]
  },
  "evidence": {
    "artifact_type": "screenshot",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "share-e2e-long-coarse-390",
      "action": {
        "actor": "user",
        "steps": [
          "Open `/d/share-e2e-long` in the WebKit iPhone-14 context where `(hover: none)` matches, so nothing can reveal a hover-hidden affordance",
          "Read the computed `opacity`, `display` and visibility of every `.typeset h2 a[href^=\"#\"]`",
          "Run `git diff --name-only` over the landed change and read HeadingAnchor's doc comment"
        ]
      },
      "end_state": {
        "must_observe": [
          "`matchMedia('(hover: none)').matches` is `true`",
          "all `14` anchors report a computed `opacity` of `\"0.6\"`",
          "all `14` anchors report a computed `display` that is NOT `none` and are reported visible by the runner",
          "`git diff --name-only` lists `0` paths beginning `.spec/prds/`",
          "`HeadingAnchor.tsx`'s doc comment quotes `07-ui-infrastructure.md:383` verbatim and marks it UNRESOLVED"
        ],
        "must_not_observe": [
          "a computed `opacity` of `\"0\"` on any anchor at coarse pointers",
          "`0` visible anchors on the phone render",
          "`display: none` on any anchor while `(pointer: coarse)` matches",
          "any modified file under `.spec/prds/`"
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
| TC-1 | The minimum width and minimum height across all 14 `.typeset h2 a[href^="#"]` boxes are both >= 44 in the WebKit iPhone-14 context. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers"` |
| TC-2 | Exactly 14 anchors are measured, and `a[href="#memory-bandwidth-the-quiet-ceiling"]` resolves to exactly 1 of them — the spec grades the seeded document, not an empty page. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers"` |
| TC-3 | At Chromium Desktop 1440x900 the anchor box is under 44px in both axes and its computed opacity is "0" at rest and "1" on hover, with the box unchanged between the two states. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=chromium --grep "DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal"` |
| TC-4 | With `javaScriptEnabled: false` all 14 anchors still render at >=44x44 with non-empty `#` fragments. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/the-tap-floor-holds-with-javascript-disabled"` |
| TC-5 | `pnpm --filter @holocron/web verify:public-tree` exits 0 with `error.tsx` still the only client-directive file after the change. | AC-3 | `pnpm --filter @holocron/web verify:public-tree` |
| TC-6 | All 14 anchors compute `opacity: 0.6` and a non-`none` `display` in a `(hover: none)` context, so the truncated-line-383 reading cannot be applied without turning this test red. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep "DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed"` |
| TC-7 | `git diff --name-only` for this task lists zero paths under `.spec/prds/` — the contradiction was reported, not edited away. | AC-4 | `git diff --name-only | grep -c '^\.spec/prds/' | grep -qx 0 && echo 'prd-untouched=true'` |
| TC-8 | The component still contains no `"use client"` directive, no React hook import, and no `navigator.clipboard` reference. | AC-3 | `pnpm --filter @holocron/web verify:public-tree` |

## Reading list

- `packages/web/components/molecules/HeadingAnchor.tsx` (1-46) — PRIMARY PATTERN — the whole component. Its doc comment already carries the zero-client-JS ruling and the pointer-fine/pointer-coarse split. You are adding two utilities to one className and one paragraph to that comment.
- `packages/web/components/molecules/MobileTabBar.tsx` (35-48) — The only other consumer of `--tap-min` in the repo (`style={{ minHeight: 'var(--tap-min, 44px)' }}`). Shape, not content — HeadingAnchor uses the Tailwind arbitrary-value form because it must be media-gated, which an inline style cannot do.
- `packages/web/e2e/reading-grid.spec.ts` (47-110) — The canonical bounding-box e2e shape in this package: `artifactDir(suite)` for run-scoped artifacts, the fail-closed base-URL guard, `attachScreenshot`, and the 390x844 / 1440 viewport constants.
- `.spec/e2e-policy/surface.json` (whole file) — `require_any` (your `page.goto('/d/share-e2e-long')` satisfies it), `require_product_target_any` (scope every locator through `.typeset`), and `banned_patterns` (no `test.skip(` / `test.fixme(` / `test.fail(`, no `addInitScript`, no route interception).
- `packages/web/components/molecules/HeadingAnchor.stories.tsx` (1-24) — The existing `Default` story's `h2.group` decorator — the `CoarsePointer` story reuses it with a touch-emulating parameter rather than inventing a second decorator.

## Guardrails

**WRITE-ALLOWED**
- packages/web/components/molecules/HeadingAnchor.tsx (MODIFY)
- packages/web/components/molecules/HeadingAnchor.stories.tsx (MODIFY)
- packages/web/e2e/heading-anchor-tap-target.spec.ts (NEW)

**WRITE-PROHIBITED**
- .spec/prds/** — the truncated line 383 is reported, never edited. Editing the PRD to match the implementation is the failure mode this task exists to avoid.
- .spec/scenarios/** — operator ruling 3: this is the input the flow set is derived from.
- packages/web/styles/tokens.css — `--tap-min` already exists at :150 and is consumed, not redefined. READ04-002 owns tokens.css this sprint.
- packages/web/components/organisms/DocumentBody.tsx — READ04-001 (Wave B) owns the heading renderer and the slug module.
- packages/web/components/ReadingProgressRail.tsx — READ04-003 owns it in this same wave.
- Any file not explicitly listed in write_allowed.

## Design

**References**
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:383 — the >=44x44 `--tap-min` floor and its own named verification method
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:116 — heading anchors reveal on hover, `(pointer: fine)` only, at >=1024px
- packages/web/styles/tokens.css:150 — `--tap-min: 44px`
- packages/web/components/molecules/HeadingAnchor.tsx doc comment — the standing zero-client-JS ruling and the 'touch devices get it always dim rather than hidden' decision this task preserves

**Interaction notes.** Two pointer worlds, one component, one class string. At `(pointer: fine)` nothing changes: the `#` stays a 12 x 28 inline glyph at `opacity: 0`, revealed by `group-hover` / `group-focus-within`, so the reading measure at 1440px is byte-identical to today. At `(pointer: coarse)` — where hover cannot reveal anything and this glyph is the ONLY route a phone reader has to a section address (long-press -> Copy Link, because no product JavaScript writes a clipboard on this tree) — the same glyph keeps its 0.6 opacity and gains `min-w-[var(--tap-min)] min-h-[var(--tap-min)]` with its content centred, so the visible `#` does not move but the tappable box grows from 17 x 32 to 44 x 44. Growth is in min-size on an already-`inline-flex` box, not padding, so the heading's own line box and baseline are untouched. The `CoarsePointer` story makes the touch state reviewable without a device.

**Pattern.** Media-gated minimum hit area on an inline affordance: keep the typographic mark, grow only the box, and gate the growth on the pointer type so the fine-pointer measure never pays for the phone.

**Pattern source.** `packages/web/components/molecules/MobileTabBar.tsx:41 — the repo's existing `--tap-min` consumer. This task generalises it from an unconditional inline style to a media-gated utility, which is what a component living inside the reading measure requires.`

**Anti-pattern.** Do NOT reach the 44px floor with padding or margin — padding on an `inline-flex` inside an `h2` grows the heading's line box and shifts the measure's vertical rhythm on the phone, which is exactly the 'no new furniture between the provenance band and the first line of prose' rule this sprint is holding. Do NOT make the anchor a block or absolutely position it out of flow. Do NOT add a `"use client"` wrapper to detect touch in JavaScript — the media query is the mechanism and it works with JavaScript disabled.

## Verification gates

- Gate 1 — RED first: run the new spec against HEAD before touching the component and capture the failure naming the measured under-44 box (expected approximately 17 x 32). A spec that is green before the change is decorative and must be strengthened.
- Gate 2 — one test per AC: the spec file contains exactly four tests, titled `DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers`, `DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal`, `DESIGN-010/the-tap-floor-holds-with-javascript-disabled`, `DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed`.
- Gate 3 — governed surface: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/heading-anchor-tap-target.spec.ts --policy .spec/e2e-policy/surface.json --governed` prints `surface_ok=true` and exits 0.
- Gate 4 — zero client JS: `pnpm --filter @holocron/web verify:public-tree` exits 0; `pnpm --filter @holocron/web typecheck` and `pnpm --filter @holocron/web lint` exit 0.
- Gate 5 — scope: `git diff --name-only` is a subset of write_allowed and contains zero paths under `.spec/prds/` or `.spec/scenarios/`.
- Gate 6 — the flag is delivered: the PR body quotes `07-ui-infrastructure.md:383` verbatim, states that read to its apparent end it forbids the glyph this task keeps, and asks the PRD authority to rule. Reporting it is a deliverable; resolving it is out of scope.

## Capability & boundary

- **touches_capabilities:** —
- **provides:** ['web.heading-anchor.coarse-tap-floor: every heading anchor on the public reader measures >=44x44 CSS px when (pointer: coarse) matches', 'HeadingAnchor CoarsePointer story: the touch state reviewable without a device', 'packages/web/e2e/heading-anchor-tap-target.spec.ts: the bounding-box pin 07-ui-infrastructure.md:383 names but nothing ever ran']
- **consumes:** ['packages/web/styles/tokens.css --tap-min (44px, already defined at :150)', "DocumentBody's h2 handler, which already mounts HeadingAnchor with a resolved id on all 14 seeded headings", 'the seeded document share-e2e-long (PLAT-005, landed in sprint 02)']

**Boundary contracts**
- HeadingAnchor stays a plain `<a href="#id">`: no `"use client"`, no hooks, no navigator.clipboard, no toast. A second client-directive file fails the landed UI-003 guard (`pnpm --filter @holocron/web verify:public-tree` allowlists exactly one path, `error.tsx`) and would break the JS-off holdout scenario.
- The 44x44 floor applies at `(pointer: coarse)` ONLY. The fine-pointer inline `#` keeps its current typographic box so nothing inside `.measure` changes width, height, or baseline at >=1024px.
- The glyph's own text stays `#` and its accessible name stays `Link to this section`. This task changes geometry, not content.
- This task does not slugify. `headingId` arrives already resolved from the heading renderer; READ04-001 (Wave B) owns where that string comes from and may change its value without changing this component.

## Coding standards

- Tailwind v4 utilities only — `pointer-coarse:` and `pointer-fine:` are built-in variants and compile to real `@media (pointer: coarse|fine)` blocks (verified against @tailwindcss/cli 4.3.3).
- Sizes resolve from tokens: `min-w-[var(--tap-min)]`, never `min-w-[44px]`.
- Class strings stay inside the existing single `cn(...)` call; no second className prop, no style object.
- The spec follows the package's e2e house style: `artifactDir('DESIGN-010')` for run-scoped artifacts under the untracked `.tmp/e2e-web/run-artifacts/` tree, `const BASE_URL = (process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8788')`, and no `webServer` assumptions.
- Biome formatting; no `@ts-nocheck` in the new spec — `@playwright/test` is provisioned in this package today.

## Dependencies

- **depends_on:** —
- **blocks:** —

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "DESIGN-010",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "share-e2e-long-coarse-390": {
      "description": "`share-e2e-long` published from the committed long-form fixture (PLAT-005, landed) and served by the BUILT vinext Worker on `http://127.0.0.1:8788`, opened in a Playwright WebKit context using `devices['iPhone 14']` (390x844, hasTouch, isMobile) with an empty storage state. In that context `matchMedia('(pointer: coarse)').matches` is `true` and `matchMedia('(hover: none)').matches` is `true`.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-long` prints `200`",
        "`document.querySelectorAll('.typeset h2 a[href^=\"#\"]').length` is `14` — one anchor per seeded `##` heading, including `a[href=\"#memory-bandwidth-the-quiet-ceiling\"]`",
        "MEASURED AT HEAD in the pinned WebKit iPhone-14 context against a faithful replica of `.typeset h2`: the un-floored anchor box is 17 x 32 CSS px at `opacity: 0.6` — both axes under the 44 px floor"
      ]
    },
    "share-e2e-long-fine-1440": {
      "description": "The same seeded document and the same built Worker, opened in a Playwright Chromium context using `devices['Desktop Chrome']` resized to 1440x900. In that context `matchMedia('(pointer: fine)').matches` is `true` and `matchMedia('(pointer: coarse)').matches` is `false`.",
      "seed_method": "cli",
      "records": [
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-long` prints `200`",
        "`document.querySelectorAll('.typeset h2 a[href^=\"#\"]').length` is `14`",
        "MEASURED AT HEAD in Chromium Desktop: `(pointer: fine)` matches, the anchor box is 12 x 28 CSS px and computes `opacity: 0` until the heading is hovered or focus enters it"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the seeded `share-e2e-long` served by the built Worker and opened in the pinned WebKit iPhone-14 context (390x844) where `(pointer: coarse)` matches WHEN every `.typeset h2 a[href^=\"#\"]` element's bounding box is measured THEN all 14 anchors report width >= 44 and height >= 44, and the smallest of the 14 is still >= 44 in both axes",
      "flow_ref": null,
      "test_file": "packages/web/e2e/heading-anchor-tap-target.spec.ts",
      "test_function": "DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-DESIGN-010-1",
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real WebKit",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the `pointer-coarse:min-w-[var(--tap-min)]` / `min-h-[var(--tap-min)]` utilities are removed and the bare 17 x 32 text glyph returns",
            "the floor is applied unconditionally instead of under `(pointer: coarse)`, which would also fail AC-2's fine-pointer control",
            "`--tap-min` is replaced by a literal that resolves to less than 44px, or the token is dropped so the arbitrary value resolves to nothing",
            "HeadingAnchor stops rendering at coarse pointers entirely (the truncated-line-383 reading), leaving 0 anchors to measure",
            "the spec measures a static Storybook frame or a `page.setContent` fixture instead of the Worker-served seeded document"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-coarse-390",
            "action": {
              "actor": "user",
              "steps": [
                "Open `/d/share-e2e-long` on the built Worker in the WebKit iPhone-14 context",
                "Collect `getBoundingClientRect()` for every `.typeset h2 a[href^=\"#\"]` element",
                "Capture a full-page screenshot of the first screen with the anchors in place"
              ]
            },
            "end_state": {
              "must_observe": [
                "`matchMedia('(pointer: coarse)').matches` is `true`",
                "exactly `14` elements match `.typeset h2 a[href^=\"#\"]`",
                "the MINIMUM width across those 14 boxes is `>= 44` (target 44, today 17)",
                "the MINIMUM height across those 14 boxes is `>= 44` (target 44, today 32)",
                "`a[href=\"#memory-bandwidth-the-quiet-ceiling\"]` resolves to exactly `1` element and is one of the 14 measured"
              ],
              "must_not_observe": [
                "`0` elements matching `.typeset h2 a[href^=\"#\"]`",
                "any anchor box narrower than `44` px",
                "any anchor box shorter than `44` px",
                "a computed `min-width` of `auto` on the anchor while `(pointer: coarse)` matches"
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
      "description": "GIVEN the same seeded document opened in Chromium Desktop at 1440x900 where `(pointer: fine)` matches WHEN the first `.typeset h2 a[href^=\"#\"]` is measured at rest and then its heading is hovered THEN at rest the box is under 44px in both axes with computed opacity \"0\", and on hover the opacity is \"1\" with an identical box",
      "flow_ref": null,
      "test_file": "packages/web/e2e/heading-anchor-tap-target.spec.ts",
      "test_function": "DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=chromium --grep \"DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real Chromium",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-DESIGN-010-2",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) -> proxy.ts -> platform origin (127.0.0.1:4111) -> Postgres, driven by real Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the min-size utilities are applied unconditionally rather than under `pointer-coarse:`, growing the desktop glyph to a 44px block inside the reading measure",
            "the hover-reveal classes are dropped so the glyph is permanently visible at fine pointers",
            "the anchor is switched from `inline-flex` to a block-level box and pushes the heading's baseline",
            "the `pointer-coarse:` prefix is removed so the min-size utilities apply at every pointer type, or the anchor is replaced by a static decorative span with no href and nothing measurable is left"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-fine-1440",
            "action": {
              "actor": "user",
              "steps": [
                "Open `/d/share-e2e-long` on the built Worker in Chromium Desktop at 1440x900",
                "Measure the first `.typeset h2 a[href^=\"#\"]` at rest",
                "Hover its parent `h2` and re-read the computed opacity and the same box"
              ]
            },
            "end_state": {
              "must_observe": [
                "`matchMedia('(pointer: fine)').matches` is `true` and `matchMedia('(pointer: coarse)').matches` is `false`",
                "at rest the anchor width is `< 44` and the height is `< 44` (measured 12 x 28 at HEAD)",
                "at rest the computed `opacity` is exactly `\"0\"`",
                "after hovering the parent `h2` the computed `opacity` is exactly `\"1\"`",
                "the anchor `width` and `height` are IDENTICAL at rest and on hover (measured `12` x `28` in both states)"
              ],
              "must_not_observe": [
                "an anchor width of `44` or more at fine pointers",
                "an anchor height of `44` or more at fine pointers",
                "a computed `opacity` of `\"0.6\"` at fine pointers (the coarse value leaking across the media query)",
                "`0` elements matching `.typeset h2 a[href^=\"#\"]`"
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
      "description": "GIVEN a WebKit iPhone-14 context created with `javaScriptEnabled: false` WHEN `/d/share-e2e-long` is opened and the anchors are measured, and `verify:public-tree` is run THEN all 14 anchors are present at >=44x44 with intact `#` fragments and the guard exits 0 with `error.tsx` the only client-directive file",
      "flow_ref": null,
      "test_file": "packages/web/e2e/heading-anchor-tap-target.spec.ts",
      "test_function": "DESIGN-010/the-tap-floor-holds-with-javascript-disabled",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/the-tap-floor-holds-with-javascript-disabled\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) with JavaScript disabled in the browser context, plus the `verify:public-tree` guard over the packages/web source tree",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-DESIGN-010-3",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) with JavaScript disabled in the browser context, plus the `verify:public-tree` guard over the packages/web source tree",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "HeadingAnchor is turned back into a `\"use client\"` component with a `navigator.clipboard` write — the anchors would still render but `verify:public-tree` would exit non-zero and the JS-off measurement would lose the reveal",
            "the tap floor is applied by a client-side script rather than CSS, so it disappears when JavaScript is off",
            "the href is rewritten to `#` or to an absolute URL, breaking fragment resolution on the JS-off surface",
            "the affordance is mounted by a client component, so with JavaScript disabled the anchors are absent and 0 elements are left to measure"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-coarse-390",
            "action": {
              "actor": "user",
              "steps": [
                "Create a WebKit iPhone-14 context with `javaScriptEnabled: false` and no storage state",
                "Open `/d/share-e2e-long` on the built Worker and measure every `.typeset h2 a[href^=\"#\"]`",
                "Run `pnpm --filter @holocron/web verify:public-tree` and record its exit code and output"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly `14` elements match `.typeset h2 a[href^=\"#\"]` with JavaScript disabled",
                "the minimum width and minimum height across those 14 boxes are both `>= 44`",
                "every one of the 14 `href` values starts with `#` and has a fragment of length `>= 1` after the `#`",
                "`verify:public-tree` exits `0` and names `error.tsx` as the only client-directive file"
              ],
              "must_not_observe": [
                "`0` anchors on the JavaScript-disabled render",
                "an `href` equal to exactly `\"#\"` (an empty fragment)",
                "a second file carrying `\"use client\"` under `app/(public)/`",
                "any anchor box under 44 px in either axis with JavaScript disabled"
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
      "description": "GIVEN the truncated PRD line `07-ui-infrastructure.md:383` which appears to forbid a coarse-pointer glyph WHEN the phone context renders the page and the change's diff is inspected THEN all 14 anchors compute opacity 0.6 and a non-`none` display, the diff contains zero `.spec/prds/` files, and HeadingAnchor's doc comment quotes the truncated line as UNRESOLVED",
      "flow_ref": null,
      "test_file": "packages/web/e2e/heading-anchor-tap-target.spec.ts",
      "test_function": "DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed\"",
      "test_tier": "e2e",
      "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) driven by real WebKit, plus `git diff --name-only` over the landed change",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "maps_to_ac": null,
      "scenario": {
        "id": "SC-DESIGN-010-4",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "built vinext Worker (wrangler --local, 127.0.0.1:8788) driven by real WebKit, plus `git diff --name-only` over the landed change",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "someone resolves the truncated line by adding `pointer-coarse:hidden` or `pointer-coarse:opacity-0`, which would leave a phone reader with 0 routes to a section address",
            "the glyph is kept in the DOM but painted at `opacity: 0`, passing a naive presence check while being invisible and unusable",
            "the contradiction is silently resolved by editing `07-ui-infrastructure.md` instead of being reported",
            "the glyph is removed at coarse pointers (the apparent truncated-line-383 reading), leaving 0 routes to a section address on a phone"
          ]
        },
        "evidence": {
          "artifact_type": "screenshot",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "share-e2e-long-coarse-390",
            "action": {
              "actor": "user",
              "steps": [
                "Open `/d/share-e2e-long` in the WebKit iPhone-14 context where `(hover: none)` matches, so nothing can reveal a hover-hidden affordance",
                "Read the computed `opacity`, `display` and visibility of every `.typeset h2 a[href^=\"#\"]`",
                "Run `git diff --name-only` over the landed change and read HeadingAnchor's doc comment"
              ]
            },
            "end_state": {
              "must_observe": [
                "`matchMedia('(hover: none)').matches` is `true`",
                "all `14` anchors report a computed `opacity` of `\"0.6\"`",
                "all `14` anchors report a computed `display` that is NOT `none` and are reported visible by the runner",
                "`git diff --name-only` lists `0` paths beginning `.spec/prds/`",
                "`HeadingAnchor.tsx`'s doc comment quotes `07-ui-infrastructure.md:383` verbatim and marks it UNRESOLVED"
              ],
              "must_not_observe": [
                "a computed `opacity` of `\"0\"` on any anchor at coarse pointers",
                "`0` visible anchors on the phone render",
                "`display: none` on any anchor while `(pointer: coarse)` matches",
                "any modified file under `.spec/prds/`"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The minimum width and minimum height across all 14 `.typeset h2 a[href^=\"#\"]` boxes are both >= 44 in the WebKit iPhone-14 context.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "Exactly 14 anchors are measured and `a[href=\"#memory-bandwidth-the-quiet-ceiling\"]` resolves to exactly 1 of them.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "At Chromium Desktop 1440x900 the anchor box is under 44px in both axes with computed opacity \"0\" at rest and \"1\" on hover, box unchanged.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=chromium --grep \"DESIGN-010/the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "With `javaScriptEnabled: false` all 14 anchors still render at >=44x44 with non-empty `#` fragments.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/the-tap-floor-holds-with-javascript-disabled\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "`pnpm --filter @holocron/web verify:public-tree` exits 0 with `error.tsx` still the only client-directive file after the change.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web verify:public-tree"
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "All 14 anchors compute opacity 0.6 and a non-`none` display in a `(hover: none)` context.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/heading-anchor-tap-target.spec.ts --project=webkit --grep \"DESIGN-010/the-coarse-pointer-glyph-is-visible-not-suppressed\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "`git diff --name-only` for this task lists zero paths under `.spec/prds/`.",
      "maps_to_ac": "AC-4",
      "verify": "git diff --name-only | grep -c '^\\.spec/prds/' | grep -qx 0 && echo 'prd-untouched=true'"
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "The component contains no `\"use client\"` directive, no React hook import, and no `navigator.clipboard` reference.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web verify:public-tree"
    }
  ]
}
-->
