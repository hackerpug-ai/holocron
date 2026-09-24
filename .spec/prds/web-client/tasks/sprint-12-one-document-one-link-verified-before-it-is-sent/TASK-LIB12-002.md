# LIB12-002 — Mount the document's Public link control in route chrome, outside the reading column

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: D
> AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: FEATURE · PRIORITY: P0
> Status: ✅ Completed

Commit: cbba9bb6a46305b86c5708b49630ff8d84905c7c
> PROPOSED-BY: nextjs-planner · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=nextjs-planner | implementer=nextjs-implementer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** The only component that can present a share URL is mounted nowhere.

**Why it matters.** Gate steps 17, 20 and first contact all begin on /library/[documentId]; without this mount there is no document-view surface and the gate's promise has no home.

**Current.** Sprint 11 UNMOUNTED ShareControl from DocumentScreen (:59-62); the route returns a bare <DocumentScreen> with no chrome sibling.

**Desired.** One client island in route chrome above the column, seeded from the page's own byId answer.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST mount <DocumentShareBar> as a SIBLING ABOVE <DocumentScreen>, seeded from document.isPublic and document.shareUrl.
- NEVER: NEVER edit DocumentScreen.tsx, ProvenanceHeader.tsx, components/document/** or app/(public)/**; NEVER render a share affordance inside the reading column; NEVER use `Share publicly`; NEVER add a second mutation.
- STRICTLY: STRICTLY a client island in components/library/**, seeded by props — no client-side documents.byId fetch on first paint.

## SPECIFICATION

**Objective:** Mount the document's `Public link` control in route chrome, outside the reading column, seeded from the page's own byId answer.

**Success state:** Exactly 1 [role="switch"] named `Public link` whose closest('[data-testid="document-reading-column"]') is null; document 7's bar carries 1 [data-share-url] at first paint reading `https://docs.holocrnlib.com/d/share-e2e-legacy`; an unshared document carries 0; toggling mints with 0 navigations; the column's census is unchanged.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **share_lane_world_held** (cli): The gate's held default world (steps 1-4) on the private cluster, port 55412, database named literally holocron_nonprod
  - `pnpm e2e:web --no-playwright --hold` prints `"documents": 19`, `"document_assets": 6`, `"seed_version": 19`
  - `readShareWorld()` passes its preflight against that cluster
- **operator_session_real_form** (ui_flow): The operator signed in through the REAL /sign-in form
  - `signIn(page)` drives `[data-testid="sign-in-form"]` and lands on /library
  - the only legal storageState is the empty form `{ cookies: [], origins: [] }`
- **doc7_public_in_seed_read_only** (cli): Document 7 `00000000-0000-4000-8000-b00000000007` as the seed ships it — PUBLIC under `share-e2e-legacy`, 3 image nodes. READ ONLY here, never toggled, so gate step 11 still finds the committed token live
  - `psql -Atc "select is_public, share_token from documents where id='00000000-0000-4000-8000-b00000000007'"` prints exactly `t|share-e2e-legacy`
  - never located by title — documents 12 and 18 both read `Edge Inference Cost Curves`
- **doc19_unshared_through_the_product** (public_api): Document 19 `00000000-0000-4000-8000-b00000000013` unshared through the product's own mutation, never by a database write
  - `page.request.post('/api/trpc/documents.unshare', ...)` from the signed-in context answers 200
  - `psql -Atc "select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'"` prints exactly `f|NULL`

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the Public link control mounts in route chrome, outside the reading column

**GIVEN** document 7 is public and the operator opens its route at 1440x1000  
**WHEN** the page settles  
**THEN** exactly 1 [role="switch"] named `Public link` resolves to no reading-column ancestor and the column holds 0 share affordances

| Field | Value |
|---|---|
| Primary | `True` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts` |
| Test function | `LIB12-002 AC-1 the Public link control mounts in route chrome, outside the reading column` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788 with a real-form operator session |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788 with a real-form operator session
- **negative control** — would fail if:
  - the control is mounted inside ProvenanceHeader as the PRD states, so closest('[data-testid="document-reading-column"]') resolves and sprint 11's pinned 0 breaks
  - the control is not mounted at all, so the page shows 0 switches — the empty state this sprint starts from
  - ShareControl keeps its hardcoded `share-toggle` id, so two mounts collide
  - the switch is a static decoration with no accessible name (ShareControl.tsx:64 binds a label to a non-labelable span today)
- **evidence**: screenshot (capture required: True)
- **case 1** — start `doc7_public_in_seed_read_only` · actor: user
  - step: sign in, `page.goto('/library/00000000-0000-4000-8000-b00000000007')` at 1440x1000
  - step: count `[role="switch"]` page-wide and read its accessible name
  - step: evaluate `el.closest('[data-testid="document-reading-column"]')`
  - step: count `[data-share-affordance]` inside the reading column
  - must_observe: exactly 1 `[role="switch"]` on the page, accessible name `Public link`
  - must_observe: `switchEl.closest('[data-testid="document-reading-column"]')` evaluates to `null`
  - must_observe: exactly 1 `[data-share-surface="document-view"]`, and `document.querySelectorAll('[data-testid="document-reading-column"] [data-share-affordance]').length` is 0
  - must_observe: the bar renders `Anyone with the link can read this. Turning it off stops the link within 60 seconds.` and the switch id is useId-derived, not `share-toggle`
  - must_not_observe: 0 `[role="switch"]` on the page
  - must_not_observe: a switch whose accessible name is empty or missing
  - must_not_observe: any `[data-share-affordance]` inside the reading column
  - must_not_observe: the literal `share-toggle` as the switch id

</details>

### AC-2 — the bar is seeded from the server page's own byId answer, so the URL is right at first paint

**GIVEN** document 7 is public under `share-e2e-legacy` and document 19 is at `f|NULL`  
**WHEN** each route is opened and the first rendered frame read  
**THEN** document 7's bar carries 1 [data-share-url] reading `https://docs.holocrnlib.com/d/share-e2e-legacy` and document 19's carries 0

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts` |
| Test function | `LIB12-002 AC-2 the bar is seeded from the server page's own byId answer, so the URL is right at first paint` |
| Tier | `e2e` |
| Verification service | real chromium plus the route's fetched server HTML from the held built Worker on 127.0.0.1:8788, with read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium plus the route's fetched server HTML from the held built Worker on 127.0.0.1:8788, with read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the bar issues its own client-side documents.byId fetch instead of being seeded by props, so the first paint shows an empty card
  - the URL is rebuilt client-side from a hardcoded origin plus a guessed token rather than passed through verbatim
  - the bar renders a static placeholder URL regardless of the document, so an unshared document also shows a link
  - isPublic is read from a stub default of true
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc7_public_in_seed_read_only` · actor: user
  - step: `page.goto('/library/00000000-0000-4000-8000-b00000000007')` and read `[data-share-url]` with no interaction
  - step: fetch the route's server HTML with the context's cookies and count the URL literal in it
  - must_observe: exactly 1 `[data-share-url]` whose textContent is `https://docs.holocrnlib.com/d/share-e2e-legacy`
  - must_observe: that string equals `https://docs.holocrnlib.com/d/` + the share_token psql reports for document 7
  - must_observe: the fetched SERVER HTML already contains `https://docs.holocrnlib.com/d/share-e2e-legacy` at least 1 time
  - must_observe: 0 `/api/trpc` requests carrying `documents.byId` precede the first `[data-share-url]`
  - must_not_observe: 0 `[data-share-url]` on the first paint of a public document
  - must_not_observe: a readout whose text is empty or reads `undefined`
  - must_not_observe: a client-side `documents.byId` request preceding the first readout
- **case 2** — start `doc19_unshared_through_the_product` · actor: user
  - step: `page.goto('/library/00000000-0000-4000-8000-b00000000013')` and read the bar with no interaction
  - must_observe: exactly 1 `[role="switch"]` named `Public link` with `aria-checked` of `false`
  - must_observe: exactly 0 `[data-share-url]`, 0 `Copy link` and 0 `Open` controls
  - must_observe: psql prints exactly `f|NULL` for document 19 in the same window
  - must_not_observe: 1 or more `[data-share-url]` on a document whose share_token is empty (NULL) - the rendered count must stay 0
  - must_not_observe: a switch rendered checked while the document's `[data-share-url]` count is 0
  - must_not_observe: a `Copy link` or an `Open` control on a document whose readout count is 0

</details>

### AC-3 — toggling from the document view mints a link in place with no navigation

**GIVEN** document 19 is at `f|NULL` and its route is open  
**WHEN** the `Public link` switch is turned on  
**THEN** the navigation counter stays 0 and the bar grows 1 [data-share-url] equal to the freshly minted token

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts` |
| Test function | `LIB12-002 AC-3 toggling from the document view mints a link in place with no navigation` |
| Tier | `e2e` |
| Verification service | real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod
- **negative control** — would fail if:
  - the bar defines its own second mutation instead of consuming useShareMutation, so the two mounts drift
  - the toggle is wired to a no-op stub, so the bar stays empty and Postgres still reports NULL
  - revalidatePath or router.refresh flips the bar, so the toggle smuggles a navigation
  - the URL is rendered optimistically before the write lands
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc19_unshared_through_the_product` · actor: user
  - step: `page.goto('/library/00000000-0000-4000-8000-b00000000013')`, arm a framenavigated counter and record `page.url()`
  - step: click the `Public link` switch and wait for the bar's `[data-share-url]`
  - step: read the rendered text and `psql -Atc "select share_token from documents where id='00000000-0000-4000-8000-b00000000013'"`
  - must_observe: the framenavigated counter is exactly 0 and `page.url()` is byte-identical before and after
  - must_observe: the bar holds exactly 1 `[data-share-url]`, 70 characters long, matching `^https://docs\.holocrnlib\.com/d/mcp-[0-9a-f-]{36}$`
  - must_observe: that text === `https://docs.holocrnlib.com/d/` + the share_token psql reports after the toggle
  - must_observe: the bar renders exactly 1 `Copy link` and exactly 1 `Open` control once the URL is present
  - must_not_observe: a framenavigated count above 0
  - must_not_observe: 0 `[data-share-url]` after the toggle settles
  - must_not_observe: the committed literal `share-e2e-revoked` in the rendered URL
  - must_not_observe: a readout present while psql still reports an empty (NULL) share_token

</details>

### AC-4 — sprint 11's reading column is unchanged and the forbidden literal stays at 0 page-wide

**GIVEN** document 7's route is open with the bar mounted  
**WHEN** sprint 11's unmodified ruler measures the column and the server HTML is fetched and counted  
**THEN** the column reports 0 operator-only controls and `Share publicly` occurs 0 times while `Public link` occurs at least once

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts` |
| Test function | `LIB12-002 AC-4 sprint 11's reading column is unchanged and the forbidden literal stays at 0 page-wide` |
| Tier | `e2e` |
| Verification service | real chromium plus the route's fetched server HTML on 127.0.0.1:8788, measured with packages/web/e2e/fixtures/reading-measure.ts unmodified |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium plus the route's fetched server HTML on 127.0.0.1:8788, measured with packages/web/e2e/fixtures/reading-measure.ts unmodified
- **negative control** — would fail if:
  - the control drifted inside the column, so the census reports `other` above 0 and sprint 11's pinned `operator_only_controls_in_measure: 0` breaks
  - the label kept the literal `Share publicly`, which a server-rendered island makes non-zero
  - the count is taken from the live DOM only, so a static server-rendered copy of the literal goes unseen
  - reading-measure.ts was edited or a second private copy used
- **evidence**: stdout (capture required: True)
- **case 1** — start `doc7_public_in_seed_read_only` · actor: user
  - step: `page.goto('/library/00000000-0000-4000-8000-b00000000007')` at 1440x1000 and scroll the column end to end
  - step: evaluate `collectReadingMeasure('[data-testid="document-reading-column"]')` unmodified
  - step: fetch the route's server HTML and count both literals in its text content
  - must_observe: `interactive.other` === 0 and `figures` === 3 inside `[data-testid="document-reading-column"]`
  - must_observe: `sweptElements` is above 0, so the measurement is non-vacuous
  - must_observe: the fetched server HTML contains the literal `Share publicly` exactly 0 times
  - must_observe: the same HTML contains the literal `Public link` at least 1 time
  - must_not_observe: `interactive.other` above 0 (a share control drifted into the measure)
  - must_not_observe: the literal `Share publicly` present 1 or more times in the server HTML
  - must_not_observe: `Public link` absent from the server HTML — the island was not server-rendered
  - must_not_observe: a thrown collector error, or an empty measurement with `sweptElements` of 0

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The placement ruling is asserted as a DOM fact: closest('[data-testid="document-reading-column"]') is null and the column holds 0 [data-share-affordance]. | AC-1 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-1"` |
| TC-2 | The bar is seeded by props: the URL is in the route's server HTML and no client documents.byId request precedes the first readout. | AC-2 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-2"` |
| TC-3 | DocumentShareBar.tsx contains no useMutation of its own and no revalidatePath or router.refresh. | AC-3 | e2e | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-3"` |
| TC-4 | The operator surface policy governs lib12-002-document-share-bar.spec.ts (exit 0): relative page.goto, [data-share-url] and document-reading-column targets, no page.route, addCookies or test.skip. | AC-4 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `packages/web/app/(app)/library/[documentId]/page.tsx` :60-140 — the five-step order and the final <DocumentScreen> return that gains a sibling above it
- `packages/web/server/device/mcp.ts` :113-125, 435-480 — DocumentRecord: shareUrl is the device's own built URL and passes through verbatim
- `packages/web/components/screens/DocumentScreen.tsx` :116-150 — the reading-column root — READ ONLY, not in the write set
- `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` :79, 171-182 — the operatorOnlyControls predicate whose pinned 0 this mount must not disturb
- `packages/web/.fallowrc.json` :zones and rules — components/library/** matches no zone and is unzoned

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/library/DocumentShareBar.tsx (NEW)
- packages/web/app/(app)/library/[documentId]/page.tsx (MODIFY — sibling ABOVE <DocumentScreen>)
- packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts (NEW — PLANNER-DECLARED ADDITION; see NOTES)
- .tmp/LIB12-002/** (NEW — evidence)

**WRITE-PROHIBITED**

- packages/web/components/screens/DocumentScreen.tsx
- packages/web/components/molecules/ProvenanceHeader.tsx
- packages/web/components/molecules/ShareControl.tsx
- packages/web/components/library/useShareMutation.ts
- packages/web/components/document/**
- packages/web/app/(public)/**
- packages/web/e2e/fixtures/reading-measure.ts
- packages/web/e2e/sprint-11/**

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: packages/web/components/library/DocumentShareBar.tsx — a client island seeded from the server page's documents.byId answer, driving LIB12-001's useShareMutation
- **provide**: A share control on /library/[documentId] as a SIBLING ABOVE <DocumentScreen>, so closest('[data-testid="document-reading-column"]') is null
- **provide**: The document view's data-share-surface="document-view" root E2E12-003's census attributes affordances to
- **consume**: LIB12-001's useShareMutation (the one hook; no second mutation)
- **consume**: DESIGN12-001's ShareControl: the `Public link` label, the useId-derived switch id, the sibling readout carrying [data-share-url]
- **consume**: documents.byId's DocumentRecord, which already carries isPublic, shareToken and shareUrl (server/device/mcp.ts:116-125, :442-474)
- **boundary_contract**: ZERO share markup inside [data-testid="document-reading-column"]: the PRD's ProvenanceHeader mount is inside that root and is unbuildable against reading-column-parity.spec.ts:171-181's pinned 0
- **boundary_contract**: DocumentScreen.tsx is NOT in this write set — DESIGN12-001 owns the component; the bar is composed in the ROUTE
- **boundary_contract**: The literal `Share publicly` stays at 0 in the route's fetched SERVER HTML (lib11-003-document-states.test.mjs:846,879 counts it page-wide)
- **boundary_contract**: components/library/** is unzoned under .fallowrc.json — the legal home for a client island needing the AppRouter type

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/07-uc-share.md:26 (the PRD's ProvenanceHeader mount — OVERRIDDEN, declared deviation 5)
- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:302, :463
- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 17, 20)

**Interaction notes**

- BAR: `'use client'` `export function DocumentShareBar({ documentId, initialShared, initialUrl })` rendering `<div data-share-surface="document-view">` around `<ShareControl shared={links[documentId] !== undefined ? true : initialShared} url={links[documentId] ?? initialUrl} onToggle={(next) => toggle(documentId, next)} revocationBoundSeconds={60} />`, calling useShareMutation() and declaring no mutation of its own. PAGE: the final return becomes `<><DocumentShareBar documentId={documentId} initialShared={document.isPublic} initialUrl={document.shareUrl ?? undefined} /><DocumentScreen ...unchanged /></>` — the bar FIRST; the four early returns stay byte-unchanged. RED: write the spec first; AC-1 fails with 0 [role="switch"].

**Pattern:** Client island composed into an App Router server page's chrome, seeded by props from that page's own server-caller answer

**Pattern source:** `packages/web/app/(app)/library/page.tsx:150-172; packages/web/components/library/LibraryData.tsx:100-125`

**Anti-pattern:** Nesting the control into DocumentScreen or ProvenanceHeader; a client-side byId fetch on first paint; a second useMutation; rebuilding the URL from PUBLIC_DOCS_ORIGIN; keeping `Share publicly` or the hardcoded `share-toggle` id.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/LIB12-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| RED (the control is mounted nowhere) | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep "LIB12-002 AC-1"` | fails with 0 [role="switch"] on /library/<doc7>; output under .tmp/LIB12-002/cycle-1/red/ |
| GREEN (lane) | `E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium` | exit 0 and `5 passed` (AC-2 carries two cases as two tests) |
| sprint 11 still green (gate steps 18-19) | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/reading-column-parity.spec.ts --project=chromium --grep "UC-LIB-03/the-operator-reads-at-the-same-measure-and-figure-treatment-as-the-str" && E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` | `1 passed` then `0 fail`, exit 0 |
| governed surface policy | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0 |
| column and shared renderer untouched; forbidden literal gone | `git diff --exit-code -- packages/web/components/screens/DocumentScreen.tsx packages/web/components/document packages/web/e2e/fixtures/reading-measure.ts "packages/web/app/(public)"; grep -rn "Share publicly" packages/web/components packages/web/app` | diff exits 0 and the grep returns 0 matches |
| lint + typecheck + boundaries + public-tree (web) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error components/library/DocumentShareBar.tsx "app/(app)/library/[documentId]/page.tsx" e2e/sprint-12/lib12-002-document-share-bar.spec.ts && pnpm --filter @holocron/web typecheck && pnpm --filter @holocron/web fallow:boundaries && pnpm --filter @holocron/web verify:public-tree` | exit 0 |
| scope | `git diff --name-only` | a subset of WRITE-ALLOWED |

## AGENT ASSIGNMENT

- planner `nextjs-planner` / implementer `nextjs-implementer` / reviewer `nextjs-reviewer`
- Rationale: Mounting a client island in an App Router server page's chrome, seeded from that page's own server-caller answer, is App Router composition work owned by the Next.js lens; it carries declared deviation (5). Source: nextjs SHARE12-004 (+ trpc SHARE12-003).

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/LIB12-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: LIB12-001
- Blocks: E2E12-002, E2E12-003, EDGE12-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

PLANNER-DECLARED ADDITION: this task also writes packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts plus .tmp/LIB12-002/**. DocumentScreen.tsx stays OUT of the write set — DESIGN12-001 owns the component, this task owns the route composition. || SUBJECT RULING: READS document 7 and never toggles it (gate step 11 and E2E12-002's arrange need `share-e2e-legacy` live at wave E); every toggle leg binds document 19; document 12 is never touched. || The PRD needs an out-of-band correction: 07-uc-share.md:26 places ShareControl inside the reading column and is unbuildable against sprint 11's landed gate — declared deviation (5), recorded rather than resolved by a quiet edit to another sprint's assertions. || human_test_hook: document-view-public-link-in-route-chrome

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "LIB12-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "share_lane_world_held": {
   "description": "The gate's held default world (steps 1-4) on the private cluster, port 55412, database named literally holocron_nonprod",
   "seed_method": "cli",
   "records": [
    "`pnpm e2e:web --no-playwright --hold` prints `\"documents\": 19`, `\"document_assets\": 6`, `\"seed_version\": 19`",
    "`readShareWorld()` passes its preflight against that cluster"
   ]
  },
  "operator_session_real_form": {
   "description": "The operator signed in through the REAL /sign-in form",
   "seed_method": "ui_flow",
   "records": [
    "`signIn(page)` drives `[data-testid=\"sign-in-form\"]` and lands on /library",
    "the only legal storageState is the empty form `{ cookies: [], origins: [] }`"
   ]
  },
  "doc7_public_in_seed_read_only": {
   "description": "Document 7 `00000000-0000-4000-8000-b00000000007` as the seed ships it \u2014 PUBLIC under `share-e2e-legacy`, 3 image nodes. READ ONLY here, never toggled, so gate step 11 still finds the committed token live",
   "seed_method": "cli",
   "records": [
    "`psql -Atc \"select is_public, share_token from documents where id='00000000-0000-4000-8000-b00000000007'\"` prints exactly `t|share-e2e-legacy`",
    "never located by title \u2014 documents 12 and 18 both read `Edge Inference Cost Curves`"
   ]
  },
  "doc19_unshared_through_the_product": {
   "description": "Document 19 `00000000-0000-4000-8000-b00000000013` unshared through the product's own mutation, never by a database write",
   "seed_method": "public_api",
   "records": [
    "`page.request.post('/api/trpc/documents.unshare', ...)` from the signed-in context answers 200",
    "`psql -Atc \"select is_public, coalesce(share_token,'NULL') from documents where id='00000000-0000-4000-8000-b00000000013'\"` prints exactly `f|NULL`"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": true,
   "description": "GIVEN document 7 is public and the operator opens its route at 1440x1000 WHEN the page settles THEN exactly 1 [role=\"switch\"] named `Public link` resolves to no reading-column ancestor and the column holds 0 share affordances",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts",
   "test_function": "LIB12-002 AC-1 the Public link control mounts in route chrome, outside the reading column",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-1\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 with a real-form operator session",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": true,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788 with a real-form operator session",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the control is mounted inside ProvenanceHeader as the PRD states, so closest('[data-testid=\"document-reading-column\"]') resolves and sprint 11's pinned 0 breaks",
      "the control is not mounted at all, so the page shows 0 switches \u2014 the empty state this sprint starts from",
      "ShareControl keeps its hardcoded `share-toggle` id, so two mounts collide",
      "the switch is a static decoration with no accessible name (ShareControl.tsx:64 binds a label to a non-labelable span today)"
     ]
    },
    "evidence": {
     "artifact_type": "screenshot",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc7_public_in_seed_read_only",
      "action": {
       "actor": "user",
       "steps": [
        "sign in, `page.goto('/library/00000000-0000-4000-8000-b00000000007')` at 1440x1000",
        "count `[role=\"switch\"]` page-wide and read its accessible name",
        "evaluate `el.closest('[data-testid=\"document-reading-column\"]')`",
        "count `[data-share-affordance]` inside the reading column"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[role=\"switch\"]` on the page, accessible name `Public link`",
        "`switchEl.closest('[data-testid=\"document-reading-column\"]')` evaluates to `null`",
        "exactly 1 `[data-share-surface=\"document-view\"]`, and `document.querySelectorAll('[data-testid=\"document-reading-column\"] [data-share-affordance]').length` is 0",
        "the bar renders `Anyone with the link can read this. Turning it off stops the link within 60 seconds.` and the switch id is useId-derived, not `share-toggle`"
       ],
       "must_not_observe": [
        "0 `[role=\"switch\"]` on the page",
        "a switch whose accessible name is empty or missing",
        "any `[data-share-affordance]` inside the reading column",
        "the literal `share-toggle` as the switch id"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-2",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN document 7 is public under `share-e2e-legacy` and document 19 is at `f|NULL` WHEN each route is opened and the first rendered frame read THEN document 7's bar carries 1 [data-share-url] reading `https://docs.holocrnlib.com/d/share-e2e-legacy` and document 19's carries 0",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts",
   "test_function": "LIB12-002 AC-2 the bar is seeded from the server page's own byId answer, so the URL is right at first paint",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-2\"",
   "test_tier": "e2e",
   "verification_service": "real chromium plus the route's fetched server HTML from the held built Worker on 127.0.0.1:8788, with read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium plus the route's fetched server HTML from the held built Worker on 127.0.0.1:8788, with read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the bar issues its own client-side documents.byId fetch instead of being seeded by props, so the first paint shows an empty card",
      "the URL is rebuilt client-side from a hardcoded origin plus a guessed token rather than passed through verbatim",
      "the bar renders a static placeholder URL regardless of the document, so an unshared document also shows a link",
      "isPublic is read from a stub default of true"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc7_public_in_seed_read_only",
      "action": {
       "actor": "user",
       "steps": [
        "`page.goto('/library/00000000-0000-4000-8000-b00000000007')` and read `[data-share-url]` with no interaction",
        "fetch the route's server HTML with the context's cookies and count the URL literal in it"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[data-share-url]` whose textContent is `https://docs.holocrnlib.com/d/share-e2e-legacy`",
        "that string equals `https://docs.holocrnlib.com/d/` + the share_token psql reports for document 7",
        "the fetched SERVER HTML already contains `https://docs.holocrnlib.com/d/share-e2e-legacy` at least 1 time",
        "0 `/api/trpc` requests carrying `documents.byId` precede the first `[data-share-url]`"
       ],
       "must_not_observe": [
        "0 `[data-share-url]` on the first paint of a public document",
        "a readout whose text is empty or reads `undefined`",
        "a client-side `documents.byId` request preceding the first readout"
       ]
      }
     },
     {
      "start_ref": "doc19_unshared_through_the_product",
      "action": {
       "actor": "user",
       "steps": [
        "`page.goto('/library/00000000-0000-4000-8000-b00000000013')` and read the bar with no interaction"
       ]
      },
      "end_state": {
       "must_observe": [
        "exactly 1 `[role=\"switch\"]` named `Public link` with `aria-checked` of `false`",
        "exactly 0 `[data-share-url]`, 0 `Copy link` and 0 `Open` controls",
        "psql prints exactly `f|NULL` for document 19 in the same window"
       ],
       "must_not_observe": [
        "1 or more `[data-share-url]` on a document whose share_token is empty (NULL) - the rendered count must stay 0",
        "a switch rendered checked while the document's `[data-share-url]` count is 0",
        "a `Copy link` or an `Open` control on a document whose readout count is 0"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-3",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN document 19 is at `f|NULL` and its route is open WHEN the `Public link` switch is turned on THEN the navigation counter stays 0 and the bar grows 1 [data-share-url] equal to the freshly minted token",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts",
   "test_function": "LIB12-002 AC-3 toggling from the document view mints a link in place with no navigation",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-3\"",
   "test_tier": "e2e",
   "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium against the held built Worker on 127.0.0.1:8788, the real origin on 127.0.0.1:14112, and read-only psql on 127.0.0.1:55412/holocron_nonprod",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the bar defines its own second mutation instead of consuming useShareMutation, so the two mounts drift",
      "the toggle is wired to a no-op stub, so the bar stays empty and Postgres still reports NULL",
      "revalidatePath or router.refresh flips the bar, so the toggle smuggles a navigation",
      "the URL is rendered optimistically before the write lands"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc19_unshared_through_the_product",
      "action": {
       "actor": "user",
       "steps": [
        "`page.goto('/library/00000000-0000-4000-8000-b00000000013')`, arm a framenavigated counter and record `page.url()`",
        "click the `Public link` switch and wait for the bar's `[data-share-url]`",
        "read the rendered text and `psql -Atc \"select share_token from documents where id='00000000-0000-4000-8000-b00000000013'\"`"
       ]
      },
      "end_state": {
       "must_observe": [
        "the framenavigated counter is exactly 0 and `page.url()` is byte-identical before and after",
        "the bar holds exactly 1 `[data-share-url]`, 70 characters long, matching `^https://docs\\.holocrnlib\\.com/d/mcp-[0-9a-f-]{36}$`",
        "that text === `https://docs.holocrnlib.com/d/` + the share_token psql reports after the toggle",
        "the bar renders exactly 1 `Copy link` and exactly 1 `Open` control once the URL is present"
       ],
       "must_not_observe": [
        "a framenavigated count above 0",
        "0 `[data-share-url]` after the toggle settles",
        "the committed literal `share-e2e-revoked` in the rendered URL",
        "a readout present while psql still reports an empty (NULL) share_token"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-4",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN document 7's route is open with the bar mounted WHEN sprint 11's unmodified ruler measures the column and the server HTML is fetched and counted THEN the column reports 0 operator-only controls and `Share publicly` occurs 0 times while `Public link` occurs at least once",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts",
   "test_function": "LIB12-002 AC-4 sprint 11's reading column is unchanged and the forbidden literal stays at 0 page-wide",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-4\"",
   "test_tier": "e2e",
   "verification_service": "real chromium plus the route's fetched server HTML on 127.0.0.1:8788, measured with packages/web/e2e/fixtures/reading-measure.ts unmodified",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium plus the route's fetched server HTML on 127.0.0.1:8788, measured with packages/web/e2e/fixtures/reading-measure.ts unmodified",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the control drifted inside the column, so the census reports `other` above 0 and sprint 11's pinned `operator_only_controls_in_measure: 0` breaks",
      "the label kept the literal `Share publicly`, which a server-rendered island makes non-zero",
      "the count is taken from the live DOM only, so a static server-rendered copy of the literal goes unseen",
      "reading-measure.ts was edited or a second private copy used"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "doc7_public_in_seed_read_only",
      "action": {
       "actor": "user",
       "steps": [
        "`page.goto('/library/00000000-0000-4000-8000-b00000000007')` at 1440x1000 and scroll the column end to end",
        "evaluate `collectReadingMeasure('[data-testid=\"document-reading-column\"]')` unmodified",
        "fetch the route's server HTML and count both literals in its text content"
       ]
      },
      "end_state": {
       "must_observe": [
        "`interactive.other` === 0 and `figures` === 3 inside `[data-testid=\"document-reading-column\"]`",
        "`sweptElements` is above 0, so the measurement is non-vacuous",
        "the fetched server HTML contains the literal `Share publicly` exactly 0 times",
        "the same HTML contains the literal `Public link` at least 1 time"
       ],
       "must_not_observe": [
        "`interactive.other` above 0 (a share control drifted into the measure)",
        "the literal `Share publicly` present 1 or more times in the server HTML",
        "`Public link` absent from the server HTML \u2014 the island was not server-rendered",
        "a thrown collector error, or an empty measurement with `sweptElements` of 0"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "TC-1",
   "type": "test_criterion",
   "description": "The placement ruling is asserted as a DOM fact: closest('[data-testid=\"document-reading-column\"]') is null and the column holds 0 [data-share-affordance].",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The bar is seeded by props: the URL is in the route's server HTML and no client documents.byId request precedes the first readout.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "DocumentShareBar.tsx contains no useMutation of its own and no revalidatePath or router.refresh.",
   "maps_to_ac": "AC-3",
   "verify": "E2E_SHARE_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --project=chromium --grep \"LIB12-002 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The operator surface policy governs lib12-002-document-share-bar.spec.ts (exit 0): relative page.goto, [data-share-url] and document-reading-column targets, no page.route, addCookies or test.skip.",
   "maps_to_ac": "AC-4",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/lib12-002-document-share-bar.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{"task":"LIB12-002","commit_sha":"cbba9bb6a46305b86c5708b49630ff8d84905c7c","done":"The document route renders DocumentShareBar above DocumentScreen, seeded from that page's documents.byId answer. The Public link switch is outside the reading column, the share URL is in the first paint, and a toggle mints in place through useShareMutation. Approved and merged to main.","deviations":["The bar does not add a second data-share-surface=document-view. ShareControl already owns that attribute, and the census requires exactly one.","The bar reads settledShare from useShareMutation so a settled unshare does not fall back to the initial URL."],"concerns":["AC-3 leaves document 19 shared. A later task that needs f|NULL must unshare it through the product, not with a database write.","This worktree's blob directory was empty. Sprint 11's figures loaded only after the existing main-checkout blob bytes were linked in. That link is not in the commit."],"findings":["Wrangler keeps serving the worker bundle it loaded at boot. A vinext rebuild does not update it. The hold was restarted once after RED so the built worker included the bar."],"scope_impact":[],"feedback":[]}
```
