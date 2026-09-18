# LIB11-006 — A heading anchor clicked in the operator's reading column also writes the section's absolute link to the clipboard and confirms 'Link copied', without adding client JS to DocumentBody or the public tree

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: B
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: INFRA · PRIORITY: P1
> Status: ✅ Completed

Commit: 7d9a2b5cdc3dc098dbbaad309b1ef7cf344f5d1c
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

A plain onClick on the document-state root (no useCallback, REACT-RULES) acts when the target is inside `.typeset a[aria-label="Link to this section"]`; it writes `new URL(anchor.getAttribute('href'), location.href).href` with navigator.clipboard.writeText and raises `toast.add({ title: 'Link copied' })`. Opening /library/<id>#<slug> fresh must land with the heading in view inside AppShell's nested overflow pane. RED: today the clipboard is untouched and the page has no .typeset. Proof: gate step 38 by hand and flow 2's clipboard record (step 42), read with clipboard-read granted as a real browser permission and reopened in a fresh page of the same signed-in context.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST act only on clicks inside `.typeset a[aria-label="Link to this section"]`, writing `new URL(anchor.getAttribute('href'), location.href).href`, and raise `Link copied` only after the write resolves.
- NEVER: NEVER call preventDefault, and never edit DocumentBody, HeadingAnchor or anything under app/(public).
- STRICTLY: STRICTLY one plain onClick on the document-state .reading-column root (no useCallback, per REACT-RULES) and the existing toast manager from components/ui/toast.

## SPECIFICATION

**Objective:** Give the operator's heading anchors a copy-link: one delegated click listener on the operator reading column writes the section's absolute URL to the clipboard and confirms `Link copied`, while the shared renderer and the public page stay zero-JS.

**Success state:** The four ACs pass on the built Storybook and the held public page; gate step 38 shows `Link copied` by hand; flow 2 (LIB11-005) later reads the clipboard record of gate step 42; DocumentBody.tsx and HeadingAnchor.tsx are unchanged.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **storybook_copy_anchor_story** (cli): The CopyAnchor story: the real DocumentScreen document state wrapped in the app's real <Toaster> (components/ui/toast), built by the real Storybook build and served statically
  - `cd packages/web && pnpm sandbox:capture` exits 0 and writes storybook-static/index.json with an entry named `Copy Anchor`
  - `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec reads the story id from http://127.0.0.1:6106/index.json, never a hard-coded id
  - the story markdown is document 18's first four sections copied verbatim from packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md lines 1-24, so its headings are `Why inference cost curves decide where models run`, `The anatomy of a throughput curve`, `Latency under batch load`, `Memory bandwidth: the quiet ceiling`
- **clipboard_context** (ui_flow): A chromium context with clipboard-read and clipboard-write granted for the page's origin, and the clipboard pre-seeded with a sentinel
  - `context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })` before navigation
  - after load, `navigator.clipboard.writeText('lib11-006-sentinel')` through page.evaluate: a real clipboard write that is the start signature
- **public_reader_held** (cli): The gate's held default world (gate steps 1-4) serving /d/share-e2e-long cookie-less on 127.0.0.1:8788
  - `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `(documents=19 document_assets=6)`
  - /d/share-e2e-long renders 14 h2 ids including `latency-under-batch-load`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — a heading anchor in the operator column copies the section's absolute URL and confirms Link copied

**GIVEN** storybook_copy_anchor_story is served and clipboard_context holds the sentinel  
**WHEN** the `#` beside `Latency under batch load` is clicked  
**THEN** the clipboard holds the section's absolute URL, the hash moves to the section, and one `Link copied` toast renders outside the measure

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts` |
| Test function | `LIB11-006 AC-1 a heading anchor in the operator column copies the section's absolute URL and confirms Link copied` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant
- **negative control** — would fail if:
  - the anchor is static decoration with no clipboard write bound (the clipboard still holds the sentinel)
  - the listener calls preventDefault, so the hash never changes and native :target scrolling breaks
  - the toast is missing, or renders inside the .typeset measure
  - the listener is bound to every link, so a body link or paragraph click also copies
  - the copy logic was put into DocumentBody or HeadingAnchor, so the public tree gains client JS
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_copy_anchor_story` · actor: user
  - step: open the CopyAnchor story iframe in clipboard_context and seed the sentinel
  - step: hover `Latency under batch load` and click its `a[aria-label="Link to this section"]`
  - must_observe: clipboard equals `new URL('#latency-under-batch-load', location.href).href` for the story's own iframe URL
  - must_observe: location.hash `#latency-under-batch-load`
  - must_observe: `1` `[data-slot="toast"]` reading `Link copied`, not a descendant of `.typeset`
  - must_not_observe: the sentinel `lib11-006-sentinel` still in the clipboard
  - must_not_observe: no toast after the click
  - must_not_observe: an unchanged empty location.hash

</details>

### AC-2 — each heading anchor copies its own DocumentBody slug

**GIVEN** storybook_copy_anchor_story is served and the sentinel is re-seeded  
**WHEN** the `#` beside `Memory bandwidth: the quiet ceiling` is clicked  
**THEN** the clipboard's fragment equals that h2's rendered id `memory-bandwidth-the-quiet-ceiling`

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts` |
| Test function | `LIB11-006 AC-2 each heading anchor copies its own DocumentBody slug` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant
- **negative control** — would fail if:
  - the anchor is static decoration with no clipboard write bound (the clipboard still holds the sentinel)
  - the copied slug is built by a second slug function or hard-coded, so it differs from the h2 id DocumentBody rendered
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_copy_anchor_story` · actor: user
  - step: seed the sentinel
  - step: click the anchor of `Memory bandwidth: the quiet ceiling`
  - step: read the clipboard and the id of `page.locator('.typeset h2').nth(3)`
  - must_observe: clipboard ends `#memory-bandwidth-the-quiet-ceiling`
  - must_observe: the fragment equals the rendered h2 id `memory-bandwidth-the-quiet-ceiling`
  - must_observe: the clipboard differs from AC-1's `#latency-under-batch-load` value
  - must_not_observe: the sentinel `lib11-006-sentinel`
  - must_not_observe: a constant URL regardless of the heading clicked
  - must_not_observe: a fragment containing `:` or a space
  - must_not_observe: an empty clipboard

</details>

### AC-3 — clicks that are not a heading anchor copy nothing

**GIVEN** storybook_copy_anchor_story is served and the sentinel is re-seeded  
**WHEN** a paragraph and a heading's text (not its anchor) are clicked  
**THEN** the clipboard still holds the sentinel and no toast appears

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts` |
| Test function | `LIB11-006 AC-3 clicks that are not a heading anchor copy nothing` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant
- **negative control** — would fail if:
  - the anchor check is removed, so any click inside the column (a paragraph, a heading's text) overwrites the clipboard
  - a success toast is raised without a successful write
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_copy_anchor_story` · actor: user
  - step: seed the sentinel
  - step: click the first paragraph's text
  - step: click the heading text `The anatomy of a throughput curve` (not its anchor)
  - must_observe: clipboard still reads `lib11-006-sentinel`
  - must_observe: `0` `[data-slot="toast"]` elements reading `Link copied`
  - must_observe: location.hash still `""`
  - must_not_observe: a URL in the clipboard after a non-anchor click
  - must_not_observe: a `Link copied` toast
  - must_not_observe: an empty clipboard

</details>

### AC-4 — the public page's heading anchor still navigates but copies nothing

**GIVEN** public_reader_held serves /d/share-e2e-long and the sentinel is seeded on its origin  
**WHEN** its `#` beside `Latency under batch load` is clicked  
**THEN** the hash moves to the section and the clipboard still holds the sentinel: the public tree gained no listener

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts` |
| Test function | `LIB11-006 AC-4 the public page's heading anchor still navigates but copies nothing` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant |
| Surface policy | `.spec/e2e-policy/surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant
- **negative control** — would fail if:
  - the operator-only boundary is removed: the copy logic lives in the shared DocumentBody or HeadingAnchor, so the public page also writes the clipboard
  - the public anchor's native navigation is broken by a preventDefault
- **evidence**: stdout (capture required: True)
- **case 1** — start `public_reader_held` · actor: user
  - step: open /d/share-e2e-long cookie-less in clipboard_context (origin http://127.0.0.1:8788) and seed the sentinel
  - step: click the `.typeset` anchor of `Latency under batch load`
  - must_observe: page.url() ends `/d/share-e2e-long#latency-under-batch-load`
  - must_observe: clipboard still reads `lib11-006-sentinel`
  - must_observe: `0` elements reading `Link copied` on the page
  - must_not_observe: a /library URL in the clipboard
  - must_not_observe: no hash change (a broken native anchor)

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The listener never calls preventDefault: after the copy click, location.hash equals the anchor's href. | AC-1 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-1"` |
| TC-2 | The copied fragment is read from the clicked anchor's href, which DocumentBody built with slugifyHeadingText. | AC-2 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-2"` |
| TC-3 | Only `.typeset a[aria-label="Link to this section"]` targets copy; other clicks leave the clipboard and the toast region untouched. | AC-3 | `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-3"` |
| TC-4 | The public surface policy governs lib11-006-copy-anchor.spec.ts (exit 0): relative page.goto('/d/share-e2e-long'), a .typeset product target, and no page.route, addInitScript or cookie injection. | AC-4 | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md` :steps 38 and 42 — the hand step and the flow record this listener feeds
- `packages/web/components/screens/DocumentScreen.tsx` :whole file (after DESIGN11-001) — the document-state .reading-column root that gets the onClick
- `packages/web/components/screens/DocumentScreen.stories.tsx` :whole file (after DESIGN11-001) — the Document story args the CopyAnchor story reuses
- `packages/web/components/molecules/HeadingAnchor.tsx` :15-75 — the zero-JS anchor (aria-label `Link to this section`) that must stay unchanged
- `packages/web/components/screens/LibraryScreen.tsx` :85-95 — the existing `toast.add({ title: 'Link copied' })` pattern
- `packages/web/components/ui/toast.tsx` :1-20, 130-150 — the toast manager and the Toaster the story wraps
- `packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs` :1-40 — the sandbox:capture precedent for proving components on the real Storybook build

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/components/screens/DocumentScreen.tsx (MODIFY — one onClick on the document-state .reading-column root)`
- `.tmp/LIB11-006/** (NEW)`
- `packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts (NEW)`
- `packages/web/components/screens/DocumentScreen.stories.tsx (MODIFY)`

**WRITE-PROHIBITED:**

- packages/web/components/organisms/DocumentBody.tsx
- packages/web/components/molecules/HeadingAnchor.tsx
- packages/web/app/(public)/**

**SUPERSEDES:** `packages/web/components/screens/DocumentScreen.stories.tsx`

## CAPABILITY CHAIN

- touches: CAP-EDGE-01
- provides:
  - the clipboard holds http://<host>/library/<id>#<slug> after a heading-anchor click
- consumes:
  - DESIGN11-001's document-state root
  - toast.add (components/ui/toast)

**Boundary contracts:**

- event delegation on the operator reading-column root only; DocumentBody and HeadingAnchor stay unchanged and zero-JS (HeadingAnchor.tsx:15-24)
- never preventDefault: native hash navigation, :target and scroll-mt stay the scroll mechanism
- a rejected clipboard write raises no success toast; the toast renders outside the measure
- slugs come only from DocumentBody's slugifyHeadingText, so the copied slug equals the public slug by construction
- ADDED: the wave-B proof surface is the real DocumentScreen built by the real Storybook build and driven in real chromium, because /library/[documentId] renders the stub until LIB11-003 (wave C); the end-to-end proof on the real Worker is flow 2's clipboard record (LIB11-005, gate step 42) and gate step 38 by hand
- ADDED: the CopyAnchor story wraps the document state in the app's real <Toaster> and carries document 18's heading text verbatim; the stories DESIGN11-001 wrote are not changed
- ADDED: the toast is raised in writeText's fulfilment handler; the rejected-write branch is confirmed by the reviewer reading the code, because no lane can force a real clipboard rejection without stubbing the browser API

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md (step 38)
- .spec/prds/web-client/05-uc-lib.md (UC-LIB-03 AC-4)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-LIB-012)

**Interaction notes:**

- HANDLER: onClick={(event) => { const anchor = (event.target as Element).closest('.typeset a[aria-label="Link to this section"]'); if (!anchor) return; navigator.clipboard.writeText(new URL(anchor.getAttribute('href') ?? '', location.href).href).then(() => toast.add({ title: 'Link copied' }), () => {}); }} on the document-state root only. STORY: export const CopyAnchor with the document-state args and decorators: [(Story) => <Toaster><Story /></Toaster>]. SPEC: two chromium contexts (Storybook origin, then 127.0.0.1:8788), each with clipboard permissions for its origin; bring the page to front before readText; locate anchors inside the h2 by its text. RED: add the story and the spec first; AC-1 and AC-2 fail with the sentinel still in the clipboard (evidence under .tmp/LIB11-006/red/); AC-3 and AC-4 pass as guards.

**Pattern:** Delegated client-island listener on a Client Component root plus the Base UI toast manager

**Pattern source:** `packages/web/components/screens/LibraryScreen.tsx:85-95; packages/web/components/molecules/ShareControl.tsx:50-60`

**Anti-pattern:** An onClick inside HeadingAnchor or DocumentBody; preventDefault plus manual scrolling; useCallback wrappers; a new toast component; building the URL from location.pathname + a re-slugified heading.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `red_first`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **Storybook build**: `cd packages/web && pnpm sandbox:capture` — exit 0; storybook-static/index.json lists `Copy Anchor`
- **RED (listener absent)**: `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-1" ; E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep "LIB11-006 AC-2"` — both fail with the clipboard still `lib11-006-sentinel`; output saved under .tmp/LIB11-006/red/
- **GREEN (lane)**: `E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium` — exit 0 and `4 passed`
- **Shared renderer untouched**: `git diff --exit-code <wave-B base> -- packages/web/components/organisms/DocumentBody.tsx packages/web/components/molecules/HeadingAnchor.tsx 'packages/web/app/(public)'` — exit 0
- **Web pre-commit**: `cd packages/web && pnpm biome check && pnpm typecheck && pnpm fallow:boundaries && pnpm verify:public-tree` — exit 0
- **Design render contract (step 51)**: `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs` — `0 fail` (the story edit keeps the device-state copy's two importers)
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: nextjs-planner · implementer: nextjs-implementer · reviewer: nextjs-reviewer
- rationale: A client-island behaviour on the operator screen (event delegation plus the existing toast), kept out of the shared module; the design owner ruled it in (fusion tally row 4).

## EVIDENCE GATES

- requires_tests: True · requires_red_evidence: True · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: DESIGN11-001, DESIGN11-002 · blocks: LIB11-005, EDGE11-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: heading-anchor-copies-section-link

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB11-006",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "storybook_copy_anchor_story": {
   "description": "The CopyAnchor story: the real DocumentScreen document state wrapped in the app's real <Toaster> (components/ui/toast), built by the real Storybook build and served statically",
   "seed_method": "cli",
   "records": [
    "`cd packages/web && pnpm sandbox:capture` exits 0 and writes storybook-static/index.json with an entry named `Copy Anchor`",
    "`python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec reads the story id from http://127.0.0.1:6106/index.json, never a hard-coded id",
    "the story markdown is document 18's first four sections copied verbatim from packages/platform/src/db/fixtures/e2e-long-form-edge-inference-cost-curves.md lines 1-24, so its headings are `Why inference cost curves decide where models run`, `The anatomy of a throughput curve`, `Latency under batch load`, `Memory bandwidth: the quiet ceiling`"
   ]
  },
  "clipboard_context": {
   "description": "A chromium context with clipboard-read and clipboard-write granted for the page's origin, and the clipboard pre-seeded with a sentinel",
   "seed_method": "ui_flow",
   "records": [
    "`context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })` before navigation",
    "after load, `navigator.clipboard.writeText('lib11-006-sentinel')` through page.evaluate: a real clipboard write that is the start signature"
   ]
  },
  "public_reader_held": {
   "description": "The gate's held default world (gate steps 1-4) serving /d/share-e2e-long cookie-less on 127.0.0.1:8788",
   "seed_method": "cli",
   "records": [
    "`E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` prints `(documents=19 document_assets=6)`",
    "/d/share-e2e-long renders 14 h2 ids including `latency-under-batch-load`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN storybook_copy_anchor_story is served and clipboard_context holds the sentinel WHEN the `#` beside `Latency under batch load` is clicked THEN the clipboard holds the section's absolute URL, the hash moves to the section, and one `Link copied` toast renders outside the measure",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts",
   "test_function": "LIB11-006 AC-1 a heading anchor in the operator column copies the section's absolute URL and confirms Link copied",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-1\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the anchor is static decoration with no clipboard write bound (the clipboard still holds the sentinel)",
      "the listener calls preventDefault, so the hash never changes and native :target scrolling breaks",
      "the toast is missing, or renders inside the .typeset measure",
      "the listener is bound to every link, so a body link or paragraph click also copies",
      "the copy logic was put into DocumentBody or HeadingAnchor, so the public tree gains client JS"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_copy_anchor_story",
      "action": {
       "actor": "user",
       "steps": [
        "open the CopyAnchor story iframe in clipboard_context and seed the sentinel",
        "hover `Latency under batch load` and click its `a[aria-label=\"Link to this section\"]`"
       ]
      },
      "end_state": {
       "must_observe": [
        "clipboard equals `new URL('#latency-under-batch-load', location.href).href` for the story's own iframe URL",
        "location.hash `#latency-under-batch-load`",
        "`1` `[data-slot=\"toast\"]` reading `Link copied`, not a descendant of `.typeset`"
       ],
       "must_not_observe": [
        "the sentinel `lib11-006-sentinel` still in the clipboard",
        "no toast after the click",
        "an unchanged empty location.hash"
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
   "description": "GIVEN storybook_copy_anchor_story is served and the sentinel is re-seeded WHEN the `#` beside `Memory bandwidth: the quiet ceiling` is clicked THEN the clipboard's fragment equals that h2's rendered id `memory-bandwidth-the-quiet-ceiling`",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts",
   "test_function": "LIB11-006 AC-2 each heading anchor copies its own DocumentBody slug",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-2\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the anchor is static decoration with no clipboard write bound (the clipboard still holds the sentinel)",
      "the copied slug is built by a second slug function or hard-coded, so it differs from the h2 id DocumentBody rendered"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_copy_anchor_story",
      "action": {
       "actor": "user",
       "steps": [
        "seed the sentinel",
        "click the anchor of `Memory bandwidth: the quiet ceiling`",
        "read the clipboard and the id of `page.locator('.typeset h2').nth(3)`"
       ]
      },
      "end_state": {
       "must_observe": [
        "clipboard ends `#memory-bandwidth-the-quiet-ceiling`",
        "the fragment equals the rendered h2 id `memory-bandwidth-the-quiet-ceiling`",
        "the clipboard differs from AC-1's `#latency-under-batch-load` value"
       ],
       "must_not_observe": [
        "the sentinel `lib11-006-sentinel`",
        "a constant URL regardless of the heading clicked",
        "a fragment containing `:` or a space",
        "an empty clipboard"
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
   "description": "GIVEN storybook_copy_anchor_story is served and the sentinel is re-seeded WHEN a paragraph and a heading's text (not its anchor) are clicked THEN the clipboard still holds the sentinel and no toast appears",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts",
   "test_function": "LIB11-006 AC-3 clicks that are not a heading anchor copy nothing",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-3\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the anchor check is removed, so any click inside the column (a paragraph, a heading's text) overwrites the clipboard",
      "a success toast is raised without a successful write"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_copy_anchor_story",
      "action": {
       "actor": "user",
       "steps": [
        "seed the sentinel",
        "click the first paragraph's text",
        "click the heading text `The anatomy of a throughput curve` (not its anchor)"
       ]
      },
      "end_state": {
       "must_observe": [
        "clipboard still reads `lib11-006-sentinel`",
        "`0` `[data-slot=\"toast\"]` elements reading `Link copied`",
        "location.hash still `\"\"`"
       ],
       "must_not_observe": [
        "a URL in the clipboard after a non-anchor click",
        "a `Link copied` toast",
        "an empty clipboard"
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
   "description": "GIVEN public_reader_held serves /d/share-e2e-long and the sentinel is seeded on its origin WHEN its `#` beside `Latency under batch load` is clicked THEN the hash moves to the section and the clipboard still holds the sentinel: the public tree gained no listener",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts",
   "test_function": "LIB11-006 AC-4 the public page's heading anchor still navigates but copies nothing",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-4\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/surface.json",
   "maps_to_ac": null,
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook build (6106) and the held Worker (8788), real clipboard grant",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the operator-only boundary is removed: the copy logic lives in the shared DocumentBody or HeadingAnchor, so the public page also writes the clipboard",
      "the public anchor's native navigation is broken by a preventDefault"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "public_reader_held",
      "action": {
       "actor": "user",
       "steps": [
        "open /d/share-e2e-long cookie-less in clipboard_context (origin http://127.0.0.1:8788) and seed the sentinel",
        "click the `.typeset` anchor of `Latency under batch load`"
       ]
      },
      "end_state": {
       "must_observe": [
        "page.url() ends `/d/share-e2e-long#latency-under-batch-load`",
        "clipboard still reads `lib11-006-sentinel`",
        "`0` elements reading `Link copied` on the page"
       ],
       "must_not_observe": [
        "a /library URL in the clipboard",
        "no hash change (a broken native anchor)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The listener never calls preventDefault: after the copy click, location.hash equals the anchor's href.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-1\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The copied fragment is read from the clicked anchor's href, which DocumentBody built with slugifyHeadingText.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-2\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "Only `.typeset a[aria-label=\"Link to this section\"]` targets copy; other clicks leave the clipboard and the toast region untouched.",
   "verify": "E2E_READING_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --project=chromium --grep \"LIB11-006 AC-3\"",
   "maps_to_ac": "AC-3",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The public surface policy governs lib11-006-copy-anchor.spec.ts (exit 0): relative page.goto('/d/share-e2e-long'), a .typeset product target, and no page.route, addInitScript or cookie injection.",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts --policy .spec/e2e-policy/surface.json --governed",
   "maps_to_ac": "AC-4",
   "test_type": "integration"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "LIB11-006",
  "commit_sha": "7d9a2b5cdc3dc098dbbaad309b1ef7cf344f5d1c",
  "done": "One delegated onClick on DocumentScreen's document-state .reading-column root (packages/web/components/screens/DocumentScreen.tsx:119-136) copies the clicked heading anchor's absolute URL (new URL(href, location.href)) through the real clipboard API and raises 'Link copied' via the existing toast manager only in the write's fulfilment handler (:131-134), never calling preventDefault; the CopyAnchor story (packages/web/components/screens/DocumentScreen.stories.tsx:139-155) wraps the document state in the real <Toaster>, and the new four-AC chromium lane (packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts) proved RED (AC-1/AC-2 failing with the sentinel still on the clipboard) then GREEN (4 passed) against the real Storybook build on 6106 and the held default world on 8788, with all evidence committed under .tmp/LIB11-006 at 7d9a2b5c on branch kb-run-sprint/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/LIB11-006 (merged to main as 3e1f6a7c).",
  "deviations": [
    "Two biome-ignore comment lines (lint/a11y/noStaticElementInteractions and useKeyWithClickEvents) sit directly above the root div at packages/web/components/screens/DocumentScreen.tsx:117-118 — the task's mandated 'one plain onClick' shape cannot pass the package's biome gate without them, and the task file never mentioned lint suppressions.",
    "CopyAnchor uses args: { ...DocumentLong.args } rather than repeating the args verbatim, so the fixture markdown has exactly one source (packages/web/components/screens/DocumentScreen.stories.tsx:154).",
    "The web biome gate was run as a staged-files check (matching what lefthook actually executes) instead of the task's bare `pnpm biome check`, which cannot exit 0 on this branch for reasons documented below.",
    "Evidence was written to both .tmp/LIB11-006/cycle-1/{red,green}/ (orchestrator rule) and .tmp/LIB11-006/{red,green}/ (the task file's literal protocol paths) because the two conventions conflict."
  ],
  "concerns": [
    "The two biome-ignore comments must stay on the lines immediately above the `<div` (packages/web/components/screens/DocumentScreen.tsx:117-118); reformatting, moving, or deleting them fails web pre-commit with noStaticElementInteractions and useKeyWithClickEvents.",
    "AC-1/AC-2 assert the toast right after the click and the Toaster mounts with no timeout prop (packages/web/app/(app)/layout.tsx:98), so Base UI's ~5s default auto-dismiss is the observation window — fine at the observed 1.3s, but the lane's retries: 0 policy makes any slow-hardware read a fatal flake.",
    "CopyAnchor spreading DocumentLong.args means any future edit to DocumentLong's args silently changes the copy story's body; pin explicit args in the story if the two must ever diverge.",
    "A rejected clipboard write is silent by contract — the empty rejection handler (packages/web/components/screens/DocumentScreen.tsx:133) means a permission-denied browser shows hash movement with no confirmation; the reviewer accepted this per the task's boundary contract, but it is a real UX dead end on browsers that refuse clipboard-write."
  ],
  "findings": [
    "A whole-package `cd packages/web && pnpm biome check` fails on pre-existing debt in files this task never touched — components/ui/ai-elements/prompt-input.tsx (noImgElement/noExplicitAny), components/ui/sidebar.tsx:85 (noDocumentCookie), styles/tokens.css:449-452 (noImportantStyles), e2e/sprint-04/og-card-variants.spec.ts:346+412, and format errors in e2e/sprint-06 — the real gate is lefthook's staged-files form.",
    "Root `bun run lint` also exits 1 on this branch from pre-existing packages/mobile debt; root biome.json excludes packages/web, so no web task can be the cause.",
    "Stopping the held world by process-group SIGINT makes the harness log 'exit 1 — owned service vinext-worker died while holding' even though the stop succeeds (locks cleaned, ports freed) — downstream LIB11-003/004/005 sessions should not read that line as a failed teardown.",
    "Keyboard Enter on a focused anchor dispatches a real click event that bubbles to the delegated listener, which is why the copy works for keyboard users with no key handler on the column — the honest justification for suppressing useKeyWithClickEvents rather than adding an onKeyDown.",
    "`pnpm exec biome check` in worktrees intermittently appends an npm 'could not determine executable to run' error to otherwise valid output; the deterministic form is the workspace binary invoked directly (../../node_modules/.bin/biome from packages/web)."
  ],
  "scope_impact": [
    {
      "target": "ROADMAP",
      "found": "The sprint task template's 'Web pre-commit' verify line (`cd packages/web && pnpm biome check && ...`) names a command that exits 1 on untouched trees because of pre-existing whole-package biome debt, and the task files' RED/GREEN paths (.tmp/LIB11-006/red/) conflict with the orchestrator's cycle convention (.tmp/LIB11-006/cycle-1/red/).",
      "change": "Write future web INFRA verify lines as the staged-files biome form (`../../node_modules/.bin/biome check <staged files>` from packages/web, or the lefthook-equivalent invocation) and standardize task-file evidence paths on the cycle-N directory layout."
    }
  ],
  "feedback": [
    "Every AC verify command in the task file ran verbatim and matched observed behavior — the only wrong command was the bare `pnpm biome check` pre-commit line discussed in scope_impact.",
    "The interaction-notes handler sketch used single quotes and JS-style code; translating it to the repo's double-quote biome style changed the literal text, so future task sketches should either match repo style or say 'style to biome'.",
    "The task correctly predicted that AC-3/AC-4 pass as guards in RED and that a real clipboard rejection cannot be forced without stubbing the browser API — that prediction held exactly and is worth repeating in future listener tasks."
  ]
}
```
