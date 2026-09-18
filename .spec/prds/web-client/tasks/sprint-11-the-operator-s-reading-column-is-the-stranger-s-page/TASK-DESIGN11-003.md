# DESIGN11-003 — Library rows open their document: the row title links to /library/[documentId]

> Sprint: [`sprint-11-the-operator-s-reading-column-is-the-stranger-s-page`](./SPRINT.md) · Sequence: 11 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 2 · TYPE: DESIGN · PRIORITY: P1
> Status: ✅ Completed

Commit: 73e9a5edd99461b8242458015c739d2b40244837
> PROPOSED-BY: frontend-designer · TDD_MODE: skipped · RED_GREEN_REQUIRED: no
> Validated: flow-closure exit 0 (2026-09-18) · validate_scenario zero violations · projection invariant PASS · rubric 115/115

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer

## BACKGROUND

Wrap the Library row title (LibraryRow.tsx:82-83) in a next/link to /library/<documentId>, keeping span.line-clamp-1 inside it, the same type treatment and an inset --ring focus outline; nothing else in the row changes. Proof: this task's own 4-test spec, gate steps 26, 36 and 50, both flows (rows 8 and 2) and first contact.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: The title link wraps the existing `span.line-clamp-1` with href `/library/${documentId}`; the row's data-testid, data-document-id, kind badge and More actions menu are unchanged
- MUST: A visible keyboard focus indicator is drawn inside the link's own box (inset outline in --ring), because ItemTitle's line-clamp-1 clips anything drawn outside it (item.tsx:132)
- NEVER: Never make the whole row a link or nest the More actions button inside the anchor
- NEVER: Never seed or hold a stack on the shared 127.0.0.1:5432 cluster; the spec runs against a private-cluster held world (gate steps 1-4)
- STRICTLY: Write scope is LibraryRow.tsx's title element, its stories and this task's own spec; LibraryScreen, LibraryRowActions and ui/item.tsx are read, never edited

## SPECIFICATION

**Objective:** Each Library row's title becomes a real link to that row's document, so the operator reaches his reading column from the Library by click, keyboard or new-tab gesture instead of typing a uuid. Nothing else in the row changes.

**Success state:** The spec's 4 tests pass on the held default world (`4 passed`) at this task's own review; gate steps 26, 36 and 50 and both flows' row clicks (rows 8 and 2) resolve to /library/<id>; sprint 07's operator sign-in flow still reads `1 passed`. RED is observable today (titles are plain spans) but not required for a DESIGN task.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **held_default_library** (cli): the sprint's held default world: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on a PRIVATE Postgres 18 cluster, database exactly `holocron_nonprod` on 127.0.0.1:55411 (gate steps 1-4); the seed is unchanged by this sprint; /library lists the default world's first page
  - harness prints `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)` then `services ready — origin http://127.0.0.1:14112` naming `worker http://127.0.0.1:8788`
  - operator `operator@holocron.local` / `holocron-e2e-operator` signs in only through the real /sign-in form (signIn, packages/web/e2e/sprint-10/library-world.ts:504)
  - `/library` renders `19` `[data-testid="library-row"]` rows, each with a `data-document-id`
  - row 2 is document 18 `00000000-0000-4000-8000-b00000000012` and row 8 is document 12 `00000000-0000-4000-8000-b0000000000c`, both titled `Edge Inference Cost Curves` (the locked flows click these rows)
  - `select id, title from documents` via read-only psql returns the same 19 ids and titles

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — Every Library row title is a real link to its own document

**GIVEN** held_default_library is held and the operator has signed in through the real /sign-in form  
**WHEN** he opens /library and the spec reads each row's data-document-id, its title link href and text, and Postgres's id and title  
**THEN** all 19 titles are links whose href is /library/ plus that row's own document id, and each link's text is the row's Postgres title

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/library-row-opens-document.spec.ts` |
| Test function | `DESIGN11-003 every row title links to its own document` |
| Tier | `e2e` |
| Verification service | real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 every row title links to its own document"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql
- **negative control** — would fail if:
  - the title stays the incumbent static span with no link
  - the href is hardcoded to one id or omits the id (`/library/undefined`)
  - the link is an onClick handler with no href
- **evidence**: screenshot (capture required: True)
- **case 1** — start `held_default_library` · actor: user
  - step: sign in through the real /sign-in form
  - step: open `/library` at 1440x1000
  - step: for each `[data-testid="library-row"]`, read `data-document-id`, the `a[href^="/library/"]` href and its `span.line-clamp-1` text
  - step: read `select id, title from documents` with read-only psql
  - must_observe: `19` rows, each holding exactly `1` `a[href^="/library/"]` that wraps its `span.line-clamp-1`
  - must_observe: each href equals `/library/` + that row's `data-document-id`, and the `19` hrefs name the `19` Postgres ids
  - must_observe: each link's text equals that row's Postgres title
  - must_observe: row 8's href is `/library/00000000-0000-4000-8000-b0000000000c`
  - must_not_observe: a row title with no link (fewer than `19` title links)
  - must_not_observe: an href of `/library/undefined` or `#`
  - must_not_observe: `0` rows (an empty Library)

</details>

### AC-2 — Clicking a row title opens that document in the same tab, and a modified click opens it in a new tab

**GIVEN** held_default_library is held and the operator is signed in on /library  
**WHEN** he clicks row 8's title, returns to /library and clicks row 2's title, then clicks row 2's title again with the ControlOrMeta modifier  
**THEN** plain clicks land on each row's own /library/<documentId> in the same tab; the modified click opens document 18 in a second page while the Library stays put

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/library-row-opens-document.spec.ts` |
| Test function | `DESIGN11-003 clicking a row title opens that document` |
| Tier | `e2e` |
| Verification service | real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 clicking a row title opens that document"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql
- **negative control** — would fail if:
  - the click is swallowed by a no-op handler or intercepted by the row's Item
  - the link targets a hardcoded id instead of the clicked row's (static href)
  - the title is a JS router.push handler with no real href, so the new-tab gesture is lost (removed native behaviour)
- **evidence**: screenshot (capture required: True)
- **case 1** — start `held_default_library` · actor: user
  - step: sign in through the real /sign-in form and open `/library`
  - step: click the title of row 8 and wait for the URL
  - step: go back to `/library` and click the title of row 2
  - must_observe: URL `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c` after clicking row 8
  - must_observe: URL `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012` after clicking row 2
  - must_observe: `1` page in the browser context after each click (same-tab navigation)
  - must_not_observe: the URL still `http://127.0.0.1:8788/library` after a click (a no-op)
  - must_not_observe: a second page opened by a plain click
- **case 2** — start `held_default_library` · actor: user
  - step: sign in through the real /sign-in form and open `/library`
  - step: click row 2's title with modifier `ControlOrMeta` and wait for the context's new page
  - must_observe: a second page in the context at `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012`
  - must_observe: the first page still at `http://127.0.0.1:8788/library` with `19` `[data-testid="library-row"]`
  - must_not_observe: only `1` page after the modified click (no new tab)
  - must_not_observe: the Library page navigated away from `/library`

</details>

### AC-3 — The keyboard reaches a row title link, shows a visible focus ring inside the link box, and Enter opens the document

**GIVEN** held_default_library is held and the operator is signed in on /library  
**WHEN** he presses Tab repeatedly until the row-8 title link is focused, and then presses Enter  
**THEN** the focused link draws a solid --ring outline inset within its own box (not clipped by the title's line-clamp), and Enter opens document 12

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/library-row-opens-document.spec.ts` |
| Test function | `DESIGN11-003 keyboard reaches the title link with a visible focus ring` |
| Tier | `e2e` |
| Verification service | real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 keyboard reaches the title link with a visible focus ring"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql
- **negative control** — would fail if:
  - the link carries outline-none with no replacement, so the focus indicator is removed
  - a box-shadow ring outside the link box is clipped to nothing by ItemTitle's line-clamp-1 overflow (a static clip)
  - Enter is a no-op on the focused title
- **evidence**: screenshot (capture required: True)
- **case 1** — start `held_default_library` · actor: user
  - step: sign in through the real /sign-in form and open `/library`
  - step: press Tab until `document.activeElement` is the `a` whose href is `/library/00000000-0000-4000-8000-b0000000000c` (at most `80` presses)
  - step: read the focused link's computed outline-style, outline-color and outline-offset; take a screenshot
  - step: press Enter
  - must_observe: `document.activeElement` is the `a` with href `/library/00000000-0000-4000-8000-b0000000000c` within `80` Tab presses
  - must_observe: its computed outline-style `solid`, outline-color `rgb(245, 166, 35)` (the dark `--ring`) and a negative outline-offset
  - must_observe: after Enter, URL `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c`
  - must_not_observe: computed outline-style `none` on the focused title link (no visible focus)
  - must_not_observe: the title link never focused after `80` Tab presses

</details>

### AC-4 — The row contract other specs read is unchanged: testid, document ids, the title span, the kind badge and the More actions menu

**GIVEN** held_default_library is held and the operator is signed in on /library  
**WHEN** the spec reads every row's data-testid, data-document-id, span.line-clamp-1 text, kind badge and More actions button, and checks nothing interactive nests inside the title link  
**THEN** the 19 rows keep every selector sprint-07/09/10 read, with the title text in span.line-clamp-1 and the More actions button outside the anchor

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-11/library-row-opens-document.spec.ts` |
| Test function | `DESIGN11-003 the row contract other specs read is unchanged` |
| Tier | `e2e` |
| Verification service | real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 the row contract other specs read is unchanged"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql
- **negative control** — would fail if:
  - the link replaces `span.line-clamp-1`, so sprint-09's title reader (hybrid-fragment.spec.ts:472, :682) finds nothing (removed selector)
  - the whole row becomes a link, nesting the More actions button inside an anchor (a static markup regression)
  - `data-testid` or `data-document-id` is dropped from the row
- **evidence**: screenshot (capture required: True)
- **case 1** — start `held_default_library` · actor: user
  - step: sign in through the real /sign-in form and open `/library`
  - step: read each row's `data-testid`, `data-document-id`, `span.line-clamp-1` innerText, `span[class*='group/badge']` count and `button[aria-label="More actions"]` count
  - step: count interactive elements inside each title link
  - step: read `select id, title from documents` with read-only psql
  - must_observe: `19` `[data-testid="library-row"]` with `19` distinct `data-document-id` values equal to the Postgres ids
  - must_observe: each row's `span.line-clamp-1` innerText equal to its Postgres title; rows 2 and 8 both read `Edge Inference Cost Curves`
  - must_observe: each row still holds `1` kind badge and `1` `button[aria-label="More actions"]`, outside the title link
  - must_observe: `0` buttons or links nested inside any title link
  - must_not_observe: `0` rows
  - must_not_observe: fewer than `19` `span.line-clamp-1` title spans
  - must_not_observe: a More actions button inside an anchor

</details>

## TEST CRITERIA

| ID | Criterion | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | For every row, the anchor's href equals `/library/` + data-document-id, and the 19 hrefs equal the set of 19 Postgres document ids. | AC-1 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 every row title links to its own document"` |
| TC-2 | Clicking row 8's title yields page.url() `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c` and clicking row 2's yields `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012`, with 1 page in the context. | AC-2 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 clicking a row title opens that document"` |
| TC-3 | The Tab-focused row-8 title link has computed outline-style `solid`, outline-color `rgb(245, 166, 35)` and a negative outline-offset. | AC-3 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 keyboard reaches the title link with a visible focus ring"` |
| TC-4 | A ControlOrMeta click on row 2's title emits a context `page` event whose URL is `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012`, while the first page's URL stays `http://127.0.0.1:8788/library`. | AC-2 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 clicking a row title opens that document"` |
| TC-5 | Every row's `button[aria-label="More actions"]` has no `a` ancestor inside the row, and every `span.line-clamp-1` innerText equals its Postgres title. | AC-4 | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep "DESIGN11-003 the row contract other specs read is unchanged"` |

## READING LIST (canonical pattern first)

- `packages/web/components/organisms/LibraryRow.tsx` :44-142 — [PRIMARY PATTERN] the title at :82-83 inside ItemTitle; the badge, the snippet and LibraryRowActions stay as they are
- `packages/web/components/ui/item.tsx` :127-137 — ItemTitle is `line-clamp-1 flex w-fit` with overflow hidden: why the focus indicator must be an inset outline
- `packages/web/e2e/sprint-09/hybrid-fragment.spec.ts` :465-490, 665-690 — the row selectors another sprint reads (span.line-clamp-1, span[class*='group/badge'], p.line-clamp-2)
- `packages/web/components/screens/LibraryScreen.tsx` :140-170 — LibraryScreen passes documentId={doc.id} to every row
- `packages/web/e2e/sprint-10/library-world.ts` :154-190, 500-520 — signIn through the real form and read-only psqlRows, imported by the spec rather than copied

## GUARDRAILS

**WRITE-ALLOWED:**

- `packages/web/components/organisms/LibraryRow.tsx (MODIFY — title only)`
- `packages/web/components/organisms/LibraryRow.stories.tsx (MODIFY)`
- `packages/web/e2e/sprint-11/library-row-opens-document.spec.ts (NEW)`
- `.tmp/DESIGN11-003/** (NEW)`

**WRITE-PROHIBITED:**

- packages/web/components/screens/LibraryScreen.tsx
- packages/web/components/library/**
- packages/web/app/**
- packages/web/components/molecules/LibraryRowActions.tsx
- packages/web/components/ui/item.tsx
- .spec/e2e-policy/**
- packages/web/playwright.config.ts

**SUPERSEDES:** `packages/web/components/organisms/LibraryRow.stories.tsx`

## CAPABILITY CHAIN

- touches: CAP-EDGE-01
- provides:
  - row title → next/link to /library/<documentId>
- consumes:
  - LibraryRow documentId prop

**Boundary contracts:**

- data-testid=library-row, data-document-id and row text unchanged (sprint-07/09/10 oracles)
- the link wraps the existing `span.line-clamp-1`, never replaces it (sprint-09 hybrid-fragment.spec.ts:472 and :682 read the title through it)
- only the title is a link: the kind badge and the More actions menu stay outside the anchor, and no interactive element nests inside another
- a row without documentId (stories, ResearchCard's finished row) renders the unchanged plain span

## DESIGN / CODE PATTERN

**References:**

- .spec/prds/web-client/tasks/sprint-11-the-operator-s-reading-column-is-the-stranger-s-page/SPRINT.md
- .spec/prds/web-client/10-technical-requirements/10-routing.md:60
- .spec/prds/web-client/design/reference/library-dc/01.png

**Interaction notes:**

- `{documentId ? <Link href={`/library/${documentId}`} className="min-w-0 rounded-sm text-inherit no-underline hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"><span className="line-clamp-1">{title}</span></Link> : <span className="line-clamp-1">{title}</span>}` — same type treatment, underline on hover (ItemTitle already carries underline-offset-4), and the focus outline inset so line-clamp-1 cannot clip it.
- Only the title is interactive. The rest of the row keeps its current resting and hover treatment; no stretched link, because the More actions menu and a future share control must stay separately clickable.
- Stories pass `documentId: "00000000-0000-4000-8000-b0000000000c"` so Resting and Shared render the linked title; ResearchFinished keeps no documentId and its `Open in Library →` button.

**Pattern:** A plain next/link around existing text, keyboard-reachable, with the focus indicator drawn by the --ring token.

**Pattern source:** `packages/web/components/molecules/DeviceUnreachableBanner.tsx:65-72`

**Anti-pattern:** An onClick router.push on the row or title (loses Cmd-click, middle-click and link semantics) or a stretched full-row anchor that nests the More actions button.

## AGENT INSTRUCTIONS (TDD Flow)

1. RED: run each AC's verify before changing product code and capture the failure (tdd_mode `skipped`).
2. GREEN: implement within WRITE-ALLOWED only; iterate until every AC's scenario must_observe holds against REAL services and must_not_observe is absent.
3. REFACTOR: keep the boundary contracts; never widen write_allowed without a FIX ask.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

- **typecheck**: `pnpm --filter @holocron/web run typecheck` — exit 0
- **lint**: `cd packages/web && pnpm biome check components/organisms/LibraryRow.tsx components/organisms/LibraryRow.stories.tsx e2e/sprint-11/library-row-opens-document.spec.ts` — exit 0
- **storybook**: `cd packages/web && pnpm sandbox:capture` — exit 0
- **e2e**: `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium` — `4 passed` on the held default world (gate steps 1-4)
- **surface-policy**: `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` — exit 0
- **regression**: `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-07/operator-sign-in.spec.ts --project=chromium --grep "UC-SHELL-01/one-sign-in-reaches-both-destinations-and-survives-a-reload"` — `1 passed` (gate step 50)
- **scope**: `git diff --name-only` must be a subset of WRITE-ALLOWED

## AGENT ASSIGNMENT

- planner: frontend-designer · implementer: frontend-designer · reviewer: nextjs-reviewer
- rationale: A LibraryRow organism affordance (the route map's 'Enter when: operator opens a document from the Library'); in scope by the fusion tally (row 7) because both flows and first contact reach a document only through it; nextjs-reviewer reviews per the AGENTS.md cross-family suite.

## EVIDENCE GATES

- requires_tests: False · requires_red_evidence: False · requires_seeded_evidence: True

## REVIEW CRITERIA

- Every AC verify green against real services; scenario must_observe observed; must_not_observe absent.
- Boundary contracts upheld; no stub, mock, or synthetic success on any path.
- Scope: `git diff --name-only` ⊆ WRITE-ALLOWED.

## DEPENDENCIES

- depends_on: — · blocks: LIB11-004, LIB11-005, EDGE11-001

## CODING STANDARDS

- AGENTS.md
- ~/Projects/brain/docs/REACT-RULES.md
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md
- packages/web/styles/tokens.css
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

- human_test_hook: library-row-opens-its-document

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DESIGN11-003",
 "tdd_mode": "skipped",
 "verification_policy": {
  "requires_tests": false,
  "requires_red_evidence": false,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "held_default_library": {
   "description": "the sprint's held default world: `E2E_SEED_MODE=full E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm e2e:web --no-playwright --hold` on a PRIVATE Postgres 18 cluster, database exactly `holocron_nonprod` on 127.0.0.1:55411 (gate steps 1-4); the seed is unchanged by this sprint; /library lists the default world's first page",
   "seed_method": "cli",
   "records": [
    "harness prints `e2e-web: seed gate passed in <seconds>s (documents=19 document_assets=6)` then `services ready — origin http://127.0.0.1:14112` naming `worker http://127.0.0.1:8788`",
    "operator `operator@holocron.local` / `holocron-e2e-operator` signs in only through the real /sign-in form (signIn, packages/web/e2e/sprint-10/library-world.ts:504)",
    "`/library` renders `19` `[data-testid=\"library-row\"]` rows, each with a `data-document-id`",
    "row 2 is document 18 `00000000-0000-4000-8000-b00000000012` and row 8 is document 12 `00000000-0000-4000-8000-b0000000000c`, both titled `Edge Inference Cost Curves` (the locked flows click these rows)",
    "`select id, title from documents` via read-only psql returns the same 19 ids and titles"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "description": "Every Library row title is a real link to its own document",
   "primary": false,
   "given": "held_default_library is held and the operator has signed in through the real /sign-in form",
   "when": "he opens /library and the spec reads each row's data-document-id, its title link href and text, and Postgres's id and title",
   "then": "all 19 titles are links whose href is /library/ plus that row's own document id, and each link's text is the row's Postgres title",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/library-row-opens-document.spec.ts",
   "test_function": "DESIGN11-003 every row title links to its own document",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 every row title links to its own document\"",
   "test_tier": "e2e",
   "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the title stays the incumbent static span with no link",
      "the href is hardcoded to one id or omits the id (`/library/undefined`)",
      "the link is an onClick handler with no href"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_default_library",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form",
        "open `/library` at 1440x1000",
        "for each `[data-testid=\"library-row\"]`, read `data-document-id`, the `a[href^=\"/library/\"]` href and its `span.line-clamp-1` text",
        "read `select id, title from documents` with read-only psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`19` rows, each holding exactly `1` `a[href^=\"/library/\"]` that wraps its `span.line-clamp-1`",
        "each href equals `/library/` + that row's `data-document-id`, and the `19` hrefs name the `19` Postgres ids",
        "each link's text equals that row's Postgres title",
        "row 8's href is `/library/00000000-0000-4000-8000-b0000000000c`"
       ],
       "must_not_observe": [
        "a row title with no link (fewer than `19` title links)",
        "an href of `/library/undefined` or `#`",
        "`0` rows (an empty Library)"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "description": "Clicking a row title opens that document in the same tab, and a modified click opens it in a new tab",
   "primary": false,
   "given": "held_default_library is held and the operator is signed in on /library",
   "when": "he clicks row 8's title, returns to /library and clicks row 2's title, then clicks row 2's title again with the ControlOrMeta modifier",
   "then": "plain clicks land on each row's own /library/<documentId> in the same tab; the modified click opens document 18 in a second page while the Library stays put",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/library-row-opens-document.spec.ts",
   "test_function": "DESIGN11-003 clicking a row title opens that document",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 clicking a row title opens that document\"",
   "test_tier": "e2e",
   "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the click is swallowed by a no-op handler or intercepted by the row's Item",
      "the link targets a hardcoded id instead of the clicked row's (static href)",
      "the title is a JS router.push handler with no real href, so the new-tab gesture is lost (removed native behaviour)"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_default_library",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form and open `/library`",
        "click the title of row 8 and wait for the URL",
        "go back to `/library` and click the title of row 2"
       ]
      },
      "end_state": {
       "must_observe": [
        "URL `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c` after clicking row 8",
        "URL `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012` after clicking row 2",
        "`1` page in the browser context after each click (same-tab navigation)"
       ],
       "must_not_observe": [
        "the URL still `http://127.0.0.1:8788/library` after a click (a no-op)",
        "a second page opened by a plain click"
       ]
      }
     },
     {
      "start_ref": "held_default_library",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form and open `/library`",
        "click row 2's title with modifier `ControlOrMeta` and wait for the context's new page"
       ]
      },
      "end_state": {
       "must_observe": [
        "a second page in the context at `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012`",
        "the first page still at `http://127.0.0.1:8788/library` with `19` `[data-testid=\"library-row\"]`"
       ],
       "must_not_observe": [
        "only `1` page after the modified click (no new tab)",
        "the Library page navigated away from `/library`"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "description": "The keyboard reaches a row title link, shows a visible focus ring inside the link box, and Enter opens the document",
   "primary": false,
   "given": "held_default_library is held and the operator is signed in on /library",
   "when": "he presses Tab repeatedly until the row-8 title link is focused, and then presses Enter",
   "then": "the focused link draws a solid --ring outline inset within its own box (not clipped by the title's line-clamp), and Enter opens document 12",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/library-row-opens-document.spec.ts",
   "test_function": "DESIGN11-003 keyboard reaches the title link with a visible focus ring",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 keyboard reaches the title link with a visible focus ring\"",
   "test_tier": "e2e",
   "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the link carries outline-none with no replacement, so the focus indicator is removed",
      "a box-shadow ring outside the link box is clipped to nothing by ItemTitle's line-clamp-1 overflow (a static clip)",
      "Enter is a no-op on the focused title"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_default_library",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form and open `/library`",
        "press Tab until `document.activeElement` is the `a` whose href is `/library/00000000-0000-4000-8000-b0000000000c` (at most `80` presses)",
        "read the focused link's computed outline-style, outline-color and outline-offset; take a screenshot",
        "press Enter"
       ]
      },
      "end_state": {
       "must_observe": [
        "`document.activeElement` is the `a` with href `/library/00000000-0000-4000-8000-b0000000000c` within `80` Tab presses",
        "its computed outline-style `solid`, outline-color `rgb(245, 166, 35)` (the dark `--ring`) and a negative outline-offset",
        "after Enter, URL `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c`"
       ],
       "must_not_observe": [
        "computed outline-style `none` on the focused title link (no visible focus)",
        "the title link never focused after `80` Tab presses"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "description": "The row contract other specs read is unchanged: testid, document ids, the title span, the kind badge and the More actions menu",
   "primary": false,
   "given": "held_default_library is held and the operator is signed in on /library",
   "when": "the spec reads every row's data-testid, data-document-id, span.line-clamp-1 text, kind badge and More actions button, and checks nothing interactive nests inside the title link",
   "then": "the 19 rows keep every selector sprint-07/09/10 read, with the title text in span.line-clamp-1 and the More actions button outside the anchor",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-11/library-row-opens-document.spec.ts",
   "test_function": "DESIGN11-003 the row contract other specs read is unchanged",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 the row contract other specs read is unchanged\"",
   "test_tier": "e2e",
   "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium over the held Worker (127.0.0.1:8788) with a real /sign-in session, the real documents.list, and read-only psql",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the link replaces `span.line-clamp-1`, so sprint-09's title reader (hybrid-fragment.spec.ts:472, :682) finds nothing (removed selector)",
      "the whole row becomes a link, nesting the More actions button inside an anchor (a static markup regression)",
      "`data-testid` or `data-document-id` is dropped from the row"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_default_library",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form and open `/library`",
        "read each row's `data-testid`, `data-document-id`, `span.line-clamp-1` innerText, `span[class*='group/badge']` count and `button[aria-label=\"More actions\"]` count",
        "count interactive elements inside each title link",
        "read `select id, title from documents` with read-only psql"
       ]
      },
      "end_state": {
       "must_observe": [
        "`19` `[data-testid=\"library-row\"]` with `19` distinct `data-document-id` values equal to the Postgres ids",
        "each row's `span.line-clamp-1` innerText equal to its Postgres title; rows 2 and 8 both read `Edge Inference Cost Curves`",
        "each row still holds `1` kind badge and `1` `button[aria-label=\"More actions\"]`, outside the title link",
        "`0` buttons or links nested inside any title link"
       ],
       "must_not_observe": [
        "`0` rows",
        "fewer than `19` `span.line-clamp-1` title spans",
        "a More actions button inside an anchor"
       ]
      }
     }
    ]
   }
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "For every row, the anchor's href equals `/library/` + data-document-id, and the 19 hrefs equal the set of 19 Postgres document ids.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 every row title links to its own document\"",
   "maps_to_ac": "AC-1",
   "test_type": "e2e"
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Clicking row 8's title yields page.url() `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b0000000000c` and clicking row 2's yields `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012`, with 1 page in the context.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 clicking a row title opens that document\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The Tab-focused row-8 title link has computed outline-style `solid`, outline-color `rgb(245, 166, 35)` and a negative outline-offset.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 keyboard reaches the title link with a visible focus ring\"",
   "maps_to_ac": "AC-3",
   "test_type": "e2e"
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "A ControlOrMeta click on row 2's title emits a context `page` event whose URL is `http://127.0.0.1:8788/library/00000000-0000-4000-8000-b00000000012`, while the first page's URL stays `http://127.0.0.1:8788/library`.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 clicking a row title opens that document\"",
   "maps_to_ac": "AC-2",
   "test_type": "e2e"
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "Every row's `button[aria-label=\"More actions\"]` has no `a` ancestor inside the row, and every `span.line-clamp-1` innerText equals its Postgres title.",
   "verify": "E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium --grep \"DESIGN11-003 the row contract other specs read is unchanged\"",
   "maps_to_ac": "AC-4",
   "test_type": "e2e"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "DESIGN11-003",
  "commit_sha": "73e9a5edd99461b8242458015c739d2b40244837",
  "done": "Landed on main as d4294469396cff156198021ca4056e74ee61ec4a: LibraryRow's title span (packages/web/components/organisms/LibraryRow.tsx:82-95) is now wrapped in a next/link to /library/<documentId> with text-inherit, hover underline, and an inset --ring focus-visible outline, falling back to the unchanged plain span when documentId is absent; Resting and Shared stories pass documentId (LibraryRow.stories.tsx:20-45); the new gated spec packages/web/e2e/sprint-11/library-row-opens-document.spec.ts proved 4/4 on the held default world raised from the worktree (RED first, then green, plus the sprint-07 UC-SHELL-01 regression at 1 passed), with logs and screenshots committed under .tmp/DESIGN11-003/.",
  "deviations": [
    "The held world was raised from the implementer worktree rather than the trunk checkout that SPRINT.md gate step 1 names (.spec/prds/web-client/tasks/sprint-11-.../SPRINT.md:31), because the built Worker must serve the changed LibraryRow for the verify to prove anything."
  ],
  "concerns": [
    "packages/web/e2e/sprint-11/library-row-opens-document.spec.ts is NOT excluded from default playwright collection — packages/web/playwright.config.ts:56-86 has no sprint-11 testIgnore entry yet — so a bare `playwright test` (turnkey runner, CI) will collect it and fail red without a held stack until DESIGN11-002's E2E_READING_GATED entry lands.",
    "AC-3's assertions depend on Tailwind v4's outline-width utilities resolving computed outline-style to solid and on the dark --ring #f5a623 (packages/web/styles/tokens.css:194, :267), so a theme or Tailwind upgrade could silently break the pinned rgb(245, 166, 35).",
    "Stopping the held harness with kill -INT exits 1 (`owned service hono-origin died while holding`) instead of the documented 130, though cleanup always completes (lock released, ports freed) — do not string-match exit codes when scripting the stop."
  ],
  "findings": [
    "E2E_READING_GATED is set by every sprint-11 verify command but exists nowhere in the repo yet — the variable is inert for this task only because each verify passes the spec file path explicitly (playwright.config.ts is WRITE-PROHIBITED here and DESIGN11-002 owns the gate edit).",
    "`pnpm e2e:web --no-playwright --hold` releases the hold the instant stdin closes (scripts/lib/e2e-web/harness.mjs:1471-1481), so backgrounding it under a wrapper that supplies /dev/null stdin makes the hold evaporate immediately — it needs a stdin-holder pipe such as `(while :; do sleep 3600; done) | ...`.",
    "The harness's exclusive nonprod advisory lock can be reported held by a dead pid (first hold failed citing pid 54987, which no longer existed); the next run's start-of-run sweep owns stale state, so the remedy is simply retrying after confirming pg_stat_activity is idle, not manual cleanup.",
    "A fresh worktree has no node_modules and the harness never installs — `pnpm install --prefer-offline` at the worktree root is a prerequisite before holding the world.",
    "Re-running the sprint-07 regression (gate step 50) rewrites its tracked flow artifact .tmp/sprint-07-the-operator-signs-in-once-and-reaches-his-own-library/e2e-evidence/UC-SHELL-01-one-sign-in-reaches-both-destinations-and-survives-a-reload.json (new recordedAt plus engine/seededDocumentCount fields), so any sprint-11 lane that runs it dirties the tree outside its WRITE-ALLOWED set and must revert that file to pass the scope check."
  ],
  "scope_impact": [
    {
      "target": "DESIGN11-002",
      "found": "Until its playwright.config.ts testIgnore entry for sprint-11 gated lanes lands, every new sprint-11 spec (starting with library-row-opens-document.spec.ts) is collected by default runs and fails without a held stack.",
      "change": "Make the E2E_READING_GATED testIgnore entry (already planned per SPRINT.md:135, planner objection ii) land with DESIGN11-002 before any default-collection run or CI pass executes, and have it cover **/sprint-11/library-row-opens-document.spec.ts."
    }
  ],
  "feedback": [
    "The FIXTURES block defers the hold procedure to SPRINT.md gate steps 1-4, which cd to the trunk checkout — the task file should instead state explicitly that the implementer raises the hold from their own checkout (worktree), since a trunk-built Worker proves nothing about worktree code.",
    "Every verify command exports E2E_READING_GATED=1, a variable that currently gates nothing in the repo; harmless here, but task files for later sprint-11 lanes should not assume the gate exists until DESIGN11-002 lands — worth a one-line caveat in those files.",
    "The verify form `pnpm --filter @holocron/web exec playwright test packages/web/e2e/... ` works only because Playwright substring-matches the argument as a path filter relative to packages/web; it reads like a repo-root path, so a note in the task file would spare the next implementer a double-take."
  ]
}
```
