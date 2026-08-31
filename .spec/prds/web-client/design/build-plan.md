---
stability: ANALYSIS
last_validated: 2026-08-30
prd_version: 1.0.0
platform: web-desktop
phase: 5c-organisms
source: design/manifest.json + design/inventory.json (confirmed 2026-08-30T21:37:50Z)
---

# BUILD PLAN — web-desktop · brownfield · Phase 5c ORGANISMS

Advisory. `design/manifest.json` stays the durable record.

## Phase 4a — skipped

Inventory current. All 7 design sources hash-match `manifest.inventory.sources[]`
(Foundations, Cockpit, Library, Public Reader, NavRail, ReadingColumn, gap-designs).
94 frames · 27 atoms · 19 molecules · 6 organisms · 6 screens, confirmed 2026-08-30T21:37:50Z.
`B-inv` does not fire; neither do `B-atoms` / `B-mol` / `B-org` — the lists are read, not derived.

## Step 1 — audit what exists

| Level | On disk | Evidence |
|---|---|---|
| Tokens | `app/globals.css` + `@theme inline` | BLK-07 fixed the `--spacing-1..9` collision; PRD scale lives on `var(--space-N)` |
| Atoms | 27 / 27 verified | `components/*.tsx` + `components/ui/*.tsx` (61 files) + `components/ui/ai-elements/` (5) |
| Molecules | 19 / 19 verified | `components/molecules/*.tsx`, all 19 indexed in the capture |
| Organisms | **0 / 6** | `components/organisms/` does not exist |
| Screens | 0 / 6 real | `app/**/page.tsx` — six `RoutePlaceholder` pages naming route, UCs, states |

Capture evidence (run 2026-08-30T22:10Z): `storybook-static/index.json` — 93 story entries across
38 story components. `pnpm typecheck` exits 0. `pnpm lint` / `fallow` clean per commit 172609bc.

## Step 2 — delta

| Level | Status | Delta | Reasoning |
|---|---|---|---|
| Tokens | SKIP | 0 | Token file matches the PRD table in `07-ui-infrastructure.md`; no new brand/theme work in scope |
| Atoms | SKIP | 0 | Inventory's 27 all `verified`; nothing below them is ACTIVE |
| Molecules | SKIP | 0 | Inventory's 19 all `verified` (commit 172609bc landed the last 7) |
| **Organisms** | **BUILD** | **6** | Nothing on disk; all 6 are inventory-required and composed by 5 of the 6 screens |
| Screens | BUILD (next phase) | 5 | Blocked bottom-up by organisms. Not in this run — see "Scope" |

**Mode:** brownfield. **Bottom-up rule:** nothing below organisms is ACTIVE, so no propagation
re-opens atoms or molecules.

### Scope of this run

The invocation named `organisms`. This run builds the six organisms and stops at the Phase 5c
exit gate. It does not widen into Phase 6 COMPOSE — screens are a separate gate with their own
route-map decision (`B-screens`), and the manifest already carries them as `deferred`.

## The six organisms

Each is read from `inventory.organisms` with its `composes`, `states`, and pixel targets.

### 1. NavRail
- **Composes** BrandMark · Kbd · ConversationRow · DeviceStatusIndicator
- **States** expanded-chats-active · expanded-library-active · expanded-asleep · collapsed
- **Targets** `navrail-dc/01`, `cockpit-dc/06`, `cockpit-dc/08`, `library-dc/01`
- **Carries** UC-SHELL-01 AC-2 (persistent navigation, state preserved across destinations)
- **Open** `collapsed` is undecided between a component prop and an `(app)`-shell layout swap; the
  deck draws it as separate sibling markup (`id="rail-collapsed"`). Building it as a prop keeps one
  component and one story set; the shell swap is reversible later.

### 2. ResearchCard
- **Composes** Badge · Button · Progress
- **States** dispatched · stalled · finished · reduced-motion
- **Targets** `cockpit-dc/13`, `cockpit-dc/16`, `foundations-dc/19`
- **Carries** UC-CHAT-04 AC-1/AC-3/AC-4
- **Build-time gap (inventory-flagged).** UC-CHAT-04 AC-4 requires a visible *cancelled* end-state
  and no deck draws one. Default taken: reuse the vocabulary the decks already establish for a
  stopped run — the grey dot marker and "cancelled by the operator" line from `cockpit-dc/14`,
  which is the same event class and the same colour role. This keeps two cancels with two labels
  (composer `Stop` ends the turn; card `Cancel` kills the device job) and invents no new treatment.
- **Motion** the sweep fires on real progress events only; 90s silence → stalled. Never time-bound
  animation (`animation-iteration-count: infinite` is banned outside the two allowlisted surfaces).

### 3. DocumentBody  ← the constrained one
- **Composes** Figure · Citation · SourceList · HeadingAnchor · Table
- **States** rendered · broken-figure
- **Targets** `library-dc/08`, `public-reader-dc/01`, `gap-designs/01,02,04,17,18`
- **Carries** UC-LIB-03 AC-1..AC-4, UC-READ-01 AC-1/AC-2/AC-3, UC-READ-04 AC-1/AC-4
- **Props are exactly `{ markdown, assetBase }`** — no `className`, `style`, `children`, or variant.
  One module, two mounts: `/library/[documentId]` (authed) and `/d/[token]` (public).
- **BLK-08.** The public mount ships no client JS beyond `error.tsx`
  (`07-ui-infrastructure.md:202` CI grep, `:434` Playwright zero-chunk assertion). Four of the five
  things DocumentBody composes are client components today: `Figure.tsx:1` (`"use client"` +
  shadcn Dialog + `useState`), `TableOfContents.tsx:1` (`useEffect`), `HeadingAnchor.tsx:1`
  (`navigator.clipboard` + toast), `components/ui/table.tsx` (`"use client"`).
  The violation is latent — `grep` finds zero `"use client"` under `app/` today because
  `/d/[token]` is still a placeholder. It fires the moment this organism lands there.
- **Spec divergence already on disk.** `:140` specifies the public figure enlarge as
  `<button popovertarget>` + `popover="auto"`, zero JS, with light-dismiss and Esc free from the
  platform; `:222` scopes shadcn `dialog` to the authed reader only, with Figure degrading to a
  plain anchor on public. Built `Figure` implements the Dialog path only and has no degrade branch.
- **Citation** is still awaiting the two G1 rulings (44px tap-floor treatment; whether
  `--paper-mark` licences `:target` source highlighting). Neither blocks the *structure* of
  DocumentBody, so it is built to the recommended superscript treatment and refined after the ruling.

### 4. Composer  ← the blocked one
- **Composes** Textarea · Button · Kbd · SlashCommandPopover · QuotedPassageChip
- **States** idle · streaming · argument-mode · slash-popover-open · quoted-passage-attached
- **Targets** `cockpit-dc/15`, `cockpit-dc/07..11,16,17`, `gap-designs/06`
- **Carries** UC-CHAT-01 AC-5 (Stop), UC-CHAT-02 AC-1/AC-3 (slash + argument submit),
  UC-LIB-04 AC-2 (quoted passage arrives from "Ask about this")
- **BLK-01.** The spec maps this to `ai-elements` `prompt-input`. It stays out — but the original
  reason ("written against Radix-based shadcn") is wrong and should not be reused: `prompt-input.tsx`
  imports zero `@radix-ui`, only `@/components/ui/*`, so it adopts whichever registry a project has.
  Its 7 type errors came from two OPTIONAL extras hitting Base UI seams — the action-menu's
  `DropdownMenuItem.onSelect` (DOM `Event` vs `BaseUIEvent`) and the attachment `HoverCard`'s
  `openDelay`/`closeDelay` (absent on Base UI's `PreviewCard`). It stays out on cost, not
  compatibility: 1413 lines of attachment/model-picker/speech machinery this product does not use,
  plus a command surface that would duplicate `SlashCommandPopover`. `Composer` is built on
  `ui/input-group` — the SAME shell `prompt-input` composes (`InputGroup` + `InputGroupTextarea` +
  `InputGroupAddon align="block-end"`) — so the sheet shape is shared without the vehicle.
  The other four (conversation, message, reasoning, tool) are vendored and clean.

### 5. LibraryRow
- **Composes** Item · ShareStatePip · Badge · SearchMatch · LibraryRowActions
- **States** resting · selected/hover · shared · unshared
- **Variants** snippet · shared-audit · phone-compact · research-finished
- **Targets** `library-dc/01,02,10`, `foundations-dc/18`, `cockpit-dc/13`
- **Carries** UC-LIB-01 AC-3/AC-4, UC-SHARE-02 AC-1/AC-4, UC-CHAT-03 AC-1, UC-CHAT-04 AC-5
- **Absorbs the retired DocumentCard** (B-inv 2026-08-30). `components/molecules/DocumentCard.tsx`
  and its story are still on disk and still indexed by the capture — they are deleted as part of
  this build, so one record keeps exactly one card.
- **Measure boundary.** `foundations-dc/18` is the canonical example: a chromed frame *may* glow,
  the calm type inside it *may not*. Share state is always visible on the row, never behind a menu.

### 6. UnfurlCard
- **Composes** BrandMark
- **Variants** hero (58/42 split) · no-figure (the common case) · withdrawn
- **Targets** `public-reader-dc/12,13,14`, `gap-designs/09,10,11`
- **Carries** UC-READ-03 AC-1/AC-2/AC-3, UC-READ-05 AC-1
- 1200×630, server-rendered by `ImageResponse` at `/d/[token]/opengraph-image`, dark in both
  themes. The one surface with no reading measure, so the identity treatment is unrestricted.
- The `withdrawn` variant is a confidentiality behaviour, not a cosmetic state: it is what stops a
  revoked link leaking its title through a chat client's cached unfurl.

## Contracts in force

Both are `hard-fail` for this platform and both gates run at Step 4.

- **Styling** `shadcn-tailwind-web` (builtin). Tailwind utilities on `className`; colocated; tokens
  bound through CSS custom properties. No global `.organism-*` CSS, no inline `style={{}}` for
  static values, no hardcoded colour literals, and no verbatim port of a deck's `<style>` block.
- **Component** `shadcn` (builtin). Compose the vendored primitives under `components/ui/`; do not
  re-implement what the registry already provides.
- **BLK-02 caveat.** `verify-styling-contract.mjs` scopes its globs to `src/**/*`. This package
  scaffolded `--no-src-dir` (Next.js App Router convention: `app/`, `components/`, `lib/` at package
  root). The script reports `filesInScope: 1 of 942` and exits 0 — a pass that verified almost
  nothing. The organisms gate therefore runs the script **with a corrected root** and records the
  real in-scope count, rather than accepting the vacuous exit 0.

## Ecosystem scan

Runs after `B-plan`. Expected to return nothing: all six organisms are domain-specific compositions
of primitives this repo already vendored (`manifest.ecosystemMode: "suggest"`; the one declared
lib, `ai-elements`, is pre-declared by the PRD and already pulled). No organism matches a
complex-pattern category that a library would serve better.

## Exit gate for this run

All 6 organisms `status: verified` · every declared state has a named story export under
`Organisms/` · both contract gates pass on the organism files · catalog capture green
(`organisms_capture`). Then `phase: organisms`, gates `organisms`, `organisms_styling_contract`,
`organisms_component_contract`, `organisms_capture` all `passed`.

## Decisions this plan needs

1. **DocumentBody vs the zero-JS public tree** (BLK-08) — how Figure/HeadingAnchor/Table reach the
   public mount without shipping client JS.
2. **Composer vs the Base UI registry** (BLK-01) — what the composer is built on now that
   `prompt-input` does not typecheck against Base UI.

Both are asked as `B-plan`'s second and third questions.
