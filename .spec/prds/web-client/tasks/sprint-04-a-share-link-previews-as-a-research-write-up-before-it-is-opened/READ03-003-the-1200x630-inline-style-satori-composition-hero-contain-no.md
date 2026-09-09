# TASK: READ03-003 — The 1200x630 inline-style Satori composition: hero contain, no-hero, withdrawn-neutral, embedded font — UnfurlCard stays unwired

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** DESIGN · **Points:** 3 · **Wave:** B
> **Status:** ✅ Completed
>
> **Commit:** 6579abe092ab6f1cc576bfbbf14c76cf38cccf48 (merged to main in 911a733f, cycle 1 APPROVED; lane intentionally committed RED until READ03-004 mounts the route)
> **Assignee:** frontend-designer · **Priority:** P1 · **Proposed by:** frontend-designer
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Author packages/web/components/og/OGCard.tsx (NEW): the pure inline-style Satori composition of the 1200x630 dark unfurl card in three variants derived from the derivation inputs (hero / no-hero / withdrawn-neutral), plus one committed subset font under packages/web/assets/og/, and keep UnfurlCard (DOM/Storybook) the honest pixel-review mirror of the same composition. Commit the RED-first lane spec packages/web/e2e/sprint-04/og-card-variants.spec.ts against READ03-004's route contract.

## Why

OGCard renders all three variants through the Satori subset from lib/og-card/tokens.ts literals only: hero = 4px edge-accent bar, 64px padding, 58/42 split, title 56/1.15/650 clamped 3 lines left, first image right at CONTAIN inside a facet-line gradient frame with one 14px facet-cut corner; no-hero = full-width title block + the facet glyph at 0.08 opacity anchored bottom-right; withdrawn = mark + 'This document is no longer shared', no title, no hero. UnfurlCard.tsx/.stories.tsx import the same tokens and mirror the same composition (bg-cover corrected to contain; description dropped from the mirror so both renderers share one prop contract). The lane spec passes once READ03-004 mounts the route: three pairwise byte-distinct, non-empty 1200x630 PNGs, title text present on the live variants, and the withdrawn surface leaks neither title.

## How to verify

- **tests:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003"` — exits 0 once READ03-004's route mounts
- **RED first:** `run the lane against HEAD before READ03-004 lands and capture the failure naming the absent image route under the sprint evidence tree` — non-zero exit naming the missing route
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-04/og-card-variants.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0
- **public-tree:** `pnpm --filter @holocron/web verify:public-tree && git diff --name-only contains zero paths under packages/web/app/` — public-tree guard passed; no new client-directive file; the font bytes stay out of the page tree

## Scope

**WRITE-ALLOWED:**

- `packages/web/components/og/ (NEW)`
- `packages/web/assets/og/ (NEW)`
- `packages/web/components/organisms/UnfurlCard.tsx (MODIFY)`
- `packages/web/components/organisms/UnfurlCard.stories.tsx (MODIFY)`
- `packages/web/e2e/sprint-04/og-card-variants.spec.ts (NEW)`

**WRITE-PROHIBITED:**

- `packages/web/app/** — the route is READ03-004's (wave C); OGCard and UnfurlCard must never be imported by the page tree`
- `packages/web/lib/public-reader/unfurl.ts — READ03-001's derivation module; OGCard receives its inputs as props`
- `packages/web/lib/og-card/tokens.ts — READ03-002's; consumed, never edited`
- `packages/web/styles/tokens.css — read-only to the sprint`
- `Any file not listed in write_allowed`

**SUPERSEDES:** — (none)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST consume only lib/og-card/tokens.ts literals — no colour/spacing literal may appear in OGCard or the updated UnfurlCard (the parity lane enforces the bridge; this task enforces the consume side).
- MUST: MUST keep the font bytes under packages/web/assets/og/ and pass them as an ArrayBuffer — never a fetched URL at render time, never a file under app/(public)/**.
- MUST: MUST commit the lane spec RED (the route does not exist at wave B) and capture its failing run under the sprint evidence tree.
- NEVER: NEVER import OGCard or UnfurlCard from packages/web/app/** — the route is READ03-004's (wave C); a single import from the page tree is a scope violation.
- NEVER: NEVER crop the hero: object-fit contain (or an equivalent sized composition that shows the complete chart). UnfurlCard's current bg-cover (line 56) is corrected in this task — cover is the defect class this sprint repairs.
- NEVER: NEVER shrink the title ramp to fit: the clamp is 3 lines at 56/1.15/650. Check lineClamp support in satori 0.16.0 first; if unsupported, clamp by composing at most 3 lines with ellipsis — never by reducing fontSize.
- NEVER: NEVER use clip-path for the facet-cut corner — Satori does not implement it and silently drops it, shipping an uncut frame that only fails at pixel review. Realize the cut within Satori's supported properties (e.g. an overlaid background-coloured step at the corner).
- NEVER: NEVER render the description, reading time, or any body prose on the card.
- STRICTLY: The withdrawn card renders no title and no hero — mark plus 'This document is no longer shared' only; a revoked link must never leak its title through a cached unfurl.

## SPECIFICATION

**Objective:** Author packages/web/components/og/OGCard.tsx (NEW): the pure inline-style Satori composition of the 1200x630 dark unfurl card in three variants derived from the derivation inputs (hero / no-hero / withdrawn-neutral), plus one committed subset font under packages/web/assets/og/, and keep UnfurlCard (DOM/Storybook) the honest pixel-review mirror of the same composition. Commit the RED-first lane spec packages/web/e2e/sprint-04/og-card-variants.spec.ts against READ03-004's route contract.

**Success state:** OGCard renders all three variants through the Satori subset from lib/og-card/tokens.ts literals only: hero = 4px edge-accent bar, 64px padding, 58/42 split, title 56/1.15/650 clamped 3 lines left, first image right at CONTAIN inside a facet-line gradient frame with one 14px facet-cut corner; no-hero = full-width title block + the facet glyph at 0.08 opacity anchored bottom-right; withdrawn = mark + 'This document is no longer shared', no title, no hero. UnfurlCard.tsx/.stories.tsx import the same tokens and mirror the same composition (bg-cover corrected to contain; description dropped from the mirror so both renderers share one prop contract). The lane spec passes once READ03-004 mounts the route: three pairwise byte-distinct, non-empty 1200x630 PNGs, title text present on the live variants, and the withdrawn surface leaks neither title.
**Shape:** OGCard is a pure element-tree factory (props: variant 'hero' | 'no-hero' | 'withdrawn', title, heroImageData ArrayBuffer, fontData ArrayBuffer) returning the Satori-ready root; the route (READ03-004) pairs it with ImageResponse. The card is dark in BOTH themes by construction — every colour comes from OG_TOKENS's resolved dark values.

## CAPABILITY CHAIN

- **Touches:** —
- **Provides:** ["packages/web/components/og/OGCard.tsx (NEW) — the pure Satori-subset composition with three variants: hero (58/42, title left clamped 3 lines, first image right CONTAIN in a facet-line frame with one facet-cut corner), no-hero (full-width title block, 8%-opacity facet glyph bottom-right), withdrawn-neutral (mark + 'This document is no longer shared', no title, no hero)", "the committed subset font under packages/web/assets/og/ (NEW dir) — the OG renderer's one sanctioned font surface, outside app/(public)/**'s page tree", "the updated packages/web/components/organisms/UnfurlCard.tsx + .stories.tsx — the honest pixel-review mirror importing the same literals from lib/og-card/tokens.ts (one composition truth, two renderers), with the current bg-cover hero corrected to CONTAIN", "packages/web/e2e/sprint-04/og-card-variants.spec.ts (NEW) — the RED-first Playwright lane that READ03-004's route turns green"]
- **Consumes:** ["packages/web/lib/og-card/tokens.ts (READ03-002, wave A) — every constant, metric and the glyph path data", "satori 0.16.0 + @vercel/og 0.8.6 + @resvg/resvg-wasm 2.4.0 already in the lockfile via next 16.3.3 — no new dependency", "the seeded documents share-e2e-figures / share-e2e-plain / share-e2e-neverminted (PLAT-011 titles)", "READ03-004's route contract: GET /d/[token]/opengraph-image returning 200 image/png — the lane's green condition"]
- **Boundary contracts:

- OGCard renders through Satori's constrained subset only: inline style objects, display:flex on EVERY element with children, the embedded font passed as ArrayBuffer, zero CSS custom properties, zero Tailwind classes — Satori silently drops what it does not understand, which is worse than a crash.
- The hero image is object-fit CONTAIN, never cover — a centre-cropped chart is the exact silent degradation this sprint exists to end.
- The description never appears on the card; it lives in og:description only.
- UnfurlCard is NEVER imported by app/** — it stays the Storybook pixel-review mirror, sharing split/clamps/bar/glyph literals from lib/og-card/tokens.ts; one composition truth, two renderers.
- The withdrawn-neutral variant ships here but claims no flow proof this sprint — its dedicated proof is the Sprint-05 holdout (UC-READ-05); pixel judgement of the shipped cards lives in gate steps 13/16.

## FIXTURES (shared seed map)

```json
{
  "seeded_figures_doc": {
    "description": "The sprint-shared seeded figures document — share-e2e-figures (document 12, five captioned figures, retitled 'Edge Inference Cost Curves' by PLAT-011), served by the built Worker.",
    "seed_method": "cli",
    "records": [
      "Worker answers 200; title 'Edge Inference Cost Curves'; the page's first body-figure URL begins /d/share-e2e-figures/assets/"
    ]
  },
  "seeded_plain_doc": {
    "description": "The sprint-shared seeded figure-less document — share-e2e-plain (document 11, zero figures by pinned seed contract, hostile-markdown corpus inside, retitled 'Usage-based billing rollout' by PLAT-011).",
    "seed_method": "cli",
    "records": [
      "page renders zero <img>; title 'Usage-based billing rollout'"
    ]
  },
  "neverminted_token": {
    "description": "The sprint-shared never-minted token — share-e2e-neverminted — a real HTTP 404 at the origin whose page renders the withdrawn state ('This document is no longer shared.' via not-found.tsx). This is the lane's vehicle for the withdrawn-neutral card variant.",
    "seed_method": "cli",
    "records": [
      "page surface 404; body renders the literal 'This document is no longer shared.'"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: The hero card is a real 1200x630 PNG for the figures document [PRIMARY]

**GIVEN:** the seeded share-e2e-figures served by the built Worker (127.0.0.1:8788) with the origin (127.0.0.1:4111) and Postgres running, and READ03-004's image route mounting this task's OGCard
**WHEN:** the lane fetches GET /d/share-e2e-figures/opengraph-image and parses the response body, and reads the page's og:title
**THEN:** the route answers 200 with content-type image/png, a body over 1000 bytes whose first 8 bytes are the PNG signature and whose IHDR reads exactly 1200x630, and the live variant carries its title — og:title reads Edge Inference Cost Curves

- **FLOW_REF:** None
- **TEST_TIER:** e2e
- **VERIFICATION_SERVICE:** the built vinext Worker, the real origin, and Chromium
- **SURFACE_POLICY:** .spec/e2e-policy/surface.json
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/e2e/sprint-04/og-card-variants.spec.ts
- **TEST_FUNCTION:** `READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document"`

**SCENARIO:**
```json
{
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker, the real origin, and Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the image route does not exist (today's HEAD) — the request returns 404 and the PNG parse never happens; this is the lane's committed RED state until READ03-004 lands",
      "the route returns the page HTML instead of a card (content-type text/html) — the content-type assertion bites",
      "OGCard's Satori tree throws or renders empty — the body-length and IHDR assertions bite (a 0-byte or sub-1000-byte body)",
      "the composition renders at any other size (e.g. 600x315) — the IHDR width/height are asserted exactly",
      "the spec intercepts or stubs the response instead of fetching the real Worker route — banned by the surface policy"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-figures/opengraph-image with a plain request context (no cookies)",
          "Assert status, content-type, body length, the 8-byte PNG signature and the IHDR dimensions parsed from the body",
          "Load /d/share-e2e-figures and read the og:title meta content; save the card bytes as a run artifact"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP status exactly 200",
          "content-type begins \"image/png\"",
          "body length > 1000 bytes",
          "the first 8 body bytes are the PNG signature (89 50 4E 47 0D 0A 1A 0A)",
          "IHDR width exactly 1200 and height exactly 630",
          "og:title reads \"Edge Inference Cost Curves\" — the title text is present on the live variant"
        ],
        "must_not_observe": [
          "status 404 (the route absent)",
          "an empty or 0-byte body",
          "a content-type of text/html",
          "an IHDR of 600x315 or 0x0"
        ]
      }
    }
  ]
}
```

### AC-2: The no-hero card is a distinct 1200x630 PNG for the figure-less document

**GIVEN:** the seeded share-e2e-plain (zero figures by pinned seed contract) and the hero card bytes captured in AC-1
**WHEN:** the lane fetches GET /d/share-e2e-plain/opengraph-image and compares its bytes against the figures card, and reads the plain page's og:title and img count
**THEN:** the route answers 200 image/png with a >1000-byte 1200x630 PNG whose bytes differ from the hero card, the live variant carries its title — og:title reads Usage-based billing rollout — and the page still renders zero img elements

- **FLOW_REF:** None
- **TEST_TIER:** e2e
- **VERIFICATION_SERVICE:** the built vinext Worker, the real origin, and Chromium
- **SURFACE_POLICY:** .spec/e2e-policy/surface.json
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/e2e/sprint-04/og-card-variants.spec.ts
- **TEST_FUNCTION:** `READ03-003/no-hero-card-differs-byte-for-byte-from-the-hero-card`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/no-hero-card-differs-byte-for-byte-from-the-hero-card"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker, the real origin, and Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the route serves one static site-wide image for every token — the byte comparison against the hero card (CARDS-DIFFER) bites",
      "the no-hero variant falls back to the hero composition (an empty right panel or a placeholder image)",
      "the figure-less document 404s or emits an empty og:image value (the 'broken hero renders worse than no hero' failure)",
      "the variant is chosen by anything other than the document's derived inputs — the og:title pairing breaks"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_plain_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-plain/opengraph-image",
          "Assert the PNG contract (status, content-type, length, signature, IHDR 1200x630)",
          "Compare the body bytes against the AC-1 hero card bytes (Buffer.compare !== 0) and save both as artifacts",
          "Load /d/share-e2e-plain, read og:title and count <img> elements"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP 200, content-type begins \"image/png\", body > 1000 bytes, IHDR exactly 1200x630",
          "Buffer.compare(plainCard, heroCard) returns non-zero — the byte sequences differ (CARDS-DIFFER) (count >= 1)",
          "og:title reads \"Usage-based billing rollout\"",
          "the plain page renders exactly 0 <img> elements"
        ],
        "must_not_observe": [
          "byte-equality with the hero card (one static site-wide image)",
          "status 404 or an empty body for the figure-less document",
          "any <img> element on the plain page (the seed contract unchanged)"
        ]
      }
    }
  ]
}
```

### AC-3: The withdrawn-neutral card ships, distinct from both live cards

**GIVEN:** the never-minted token share-e2e-neverminted (origin 404 — the withdrawn state) and the two live card byte sets from AC-1/AC-2
**WHEN:** the lane fetches GET /d/share-e2e-neverminted/opengraph-image and compares its bytes against both live cards
**THEN:** the withdrawn variant renders a real, non-empty 1200x630 PNG whose bytes are pairwise distinct from BOTH live cards — the neutral branch ships, never a 404, never an empty body

- **FLOW_REF:** None
- **TEST_TIER:** e2e
- **VERIFICATION_SERVICE:** the built vinext Worker, the real origin, and Chromium
- **SURFACE_POLICY:** .spec/e2e-policy/surface.json
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/e2e/sprint-04/og-card-variants.spec.ts
- **TEST_FUNCTION:** `READ03-003/withdrawn-neutral-card-ships-distinct-from-both-live-cards`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/withdrawn-neutral-card-ships-distinct-from-both-live-cards"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker, the real origin, and Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the withdrawn branch renders the hero or no-hero composition (title leaking onto a revoked link's card) — the withdrawn bytes would collide with a live card's bytes and the pairwise distinctness bites",
      "the withdrawn branch 404s or emits an empty body (a broken image in a cached unfurl)",
      "all three variants are one static image — the three-way pairwise comparison bites",
      "the card is synthesized client-side or stubbed in the spec rather than rendered by the route — banned by the surface policy"
    ]
  },
  "evidence": {
    "artifact_type": "file_artifact",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "neverminted_token",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-neverminted/opengraph-image",
          "Assert the PNG contract (status, content-type, length, signature, IHDR 1200x630)",
          "Compare the body bytes against BOTH live card byte sets; save all three PNGs as run artifacts"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP 200",
          "content-type begins \"image/png\"",
          "body > 1000 bytes",
          "IHDR exactly 1200x630",
          "Buffer.compare(withdrawn, figures) and Buffer.compare(withdrawn, plain) both return non-zero — three-way pairwise distinct (count >= 1)",
          "exactly 3 saved PNG artifacts under the run-artifacts tree, each with byte length > 1000"
        ],
        "must_not_observe": [
          "status 404 (the neutral branch absent)",
          "an empty or 0-byte body",
          "byte-equality with either live card"
        ]
      }
    }
  ]
}
```

### AC-4: The withdrawn variant leaks no title through either surface

**GIVEN:** the never-minted token's withdrawn page and the two live documents' titles (Edge Inference Cost Curves, Usage-based billing rollout)
**WHEN:** the lane reads the withdrawn page's raw HTML head and re-fetches its card
**THEN:** the withdrawn head carries zero og:title occurrences and neither live title string anywhere, while its card remains a valid non-empty 1200x630 PNG — graceful and silent, never a broken image and never a leak

- **FLOW_REF:** None
- **TEST_TIER:** e2e
- **VERIFICATION_SERVICE:** the built vinext Worker, the real origin, and Chromium
- **SURFACE_POLICY:** .spec/e2e-policy/surface.json
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/e2e/sprint-04/og-card-variants.spec.ts
- **TEST_FUNCTION:** `READ03-003/the-withdrawn-variant-leaks-no-title-through-either-surface`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/the-withdrawn-variant-leaks-no-title-through-either-surface"`

**SCENARIO:**
```json
{
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker, the real origin, and Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the withdrawn card reuses the hero/no-hero composition with the would-be title rendered — the composition carries no title node, and this spec pins the companion head invariant that would expose it",
      "the withdrawn page emits an og:title (a cached unfurl would then render the revoked document's title in chat clients)",
      "either live document's title string appears anywhere in the withdrawn head",
      "confidentiality is 'achieved' by a 404 on the image route — the valid-PNG re-fetch bites; the variant must degrade gracefully, not vanish",
      "a static or hardcoded shell would pass every assertion unchanged"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "neverminted_token",
      "action": {
        "actor": "api_client",
        "steps": [
          "Fetch the raw HTML of /d/share-e2e-neverminted (crawler-style, no cookies)",
          "Count occurrences of 'property=\"og:title\"', 'Edge Inference Cost Curves' and 'Usage-based billing rollout' in the head",
          "Re-fetch /d/share-e2e-neverminted/opengraph-image and re-assert the PNG contract"
        ]
      },
      "end_state": {
        "must_observe": [
          "exactly 0 occurrences of property=\"og:title\" in the withdrawn page's HTML",
          "exactly 0 occurrences of the string \"Edge Inference Cost Curves\" in the withdrawn page's HTML",
          "exactly 0 occurrences of the string \"Usage-based billing rollout\" in the withdrawn page's HTML",
          "the withdrawn page renders the literal \"This document is no longer shared.\"",
          "the withdrawn image route still returns 200 image/png with a >1000-byte 1200x630 body"
        ],
        "must_not_observe": [
          "any og:title on the withdrawn page",
          "either live document's title leaking into the withdrawn head",
          "a 404 or empty body on the withdrawn card (confidentiality by breakage)"
        ]
      }
    }
  ]
}
```


## TEST CRITERIA

| ID | Statement | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The hero card response is HTTP 200, content-type image/png, body > 1000 bytes, PNG signature intact, IHDR exactly 1200x630. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/hero-card-is-a-real-1200x630-pn` |
| TC-2 | og:title reads "Edge Inference Cost Curves" on the figures page and "Usage-based billing rollout" on the plain page — title text present on the live variants. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/hero-card-is-a-real-1200x630-pn` |
| TC-3 | The plain card's bytes differ from the figures card (CARDS-DIFFER) and the plain page renders 0 <img> elements. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/no-hero-card-differs-byte-for-b` |
| TC-4 | The three variant PNGs are pairwise byte-distinct — variant selection is document-derived, never one static site-wide image. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/withdrawn-neutral-card-ships-di` |
| TC-5 | The withdrawn page's HTML carries 0 og:title occurrences and 0 occurrences of either live title string, while its card is a valid non-empty 1200x630 PNG. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003/the-withdrawn-variant-leaks-no-` |
| TC-6 | The lane contains exactly the four READ03-003 tests, no banned patterns, and passes the governed surface check. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "READ03-003"` |

## READING LIST

- `packages/web/components/organisms/UnfurlCard.tsx`:1-79 — PRIMARY PATTERN — the composition this task re-expresses as Satori inline styles; the doc comment states the constraint set, and line 56's bg-cover is the defect corrected to CONTAIN
- `packages/web/components/BrandMark.tsx`:14-60 — the glyph + wordmark structure the OG tree mirrors at card scale; the watermark variant's 0.08 opacity is the no-hero corner glyph
- `packages/web/e2e/public-reader-page.spec.ts`:56-100 — the lane house style: token constants, ORIGIN_BASE_URL, saveArtifact, and the withdrawn literal the neverminted surface renders
- `.spec/e2e-policy/surface.json`:whole — require_any, require_product_target_any (the 'Edge Inference Cost Curves' literal satisfies it), banned_patterns
- `SPRINT.md (sprint-04)`:gate steps 13, 15, 16 — the human pixel judgements (dark field, contain, 8% glyph) this lane's machine oracles serve, and step 15's CARDS-DIFFER precedent

## DESIGN

**References:**

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:361-371 — § The unfurl card
- .spec/prds/web-client/designs/concepts/Foundations.dc.html:46-56,77-80 — the drawn facet card and the 4px unfurl bar specimen
- SPRINT.md — gate steps 13/16 (pixel judgement), promotion notes (top risk: ImageResponse under vinext; withdrawn proof deferred to Sprint-05 holdout)

**Pattern:** One composition truth, two renderers: a pure inline-style element tree (Satori-subset only) whose every literal is imported from lib/og-card/tokens.ts, with the DOM preview (UnfurlCard) updated to import the same constants — the Storybook mirror can no longer drift from the shipped raster because neither owns a value. One exported variant union + props type consumed by BOTH renderers.

**Pattern source:** packages/web/components/organisms/UnfurlCard.tsx:27-79 — the existing Tailwind/DOM composition whose geometry (58/42, line-clamp-3, watermark) this task re-expresses as Satori-compatible inline styles while correcting the bg-cover to CONTAIN in a facet frame.

**Anti-pattern:** clip-path for the facet-cut corner (Satori silently drops it — ship an uncut frame that only fails at pixel review); fetching the font or hero image by URL inside the render tree; letting UnfurlCard keep a single Tailwind-only literal after the update; rendering the description on the card.

- NOTE: Mirror corrections land WITH the composition: hero flipped to contain, description dropped from the mirror (the spec forbids it on the raster) — so both renderers share one prop contract with zero unused inputs.

## AGENT ASSIGNMENT

**Implementer:** frontend-designer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** READ03-002
- **Blocks:** READ03-004

## CODING STANDARDS

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md — the unfurl-card composition and the zero-webfont-on-/d/[token] rule (line 385)
- packages/web/playwright.config.ts — exactly two projects, retries: 0, no webServer; BASE_URL from E2E_BASE_URL env, never assigned
- .spec/e2e-policy/surface.json + coldboot.json — governed spec authoring
- Biome formatting; inline style objects typed against React.CSSProperties where the Satori subset allows

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ03-003",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_figures_doc": {
      "description": "The sprint-shared seeded figures document — share-e2e-figures (document 12, five captioned figures, retitled 'Edge Inference Cost Curves' by PLAT-011), served by the built Worker.",
      "seed_method": "cli",
      "records": [
        "Worker answers 200; title 'Edge Inference Cost Curves'; the page's first body-figure URL begins /d/share-e2e-figures/assets/"
      ]
    },
    "seeded_plain_doc": {
      "description": "The sprint-shared seeded figure-less document — share-e2e-plain (document 11, zero figures by pinned seed contract, hostile-markdown corpus inside, retitled 'Usage-based billing rollout' by PLAT-011).",
      "seed_method": "cli",
      "records": [
        "page renders zero <img>; title 'Usage-based billing rollout'"
      ]
    },
    "neverminted_token": {
      "description": "The sprint-shared never-minted token — share-e2e-neverminted — a real HTTP 404 at the origin whose page renders the withdrawn state ('This document is no longer shared.' via not-found.tsx). This is the lane's vehicle for the withdrawn-neutral card variant.",
      "seed_method": "cli",
      "records": [
        "page surface 404; body renders the literal 'This document is no longer shared.'"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "name": "The hero card is a real 1200x630 PNG for the figures document",
      "maps_to_ac": null,
      "description": "GIVEN the seeded share-e2e-figures served by the built Worker (127.0.0.1:8788) with the origin (127.0.0.1:4111) and Postgres running, and READ03-004's image route mounting this task's OGCard WHEN the lane fetches GET /d/share-e2e-figures/opengraph-image and parses the response body, and reads the page's og:title THEN the route answers 200 with content-type image/png, a body over 1000 bytes whose first 8 bytes are the PNG signature and whose IHDR reads exactly 1200x630, and the live variant carries its title — og:title reads Edge Inference Cost Curves",
      "given": "the seeded share-e2e-figures served by the built Worker (127.0.0.1:8788) with the origin (127.0.0.1:4111) and Postgres running, and READ03-004's image route mounting this task's OGCard",
      "when": "the lane fetches GET /d/share-e2e-figures/opengraph-image and parses the response body, and reads the page's og:title",
      "then": "the route answers 200 with content-type image/png, a body over 1000 bytes whose first 8 bytes are the PNG signature and whose IHDR reads exactly 1200x630, and the live variant carries its title — og:title reads Edge Inference Cost Curves",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-04/og-card-variants.spec.ts",
      "test_function": "READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker, the real origin, and Chromium",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker, the real origin, and Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the image route does not exist (today's HEAD) — the request returns 404 and the PNG parse never happens; this is the lane's committed RED state until READ03-004 lands",
            "the route returns the page HTML instead of a card (content-type text/html) — the content-type assertion bites",
            "OGCard's Satori tree throws or renders empty — the body-length and IHDR assertions bite (a 0-byte or sub-1000-byte body)",
            "the composition renders at any other size (e.g. 600x315) — the IHDR width/height are asserted exactly",
            "the spec intercepts or stubs the response instead of fetching the real Worker route — banned by the surface policy"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-figures/opengraph-image with a plain request context (no cookies)",
                "Assert status, content-type, body length, the 8-byte PNG signature and the IHDR dimensions parsed from the body",
                "Load /d/share-e2e-figures and read the og:title meta content; save the card bytes as a run artifact"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP status exactly 200",
                "content-type begins \"image/png\"",
                "body length > 1000 bytes",
                "the first 8 body bytes are the PNG signature (89 50 4E 47 0D 0A 1A 0A)",
                "IHDR width exactly 1200 and height exactly 630",
                "og:title reads \"Edge Inference Cost Curves\" — the title text is present on the live variant"
              ],
              "must_not_observe": [
                "status 404 (the route absent)",
                "an empty or 0-byte body",
                "a content-type of text/html",
                "an IHDR of 600x315 or 0x0"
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
      "name": "The no-hero card is a distinct 1200x630 PNG for the figure-less document",
      "maps_to_ac": null,
      "description": "GIVEN the seeded share-e2e-plain (zero figures by pinned seed contract) and the hero card bytes captured in AC-1 WHEN the lane fetches GET /d/share-e2e-plain/opengraph-image and compares its bytes against the figures card, and reads the plain page's og:title and img count THEN the route answers 200 image/png with a >1000-byte 1200x630 PNG whose bytes differ from the hero card, the live variant carries its title — og:title reads Usage-based billing rollout — and the page still renders zero img elements",
      "given": "the seeded share-e2e-plain (zero figures by pinned seed contract) and the hero card bytes captured in AC-1",
      "when": "the lane fetches GET /d/share-e2e-plain/opengraph-image and compares its bytes against the figures card, and reads the plain page's og:title and img count",
      "then": "the route answers 200 image/png with a >1000-byte 1200x630 PNG whose bytes differ from the hero card, the live variant carries its title — og:title reads Usage-based billing rollout — and the page still renders zero img elements",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-04/og-card-variants.spec.ts",
      "test_function": "READ03-003/no-hero-card-differs-byte-for-byte-from-the-hero-card",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/no-hero-card-differs-byte-for-byte-from-the-hero-card\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker, the real origin, and Chromium",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker, the real origin, and Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the route serves one static site-wide image for every token — the byte comparison against the hero card (CARDS-DIFFER) bites",
            "the no-hero variant falls back to the hero composition (an empty right panel or a placeholder image)",
            "the figure-less document 404s or emits an empty og:image value (the 'broken hero renders worse than no hero' failure)",
            "the variant is chosen by anything other than the document's derived inputs — the og:title pairing breaks"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_plain_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-plain/opengraph-image",
                "Assert the PNG contract (status, content-type, length, signature, IHDR 1200x630)",
                "Compare the body bytes against the AC-1 hero card bytes (Buffer.compare !== 0) and save both as artifacts",
                "Load /d/share-e2e-plain, read og:title and count <img> elements"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP 200, content-type begins \"image/png\", body > 1000 bytes, IHDR exactly 1200x630",
                "Buffer.compare(plainCard, heroCard) returns non-zero — the byte sequences differ (CARDS-DIFFER) (count >= 1)",
                "og:title reads \"Usage-based billing rollout\"",
                "the plain page renders exactly 0 <img> elements"
              ],
              "must_not_observe": [
                "byte-equality with the hero card (one static site-wide image)",
                "status 404 or an empty body for the figure-less document",
                "any <img> element on the plain page (the seed contract unchanged)"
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
      "name": "The withdrawn-neutral card ships, distinct from both live cards",
      "maps_to_ac": null,
      "description": "GIVEN the never-minted token share-e2e-neverminted (origin 404 — the withdrawn state) and the two live card byte sets from AC-1/AC-2 WHEN the lane fetches GET /d/share-e2e-neverminted/opengraph-image and compares its bytes against both live cards THEN the withdrawn variant renders a real, non-empty 1200x630 PNG whose bytes are pairwise distinct from BOTH live cards — the neutral branch ships, never a 404, never an empty body",
      "given": "the never-minted token share-e2e-neverminted (origin 404 — the withdrawn state) and the two live card byte sets from AC-1/AC-2",
      "when": "the lane fetches GET /d/share-e2e-neverminted/opengraph-image and compares its bytes against both live cards",
      "then": "the withdrawn variant renders a real, non-empty 1200x630 PNG whose bytes are pairwise distinct from BOTH live cards — the neutral branch ships, never a 404, never an empty body",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-04/og-card-variants.spec.ts",
      "test_function": "READ03-003/withdrawn-neutral-card-ships-distinct-from-both-live-cards",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/withdrawn-neutral-card-ships-distinct-from-both-live-cards\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker, the real origin, and Chromium",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker, the real origin, and Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the withdrawn branch renders the hero or no-hero composition (title leaking onto a revoked link's card) — the withdrawn bytes would collide with a live card's bytes and the pairwise distinctness bites",
            "the withdrawn branch 404s or emits an empty body (a broken image in a cached unfurl)",
            "all three variants are one static image — the three-way pairwise comparison bites",
            "the card is synthesized client-side or stubbed in the spec rather than rendered by the route — banned by the surface policy"
          ]
        },
        "evidence": {
          "artifact_type": "file_artifact",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "neverminted_token",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-neverminted/opengraph-image",
                "Assert the PNG contract (status, content-type, length, signature, IHDR 1200x630)",
                "Compare the body bytes against BOTH live card byte sets; save all three PNGs as run artifacts"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP 200",
                "content-type begins \"image/png\"",
                "body > 1000 bytes",
                "IHDR exactly 1200x630",
                "Buffer.compare(withdrawn, figures) and Buffer.compare(withdrawn, plain) both return non-zero — three-way pairwise distinct (count >= 1)",
                "exactly 3 saved PNG artifacts under the run-artifacts tree, each with byte length > 1000"
              ],
              "must_not_observe": [
                "status 404 (the neutral branch absent)",
                "an empty or 0-byte body",
                "byte-equality with either live card"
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
      "name": "The withdrawn variant leaks no title through either surface",
      "maps_to_ac": null,
      "description": "GIVEN the never-minted token's withdrawn page and the two live documents' titles (Edge Inference Cost Curves, Usage-based billing rollout) WHEN the lane reads the withdrawn page's raw HTML head and re-fetches its card THEN the withdrawn head carries zero og:title occurrences and neither live title string anywhere, while its card remains a valid non-empty 1200x630 PNG — graceful and silent, never a broken image and never a leak",
      "given": "the never-minted token's withdrawn page and the two live documents' titles (Edge Inference Cost Curves, Usage-based billing rollout)",
      "when": "the lane reads the withdrawn page's raw HTML head and re-fetches its card",
      "then": "the withdrawn head carries zero og:title occurrences and neither live title string anywhere, while its card remains a valid non-empty 1200x630 PNG — graceful and silent, never a broken image and never a leak",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-04/og-card-variants.spec.ts",
      "test_function": "READ03-003/the-withdrawn-variant-leaks-no-title-through-either-surface",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/the-withdrawn-variant-leaks-no-title-through-either-surface\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker, the real origin, and Chromium",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker, the real origin, and Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the withdrawn card reuses the hero/no-hero composition with the would-be title rendered — the composition carries no title node, and this spec pins the companion head invariant that would expose it",
            "the withdrawn page emits an og:title (a cached unfurl would then render the revoked document's title in chat clients)",
            "either live document's title string appears anywhere in the withdrawn head",
            "confidentiality is 'achieved' by a 404 on the image route — the valid-PNG re-fetch bites; the variant must degrade gracefully, not vanish",
            "a static or hardcoded shell would pass every assertion unchanged"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "neverminted_token",
            "action": {
              "actor": "api_client",
              "steps": [
                "Fetch the raw HTML of /d/share-e2e-neverminted (crawler-style, no cookies)",
                "Count occurrences of 'property=\"og:title\"', 'Edge Inference Cost Curves' and 'Usage-based billing rollout' in the head",
                "Re-fetch /d/share-e2e-neverminted/opengraph-image and re-assert the PNG contract"
              ]
            },
            "end_state": {
              "must_observe": [
                "exactly 0 occurrences of property=\"og:title\" in the withdrawn page's HTML",
                "exactly 0 occurrences of the string \"Edge Inference Cost Curves\" in the withdrawn page's HTML",
                "exactly 0 occurrences of the string \"Usage-based billing rollout\" in the withdrawn page's HTML",
                "the withdrawn page renders the literal \"This document is no longer shared.\"",
                "the withdrawn image route still returns 200 image/png with a >1000-byte 1200x630 body"
              ],
              "must_not_observe": [
                "any og:title on the withdrawn page",
                "either live document's title leaking into the withdrawn head",
                "a 404 or empty body on the withdrawn card (confidentiality by breakage)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The hero card response is HTTP 200, content-type image/png, body > 1000 bytes, PNG signature intact, IHDR exactly 1200x630.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "og:title reads \"Edge Inference Cost Curves\" on the figures page and \"Usage-based billing rollout\" on the plain page — title text present on the live variants.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/hero-card-is-a-real-1200x630-png-for-the-figures-document\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The plain card's bytes differ from the figures card (CARDS-DIFFER) and the plain page renders 0 <img> elements.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/no-hero-card-differs-byte-for-byte-from-the-hero-card\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The three variant PNGs are pairwise byte-distinct — variant selection is document-derived, never one static site-wide image.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/withdrawn-neutral-card-ships-distinct-from-both-live-cards\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "The withdrawn page's HTML carries 0 og:title occurrences and 0 occurrences of either live title string, while its card is a valid non-empty 1200x630 PNG.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003/the-withdrawn-variant-leaks-no-title-through-either-surface\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The lane contains exactly the four READ03-003 tests, no banned patterns, and passes the governed surface check.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"READ03-003\""
    }
  ]
}
-->
