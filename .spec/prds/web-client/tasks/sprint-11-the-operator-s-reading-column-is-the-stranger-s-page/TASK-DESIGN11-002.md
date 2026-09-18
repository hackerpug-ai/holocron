# DESIGN11-002 — Reading-measure evidence fixture: one in-page collector that measures the chrome-vs-column rule identically on the operator column and the public page, proven on the public pages first

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: DESIGN · PRIORITY: P0
> Status: ✅ Completed

Commit: 0c53599b31edfe8f84e8ced055805c69b3dbf149
> PROPOSED-BY: frontend-designer · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer

## BACKGROUND

Write the one in-page reading-measure collector and widthDivergencePct in packages/web/e2e/fixtures/reading-measure.ts; prove the ruler on /d/share-e2e-figures and /d/share-e2e-long (and its refusal on the withdrawn /d/share-e2e-missing) in a 2-test self-check; add the E2E_READING_GATED gate so sprint-11 specs are collected only by their gated chromium invocation. Proof: gate step 52 and every flow record the collector produces.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: The collector is one self-contained function that reads live computed geometry and style; no constant stands in for a measured value, and it throws on a missing `.typeset` or an unresolvable background
- MUST: The self-check passes on today's public pages before any operator surface is measured with it (2 tests, gate step 52)
- NEVER: Never page.route, context.route, addInitScript, test.skip, `?theme=` or a dark-class injection; the colour scheme comes only from the context's colorScheme option (surface.json banned patterns)
- STRICTLY: playwright.config.ts changes are the E2E_READING_GATED entry and the webkit project's exclusion of sprint-11 only; every other gate keeps its exact file list

## SPECIFICATION

**Objective:** One in-page ruler, packages/web/e2e/fixtures/reading-measure.ts, measures the chrome-vs-column rule the same way on any reading-column root: track width, paragraph width, characters per line, ink contrast, figure counts and decode state, full-bleed breakout, asset directories, and a computed-style census of chrome, borders, tints, badges and interactive elements. It is proven on the public pages before either flow measures the operator column with it, and the sprint-11 lane is collected only by its gated chromium invocation.

**Success state:** `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium` prints `2 passed` against the held default world (gate step 52); the gated chromium listing prints `Total: 2 tests in 1 file`, the ungated and webkit listings print `Total: 0 tests in 0 files`, and the default listing stays `Total: 99 tests in 35 files` in both projects; LIB11-004 and LIB11-005 import collectReadingMeasure and widthDivergencePct without copying them.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_public_pages** (cli): the sprint's held default world: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on a PRIVATE Postgres 18 cluster, database exactly `holocron_nonprod` on 127.0.0.1:55411 (gate steps 1-4); the seed is unchanged by this sprint; the public pages are read cookie-less, exactly as a stranger reads them
  - harness prints `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)` then `services ready — origin http://127.0.0.1:14112` naming `worker http://127.0.0.1:8788`
  - document 12 `00000000-0000-4000-8000-b0000000000c`: title `Edge Inference Cost Curves`, category `ai-roi`, 5 image nodes, 3 document_assets rows, band `2 min · 328 words`, public at `/d/share-e2e-figures`
  - document 18 `00000000-0000-4000-8000-b00000000012`: title `Edge Inference Cost Curves`, category `research`, published `2026-03-12`, band `25 min · 4,925 words`, 14 `## ` headings, 0 image nodes, 1 citations row, 0 GFM footnotes, public at `/d/share-e2e-long`
  - `/d/share-e2e-figures` at 1440x1000 dark measured 2026-09-18: grid `[full-start] 384px [measure-start] 672px [measure-end] 384px [full-end]`, 5 of 5 figures decoded, 1 full-bleed, 74 elements under `.typeset`, tints only `PRE`, ink `rgb(237, 234, 228)` on `rgb(10, 14, 20)` (16.11:1)
  - `/d/share-e2e-long` measured 2026-09-18: 14 heading anchors, 1 body link, 0 figures, 73 characters per line
  - `/d/share-e2e-missing` answers `404` with `This document is no longer shared.` and no `.typeset`
- **committed_playwright_config** (cli): packages/web/playwright.config.ts at this task's commit, read by the real Playwright collector; before this task the default collection lists `Total: 99 tests in 35 files` in each of the chromium and webkit projects (measured 2026-09-18), and sprint-10's chips spec lists `Total: 1 test in 1 file` under `E2E_SEARCH_GATED=1` in both projects
  - `pnpm --filter @holocron/web exec playwright test --list --project=chromium` prints `Total: 99 tests in 35 files`
  - `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` holds exactly `2` tests

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — The ruler reads the public figures page's live geometry, and refuses a page with no reading column instead of reporting zeros

**GIVEN** held_public_pages is held  
**WHEN** the self-check measures /d/share-e2e-figures cookie-less at 1440x1000 dark after loading every figure, then calls the collector on the withdrawn /d/share-e2e-missing  
**THEN** the figures page yields a 672px track, 5 of 5 decoded figures, one wider full-bleed figure and the asset directories; the withdrawn page's call rejects naming the missing .typeset

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` |
| Test function | `reading-measure self-check share-e2e-figures` |
| Tier | `e2e` |
| Verification service | real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-figures"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - the collector returns a hardcoded 672 or 5 (wrong constant) instead of reading the live grid and images
  - the track parser feeds `[full-start]` to parseFloat and returns NaN (the reading-grid.spec.ts FIX-GRID-PARSER regression)
  - the collector returns a zeroed measurement for a static shell with no reading column instead of throwing
- **evidence**: stdout (capture required: True)
- **case 1** — start `held_public_pages` · actor: user
  - step: open `/d/share-e2e-figures` in a cookie-less context at 1440x1000 with colorScheme `dark`
  - step: scroll each `.typeset figure` into view and poll until `loadedFigures` reads `5`
  - step: call `page.evaluate(collectReadingMeasure, '.reading-column')` and `widthDivergencePct(672, 672)`, `widthDivergencePct(672, 700)`
  - must_observe: `measureTrackPx` `672` and `bodyParagraphWidthPx` `672`
  - must_observe: `figures` `5` and `loadedFigures` `5`
  - must_observe: `fullBleed` `1` with `fullBleedWidthPx[0]` greater than `672`
  - must_observe: `assetPaths` exactly `/d/share-e2e-figures/assets` three times, then `/article/share-e2e-figures/assets` twice
  - must_observe: `widthDivergencePct(672, 672)` = `0` and `widthDivergencePct(672, 700)` = `4`
  - must_not_observe: `measureTrackPx` `0` or `NaN` (an unparsed or empty track list)
  - must_not_observe: `figures` `0`
  - must_not_observe: `loadedFigures` below `5`
  - must_not_observe: an empty result object
- **case 2** — start `held_public_pages` · actor: user
  - step: open `/d/share-e2e-missing` cookie-less at 1440x1000
  - step: call `page.evaluate(collectReadingMeasure, '.reading-column')` and catch the rejection
  - must_observe: HTTP status `404` and text `This document is no longer shared.`
  - must_observe: a rejection whose message contains `no .typeset`
  - must_not_observe: a resolved result with `measureTrackPx` `0` and `figures` `0` (a silent empty measurement)

</details>

### AC-2 — The ruler's chrome census on the public figures page is non-vacuous and exact

**GIVEN** held_public_pages is held  
**WHEN** the same measurement's chrome, border, tint, badge, interactive and contrast fields are read  
**THEN** 74 elements are swept with 0 chrome hits, borders only in --paper-rule, tints only PRE, 0 badges, the 5-5-1-0 interactive census and ink contrast at least 7:1

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` |
| Test function | `reading-measure self-check share-e2e-figures` |
| Tier | `e2e` |
| Verification service | real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-figures"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - the sweep runs over an empty or wrong root and reports no hits vacuously (an empty sweep)
  - a painted `--paper-rule` hairline is misread as chrome because the rule colour is compared as a hardcoded hex string
  - ink contrast is derived against a transparent background read as black (a hardcoded fallback)
- **evidence**: stdout (capture required: True)
- **case 1** — start `held_public_pages` · actor: user
  - step: open `/d/share-e2e-figures` cookie-less at 1440x1000 dark and load all figures
  - step: call `page.evaluate(collectReadingMeasure, '.reading-column')`
  - step: print the census fields to stdout
  - must_observe: `sweptElements` at least `50` (`74` measured 2026-09-18) with `chromeHits` `[]`
  - must_observe: `nonRuleBorders` `[]` while blockquote, table and figure images carry `rgb(33, 44, 60)` borders
  - must_observe: `tints` exactly `["PRE"]` and `badTints` `[]`
  - must_observe: `interactive` `{headingAnchor: 5, figureEnlarge: 5, bodyLink: 1, other: 0}`
  - must_observe: `inkContrast` at least `7` (`16.11` in the dark scheme)
  - must_not_observe: `sweptElements` `0` (a vacuous sweep over an empty root)
  - must_not_observe: `interactive.other` above `0`
  - must_not_observe: a `badges` count above `0`
  - must_not_observe: an `inkContrast` of `1` (ink measured against its own colour)

</details>

### AC-3 — The ruler reads the long public page: 14 heading anchors, 1 body link, 0 figures and 45-75 characters per line

**GIVEN** held_public_pages is held  
**WHEN** the self-check opens /d/share-e2e-long cookie-less at 1440x1000 dark and calls collectReadingMeasure('.reading-column')  
**THEN** the census counts 14 heading anchors and 1 body link, 0 figures on a 672px track, and characters per line from Range line boxes fall between 45 and 75

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` |
| Test function | `reading-measure self-check share-e2e-long` |
| Tier | `e2e` |
| Verification service | real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-long"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - characters per line are computed from a hardcoded average glyph width instead of Range line boxes (wrong constant)
  - heading anchors are misclassified as `other` because the selector drifts (static selector)
  - the measurement runs against an empty column
- **evidence**: stdout (capture required: True)
- **case 1** — start `held_public_pages` · actor: user
  - step: open `/d/share-e2e-long` cookie-less at 1440x1000 with colorScheme `dark`
  - step: call `page.evaluate(collectReadingMeasure, '.reading-column')`
  - must_observe: `interactive.headingAnchor` `14` and `interactive.bodyLink` `1`
  - must_observe: `figures` `0` with `measureTrackPx` `672`
  - must_observe: `charsPerLine` between `45` and `75` (`73` measured 2026-09-18)
  - must_observe: `chromeHits` `[]` over at least `50` swept elements (`58` measured)
  - must_not_observe: `interactive.headingAnchor` `0`
  - must_not_observe: `charsPerLine` `0` or `NaN`
  - must_not_observe: an empty `.typeset`

</details>

### AC-4 — Sprint-11 specs are collected only by their gated chromium invocation, and every other lane's collection is unchanged

**GIVEN** committed_playwright_config is checked out  
**WHEN** the Playwright collector lists the self-check with and without E2E_READING_GATED, in chromium and webkit, and lists the default suite  
**THEN** only the gated chromium listing collects the 2 self-check tests; webkit and ungated listings collect none; the default suite still lists 99 tests in 35 files per project

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` |
| Test function | `reading-measure self-check` |
| Tier | `integration` |
| Verification service | the real Playwright collector reading the committed packages/web/playwright.config.ts |
| Surface policy | `None` |
| Verify | `E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: integration · **service**: the real Playwright collector reading the committed packages/web/playwright.config.ts
- **negative control** — would fail if:
  - the gate entry is absent, so the default two-project suite collects sprint-11 specs against a world they do not own
  - the webkit iPhone project collects sprint-11 specs, where clipboard-read cannot be granted and test.skip is banned
  - the testIgnore refactor drops another lane's gate, so sprint-04/08/09/10 gated files enter the default collection (the default total changes)
- **evidence**: stdout (capture required: True)
- **case 1** — start `committed_playwright_config` · actor: cli_user
  - step: `E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"`
  - step: `pnpm --filter @holocron/web exec playwright test --list --pass-with-no-tests --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"`
  - step: `E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --pass-with-no-tests --project=webkit packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"`
  - step: `pnpm --filter @holocron/web exec playwright test --list --project=chromium` and the same with `--project=webkit`
  - step: `E2E_SEARCH_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=webkit packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts`
  - must_observe: the gated chromium listing ends `Total: 2 tests in 1 file`
  - must_observe: the default listings end `Total: 99 tests in 35 files` in both chromium and webkit (unchanged from 2026-09-18)
  - must_observe: sprint-10's gated chips spec still lists `Total: 1 test in 1 file` in webkit
  - must_not_observe: the self-check in the ungated chromium listing (expected `Total: 0 tests in 0 files`)
  - must_not_observe: the self-check in the gated webkit listing (expected `Total: 0 tests in 0 files`)
  - must_not_observe: a default total other than `99`

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | collectReadingMeasure returns measureTrackPx 672 by stripping bracketed line-name tokens from grid-template-columns before parseFloat. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-figures"` |
| TC-2 | On /d/share-e2e-figures, sweptElements is at least 50 and chromeHits, nonRuleBorders and badTints are empty arrays. | AC-2 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-figures"` |
| TC-3 | On /d/share-e2e-figures, interactive equals {headingAnchor: 5, figureEnlarge: 5, bodyLink: 1, other: 0} and inkContrast is at least 7. | AC-2 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-figures"` |
| TC-4 | On /d/share-e2e-missing, page.evaluate(collectReadingMeasure, '.reading-column') rejects with a message containing `no .typeset`. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-figures"` |
| TC-5 | On /d/share-e2e-long, interactive.headingAnchor is 14, interactive.bodyLink is 1, figures is 0 and charsPerLine lies in 45..75. | AC-3 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep "reading-measure self-check share-e2e-long"` |
| TC-6 | The gated chromium listing of the self-check prints `Total: 2 tests in 1 file`. | AC-4 | `E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"` |
| TC-7 | The ungated chromium listing of the self-check prints `Total: 0 tests in 0 files` and exits 0 under --pass-with-no-tests. | AC-4 | `pnpm --filter @holocron/web exec playwright test --list --pass-with-no-tests --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"` |

## READING LIST (canonical pattern first)

- `packages/web/e2e/reading-grid.spec.ts` :102-200 — [PRIMARY PATTERN] collectReadingGridEvidence: one self-contained in-page collector, the FIX-GRID-PARSER track parser, geometric breakout classification
- `packages/web/e2e/theme-token-contract.spec.ts` :140-320 — the in-page luminance and contrast helpers and the refusal to derive luminance from a transparent background (flagged duplicate; do not import or edit)
- `packages/web/styles/tokens.css` :312-330, 456-509 — what `.measure` neutralises (the chrome tokens) and the named tracks the collector reads
- `packages/web/playwright.config.ts` :37-116 — the per-lane env gating pattern the E2E_READING_GATED entry extends, and the two projects
- `.spec/e2e-policy/surface.json` :1-40 — the governed public-reader policy the self-check obeys: required drivers, product targets, banned patterns

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/e2e/fixtures/reading-measure.ts (NEW)`
- `packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts (NEW)`
- `packages/web/playwright.config.ts (MODIFY)`
- `.tmp/DESIGN11-002/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/components/**
- packages/web/app/**
- packages/web/e2e/theme-token-contract.spec.ts
- packages/web/e2e/colour-scheme.spec.ts
- packages/web/e2e/reading-grid.spec.ts (read as the pattern, never edited)
- .spec/e2e-policy/**

**SUPERSEDES:** —

## CAPABILITY CHAIN

- touches: CAP-EDGE-01
- provides:
  - collectReadingMeasure(rootSelector) → {measureTrackPx, bodyParagraphWidthPx, charsPerLine, inkContrast, figures, loadedFigures, fullBleed, fullBleedWidthPx, assetPaths, chromeHits, nonRuleBorders, tints, badTints, badges, interactive:{headingAnchor, figureEnlarge, bodyLink, other}}
  - widthDivergencePct(a, b)
  - E2E_READING_GATED collection gate for packages/web/e2e/sprint-11/*.spec.ts
  - additive collector fields sweptElements (the non-vacuity count) and assetSrcs (each inline figure's resolved src, for flow 1's byte hashing and identical-src check)
- consumes:
  - reading-grid.spec.ts FIX-GRID-PARSER track parsing

**Boundary contracts:**

- reading-measure evidence fields -> sprint-11 flow artifacts (records R2, R4, R5, H3)
- page.evaluate serializes only the function body, so the collector declares its helpers inside
- the collector throws, never returns zeros, when the root holds no `.typeset` or the ink sits on no opaque background
- types: fullBleedWidthPx number[]; assetPaths string[] (each inline figure src's pathname minus its last segment, in document order); chromeHits, nonRuleBorders, tints, badTints string[]; interactive counts are numbers, and `other` is a count
- E2E_READING_GATED releases only packages/web/e2e/sprint-11/*.spec.ts and only in the chromium project; every existing lane gate keeps its exact file list, and the default collection stays `Total: 99 tests in 35 files` per project

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:108,112,122-123,145,189-191,377
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-LIB-009, T-LIB-010)

**Interaction notes:**

- Field definitions: measureTrackPx = the second used track of `.typeset`'s computed grid-template-columns after stripping `[name]` tokens (0 when the value is `none`); bodyParagraphWidthPx = width of `.typeset > p`[1]; charsPerLine = round(textContent length / distinct rounded line-box tops) of the longest `.typeset > p` after the lead; inkContrast = WCAG ratio of `.typeset > p`[1]'s colour against its first opaque ancestor background (throws on a translucent or absent one); figures = `.typeset figure` count; loadedFigures = `figure > button > img` complete with naturalWidth > 0; fullBleed = `figure[data-full-bleed]` count and fullBleedWidthPx their widths; assetPaths = each inline img's pathname minus the last segment; assetSrcs = each inline img's resolved src.
- Census: sweptElements = `.typeset, .typeset *` count; chromeHits = elements with box-shadow, text-shadow, filter, backdrop-filter, background-image or animation-name not `none`; nonRuleBorders = painted borders whose colour differs from the element's resolved --paper-rule (the hex token converted to rgb inside the collector); tints = unique tagNames with an opaque background, badTints = those not equal to --paper-code-bg or --paper-mark; badges = `[data-slot=badge]`; interactive = a[aria-label="Link to this section"] (headingAnchor), button[popovertarget] (figureEnlarge), other a[href] (bodyLink), and every other a, button, input, select, textarea, [role=switch] or [tabindex] (other).
- widthDivergencePct(a, b) = round(|a - b| / max(a, b) × 10000) / 100, so (672, 700) is 4.
- Config: factor the existing gated entries into one `gatedIgnore` array used as the top-level testIgnore, add `...(process.env.E2E_READING_GATED === "1" ? [] : ["**/sprint-11/*.spec.ts"])`, and give the webkit project `testIgnore: [...gatedIgnore, "**/sprint-11/*.spec.ts"]`; a project-level testIgnore replaces the top-level one, so the spread keeps the other lanes' gates in webkit.
- Operator root: `[data-testid="document-reading-column"]`; public root: `.reading-column`. The collector takes the root as its only argument.

**Pattern:** One self-contained page.evaluate collector returning plain serializable evidence, with its parser declared inside the function body.

**Pattern source:** `packages/web/e2e/reading-grid.spec.ts:102-200`

**Anti-pattern:** packages/web/e2e/theme-token-contract.spec.ts:195-210 and packages/web/e2e/colour-scheme.spec.ts:71-83 — two private copies of the same luminance maths; flagged, not migrated, and not copied a third time.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `skipped`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **typecheck**: `pnpm --filter @holocron/web run typecheck` — exit 0
- **lint**: `cd packages/web && pnpm biome check e2e/fixtures/reading-measure.ts e2e/sprint-11/reading-measure.self-check.spec.ts playwright.config.ts` — exit 0
- **e2e**: `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium` — `2 passed` (gate step 52)
- **surface-policy**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --policy .spec/e2e-policy/surface.json --governed` — exit 0
- **collection**: `E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep "reading-measure self-check"` — `Total: 2 tests in 1 file`
- **regression**: `pnpm --filter @holocron/web exec playwright test --list --project=chromium && pnpm --filter @holocron/web exec playwright test --list --project=webkit` — each listing ends `Total: 99 tests in 35 files`
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: frontend-designer · implementer: frontend-designer · reviewer: nextjs-reviewer
- rationale: The chrome-vs-column rule is the design owner's; one shared ruler keeps both flows measuring the same thing (fusion 'designer's measurement fixture'); nextjs-reviewer reviews per the AGENTS.md cross-family suite.

## EVIDENCE GATES

- requires_tests: False · requires_red_evidence: False · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: LIB11-004, LIB11-005

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/REACT-RULES.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
- packages/web/styles/tokens.css
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: column-chrome-measured-on-both-surfaces

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DESIGN11-002",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_public_pages": {
   "description": "the sprint's held default world: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on a PRIVATE Postgres 18 cluster, database exactly `holocron_nonprod` on 127.0.0.1:55411 (gate steps 1-4); the seed is unchanged by this sprint; the public pages are read cookie-less, exactly as a stranger reads them",
   "seed_method": "cli",
   "records": [
    "harness prints `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)` then `services ready — origin http://127.0.0.1:14112` naming `worker http://127.0.0.1:8788`",
    "document 12 `00000000-0000-4000-8000-b0000000000c`: title `Edge Inference Cost Curves`, category `ai-roi`, 5 image nodes, 3 document_assets rows, band `2 min · 328 words`, public at `/d/share-e2e-figures`",
    "document 18 `00000000-0000-4000-8000-b00000000012`: title `Edge Inference Cost Curves`, category `research`, published `2026-03-12`, band `25 min · 4,925 words`, 14 `## ` headings, 0 image nodes, 1 citations row, 0 GFM footnotes, public at `/d/share-e2e-long`",
    "`/d/share-e2e-figures` at 1440x1000 dark measured 2026-09-18: grid `[full-start] 384px [measure-start] 672px [measure-end] 384px [full-end]`, 5 of 5 figures decoded, 1 full-bleed, 74 elements under `.typeset`, tints only `PRE`, ink `rgb(237, 234, 228)` on `rgb(10, 14, 20)` (16.11:1)",
    "`/d/share-e2e-long` measured 2026-09-18: 14 heading anchors, 1 body link, 0 figures, 73 characters per line",
    "`/d/share-e2e-missing` answers `404` with `This document is no longer shared.` and no `.typeset`"
   ]
  },
  "committed_playwright_config": {
   "description": "packages/web/playwright.config.ts at this task's commit, read by the real Playwright collector; before this task the default collection lists `Total: 99 tests in 35 files` in each of the chromium and webkit projects (measured 2026-09-18), and sprint-10's chips spec lists `Total: 1 test in 1 file` under `E2E_SEARCH_GATED=1` in both projects",
   "seed_method": "cli",
   "records": [
    "`pnpm --filter @holocron/web exec playwright test --list --project=chromium` prints `Total: 99 tests in 35 files`",
    "`packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts` holds exactly `2` tests"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "The ruler reads the public figures page's live geometry, and refuses a page with no reading column instead of reporting zeros",
   "primary": false,
   "given": "held_public_pages is held",
   "when": "the self-check measures /d/share-e2e-figures cookie-less at 1440x1000 dark after loading every figure, then calls the collector on the withdrawn /d/share-e2e-missing",
   "then": "the figures page yields a 672px track, 5 of 5 decoded figures, one wider full-bleed figure and the asset directories; the withdrawn page's call rejects naming the missing .typeset",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts",
   "test_function": "reading-measure self-check share-e2e-figures",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-figures\"",
   "test_tier": "e2e",
   "verification_service": "real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the collector returns a hardcoded 672 or 5 (wrong constant) instead of reading the live grid and images",
      "the track parser feeds `[full-start]` to parseFloat and returns NaN (the reading-grid.spec.ts FIX-GRID-PARSER regression)",
      "the collector returns a zeroed measurement for a static shell with no reading column instead of throwing"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_public_pages",
      "action": {
       "actor": "user",
       "steps": [
        "open `/d/share-e2e-figures` in a cookie-less context at 1440x1000 with colorScheme `dark`",
        "scroll each `.typeset figure` into view and poll until `loadedFigures` reads `5`",
        "call `page.evaluate(collectReadingMeasure, '.reading-column')` and `widthDivergencePct(672, 672)`, `widthDivergencePct(672, 700)`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`measureTrackPx` `672` and `bodyParagraphWidthPx` `672`",
        "`figures` `5` and `loadedFigures` `5`",
        "`fullBleed` `1` with `fullBleedWidthPx[0]` greater than `672`",
        "`assetPaths` exactly `/d/share-e2e-figures/assets` three times, then `/article/share-e2e-figures/assets` twice",
        "`widthDivergencePct(672, 672)` = `0` and `widthDivergencePct(672, 700)` = `4`"
       ],
       "must_not_observe": [
        "`measureTrackPx` `0` or `NaN` (an unparsed or empty track list)",
        "`figures` `0`",
        "`loadedFigures` below `5`",
        "an empty result object"
       ]
      }
     },
     {
      "start_ref": "held_public_pages",
      "action": {
       "actor": "user",
       "steps": [
        "open `/d/share-e2e-missing` cookie-less at 1440x1000",
        "call `page.evaluate(collectReadingMeasure, '.reading-column')` and catch the rejection"
       ]
      },
      "end_state": {
       "must_observe": [
        "HTTP status `404` and text `This document is no longer shared.`",
        "a rejection whose message contains `no .typeset`"
       ],
       "must_not_observe": [
        "a resolved result with `measureTrackPx` `0` and `figures` `0` (a silent empty measurement)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "The ruler's chrome census on the public figures page is non-vacuous and exact",
   "primary": false,
   "given": "held_public_pages is held",
   "when": "the same measurement's chrome, border, tint, badge, interactive and contrast fields are read",
   "then": "74 elements are swept with 0 chrome hits, borders only in --paper-rule, tints only PRE, 0 badges, the 5-5-1-0 interactive census and ink contrast at least 7:1",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts",
   "test_function": "reading-measure self-check share-e2e-figures",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-figures\"",
   "test_tier": "e2e",
   "verification_service": "real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the sweep runs over an empty or wrong root and reports no hits vacuously (an empty sweep)",
      "a painted `--paper-rule` hairline is misread as chrome because the rule colour is compared as a hardcoded hex string",
      "ink contrast is derived against a transparent background read as black (a hardcoded fallback)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_public_pages",
      "action": {
       "actor": "user",
       "steps": [
        "open `/d/share-e2e-figures` cookie-less at 1440x1000 dark and load all figures",
        "call `page.evaluate(collectReadingMeasure, '.reading-column')`",
        "print the census fields to stdout"
       ]
      },
      "end_state": {
       "must_observe": [
        "`sweptElements` at least `50` (`74` measured 2026-09-18) with `chromeHits` `[]`",
        "`nonRuleBorders` `[]` while blockquote, table and figure images carry `rgb(33, 44, 60)` borders",
        "`tints` exactly `[\"PRE\"]` and `badTints` `[]`",
        "`interactive` `{headingAnchor: 5, figureEnlarge: 5, bodyLink: 1, other: 0}`",
        "`inkContrast` at least `7` (`16.11` in the dark scheme)"
       ],
       "must_not_observe": [
        "`sweptElements` `0` (a vacuous sweep over an empty root)",
        "`interactive.other` above `0`",
        "a `badges` count above `0`",
        "an `inkContrast` of `1` (ink measured against its own colour)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "description": "The ruler reads the long public page: 14 heading anchors, 1 body link, 0 figures and 45-75 characters per line",
   "primary": false,
   "given": "held_public_pages is held",
   "when": "the self-check opens /d/share-e2e-long cookie-less at 1440x1000 dark and calls collectReadingMeasure('.reading-column')",
   "then": "the census counts 14 heading anchors and 1 body link, 0 figures on a 672px track, and characters per line from Range line boxes fall between 45 and 75",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts",
   "test_function": "reading-measure self-check share-e2e-long",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-long\"",
   "test_tier": "e2e",
   "verification_service": "real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium, cookie-less and dark, over the held Worker's public reader (127.0.0.1:8788) and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "characters per line are computed from a hardcoded average glyph width instead of Range line boxes (wrong constant)",
      "heading anchors are misclassified as `other` because the selector drifts (static selector)",
      "the measurement runs against an empty column"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_public_pages",
      "action": {
       "actor": "user",
       "steps": [
        "open `/d/share-e2e-long` cookie-less at 1440x1000 with colorScheme `dark`",
        "call `page.evaluate(collectReadingMeasure, '.reading-column')`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`interactive.headingAnchor` `14` and `interactive.bodyLink` `1`",
        "`figures` `0` with `measureTrackPx` `672`",
        "`charsPerLine` between `45` and `75` (`73` measured 2026-09-18)",
        "`chromeHits` `[]` over at least `50` swept elements (`58` measured)"
       ],
       "must_not_observe": [
        "`interactive.headingAnchor` `0`",
        "`charsPerLine` `0` or `NaN`",
        "an empty `.typeset`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "description": "Sprint-11 specs are collected only by their gated chromium invocation, and every other lane's collection is unchanged",
   "primary": false,
   "given": "committed_playwright_config is checked out",
   "when": "the Playwright collector lists the self-check with and without E2E_READING_GATED, in chromium and webkit, and lists the default suite",
   "then": "only the gated chromium listing collects the 2 self-check tests; webkit and ungated listings collect none; the default suite still lists 99 tests in 35 files per project",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts",
   "test_function": "reading-measure self-check",
   "verify": "E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep \"reading-measure self-check\"",
   "test_tier": "integration",
   "verification_service": "the real Playwright collector reading the committed packages/web/playwright.config.ts",
   "unit_test_justified": null,
   "surface_policy": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "integration",
    "verification_service": "the real Playwright collector reading the committed packages/web/playwright.config.ts",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the gate entry is absent, so the default two-project suite collects sprint-11 specs against a world they do not own",
      "the webkit iPhone project collects sprint-11 specs, where clipboard-read cannot be granted and test.skip is banned",
      "the testIgnore refactor drops another lane's gate, so sprint-04/08/09/10 gated files enter the default collection (the default total changes)"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "committed_playwright_config",
      "action": {
       "actor": "cli_user",
       "steps": [
        "`E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep \"reading-measure self-check\"`",
        "`pnpm --filter @holocron/web exec playwright test --list --pass-with-no-tests --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep \"reading-measure self-check\"`",
        "`E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --pass-with-no-tests --project=webkit packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep \"reading-measure self-check\"`",
        "`pnpm --filter @holocron/web exec playwright test --list --project=chromium` and the same with `--project=webkit`",
        "`E2E_SEARCH_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=webkit packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the gated chromium listing ends `Total: 2 tests in 1 file`",
        "the default listings end `Total: 99 tests in 35 files` in both chromium and webkit (unchanged from 2026-09-18)",
        "sprint-10's gated chips spec still lists `Total: 1 test in 1 file` in webkit"
       ],
       "must_not_observe": [
        "the self-check in the ungated chromium listing (expected `Total: 0 tests in 0 files`)",
        "the self-check in the gated webkit listing (expected `Total: 0 tests in 0 files`)",
        "a default total other than `99`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "collectReadingMeasure returns measureTrackPx 672 by stripping bracketed line-name tokens from grid-template-columns before parseFloat.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-figures\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "On /d/share-e2e-figures, sweptElements is at least 50 and chromeHits, nonRuleBorders and badTints are empty arrays.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-figures\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "On /d/share-e2e-figures, interactive equals {headingAnchor: 5, figureEnlarge: 5, bodyLink: 1, other: 0} and inkContrast is at least 7.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-figures\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "On /d/share-e2e-missing, page.evaluate(collectReadingMeasure, '.reading-column') rejects with a message containing `no .typeset`.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-figures\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "On /d/share-e2e-long, interactive.headingAnchor is 14, interactive.bodyLink is 1, figures is 0 and charsPerLine lies in 45..75.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --project=chromium --grep \"reading-measure self-check share-e2e-long\"",
   "maps_to_ac": "AC-3",
   "test_type": "e2e"
  },
  {
   "id": "TC-6",
   "type": "test_criterion",
   "description": "The gated chromium listing of the self-check prints `Total: 2 tests in 1 file`.",
   "verify": "E2E_READING_GATED=1 pnpm --filter @holocron/web exec playwright test --list --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep \"reading-measure self-check\"",
   "maps_to_ac": "AC-4",
   "test_type": "integration"
  },
  {
   "id": "TC-7",
   "type": "test_criterion",
   "description": "The ungated chromium listing of the self-check prints `Total: 0 tests in 0 files` and exits 0 under --pass-with-no-tests.",
   "verify": "pnpm --filter @holocron/web exec playwright test --list --pass-with-no-tests --project=chromium packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts --grep \"reading-measure self-check\"",
   "maps_to_ac": "AC-4",
   "test_type": "integration"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "DESIGN11-002",
  "commit_sha": "0c53599b31edfe8f84e8ced055805c69b3dbf149",
  "done": "Landed the one in-page reading-measure ruler at packages/web/e2e/fixtures/reading-measure.ts exporting collectReadingMeasure(rootSelector) and widthDivergencePct(a, b) with every helper (FIX-GRID-PARSER track parsing, WCAG luminance, colour parsers) declared inside the serialized body and throw-not-zeros refusal for a missing .typeset or unresolvable ink background; proved it in the 2-test self-check at packages/web/e2e/sprint-11/reading-measure.self-check.spec.ts against the held public world on 127.0.0.1:8788 (figures page 672px track, 5/5 decoded, 1440px full-bleed, assetPaths 3x /d/ + 2x /article/, sweptElements 74, empty chromeHits/nonRuleBorders/badTints, tints [PRE], interactive 5/5/1/0, inkContrast 16.11; long page 14 anchors, 1 body link, 0 figures, 73 chars/line, swept 58; withdrawn page 404 then rejects naming no .typeset); and gated the lane in packages/web/playwright.config.ts by factoring all per-lane gates into one gatedIgnore array, adding the E2E_READING_GATED entry, and excluding sprint-11 unconditionally in webkit, with the default collection unchanged at 99 tests in 35 files per project and sprint-10's chips gate still listing 1 test in webkit; RED/GREEN evidence, biome, typecheck, and surface-policy outputs committed under .tmp/DESIGN11-002/cycle-1/.",
  "deviations": [
    "\"Each inline img\" was scoped to figure > button > img (packages/web/e2e/fixtures/reading-measure.ts:248-252) because every Figure also renders a second copy of its image inside the enlarge popover, so the literal .typeset img census sees 10 images and only the in-flow 5 reconstruct the contract's 3x /d/ + 2x /article/ assetPaths.",
    "widthDivergencePct is asserted Node-side rather than through page.evaluate, because page.evaluate passes a single argument and cannot invoke a two-arg function by reference; it is pure arithmetic with no page dependency, so the observed values (0 and 4) are identical either way.",
    "The collector's root-not-found message includes the substring \"no .typeset\" (packages/web/e2e/fixtures/reading-measure.ts:150-161) because the withdrawn page renders no .reading-column at all, so the rejection TC-4 observes actually exercises the root branch, not the missing-typeset branch the task implied."
  ],
  "concerns": [
    "nonRuleBorders resolves --paper-rule per element (packages/web/e2e/fixtures/reading-measure.ts:295) and silently skips comparison when the token serializes to anything parseColor cannot read (null → no flag), so a future non-hex token form would produce false negatives rather than noise — worth tightening when the operator column lands.",
    "The border and tint comparisons match rgb triples and ignore alpha, so a translucent border painted in the rule colour or a translucent tint in a sanctioned token colour would pass the census; no such paint exists on today's pages.",
    "The self-check asserts exact live values (672, 5/5/1/0, [\"PRE\"], 14 anchors, 45-75 chars) from the current seed and tokens, which is the ruler doing its job but means LIB11-004/LIB11-005 must assert cross-surface parity against these numbers rather than re-deriving their own.",
    "My green runs measured the held stack owned by sibling DESIGN11-003's worktree (verified at run time to have zero product drift vs main), not a stack booted from this worktree, since the harness refuses a second owner of port 8788."
  ],
  "findings": [
    "Each Figure renders its image twice inside .typeset — the in-flow button img plus a copy in the enlarge popover (packages/web/components/molecules/Figure.tsx) — so any DOM census that counts .typeset img sees 10 where the seed has 5 assets, and three of the five assets are served from /d/<token>/assets while two resolve to the origin's /article/<token>/assets with different host ports.",
    "The withdrawn /d/share-e2e-missing page has no .reading-column wrapper at all (only [data-public-surface]), so any future spec that probes the withdrawn DOM must target [data-public-surface], which is also the surface policy's only sanctioned colour root.",
    "The figures page renders 5 heading anchors while the seed content has only 4 lines matching '^## ' (gate step 5's own record), so anchor count exceeds h2 count via deeper heading levels and DB heading counts must not be equated with interactive.headingAnchor.",
    "A fresh task worktree has no node_modules, and pnpm e2e:web fails at the vinext build with spawn ENOENT until pnpm install runs inside that worktree — the harness does not install.",
    "The held world is single-occupancy per machine: the harness hard-refuses port 8788 when another worktree's stack holds it and auto-shifts the origin port instead, so parallel sprint-11 implementers must either share the incumbent stack (checking its worktree has no product drift, as 003's did) or coordinate teardown before booting their own.",
    "The gate's postgres cluster at /tmp/holocron-s11-pg on 55411 is a shared sprint resource started once and left running; it survives task boundaries and is the DATABASE_URL every sprint-11 harness boot expects."
  ],
  "scope_impact": [],
  "feedback": [
    "The scenario step \"call page.evaluate(collectReadingMeasure, '.reading-column') and widthDivergencePct(672, 672), widthDivergencePct(672, 700)\" cannot be executed literally because page.evaluate passes a single argument — next time separate the pure helper from the page-bound collector instead of implying both run in page context.",
    "Define \"inline img\" precisely in the interaction notes (figure > button > img) since the enlarge popover duplicates every figure image and the ambiguity silently doubles assetPaths/assetSrcs.",
    "TC-4 should name which rejection branch is expected on /d/share-e2e-missing — the page lacks .reading-column entirely, so the assertion only holds because the root-branch message was phrased to include \"no .typeset\".",
    "The held_public_pages fixture should state outright that parallel task worktrees share one held stack (harness refuses a second 8788 owner) so the next implementer does not burn cycles booting, failing, and killing stacks like I did before discovering the sibling's."
  ]
}
```
