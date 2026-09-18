# DESIGN11-001 — DocumentScreen is the stranger's page plus nothing inside the measure: the public reading-column composition with the title, and three states (document, not-found, device-unreachable); ShareControl and AskAboutThis unmounted

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 5 · TYPE: DESIGN · PRIORITY: P0
> Status: ✅ Completed

Commit: 58682e67edc87b31123757fd756ec79fd9f261cb
> PROPOSED-BY: frontend-designer · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer

## BACKGROUND

Recompose DocumentScreen exactly like PublicReaderScreen around the one DocumentBody (full-width .reading-column root with data-testid document-reading-column; title and band in .reading-measure-pad; DocumentBody as the direct grid child), delete the max-width wrapper, unmount ShareControl and AskAboutThis, add EmptyState's not-found variant with frame library-dc/09's copy and a real /library link, and render DeviceUnreachableBanner's library variant for asleep or unauthorized. Proof at this task's own review: AC-1 on the held stack's real route, and AC-2 to AC-4 on the real component in the real Storybook build (the sprint-08 design08-001 lane is the Storybook-build precedent). The held-stack proof of the wired page belongs to LIB11-003's states lane and the two locked flows (LIB11-004, LIB11-005), which assert the same composition on real data (gate steps 25-44, flow 1's R2, R4 and R5 records).

## CRITICAL CONSTRAINTS (Never tier)

- MUST: DocumentBody is rendered exactly once, as a direct child of the `.reading-column` root, with only {markdown, assetBase}; DocumentBody.tsx, Figure.tsx and HeadingAnchor.tsx are not edited (risk 28: no fork)
- MUST: Copy is verbatim from frame library-dc/09: `No document with that id`, `It may have been rebuilt under a new id by a later run.`, `Back to the Library`; device copy reaches the screen only through DeviceUnreachableBanner (DocumentScreen never imports lib/device-status-copy.ts)
- NEVER: Never ship a control that does nothing: ShareControl (bound to the no-op toggleDocumentShare) and AskAboutThis (its /chats?quote= hand-off is read by no page) are unmounted, not hidden with CSS
- NEVER: Never seed or hold a stack on the shared 127.0.0.1:5432 cluster; the spec runs only against a private-cluster held world (gate steps 1-4), and harness processes stop by process group
- STRICTLY: No hex, rgb or px literals in component files: colour and geometry come from tokens.css classes (.reading-column, .reading-measure-pad, .reading-title) and token utilities; the tokens.css edit is the stale comment at :472-474 only

## SPECIFICATION

**Objective:** The operator's /library/[documentId] renders DocumentBody inside the same .reading-column composition the public page uses (title and provenance band in .reading-measure-pad, DocumentBody as the direct grid child), with no operator-only chrome inside or above the measure this sprint, plus two named non-document states: EmptyState's new not-found variant carrying frame library-dc/09's copy, and DeviceUnreachableBanner's library variant for an asleep or unauthorized device.

**Success state:** At its own review (wave A), with `pnpm sandbox:capture` run, storybook-static served on 127.0.0.1:6106 and the default world held (gate steps 1-4), all 4 tests in document-screen-states.spec.ts pass (`4 passed`) and gate step 51's render-contract lane reads `0 fail`. AC-1 drives the real /library/[documentId] route: until LIB11-003 the page's getDocument stub renders DocumentScreen's not-found state, now EmptyState's not-found variant, and after LIB11-003 its not-found.tsx renders the same state, so AC-1 passes before and after. AC-2 to AC-4 drive the real DocumentScreen in the real Storybook build. The wired page on real device data is proven by LIB11-003's states lane (gate step 25) and the two locked flows (gate steps 26-44), which assert the same composition on the held stack.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_default_world** (cli): the sprint's held default world: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on a PRIVATE Postgres 18 cluster, database exactly `holocron_nonprod` on 127.0.0.1:55411 (gate steps 1-4); the seed is unchanged by this sprint; at wave A page.tsx still carries the getDocument stub, so every /library/<id> renders DocumentScreen's not-found state
  - harness prints `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)` then `services ready — origin http://127.0.0.1:14112` naming `worker http://127.0.0.1:8788`
  - no documents row carries `00000000-0000-4000-8000-b000000000ff`
  - operator `operator@holocron.local` / `holocron-e2e-operator` signs in only through the real /sign-in form (signIn, packages/web/e2e/sprint-10/library-world.ts:504)
  - `/library` lists `19` `[data-testid="library-row"]` rows
- **storybook_document_screen** (cli): The real DocumentScreen, EmptyState and DeviceUnreachableBanner compiled by the real Storybook production build (@storybook/nextjs-vite, the app's globals.css, the dark operator theme from .storybook/preview.tsx) and served statically. Story args are authored props copied from the seed, not device reads: the wired page on real device data is proven on the held stack by LIB11-003's states lane (gate step 25) and the two locked flows (LIB11-004 and LIB11-005)
  - `cd packages/web && pnpm sandbox:capture` exits 0 and storybook-static/index.json lists, under title `Screens/Document`, the stories `Document`, `Document Long`, `Not Found`, `Device Asleep` and `Device Unauthorized`
  - `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves the build; the spec resolves story ids from http://127.0.0.1:6106/index.json (never a hard-coded id) and opens `iframe.html?id=<id>&viewMode=story`
  - `Document`: document 12's body as seededDocumentContent writes it (packages/platform/src/db/seed-e2e.ts:876-914) plus its 5 figure lines (:782-812) with captions and titles kept (the first titled `Seeded evaluation chart #wide`) and destinations `next.svg`, `globe.svg`, `window.svg`, `file.svg`, `vercel.svg`, which Storybook serves from packages/web/public (.storybook/main.ts staticDirs; each decodes in chromium, naturalWidth 150-300, measured 2026-09-18); assetBase `/`; title `Edge Inference Cost Curves`, category `ai-roi`, `2 min`, `328 words`
  - `Document Long`: document 18's first four sections verbatim (packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md lines 1-24): 4 `## ` headings, the third `Latency under batch load`, 0 images, 0 footnotes
  - `Device Asleep` and `Device Unauthorized`: the device-unreachable state with status `asleep` and `unauthorized`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — A document id no row carries renders the not-found state inside the operator shell

**GIVEN** held_default_world is held and the operator has signed in through the real /sign-in form  
**WHEN** he opens /library/00000000-0000-4000-8000-b000000000ff, then /library/not-a-document-id, then clicks `Back to the Library`  
**THEN** both ids show EmptyState's not-found variant with the library-dc/09 copy inside the shell, no reading column, and the link returns him to the 19-row Library

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/document-screen-states.spec.ts` |
| Test function | `DESIGN11-001 not-found state inside the shell` |
| Tier | `e2e` |
| Verification service | real chromium over the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 not-found state inside the shell"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium over the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - the not-found branch stays the incumbent hand-rolled `This document could not be found.` block (static copy drift from frame library-dc/09)
  - the not-found state renders an empty reading column (a `.typeset` with no words) instead of named copy
  - `Back to the Library` is a no-op button with no href
- **evidence**: screenshot (capture required: True)
- **case 1** — start `held_default_world` · actor: user
  - step: sign in through the real /sign-in form as `operator@holocron.local`
  - step: open `/library/00000000-0000-4000-8000-b000000000ff` at 1440x1000
  - step: open `/library/not-a-document-id`
  - step: click the `Back to the Library` link
  - must_observe: `[data-testid="empty-state-not-found"]` count `1` on both ids
  - must_observe: title text `No document with that id` and description text `It may have been rebuilt under a new id by a later run.`
  - must_observe: an `a` element with text `Back to the Library` and href `/library`
  - must_observe: `nav[aria-label="Primary"]` visible with its `Library` destination carrying `aria-current="page"`
  - must_observe: after the click, URL `http://127.0.0.1:8788/library` with `19` `[data-testid="library-row"]` elements
  - must_not_observe: the incumbent copy `This document could not be found.` (count `0`)
  - must_not_observe: any `.typeset` or `.reading-title` element (count `0`)
  - must_not_observe: the text `Edge Inference Cost Curves` anywhere on the not-found page
  - must_not_observe: an empty reading column with no copy

</details>

### AC-2 — The real DocumentScreen renders the public reading-column composition: title and band in .reading-measure-pad, DocumentBody as the direct grid child at 672px with 5 decoded figures and the wide chart breaking out, and nothing empty for absent figures, sources or an outline

**GIVEN** storybook_document_screen is built by `pnpm sandbox:capture` and served at http://127.0.0.1:6106  
**WHEN** the spec opens the `Document` story at 1440x1000, scrolls every figure into view and reads the composition, then opens the `Document Long` story  
**THEN** Document shows a full-width .reading-column whose direct .typeset child is a grid with a 672px text column, 5 decoded figures and one figure wider than the column; Document Long shows its 4 heading ids with no figure, Sources heading or outline

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/document-screen-states.spec.ts` |
| Test function | `DESIGN11-001 document state composition in the Storybook build` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 document state composition in the Storybook build"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme
- **negative control** — would fail if:
  - DocumentScreen keeps the max-width wrapper, so `.typeset` is a static block and the full-bleed figure stays at the 672px measure
  - DocumentBody is nested one level below the root, so tokens.css `.reading-column > .typeset` never matches (grid removed)
  - an empty SourceList or figure slot renders when the document has none (static affordance)
- **evidence**: screenshot (capture required: True)
- **case 1** — start `storybook_document_screen` · actor: user
  - step: `cd packages/web && pnpm sandbox:capture`, then `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static`
  - step: open the `Screens/Document` / `Document` story id from index.json at `iframe.html?id=<id>&viewMode=story`, 1440x1000
  - step: scroll each `.typeset figure` into view and poll until `5` images report naturalWidth > 0
  - step: read the root, `.typeset`, h1, band, second body paragraph, figcaptions and full-bleed figure geometry
  - must_observe: `[data-testid="document-reading-column"]` count `1`, carrying class `reading-column`, at least `1300`px wide (the full story frame, no max-width wrapper)
  - must_observe: `[data-testid="document-reading-column"] > .typeset` count `1` with computed display `grid`
  - must_observe: `.reading-measure-pad h1.reading-title` text `Edge Inference Cost Curves`
  - must_observe: `[data-provenance-band]` text containing `Holocron`, `2 min · 328 words` and `ai-roi`, with `0` buttons and `0` `[role="switch"]` inside it
  - must_observe: `5` `.typeset figure` with `5` decoded images, captioned `Seeded evaluation chart`, `Recovery sequence`, `Replica fan-out`, `Publication timeline of the underlying research corpus` and `Deployment topology referenced by the long-form evidence section`
  - must_observe: second `.typeset > p` width `672`px and the one `figure[data-full-bleed]` wider than `672`px
  - must_not_observe: `.typeset` computed display `block` (the incumbent max-width block, the default without the grid)
  - must_not_observe: `0` figures or any `(image unavailable)` caption
  - must_not_observe: an empty reading column
  - must_not_observe: a `Share publicly` label in the band
- **case 2** — start `storybook_document_screen` · actor: user
  - step: open the `Screens/Document` / `Document Long` story at 1440x1000
  - step: read `.typeset h2[id]` ids, `.typeset figure` count, a `Sources` heading and `[data-document-outline]`
  - must_observe: `4` `.typeset h2[id]`: `why-inference-cost-curves-decide-where-models-run`, `the-anatomy-of-a-throughput-curve`, `latency-under-batch-load`, `memory-bandwidth-the-quiet-ceiling`
  - must_observe: `[data-testid="document-reading-column"] > .typeset` with computed display `grid`
  - must_not_observe: any `.typeset figure` or empty figure box (count `0`)
  - must_not_observe: a `Sources` heading (no footnotes are stored, count `0`)
  - must_not_observe: a `[data-document-outline]` element (count `0`; the public page shows `1`)

</details>

### AC-3 — Nothing operator-only renders inside the measure, at rest or on a text selection

**GIVEN** storybook_document_screen is built by `pnpm sandbox:capture` and served at http://127.0.0.1:6106  
**WHEN** the spec opens the `Document` story at 1440x1000, counts the interactive elements inside .typeset, and drag-selects one sentence under `Long-form evidence` with the real mouse  
**THEN** the .typeset census is 5 heading anchors, 5 figure-enlarge buttons and 1 body link, as on /d/share-e2e-figures, and no switch, badge, `Share publicly` text or `Ask about this` control appears anywhere

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/document-screen-states.spec.ts` |
| Test function | `DESIGN11-001 nothing operator-only inside the measure` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 nothing operator-only inside the measure"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme
- **negative control** — would fail if:
  - ShareControl stays mounted in the band (a switch bound to the no-op toggleDocumentShare)
  - AskAboutThis stays mounted and floats a button over the selected sentence inside the measure
  - an operator-only badge, control or tint is added inside `.typeset`
- **evidence**: screenshot (capture required: True)
- **case 1** — start `storybook_document_screen` · actor: user
  - step: `cd packages/web && pnpm sandbox:capture`, then `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static`
  - step: open the `Screens/Document` / `Document` story at 1440x1000
  - step: count `.typeset a[href], .typeset button` by kind
  - step: drag the mouse across one sentence of the paragraph under `Long-form evidence`
  - step: count `[role="switch"]`, text `Share publicly`, buttons named `Ask about this` and `.typeset [data-slot="badge"]`
  - must_observe: `11` interactive elements inside `.typeset`: `5` `a[aria-label="Link to this section"]`, `5` `button[popovertarget]` and `1` body link, the census /d/share-e2e-figures carries (measured 2026-09-18)
  - must_observe: `0` `[role="switch"]` and `0` elements with text `Share publicly`
  - must_observe: after the drag-selection, `0` buttons named `Ask about this` anywhere in the frame
  - must_observe: `0` `[data-slot="badge"]` inside `.typeset`
  - must_not_observe: a share switch or `Anyone with the link can read this.` text
  - must_not_observe: an `Ask about this` control over the selection (the incumbent `Text Selected` story shows `1`)
  - must_not_observe: an interactive count other than `11`
  - must_not_observe: an empty `.typeset` (count `0`)

</details>

### AC-4 — The device-unreachable state renders DeviceUnreachableBanner alone: asleep with Retry, unauthorized with a sign-in link and no Retry, never a column or the not-found copy

**GIVEN** storybook_document_screen is built by `pnpm sandbox:capture` and served at http://127.0.0.1:6106  
**WHEN** the spec opens the `Device Asleep` story, then the `Device Unauthorized` story, at 1440x1000  
**THEN** asleep shows the banner in state asleep with one Retry; unauthorized shows the banner in state unauthorized with a `Sign in again` link to /sign-in and no Retry; neither shows a title, band, column or the not-found copy

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/document-screen-states.spec.ts` |
| Test function | `DESIGN11-001 device-unreachable states in the Storybook build` |
| Tier | `e2e` |
| Verification service | real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 device-unreachable states in the Storybook build"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme
- **negative control** — would fail if:
  - the device-unreachable branch falls through to not-found, so a disconnected device reads as a missing document
  - a no-op Retry is offered on the unauthorized state, where only signing in again can help
  - DocumentScreen hardcodes its own device copy instead of composing DeviceUnreachableBanner (static copy drift)
- **evidence**: screenshot (capture required: True)
- **case 1** — start `storybook_document_screen` · actor: user
  - step: `cd packages/web && pnpm sandbox:capture`, then `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static`
  - step: open the `Screens/Document` / `Device Asleep` story at 1440x1000
  - step: read the banner, its controls, and any `.typeset`, `.reading-title` or `[data-provenance-band]`
  - must_observe: `[data-testid="device-unreachable-banner"][data-state="asleep"]` count `1` with text `your holocron is asleep` and `Everything here needs the device. Nothing has been lost.`
  - must_observe: `[data-testid="device-retry"]` count `1` labelled `Retry`
  - must_not_observe: `.typeset`, `.reading-title` or `[data-provenance-band]` (count `0`)
  - must_not_observe: the not-found copy `No document with that id`
  - must_not_observe: an empty reading column
- **case 2** — start `storybook_document_screen` · actor: user
  - step: open the `Screens/Document` / `Device Unauthorized` story at 1440x1000
  - step: read the banner and its single action
  - must_observe: `[data-testid="device-unreachable-banner"][data-state="unauthorized"]` count `1` with text `your holocron is asking you to sign in again`
  - must_observe: `[data-testid="device-sign-in"]` count `1`, an `a` with text `Sign in again` and href `/sign-in`
  - must_not_observe: `[data-testid="device-retry"]` (count `0`: a Retry cannot fix refused credentials)
  - must_not_observe: `.typeset` or `.reading-title` (count `0`)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | On a document id no row carries, `[data-testid="empty-state-not-found"]` counts 1 and `This document could not be found.` counts 0. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 not-found state inside the shell"` |
| TC-2 | In the `Document` story, `[data-testid="document-reading-column"] > .typeset` resolves exactly once, its computed display is `grid`, and the second body paragraph is 672px wide. | AC-2 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 document state composition in the Storybook build"` |
| TC-3 | In the `Document Long` story, `.typeset figure` counts 0, a `Sources` heading counts 0, `[data-document-outline]` counts 0, and `.typeset h2[id]` counts 4. | AC-2 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 document state composition in the Storybook build"` |
| TC-4 | After a real mouse drag-selection inside the `Document` story's `.typeset`, buttons named `Ask about this` count 0 and `[role="switch"]` counts 0. | AC-3 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 nothing operator-only inside the measure"` |
| TC-5 | In the `Device Unauthorized` story, `[data-testid="device-retry"]` counts 0 and `[data-testid="device-sign-in"]` is an anchor whose href is `/sign-in`. | AC-4 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep "DESIGN11-001 device-unreachable states in the Storybook build"` |

## READING LIST (canonical pattern first)

- `packages/web/components/screens/PublicReaderScreen.tsx` :53-93 — [PRIMARY PATTERN] the .reading-column root, .reading-measure-pad with h1.reading-title and ProvenanceHeader, DocumentBody as a direct grid child; copy it minus TableOfContents and ReadingProgressRail
- `packages/web/components/screens/DocumentScreen.tsx` :1-96 — the incumbent: the max-width wrapper at :72-75 to delete, ShareControl at :77-85 and AskAboutThis at :93 to unmount, the not-found block at :43-56 to replace
- `packages/web/styles/tokens.css` :456-509 — the named-track grid scoped to `.reading-column > .typeset` and .reading-measure-pad; the stale comment at :472-474
- `packages/web/components/molecules/EmptyState.tsx` :1-101 — CONTENT map and render; add not-found without touching the `actionLabel && onAction` gate the sprint-08 lane pins
- `packages/web/.storybook/preview.tsx` :1-50 — the dark operator theme decorator and the globals.css import the Document stories render under; main.ts:18 staticDirs serves packages/web/public at the build root

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/components/screens/DocumentScreen.tsx (MODIFY)`
- `packages/web/components/screens/DocumentScreen.stories.tsx (MODIFY)`
- `packages/web/components/molecules/EmptyState.tsx (MODIFY — add the not-found variant)`
- `packages/web/components/molecules/EmptyState.stories.tsx (MODIFY)`
- `packages/web/app/(app)/library/[documentId]/page.tsx (MODIFY — prop contract only; the stub stays until LIB11-003)`
- `packages/web/styles/tokens.css (MODIFY — the stale comment at :472-474 only; no token value changes)`
- `packages/web/e2e/sprint-11/document-screen-states.spec.ts (NEW)`
- `.tmp/DESIGN11-001/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/components/organisms/DocumentBody.tsx
- packages/web/components/molecules/HeadingAnchor.tsx
- packages/web/components/molecules/Figure.tsx
- packages/web/components/molecules/ShareControl.tsx
- packages/web/components/molecules/AskAboutThis.tsx
- packages/web/lib/device-status-copy.ts
- packages/web/components/molecules/ProvenanceHeader.tsx
- packages/web/app/(app)/library/[documentId]/actions.ts (LIB11-003 deletes toggleDocumentShare)
- .spec/e2e-policy/** (LIB11-004 amends)
- packages/web/playwright.config.ts (DESIGN11-002)

**SUPERSEDES:** `packages/web/components/screens/DocumentScreen.stories.tsx`, `packages/web/components/molecules/EmptyState.stories.tsx`

## CAPABILITY CHAIN

- touches: CAP-EDGE-01, CAP-BFF-05
- provides:
  - DocumentScreen states: document {title, markdown, assetBase, publishedAt, publishedAtLabel, category, readingTime, wordCount} | not-found | device-unreachable {status: asleep | unauthorized, onRetry}
  - [data-testid=document-reading-column] product target
  - EmptyState variant not-found (root testid empty-state-not-found)
  - `Screens/Document` stories `Document`, `Document Long`, `Not Found`, `Device Asleep` and `Device Unauthorized` (LIB11-006's CopyAnchor may reuse `Document Long`'s args)
- consumes:
  - DocumentBody, ProvenanceHeader, DeviceUnreachableBanner, EmptyState, lib/device-status-copy.ts

**Boundary contracts:**

- DocumentScreen props <- /library/[documentId] page.tsx
- DocumentBody is a DIRECT child of the .reading-column root so tokens.css's `.reading-column > .typeset` named-track grid applies; DocumentBody, Figure and HeadingAnchor are not edited
- nothing operator-only (share state, Ask about this, badges) renders inside .typeset; body contrast at least 7:1 in the dark shell
- DeviceUnreachableBanner and EmptyState stay the only importers of lib/device-status-copy.ts (DESIGN08-001's exactly-2-importers pin)
- the prop contract is a discriminated union on `state` ('document' | 'not-found' | 'device-unreachable'); category is string | null and a null renders exactly what the public page renders for a missing category (ProvenanceHeader with "")
- EmptyState keeps `empty-state-${variant}`, `data-variant={variant}` and the `actionLabel && onAction` button gate that design08-001-render-contract.test.mjs:205-210 pins; the not-found action is a real link (href /library), rendered by a sibling branch
- storybook-static is rebuilt with `pnpm sandbox:capture` after the last edit to EmptyState.tsx or EmptyState.stories.tsx, so gate step 51's freshness check (design08-001-render-contract.test.mjs:89-96) passes
- the Storybook stories carry authored props only; the held-stack proof of the wired page on device data belongs to LIB11-003's states lane and the two locked flows (LIB11-004, LIB11-005), which assert the same composition on real data

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .spec/prds/web-client/design/reference/library-dc/07.png
- .spec/prds/web-client/design/reference/library-dc/09.png
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:108,112,122-132,145
- .spec/prds/web-client/10-technical-requirements/10-routing.md:60,76
- .storybook/main.ts:18 (staticDirs serves packages/web/public)
- packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs (the Storybook-build precedent)

**Interaction notes:**

- DOCUMENT: root `<div className="reading-column py-8" data-testid="document-reading-column">`; child 1 `<div className="reading-measure-pad">` holding `<h1 className="reading-title">{title}</h1>` and `<ProvenanceHeader publisher="Holocron" publishedAt publishedAtLabel category readingTime wordCount />` with no action; child 2 `<DocumentBody markdown assetBase />`. The reading-title h1 sits above the band; a markdown `# ` heading in the body renders as the body's own h1, exactly as on the public page.
- No TableOfContents and no ReadingProgressRail on this mount: both are chrome outside UC-LIB-03's ACs, and the rail's scroll() timeline tracks the document root, not AppShell's overflow pane.
- NOT-FOUND: centered in the pane (`grid min-h-full place-items-center px-6`), `<EmptyState variant="not-found" />`: a lucide HexagonIcon echoing frame 09's glyph, EmptyTitle `No document with that id`, EmptyDescription `It may have been rebuilt under a new id by a later run.`, then a next/link `Back to the Library` to /library in `text-accent` with `hover:underline underline-offset-4` and a visible `focus-visible` outline in `outline-ring`. No title, column or body fragment.
- DEVICE-UNREACHABLE: `<DeviceUnreachableBanner variant="library" status={status} onRetry={onRetry} />` at the top of the pane and nothing else: no title, no band, no column, never the not-found copy. Unauthorized gets the banner's sign-in link and no Retry.
- DocumentScreen stays "use client" (LIB11-006 adds its onClick in wave B); with AskAboutThis gone it no longer imports useRouter or useRef.
- Stories (title `Screens/Document`, `parameters.nextjs.appDirectory: true`): `Document` = document 12's body as seededDocumentContent writes it (seed-e2e.ts:876-914) plus its 5 figure lines (:782-812) with captions and titles kept and destinations `next.svg` (the `#wide` chart), `globe.svg`, `window.svg`, `file.svg` and `vercel.svg`, assetBase `/`, so the real resolveAssetSrc join yields `/next.svg` etc., which Storybook serves from packages/web/public (.storybook/main.ts staticDirs); `Document Long` = lines 1-24 of e2e-long-form-edge-inference-cost-curves.md; `NotFound`; `DeviceAsleep` and `DeviceUnauthorized` with `onRetry: fn()`. The `TextSelected` story goes with AskAboutThis. EmptyState gains a `NotFound` story and `not-found` in its variant options.
- tokens.css :472-474 becomes: scoped under .reading-column, the wrapper both mounts use (PublicReaderScreen and DocumentScreen, DESIGN11-001).
- Spec (Storybook tests): read `${E2E_STORYBOOK_URL}/index.json`, pick entries by title `Screens/Document` and story name, open `iframe.html?id=<id>&viewMode=story` at 1440x1000, and assert only on product targets (`[data-testid="document-reading-column"]`, `.typeset`, `[data-testid="device-unreachable-banner"]`); the spec fails closed naming `E2E_STORYBOOK_URL` when it is unset. AC-1 keeps the real /sign-in form and `getByTestId("library-row")`, which satisfy the operator-shell policy for the whole file.

**Pattern:** One stateful screen per route, a discriminated union of states (07-ui-infrastructure.md:508-515), composed from the public reader's layout classes around the single shared DocumentBody.

**Pattern source:** `packages/web/components/screens/PublicReaderScreen.tsx:80-92`

**Anti-pattern:** packages/web/components/screens/DocumentScreen.tsx:72-75 — a max-width block around DocumentBody duplicates the grid's measure math and caps the full-bleed figure; tokens.css:458-491 exists to replace it.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `skipped`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **typecheck**: `pnpm --filter @holocron/web run typecheck` — exit 0
- **lint**: `cd packages/web && pnpm biome check components/screens/DocumentScreen.tsx components/screens/DocumentScreen.stories.tsx components/molecules/EmptyState.tsx components/molecules/EmptyState.stories.tsx "app/(app)/library/[documentId]/page.tsx" styles/tokens.css` — exit 0
- **boundaries**: `cd packages/web && pnpm fallow:boundaries && pnpm verify:public-tree` — both exit 0
- **storybook**: `cd packages/web && pnpm sandbox:capture` — exit 0; storybook-static/index.json lists `Document`, `Document Long`, `Not Found`, `Device Asleep` and `Device Unauthorized` under `Screens/Document` and is newer than EmptyState.tsx and EmptyState.stories.tsx
- **storybook-serve**: `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` — `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:6106/index.json` prints `200`
- **regression**: `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs` — a summary line reading `0 fail` (gate step 51)
- **e2e**: `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium` — `4 passed` at wave A: AC-1 on the held default world (gate steps 1-4), AC-2 to AC-4 on the served Storybook build
- **surface-policy**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/document-screen-states.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` — exit 0
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: frontend-designer · implementer: frontend-designer · reviewer: nextjs-reviewer
- rationale: Chrome-vs-column placement, the states and their copy are the design owner's calls (fusion tally rows 5 and 6); the design-* triad is retired to frontend-designer, and nextjs-reviewer reviews per the AGENTS.md cross-family suite (f77ed7469).

## EVIDENCE GATES

- requires_tests: False · requires_red_evidence: False · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: LIB11-006, LIB11-003, LIB11-004, LIB11-005, EDGE11-001

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/REACT-RULES.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
- packages/web/styles/tokens.css
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: operator-column-matches-public-measure

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DESIGN11-001",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_default_world": {
   "description": "the sprint's held default world: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on a PRIVATE Postgres 18 cluster, database exactly `holocron_nonprod` on 127.0.0.1:55411 (gate steps 1-4); the seed is unchanged by this sprint; at wave A page.tsx still carries the getDocument stub, so every /library/<id> renders DocumentScreen's not-found state",
   "seed_method": "cli",
   "records": [
    "harness prints `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)` then `services ready — origin http://127.0.0.1:14112` naming `worker http://127.0.0.1:8788`",
    "no documents row carries `00000000-0000-4000-8000-b000000000ff`",
    "operator `operator@holocron.local` / `holocron-e2e-operator` signs in only through the real /sign-in form (signIn, packages/web/e2e/sprint-10/library-world.ts:504)",
    "`/library` lists `19` `[data-testid=\"library-row\"]` rows"
   ]
  },
  "storybook_document_screen": {
   "description": "The real DocumentScreen, EmptyState and DeviceUnreachableBanner compiled by the real Storybook production build (@storybook/nextjs-vite, the app's globals.css, the dark operator theme from .storybook/preview.tsx) and served statically. Story args are authored props copied from the seed, not device reads: the wired page on real device data is proven on the held stack by LIB11-003's states lane (gate step 25) and the two locked flows (LIB11-004 and LIB11-005)",
   "seed_method": "cli",
   "records": [
    "`cd packages/web && pnpm sandbox:capture` exits 0 and storybook-static/index.json lists, under title `Screens/Document`, the stories `Document`, `Document Long`, `Not Found`, `Device Asleep` and `Device Unauthorized`",
    "`python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves the build; the spec resolves story ids from http://127.0.0.1:6106/index.json (never a hard-coded id) and opens `iframe.html?id=<id>&viewMode=story`",
    "`Document`: document 12's body as seededDocumentContent writes it (packages/platform/src/db/seed-e2e.ts:876-914) plus its 5 figure lines (:782-812) with captions and titles kept (the first titled `Seeded evaluation chart #wide`) and destinations `next.svg`, `globe.svg`, `window.svg`, `file.svg`, `vercel.svg`, which Storybook serves from packages/web/public (.storybook/main.ts staticDirs; each decodes in chromium, naturalWidth 150-300, measured 2026-09-18); assetBase `/`; title `Edge Inference Cost Curves`, category `ai-roi`, `2 min`, `328 words`",
    "`Document Long`: document 18's first four sections verbatim (packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md lines 1-24): 4 `## ` headings, the third `Latency under batch load`, 0 images, 0 footnotes",
    "`Device Asleep` and `Device Unauthorized`: the device-unreachable state with status `asleep` and `unauthorized`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "A document id no row carries renders the not-found state inside the operator shell",
   "primary": false,
   "given": "held_default_world is held and the operator has signed in through the real /sign-in form",
   "when": "he opens /library/00000000-0000-4000-8000-b000000000ff, then /library/not-a-document-id, then clicks `Back to the Library`",
   "then": "both ids show EmptyState's not-found variant with the library-dc/09 copy inside the shell, no reading column, and the link returns him to the 19-row Library",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/document-screen-states.spec.ts",
   "test_function": "DESIGN11-001 not-found state inside the shell",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 not-found state inside the shell\"",
   "test_tier": "e2e",
   "verification_service": "real chromium over the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium over the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the not-found branch stays the incumbent hand-rolled `This document could not be found.` block (static copy drift from frame library-dc/09)",
      "the not-found state renders an empty reading column (a `.typeset` with no words) instead of named copy",
      "`Back to the Library` is a no-op button with no href"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_default_world",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form as `operator@holocron.local`",
        "open `/library/00000000-0000-4000-8000-b000000000ff` at 1440x1000",
        "open `/library/not-a-document-id`",
        "click the `Back to the Library` link"
       ]
      },
      "end_state": {
       "must_observe": [
        "`[data-testid=\"empty-state-not-found\"]` count `1` on both ids",
        "title text `No document with that id` and description text `It may have been rebuilt under a new id by a later run.`",
        "an `a` element with text `Back to the Library` and href `/library`",
        "`nav[aria-label=\"Primary\"]` visible with its `Library` destination carrying `aria-current=\"page\"`",
        "after the click, URL `http://127.0.0.1:8788/library` with `19` `[data-testid=\"library-row\"]` elements"
       ],
       "must_not_observe": [
        "the incumbent copy `This document could not be found.` (count `0`)",
        "any `.typeset` or `.reading-title` element (count `0`)",
        "the text `Edge Inference Cost Curves` anywhere on the not-found page",
        "an empty reading column with no copy"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "The real DocumentScreen renders the public reading-column composition: title and band in .reading-measure-pad, DocumentBody as the direct grid child at 672px with 5 decoded figures and the wide chart breaking out, and nothing empty for absent figures, sources or an outline",
   "primary": false,
   "given": "storybook_document_screen is built by `pnpm sandbox:capture` and served at http://127.0.0.1:6106",
   "when": "the spec opens the `Document` story at 1440x1000, scrolls every figure into view and reads the composition, then opens the `Document Long` story",
   "then": "Document shows a full-width .reading-column whose direct .typeset child is a grid with a 672px text column, 5 decoded figures and one figure wider than the column; Document Long shows its 4 heading ids with no figure, Sources heading or outline",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/document-screen-states.spec.ts",
   "test_function": "DESIGN11-001 document state composition in the Storybook build",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 document state composition in the Storybook build\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "DocumentScreen keeps the max-width wrapper, so `.typeset` is a static block and the full-bleed figure stays at the 672px measure",
      "DocumentBody is nested one level below the root, so tokens.css `.reading-column > .typeset` never matches (grid removed)",
      "an empty SourceList or figure slot renders when the document has none (static affordance)"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_document_screen",
      "action": {
       "actor": "user",
       "steps": [
        "`cd packages/web && pnpm sandbox:capture`, then `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static`",
        "open the `Screens/Document` / `Document` story id from index.json at `iframe.html?id=<id>&viewMode=story`, 1440x1000",
        "scroll each `.typeset figure` into view and poll until `5` images report naturalWidth > 0",
        "read the root, `.typeset`, h1, band, second body paragraph, figcaptions and full-bleed figure geometry"
       ]
      },
      "end_state": {
       "must_observe": [
        "`[data-testid=\"document-reading-column\"]` count `1`, carrying class `reading-column`, at least `1300`px wide (the full story frame, no max-width wrapper)",
        "`[data-testid=\"document-reading-column\"] > .typeset` count `1` with computed display `grid`",
        "`.reading-measure-pad h1.reading-title` text `Edge Inference Cost Curves`",
        "`[data-provenance-band]` text containing `Holocron`, `2 min · 328 words` and `ai-roi`, with `0` buttons and `0` `[role=\"switch\"]` inside it",
        "`5` `.typeset figure` with `5` decoded images, captioned `Seeded evaluation chart`, `Recovery sequence`, `Replica fan-out`, `Publication timeline of the underlying research corpus` and `Deployment topology referenced by the long-form evidence section`",
        "second `.typeset > p` width `672`px and the one `figure[data-full-bleed]` wider than `672`px"
       ],
       "must_not_observe": [
        "`.typeset` computed display `block` (the incumbent max-width block, the default without the grid)",
        "`0` figures or any `(image unavailable)` caption",
        "an empty reading column",
        "a `Share publicly` label in the band"
       ]
      }
     },
     {
      "start_ref": "storybook_document_screen",
      "action": {
       "actor": "user",
       "steps": [
        "open the `Screens/Document` / `Document Long` story at 1440x1000",
        "read `.typeset h2[id]` ids, `.typeset figure` count, a `Sources` heading and `[data-document-outline]`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`4` `.typeset h2[id]`: `why-inference-cost-curves-decide-where-models-run`, `the-anatomy-of-a-throughput-curve`, `latency-under-batch-load`, `memory-bandwidth-the-quiet-ceiling`",
        "`[data-testid=\"document-reading-column\"] > .typeset` with computed display `grid`"
       ],
       "must_not_observe": [
        "any `.typeset figure` or empty figure box (count `0`)",
        "a `Sources` heading (no footnotes are stored, count `0`)",
        "a `[data-document-outline]` element (count `0`; the public page shows `1`)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "description": "Nothing operator-only renders inside the measure, at rest or on a text selection",
   "primary": false,
   "given": "storybook_document_screen is built by `pnpm sandbox:capture` and served at http://127.0.0.1:6106",
   "when": "the spec opens the `Document` story at 1440x1000, counts the interactive elements inside .typeset, and drag-selects one sentence under `Long-form evidence` with the real mouse",
   "then": "the .typeset census is 5 heading anchors, 5 figure-enlarge buttons and 1 body link, as on /d/share-e2e-figures, and no switch, badge, `Share publicly` text or `Ask about this` control appears anywhere",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/document-screen-states.spec.ts",
   "test_function": "DESIGN11-001 nothing operator-only inside the measure",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 nothing operator-only inside the measure\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "ShareControl stays mounted in the band (a switch bound to the no-op toggleDocumentShare)",
      "AskAboutThis stays mounted and floats a button over the selected sentence inside the measure",
      "an operator-only badge, control or tint is added inside `.typeset`"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_document_screen",
      "action": {
       "actor": "user",
       "steps": [
        "`cd packages/web && pnpm sandbox:capture`, then `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static`",
        "open the `Screens/Document` / `Document` story at 1440x1000",
        "count `.typeset a[href], .typeset button` by kind",
        "drag the mouse across one sentence of the paragraph under `Long-form evidence`",
        "count `[role=\"switch\"]`, text `Share publicly`, buttons named `Ask about this` and `.typeset [data-slot=\"badge\"]`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`11` interactive elements inside `.typeset`: `5` `a[aria-label=\"Link to this section\"]`, `5` `button[popovertarget]` and `1` body link, the census /d/share-e2e-figures carries (measured 2026-09-18)",
        "`0` `[role=\"switch\"]` and `0` elements with text `Share publicly`",
        "after the drag-selection, `0` buttons named `Ask about this` anywhere in the frame",
        "`0` `[data-slot=\"badge\"]` inside `.typeset`"
       ],
       "must_not_observe": [
        "a share switch or `Anyone with the link can read this.` text",
        "an `Ask about this` control over the selection (the incumbent `Text Selected` story shows `1`)",
        "an interactive count other than `11`",
        "an empty `.typeset` (count `0`)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "description": "The device-unreachable state renders DeviceUnreachableBanner alone: asleep with Retry, unauthorized with a sign-in link and no Retry, never a column or the not-found copy",
   "primary": false,
   "given": "storybook_document_screen is built by `pnpm sandbox:capture` and served at http://127.0.0.1:6106",
   "when": "the spec opens the `Device Asleep` story, then the `Device Unauthorized` story, at 1440x1000",
   "then": "asleep shows the banner in state asleep with one Retry; unauthorized shows the banner in state unauthorized with a `Sign in again` link to /sign-in and no Retry; neither shows a title, band, column or the not-found copy",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/document-screen-states.spec.ts",
   "test_function": "DESIGN11-001 device-unreachable states in the Storybook build",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 device-unreachable states in the Storybook build\"",
   "test_tier": "e2e",
   "verification_service": "real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium (1440x1000) on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, with the app's globals.css and dark operator theme",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the device-unreachable branch falls through to not-found, so a disconnected device reads as a missing document",
      "a no-op Retry is offered on the unauthorized state, where only signing in again can help",
      "DocumentScreen hardcodes its own device copy instead of composing DeviceUnreachableBanner (static copy drift)"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_document_screen",
      "action": {
       "actor": "user",
       "steps": [
        "`cd packages/web && pnpm sandbox:capture`, then `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static`",
        "open the `Screens/Document` / `Device Asleep` story at 1440x1000",
        "read the banner, its controls, and any `.typeset`, `.reading-title` or `[data-provenance-band]`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`[data-testid=\"device-unreachable-banner\"][data-state=\"asleep\"]` count `1` with text `your holocron is asleep` and `Everything here needs the device. Nothing has been lost.`",
        "`[data-testid=\"device-retry\"]` count `1` labelled `Retry`"
       ],
       "must_not_observe": [
        "`.typeset`, `.reading-title` or `[data-provenance-band]` (count `0`)",
        "the not-found copy `No document with that id`",
        "an empty reading column"
       ]
      }
     },
     {
      "start_ref": "storybook_document_screen",
      "action": {
       "actor": "user",
       "steps": [
        "open the `Screens/Document` / `Device Unauthorized` story at 1440x1000",
        "read the banner and its single action"
       ]
      },
      "end_state": {
       "must_observe": [
        "`[data-testid=\"device-unreachable-banner\"][data-state=\"unauthorized\"]` count `1` with text `your holocron is asking you to sign in again`",
        "`[data-testid=\"device-sign-in\"]` count `1`, an `a` with text `Sign in again` and href `/sign-in`"
       ],
       "must_not_observe": [
        "`[data-testid=\"device-retry\"]` (count `0`: a Retry cannot fix refused credentials)",
        "`.typeset` or `.reading-title` (count `0`)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "On a document id no row carries, `[data-testid=\"empty-state-not-found\"]` counts 1 and `This document could not be found.` counts 0.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 not-found state inside the shell\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "In the `Document` story, `[data-testid=\"document-reading-column\"] > .typeset` resolves exactly once, its computed display is `grid`, and the second body paragraph is 672px wide.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 document state composition in the Storybook build\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "In the `Document Long` story, `.typeset figure` counts 0, a `Sources` heading counts 0, `[data-document-outline]` counts 0, and `.typeset h2[id]` counts 4.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 document state composition in the Storybook build\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "After a real mouse drag-selection inside the `Document` story's `.typeset`, buttons named `Ask about this` count 0 and `[role=\"switch\"]` counts 0.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 nothing operator-only inside the measure\"",
   "maps_to_ac": "AC-3",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "In the `Device Unauthorized` story, `[data-testid=\"device-retry\"]` counts 0 and `[data-testid=\"device-sign-in\"]` is an anchor whose href is `/sign-in`.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium --grep \"DESIGN11-001 device-unreachable states in the Storybook build\"",
   "maps_to_ac": "AC-4",
   "test_type": "e2e"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "DESIGN11-001",
  "commit_sha": "58682e67edc87b31123757fd756ec79fd9f261cb",
  "done": "DocumentScreen (packages/web/components/screens/DocumentScreen.tsx) is recomposed exactly like PublicReaderScreen — full-width .reading-column root with data-testid document-reading-column, title and ProvenanceHeader in .reading-measure-pad, DocumentBody as the direct grid child — behind a discriminated union on state (document | not-found | device-unreachable), with ShareControl and AskAboutThis unmounted (DocumentScreen.tsx:67-70 is the not-found branch), EmptyState gaining the not-found variant (packages/web/components/molecules/EmptyState.tsx:25, :81-82, frame library-dc/09 copy verbatim) whose real /library link DocumentScreen composes through the children slot, DeviceUnreachableBanner's library variant rendered alone for asleep/unauthorized, page.tsx keeping the getDocument stub on the new prop contract, tokens.css receiving only the stale-comment fix, five Screens/Document stories replacing the old four, and the new 4-test spec packages/web/e2e/sprint-11/document-screen-states.spec.ts proven RED then GREEN on real services (AC-1 on the held default world over the private 55411 cluster with a real /sign-in session in real D1, AC-2/3/4 on the real Storybook production build served at 127.0.0.1:6106; full lane 4 passed, sprint-08 regression 0 fail, surface check exit 0, typecheck/biome/boundaries/public-tree green), all evidence committed under .tmp/DESIGN11-001.",
  "deviations": [
    "page.tsx's stub return shape was widened to the new document-state fields (title, publishedAtLabel, category: string | null added; shared/shareUrl/deviceStatus dropped with ShareControl) while still returning null, as the minimal reading of 'prop contract only; the stub stays' (packages/web/app/(app)/library/[documentId]/page.tsx:5-17).",
    "The task's 'rendered by a sibling branch' was ambiguous, so the Back to the Library link is composed by DocumentScreen through EmptyState's children slot (DocumentScreen.tsx:70-77), leaving EmptyState route-agnostic and the actionLabel && onAction gate untouched; the anchor renders inside [data-testid=\"empty-state-not-found\"], below the header.",
    "Story publishedAt/publishedAtLabel are authored as 2026-03-12T12:00:00.000Z / 12 March 2026 because the seed derives document dates from a computed epoch (packages/platform/src/db/seed-e2e.ts:1705) and no assertion pins document 12's date."
  ],
  "concerns": [
    "The Document and Document Long stories embed document 12's body and the fixture's lines 1-24 verbatim (DocumentScreen.stories.tsx), so any drift in seed-e2e.ts or e2e-long-form-edge-inference-cost-curves.md silently breaks AC-2/AC-3 until the story markdown is updated in lockstep.",
    "The Storybook iframe's first paint can exceed Playwright's default 5s expect timeout, so the spec passes an explicit 30s timeout on the first assertion after each story open — later sprint-11 spec authors (DESIGN11-002, DESIGN11-003) should keep that pattern.",
    "styles/tokens.css:449-452 carries 4 pre-existing biome noImportantStyles warnings (proven byte-identical on HEAD), so the in-scope lint exits 0 today but any future lane that treats warnings as errors will trip on code this task did not touch."
  ],
  "findings": [
    "The sprint-08 render-contract lane's exactly-2-importers check is a raw string grep over components/ AND app/ (packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs:178-191), so any COMMENT containing the string device-status-copy fails gate step 51 — my own DocumentScreen doc comment did until I reworded it to 'the device-copy module'.",
    "playwright.config.ts has no sprint-11 gating: E2E_READING_GATED exists only in task docs and the testIgnore list (packages/web/playwright.config.ts:56-86) excludes sprints 04/08/09/10 only, so the new fail-closed spec is collected by every default `playwright test` run from this merge until DESIGN11-002 lands.",
    "The e2e-web harness treats closed stdin as a clean stop ('holding — close stdin for a clean stop (exit 0)'), so a held world must be launched with an open pipe such as `sleep 100000 | pnpm e2e:web --no-playwright --hold` and stopped by process-group SIGINT (observed exit 130).",
    "Wave-A siblings serialize on one slot: the harness takes an exclusive Postgres advisory lock (key 736251480912) on holocron_nonprod AND pins worker port 8788, and this task's boots failed twice (exit 4 lock-held, exit 2 port-held by DESIGN11-003's worktree) before winning — LIB11-003/004/005 should expect to queue rather than retry-loop aggressively.",
    "AC-1 passes at HTTP 200 today because the stub page returns 200 for the not-found render; gate step 45's `404 1` expectation belongs to LIB11-003's not-found.tsx, and the spec deliberately asserts no status code so it holds before and after that change.",
    "`cd packages/web && pnpm biome check <files>` — the task's literal lint form — fails with 'could not determine executable to run' in this checkout; `pnpm exec biome check` or ../../node_modules/.bin/biome resolves."
  ],
  "scope_impact": [
    {"target": "DESIGN11-002", "found": "document-screen-states.spec.ts now exists and throws fail-closed without E2E_STORYBOOK_URL, but playwright.config.ts still collects it in every default run (no E2E_READING_GATED testIgnore entry)", "change": "Land the E2E_READING_GATED testIgnore wiring for the sprint-11 lanes promptly, and note the gated runtimes need E2E_STORYBOOK_URL (plus the served sandbox:capture build) in addition to E2E_BASE_URL/E2E_ORIGIN_URL"}
  ],
  "feedback": [
    "'the not-found action is a real link (href /library), rendered by a sibling branch' does not say where the link lives — next time write 'composed through EmptyState's children slot by the screen', which is what landed.",
    "The orchestrator's lint command `cd packages/web && pnpm biome check <files>` does not resolve the biome binary in this checkout; write `pnpm exec biome check <files>` instead.",
    "The fixture calls the Document story's props 'copied from the seed' but the seed computes dates from an epoch, so nothing pins publishedAt/publishedAtLabel — name the expected values explicitly or state they are free.",
    "TDD_MODE said 'skipped' / RED_GREEN_REQUIRED 'no' while the run rules still demanded per-AC RED capture; harmless here, but stating the evidence requirement once (or in the field) would remove the contradiction."
  ]
}
```
