# DESIGN12-001 — ShareControl becomes the one share surface: Public link label, one selectable untruncated URL readout, useId, and a real failed-write state

> Sprint: [`sprint-12-one-document-one-link-verified-before-it-is-sent`](./SPRINT.md) · Sequence: 12 · Wave: A
> AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer
> POINTS: 3 · TYPE: DESIGN · PRIORITY: P0
> Status: ✅ Completed

Commit: 5f474e65e9005547fce18e9231b9302560cb44ff
> PROPOSED-BY: frontend-designer · TDD_MODE: red_first · RED_GREEN_REQUIRED: yes
> Validated: flow-closure exit 0 · validate_scenario zero violations · projection invariant PASS

AGENT: planner=frontend-designer | implementer=frontend-designer | reviewer=nextjs-reviewer

## BACKGROUND

**Problem.** The one component that can present a share URL has no accessible name, renders the URL only as an anchor href, carries a hardcoded DOM id, raises its copy confirmation beside an un-caught await, renders an in-flight write and a sleeping device as identical pixels, and is labelled with a literal that two landed sprint-11 assertions count to zero in the server HTML of the route it is about to be mounted on.

**Why it matters.** UC-SHARE-01's promise is that the operator verifies the link BEFORE he sends it. A URL he cannot read whole, cannot select, cannot tell was actually copied, and a switch a screen reader cannot name, is the promise missed at the last inch — and a `Share publicly` label turns sprint 11's locked gate red the moment LIB12-002 mounts the island.

**Current.** Observed at HEAD 4f2cb6699. ShareControl.tsx:66 is the tree's ONE occurrence of `Share publicly`; :64 binds htmlFor="share-toggle" to Base UI's non-labelable <span role="switch">, so getByRole('switch', { name }) resolves nothing; :76 hardcodes that id; :56-59 awaits navigator.clipboard.writeText bare and then raises `Link copied`, so a rejected write is an unhandled rejection under a success toast; :75 disables on pending || deviceAsleep against a switch.tsx:19 that styles only checked/unchecked/disabled; :91 renders the URL solely as an anchor href, never as text. ProvenanceHeader.tsx:20-21 still advertises the `action` slot the PRD names and sprint 11 forbids, and ProvenanceHeader.stories.tsx:35-36 fills it. The component is mounted nowhere: its only live reference is its own story.

**Desired.** One ShareControl, many states. A switch named `Public link` (useId-derived id, aria-labelledby the FieldTitle), a plain-span ShareUrlReadout sibling of FieldLabel carrying the whole 70-character address in font-mono [overflow-wrap:anywhere] select-all with data-share-affordance="url" and data-share-url, a Spinner (role="status", `Updating the public link`) that separates an in-flight write from a sleeping device, a copy that confirms `Link copied` only in writeText's fulfilment handler and names its failure `Couldn't copy the link` on rejection, and a ProvenanceHeader with the dead action slot deleted.

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST render the label `Public link`
- MUST: MUST give the one [role="switch"] that exact accessible name from a useId()-derived binding
- MUST: MUST render the complete shareUrl verbatim in a ShareUrlReadout that is a SIBLING of FieldLabel
- MUST: MUST raise `Link copied` only inside navigator.clipboard.writeText's fulfilment handler, with `Couldn't copy the link` (toast.add({ type: 'error', priority: 'high' })) in the rejection handler
- NEVER: NEVER mount anything inside [data-testid="document-reading-column"] or [data-provenance-band]
- NEVER: never write DocumentScreen.tsx, playwright.config.ts, .spec/e2e-policy/**, or DESIGN12-002's row files
- NEVER: never npm-install shadcn/ui or AI Elements (both are Open Code, edited in place)
- NEVER: never truncate the URL with truncate, line-clamp, whitespace-nowrap or text-overflow: ellipsis
- NEVER: never use a sonner-style toast(...) call or toast.promise for the clipboard write
- STRICTLY: STRICTLY one ShareUrlReadout component for both mounts
- STRICTLY: STRICTLY one useId() call per ShareControl instance
- STRICTLY: STRICTLY the existing Base UI toast manager and the existing components/ui/spinner.tsx
- STRICTLY: STRICTLY no new primitive, no new toast component, no wrapper abstraction with a single call site

## SPECIFICATION

**Objective:** Make ShareControl the one share surface a document has: correctly named, fully legible, honestly confirmed, and safe to mount outside the reading column — and delete the dead ProvenanceHeader slot that keeps inviting the mount sprint 11 forbids.

**Success state:** The five ACs pass against the real Storybook production build in real chromium with real clipboard permissions and against the held stack's real /library/<doc7> route; `Share publicly` is gone from the product tree and `Public link` is counted positively in a landed spec; sprint 11's lib11-003-document-states.test.mjs, document-screen-states.spec.ts and reading-column-parity.spec.ts stay green on the same build; LIB12-002 (wave D) can mount ShareControl with no further component change, and gate steps 14, 15, 17 and 20 then read the values this task fixed.

## FIXTURES (shared seed data — scenarios reference these by `start_ref`)

- **storybook_share_control** (cli): The real Storybook production build over the real components, serving Molecules/ShareControl (Off, On, Writing, DeviceAsleep) and Molecules/ShareUrlReadout (Default, Narrow), with the app's globals.css and the real <Toaster> as a decorator
  - `cd packages/web && pnpm sandbox:capture` exits 0 (storybook build --quiet --output-dir storybook-static) and storybook-static/index.json lists, under title `Molecules/ShareControl`, the stories `Off`, `On`, `Writing` and `Device Asleep`, and under `Molecules/ShareUrlReadout` the stories `Default` and `Narrow`
  - `python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec resolves story ids from ${storybook}/index.json (never a hard-coded id) and opens `iframe.html?id=<id>&viewMode=story`
  - every story's url arg is the canonical 70-character shape `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` (30 characters of https://docs.holocrnlib.com/d/ plus mcp- plus a 36-character uuid) — never the deck's 8-character `7bK9m2Qx`, which is how the ellipsis mistake survives
  - `Writing`'s onToggle returns a promise that never settles, so the in-flight state is observable; `Device Asleep` sets deviceAsleep
  - the ShareControl stories are wrapped in the app's real <Toaster> (components/ui/toast), the same decorator pattern LIB11-006 landed at DocumentScreen.stories.tsx:139-155
- **clipboard_context** (ui_flow): A chromium context with clipboard-read and clipboard-write granted for the Storybook origin, the clipboard pre-seeded with a sentinel, and a second page available to steal focus for the real rejection leg
  - `context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: process.env.E2E_STORYBOOK_URL })` before navigation
  - after load, `navigator.clipboard.writeText('design12-001-sentinel')` through page.evaluate: a real clipboard write that is the start signature
  - the rejection leg is REAL, not stubbed: a second page of the same context is brought to front so the story page's document.hasFocus() is false, and the copy is triggered with dispatchEvent('click') so the page is not re-focused; chromium's navigator.clipboard.writeText then rejects with NotAllowedError on its own
- **held_share_world** (cli): This gate's held default world (SPRINT.md steps 1-4): the private Postgres 18 cluster on 127.0.0.1:55412 with a database named literally holocron_nonprod, the built Worker on 127.0.0.1:8788 and the device origin on 127.0.0.1:14112, with a real operator session minted through the real /sign-in form
  - `DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` prints `"documents": 19`, `"document_assets": 6` and `"seed_version": 19`, then holds
  - `(cd packages/web && npx wrangler d1 migrations apply DB --local)` has been applied once, so the real /sign-in form has a user table to authenticate against
  - signIn(page) from packages/web/e2e/sprint-10/library-world.ts drives the real form; the only legal storageState is the empty form { cookies: [], origins: [] }
  - document 00000000-0000-4000-8000-b00000000007 (`E2E Document 7 (academic)`) is the route subject and is located by id, never by title (documents 12 and 18 share one title)

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — the switch is named Public link and the literal Share publicly is gone from the product tree

**GIVEN** storybook_share_control serves Molecules/ShareControl and held_share_world holds the gate's default seed on the private 55412 cluster  
**WHEN** the On story is opened at 1440x1000 and packages/web/components and packages/web/app are read from disk in the same run  
**THEN** one [role="switch"] resolves the accessible name `Public link`, the story's rendered text carries `Public link` exactly once and `Share publicly` zero times, and the literal `Share publicly` occurs 0 times in the whole product tree

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-001-share-control.spec.ts` |
| Test function | `DESIGN12-001 AC-1 the switch is named Public link and the literal Share publicly is gone from the product tree` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-1"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)
- **negative control** — would fail if:
  - the rename is a static story-args or comment edit while FieldTitle still reads `Share publicly` (ShareControl.tsx:66, the tree's ONE occurrence today), so lib11-003-document-states.test.mjs:846,879 fails the moment LIB12-002 mounts the island into the server HTML of /library/<id>
  - the accessible name is left to htmlFor="share-toggle" (ShareControl.tsx:64), which binds a <label> to Base UI's non-labelable <span role="switch">: getByRole('switch', { name: 'Public link' }) resolves 0 elements and only a bare getByRole('switch') finds it
  - the name is supplied by aria-label carrying a DIFFERENT string from the visible FieldTitle, so the operator hears one label and reads another
  - the count for the new literal is asserted nowhere in a landed spec and lives only in gate step 17's record line, leaving sprint 11's now-vacuous `Share publicly` assertion as the only guard
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_share_control` · actor: user
  - step: open Molecules/ShareControl story `On` in clipboard_context at 1440x1000, resolving the story id from ${storybook}/index.json (never a hard-coded id)
  - step: read the accessible name of the one [role="switch"] with getByRole('switch', { name: 'Public link' })
  - step: count the literals `Public link` and `Share publicly` in document.body.innerText
  - step: read every file under packages/web/components and packages/web/app from node in the same spec and count the literal `Share publicly`
  - must_observe: `1` element matching getByRole('switch', { name: 'Public link' })
  - must_observe: `1` occurrence of the literal `Public link` in the story's rendered text
  - must_observe: `0` occurrences of the literal `Share publicly` in the story's rendered text
  - must_observe: `0` occurrences of the literal `Share publicly` across packages/web/components/**/*.tsx and packages/web/app/**/*.tsx
  - must_observe: the switch's accessible name is byte-equal to the visible FieldTitle text `Public link`
  - must_not_observe: a [role="switch"] with no accessible name (the htmlFor-to-span binding)
  - must_not_observe: the literal `Share publicly` anywhere in the rendered story or the product tree
  - must_not_observe: an aria-label whose text differs from the visible FieldTitle
  - must_not_observe: `2` or more elements matching [role="switch"] in one story (a duplicated hardcoded id)

</details>

### AC-2 — the whole 70-character URL is legible and selectable at 1440 and at 390, and the readout is a sibling of FieldLabel

**GIVEN** storybook_share_control serves Molecules/ShareControl `On` and Molecules/ShareUrlReadout `Default` and `Narrow`, both carrying https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6  
**WHEN** each story is read at 1440x1000 and again at 390x844 and the readout's box, computed style and DOM ancestry are measured  
**THEN** scrollWidth <= clientWidth + 1 at BOTH widths, computed text-overflow is never `ellipsis`, computed user-select is `all`, textContent is the full 70 characters and equals the data-share-url attribute, and the element has no [data-slot="field-label"] ancestor

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-001-share-control.spec.ts` |
| Test function | `DESIGN12-001 AC-2 the whole 70-character URL is legible and selectable at 1440 and at 390, and the readout is a sibling of FieldLabel` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-2"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)
- **negative control** — would fail if:
  - the deck's truncation is adopted as drawn (designs/concepts/Library.dc.html:194,:398 overflow:hidden; text-overflow:ellipsis; white-space:nowrap), which was drawn against an 8-character token and hides exactly the part of the 70-character string the operator is asked to verify
  - the readout lands INSIDE FieldLabel, where ui/label.tsx:12's select-none defeats select-all and a click inside the label's activation region toggles share
  - a readonly Input is used instead of a plain span: input.tsx:12 is a fixed h-8 single line and an <input> cannot wrap, so the string scrolls and visually truncates
  - Field keeps orientation="horizontal" (field.tsx:60 flex-row items-center) with the readout as a third flex-row child, so a 70-character unbreakable string has no line to wrap into and overflows its row
  - the URL is asserted on textContent only, which stays byte-complete under an ellipsis, so a static truncated render passes
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_share_control` · actor: user
  - step: open Molecules/ShareControl `On` at 1440x1000 and read the single [data-share-affordance="url"] element
  - step: read scrollWidth, clientWidth, getComputedStyle().textOverflow, .userSelect, .overflowWrap and .whiteSpace on it
  - step: read textContent and the data-share-url attribute
  - step: evaluate el.closest('[data-slot="field-label"]')
  - step: set the viewport to 390x844 and re-read the same box and computed values
  - step: click the readout's text and re-read the switch's aria-checked
  - must_observe: scrollWidth <= clientWidth + 1 at 1440x1000
  - must_observe: scrollWidth <= clientWidth + 1 at 390x844
  - must_observe: computed text-overflow is `clip` and never `ellipsis` at both widths
  - must_observe: computed user-select is `all` and overflow-wrap is `anywhere` at both widths
  - must_observe: textContent is exactly `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` (70 characters) and equals the data-share-url attribute byte for byte
  - must_observe: el.closest('[data-slot="field-label"]') is `null`
  - must_observe: the switch's aria-checked is unchanged after clicking the readout's text
  - must_not_observe: computed text-overflow `ellipsis` at either width
  - must_not_observe: scrollWidth greater than clientWidth + 1 at either width
  - must_not_observe: computed user-select `none` (the readout inside a Label)
  - must_not_observe: a `truncate`, `line-clamp-*` or `whitespace-nowrap` class on the readout
  - must_not_observe: the switch's aria-checked flipping because the readout sits in the label's activation region
  - must_not_observe: an <input> or <textarea> element carrying the URL

</details>

### AC-3 — Copy writes the exact URL and confirms only on fulfilment; a rejected write names the failure and leaves the clipboard alone

**GIVEN** storybook_share_control serves Molecules/ShareControl `On` inside the app's real <Toaster> and clipboard_context holds the sentinel `design12-001-sentinel`  
**WHEN** Copy link is activated once with the document focused, then the sentinel is re-seeded, a second page of the same context is brought to front, and Copy link is activated again on the now-unfocused document  
**THEN** the first activation puts https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6 on the clipboard with exactly one `Link copied` toast, and the second raises no `Link copied` at all but exactly one error toast reading `Couldn't copy the link` while the clipboard still holds the sentinel

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-001-share-control.spec.ts` |
| Test function | `DESIGN12-001 AC-3 Copy writes the exact URL and confirms only on fulfilment; a rejected write names the failure and leaves the clipboard alone` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-3"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)
- **negative control** — would fail if:
  - the confirmation is raised beside the write rather than inside navigator.clipboard.writeText's fulfilment handler (ShareControl.tsx:56-59's bare await), so a rejected write still shows `Link copied` and an unhandled rejection
  - the failure path is an empty rejection handler, so the operator presses Copy, sees nothing at all, and cannot tell a dead button from a refused write (the LIB11-006 handoff's named UX dead end)
  - the error is raised with a sonner-style toast(...) call, which under this Base UI manager silently does nothing (components/ui/toast.tsx:16 createToastManager)
  - toast.promise is used for the ~1ms clipboard write: it requires all three of loading/success/error and RE-THROWS, so it flashes a loading toast and still leaves an unhandled rejection
  - the second activation is run on a focused page, so navigator.clipboard.writeText resolves and the failure leg proves nothing
- **evidence**: stdout (capture required: True)
- **case 1** — start `clipboard_context` · actor: user
  - step: open Molecules/ShareControl `On` (the story is wrapped in the app's real <Toaster>) and seed `design12-001-sentinel` through navigator.clipboard.writeText
  - step: click [data-share-affordance="copy"] once and read navigator.clipboard.readText()
  - step: count [data-slot="toast"] elements and read their titles
  - step: re-seed the sentinel, open a second page in the SAME context and bringToFront() it
  - step: assert document.hasFocus() is false on the ShareControl page
  - step: dispatchEvent('click') on [data-share-affordance="copy"] (a dispatch, never a real click, so the page is not re-focused)
  - step: bring the ShareControl page back to front and read navigator.clipboard.readText()
  - must_observe: the clipboard reads exactly `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` after the first activation
  - must_observe: exactly `1` [data-slot="toast"] reading `Link copied` after the first activation
  - must_observe: document.hasFocus() is `false` on the ShareControl page at the moment of the second activation
  - must_observe: `0` toasts reading `Link copied` raised by the second activation
  - must_observe: exactly `1` toast reading `Couldn't copy the link`, carrying the error [data-slot="toast-icon"] (toast.tsx:154-156 OctagonXIcon text-destructive)
  - must_observe: the clipboard still reads `design12-001-sentinel` after the second activation
  - must_not_observe: a `Link copied` toast after the rejected write
  - must_not_observe: an empty clipboard after either activation
  - must_not_observe: silence after the rejected write (0 toasts of any kind)
  - must_not_observe: the sentinel replaced by the URL after the rejected write
  - must_not_observe: a document.hasFocus() of true at the second activation (a vacuous failure leg)

</details>

### AC-4 — a write in flight and a sleeping device are two different states on one control, not the same grey switch

**GIVEN** storybook_share_control serves Molecules/ShareControl `Writing` (whose onToggle returns a promise that never settles) and `DeviceAsleep`  
**WHEN** the switch is toggled in `Writing`, and `DeviceAsleep` is read as it renders  
**THEN** `Writing` shows exactly one [data-slot="spinner"] with role="status" and the accessible name `Updating the public link` beside a disabled switch under the normal sentence, while `DeviceAsleep` shows zero spinners beside a disabled switch under the sentence naming the device

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-001-share-control.spec.ts` |
| Test function | `DESIGN12-001 AC-4 a write in flight and a sleeping device are two different states on one control, not the same grey switch` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-4"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)
- **negative control** — would fail if:
  - disabled={pending || deviceAsleep} is kept with no second token: switch.tsx:19 styles only data-checked / data-unchecked / data-disabled, so the in-flight write and the sleeping device render as IDENTICAL pixels (the DOM is unchanged between the two states) and the operator cannot tell `writing` from `device away`
  - the in-flight state is drawn with a new bespoke spinner instead of the registry's already-copied components/ui/spinner.tsx (role="status")
  - the spinner renders permanently (a decorative loop) rather than only while the toggle promise is unsettled
  - the asleep copy is dropped, so the two states differ only by a colour the assertion cannot read
- **evidence**: stdout (capture required: True)
- **case 1** — start `storybook_share_control` · actor: user
  - step: open Molecules/ShareControl `Writing` and click the [role="switch"]
  - step: count [data-slot="spinner"] elements, read their role and accessible name, and read the switch's data-disabled and the FieldDescription text
  - step: open Molecules/ShareControl `DeviceAsleep` and read the same four values
  - step: open Molecules/ShareControl `On` (settled, awake) and read the same four values
  - must_observe: `Writing`: exactly `1` [data-slot="spinner"] with role="status" and accessible name `Updating the public link`
  - must_observe: `Writing`: the switch carries data-disabled and the description reads `Anyone with the link can read this. Turning it off stops the link within 60 seconds.`
  - must_observe: `DeviceAsleep`: `0` [data-slot="spinner"] elements, the switch carries data-disabled, and the description reads `Your holocron is asleep — sharing can't be confirmed right now.`
  - must_observe: `On`: `0` spinners and a switch with NO data-disabled
  - must_observe: the (spinnerCount, descriptionText) pair differs between `Writing` and `DeviceAsleep`
  - must_not_observe: an identical (spinnerCount, descriptionText) pair in `Writing` and `DeviceAsleep`
  - must_not_observe: a spinner still present in `On` after the write settles
  - must_not_observe: `1` or more spinners in `DeviceAsleep` (the asleep state must hold 0)
  - must_not_observe: an enabled switch while the toggle promise is unsettled (a second press racing the first write)

</details>

### AC-5 — ProvenanceHeader offers no share slot, and the reading column and the band stay free of share affordances on the real route

**GIVEN** held_share_world is held on the private 55412 cluster and the operator has signed in through the real /sign-in form  
**WHEN** /library/00000000-0000-4000-8000-b00000000007 is opened as the operator and packages/web/components/molecules/ProvenanceHeader.tsx is read from disk in the same run  
**THEN** the band renders with 0 [role="switch"], 0 buttons and 0 [data-share-affordance], the reading column holds 0 of each, and the `action` prop and its comment are gone from ProvenanceHeader's source

| Field | Value |
|---|---|
| Primary | `False` |
| Flow ref | `None` |
| Test file | `packages/web/e2e/sprint-12/design12-001-share-control.spec.ts` |
| Test function | `DESIGN12-001 AC-5 ProvenanceHeader offers no share slot, and the reading column and the band stay free of share affordances on the real route` |
| Tier | `e2e` |
| Verification service | real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod) |
| Surface policy | `.spec/e2e-policy/operator-shell-surface.json` |
| Verify | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-5"` |

<details><summary>SCENARIO</summary>

- **tier**: visible · **topology**: single-node · **test tier**: e2e · **service**: real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)
- **negative control** — would fail if:
  - the dead `action` slot (ProvenanceHeader.tsx:20-21) is left in place, so the PRD's stale built-components table keeps inviting the blocked mount that document-screen-states.spec.ts:302-307 and reading-column-parity.spec.ts:171-181,437-440 both fail
  - the prop is deleted but the AuthedWithShareControl story that passes it is left behind, so `satisfies Meta<typeof ProvenanceHeader>` stops typechecking and the Storybook build breaks
  - a share affordance is mounted inside [data-testid="document-reading-column"] or [data-provenance-band], which turns sprint 11's LOCKED core flow red on its byte-pinned PIN_33 record
  - the placement ruling is left as a comment rather than asserted as a DOM fact on the real route
- **evidence**: stdout (capture required: True)
- **case 1** — start `held_share_world` · actor: user
  - step: sign in through the real /sign-in form with signIn(page) from packages/web/e2e/sprint-10/library-world.ts
  - step: page.goto(`${base}/library/00000000-0000-4000-8000-b00000000007`) and wait for [data-testid="document-reading-column"]
  - step: count [role="switch"], getByRole('button') and [data-share-affordance] inside [data-provenance-band]
  - step: count [role="switch"] and [data-share-affordance] inside [data-testid="document-reading-column"]
  - step: read packages/web/components/molecules/ProvenanceHeader.tsx and packages/web/components/molecules/ProvenanceHeader.stories.tsx from node
  - must_observe: `1` [data-provenance-band] on the page
  - must_observe: `0` [role="switch"], `0` buttons and `0` [data-share-affordance] inside [data-provenance-band]
  - must_observe: `0` [role="switch"] and `0` [data-share-affordance] inside [data-testid="document-reading-column"]
  - must_observe: ProvenanceHeader.tsx contains no `action` identifier and no `ShareControl` mention
  - must_observe: ProvenanceHeader.stories.tsx exports no `AuthedWithShareControl` story
  - must_not_observe: an `action` prop or a React.ReactNode slot in ProvenanceHeaderProps
  - must_not_observe: any [data-share-affordance] under the reading column or the band (both must read 0)
  - must_not_observe: a [role="switch"] under either root
  - must_not_observe: a story still passing `action` to ProvenanceHeader

</details>

## TEST CRITERIA

| ID | Statement | Maps to | Type | Verify |
|---|---|---|---|---|
| TC-1 | The rename is a product-tree fact, not a story edit: `Share publicly` occurs 0 times under packages/web/components and packages/web/app, and the one [role="switch"] resolves the accessible name `Public link` — sprint 12's own count for the new literal, landed in a spec rather than only in gate step 17's record line. | AC-1 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-1"` |
| TC-2 | The URL readout is one component used by both mounts and never a child of FieldLabel: ShareUrlReadout.tsx is the only element in packages/web carrying data-share-affordance="url", and its measured box is untruncated and selectable at 1440 and 390. | AC-2 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-2"` |
| TC-3 | The confirmation is bound to the write's fulfilment handler and the rejection path names the failure: a real NotAllowedError from the real clipboard API (an unfocused document, no stub, no interception) raises `Couldn't copy the link` and never `Link copied`. | AC-3 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-3"` |
| TC-4 | Pending and device-asleep are separable by an assertion, not by a colour: the (spinnerCount, descriptionText) pair differs between the `Writing` and `DeviceAsleep` states of the one component. | AC-4 | e2e | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep "DESIGN12-001 AC-4"` |
| TC-5 | The operator surface policy governs design12-001-share-control.spec.ts (exit 0): a `${base}/sign-in` and `${base}/library/<id>` template-form goto, the [data-testid="document-reading-column"] product target, and no page.route, context.route, addInitScript, addCookies, cookie-bearing storageState or test.skip — the Storybook origin arrives only as process.env.E2E_STORYBOOK_URL. | AC-5 | integration | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` |

## READING LIST (canonical pattern first)

- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md` :steps 14, 15, 17, 19, 20 — the four records and the by-hand look this component's values feed
- `.spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/human-flows.json` :flow UC-SHARE-01/publish-copy-and-see-the-recipient-s-actual-page — the LEGIBILITY, AC-2 and CO-EXISTENCE paragraphs this task must satisfy verbatim
- `packages/web/components/molecules/ShareControl.tsx` :whole file — the component as it stands: :64 the dead htmlFor, :66 the forbidden literal, :75 the collapsed disabled state, :56-59 the bare await, :91 the URL as an href only
- `packages/web/components/ui/switch.tsx` :14-29 — Base UI SwitchRoot renders <span role="switch">, not a button, and styles only data-checked / data-unchecked / data-disabled
- `packages/web/components/ui/label.tsx` :7-18 — the select-none that makes a URL inside FieldLabel unselectable, and the label activation region that would turn selecting it into a toggle
- `packages/web/components/ui/field.tsx` :53-72 (orientation variants), :175-224 (FieldError, role="alert") — why the readout needs a vertical Field rather than a third flex-row child
- `packages/web/components/ui/toast.tsx` :16 (createToastManager), :139-172 (the error icon), :173-192 (ToastList) — toast.add is the only call that works; a sonner-style toast(...) silently does nothing
- `packages/web/components/ui/spinner.tsx` :4-13 — the registry's role="status" spinner, the answer to switch.tsx having no pending token
- `packages/web/components/molecules/ProvenanceHeader.tsx` :20-21, 66 — the dead action slot and its render site
- `packages/web/components/molecules/ProvenanceHeader.stories.tsx` :35-36 — the AuthedWithShareControl story that fills it and must go with it
- `packages/web/components/molecules/Figure.tsx and packages/web/components/ui/chart.tsx` :None — the landed useId() precedent in this tree
- `packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` :846, :879 — the page-wide server-HTML count of `Share publicly` this rename makes vacuous, and the debt AC-1 discharges
- `packages/web/e2e/sprint-11/reading-column-parity.spec.ts` :61, :171-181, :437-440 — OPERATOR_ROOT and operatorOnlyControls(), the pinned 0 that any in-column mount breaks
- `packages/web/e2e/sprint-11/document-screen-states.spec.ts` :297-307 — the band's 0 buttons and 0 [role="switch"]
- `packages/web/e2e/sprint-11/lib11-006-copy-anchor.spec.ts` :whole file — the house form for a Storybook-build plus held-world chromium lane with real clipboard permissions
- `packages/web/e2e/sprint-10/library-world.ts` :None — signIn(page) and psqlRows(), imported and never edited
- `~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md` :None — the scenario contract every AC above is written against

## GUARDRAILS

**WRITE-ALLOWED**

- packages/web/components/molecules/ShareControl.tsx (MODIFY)
- packages/web/components/molecules/ShareUrlReadout.tsx (NEW)
- packages/web/components/molecules/ShareUrlReadout.stories.tsx (NEW)
- packages/web/components/molecules/ShareControl.stories.tsx (MODIFY)
- packages/web/components/molecules/ProvenanceHeader.tsx (MODIFY)
- packages/web/components/molecules/ProvenanceHeader.stories.tsx (MODIFY — DECLARED ADDITION to the settled write set: :35-36 passes the `action` prop this task deletes, so `satisfies Meta<typeof ProvenanceHeader>` stops typechecking and the Storybook build breaks the moment the prop is gone; the consolidation listed the component without its companion story)
- packages/web/e2e/sprint-12/design12-001-share-control.spec.ts (NEW — DECLARED ADDITION: the settled write set carries no test file, and every AC verify must select this task's own file; the precedent is DESIGN11-001, a wave-A DESIGN task that owned packages/web/e2e/sprint-11/document-screen-states.spec.ts)
- .tmp/DESIGN12-001/** (NEW — DECLARED ADDITION: cycle RED/GREEN evidence, the .tmp convention this sprint already uses for EDGE12-001)

**WRITE-PROHIBITED**

- packages/web/components/screens/DocumentScreen.tsx (the mount is LIB12-002's; sprint 11's gate must not be able to break by accident)
- packages/web/app/(app)/library/[documentId]/page.tsx and packages/web/components/library/** (LIB12-002)
- packages/web/components/screens/LibraryScreen.tsx and packages/web/app/(app)/library/actions.ts (LIB12-001)
- packages/web/components/organisms/LibraryRow.tsx, components/molecules/LibraryRowActions.tsx, components/molecules/ShareStatePip.tsx (DESIGN12-002, wave B — never a shared path in a wave)
- packages/web/playwright.config.ts (E2E12-001 registers the sprint-12 gated lane)
- .spec/e2e-policy/** (E2E12-001 amends the surface policy)
- packages/web/components/ui/** (shadcn/ui and AI Elements are Open Code in this tree and this task changes no primitive)
- packages/platform/** (no seed change; E2E_SEED_VERSION stays 19)

## CAPABILITY CHAIN

- **touches**: CAP-BFF-04
- **provide**: components/molecules/ShareUrlReadout.tsx — ShareUrlReadout({ url, className? }): the ONE untruncated, selectable URL element, used by this task's document-view mount and by DESIGN12-002's row
- **provide**: ShareControl renders the label `Public link` and carries data-share-surface="document-view" on its root Field, so any mount self-attributes to the census
- **provide**: data-share-affordance="toggle|copy|open" on ShareControl's switch, Copy link and Open, and data-share-affordance="url" plus data-share-url on the readout
- **provide**: ShareControlProps keeps its landed names for LIB12-002 to bind: { shared, url?, onToggle, revocationBoundSeconds?, deviceAsleep? }
- **provide**: a useId()-derived switch id and an accessible name of `Public link` resolvable by getByRole('switch', { name })
- **provide**: the copy confirmation `Link copied` on fulfilment and the named failure `Couldn't copy the link` on rejection
- **provide**: ProvenanceHeaderProps no longer carries `action`
- **consume**: components/ui/toast.tsx — the Base UI toast manager (toast.add), already hosted by the <Toaster /> mounted at app/(app)/layout.tsx:103
- **consume**: components/ui/spinner.tsx — the registry's role="status" spinner, already in the tree
- **consume**: components/ui/switch.tsx, field.tsx, button.tsx — the copied Base UI wrappers, edited nowhere
- **consume**: packages/web/e2e/sprint-10/library-world.ts — signIn(page), the real-form sign-in (sprint-10 files are imported, never edited)
- **consume**: the held default world of gate steps 1-4 (E2E_SEED_VERSION 19, documents 19, document_assets 6) on the private 55412 cluster
- **boundary_contract**: shareUrl is displayed VERBATIM as the BFF passes it: this component never constructs, normalises, shortens, re-hosts or re-slugs a URL, and holds no docs.holocrnlib.com literal outside story args
- **boundary_contract**: no element carrying a share affordance may be a descendant of [data-testid="document-reading-column"] or [data-provenance-band] — sprint 11's reading-column-parity.spec.ts:171-181,437-440 (PIN_33) and document-screen-states.spec.ts:302-307 are the pins
- **boundary_contract**: the copy confirmation is raised ONLY inside navigator.clipboard.writeText's fulfilment handler; the rejection handler raises the named error toast and does nothing else
- **boundary_contract**: ONE ShareUrlReadout: no second implementation of a URL string exists anywhere in packages/web, which is what stops the deck's 8-character ellipsis surviving in one of two copies
- **boundary_contract**: ShareControl owns no fetching and no mutation: shared, url, onToggle and deviceAsleep arrive as props and the mount is LIB12-002's
- **boundary_contract**: every DOM id in this component is useId()-derived; no literal id survives, because sprint 14 mounts the control twice on one page
- **boundary_contract**: the rename to `Public link` makes sprint 11's lib11-003:846,879 count VACUOUS; this task discharges the debt with AC-1's own positive count and product-tree count, and says so rather than leaving the vacuity unnamed

## DESIGN / CODE PATTERN

**References**

- .spec/prds/web-client/tasks/sprint-12-one-document-one-link-verified-before-it-is-sent/SPRINT.md (gate steps 14, 15, 17, 20)
- .spec/prds/web-client/07-uc-share.md (UC-SHARE-01; its built-components table is stale on the mount — declared deviation 5)
- designs/concepts/Library.dc.html :383-402 (frame 04: the share card in the header strip, max-width 780px, ABOVE the reading column) and :194, :398 (the ellipsis drawn against an 8-character token, deliberately NOT adopted)
- .spec/prds/web-client/11-e2e-testing-criteria.md (T-SHARE-001, T-SHARE-002, T-SHARE-003)

**Interaction notes**

- IDS: const uid = useId(); switchId = `${uid}-switch`, titleId = `${uid}-title`. <FieldTitle id={titleId}>Public link</FieldTitle> and <Switch id={switchId} aria-labelledby={titleId} …>; the dead htmlFor goes.
- LAYOUT: Field drops orientation="horizontal" for the default vertical (field.tsx:53-72 gives flex-col *:w-full), so FieldLabel keeps title+switch on one row and the readout and the Copy/Open pair are full-width siblings BELOW it — never a third flex-row child, never a child of FieldLabel.
- READOUT: ShareUrlReadout is a plain <span className={cn('select-all font-mono text-caption [overflow-wrap:anywhere]', className)} data-share-affordance="url" data-share-url={url}>{url}</span> — no Input (h-8, cannot wrap), no truncate, no line-clamp, no whitespace-nowrap; the row mount passes className="text-ui-sm".
- PENDING: keep disabled={pending || deviceAsleep} on the switch and render {pending && <Spinner aria-label="Updating the public link" />} beside it, so the two states differ by an assertable element and not by a colour.
- COPY: navigator.clipboard.writeText(url).then(() => { setCopyStatus('copied'); toast.add({ title: 'Link copied' }); }, () => toast.add({ type: 'error', priority: 'high', title: "Couldn't copy the link", description: 'Select the address and copy it by hand.' })) — the description is honest because the readout is select-all.
- SURFACE: data-share-surface="document-view" on the root Field, data-share-affordance="toggle" on the Switch, "copy" on the Copy button, "open" on the Open anchor; the Copy/Open pair stays behind {shared && url} so an optimistic shared with no URL renders nothing.
- SPEC: resolve story ids from ${storybook}/index.json; page.goto uses the template form `${base}/library/<id>` and `${storybook}/iframe.html?id=…` — never an inline http:// literal, which the surface checker's comment-stripper truncates at the first //.
- RED: write the spec first; AC-1 fails on the missing accessible name and the surviving literal, AC-2 on the absent readout, AC-3 on the success toast under a rejected write, AC-4 on the identical disabled states, AC-5 on the surviving action prop; evidence under .tmp/DESIGN12-001/cycle-1/red/.

**Pattern:** One prop-driven Base UI Field composition with many states (shared / unshared / writing / device-asleep / copy-failed), plus one extracted single-responsibility readout shared by both mounts

**Pattern source:** `packages/web/components/molecules/ShareControl.tsx:62-104 (the Field composition to keep); packages/web/components/screens/DocumentScreen.tsx:119-136 (LIB11-006's fulfilment-handler toast); packages/web/components/molecules/Figure.tsx (useId); packages/web/components/ui/spinner.tsx:4-13 (role="status")`

**Anti-pattern:** A second URL component for the row; a <ShareControlPending> or <ShareControlAsleep> sibling component instead of props; a readonly Input as the readout; the readout inside FieldLabel; toast.promise or a sonner-style toast(...) for the clipboard write; an empty rejection handler; a hardcoded DOM id; an npm import of shadcn/ui or AI Elements; adopting the deck's text-overflow: ellipsis.

## AGENT INSTRUCTIONS (TDD Flow)

Per AC: write the failing test FIRST and capture its RED output under `.tmp/DESIGN12-001/cycle-1/red/`, then the minimum code to turn it GREEN, then refactor. Never write implementation before its RED is on disk.

## ORCHESTRATOR VERIFICATION PROTOCOL (evidence gates)

| Gate | Command | Expected |
|---|---|---|
| Storybook build | `cd packages/web && pnpm sandbox:capture` | exit 0; storybook-static/index.json lists `Molecules/ShareControl` Off/On/Writing/Device Asleep and `Molecules/ShareUrlReadout` Default/Narrow |
| RED (before any product edit) | `run each AC's verify and capture the failures under .tmp/DESIGN12-001/cycle-1/red/` | AC-1 fails on the unresolvable accessible name and the surviving `Share publicly`, AC-2 on the absent [data-share-affordance="url"], AC-3 on `Link copied` raised under a rejected write, AC-4 on identical Writing/DeviceAsleep states, AC-5 on the surviving `action` prop |
| GREEN (lane) | `E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium` | exit 0 and `5 passed`; evidence under .tmp/DESIGN12-001/cycle-1/green/ |
| Sprint-11 server-HTML literal lane still green | `E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL="$DATABASE_URL" bun test packages/web/e2e/sprint-11/lib11-003-document-states.test.mjs` | exit 0 and `0 fail` (this is the lane the rename exists to keep green; record in the handoff that its `Share publicly` count is now vacuous and AC-1 carries sprint 12's own count) |
| Sprint-11 document states still green | `E2E_READING_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-11/document-screen-states.spec.ts --project=chromium` | exit 0 (the band still carries 0 buttons and 0 [role="switch"] after the action prop is deleted) |
| Surface policy (governed) | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed` | exit 0, with no amendment required (the lane drives the already-listed [data-testid="document-reading-column"] target) |
| Web pre-commit (staged-files biome form — a whole-package `pnpm biome check` exits 1 on pre-existing debt this task never touched, LIB11-006 finding) | `pnpm --filter @holocron/web exec biome check --write --no-errors-on-unmatched --diagnostic-level=error <changed files>` then `pnpm --filter @holocron/web typecheck` then `pnpm --filter @holocron/web fallow:boundaries` then `pnpm --filter @holocron/web verify:public-tree` | all exit 0 |
| Public tree untouched | `git diff --exit-code <wave-A base> -- 'packages/web/app/(public)' packages/web/components/organisms/DocumentBody.tsx packages/web/components/screens/PublicReaderScreen.tsx` | exit 0 |
| Scope | ``git diff --name-only` is a subset of WRITE-ALLOWED (seven paths; the three DECLARED ADDITIONS are named in the guardrails and must be re-confirmed by the orchestrator before merge)` | None |

## AGENT ASSIGNMENT

- planner `frontend-designer` / implementer `frontend-designer` / reviewer `nextjs-reviewer`
- Rationale: A component-level design task on the one share surface: the label, the readout element, the id strategy, the pending-versus-asleep distinction and the failed-write affordance are all registry decisions in the copied Base UI tree, which is this lens's own. The consolidation MERGED frontend-designer's DESIGN12-001 with nextjs-planner's SHARE12-005 (both claimed ShareControl.tsx and ShareControl.stories.tsx in wave A) and folded in shadcn-ai-elements-planner's registry rulings, which the same lens now carries. nextjs-reviewer reviews because the landed consequence is a Next.js client island server-rendered into the route HTML that two sprint-11 lanes count literals in.

## EVIDENCE GATES

- RED and GREEN logs under `.tmp/DESIGN12-001/cycle-N/`
- Every verification gate above run and its output captured
- No stub, no mock, no skipped test, no fake success anywhere in the diff

## REVIEW CRITERIA

- Every AC proven against REAL services, with its negative control demonstrably failing the stated way
- Every `verify` command selects this task's own test file
- Scope held: `git diff --name-only` is a subset of WRITE-ALLOWED
- No contradiction with any settled sprint ruling in `SPRINT.md`'s Deferred section

## DEPENDENCIES

- Depends on: —
- Blocks: DESIGN12-002, LIB12-001, LIB12-002, E2E12-002, EDGE12-001

## CODING STANDARDS

- packages/web/AGENTS.md
- packages/web/biome.json
- ~/Projects/brain/docs/REACT-RULES.md (no useCallback/useMemo wrappers, no state syncing with useEffect)
- ~/Projects/brain/docs/nextjs-rules/README.md
- ~/Projects/brain/docs/nextjs-testing-rules/README.md
- ~/Projects/brain/docs/kanban/SCENARIO-CONTRACT-V1.md
- ~/Projects/brain/docs/TESTING-HIERARCHY.md

## NOTES

human_test_hook: public-link-control-shows-the-whole-address. THREE DECLARED WRITE-SET ADDITIONS, named loudly rather than taken silently: (1) ProvenanceHeader.stories.tsx — deleting the `action` prop without deleting the AuthedWithShareControl story (:35-36) breaks `pnpm typecheck` and the Storybook build; the consolidation listed the component without its companion story. (2) design12-001-share-control.spec.ts — the settled write set carries no test file at all, and the sprint's own rule is that every AC verify selects this task's own file; DESIGN11-001 is the wave-A DESIGN precedent for owning its spec. (3) .tmp/DESIGN12-001/** for cycle evidence. LANE-GATING WINDOW, stated rather than discovered: E2E12-001 (wave B) is what adds `**/sprint-12/*.spec.ts` to playwright.config.ts's gatedIgnore, so between this task landing and E2E12-001 landing a BARE `playwright test` collection would pick this spec up and fail on the missing Storybook server. That is exactly the window sprint 11 accepted between DESIGN11-001 and DESIGN11-002, and no gate step or task verify in this sprint runs a bare collection. Do NOT edit playwright.config.ts to close it. THE C11 DEBT IS DISCHARGED IN AC-1, not deferred: the rename makes lib11-003:846,879 count a literal that no longer exists, so sprint 12 lands its own positive count for `Public link` plus a product-tree count of 0 for `Share publicly` — gate step 17's record is the second witness, not the only one. Deviation 5 stands: the PRD's 07-uc-share built-components table still names ProvenanceHeader's action slot and needs an out-of-band correction; this task deletes the prop and the comment, and claims neither the PRD edit nor the mount.

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
 "version": "1",
 "task_id": "DESIGN12-001",
 "tdd_mode": "red_first",
 "verification_policy": {
  "requires_tests": true,
  "requires_red_evidence": true,
  "requires_seeded_evidence": true
 },
 "fixtures": {
  "storybook_share_control": {
   "description": "The real Storybook production build over the real components, serving Molecules/ShareControl (Off, On, Writing, DeviceAsleep) and Molecules/ShareUrlReadout (Default, Narrow), with the app's globals.css and the real <Toaster> as a decorator",
   "seed_method": "cli",
   "records": [
    "`cd packages/web && pnpm sandbox:capture` exits 0 (storybook build --quiet --output-dir storybook-static) and storybook-static/index.json lists, under title `Molecules/ShareControl`, the stories `Off`, `On`, `Writing` and `Device Asleep`, and under `Molecules/ShareUrlReadout` the stories `Default` and `Narrow`",
    "`python3 -m http.server 6106 --bind 127.0.0.1 --directory packages/web/storybook-static` serves it; the spec resolves story ids from ${storybook}/index.json (never a hard-coded id) and opens `iframe.html?id=<id>&viewMode=story`",
    "every story's url arg is the canonical 70-character shape `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` (30 characters of https://docs.holocrnlib.com/d/ plus mcp- plus a 36-character uuid) \u2014 never the deck's 8-character `7bK9m2Qx`, which is how the ellipsis mistake survives",
    "`Writing`'s onToggle returns a promise that never settles, so the in-flight state is observable; `Device Asleep` sets deviceAsleep",
    "the ShareControl stories are wrapped in the app's real <Toaster> (components/ui/toast), the same decorator pattern LIB11-006 landed at DocumentScreen.stories.tsx:139-155"
   ]
  },
  "clipboard_context": {
   "description": "A chromium context with clipboard-read and clipboard-write granted for the Storybook origin, the clipboard pre-seeded with a sentinel, and a second page available to steal focus for the real rejection leg",
   "seed_method": "ui_flow",
   "records": [
    "`context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: process.env.E2E_STORYBOOK_URL })` before navigation",
    "after load, `navigator.clipboard.writeText('design12-001-sentinel')` through page.evaluate: a real clipboard write that is the start signature",
    "the rejection leg is REAL, not stubbed: a second page of the same context is brought to front so the story page's document.hasFocus() is false, and the copy is triggered with dispatchEvent('click') so the page is not re-focused; chromium's navigator.clipboard.writeText then rejects with NotAllowedError on its own"
   ]
  },
  "held_share_world": {
   "description": "This gate's held default world (SPRINT.md steps 1-4): the private Postgres 18 cluster on 127.0.0.1:55412 with a database named literally holocron_nonprod, the built Worker on 127.0.0.1:8788 and the device origin on 127.0.0.1:14112, with a real operator session minted through the real /sign-in form",
   "seed_method": "cli",
   "records": [
    "`DATABASE_URL=postgres://127.0.0.1:55412/holocron_nonprod pnpm e2e:web --no-playwright --hold` prints `\"documents\": 19`, `\"document_assets\": 6` and `\"seed_version\": 19`, then holds",
    "`(cd packages/web && npx wrangler d1 migrations apply DB --local)` has been applied once, so the real /sign-in form has a user table to authenticate against",
    "signIn(page) from packages/web/e2e/sprint-10/library-world.ts drives the real form; the only legal storageState is the empty form { cookies: [], origins: [] }",
    "document 00000000-0000-4000-8000-b00000000007 (`E2E Document 7 (academic)`) is the route subject and is located by id, never by title (documents 12 and 18 share one title)"
   ]
  }
 },
 "requirements": [
  {
   "id": "AC-1",
   "type": "acceptance_criterion",
   "primary": false,
   "description": "GIVEN storybook_share_control serves Molecules/ShareControl and held_share_world holds the gate's default seed on the private 55412 cluster WHEN the On story is opened at 1440x1000 and packages/web/components and packages/web/app are read from disk in the same run THEN one [role=\"switch\"] resolves the accessible name `Public link`, the story's rendered text carries `Public link` exactly once and `Share publicly` zero times, and the literal `Share publicly` occurs 0 times in the whole product tree",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-001-share-control.spec.ts",
   "test_function": "DESIGN12-001 AC-1 the switch is named Public link and the literal Share publicly is gone from the product tree",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-1\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the rename is a static story-args or comment edit while FieldTitle still reads `Share publicly` (ShareControl.tsx:66, the tree's ONE occurrence today), so lib11-003-document-states.test.mjs:846,879 fails the moment LIB12-002 mounts the island into the server HTML of /library/<id>",
      "the accessible name is left to htmlFor=\"share-toggle\" (ShareControl.tsx:64), which binds a <label> to Base UI's non-labelable <span role=\"switch\">: getByRole('switch', { name: 'Public link' }) resolves 0 elements and only a bare getByRole('switch') finds it",
      "the name is supplied by aria-label carrying a DIFFERENT string from the visible FieldTitle, so the operator hears one label and reads another",
      "the count for the new literal is asserted nowhere in a landed spec and lives only in gate step 17's record line, leaving sprint 11's now-vacuous `Share publicly` assertion as the only guard"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_share_control",
      "action": {
       "actor": "user",
       "steps": [
        "open Molecules/ShareControl story `On` in clipboard_context at 1440x1000, resolving the story id from ${storybook}/index.json (never a hard-coded id)",
        "read the accessible name of the one [role=\"switch\"] with getByRole('switch', { name: 'Public link' })",
        "count the literals `Public link` and `Share publicly` in document.body.innerText",
        "read every file under packages/web/components and packages/web/app from node in the same spec and count the literal `Share publicly`"
       ]
      },
      "end_state": {
       "must_observe": [
        "`1` element matching getByRole('switch', { name: 'Public link' })",
        "`1` occurrence of the literal `Public link` in the story's rendered text",
        "`0` occurrences of the literal `Share publicly` in the story's rendered text",
        "`0` occurrences of the literal `Share publicly` across packages/web/components/**/*.tsx and packages/web/app/**/*.tsx",
        "the switch's accessible name is byte-equal to the visible FieldTitle text `Public link`"
       ],
       "must_not_observe": [
        "a [role=\"switch\"] with no accessible name (the htmlFor-to-span binding)",
        "the literal `Share publicly` anywhere in the rendered story or the product tree",
        "an aria-label whose text differs from the visible FieldTitle",
        "`2` or more elements matching [role=\"switch\"] in one story (a duplicated hardcoded id)"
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
   "description": "GIVEN storybook_share_control serves Molecules/ShareControl `On` and Molecules/ShareUrlReadout `Default` and `Narrow`, both carrying https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6 WHEN each story is read at 1440x1000 and again at 390x844 and the readout's box, computed style and DOM ancestry are measured THEN scrollWidth <= clientWidth + 1 at BOTH widths, computed text-overflow is never `ellipsis`, computed user-select is `all`, textContent is the full 70 characters and equals the data-share-url attribute, and the element has no [data-slot=\"field-label\"] ancestor",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-001-share-control.spec.ts",
   "test_function": "DESIGN12-001 AC-2 the whole 70-character URL is legible and selectable at 1440 and at 390, and the readout is a sibling of FieldLabel",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-2\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the deck's truncation is adopted as drawn (designs/concepts/Library.dc.html:194,:398 overflow:hidden; text-overflow:ellipsis; white-space:nowrap), which was drawn against an 8-character token and hides exactly the part of the 70-character string the operator is asked to verify",
      "the readout lands INSIDE FieldLabel, where ui/label.tsx:12's select-none defeats select-all and a click inside the label's activation region toggles share",
      "a readonly Input is used instead of a plain span: input.tsx:12 is a fixed h-8 single line and an <input> cannot wrap, so the string scrolls and visually truncates",
      "Field keeps orientation=\"horizontal\" (field.tsx:60 flex-row items-center) with the readout as a third flex-row child, so a 70-character unbreakable string has no line to wrap into and overflows its row",
      "the URL is asserted on textContent only, which stays byte-complete under an ellipsis, so a static truncated render passes"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_share_control",
      "action": {
       "actor": "user",
       "steps": [
        "open Molecules/ShareControl `On` at 1440x1000 and read the single [data-share-affordance=\"url\"] element",
        "read scrollWidth, clientWidth, getComputedStyle().textOverflow, .userSelect, .overflowWrap and .whiteSpace on it",
        "read textContent and the data-share-url attribute",
        "evaluate el.closest('[data-slot=\"field-label\"]')",
        "set the viewport to 390x844 and re-read the same box and computed values",
        "click the readout's text and re-read the switch's aria-checked"
       ]
      },
      "end_state": {
       "must_observe": [
        "scrollWidth <= clientWidth + 1 at 1440x1000",
        "scrollWidth <= clientWidth + 1 at 390x844",
        "computed text-overflow is `clip` and never `ellipsis` at both widths",
        "computed user-select is `all` and overflow-wrap is `anywhere` at both widths",
        "textContent is exactly `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` (70 characters) and equals the data-share-url attribute byte for byte",
        "el.closest('[data-slot=\"field-label\"]') is `null`",
        "the switch's aria-checked is unchanged after clicking the readout's text"
       ],
       "must_not_observe": [
        "computed text-overflow `ellipsis` at either width",
        "scrollWidth greater than clientWidth + 1 at either width",
        "computed user-select `none` (the readout inside a Label)",
        "a `truncate`, `line-clamp-*` or `whitespace-nowrap` class on the readout",
        "the switch's aria-checked flipping because the readout sits in the label's activation region",
        "an <input> or <textarea> element carrying the URL"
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
   "description": "GIVEN storybook_share_control serves Molecules/ShareControl `On` inside the app's real <Toaster> and clipboard_context holds the sentinel `design12-001-sentinel` WHEN Copy link is activated once with the document focused, then the sentinel is re-seeded, a second page of the same context is brought to front, and Copy link is activated again on the now-unfocused document THEN the first activation puts https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6 on the clipboard with exactly one `Link copied` toast, and the second raises no `Link copied` at all but exactly one error toast reading `Couldn't copy the link` while the clipboard still holds the sentinel",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-001-share-control.spec.ts",
   "test_function": "DESIGN12-001 AC-3 Copy writes the exact URL and confirms only on fulfilment; a rejected write names the failure and leaves the clipboard alone",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-3\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the confirmation is raised beside the write rather than inside navigator.clipboard.writeText's fulfilment handler (ShareControl.tsx:56-59's bare await), so a rejected write still shows `Link copied` and an unhandled rejection",
      "the failure path is an empty rejection handler, so the operator presses Copy, sees nothing at all, and cannot tell a dead button from a refused write (the LIB11-006 handoff's named UX dead end)",
      "the error is raised with a sonner-style toast(...) call, which under this Base UI manager silently does nothing (components/ui/toast.tsx:16 createToastManager)",
      "toast.promise is used for the ~1ms clipboard write: it requires all three of loading/success/error and RE-THROWS, so it flashes a loading toast and still leaves an unhandled rejection",
      "the second activation is run on a focused page, so navigator.clipboard.writeText resolves and the failure leg proves nothing"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "clipboard_context",
      "action": {
       "actor": "user",
       "steps": [
        "open Molecules/ShareControl `On` (the story is wrapped in the app's real <Toaster>) and seed `design12-001-sentinel` through navigator.clipboard.writeText",
        "click [data-share-affordance=\"copy\"] once and read navigator.clipboard.readText()",
        "count [data-slot=\"toast\"] elements and read their titles",
        "re-seed the sentinel, open a second page in the SAME context and bringToFront() it",
        "assert document.hasFocus() is false on the ShareControl page",
        "dispatchEvent('click') on [data-share-affordance=\"copy\"] (a dispatch, never a real click, so the page is not re-focused)",
        "bring the ShareControl page back to front and read navigator.clipboard.readText()"
       ]
      },
      "end_state": {
       "must_observe": [
        "the clipboard reads exactly `https://docs.holocrnlib.com/d/mcp-3f2a6c18-9d41-4b27-8e05-1c7a5b930ed6` after the first activation",
        "exactly `1` [data-slot=\"toast\"] reading `Link copied` after the first activation",
        "document.hasFocus() is `false` on the ShareControl page at the moment of the second activation",
        "`0` toasts reading `Link copied` raised by the second activation",
        "exactly `1` toast reading `Couldn't copy the link`, carrying the error [data-slot=\"toast-icon\"] (toast.tsx:154-156 OctagonXIcon text-destructive)",
        "the clipboard still reads `design12-001-sentinel` after the second activation"
       ],
       "must_not_observe": [
        "a `Link copied` toast after the rejected write",
        "an empty clipboard after either activation",
        "silence after the rejected write (0 toasts of any kind)",
        "the sentinel replaced by the URL after the rejected write",
        "a document.hasFocus() of true at the second activation (a vacuous failure leg)"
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
   "description": "GIVEN storybook_share_control serves Molecules/ShareControl `Writing` (whose onToggle returns a promise that never settles) and `DeviceAsleep` WHEN the switch is toggled in `Writing`, and `DeviceAsleep` is read as it renders THEN `Writing` shows exactly one [data-slot=\"spinner\"] with role=\"status\" and the accessible name `Updating the public link` beside a disabled switch under the normal sentence, while `DeviceAsleep` shows zero spinners beside a disabled switch under the sentence naming the device",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-001-share-control.spec.ts",
   "test_function": "DESIGN12-001 AC-4 a write in flight and a sleeping device are two different states on one control, not the same grey switch",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-4\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "disabled={pending || deviceAsleep} is kept with no second token: switch.tsx:19 styles only data-checked / data-unchecked / data-disabled, so the in-flight write and the sleeping device render as IDENTICAL pixels (the DOM is unchanged between the two states) and the operator cannot tell `writing` from `device away`",
      "the in-flight state is drawn with a new bespoke spinner instead of the registry's already-copied components/ui/spinner.tsx (role=\"status\")",
      "the spinner renders permanently (a decorative loop) rather than only while the toggle promise is unsettled",
      "the asleep copy is dropped, so the two states differ only by a colour the assertion cannot read"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "storybook_share_control",
      "action": {
       "actor": "user",
       "steps": [
        "open Molecules/ShareControl `Writing` and click the [role=\"switch\"]",
        "count [data-slot=\"spinner\"] elements, read their role and accessible name, and read the switch's data-disabled and the FieldDescription text",
        "open Molecules/ShareControl `DeviceAsleep` and read the same four values",
        "open Molecules/ShareControl `On` (settled, awake) and read the same four values"
       ]
      },
      "end_state": {
       "must_observe": [
        "`Writing`: exactly `1` [data-slot=\"spinner\"] with role=\"status\" and accessible name `Updating the public link`",
        "`Writing`: the switch carries data-disabled and the description reads `Anyone with the link can read this. Turning it off stops the link within 60 seconds.`",
        "`DeviceAsleep`: `0` [data-slot=\"spinner\"] elements, the switch carries data-disabled, and the description reads `Your holocron is asleep \u2014 sharing can't be confirmed right now.`",
        "`On`: `0` spinners and a switch with NO data-disabled",
        "the (spinnerCount, descriptionText) pair differs between `Writing` and `DeviceAsleep`"
       ],
       "must_not_observe": [
        "an identical (spinnerCount, descriptionText) pair in `Writing` and `DeviceAsleep`",
        "a spinner still present in `On` after the write settles",
        "`1` or more spinners in `DeviceAsleep` (the asleep state must hold 0)",
        "an enabled switch while the toggle promise is unsettled (a second press racing the first write)"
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
   "description": "GIVEN held_share_world is held on the private 55412 cluster and the operator has signed in through the real /sign-in form WHEN /library/00000000-0000-4000-8000-b00000000007 is opened as the operator and packages/web/components/molecules/ProvenanceHeader.tsx is read from disk in the same run THEN the band renders with 0 [role=\"switch\"], 0 buttons and 0 [data-share-affordance], the reading column holds 0 of each, and the `action` prop and its comment are gone from ProvenanceHeader's source",
   "flow_ref": null,
   "test_file": "packages/web/e2e/sprint-12/design12-001-share-control.spec.ts",
   "test_function": "DESIGN12-001 AC-5 ProvenanceHeader offers no share slot, and the reading column and the band stay free of share affordances on the real route",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-5\"",
   "test_tier": "e2e",
   "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
   "unit_test_justified": null,
   "surface_policy": ".spec/e2e-policy/operator-shell-surface.json",
   "scenario": {
    "primary": false,
    "tier": "visible",
    "test_tier": "e2e",
    "verification_service": "real chromium on the real Storybook production build (pnpm sandbox:capture) served at 127.0.0.1:6106 with real clipboard permissions, plus the held vinext Worker (127.0.0.1:8788), a real /sign-in session in real D1, the real device origin (127.0.0.1:14112) and read-only psql on the gate's private cluster (127.0.0.1:55412/holocron_nonprod)",
    "topology": "single-node",
    "negative_control": {
     "would_fail_if": [
      "the dead `action` slot (ProvenanceHeader.tsx:20-21) is left in place, so the PRD's stale built-components table keeps inviting the blocked mount that document-screen-states.spec.ts:302-307 and reading-column-parity.spec.ts:171-181,437-440 both fail",
      "the prop is deleted but the AuthedWithShareControl story that passes it is left behind, so `satisfies Meta<typeof ProvenanceHeader>` stops typechecking and the Storybook build breaks",
      "a share affordance is mounted inside [data-testid=\"document-reading-column\"] or [data-provenance-band], which turns sprint 11's LOCKED core flow red on its byte-pinned PIN_33 record",
      "the placement ruling is left as a comment rather than asserted as a DOM fact on the real route"
     ]
    },
    "evidence": {
     "artifact_type": "stdout",
     "required_capture": true
    },
    "cases": [
     {
      "start_ref": "held_share_world",
      "action": {
       "actor": "user",
       "steps": [
        "sign in through the real /sign-in form with signIn(page) from packages/web/e2e/sprint-10/library-world.ts",
        "page.goto(`${base}/library/00000000-0000-4000-8000-b00000000007`) and wait for [data-testid=\"document-reading-column\"]",
        "count [role=\"switch\"], getByRole('button') and [data-share-affordance] inside [data-provenance-band]",
        "count [role=\"switch\"] and [data-share-affordance] inside [data-testid=\"document-reading-column\"]",
        "read packages/web/components/molecules/ProvenanceHeader.tsx and packages/web/components/molecules/ProvenanceHeader.stories.tsx from node"
       ]
      },
      "end_state": {
       "must_observe": [
        "`1` [data-provenance-band] on the page",
        "`0` [role=\"switch\"], `0` buttons and `0` [data-share-affordance] inside [data-provenance-band]",
        "`0` [role=\"switch\"] and `0` [data-share-affordance] inside [data-testid=\"document-reading-column\"]",
        "ProvenanceHeader.tsx contains no `action` identifier and no `ShareControl` mention",
        "ProvenanceHeader.stories.tsx exports no `AuthedWithShareControl` story"
       ],
       "must_not_observe": [
        "an `action` prop or a React.ReactNode slot in ProvenanceHeaderProps",
        "any [data-share-affordance] under the reading column or the band (both must read 0)",
        "a [role=\"switch\"] under either root",
        "a story still passing `action` to ProvenanceHeader"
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
   "description": "The rename is a product-tree fact, not a story edit: `Share publicly` occurs 0 times under packages/web/components and packages/web/app, and the one [role=\"switch\"] resolves the accessible name `Public link` \u2014 sprint 12's own count for the new literal, landed in a spec rather than only in gate step 17's record line.",
   "maps_to_ac": "AC-1",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-1\""
  },
  {
   "id": "TC-2",
   "type": "test_criterion",
   "description": "The URL readout is one component used by both mounts and never a child of FieldLabel: ShareUrlReadout.tsx is the only element in packages/web carrying data-share-affordance=\"url\", and its measured box is untruncated and selectable at 1440 and 390.",
   "maps_to_ac": "AC-2",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-2\""
  },
  {
   "id": "TC-3",
   "type": "test_criterion",
   "description": "The confirmation is bound to the write's fulfilment handler and the rejection path names the failure: a real NotAllowedError from the real clipboard API (an unfocused document, no stub, no interception) raises `Couldn't copy the link` and never `Link copied`.",
   "maps_to_ac": "AC-3",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-3\""
  },
  {
   "id": "TC-4",
   "type": "test_criterion",
   "description": "Pending and device-asleep are separable by an assertion, not by a colour: the (spinnerCount, descriptionText) pair differs between the `Writing` and `DeviceAsleep` states of the one component.",
   "maps_to_ac": "AC-4",
   "verify": "E2E_SHARE_GATED=1 E2E_STORYBOOK_URL=http://127.0.0.1:6106 E2E_BASE_URL=http://127.0.0.1:8788 E2E_ORIGIN_URL=http://127.0.0.1:14112 DATABASE_URL=\"$DATABASE_URL\" pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --project=chromium --grep \"DESIGN12-001 AC-4\""
  },
  {
   "id": "TC-5",
   "type": "test_criterion",
   "description": "The operator surface policy governs design12-001-share-control.spec.ts (exit 0): a `${base}/sign-in` and `${base}/library/<id>` template-form goto, the [data-testid=\"document-reading-column\"] product target, and no page.route, context.route, addInitScript, addCookies, cookie-bearing storageState or test.skip \u2014 the Storybook origin arrives only as process.env.E2E_STORYBOOK_URL.",
   "maps_to_ac": "AC-5",
   "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-12/design12-001-share-control.spec.ts --policy .spec/e2e-policy/operator-shell-surface.json --governed"
  }
 ]
}
-->

## Handoff

```json
{
  "task": "DESIGN12-001",
  "commit_sha": "5f474e65e9005547fce18e9231b9302560cb44ff",
  "done": "ShareControl on main (fa6838787bfa57b38297e3ea4958cea92cf43756) is the one share surface: the switch is named Public link from one useId binding, ShareUrlReadout shows the whole address as a selectable sibling of the field label, Link copied is raised only after clipboard.writeText fulfils, Couldn't copy the link is the rejection toast, and a spinner separates a write in flight from a sleeping device. ProvenanceHeader no longer has an action slot. The copy rejection was observed on a Chrome window attached with connectOverCDP and noDefaults, after another page was brought forward, when document.hasFocus() was false; clipboard.writeText then raised NotAllowedError. The approved commit does not call Emulation.setFocusEmulationEnabled.",
  "deviations": [
    "The rejection leg is not a Playwright-launched Chromium context. It attaches to a real Chrome window with connectOverCDP and noDefaults so Playwright does not force focus emulation."
  ],
  "concerns": [
    "Any later share spec that copies the task's second-page recipe inside a normal playwright test --project=chromium launch will still see document.hasFocus() true, and writeText will resolve when clipboard-write is granted."
  ],
  "findings": [
    "Playwright's default Chromium is the headless shell, which keeps every page active, and it sends Emulation.setFocusEmulationEnabled enabled true on each main frame. bringToFront then does not make document.hasFocus() false.",
    "With clipboard-write granted, writeText succeeds without a user gesture while the document is focused. The NotAllowedError (Document is not focused) happens only after hasFocus() is actually false.",
    "This worktree's local D1 had no auth tables until wrangler d1 migrations apply DB --local ran 0001_auth_tables.sql. The task assumed that migration had already been applied.",
    "Port 4111 was held by holo service:up, so e2e:web moved the origin to a free port and pointed the worker on 8788 at that origin. E2E_ORIGIN_URL=14112 was not that origin.",
    "document-screen-states.spec.ts refuses its Storybook cases unless E2E_STORYBOOK_URL is set. The task verify line does not export it. With the variable pointed at the build on 6106, that lane passed."
  ],
  "scope_impact": [
    {
      "target": "sprint-12 clipboard rejection legs that copy DESIGN12-001",
      "found": "Under Playwright's default Chromium, document.hasFocus() stays true after another page is brought forward, so clipboard.writeText does not reject.",
      "change": "Attach the real Chrome window with connectOverCDP and noDefaults before bringing the other page forward. Do not call Emulation.setFocusEmulationEnabled."
    }
  ],
  "feedback": [
    "The clipboard fixture should say connectOverCDP with noDefaults. A second page brought forward does not unfocus a Playwright-launched headless shell."
  ]
}
```
