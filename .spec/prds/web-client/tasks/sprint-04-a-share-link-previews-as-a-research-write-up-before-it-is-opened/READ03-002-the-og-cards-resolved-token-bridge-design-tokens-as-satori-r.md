# TASK: READ03-002 — The OG card's resolved-token bridge: design tokens as Satori-readable constants, pinned by parity

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** DESIGN · **Points:** 2 · **Wave:** A
> **Status:** ✅ Completed
> **Commit:** ea2a4efe9866aa236fbd59618fc269d5e721979c · **Priority:** P1 · **Assignee:** frontend-designer · **Proposed by:** frontend-designer
> **TDD_MODE:** skipped · **RED_GREEN_REQUIRED:** no

## What this does

Author packages/web/lib/og-card/tokens.ts (NEW): the DARK-palette resolved constants the 1200x630 unfurl card consumes, so Satori — which reads inline styles only, no Tailwind classes, no var(--…) — can render the card from the design system without duplicating a single literal. Pin the bridge by extending the EXISTING token-parity test with og-card parity assertions.

## Why

`pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts` exits 0 with the six READ02-011 tests and the new READ03-002 assertions green: every consumed constant equals the extracted .dark value (whitespace-normalised), the ramp/canvas/split metrics are pinned exactly, the glyph path is byte-identical to BrandMark.tsx's d attribute, and a mutated tokens.css copy with one dark value altered fails the new assertions naming the drifted constant and both values.

## How to verify

- **tests:** `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts` — exit 0 reporting 6 pre-existing + 4 new tests
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **scope:** `git diff --name-only` — subset of write_allowed; tokens.css untouched

## Scope

**WRITE-ALLOWED:**

- `packages/web/lib/og-card/tokens.ts (NEW)`
- `packages/web/styles/__tests__/token-parity.test.ts (MODIFY)`

**WRITE-PROHIBITED:**

- `packages/web/styles/tokens.css — the bridge resolves committed values; editing the source of truth from the bridge task is the failure mode the parity test exists to catch`
- `packages/web/components/organisms/** — UnfurlCard.tsx and its stories are READ03-003's (wave B)`
- `Any file not listed in write_allowed`

**SUPERSEDES:** `packages/web/styles/__tests__/token-parity.test.ts`

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST extend the EXISTING parity test file with a new describe block reusing extractBlocks/normaliseValue; all six pre-existing READ02-011 tests must still pass verbatim.
- MUST: MUST lift the facet-glyph path data VERBATIM from BrandMark.tsx; the card glyph and the product glyph are one mark.
- NEVER: NEVER edit packages/web/styles/tokens.css. The bridge resolves committed values; the parity test is the enforcement, not the license.
- NEVER: NEVER weaken or rewrite the existing READ02-011 parity suite.
- NEVER: NEVER introduce a second copy of a resolved literal at consume time — OGCard (READ03-003) and the updated UnfurlCard import from lib/og-card/tokens.ts only; a hex literal appearing in a component is exactly the drift this task exists to prevent.
- STRICTLY: No Satori, resvg, font or DOM dependency inside tokens.ts — constants only, exported as one frozen object (OG_TOKENS).
- STRICTLY: Do NOT codegen tokens.ts from tokens.css at build time — a codegen step hides which values are consumed and breaks the node lane's static read.

## SPECIFICATION

**Objective:** Author packages/web/lib/og-card/tokens.ts (NEW): the DARK-palette resolved constants the 1200x630 unfurl card consumes, so Satori — which reads inline styles only, no Tailwind classes, no var(--…) — can render the card from the design system without duplicating a single literal. Pin the bridge by extending the EXISTING token-parity test with og-card parity assertions.

**Success state:** `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts` exits 0 with the six READ02-011 tests and the new READ03-002 assertions green: every consumed constant equals the extracted .dark value (whitespace-normalised), the ramp/canvas/split metrics are pinned exactly, the glyph path is byte-identical to BrandMark.tsx's d attribute, and a mutated tokens.css copy with one dark value altered fails the new assertions naming the drifted constant and both values.
**Shape:** One export surface (a frozen OG_TOKENS object): colours { background #0a0e14, foreground #e8e4de, edgeAccent #f5a623, mutedInk #9fadc0, facetLineStops }, geometry { canvas 1200x630, padding 64, heroSplit 58/42, facetCut '14px', edgeAccentBar 4 }, type { titleFontSize 56, titleLineHeight 1.15, titleFontWeight 650, titleLineClamp 3, watermarkOpacity 0.08 }, glyph { path 'M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z', viewBox '0 0 20 20' }.

## CAPABILITY CHAIN

- **Touches:** —
- **Provides:** ["packages/web/lib/og-card/tokens.ts (NEW) — the Satori-readable resolved constants: the DARK-palette colours (background #0a0e14, foreground #e8e4de, edge-accent #f5a623, muted ink #9fadc0, the --facet-line gradient stops), facet-cut 14px, the title ramp 56px/1.15/650 with a 3-line clamp, 64px padding, the 1200x630 canvas and 58/42 split metrics, and the facet-glyph path data lifted verbatim from BrandMark.tsx", "READ03-002 parity assertions inside packages/web/styles/__tests__/token-parity.test.ts — machine proof that every consumed constant equals the committed .dark / dark-media-query value", "the single composition-truth module both renderers import (READ03-003's OGCard and the updated UnfurlCard)"]
- **Consumes:** ["packages/web/styles/tokens.css .dark block and dark media block — read-only", "packages/web/components/BrandMark.tsx glyph geometry — read-only, lifted verbatim", "the existing extraction harness in token-parity.test.ts (extractBlocks / normaliseValue) — extended, never rewritten"]
- **Boundary contracts:

- Every colour and geometry constant the OG card renders equals the committed tokens.css dark-palette value — cross-artifact parity, asserted by the extended token-parity.test.ts
- The facet-glyph path data in lib/og-card/tokens.ts is byte-identical to BrandMark.tsx's path — one glyph geometry, two renderers
- tokens.ts is constants only: zero Satori/render imports, zero DOM imports — importable identically by the vitest node lane and by UnfurlCard's DOM renderer; tokens.css itself is read-only to this task

## FIXTURES (shared seed map)

```json
{
  "committed-tokens-css": {
    "description": "The committed packages/web/styles/tokens.css at HEAD — the .dark rule (lines 170-234) and the @media (prefers-color-scheme: dark) :root rule (lines 240-310) each declaring the identical dark palette the OG card reads. A committed repo artifact: the test reads the file in place.",
    "seed_method": "migration_fixture",
    "records": [
      ".dark declares --background: #0a0e14 and --foreground: #e8e4de",
      ".dark declares --edge-accent: #f5a623 and --muted-foreground: #9fadc0",
      "both dark blocks declare --facet-cut: 14px and the identical --facet-line gradient",
      "the existing extractBlocks harness already locates both blocks and fails loudly (TokenParityExtractionError) on a silent no-match"
    ]
  },
  "committed-brand-mark-glyph": {
    "description": "packages/web/components/BrandMark.tsx at HEAD — the monochrome facet glyph the card must render with identical geometry. Committed source, read in place.",
    "seed_method": "migration_fixture",
    "records": [
      "glyph path d=\"M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z\"",
      "viewBox=\"0 0 20 20\"",
      "the watermark variant paints opacity 0.08"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: Every colour constant the card consumes equals the committed dark block [PRIMARY]

**GIVEN:** the committed packages/web/styles/tokens.css whose .dark and dark-media blocks both declare the dark palette, and the new OG_TOKENS colour surface in packages/web/lib/og-card/tokens.ts
**WHEN:** the vitest lane extracts both dark blocks with the existing extractBlocks harness and compares every consumed colour constant against the extracted .dark value
**THEN:** background, foreground, edgeAccent, mutedInk and the facet-line stops each equal the committed value exactly — not a second copy of the literal

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the committed tokens.css plus the vitest node lane
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/styles/__tests__/token-parity.test.ts
- **TEST_FUNCTION:** `READ03-002/og-card-colour-constants-equal-the-committed-dark-block`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-colour-constants-equal-the-committed-dark-block"`

**SCENARIO:**
```json
{
  "primary": true,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the committed tokens.css plus the vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "any consumed constant is a hand-copied literal that has drifted from the committed .dark value — the comparison is against the extracted block, not a twin literal",
      "tokens.css's dark blocks are retuned without updating the bridge — the stale constant no longer equals the extracted value",
      "the extraction anchors silently match nothing and the assertions pass vacuously — the inherited loud-failure convention refuses a zero-property map",
      "OG_TOKENS exports no colours and the test compares undefined against undefined without a presence check",
      "a static or hardcoded shell would pass every assertion unchanged"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "committed-tokens-css",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run the -t selected vitest lane; it extracts both dark blocks and compares OG_TOKENS colours against the extracted .dark values, whitespace-normalised"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code 0",
          "background equals \"#0a0e14\" — the extracted .dark --background",
          "foreground equals \"#e8e4de\"",
          "edgeAccent equals \"#f5a623\"",
          "mutedInk equals \"#9fadc0\"",
          "the facet-line stops equal the .dark gradient rgb(245 166 35 / 0.55) to rgb(245 166 35 / 0) at 60%"
        ],
        "must_not_observe": [
          "a value mismatch report naming any consumed constant",
          "a vacuous pass with 0 READ03-002 assertions selected"
        ]
      }
    }
  ]
}
```

### AC-2: The ramp, canvas, padding, split and cut are pinned exactly

**GIVEN:** the committed tokens.css and the OG_TOKENS geometry/type surface
**WHEN:** the lane asserts each layout metric the ui-infrastructure unfurl-card section names
**THEN:** canvas 1200x630, padding 64, hero split 58/42, facetCut equal to both dark blocks' --facet-cut, a 4px edge-accent bar, and the title ramp exactly 56/1.15/650 clamped to 3 lines

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the committed tokens.css plus the vitest node lane
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/styles/__tests__/token-parity.test.ts
- **TEST_FUNCTION:** `READ03-002/og-card-ramp-canvas-and-split-metrics-are-pinned-exactly`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-ramp-canvas-and-split-metrics-are-pinned-exactly"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the committed tokens.css plus the vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the canvas is any other size (e.g. the 600x315 og floor or 1200x628) — dimensions are asserted as exact numbers",
      "the facet cut is hardcoded to a value that diverges from tokens.css's --facet-cut — the cut is compared against the extracted token, not a twin literal",
      "the clamp is implemented by shrinking the ramp (e.g. 48px to fit three lines) — titleFontSize is pinned at 56 and titleLineClamp at 3 independently",
      "the split drifts from 58/42 — both percentages are asserted exactly"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "committed-tokens-css",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run the -t selected vitest lane asserting every metric literal and re-deriving facetCut from the extracted dark blocks"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code 0",
          "canvas is exactly { width: 1200, height: 630 }",
          "padding is exactly 64 and the edge-accent bar exactly 4",
          "heroSplit is exactly { titlePercent: 58, imagePercent: 42 }",
          "facetCut equals \"14px\" — the value both dark blocks declare",
          "the title ramp is exactly fontSize 56 / lineHeight 1.15 / fontWeight 650 with titleLineClamp 3"
        ],
        "must_not_observe": [
          "a 600x315 or 0x0 canvas",
          "a padding of 40 or 48",
          "a clamp achieved by any fontSize other than 56",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```

### AC-3: The facet-glyph path is lifted verbatim from BrandMark

**GIVEN:** packages/web/components/BrandMark.tsx at HEAD carrying the glyph path, and the OG_TOKENS glyph surface
**WHEN:** the lane reads BrandMark.tsx's path d attribute and viewBox from the committed source and compares
**THEN:** the bridge's glyph path is byte-identical to the component's, with viewBox 0 0 20 20 and watermark opacity exactly 0.08

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the committed tokens.css plus the vitest node lane
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/styles/__tests__/token-parity.test.ts
- **TEST_FUNCTION:** `READ03-002/og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the committed tokens.css plus the vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the glyph is redrawn, rescaled or 'rounded' for the card — the path string is compared byte-for-byte against BrandMark.tsx's committed d attribute",
      "the viewBox is changed (e.g. 0 0 24 24) — asserted exactly",
      "the watermark opacity is typo'd to 0.8 or 0.008 — asserted exactly 0.08",
      "the component's path is later edited without updating the bridge — the cross-file comparison turns red the same day",
      "a static or hardcoded shell would pass every assertion unchanged"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "committed-brand-mark-glyph",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run the -t selected lane; it extracts the path d attribute and viewBox from BrandMark.tsx and compares against OG_TOKENS.glyph"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code 0",
          "the path is exactly \"M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z\" — byte-identical to BrandMark.tsx",
          "viewBox is exactly \"0 0 20 20\"",
          "watermarkOpacity is exactly 0.08"
        ],
        "must_not_observe": [
          "any character-level difference in the path data",
          "a second glyph geometry that exists only on the card",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```

### AC-4: The parity bites: a drifted tokens.css copy fails, naming the constant

**GIVEN:** a mutated in-memory copy of the committed tokens.css with exactly one .dark value altered (the existing READ02-011 mutated-copy pattern, e.g. --edge-accent #f5a623 to #f5a624)
**WHEN:** the READ03-002 og-card assertions run against the mutated blocks
**THEN:** they fail loudly with a named error identifying the drifted constant and both values — never a silent pass

- **FLOW_REF:** None
- **TEST_TIER:** integration
- **VERIFICATION_SERVICE:** the committed tokens.css plus the vitest node lane
- **SURFACE_POLICY:** None
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/styles/__tests__/token-parity.test.ts
- **TEST_FUNCTION:** `READ03-002/og-card-parity-bites-when-tokens-css-drifts`
- **VERIFY:** `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-parity-bites-when-tokens-css-drifts"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "integration",
  "verification_service": "the committed tokens.css plus the vitest node lane",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the assertions are satisfied by any constant regardless of the committed value (a tautology) — the mutated copy with one altered value must break them",
      "the failure message omits the constant name or the two values, leaving a 3am token edit non-actionable",
      "the mutation is swallowed because the comparison normalises the two values into equality",
      "the mutated copy passes because the assertions read a stale cached parse"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "committed-tokens-css",
      "action": {
        "actor": "cli_user",
        "steps": [
          "Run the -t selected lane; the test builds a mutated copy (one .dark value altered), runs the og-card assertions against it, and inspects the thrown message"
        ]
      },
      "end_state": {
        "must_observe": [
          "exit code 0 (the negative-control test itself passes)",
          "the parity assertions throw on the mutated copy (a thrown Error, not a resolved pass) (count >= 1)",
          "the thrown message contains the literal substring '--edge-accent'",
          "both values #f5a623 and #f5a624 appear in the message"
        ],
        "must_not_observe": [
          "a pass of the og-card assertions against the mutated copy",
          "an unnamed generic failure with no constant or values"
        ]
      }
    }
  ]
}
```


## TEST CRITERIA

| ID | Statement | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | OG_TOKENS.background is exactly #0a0e14, foreground #e8e4de, edgeAccent #f5a623 and mutedInk #9fadc0 — each compared against the extracted .dark value, never a twin literal. | AC-1 | `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-colour-constants-equal-the-committed-dark-block"` |
| TC-2 | The facet-line gradient stops equal the .dark declaration rgb(245 166 35 / 0.55) to rgb(245 166 35 / 0) at 60%, whitespace-normalised. | AC-1 | `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-colour-constants-equal-the-committed-dark-block"` |
| TC-3 | Canvas is exactly 1200x630, padding exactly 64, the accent bar exactly 4px, the hero split exactly 58/42, facetCut exactly the committed --facet-cut (14px), and the title ramp exactly 56/1.15/650 clamped to 3 lines. | AC-2 | `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-ramp-canvas-and-split-metrics-are-pinned-exactly"` |
| TC-4 | The glyph path equals BrandMark.tsx's d attribute byte-for-byte, viewBox 0 0 20 20, watermarkOpacity exactly 0.08. | AC-3 | `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark"` |
| TC-5 | A mutated tokens.css copy with one .dark value altered fails the og-card assertions, naming the drifted constant and both values. | AC-4 | `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002/og-card-parity-bites-when-tokens-css-drifts"` |
| TC-6 | All four READ03-002 tests live inside the extended file and the six pre-existing READ02-011 tests still pass unchanged — the file was extended, not rewritten. | AC-1 | `pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t "READ03-002"` |

## READING LIST

- `packages/web/styles/__tests__/token-parity.test.ts`:26-141, 304-426 — PRIMARY PATTERN — the extraction harness (TOKENS_PATH/DARK_OPEN/extractBlocks/normaliseValue) and the mutated-copy negative-control pattern this task extends; extend, never rewrite
- `packages/web/styles/tokens.css`:166-310 — the .dark block and the dark media block whose values become the constants; the header rules are the constitution the bridge enforces
- `packages/web/components/BrandMark.tsx`:22-35 — the verbatim glyph path data, viewBox and the watermark variant's 0.08 opacity
- `.spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md`:361-371 — the unfurl-card composition every constant encodes
- `.spec/prds/web-client/designs/concepts/Foundations.dc.html`:46-56, 77-80 — the drawn specimens: the facet-line/facet-cut card and the 4px #F5A623 unfurl bar on #0A0E14

## DESIGN

**References:**

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:361-371 — § The unfurl card
- .spec/prds/web-client/designs/concepts/Foundations.dc.html:46-56,77-80 — the drawn facet card and unfurl-bar specimens in the exact resolved dark values
- SPRINT.md — gate steps 13/16 (the pixel judgements these constants serve)

**Pattern:** Resolved-constant bridge pinned by static-source parity: one module resolves the dark palette into Satori-readable literals, and an extension of the existing parity test proves each literal against the committed CSS it resolves — cross-artifact parity where READ02-011 proved intra-file parity.

**Pattern source:** packages/web/styles/__tests__/token-parity.test.ts:143-206 — the extractBlocks harness that already reads the committed file and fails loudly on a silent no-match.

**Anti-pattern:** Codegen from tokens.css at build time; copying the constants into OGCard or UnfurlCard at consume time; pinning the light palette anywhere in the bridge — the card is dark in BOTH themes by design (a raster cannot read prefers-color-scheme), so a light value in the bridge is a defect.

- NOTE: The mirror's hero must be contain (not cover) and must not render the description — flip UnfurlCard to the shared prop contract before pixel review or review approves the wrong artifact (applied in READ03-003).

## AGENT ASSIGNMENT

**Implementer:** frontend-designer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** —
- **Blocks:** READ03-003

## CODING STANDARDS

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md — tokens.css constitution: no hex/rgb/hsl literal in any component file (the bridge is the one sanctioned resolved copy, parity-pinned)
- packages/web/vitest.config.ts — the node-lane include list is why the parity extension lives in the existing file
- Biome formatting; TypeScript strict — no any in the exported surface

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ03-002",
  "tdd_mode": "skipped",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": false,
    "requires_seeded_evidence": false
  },
  "fixtures": {
    "committed-tokens-css": {
      "description": "The committed packages/web/styles/tokens.css at HEAD — the .dark rule (lines 170-234) and the @media (prefers-color-scheme: dark) :root rule (lines 240-310) each declaring the identical dark palette the OG card reads. A committed repo artifact: the test reads the file in place.",
      "seed_method": "migration_fixture",
      "records": [
        ".dark declares --background: #0a0e14 and --foreground: #e8e4de",
        ".dark declares --edge-accent: #f5a623 and --muted-foreground: #9fadc0",
        "both dark blocks declare --facet-cut: 14px and the identical --facet-line gradient",
        "the existing extractBlocks harness already locates both blocks and fails loudly (TokenParityExtractionError) on a silent no-match"
      ]
    },
    "committed-brand-mark-glyph": {
      "description": "packages/web/components/BrandMark.tsx at HEAD — the monochrome facet glyph the card must render with identical geometry. Committed source, read in place.",
      "seed_method": "migration_fixture",
      "records": [
        "glyph path d=\"M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z\"",
        "viewBox=\"0 0 20 20\"",
        "the watermark variant paints opacity 0.08"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "name": "Every colour constant the card consumes equals the committed dark block",
      "maps_to_ac": null,
      "description": "GIVEN the committed packages/web/styles/tokens.css whose .dark and dark-media blocks both declare the dark palette, and the new OG_TOKENS colour surface in packages/web/lib/og-card/tokens.ts WHEN the vitest lane extracts both dark blocks with the existing extractBlocks harness and compares every consumed colour constant against the extracted .dark value THEN background, foreground, edgeAccent, mutedInk and the facet-line stops each equal the committed value exactly — not a second copy of the literal",
      "given": "the committed packages/web/styles/tokens.css whose .dark and dark-media blocks both declare the dark palette, and the new OG_TOKENS colour surface in packages/web/lib/og-card/tokens.ts",
      "when": "the vitest lane extracts both dark blocks with the existing extractBlocks harness and compares every consumed colour constant against the extracted .dark value",
      "then": "background, foreground, edgeAccent, mutedInk and the facet-line stops each equal the committed value exactly — not a second copy of the literal",
      "flow_ref": null,
      "test_file": "packages/web/styles/__tests__/token-parity.test.ts",
      "test_function": "READ03-002/og-card-colour-constants-equal-the-committed-dark-block",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-colour-constants-equal-the-committed-dark-block\"",
      "test_tier": "integration",
      "verification_service": "the committed tokens.css plus the vitest node lane",
      "surface_policy": null,
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the committed tokens.css plus the vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "any consumed constant is a hand-copied literal that has drifted from the committed .dark value — the comparison is against the extracted block, not a twin literal",
            "tokens.css's dark blocks are retuned without updating the bridge — the stale constant no longer equals the extracted value",
            "the extraction anchors silently match nothing and the assertions pass vacuously — the inherited loud-failure convention refuses a zero-property map",
            "OG_TOKENS exports no colours and the test compares undefined against undefined without a presence check",
            "a static or hardcoded shell would pass every assertion unchanged"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "committed-tokens-css",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run the -t selected vitest lane; it extracts both dark blocks and compares OG_TOKENS colours against the extracted .dark values, whitespace-normalised"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0",
                "background equals \"#0a0e14\" — the extracted .dark --background",
                "foreground equals \"#e8e4de\"",
                "edgeAccent equals \"#f5a623\"",
                "mutedInk equals \"#9fadc0\"",
                "the facet-line stops equal the .dark gradient rgb(245 166 35 / 0.55) to rgb(245 166 35 / 0) at 60%"
              ],
              "must_not_observe": [
                "a value mismatch report naming any consumed constant",
                "a vacuous pass with 0 READ03-002 assertions selected"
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
      "name": "The ramp, canvas, padding, split and cut are pinned exactly",
      "maps_to_ac": null,
      "description": "GIVEN the committed tokens.css and the OG_TOKENS geometry/type surface WHEN the lane asserts each layout metric the ui-infrastructure unfurl-card section names THEN canvas 1200x630, padding 64, hero split 58/42, facetCut equal to both dark blocks' --facet-cut, a 4px edge-accent bar, and the title ramp exactly 56/1.15/650 clamped to 3 lines",
      "given": "the committed tokens.css and the OG_TOKENS geometry/type surface",
      "when": "the lane asserts each layout metric the ui-infrastructure unfurl-card section names",
      "then": "canvas 1200x630, padding 64, hero split 58/42, facetCut equal to both dark blocks' --facet-cut, a 4px edge-accent bar, and the title ramp exactly 56/1.15/650 clamped to 3 lines",
      "flow_ref": null,
      "test_file": "packages/web/styles/__tests__/token-parity.test.ts",
      "test_function": "READ03-002/og-card-ramp-canvas-and-split-metrics-are-pinned-exactly",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-ramp-canvas-and-split-metrics-are-pinned-exactly\"",
      "test_tier": "integration",
      "verification_service": "the committed tokens.css plus the vitest node lane",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the committed tokens.css plus the vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the canvas is any other size (e.g. the 600x315 og floor or 1200x628) — dimensions are asserted as exact numbers",
            "the facet cut is hardcoded to a value that diverges from tokens.css's --facet-cut — the cut is compared against the extracted token, not a twin literal",
            "the clamp is implemented by shrinking the ramp (e.g. 48px to fit three lines) — titleFontSize is pinned at 56 and titleLineClamp at 3 independently",
            "the split drifts from 58/42 — both percentages are asserted exactly"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "committed-tokens-css",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run the -t selected vitest lane asserting every metric literal and re-deriving facetCut from the extracted dark blocks"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0",
                "canvas is exactly { width: 1200, height: 630 }",
                "padding is exactly 64 and the edge-accent bar exactly 4",
                "heroSplit is exactly { titlePercent: 58, imagePercent: 42 }",
                "facetCut equals \"14px\" — the value both dark blocks declare",
                "the title ramp is exactly fontSize 56 / lineHeight 1.15 / fontWeight 650 with titleLineClamp 3"
              ],
              "must_not_observe": [
                "a 600x315 or 0x0 canvas",
                "a padding of 40 or 48",
                "a clamp achieved by any fontSize other than 56",
                "the empty/start signature (0 matches / absent element)"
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
      "name": "The facet-glyph path is lifted verbatim from BrandMark",
      "maps_to_ac": null,
      "description": "GIVEN packages/web/components/BrandMark.tsx at HEAD carrying the glyph path, and the OG_TOKENS glyph surface WHEN the lane reads BrandMark.tsx's path d attribute and viewBox from the committed source and compares THEN the bridge's glyph path is byte-identical to the component's, with viewBox 0 0 20 20 and watermark opacity exactly 0.08",
      "given": "packages/web/components/BrandMark.tsx at HEAD carrying the glyph path, and the OG_TOKENS glyph surface",
      "when": "the lane reads BrandMark.tsx's path d attribute and viewBox from the committed source and compares",
      "then": "the bridge's glyph path is byte-identical to the component's, with viewBox 0 0 20 20 and watermark opacity exactly 0.08",
      "flow_ref": null,
      "test_file": "packages/web/styles/__tests__/token-parity.test.ts",
      "test_function": "READ03-002/og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark\"",
      "test_tier": "integration",
      "verification_service": "the committed tokens.css plus the vitest node lane",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the committed tokens.css plus the vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the glyph is redrawn, rescaled or 'rounded' for the card — the path string is compared byte-for-byte against BrandMark.tsx's committed d attribute",
            "the viewBox is changed (e.g. 0 0 24 24) — asserted exactly",
            "the watermark opacity is typo'd to 0.8 or 0.008 — asserted exactly 0.08",
            "the component's path is later edited without updating the bridge — the cross-file comparison turns red the same day",
            "a static or hardcoded shell would pass every assertion unchanged"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "committed-brand-mark-glyph",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run the -t selected lane; it extracts the path d attribute and viewBox from BrandMark.tsx and compares against OG_TOKENS.glyph"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0",
                "the path is exactly \"M10 1.5 L18 6.5 V13.5 L10 18.5 L2 13.5 V6.5 Z\" — byte-identical to BrandMark.tsx",
                "viewBox is exactly \"0 0 20 20\"",
                "watermarkOpacity is exactly 0.08"
              ],
              "must_not_observe": [
                "any character-level difference in the path data",
                "a second glyph geometry that exists only on the card",
                "the empty/start signature (0 matches / absent element)"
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
      "name": "The parity bites: a drifted tokens.css copy fails, naming the constant",
      "maps_to_ac": null,
      "description": "GIVEN a mutated in-memory copy of the committed tokens.css with exactly one .dark value altered (the existing READ02-011 mutated-copy pattern, e.g. --edge-accent #f5a623 to #f5a624) WHEN the READ03-002 og-card assertions run against the mutated blocks THEN they fail loudly with a named error identifying the drifted constant and both values — never a silent pass",
      "given": "a mutated in-memory copy of the committed tokens.css with exactly one .dark value altered (the existing READ02-011 mutated-copy pattern, e.g. --edge-accent #f5a623 to #f5a624)",
      "when": "the READ03-002 og-card assertions run against the mutated blocks",
      "then": "they fail loudly with a named error identifying the drifted constant and both values — never a silent pass",
      "flow_ref": null,
      "test_file": "packages/web/styles/__tests__/token-parity.test.ts",
      "test_function": "READ03-002/og-card-parity-bites-when-tokens-css-drifts",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-parity-bites-when-tokens-css-drifts\"",
      "test_tier": "integration",
      "verification_service": "the committed tokens.css plus the vitest node lane",
      "surface_policy": null,
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "integration",
        "verification_service": "the committed tokens.css plus the vitest node lane",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the assertions are satisfied by any constant regardless of the committed value (a tautology) — the mutated copy with one altered value must break them",
            "the failure message omits the constant name or the two values, leaving a 3am token edit non-actionable",
            "the mutation is swallowed because the comparison normalises the two values into equality",
            "the mutated copy passes because the assertions read a stale cached parse"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "committed-tokens-css",
            "action": {
              "actor": "cli_user",
              "steps": [
                "Run the -t selected lane; the test builds a mutated copy (one .dark value altered), runs the og-card assertions against it, and inspects the thrown message"
              ]
            },
            "end_state": {
              "must_observe": [
                "exit code 0 (the negative-control test itself passes)",
                "the parity assertions throw on the mutated copy (a thrown Error, not a resolved pass) (count >= 1)",
                "the thrown message contains the literal substring '--edge-accent'",
                "both values #f5a623 and #f5a624 appear in the message"
              ],
              "must_not_observe": [
                "a pass of the og-card assertions against the mutated copy",
                "an unnamed generic failure with no constant or values"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "OG_TOKENS.background is exactly #0a0e14, foreground #e8e4de, edgeAccent #f5a623 and mutedInk #9fadc0 — each compared against the extracted .dark value, never a twin literal.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-colour-constants-equal-the-committed-dark-block\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The facet-line gradient stops equal the .dark declaration rgb(245 166 35 / 0.55) to rgb(245 166 35 / 0) at 60%, whitespace-normalised.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-colour-constants-equal-the-committed-dark-block\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Canvas is exactly 1200x630, padding exactly 64, the accent bar exactly 4px, the hero split exactly 58/42, facetCut exactly the committed --facet-cut (14px), and the title ramp exactly 56/1.15/650 clamped to 3 lines.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-ramp-canvas-and-split-metrics-are-pinned-exactly\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The glyph path equals BrandMark.tsx's d attribute byte-for-byte, viewBox 0 0 20 20, watermarkOpacity exactly 0.08.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-facet-glyph-path-is-lifted-verbatim-from-brandmark\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "A mutated tokens.css copy with one .dark value altered fails the og-card assertions, naming the drifted constant and both values.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002/og-card-parity-bites-when-tokens-css-drifts\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "All four READ03-002 tests live inside the extended file and the six pre-existing READ02-011 tests still pass unchanged — the file was extended, not rewritten.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec vitest run packages/web/styles/__tests__/token-parity.test.ts -t \"READ03-002\""
    }
  ]
}
-->
