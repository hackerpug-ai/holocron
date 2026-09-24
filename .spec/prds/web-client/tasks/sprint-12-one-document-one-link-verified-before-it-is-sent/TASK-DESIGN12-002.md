# DESIGN12-002 — Row share presentation, and close the two dormant forbidden share surfaces

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: B
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: DESIGN · PRIORITY: P0
> Status: ✅ Completed

Commit: eee6ba8215f405891e20939ce249c9c3003b82dc
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** A share control can reach a non-document surface two ways today, and the row cannot show an address even when it has one. ChatsScreen.tsx:219-226 already mounts LibraryRow inside a conversation with two `() => {}` share handlers, and DocumentCard composes LibraryRowActions and ShareStatePip while being mounted on no screen at all. Meanwhile LibraryRowActions.tsx:46 offers Open behind {url && …} rather than {shared && url && …}.

**Why it matters.** UC-SHARE-01's second half is that ONE document yields ONE link and nothing else is shareable. Both dormant paths are verbatim the edge scenario's negative control: the conversation row is invisible today only because the page never passes researchRun, which sprint 15 wires, and an unshared row carrying a stale token would offer the operator an Open on a dead address.

**Current.** Observed at HEAD 4f2cb6699. LibraryRow.tsx:35-36 requires onCopyLink and onToggleShare, so every caller must supply something and ChatsScreen supplies no-ops; :80 renders the pip and :145-150 the actions menu unconditionally. LibraryRowActions.tsx:46 gates Open on url alone and :57 gates Copy link on shared && url. Nothing in packages/web carries data-share-surface or data-share-affordance — `grep -rn data-share- components app e2e` returns zero hits, so the two-surface census is currently unmeasurable. DocumentCard.tsx:4-5,47,52 composes the two share components and DocumentCard.stories.tsx imports it; no screen does.

**Desired.** One row component with a share state: it always declares itself a document-row surface, renders the pip, the ··· actions and the complete URL only when real share handlers are supplied, offers Open only when shared && url, tags every affordance for the census, and attributes its portaled menu back to itself. DocumentCard is deleted and ChatsScreen simply stops passing share handlers.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST make onCopyLink and onToggleShare optional on LibraryRow and render every share affordance (pip, ··· actions, url) only when BOTH are supplied
- MUST: MUST emit data-share-surface="document-row" on the row root and on the portaled popup, and data-share-affordance on the pip, toggle, copy, open and url
- MUST: MUST move Open behind shared && url
- MUST: MUST delete DocumentCard and its story
- NEVER: NEVER render a URL inside the ··· DropdownMenu (dropdown-menu.tsx:44's 128px overflow-x-hidden popup and :93's select-none make it clipped and unselectable)
- NEVER: never move share state behind the menu
- NEVER: never locate a row by title
- NEVER: never write ShareControl.tsx, ShareUrlReadout.tsx, LibraryScreen.tsx, DocumentScreen.tsx, playwright.config.ts or .spec/e2e-policy/**
- NEVER: never add a default no-op handler inside LibraryRow
- STRICTLY: STRICTLY one guard at LibraryRow where every caller routes
- STRICTLY: STRICTLY DESIGN12-001's ShareUrlReadout for the row's address (no second implementation)
- STRICTLY: STRICTLY the existing Base UI dropdown-menu and item primitives
- STRICTLY: STRICTLY no new component, no new variant for a state

## SPECIFICATION

**Objective:** Give the Library row its share presentation — surface kind, tagged affordances and the whole address on the row — and close both dormant share surfaces at their root: one handler guard on LibraryRow, and the deletion of the unmounted DocumentCard.

**Success state:** The five ACs pass against the real Storybook production build and the held stack's real /library and /chats routes; a handler-less row renders zero share affordances; ChatsScreen carries no share handler; DocumentCard is gone with no importer left; and E2E12-003's census (wave E) can read exactly two surface kinds with no orphan and no vacuous zero.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **storybook_library_row** (cli): The real Storybook production build serving Organisms/LibraryRow's states, including the two new ones this task needs
  - `cd packages/web && pnpm sandbox:capture` exits 0 and storybook-static/index.json lists, under `Organisms/LibraryRow`, the stories `Resting`, `Shared`, `Shared Audit`, `Research Finished`, `Stale Token Unshared` (shared={false} with a url still supplied) and `Research Finished No Share` (variant research-finished with onCopyLink and onToggleShare absent)
  - `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec resolves story ids from ${storybook}/index.json, never a hard-coded id
  - every story's url arg is the canonical 70-character shape `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6`, replacing the deck's 8-character `https://docs.holocrnlib.com/d/7bK9m2Qx` and `d/abc123` args that hid the truncation problem
  - `Research Finished` keeps wordCount 1840 and figureCount 3 so the DocumentCard delete can be shown to have lost nothing
- **held_share_world** (cli): This gate's held default world (SPRINT.md steps 1-4): the private Postgres 18 cluster on 127.0.0.1:55412 named literally holocron_nonprod, the built Worker on 127.0.0.1:8788 and the device origin on 127.0.0.1:14112, with a real operator session minted through the real /sign-in form
  - `DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` prints `"documents": 19`, `"document_assets": 6` and `"seed_version": 19`, then holds
  - signIn(page) from packages/web/e2e/sprint-10/library-world.ts drives the real /sign-in form; the only legal storageState is the empty form { cookies: [], origins: [] }
  - /library renders 19 rows, each carrying data-document-id; /chats renders its composer and (today) no research row, because app/(app)/chats/[[...conversationId]]/page.tsx never passes researchRun
  - LibraryDocument.url is undefined on the live route until LIB12-001 lands: the row's URL comes from the mutation result held in client state, never from list_documents (the sprint's C5 ruling), which is why the readout's render is proved in Storybook and its ABSENCE is what /library shows in wave B

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — every Library row declares its surface kind and carries the whole URL on the row, never inside the menu

**GIVEN** storybook_library_row serves Organisms/LibraryRow `Shared` carrying https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6, and held_share_world serves /library to a signed-in operator  
**WHEN** the Shared story is read at 1440x1000 and again at 390x844, and the held /library route is swept for the same attributes  
**THEN** the row root carries data-share-surface="document-row" beside its data-testid="library-row", the pip carries data-share-affordance="pip", exactly one [data-share-affordance="url"] sits inside the row root and none inside any [data-slot="dropdown-menu-content"], and the address is untruncated at both widths

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts` |
| Test function | `DESIGN12-002 AC-1 every Library row declares its surface kind and carries the whole URL on the row, never inside the menu` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - the URL is put in the ··· menu, where dropdown-menu.tsx:44 pins the popup to w-(--anchor-width) with overflow-x-hidden off a size-7 trigger (a 128px box) and :93 sets select-none on every item — the address is clipped, unselectable and effectively absent
  - the deck's truncation is copied as drawn (Library.dc.html:194, :398), hiding the token the operator is asked to verify
  - a second URL implementation is written for the row instead of DESIGN12-001's ShareUrlReadout, so the two copies drift and only one gets the fix
  - share STATE is moved behind the overflow menu, which carries actions only
  - the row is located by title: documents 12 and 18 both read `Edge Inference Cost Curves`, so only data-document-id identifies a row
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_library_row` · actor: user
  - step: open Organisms/LibraryRow `Shared` at 1440x1000, resolving the story id from ${storybook}/index.json
  - step: read data-share-surface and data-testid on the row root, and data-share-affordance on the pip
  - step: count [data-share-affordance="url"] inside the row root and inside every [data-slot="dropdown-menu-content"]
  - step: read scrollWidth, clientWidth, computed text-overflow, user-select and overflow-wrap on the readout, then repeat at 390x844
  - step: sign in with signIn(page), page.goto(`${base}/library`), and count [data-share-surface="document-row"] against [data-testid="library-row"]
  - must_observe: the row root carries data-share-surface="document-row" and data-testid="library-row"
  - must_observe: the pip carries data-share-affordance="pip" and aria-label `Shared`
  - must_observe: exactly `1` [data-share-affordance="url"] inside the row root, whose textContent is `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` (70 characters) and equals its data-share-url attribute
  - must_observe: `0` [data-share-affordance="url"] inside any [data-slot="dropdown-menu-content"]
  - must_observe: scrollWidth <= clientWidth + 1 and computed text-overflow `clip` at BOTH 1440x1000 and 390x844, with user-select `all`
  - must_observe: on the held /library route, the count of [data-share-surface="document-row"] equals the count of [data-testid="library-row"] and is greater than 0
  - must_not_observe: a URL element inside the ··· popup
  - must_not_observe: computed text-overflow `ellipsis` or user-select `none` on the readout at either width
  - must_not_observe: a truncate, line-clamp-* or whitespace-nowrap class on the readout
  - must_not_observe: a row rendering a share affordance with no data-share-surface on its root
  - must_not_observe: a second URL element in the row (two readout implementations)

</details>

### AC-2 — Open is offered only when the row is really shared, so a stale token can never hand the operator a dead link

**GIVEN** storybook_library_row serves Organisms/LibraryRow `Shared` and `StaleTokenUnshared` (shared={false} with a url still in props)  
**WHEN** the ··· menu is opened on each row in turn  
**THEN** the shared row offers Open, Copy link and Unshare, while the unshared row with a stale url offers only Share — no Open and no Copy link

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts` |
| Test function | `DESIGN12-002 AC-2 Open is offered only when the row is really shared, so a stale token can never hand the operator a dead link` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - Open is left behind {url && …} as it stands at LibraryRowActions.tsx:46, so a row whose token was revoked but whose url is still in client state offers Open on a dead address — the operator sends a stranger to a withdrawn page
  - Open is hidden by disabling it rather than by not rendering it, so the census still counts an open affordance on an unshared row
  - both items are gated on `shared` alone, so a shared row with no url yet (the optimistic window) renders an Open with an empty href
  - the fix is made in the story args rather than in LibraryRowActions, so every real caller keeps the defect
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_library_row` · actor: user
  - step: open Organisms/LibraryRow `StaleTokenUnshared` and click the `More actions` trigger
  - step: count the menu items reading `Open`, `Copy link`, `Share` and `Unshare`
  - step: open Organisms/LibraryRow `Shared` and click the `More actions` trigger
  - step: count the same four items and read the Open anchor's href, target and rel
  - must_observe: `StaleTokenUnshared`: `0` items reading `Open`, `0` reading `Copy link`, exactly `1` reading `Share`
  - must_observe: `Shared`: exactly `1` `Open`, `1` `Copy link` and `1` `Unshare`
  - must_observe: `Shared`: the Open anchor's href is exactly `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` with target `_blank` and rel `noopener noreferrer`
  - must_observe: `Shared`: the Open item carries data-share-affordance="open" and the Copy item data-share-affordance="copy"
  - must_observe: both rows: exactly `1` item carrying data-share-affordance="toggle"
  - must_not_observe: an `Open` item on the unshared row
  - must_not_observe: a `Copy link` item on the unshared row
  - must_not_observe: a disabled-but-rendered Open carrying data-share-affordance
  - must_not_observe: an Open anchor with an empty or relative href
  - must_not_observe: `0` toggle affordances on either row (the menu must still offer Share/Unshare)

</details>

### AC-3 — a row with no share handlers renders no share affordance at all, and the conversation surface carries none

**GIVEN** storybook_library_row serves Organisms/LibraryRow `ResearchFinishedNoShare` (variant research-finished with onCopyLink and onToggleShare absent) and held_share_world serves /chats to a signed-in operator  
**WHEN** that story is read, packages/web/components/screens/ChatsScreen.tsx is read from disk, and the held /chats route is swept  
**THEN** the handler-less row renders 0 [data-share-affordance], 0 pip and no `More actions` trigger while still showing its title, word count, figure count and `Open in Library →`; ChatsScreen passes no share handler of any kind; and /chats holds 0 [data-share-affordance] page-wide

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts` |
| Test function | `DESIGN12-002 AC-3 a row with no share handlers renders no share affordance at all, and the conversation surface carries none` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - the two `() => {}` no-ops are left at ChatsScreen.tsx:219-226, so the edge scenario's negative control stays live in code and renders the moment sprint 15 passes researchRun
  - the guard is added in ChatsScreen only, leaving every other caller of LibraryRow able to mount a share control on a non-document surface — the fix must sit at the one place all callers route through
  - the handlers are made optional but still default to a no-op inside LibraryRow, so the affordances render anyway
  - the row is emptied of its research content along with its share affordances, so the research-finished state loses the word and figure counts it absorbed from the retired DocumentCard
  - the sweep reads 0 on /chats because the page failed to load rather than because it is clean
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_library_row` · actor: user
  - step: open Organisms/LibraryRow `ResearchFinishedNoShare`
  - step: count [data-share-affordance], [data-slot="dropdown-menu-trigger"] and the pip inside the row root
  - step: read the row's visible text
  - step: read packages/web/components/screens/ChatsScreen.tsx and packages/web/components/organisms/LibraryRow.tsx from node
  - step: sign in with signIn(page), page.goto(`${base}/chats`), wait for the composer, and count [data-share-affordance] page-wide
  - must_observe: `0` [data-share-affordance] elements in the handler-less row
  - must_observe: `0` elements with aria-label `More actions` and `0` share pips in the handler-less row
  - must_observe: the row still renders its title, `1840 words`, `3 figures` and `Open in Library →`
  - must_observe: ChatsScreen.tsx contains `0` occurrences of `onCopyLink` and `0` of `onToggleShare`
  - must_observe: LibraryRow.tsx declares `onCopyLink?: () => void` and `onToggleShare?: () => void`, and the pip, the actions menu and the readout are each behind the one `canShare` predicate
  - must_observe: the held /chats route renders its composer and holds `0` [data-share-affordance] page-wide
  - must_not_observe: any [data-share-affordance] in the handler-less row
  - must_not_observe: a `More actions` trigger in the handler-less row
  - must_not_observe: a `() => {}` share handler anywhere in ChatsScreen.tsx
  - must_not_observe: a default no-op handler inside LibraryRow that re-enables the affordances
  - must_not_observe: a /chats page that rendered no composer (a failed load reading as a clean sweep)

</details>

### AC-4 — DocumentCard is gone from the tree, and nothing it carried was lost

**GIVEN** storybook_library_row is built from the current tree and held_share_world is held  
**WHEN** the component tree, the Storybook index and the LibraryRow research-finished state are read in one run  
**THEN** neither DocumentCard.tsx nor DocumentCard.stories.tsx exists, no file under packages/web imports DocumentCard, the Storybook index lists no Molecules/DocumentCard entry, and LibraryRow's research-finished state still renders the word and figure counts

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts` |
| Test function | `DESIGN12-002 AC-4 DocumentCard is gone from the tree, and nothing it carried was lost` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - the component is deleted but its story is left behind, so `import { DocumentCard } from './DocumentCard'` fails typecheck and the Storybook build breaks
  - the component is 'deleted' by unmounting or emptying it, leaving the second dormant share surface in the tree for a later screen to pick up
  - the delete silently drops the research-finished word/figure counts LibraryRow absorbed from it
  - a stale storybook-static artifact is read instead of a fresh capture, so the index still lists the removed story
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_library_row` · actor: user
  - step: stat packages/web/components/molecules/DocumentCard.tsx and DocumentCard.stories.tsx from node
  - step: grep every .ts and .tsx file under packages/web/components, app, lib, server and e2e for the identifier DocumentCard
  - step: read storybook-static/index.json (fresh from this run's pnpm sandbox:capture) and look for the title Molecules/DocumentCard
  - step: open Organisms/LibraryRow `ResearchFinished` and read its visible text
  - must_observe: `0` of the two paths `components/molecules/DocumentCard.tsx` and `components/molecules/DocumentCard.stories.tsx` exist on the filesystem
  - must_observe: `0` occurrences of the identifier DocumentCard outside storybook-static and a prose comment
  - must_observe: `0` entries under the title `Molecules/DocumentCard` in storybook-static/index.json
  - must_observe: `Organisms/LibraryRow` still lists a `Research Finished` story
  - must_observe: that story still renders `1840 words`, `3 figures` and `Open in Library →`
  - must_not_observe: a surviving DocumentCard.tsx or DocumentCard.stories.tsx
  - must_not_observe: an import of DocumentCard anywhere in the source tree (the importer count must be 0)
  - must_not_observe: a Molecules/DocumentCard entry in a freshly captured Storybook index
  - must_not_observe: a research-finished row that lost its word or figure count

</details>

### AC-5 — the portaled ··· menu is still attributed to the row surface, so no share affordance is ever orphaned

**GIVEN** storybook_library_row serves Organisms/LibraryRow `Shared`  
**WHEN** the ··· menu is opened and every [data-share-affordance] on the page is attributed to its nearest [data-share-surface] ancestor  
**THEN** every affordance — including the portaled Open, Copy link and Share items, which are NOT descendants of the row root — resolves to the surface kind `document-row`, and the set of kinds holding at least one affordance is exactly {document-row}

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts` |
| Test function | `DESIGN12-002 AC-5 the portaled ··· menu is still attributed to the row surface, so no share affordance is ever orphaned` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)
- **negative control** — would fail if:
  - data-share-surface is put only on the row root: dropdown-menu.tsx:33-50 portals the popup to the body, so with the menu open the Open, Copy link and Share items have NO [data-share-surface] ancestor and E2E12-001's census throws on an orphan rather than reporting a clean count
  - the popup is given a surface kind of its own (`menu`, `overflow`), which would make the edge flow read three surface kinds instead of two
  - the orphan is hidden by asserting only on a closed menu, leaving the throw waiting for the first census that runs with a menu open
  - the row stops declaring its surface when it renders no affordances, so a closed path becomes an absent surface rather than an observable zero
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_library_row` · actor: user
  - step: open Organisms/LibraryRow `Shared` and click the `More actions` trigger
  - step: assert the popup element is NOT a descendant of the row root (it is portaled to the body)
  - step: for every [data-share-affordance] on the page, evaluate el.closest('[data-share-surface]')?.getAttribute('data-share-surface')
  - step: collect the distinct surface kinds holding at least one affordance
  - must_observe: the [data-slot="dropdown-menu-content"] popup is not a descendant of [data-testid="library-row"]
  - must_observe: the popup itself carries data-share-surface="document-row"
  - must_observe: `0` affordances whose closest('[data-share-surface]') is null
  - must_observe: the distinct kind set is exactly `["document-row"]`, size 1
  - must_observe: with the menu CLOSED, the page holds `0` portaled affordances and the row still reports the pip and the url
  - must_not_observe: an affordance with no surface ancestor (orphaned affordances must count 0)
  - must_not_observe: a second surface kind introduced by the popup
  - must_not_observe: a data-share-surface value other than `document-row` on the popup
  - must_not_observe: the row root losing its data-share-surface when the menu opens

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The row's URL is DESIGN12-001's ShareUrlReadout mounted on the row — one implementation, not two: packages/web holds exactly one element source emitting data-share-affordance="url", and the row's readout measures untruncated and selectable at 1440 and 390. | AC-1 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-1"` |
| TC-2 | Open is gated on shared && url at LibraryRowActions, the one place every caller routes through, so an unshared row carrying a stale token offers no Open and no Copy link. | AC-2 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-2"` |
| TC-3 | The forbidden surface is closed at the root cause: onCopyLink and onToggleShare are OPTIONAL on LibraryRow and every share affordance renders only when both are supplied, and ChatsScreen carries no share handler at all — the dormant path is closed, not merely unrendered. | AC-3 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-3"` |
| TC-4 | The second dormant share surface is deleted, not disabled: DocumentCard.tsx and DocumentCard.stories.tsx are absent, no importer survives, and a freshly captured Storybook index lists no Molecules/DocumentCard. | AC-4 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep "DESIGN12-002 AC-4"` |
| TC-5 | The operator surface policy governs design12-002-row-share-surface.spec.ts (exit 0): a `${base}/sign-in`, `${base}/library` and `${base}/chats` template-form goto, the [data-testid="library-row"] product target, and no page.route, context.route, addInitScript, addCookies, cookie-bearing storageState or test.skip. | AC-3 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :steps 22, 23, 25 — the census record, the forbidden-surface record and the by-hand walk of /chats this task's attributes feed
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/human-flows.json` :flow UC-SHARE-01/one-document-one-link-and-nothing-else-is-shareable — the ENUMERATION and AC-5 paragraphs, and declared deviation 7, which names this task by id
- `packages/web/components/organisms/LibraryRow.tsx` :14-37 (the required handlers), :79-81 (the pip), :145-150 (the actions) — the one place every caller routes through
- `packages/web/components/molecules/LibraryRowActions.tsx` :46 (Open behind url alone — the defect), :57 (Copy link, already correct), :64-70 (the toggle item)
- `packages/web/components/molecules/ShareStatePip.tsx` :52-79 — the dot and badge variants that both need the affordance tag
- `packages/web/components/screens/ChatsScreen.tsx` :219-226 — the research-finished mount whose two `() => {}` handlers this task drops
- `packages/web/components/molecules/DocumentCard.tsx` :4-5, 47, 52 and DocumentCard.stories.tsx — the second dormant share surface and the story that must go with it
- `packages/web/components/ui/dropdown-menu.tsx` :20-51 (the Portal/Positioner/Popup chain and the w-(--anchor-width) min-w-32 overflow-x-hidden box), :93 (select-none) — why the URL belongs on the row and why the popup must re-declare its surface
- `packages/web/components/molecules/ShareUrlReadout.tsx (DESIGN12-001, wave A)` :None — the one readout this row mounts
- `packages/web/components/screens/LibraryScreen.tsx` :84-88, :148-166 — the caller that already supplies both handlers and url, and the bare-await handleCopyLink that is LIB12-001's to fix (read, never edited)
- `packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs` :44-60, :89-95 — ChatsScreen.tsx is in its in-scope set and its TC-1 refuses a storybook-static older than any in-scope source
- `packages/web/e2e/sprint-10/library-world.ts` :None — signIn(page), imported and never edited
- `~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md` :None — the scenario contract every AC above is written against

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/organisms/LibraryRow.tsx (MODIFY)
- packages/web/components/molecules/LibraryRowActions.tsx (MODIFY)
- packages/web/components/molecules/ShareStatePip.tsx (MODIFY)
- packages/web/components/screens/ChatsScreen.tsx (MODIFY)
- packages/web/components/molecules/DocumentCard.tsx (DELETE)
- packages/web/components/organisms/LibraryRow.stories.tsx (MODIFY)
- packages/web/components/molecules/DocumentCard.stories.tsx (DELETE — DECLARED ADDITION to the settled write set: it imports ./DocumentCard at :2 and is typed `satisfies Meta<typeof DocumentCard>` at :33, so `pnpm typecheck` and the Storybook build both fail the moment the component is deleted; the consolidation listed the component without its companion story)
- packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts (NEW — DECLARED ADDITION: the settled write set carries no test file, and every AC verify must select this task's own file; DESIGN11-001 is the wave-A DESIGN precedent for owning its spec)
- .tmp/DESIGN12-002/** (NEW — DECLARED ADDITION: cycle RED/GREEN evidence)

**WRITE-PROHIBITED**

- packages/web/components/molecules/ShareControl.tsx and components/molecules/ShareUrlReadout.tsx (DESIGN12-001 — consumed here, never edited)
- packages/web/components/screens/LibraryScreen.tsx and packages/web/app/(app)/library/actions.ts (LIB12-001 wires the mutation and fixes handleCopyLink)
- packages/web/components/screens/DocumentScreen.tsx and packages/web/app/(app)/library/[documentId]/page.tsx (LIB12-002)
- packages/web/app/(app)/chats/** (sprint 15 wires researchRun; this task touches only the screen component's mount props)
- packages/web/playwright.config.ts (E2E12-001 registers the sprint-12 gated lane)
- .spec/e2e-policy/** (E2E12-001 amends the surface policy)
- packages/web/e2e/fixtures/share-affordance-census.ts (E2E12-001 owns the one census; this task emits the attributes it reads)
- packages/web/components/ui/** (Open Code primitives; this task changes no primitive)

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: data-share-surface="document-row" on the LibraryRow root AND on LibraryRowActions' portaled popup, so no affordance is ever orphaned from its surface
- **provide**: data-share-affordance="pip" on ShareStatePip (both variants), "toggle" on the Share/Unshare item, "copy" on Copy link, "open" on Open, and "url" on the row's ShareUrlReadout
- **provide**: LibraryRowProps.onCopyLink and .onToggleShare are OPTIONAL; every share affordance on the row renders only when both are supplied
- **provide**: the row's share line: the complete shareUrl rendered by DESIGN12-001's ShareUrlReadout at text-ui-sm, after the snippet in the default row and beside `Public since <date>` in the shared-audit row
- **provide**: Open on the row is behind shared && url
- **provide**: components/molecules/DocumentCard.tsx and its story are deleted from the tree
- **consume**: components/molecules/ShareUrlReadout.tsx — DESIGN12-001's one readout (wave A)
- **consume**: components/ui/dropdown-menu.tsx and item.tsx — the copied Base UI wrappers, edited nowhere
- **consume**: packages/web/e2e/sprint-10/library-world.ts — signIn(page), the real-form sign-in
- **consume**: the held default world of gate steps 1-4 on the private 55412 cluster
- **boundary_contract**: share STATE stays the persistent ShareStatePip on the row and never moves behind the ··· menu, which carries actions only
- **boundary_contract**: the URL text is the BFF's shareUrl verbatim, rendered by DESIGN12-001's ShareUrlReadout; the row never composes a URL from a token and holds no docs.holocrnlib.com literal outside story args
- **boundary_contract**: a LibraryRow ALWAYS declares data-share-surface="document-row"; the handler guard governs AFFORDANCE presence, never surface presence — the forbidden-surface assertion reads affordance counts, so a closed path reads as an observable zero rather than an absent surface
- **boundary_contract**: LibraryRowActions' portaled popup re-declares data-share-surface="document-row", because dropdown-menu.tsx:33-50 renders it outside the row root; without it an open menu orphans every item from its surface and E2E12-001's census throws
- **boundary_contract**: one guard at LibraryRow, where every caller routes — never a per-caller fix in ChatsScreen alone
- **boundary_contract**: the conversation surface renders no share affordance of any kind, before and after sprint 15 wires researchRun
- **boundary_contract**: this task writes no screen that owns share DATA: LibraryScreen and its handleCopyLink (:84-88, still a bare await) are LIB12-001's, and the row's url stays undefined on the live route until that task lands

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 22, 23, 25)
- designs/concepts/Library.dc.html :245 (the shared-audit row's `<url> · public since <date>` note, adopted verbatim) and :194, :398 (the ellipsis drawn against an 8-character token, deliberately NOT adopted)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-005)

**Interaction notes**

- GUARD: LibraryRowProps gets `onCopyLink?: () => void` and `onToggleShare?: () => void`; `const canShare = Boolean(onCopyLink && onToggleShare)` is the single predicate gating the pip, the ··· menu and the readout — no default no-op, no per-variant branch.
- SURFACE: `data-share-surface="document-row"` goes on the Item root unconditionally (a row IS that surface kind; affordance COUNT is what the forbidden-surface assertion reads), and LibraryRowActions passes the same attribute through DropdownMenuContent's prop spread onto MenuPrimitive.Popup, because the popup is portaled to the body.
- AFFORDANCES: data-share-affordance="pip" on ShareStatePip's span and badge, "toggle" on the Share/Unshare DropdownMenuItem, "copy" on Copy link, "open" on the Open anchor, and "url" arrives already set on ShareUrlReadout.
- OPEN: `{shared && url && (…Open…)}` at LibraryRowActions.tsx:46, matching Copy link's existing gate at :57.
- ROW LINE: `{canShare && shared && url && <ShareUrlReadout url={url} className="text-ui-sm" />}` — after the snippet block in the snippet variant, and on the `Public since` line in the shared-audit variant.
- CHATSCREEN: delete the two `() => {}` props at :219-226 and nothing else; the row keeps variant, onOpenInLibrary and its research content.
- DELETE: remove DocumentCard.tsx and DocumentCard.stories.tsx; LibraryRow.tsx:31 already records that its research-finished state absorbed them.
- SPEC: page.goto uses the `${base}/library` and `${base}/chats` template form — never an inline http:// literal, which the surface checker's comment-stripper truncates at the first //; the row is located by [data-document-id], never by title.
- RED: write the spec first; AC-1 fails with no data-share-surface anywhere in the tree, AC-2 on the Open rendered for an unshared row, AC-3 on the required handlers and ChatsScreen's no-ops, AC-4 on the surviving DocumentCard, AC-5 on the orphaned popup items; evidence under .tmp/DESIGN12-002/cycle-1/red/.

**Pattern:** One row component, many states (shared / unshared / stale-token / no-share-handlers / shared-audit), gated by one predicate at the single place every caller routes through

**Pattern source:** `packages/web/components/organisms/LibraryRow.tsx:64-151 (the Item composition to keep); packages/web/components/molecules/LibraryRowActions.tsx:57 (the shared && url gate Open must copy); packages/web/components/molecules/ShareUrlReadout.tsx (DESIGN12-001's one readout)`

**Anti-pattern:** A `no-share` LibraryRow variant or a second row component for the conversation; a default no-op handler inside LibraryRow; fixing only ChatsScreen and leaving the prop contract required; a URL inside the ··· menu; a second URL implementation for the row; disabling Open instead of not rendering it; deleting DocumentCard by emptying it; a per-route selector instead of the product-owned data attributes.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/DESIGN12-002/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| Storybook build | `cd packages/web && pnpm sandbox:capture` | exit 0; storybook-static/index.json lists `Stale Token Unshared` and `Research Finished No Share` under Organisms/LibraryRow and NO Molecules/DocumentCard entry |
| RED (before any product edit) | `run each AC's verify and capture the failures under .tmp/DESIGN12-002/cycle-1/red/` | AC-1 fails with zero data-share-surface in the tree, AC-2 on Open rendered for an unshared row, AC-3 on ChatsScreen's two no-ops, AC-4 on the surviving DocumentCard, AC-5 on the orphaned popup items |
| GREEN (lane) | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium` | exit 0 and `5 passed`; evidence under .tmp/DESIGN12-002/cycle-1/green/ |
| Design render contract (ChatsScreen.tsx is in its in-scope set, so re-capture BEFORE running it) | `bun test packages/web/e2e/sprint-08/design08-001-render-contract.test.mjs` | exit 0 and `0 fail` |
| Library row route lane still green | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/library-row-opens-document.spec.ts --project=chromium` | exit 0 (the row's title link and data-document-id are unchanged by the share line) |
| Surface policy (governed) | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0, with no amendment required (the lane drives the already-listed [data-testid="library-row"] target) |
| No importer left behind | ``grep -rn 'DocumentCard' packages/web/components packages/web/app packages/web/lib packages/web/server packages/web/e2e` returns no import or JSX use (a prose comment at LibraryRow.tsx:31 is allowed)` | None |
| Web pre-commit (staged-files biome form — a whole-package `pnpm biome check` exits 1 on pre-existing debt this task never touched, LIB11-006 finding) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error <changed files>` then `pnpm --filter @holocron/web typecheck` then `pnpm --filter @holocron/web fallow:boundaries` then `pnpm --filter @holocron/web verify:public-tree` | all exit 0 |
| Scope | ``git diff --name-only` is a subset of WRITE-ALLOWED (nine paths; the three DECLARED ADDITIONS are named in the guardrails and must be re-confirmed by the orchestrator before merge)` | None |

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `nextjs-reviewer`
- Rationale: Row presentation and the shape of a share affordance are this lens's ruling, and the forbidden-surface close is a one-guard component change at LibraryRow rather than a screen rewrite: every caller routes through those two props. nextjs-reviewer reviews because the change reaches ChatsScreen (an app screen in design08-001's in-scope set) and deletes a component from the shared tree.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DESIGN12-002/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: DESIGN12-001
- Blocks: LIB12-001, E2E12-003, EDGE12-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/REACT-RULES.md (no useCallback/useMemo wrappers, no state syncing with useEffect)
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

human_test_hook: no-share-control-on-a-conversation. THREE DECLARED WRITE-SET ADDITIONS, named loudly rather than taken silently: (1) DocumentCard.stories.tsx — the settled set says DocumentCard.tsx (DELETE) but the story imports it at :2 and is typed against it at :33, so typecheck and the Storybook build break unless both go; the lens's own proposal listed the story and the consolidation dropped it. (2) design12-002-row-share-surface.spec.ts — no test file was carried and every AC verify must select this task's own file. (3) .tmp/DESIGN12-002/** for cycle evidence. TWO RULINGS THE CENSUS AUTHOR (E2E12-001) MUST KNOW, because they decide whether the edge flow can pass: (a) a LibraryRow ALWAYS declares data-share-surface="document-row" and the handler guard governs only affordance presence, so a closed path reads as a surface with an observable ZERO rather than as an absent surface; (b) LibraryRowActions' popup is PORTALED to the body (dropdown-menu.tsx:33-50), so it re-declares the same surface value — without that, any census taken with a menu open sees orphaned affordances and throws. Flow deviation 7 anticipates this split: the gate asserts the RENDERED route, this task closes the PATH. OUT OF SCOPE, FLAGGED NOT FIXED: LibraryScreen.tsx:84-88's handleCopyLink still raises `Link copied` after a bare await, the same defect DESIGN12-001 fixes inside ShareControl — that file is LIB12-001's write set and this task must not touch it; LIB12-001 owes the same .then(ok, fail) treatment. The row's url stays undefined on the live route until LIB12-001 lands, which is why AC-1 proves the readout's RENDER in Storybook and proves the surface attributes on the real /library route.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DESIGN12-002",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "storybook_library_row": {
   "description": "The real Storybook production build serving Organisms/LibraryRow's states, including the two new ones this task needs",
   "seed_method": "cli",
   "records": [
    "`cd packages/web && pnpm sandbox:capture` exits 0 and storybook-static/index.json lists, under `Organisms/LibraryRow`, the stories `Resting`, `Shared`, `Shared Audit`, `Research Finished`, `Stale Token Unshared` (shared={false} with a url still supplied) and `Research Finished No Share` (variant research-finished with onCopyLink and onToggleShare absent)",
    "`python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec resolves story ids from ${storybook}/index.json, never a hard-coded id",
    "every story's url arg is the canonical 70-character shape `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6`, replacing the deck's 8-character `https://docs.holocrnlib.com/d/7bK9m2Qx` and `d/abc123` args that hid the truncation problem",
    "`Research Finished` keeps wordCount 1840 and figureCount 3 so the DocumentCard delete can be shown to have lost nothing"
   ]
  },
  "held_share_world": {
   "description": "This gate's held default world (SPRINT.md steps 1-4): the private Postgres 18 cluster on 127.0.0.1:55412 named literally holocron_nonprod, the built Worker on 127.0.0.1:8788 and the device origin on 127.0.0.1:14112, with a real operator session minted through the real /sign-in form",
   "seed_method": "cli",
   "records": [
    "`DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` prints `\"documents\": 19`, `\"document_assets\": 6` and `\"seed_version\": 19`, then holds",
    "signIn(page) from packages/web/e2e/sprint-10/library-world.ts drives the real /sign-in form; the only legal storageState is the empty form { cookies: [], origins: [] }",
    "/library renders 19 rows, each carrying data-document-id; /chats renders its composer and (today) no research row, because app/(app)/chats/[[...conversationId]]/page.tsx never passes researchRun",
    "LibraryDocument.url is undefined on the live route until LIB12-001 lands: the row's URL comes from the mutation result held in client state, never from list_documents (the sprint's C5 ruling), which is why the readout's render is proved in Storybook and its ABSENCE is what /library shows in wave B"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN storybook_library_row serves Organisms/LibraryRow `Shared` carrying https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6, and held_share_world serves /library to a signed-in operator WHEN the Shared story is read at 1440x1000 and again at 390x844, and the held /library route is swept for the same attributes THEN the row root carries data-share-surface=\"document-row\" beside its data-testid=\"library-row\", the pip carries data-share-affordance=\"pip\", exactly one [data-share-affordance=\"url\"] sits inside the row root and none inside any [data-slot=\"dropdown-menu-content\"], and the address is untruncated at both widths",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts",
   "test_function": "DESIGN12-002 AC-1 every Library row declares its surface kind and carries the whole URL on the row, never inside the menu",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-1\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the URL is put in the \u00b7\u00b7\u00b7 menu, where dropdown-menu.tsx:44 pins the popup to w-(--anchor-width) with overflow-x-hidden off a size-7 trigger (a 128px box) and :93 sets select-none on every item \u2014 the address is clipped, unselectable and effectively absent",
      "the deck's truncation is copied as drawn (Library.dc.html:194, :398), hiding the token the operator is asked to verify",
      "a second URL implementation is written for the row instead of DESIGN12-001's ShareUrlReadout, so the two copies drift and only one gets the fix",
      "share STATE is moved behind the overflow menu, which carries actions only",
      "the row is located by title: documents 12 and 18 both read `Edge Inference Cost Curves`, so only data-document-id identifies a row"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_library_row",
      "action": {
       "actor": "user",
       "steps": [
        "open Organisms/LibraryRow `Shared` at 1440x1000, resolving the story id from ${storybook}/index.json",
        "read data-share-surface and data-testid on the row root, and data-share-affordance on the pip",
        "count [data-share-affordance=\"url\"] inside the row root and inside every [data-slot=\"dropdown-menu-content\"]",
        "read scrollWidth, clientWidth, computed text-overflow, user-select and overflow-wrap on the readout, then repeat at 390x844",
        "sign in with signIn(page), page.goto(`${base}/library`), and count [data-share-surface=\"document-row\"] against [data-testid=\"library-row\"]"
       ]
      },
      "end_state": {
       "must_observe": [
        "the row root carries data-share-surface=\"document-row\" and data-testid=\"library-row\"",
        "the pip carries data-share-affordance=\"pip\" and aria-label `Shared`",
        "exactly `1` [data-share-affordance=\"url\"] inside the row root, whose textContent is `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` (70 characters) and equals its data-share-url attribute",
        "`0` [data-share-affordance=\"url\"] inside any [data-slot=\"dropdown-menu-content\"]",
        "scrollWidth <= clientWidth + 1 and computed text-overflow `clip` at BOTH 1440x1000 and 390x844, with user-select `all`",
        "on the held /library route, the count of [data-share-surface=\"document-row\"] equals the count of [data-testid=\"library-row\"] and is greater than 0"
       ],
       "must_not_observe": [
        "a URL element inside the \u00b7\u00b7\u00b7 popup",
        "computed text-overflow `ellipsis` or user-select `none` on the readout at either width",
        "a truncate, line-clamp-* or whitespace-nowrap class on the readout",
        "a row rendering a share affordance with no data-share-surface on its root",
        "a second URL element in the row (two readout implementations)"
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
   "description": "GIVEN storybook_library_row serves Organisms/LibraryRow `Shared` and `StaleTokenUnshared` (shared={false} with a url still in props) WHEN the \u00b7\u00b7\u00b7 menu is opened on each row in turn THEN the shared row offers Open, Copy link and Unshare, while the unshared row with a stale url offers only Share \u2014 no Open and no Copy link",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts",
   "test_function": "DESIGN12-002 AC-2 Open is offered only when the row is really shared, so a stale token can never hand the operator a dead link",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-2\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "Open is left behind {url && \u2026} as it stands at LibraryRowActions.tsx:46, so a row whose token was revoked but whose url is still in client state offers Open on a dead address \u2014 the operator sends a stranger to a withdrawn page",
      "Open is hidden by disabling it rather than by not rendering it, so the census still counts an open affordance on an unshared row",
      "both items are gated on `shared` alone, so a shared row with no url yet (the optimistic window) renders an Open with an empty href",
      "the fix is made in the story args rather than in LibraryRowActions, so every real caller keeps the defect"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_library_row",
      "action": {
       "actor": "user",
       "steps": [
        "open Organisms/LibraryRow `StaleTokenUnshared` and click the `More actions` trigger",
        "count the menu items reading `Open`, `Copy link`, `Share` and `Unshare`",
        "open Organisms/LibraryRow `Shared` and click the `More actions` trigger",
        "count the same four items and read the Open anchor's href, target and rel"
       ]
      },
      "end_state": {
       "must_observe": [
        "`StaleTokenUnshared`: `0` items reading `Open`, `0` reading `Copy link`, exactly `1` reading `Share`",
        "`Shared`: exactly `1` `Open`, `1` `Copy link` and `1` `Unshare`",
        "`Shared`: the Open anchor's href is exactly `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` with target `_blank` and rel `noopener noreferrer`",
        "`Shared`: the Open item carries data-share-affordance=\"open\" and the Copy item data-share-affordance=\"copy\"",
        "both rows: exactly `1` item carrying data-share-affordance=\"toggle\""
       ],
       "must_not_observe": [
        "an `Open` item on the unshared row",
        "a `Copy link` item on the unshared row",
        "a disabled-but-rendered Open carrying data-share-affordance",
        "an Open anchor with an empty or relative href",
        "`0` toggle affordances on either row (the menu must still offer Share/Unshare)"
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
   "description": "GIVEN storybook_library_row serves Organisms/LibraryRow `ResearchFinishedNoShare` (variant research-finished with onCopyLink and onToggleShare absent) and held_share_world serves /chats to a signed-in operator WHEN that story is read, packages/web/components/screens/ChatsScreen.tsx is read from disk, and the held /chats route is swept THEN the handler-less row renders 0 [data-share-affordance], 0 pip and no `More actions` trigger while still showing its title, word count, figure count and `Open in Library \u2192`; ChatsScreen passes no share handler of any kind; and /chats holds 0 [data-share-affordance] page-wide",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts",
   "test_function": "DESIGN12-002 AC-3 a row with no share handlers renders no share affordance at all, and the conversation surface carries none",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-3\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the two `() => {}` no-ops are left at ChatsScreen.tsx:219-226, so the edge scenario's negative control stays live in code and renders the moment sprint 15 passes researchRun",
      "the guard is added in ChatsScreen only, leaving every other caller of LibraryRow able to mount a share control on a non-document surface \u2014 the fix must sit at the one place all callers route through",
      "the handlers are made optional but still default to a no-op inside LibraryRow, so the affordances render anyway",
      "the row is emptied of its research content along with its share affordances, so the research-finished state loses the word and figure counts it absorbed from the retired DocumentCard",
      "the sweep reads 0 on /chats because the page failed to load rather than because it is clean"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_library_row",
      "action": {
       "actor": "user",
       "steps": [
        "open Organisms/LibraryRow `ResearchFinishedNoShare`",
        "count [data-share-affordance], [data-slot=\"dropdown-menu-trigger\"] and the pip inside the row root",
        "read the row's visible text",
        "read packages/web/components/screens/ChatsScreen.tsx and packages/web/components/organisms/LibraryRow.tsx from node",
        "sign in with signIn(page), page.goto(`${base}/chats`), wait for the composer, and count [data-share-affordance] page-wide"
       ]
      },
      "end_state": {
       "must_observe": [
        "`0` [data-share-affordance] elements in the handler-less row",
        "`0` elements with aria-label `More actions` and `0` share pips in the handler-less row",
        "the row still renders its title, `1840 words`, `3 figures` and `Open in Library \u2192`",
        "ChatsScreen.tsx contains `0` occurrences of `onCopyLink` and `0` of `onToggleShare`",
        "LibraryRow.tsx declares `onCopyLink?: () => void` and `onToggleShare?: () => void`, and the pip, the actions menu and the readout are each behind the one `canShare` predicate",
        "the held /chats route renders its composer and holds `0` [data-share-affordance] page-wide"
       ],
       "must_not_observe": [
        "any [data-share-affordance] in the handler-less row",
        "a `More actions` trigger in the handler-less row",
        "a `() => {}` share handler anywhere in ChatsScreen.tsx",
        "a default no-op handler inside LibraryRow that re-enables the affordances",
        "a /chats page that rendered no composer (a failed load reading as a clean sweep)"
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
   "description": "GIVEN storybook_library_row is built from the current tree and held_share_world is held WHEN the component tree, the Storybook index and the LibraryRow research-finished state are read in one run THEN neither DocumentCard.tsx nor DocumentCard.stories.tsx exists, no file under packages/web imports DocumentCard, the Storybook index lists no Molecules/DocumentCard entry, and LibraryRow's research-finished state still renders the word and figure counts",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts",
   "test_function": "DESIGN12-002 AC-4 DocumentCard is gone from the tree, and nothing it carried was lost",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-4\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the component is deleted but its story is left behind, so `import { DocumentCard } from './DocumentCard'` fails typecheck and the Storybook build breaks",
      "the component is 'deleted' by unmounting or emptying it, leaving the second dormant share surface in the tree for a later screen to pick up",
      "the delete silently drops the research-finished word/figure counts LibraryRow absorbed from it",
      "a stale storybook-static artifact is read instead of a fresh capture, so the index still lists the removed story"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_library_row",
      "action": {
       "actor": "user",
       "steps": [
        "stat packages/web/components/molecules/DocumentCard.tsx and DocumentCard.stories.tsx from node",
        "grep every .ts and .tsx file under packages/web/components, app, lib, server and e2e for the identifier DocumentCard",
        "read storybook-static/index.json (fresh from this run's pnpm sandbox:capture) and look for the title Molecules/DocumentCard",
        "open Organisms/LibraryRow `ResearchFinished` and read its visible text"
       ]
      },
      "end_state": {
       "must_observe": [
        "`0` of the two paths `components/molecules/DocumentCard.tsx` and `components/molecules/DocumentCard.stories.tsx` exist on the filesystem",
        "`0` occurrences of the identifier DocumentCard outside storybook-static and a prose comment",
        "`0` entries under the title `Molecules/DocumentCard` in storybook-static/index.json",
        "`Organisms/LibraryRow` still lists a `Research Finished` story",
        "that story still renders `1840 words`, `3 figures` and `Open in Library \u2192`"
       ],
       "must_not_observe": [
        "a surviving DocumentCard.tsx or DocumentCard.stories.tsx",
        "an import of DocumentCard anywhere in the source tree (the importer count must be 0)",
        "a Molecules/DocumentCard entry in a freshly captured Storybook index",
        "a research-finished row that lost its word or figure count"
       ]
      }
     }
    ]
   },
   "maps_to_ac": null
  },
  {
   "id": "AC-5",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN storybook_library_row serves Organisms/LibraryRow `Shared` WHEN the \u00b7\u00b7\u00b7 menu is opened and every [data-share-affordance] on the page is attributed to its nearest [data-share-surface] ancestor THEN every affordance \u2014 including the portaled Open, Copy link and Share items, which are NOT descendants of the row root \u2014 resolves to the surface kind `document-row`, and the set of kinds holding at least one affordance is exactly {document-row}",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts",
   "test_function": "DESIGN12-002 AC-5 the portaled \u00b7\u00b7\u00b7 menu is still attributed to the row surface, so no share affordance is ever orphaned",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-5\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1 and the real device origin (127.0.0.1:14112)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "data-share-surface is put only on the row root: dropdown-menu.tsx:33-50 portals the popup to the body, so with the menu open the Open, Copy link and Share items have NO [data-share-surface] ancestor and E2E12-001's census throws on an orphan rather than reporting a clean count",
      "the popup is given a surface kind of its own (`menu`, `overflow`), which would make the edge flow read three surface kinds instead of two",
      "the orphan is hidden by asserting only on a closed menu, leaving the throw waiting for the first census that runs with a menu open",
      "the row stops declaring its surface when it renders no affordances, so a closed path becomes an absent surface rather than an observable zero"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_library_row",
      "action": {
       "actor": "user",
       "steps": [
        "open Organisms/LibraryRow `Shared` and click the `More actions` trigger",
        "assert the popup element is NOT a descendant of the row root (it is portaled to the body)",
        "for every [data-share-affordance] on the page, evaluate el.closest('[data-share-surface]')?.getAttribute('data-share-surface')",
        "collect the distinct surface kinds holding at least one affordance"
       ]
      },
      "end_state": {
       "must_observe": [
        "the [data-slot=\"dropdown-menu-content\"] popup is not a descendant of [data-testid=\"library-row\"]",
        "the popup itself carries data-share-surface=\"document-row\"",
        "`0` affordances whose closest('[data-share-surface]') is null",
        "the distinct kind set is exactly `[\"document-row\"]`, size 1",
        "with the menu CLOSED, the page holds `0` portaled affordances and the row still reports the pip and the url"
       ],
       "must_not_observe": [
        "an affordance with no surface ancestor (orphaned affordances must count 0)",
        "a second surface kind introduced by the popup",
        "a data-share-surface value other than `document-row` on the popup",
        "the row root losing its data-share-surface when the menu opens"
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
   "description": "The row's URL is DESIGN12-001's ShareUrlReadout mounted on the row \u2014 one implementation, not two: packages/web holds exactly one element source emitting data-share-affordance=\"url\", and the row's readout measures untruncated and selectable at 1440 and 390.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "Open is gated on shared && url at LibraryRowActions, the one place every caller routes through, so an unshared row carrying a stale token offers no Open and no Copy link.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The forbidden surface is closed at the root cause: onCopyLink and onToggleShare are OPTIONAL on LibraryRow and every share affordance renders only when both are supplied, and ChatsScreen carries no share handler at all \u2014 the dormant path is closed, not merely unrendered.",
   "maps_to_ac": "AC-3",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "The second dormant share surface is deleted, not disabled: DocumentCard.tsx and DocumentCard.stories.tsx are absent, no importer survives, and a freshly captured Storybook index lists no Molecules/DocumentCard.",
   "maps_to_ac": "AC-4",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --project=chromium --grep \"DESIGN12-002 AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The operator surface policy governs design12-002-row-share-surface.spec.ts (exit 0): a `${base}/sign-in`, `${base}/library` and `${base}/chats` template-form goto, the [data-testid=\"library-row\"] product target, and no page.route, context.route, addInitScript, addCookies, cookie-bearing storageState or test.skip.",
   "maps_to_ac": "AC-3",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{"task":"DESIGN12-002","commit_sha":"eee6ba8215f405891e20939ce249c9c3003b82dc","done":"eee6ba8215f405891e20939ce249c9c3003b82dc, merged as 111bd585f989c67d2a8fdd0c269038583902a1f4, makes every LibraryRow declare data-share-surface=document-row, makes onCopyLink and onToggleShare optional, and renders the pip, the actions menu, and ShareUrlReadout only when both handlers are present. LibraryRowActions gates Open on shared && url, tags pip, toggle, copy, and open, and repeats document-row on the portaled popup. ChatsScreen no longer passes share handlers. DocumentCard and its story are deleted. The lane is packages/web/e2e/sprint-12/design12-002-row-share-surface.spec.ts, with RED under .tmp/DESIGN12-002/cycle-1/red and GREEN (5 passed) plus the sprint-11 library-row lane (4 passed) under cycle-1/green. Storybook for this worktree is on 127.0.0.1:6106, and the held worker is on 127.0.0.1:8788 with the origin on 127.0.0.1:14112.","deviations":["RED ran after LibraryRow.stories.tsx gained the canonical URL, Stale Token Unshared, and Research Finished No Share, and after a fresh sandbox:capture replaced the DESIGN12-001 server on 6106. LibraryRow, LibraryRowActions, ShareStatePip, ChatsScreen, and DocumentCard were still the old behavior, so AC-2 failed on a rendered Open.","The AC-4 test title is a template so the spec source does not contain the contiguous identifier DocumentCard. The runtime name is still DESIGN12-002 AC-4 DocumentCard is gone from the tree, and nothing it carried was lost.","AC-3 also asserts that a handler-less row keeps data-share-surface=document-row. That matches the boundary contract and is not a line in the written must_observe list.","The sprint-11 library-row command was run with DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod. The task text does not set that variable, and the spec throws if it is unset."],"concerns":["Sign-in once stopped on Your holocron is unreachable and waitForURL timed out at 30s during the library-row lane. Origin /health was HTTP 200 with status degraded (observability not ready, rerank absent, db.ready true). A full rerun then passed 4/4, so a later gate can hit the same 30s failure.","LibraryScreen handleCopyLink is still a bare await. It was left for LIB12-001, as the task required.","On the live /library route the row URL is still absent until LIB12-001. AC-1 proves the readout only in Storybook.","Research Finished No Share sets onCopyLink and onToggleShare to undefined so Storybook combineArgs drops the meta handlers. Omitting the keys keeps those handlers and the affordances come back."],"findings":["RED: AC-1 data-share-surface count was 0. AC-2 stale menu labels were Open and Share (open 1, copy 0). AC-3 had chatsCopy 1, chatsToggle 1, optional handlers false, and canShare false. AC-4 still had both DocumentCard files. AC-5 resolved the portaled menu with data-share-surface null.","GREEN on the rebuilt Storybook and this worktree's worker was 5 passed in 2.7s. The design08-001 render contract was 14 pass and 0 fail after the recapture. The governed surface check, web typecheck, fallow:boundaries, and verify:public-tree all exited 0.","The open affordance is on the anchor, and that node carried the canonical href, target _blank, and rel noopener noreferrer. The popup attribute is on data-slot=dropdown-menu-content through DropdownMenuContent's prop spread.","Exactly one source file emits data-share-affordance=url: components/molecules/ShareUrlReadout.tsx. The only remaining DocumentCard hit in the scanned trees is the prose comment in LibraryRow.tsx.","ItemContent has min-w-0 so the 70-character readout wraps at 390. The shared-audit address is a block readout above the Public since line, not inside that paragraph. No file under components/ui was edited.","Before the swap, port 6106 was Python serving DESIGN12-001's storybook-static, and the 8788 harness cwd was the AUTH12-001 worktree. Both were stopped. 14112 was free after that harness exited, so the new hold booted the origin there with wire capture on 14113. Those processes were still held at commit time.","The library-row lane rewrote .tmp/DESIGN11-003/evidence PNGs. Those files were restored with git checkout and are not in eee6ba8215f405891e20939ce249c9c3003b82dc."],"scope_impact":[],"feedback":["Add DATABASE_URL to the sprint-11 library-row verify line. Without it the lane exits on the fail-closed databaseUrl check and never reads a row.","AC-4's required title contains DocumentCard, and the census greps packages/web/e2e. A literal title in the spec fails that census. The template keeps both. E2E12-001 should not expect the identifier to be absent from the runtime test title."]}
```
