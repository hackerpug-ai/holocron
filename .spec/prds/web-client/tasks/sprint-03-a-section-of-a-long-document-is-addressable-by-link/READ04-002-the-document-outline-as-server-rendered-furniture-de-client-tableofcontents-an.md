# READ04-002: The document outline as server-rendered furniture: de-client `TableOfContents` and mount it in the >=1440px gutter

> **Sprint:** [sprint-03-a-section-of-a-long-document-is-addressable-by-link](./SPRINT.md)
> **Agent:** `nextjs-implementer` · **Type:** FEATURE · **Points:** 3 · **Wave:** D
> **Status:** ✅ Completed
> **Commit:** b883a53b52bfb92799f3cf08c657425878ef618f · **Priority:** P0
> **Proposed By:** `nextjs-planner`
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes
> **SEEDED_EVIDENCE_REQUIRED:** yes

## Specification

**Objective.** Mount the already-built outline as server-rendered furniture so a reader can judge a long document's structure before committing to read it, without shipping a byte of client JavaScript to the public reader.

**Success state.** At 1440px on the built Worker's `/d/share-e2e-long`, `[data-document-outline]` renders exactly 14 links whose fragments equal the page's `h2[id]` list in order — identically with JavaScript disabled; the outline is absolutely positioned in the left gutter outside the measure and adds no height to the flow; it computes `display: none` at 1439px and 390px; document 10 renders its prose with zero outline and zero `#` affordances; and the heading addressed by the fragment is visibly marked by CSS `:target`.


## Critical constraints

**MUST**
- Strip `"use client"`, `useState`, `useEffect` and the `IntersectionObserver` from `TableOfContents.tsx` — the directive's only purpose was the active highlight.
- Keep the existing `headings.length === 0` early return; it is exactly the holdout no-navigation-furniture behaviour and AC-4 depends on it.
- Use `display: none` below 1440px, not `visibility: hidden` or `opacity: 0` — the outline must leave the accessibility tree on a phone, not merely the screen.

**NEVER**
- Never mount a client version from `components/`. `verify-public-tree.mjs` scans file paths under `app/(public)/**` only, so a client outline imported from `components/` would NOT trip the guard while still shipping a hydration bundle to the highest-traffic surface in the product — precisely what `07-ui-infrastructure.md` §7 forbids.
- Never re-derive heading ids in `PublicReaderScreen` or in `TableOfContents`; both take them from `documentHeadings(markdown)`, or risk 48 is reborn one layer up.
- Never place the outline in the reading flow or on the `measure` grid track.
- Never add furniture between the provenance band and the first line of prose at phone width — DESIGN-007's first-screen budget at 390x844 has not landed yet.

**STRICTLY**
- Only the five paths in write_allowed. `packages/web/app/globals.css` is untouched; the placement block belongs in `styles/tokens.css` beside the existing reading-grid rules.

## Acceptance criteria

_This task carries no acceptance criteria. It owns no locked flow's spec and has no pure zero-I/O subject, so its behavioural proof is concentrated in the flow-owning task (see SPRINT.md, 'Proof concentration'). Its assertions live below as test criteria, and in its own spec file and human gate steps._

## Test criteria

| ID | Statement | Maps to | Verify |
|---|---|---|---|
| TC-1 | [data-document-outline] renders exactly 14 links on /d/share-e2e-long with JavaScript both enabled and disabled. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline is server-rendered and matches the page's heading ids"` |
| TC-2 | The outline's ordered href fragments equal the page's .typeset h2[id] list exactly. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline is server-rendered and matches the page's heading ids"` |
| TC-3 | The outline computes position:absolute inside a position:relative .reading-column and its right edge is left of the measure. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline sits in the gutter and never enters the measure"` |
| TC-4 | The outline computes display:none at 1439px and 390px and is absent from the accessibility tree there. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline is display none below 1440px"` |
| TC-5 | Document 10 renders its full prose with zero outline containers and zero in-body # affordances. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 a headingless document renders no outline and no anchors"` |
| TC-6 | The heading addressed by the URL fragment carries a non-transparent background under CSS :target with JavaScript disabled. | AC-5 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the landed heading is marked by CSS target"` |
| TC-7 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the seeded long document loaded at 1440x900, run twice — once with JavaScript enabled and once in a `javaScriptEnabled: false` context WHEN `[data-document-outline]` and its links are compared to the page's `.typeset h2[id]` list THEN in BOTH contexts the outline renders exactly 14 links whose href fragments equal the 14 rendered heading ids in document order | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline is server-rendered and matches the page's heading ids"` |
| TC-8 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the outline mounted at 1440x900 on the seeded long document WHEN its computed position and box are measured against `.reading-column` and the first prose paragraph on the measure track THEN it is absolutely positioned inside a `position: relative` `.reading-column`, its right edge sits left of the measure, and its inner element is `position: sticky` with a bounded height | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline sits in the gutter and never enters the measure"` |
| TC-9 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the same document loaded at 1439x900 and again at 390x844 WHEN the outline's computed `display` and visibility are read at each width and compared to 1440x900 THEN it computes `display: none` at 1439 and 390 and is absent from the accessibility tree, and computes a visible box at 1440 | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the outline is display none below 1440px"` |
| TC-10 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN seeded document 10 at token `mcp-00000000-0000-4000-8000-b0000000000a`, whose entire body is one sentence with zero headings, contrasted against the 14-heading document at the same width WHEN both are loaded at 1440x900 and their outline containers and in-body anchor affordances are counted THEN the headingless document renders its full prose with `0` outline containers and `0` `#` affordances, while the long document at the same width renders `1` container with `14` links | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 a headingless document renders no outline and no anchors"` |
| TC-11 | LIVE, not an AC (this task owns no locked flow's spec): GIVEN the outline rendered on the long document and an outline entry activated WHEN the address gains the fragment and the corresponding heading receives the CSS `:target` treatment THEN the targeted heading's computed background differs from an untargeted heading's, with no client JavaScript involved | — | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002 the landed heading is marked by CSS target"` |

## Reading list

- `packages/web/components/molecules/TableOfContents.tsx` (1-45) — [PRIMARY PATTERN] The component as it stands: the `nav[aria-label="On this page"]` over `{id,label}[]` that is already correct, the zero-length early return that must survive, and the three imports plus directive that are the entire deletion.
- `packages/web/styles/tokens.css` (455-510) — The reading grid this placement must not disturb: `.reading-column > .typeset`'s named tracks, `.reading-measure-pad`'s inset formula, and the `--measure`/`--space-6` tokens the gutter width is computed from.
- `packages/web/components/screens/PublicReaderScreen.tsx` (1-80) — The mount point: the zero-client-JS screen, its `.reading-column py-8` wrapper, and the doc comment explaining why a max-width wrapper here was the defect this layout replaced.
- `packages/web/components/molecules/ProvenanceHeader.tsx` (55-70) — DESIGN-006's landed measurement-hook pattern — a `data-*` attribute with no CSS bound to it. `data-document-outline` copies it exactly.
- `packages/web/e2e/public-reader-server-only.spec.ts` (380-430, 480-500) — The house pattern for a `javaScriptEnabled: false` context against the built Worker, with console and pageerror capture.

## Guardrails

**WRITE-ALLOWED**
- packages/web/components/molecules/TableOfContents.tsx (MODIFY)
- packages/web/components/molecules/TableOfContents.stories.tsx (MODIFY)
- packages/web/components/screens/PublicReaderScreen.tsx (MODIFY)
- packages/web/styles/tokens.css (MODIFY)
- packages/web/e2e/document-outline.spec.ts (NEW)

**WRITE-PROHIBITED**
- packages/web/lib/heading-slugs.ts and components/organisms/DocumentBody.tsx — READ04-001 (Wave B)
- packages/web/components/molecules/HeadingAnchor.tsx — DESIGN-010 (Wave A)
- packages/web/components/ReadingProgressRail.tsx — READ04-003 (Wave A)
- packages/web/app/globals.css — the placement belongs beside the reading grid in tokens.css
- .spec/scenarios/** — the input the flow set is derived from
- Any file not listed in write_allowed

## Design

**References**
- frontend-designer DESIGN-009 (this sprint) — the PLACEMENT ruling adopted verbatim: absolute in the left gutter, `position: relative` on `.reading-column`, sticky inner, bounded `max-block-size`, `display: none` below 1440px
- 10-technical-requirements/07-ui-infrastructure.md:116 — 'At >=1440px a margin table of contents is permitted in the left gutter track... but it stays quiet'
- DESIGN-006 (landed) — the provenance band's `{readingTime} · {wordCount}`, which is already the phone's length signal, so no outline is needed below 1440px
- DESIGN-007 (sprint 02, in flight) — the 390x844 first-screen budget this task must not spend

**Interaction notes.** Quiet chrome. The outline is a plain list of links: no active-link tracking, no collapse, no scroll-spy. Activating an entry is a native fragment navigation — the address gains the fragment, the browser scrolls, and the landed heading is marked by CSS `:target`. All of it works with JavaScript disabled. Below 1440px there is no outline; the phone reader's orientation is the 3px rail plus the band's reading time and word count.

**Pattern.** Margin note as absolutely positioned chrome in a `position: relative` reading column, with a sticky inner element and a bounded scroll height.

**Pattern source.** `packages/web/styles/tokens.css:483-510 (the landed reading grid and `.reading-measure-pad` inset formula) plus frontend-designer's DESIGN-009 placement ruling`

**Anti-pattern.** Reimplementing the scroll-spy highlight as a client island. It would ship a React runtime to the highest-traffic surface in the product for a visual nicety, and it would fail the JavaScript-off holdout scenario that the whole zero-JS anchor design exists to satisfy.

## Verification gates

- RED evidence: against HEAD the new spec fails because `[data-document-outline]` resolves to 0 elements on every route. Capture that output before any implementation edit.
- One test per AC in packages/web/e2e/document-outline.spec.ts
- pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep "READ04-002" exits 0
- pnpm --filter @holocron/web typecheck exits 0
- pnpm --filter @holocron/web lint exits 0
- pnpm --filter @holocron/web verify:public-tree prints `public-tree guard: passed` with `allowed_client_files: 1`
- pnpm --filter @holocron/web verify:server-only exits 0
- e2e_surface_check.py --governed against .spec/e2e-policy/surface.json exits 0 for the new spec
- git diff --name-only is a subset of guardrails.write_allowed

## Capability & boundary

- **touches_capabilities:** ['CAP-EDGE-01']
- **provides:** ['web.public-reader.outline — `[data-document-outline]`, a zero-JS 14-entry outline in the >=1440px left gutter', 'web.reading-column.position-context — `.reading-column` becomes the containing block for margin notes']
- **consumes:** ['web.heading-slugs.module (READ04-001) — `documentHeadings(markdown)`, the single derivation the outline and `DocumentBody` share', 'fixture:gate-heading@share-e2e-long#latency-under-batch-load (PLAT-007)']

**Boundary contracts**
- `TableOfContents` ships NO client directive and NO React hook. The scroll-spy active state is DELETED, not reimplemented: CSS `:target` cannot highlight an outline LINK (it matches the element whose id is the fragment), so the landing cue moves to the heading itself as `.typeset h2:target`, which is two declarations in `tokens.css` and works with JavaScript off.
- `PublicReaderScreen` calls `documentHeadings(markdown)` exactly once and passes the result down; it never re-slugifies and `DocumentBody`'s `{markdown, assetBase}` prop contract is not widened.
- The outline carries `[data-document-outline]` as a product-owned measurement hook with no CSS bound to it, following DESIGN-006's landed `data-provenance-band` precedent.
- PLACEMENT (adopted verbatim from frontend-designer's DESIGN-009 ruling): `.reading-column` gains `position: relative`; the outline is absolutely positioned at `inset-inline-start: 0` with `inline-size: calc((100% - var(--measure)) / 2 - var(--space-6))`; an inner element is `position: sticky; top: var(--space-6)` with `max-block-size: calc(100vh - 2 * var(--space-6)); overflow-y: auto`; below 1440px it is `display: none`. Absolute, never in-flow, so it can never narrow or shift the measure; no `vw` units, so no scrollbar-width drift.
- The outline must never occupy `grid-column: measure` and must add zero height to the flow at any viewport.
- This task carries ZERO acceptance criteria by ruling, not by omission. Every assertion it had is a live browser or two-process observation, so it can be neither `test_tier: unit` (it needs the built Worker on 8788, and relabelling it would be a lie) nor flow-bound (`flow_coverage_check` requires a flow-bound AC to carry the locked flow's own `test` and `run_cmd`, and one spec has one owner). Behavioural proof is concentrated in READ04-005 AC-1 (which asserts the 14-entry outline inside the core-flow landing); the outline's placement, its 1439px/390px removal, the headingless-document control and the CSS :target mark stay in `document-outline.spec.ts` and are read by a human at gate steps 9, 10 and 11. NOTE for the reviewer: this leaves the task below TASK-TEMPLATE's 4-AC floor — that tension is real and is reported, not papered over.

## Coding standards

- `TableOfContents` becomes a plain function component with a single `headings` prop; `cn()` stays, `useState`/`useEffect`/`IntersectionObserver` and the `activeId` branch go
- The story file drops any interaction that depended on the observer and keeps a zero-heading story proving the early return
- The placement lives in one commented block in `tokens.css` next to the reading grid, using `--measure` and `--space-6`; no `vw` units and no magic pixel numbers other than the 1440 breakpoint
- `data-document-outline` is a bare presence attribute with no CSS rule targeting it

## Dependencies

- **depends_on:** ['READ04-001', 'PLAT-007']
- **blocks:** ['READ04-005']

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ04-002",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "share-e2e-long-1440": {
      "description": "`share-e2e-long` (seeded document 18) published at token `share-e2e-long`, title `Edge Inference Cost Curves`, body >= 4,200 words with 0 markdown h1 headings and exactly 14 `##` headings, the third of which reads `Latency under batch load` after PLAT-007's rename, served by the BUILT vinext Worker on http://127.0.0.1:8788 at a 1440x900 chromium viewport with an empty storage state",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports `\"documents\": 18` and writes the row at token `share-e2e-long`",
        "`psql \"$DATABASE_URL\" -tAc \"SELECT (SELECT count(*) FROM regexp_matches(content,'^## ','gn')) FROM documents WHERE share_token='share-e2e-long'\"` prints `14`",
        "`curl -s http://127.0.0.1:8788/d/share-e2e-long | grep -c 'Latency under batch load'` prints at least `1`"
      ]
    },
    "doc10-no-headings": {
      "description": "Seeded document 10 at token `mcp-00000000-0000-4000-8000-b0000000000a`, category `libraries`, whose entire body is the single sentence `Seeded e2e document #10 in category libraries for Maestro Zero reads.` — zero markdown headings at any level. This is the headingless negative control now that document 11 carries the divergence corpus",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` writes the row; `e2eDerivedShareToken(10)` returns `mcp-00000000-0000-4000-8000-b0000000000a`",
        "`psql \"$DATABASE_URL\" -tAc \"SELECT content FROM documents WHERE share_token='mcp-00000000-0000-4000-8000-b0000000000a'\"` prints `Seeded e2e document #10 in category libraries for Maestro Zero reads.`",
        "`curl -s 'http://127.0.0.1:8788/d/mcp-00000000-0000-4000-8000-b0000000000a' | grep -c '<h2'` prints `0`"
      ]
    }
  },
  "requirements": [
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "[data-document-outline] renders exactly 14 links on /d/share-e2e-long with JavaScript both enabled and disabled.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline is server-rendered and matches the page's heading ids\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The outline's ordered href fragments equal the page's .typeset h2[id] list exactly.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline is server-rendered and matches the page's heading ids\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The outline computes position:absolute inside a position:relative .reading-column and its right edge is left of the measure.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline sits in the gutter and never enters the measure\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The outline computes display:none at 1439px and 390px and is absent from the accessibility tree there.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline is display none below 1440px\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "Document 10 renders its full prose with zero outline containers and zero in-body # affordances.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 a headingless document renders no outline and no anchors\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The heading addressed by the URL fragment carries a non-transparent background under CSS :target with JavaScript disabled.",
      "maps_to_ac": "AC-5",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the landed heading is marked by CSS target\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the seeded long document loaded at 1440x900, run twice — once with JavaScript enabled and once in a `javaScriptEnabled: false` context WHEN `[data-document-outline]` and its links are compared to the page's `.typeset h2[id]` list THEN in BOTH contexts the outline renders exactly 14 links whose href fragments equal the 14 rendered heading ids in document order",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline is server-rendered and matches the page's heading ids\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the outline mounted at 1440x900 on the seeded long document WHEN its computed position and box are measured against `.reading-column` and the first prose paragraph on the measure track THEN it is absolutely positioned inside a `position: relative` `.reading-column`, its right edge sits left of the measure, and its inner element is `position: sticky` with a bounded height",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline sits in the gutter and never enters the measure\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the same document loaded at 1439x900 and again at 390x844 WHEN the outline's computed `display` and visibility are read at each width and compared to 1440x900 THEN it computes `display: none` at 1439 and 390 and is absent from the accessibility tree, and computes a visible box at 1440",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the outline is display none below 1440px\""
    },
    {
      "id": "TC-10",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN seeded document 10 at token `mcp-00000000-0000-4000-8000-b0000000000a`, whose entire body is one sentence with zero headings, contrasted against the 14-heading document at the same width WHEN both are loaded at 1440x900 and their outline containers and in-body anchor affordances are counted THEN the headingless document renders its full prose with `0` outline containers and `0` `#` affordances, while the long document at the same width renders `1` container with `14` links",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 a headingless document renders no outline and no anchors\""
    },
    {
      "id": "TC-11",
      "type": "test_criterion",
      "maps_to_ac": null,
      "description": "LIVE, not an AC (this task owns no locked flow's spec): GIVEN the outline rendered on the long document and an outline entry activated WHEN the address gains the fragment and the corresponding heading receives the CSS `:target` treatment THEN the targeted heading's computed background differs from an untargeted heading's, with no client JavaScript involved",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/document-outline.spec.ts --project=chromium --grep \"READ04-002 the landed heading is marked by CSS target\""
    }
  ]
}
-->
