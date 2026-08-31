# BUILD PLAN — web-desktop · ATOMS · brownfield

Written by `pixel-perfect:build atoms` before any code changes. Nothing below has been
written to disk yet; this file is the analysis behind `B-plan`.

Scope: **atoms only**, per the invocation. Molecules/organisms/screens stay `pending` —
the five placeholder routes from scaffold are untouched.

---

## 1. Audit — what's actually on disk

| | Count | Source |
|---|---|---|
| `components/ui/*` | 61 files | `shadcn add --all` (base-nova preset, Base UI) |
| `components/ai-elements/*` | 6 files | `ai-elements add conversation message prompt-input tool reasoning` (`prompt-input.tsx` since removed — BLK-01) |
| `manifest.platforms.web-desktop.atoms` | `[]` | nothing recorded as a built/verified project atom yet |
| Styling contract | `shadcn-tailwind-web`, hard-fail | resolved at EQUIP |
| Component contract | `shadcn`, hard-fail | resolved at EQUIP — **composing the vendored primitive is a hard constraint, not a preference** |

This is brownfield: real components exist, so the delta is computed against the spec,
not assumed to be everything.

## 2. The 61 shadcn files include chat primitives nobody asked for by name

`shadcn add --all` under the `base-nova` preset pulled a chat/message layer that sits
**alongside** AI Elements, discovered only by reading files rather than trusting names:

| File | What it actually is (read, not assumed) |
|---|---|
| `ui/kbd.tsx` | `<Kbd>`/`<KbdGroup>` — a real keyboard-shortcut hint primitive |
| `ui/marker.tsx` | A generic icon+label row primitive (variants: default / separator / border). **Not** a citation or footnote component — no numbering, no back-reference semantics |
| `ui/message.tsx` | `<Message>`/`<MessageGroup>` — a generic chat-bubble grouping shell, **unrelated** to `ai-elements/message.tsx`'s `UIMessage`-aware streaming renderer. Same name, different job — this is why the ai-elements move below nests rather than flattens |
| `ui/bubble.tsx` | A styled message-bubble primitive (7 variants, Base UI `useRender`) |
| `ui/message-scroller.tsx` | A generic stick-to-bottom scroll container from `@shadcn/react/message-scroller` — a real npm dependency, not vendored source |

### Decision, reported settled — Conversation vs. MessageScroller

`ai-elements/conversation.tsx` (built on `use-stick-to-bottom`) and `ui/message-scroller.tsx`
(shadcn's own) solve the same mechanical problem — stick-to-bottom scroll with a
scroll-to-end button. Read both in full before deciding:

- `Conversation` ships `role="log"`, a `UIMessage`-typed API, and an `EmptyState` matching
  the "Nothing here yet" state already drawn in the Cockpit deck.
- `MessageScroller` is AI-SDK-unaware — a pure scroll-position primitive with no message
  typing, no empty-state slot, no `role="log"`.

`manifest.ecosystemLibs.aiChat` already settles this: ai-elements was pre-declared and
vetted specifically *because* of its AI SDK / UIMessage integration (`aiSdk.typeContract:
"prop-driven"`). That is durable evidence, not a fresh judgment call — **`Conversation`
stays**, reported here rather than re-asked. `MessageScroller` is noted for anything
genuinely generic later (e.g. a non-chat scrollable list), not reopened for chat.

One real, concrete fix inside the kept file: `conversation.tsx` exports
`ConversationDownload`, which the PRD's "Do NOT build" list bans outright
("MessageBranch / branch selectors, ConversationDownload, Suggestions — Out of MVP").
Deleting a banned export from a file already being edited for the move is in scope, not
scope creep.

**`marker.tsx` does not solve G1** (checked directly, not assumed) — no atom in the pulled
61 covers inline citation. It remains a genuine "Build."

## 3. Structural moves this plan executes

### 3a. `components/ai-elements/` → `components/ui/ai-elements/`

Per the invocation: nested under `ui/`, not flattened. Flattening is not just a style
choice here — `ai-elements/message.tsx` would silently overwrite the *different*
`ui/message.tsx` shadcn already vendored (confirmed by reading both; §2 table). Nesting
avoids the collision and keeps the enforced boundary distinguishable.

- `.fallowrc.json`'s `ai` zone pattern becomes `components/ui/ai-elements/**` — the
  existing rule (`public`/`document` do not `allow: ["ai"]`) needs no other change, since
  it already references the zone by name, not by literal path.
- Import path fixups: none needed yet — nothing outside `ai-elements/` imports from it
  (chat is unwired, per the earlier explicit "don't implement chat yet").

**Recorded rough edge, not silently patched:** the `ai-elements` CLI has no discoverable
output-path flag (`--help` isn't a real subcommand — it's treated as a component name
against the registry) and `components.json` has no per-registry alias. A future
`pnpm ai:add <x>` will re-create `components/ai-elements/` at the old top-level path. This
plan records that as a known manual-remediation step, not something automated silently —
automating a move for a CLI that doesn't expose a path contract is the kind of "fix" that
breaks quietly later.

### 3b. Two concrete, evidence-based contract fixes (not speculative)

A full grep sweep for hardcoded Tailwind palette classes (`bg-red-600` etc.) across both
folders found exactly this, and nothing else:

```
components/ai-elements/tool.tsx:58  text-yellow-600
components/ai-elements/tool.tsx:59  text-blue-600
components/ai-elements/tool.tsx:62  text-green-600
components/ai-elements/tool.tsx:63  text-orange-600
components/ai-elements/tool.tsx:64  text-red-600
```

`components/ui/*` (61 files) — **zero** hits. `Tool`'s five status-icon colors are the
only styling-contract violation in either folder. Fix: map to semantic tokens —
`approval-requested`→`--warning`, `approval-responded`→`--accent`, `input-available`→
`--accent`, `output-denied`→`--warning`, `output-error`→`--destructive`. (`output-available`
already uses `text-green-600`, which has no direct token; maps to `--success`.)

**Correction to my own earlier `RESTYLE-MAP.md` note:** it said `Tool` needs
`defaultOpen={false}` because "upstream ships `true`." Reading the actual file: `Tool` is
just `<Collapsible>` with no `defaultOpen` default at all — that concern belongs to
whoever *composes* `<Tool defaultOpen={false}>` later (molecule/organism phase), not to
this file. No edit needed here for that; noted so it isn't silently forgotten at
composition time.

`reasoning.tsx`, read in full: it auto-closes on a real `setTimeout(..., 1000)` after
streaming ends, and its default trigger label is `"Thought for {duration} seconds"` —
elapsed time as the resting label. Both directly conflict with the PRD's own motion rule
("Motion is bound to state, never to time") and with what I already designed and got
signed off in `gap-designs.html` G3 ("the timer is removed, the behaviour is kept... the
label is retrospective — 'Reasoned about…', not 'Thought for 4s'"). Fix: replace the
`setTimeout` close with a direct state-transition close (`isStreaming: true → false`
closes immediately, no delay), and change the default label to a state description, not a
duration. The pixel-perfect plugin's own `ai-chat-patterns.md` documents the timer version
as a *generic* good pattern; the PRD is `stability: CONSTITUTION` for this specific
product and is the one that governs on conflict.

### 3c. Theme standardization — already true, not a new wrapper layer

Both `components/ui/*` and `components/ai-elements/*` render off the same
`styles/tokens.css` → `app/globals.css` `@theme inline` mapping — Tailwind utility classes
like `bg-muted`/`text-foreground` resolve to the same CSS custom properties regardless of
which CLI wrote the file. The sweep above is the proof: 66 of 67 files already comply.
Wrapping every primitive to "guarantee" consistency would rebuild what the token pipeline
already provides, at the real cost of a shadow layer to keep in sync on every future
`ui:add`/`ai:add`. The fix is the five lines in `tool.tsx`, not an architecture change.

## 4. New atoms — none exist as a shadcn or ai-elements primitive

Cross-referenced against `COMPONENT-GAPS.md` and the full 61+6 file inventory. Each of
these was checked against the pulled registry before being called "new."

| Atom | Gap / source | Composed from | Why it's genuinely new |
|---|---|---|---|
| `Citation` | G1 · `UC-LIB-03` AC-3, `UC-READ-04` AC-4 | plain `<a>`+`<sup>`, `--paper-link` | No footnote/citation semantics anywhere in the 61 files; `marker.tsx` was checked and doesn't fit (§2) |
| `SourceList` | G1 (same UCs) | **`Item`/`ItemGroup`/`ItemTitle`/`ItemDescription`** (already-required shadcn primitives) | The gap-design mockup hand-rolled an `<ol>`; this plan builds it on the existing list primitive instead, per "use existing atoms first" |
| `QuotedPassageChip` | G2 · `UC-LIB-04` AC-2 | `Button` (dismiss icon) + layout | No compound quote-chip exists in either folder; two variants (draft/dismissible, sent/persisted) from one component |
| `StreamingCursor` | `RESTYLE-MAP.md` §3 "Build" | — | State-bound (stream open/closed), not time-bound; nothing in either folder provides this |
| `SearchMatch` | `RESTYLE-MAP.md` §4 "Build" | `<mark>` + `--paper-mark` | The one licensed highlight inside calm type; no primitive covers it |

**Not building now (out of ATOMS scope, flagged rather than silently deferred):**
- G3 Reasoning — edit to the existing atom (§3b), not a new one.
- G4 (unfurl no-hero/withdrawn), G6 (`/help` output) — screen/infra-level, not atoms.
- G7 (`prefers-contrast: more`) — already done; the token pass shipped in `tokens.css`
  during scaffold.
- The 17 PRD-registry shadcn items (`sidebar`, `command`, `badge`, `card`, `progress`,
  `empty`, `switch`, `field`, `dialog`, `dropdown-menu`, `spinner`, `skeleton`, `tooltip`,
  `input-group`, `item`, `toggle-group`, `toast`) — already vendored, zero contract
  violations found, no PRD-specific variant yet needed. Re-storying all 17 individually
  would just re-document the registry; they get project stories when a molecule/organism
  actually configures one distinctively.

## 5. Ecosystem Scan preview

None of the atoms above match a `docs/ecosystem-patterns.md` complex category (no table,
calendar, rich-text, drag-and-drop, date-picker). Expect Step 5 to report "nothing
survives the filter" and skip straight to building — noted here so the digest can say so,
though the scan itself still runs after `B-plan` per the workflow's own gate, not skipped
by judgment call.

## 6. The atom build order

```
1. Move components/ai-elements/ → components/ui/ai-elements/  (+ .fallowrc.json update)
2. Edit  ui/ai-elements/tool.tsx        — 5 literal colors → semantic tokens
3. Edit  ui/ai-elements/reasoning.tsx   — remove setTimeout auto-close, retrospective label
4. Edit  ui/ai-elements/conversation.tsx — delete ConversationDownload (PRD ban)
5. Build Citation              (components/Citation.tsx + story)
6. Build SourceList            (components/SourceList.tsx + story, composed from Item/ItemGroup)
7. Build QuotedPassageChip     (components/QuotedPassageChip.tsx + story)
8. Build StreamingCursor       (components/StreamingCursor.tsx + story)
9. Build SearchMatch           (components/SearchMatch.tsx + story)
   Story pass: Kbd, Conversation, Message, Tool, Reasoning — project-context stories
   demonstrating the fixed/edited versions and the ⌘K usage (no new component files)
```

Verification per item: styling-contract gate + component-contract gate
(`verify-styling-contract.mjs`), sandbox render, catalog capture. Molecules, organisms,
and the five placeholder screens are untouched — this run stops at the ATOMS exit gate.

---

# BUILD PLAN — web-desktop · MOLECULES · brownfield

Written by `pixel-perfect:build molecules` (invocation typo "molicules" resolved via
`B-arg`). `plan: passed` already, so this is Phase 5b Step 1 (Identify Molecules), not a
fresh Phase 4b — atoms changing forces molecules to be re-evaluated per the bottom-up rule,
and the earlier atoms-run explicitly deferred this level without computing its delta.

## 1. Source of the candidate list

The PRD's own "Component reuse" table (`07-ui-infrastructure.md`) already **is** the
identify-molecules analysis — a reused-by-≥2-UC component list with a `new`/`copied`/
`edited` status. Classifying each entry:

| PRD entry | Verdict | Reasoning |
|---|---|---|
| `DocumentBody` | **organism**, not molecule | Parses real markdown, owns heading-anchor + figure state — "manages real internal state" is the organism trigger, not the molecule one |
| `Figure` | **molecule** | Bounded composition (image+caption+enlarge), 2 UCs, real but small state |
| `Empty` (copied) | **molecule** | One vendored atom, five PRD-named content configurations reused across 5 UCs — the "named, reusable composition" case even though it wraps a single primitive |
| `RecordCard → DocumentCard` | **molecule** | Pure record-keyed display, no internal state |
| `RecordCard → ResearchCard` | **organism**, not molecule | Must track staleness against real polled progress fields and drive `--glow-active` timing — internal logic beyond prop delegation |
| `Tool` (edited) | already an atom | Built last phase; no further work here |
| Command palette (edited) | **molecule**, split | The Cmd-K global mount + argument-mode list has no chat dependency; the inline `/` popover mount is embedded in `PromptInput`, which is BLK-01 (removed). Building the former, deferring the latter |
| `ShareControl` | **molecule** | Switch+Field+copy+Toast, 2 UCs, no chat dependency |
| ShareState badge + filter chip | **molecule** (badge only) | The pip's settle-pulse is real state; the filter chip is `ToggleGroup` used directly in a screen later, not worth its own wrapper |
| `AskAboutThis` | **molecule**, scoped | The selection-triggered affordance itself has no chat dependency; only the hand-off into a *live* composer does (blocked on BLK-01) |
| `ProvenanceHeader` | **molecule** | Pure display composition, 2 UCs, no internal state |
| Conversation/Message/`PromptInput` (copied) | Conversation + Message already atoms; `PromptInput` is BLK-01 | No new molecule work |
| OG/unfurl metadata | **not a component** | `generateMetadata`/`ImageResponse` route-level infra, not React at all |

## 2. The eight molecules, with state declared per Step 1b

| Molecule | Composes | State | Scenarios |
|---|---|---|---|
| `Figure` | `<img>` + `<figcaption>` + `Dialog` (authed) / native popover (public) | `isEnlarged` (authed only), broken-image | default, enlarged, unavailable |
| `EmptyState` | `Empty` + `Button` | none — pure variant switch | device-asleep, empty-archive, no-matches, empty-conversation, withdrawn |
| `DocumentCard` | `Card` + `Badge` | none | default |
| `ShareControl` | `Switch` + `Field` + `Button` + `Toast` | `pending`, `copyStatus` | off, on-pending, on-settled, copied |
| `ShareStatePip` | `Badge` | `justSettled` (drives the one-shot pulse) | shared, unshared, just-shared, just-unshared |
| `ProvenanceHeader` | wordmark + text | none | default |
| `CommandPalette` | `Command` (argument-mode edit) | `open`, `query`, `mode` | list-view, filtered, argument-mode |
| `AskAboutThis` | `Button` | `hasSelection` | hidden, visible-on-selection |

**Deferred, not silently dropped:** the composer-embedded `/` popover on `CommandPalette`,
and the actual hand-off wiring on `AskAboutThis` into a live `PromptInput` — both need the
chat composer, which stays out per the standing "don't implement chat yet" instruction.
`DocumentBody`, `ResearchCard`, and the OG/unfurl route are organism/infra-level, not
in scope for this phase either.

---

# BUILD PLAN — web-desktop · MISSING ATOMS & MOLECULES · from WHOLE-APP-INVENTORY.md

The molecules pass above sourced its list from the PRD's "Component reuse" table only —
components explicitly named as reused ≥2 times. That undercounted the real app: a full
screen-by-screen render of the three product decks (`WHOLE-APP-INVENTORY.md`, 32 screens)
surfaced 1 atom + 5 molecules with zero coverage, plus 3 confirmed bugs in molecules already
marked `verified`. This list was presented in full to the user in the prior turn and the
build was invoked immediately after with this exact scope — reported here as settled, not
re-asked.

## New atom

| Atom | Justified by |
|---|---|
| `DeviceStatusIndicator` | Dot + `online`/`asleep` label. On every Chats screen's composer footer (Cockpit screens 04–14) |

## Bug fixes to code already marked `verified`

| File | Bug | Fix |
|---|---|---|
| `EmptyState.tsx` | Deck's own reference sheet: "one composition · five uses · at most one action." `empty-archive` and `no-matches` are missing their action button; some copy differs from the deck's actual text | Add `onAction`/label per variant; correct copy to match the deck verbatim |
| `ShareStatePip.tsx` | Renders a text badge; Library rows show a bare colour dot, no text | Add `variant: "badge" \| "dot"`, default `"badge"` (unchanged call sites), `"dot"` for row density |
| `ShareControl.tsx` | Only has transient `pending`; deck: "the switch is disabled while the device is away" | Add `deviceAsleep?: boolean` — disables the switch outright, independent of `pending` |

**Consequential update (Boy Scout, not scope creep):** `DocumentCard.tsx` is the component
the Library row actually maps to. Once `ShareStatePip` has a `dot` variant and
`LibraryRowActions` exists, leaving `DocumentCard` still rendering the old text-badge pip
with no actions would mean the "fix" doesn't actually reach the row it was found on. Updating
`DocumentCard` to use `<ShareStatePip variant="dot">` and compose `LibraryRowActions`.

## New molecules

| Molecule | Composed from | State | Justified by |
|---|---|---|---|
| `SignInForm` | `Field` + `Input` + `Button` + error text | `submitting`, `error` | Cockpit screens 01–03, a real 4-state form, fully drawn, never built |
| `MobileTabBar` | two nav items | `active` route | Cockpit screen 14 — mobile replaces `NavRail` entirely, not a responsive collapse of it |
| `LibraryRowActions` | `DropdownMenu` | `open` | Library screen 01 — named in `RESTYLE-MAP.md`, never built |
| `TableOfContents` | plain `<a>` list | `activeHeading` | Public Reader screens 01–02 — `COMPONENT-GAPS.md` wrongly called this "verified covered" because the mockup carries a `toc` *prop*; a prop is not a component |
| `SuggestedCommands` | `Kbd` + chip-style buttons | none | Cockpit screens 05–06 — chip row under "Nothing here yet" |

## Build order

```
1. DeviceStatusIndicator          (new atom)
2. Fix EmptyState.tsx             (bug — add missing actions/copy)
3. Fix ShareStatePip.tsx          (bug — add dot variant)
4. Fix ShareControl.tsx           (bug — add deviceAsleep)
5. Update DocumentCard.tsx        (consequential — compose dot + LibraryRowActions)
6. SignInForm                     (new molecule)
7. MobileTabBar                   (new molecule)
8. LibraryRowActions              (new molecule, built before step 5 consumes it)
9. TableOfContents                (new molecule)
10. SuggestedCommands             (new molecule)
```

`LibraryRowActions` (item 8) is actually built before step 5 composes it — order above is
presentation order, not literal execution order. Same verification per item as the prior
molecules pass: typecheck, biome, fallow boundaries, Storybook build, then a real
headless-Chrome render of at least the highest-risk story per item.

---

# BUILD PLAN — web-desktop · Phase 4b recompute from the confirmed Phase 4a inventory

`design/inventory.json` confirmed 2026-08-30T21:37:50Z (94 frames, gate exit 0) supersedes
every list above — those two passes sourced their scope from PRD prose and a manual
whole-app audit; this one is a single whole-design read of every rendered frame, cross-checked
against what's actually verified on disk. `manifest.json`'s `atoms[]`/`molecules[]`/
`organisms[]`/`screens[]` arrays and `build_plan` were resynced to it directly (delta =
inventory − disk), not re-asked as a fresh `B-plan`, per the design owner's explicit
resume-and-execute instruction at B-inv time.

## Correction made during this recompute (not scope creep — the first pass was wrong)

The first delta computation flagged 14 atoms — `Badge`, `Button`, `Input`, `Textarea`,
`Switch`, `Progress`, `Skeleton`, `Toast`, `DropdownMenu`, `Command`, `Item`, `InputGroup`,
`ToggleGroup`, `Table` — as `not-added` vendor primitives, because it matched the inventory
against the OLD manifest's atom list only (11 custom atoms) and never checked the filesystem.
All 14 were already sitting in `components/ui/` from an earlier shadcn CLI pull. Re-verified
by `fs.existsSync` against every atom's resolved path before writing this plan; all 14
corrected from `not-added` to `verified`. The real atoms delta is 2, not 16.

## Atoms delta: 2 of 27

| Atom | Why it's real (not already vendored) |
|---|---|
| `BrandMark` | Custom wordmark/logo atom, no shadcn equivalent — not drawn as a frame target with its own sheet; appears only inline in NavRail/MobileHeader frames |
| `ReadingProgressRail` | Custom scroll-position rail for the reading column — no library primitive covers it |

25 of 27 atoms verified (11 custom + 14 vendored shadcn primitives, all confirmed present at
`components/ui/*.tsx`).

## Molecules delta: 7 of 19 (post-G6)

| Molecule | Composed from (inventory) | Screens |
|---|---|---|
| `ConversationRow` | `Kbd` + text | NavRail's conversation list |
| `DeviceUnreachableBanner` | `Alert`-style banner | Chats `device-unreachable` state |
| `SlashCommandPopover` | `Command` + `Kbd` | Chats composer `/` trigger |
| `LibrarySearchBar` | `InputGroup` + `ToggleGroup` | Library screen header |
| `FilterChipBar` | chip row | Library filter row (drives `shared-audit`/`re-query` states) |
| `MobileHeader` | `BrandMark` + `Kbd` | 390px replacement for NavRail (Chats, Library) |
| `HeadingAnchor` | `#` affordance | **undrawn** — spec-only, `ReadingColumn.dc.html` source text names it but no frame renders it (UC-READ-04 AC-1) |

**G6 resolved 2026-08-30:** `/help` opens the ⌘K command palette (already-built `CommandPalette`)
rather than posting a durable transcript card. `HelpResponse` is retired from the inventory
entirely (19 molecules, not 20) — not built, not deferred, not tracked as a gap.

12 of 19 molecules verified, 7 in this batch's scope. `DocumentCard` (previously verified) is retired per the B-inv
merge decision — absorbed into the `LibraryRow` organism's `research-finished` variant; it is
not double-counted as delta since its real functionality carries forward into the organism.

## Organisms: 6 of 6 (Step 1 Identify complete for all, Step 2 Build starts now)

| Organism | Composes | States |
|---|---|---|
| `NavRail` | `Kbd`, `KbdGroup`, `DeviceStatusIndicator`, `ConversationRow` | expanded-chats-active, expanded-library-active, expanded-asleep, collapsed |
| `ResearchCard` | (device-job run card; screen-swaps to `LibraryRow` on finish, not organism nesting) | running, finished (transition only), device-unreachable |
| `DocumentBody` | `Figure`, `TableOfContents`, `HeadingAnchor`(undrawn), `Table`(undrawn on this atom) | document, text-selected |
| `Composer` | `InputGroup`, `Kbd`, `SlashCommandPopover` | idle, streaming-disabled, device-asleep |
| `LibraryRow` | `Item`, `ShareStatePip`, `Badge`, `SearchMatch`, `LibraryRowActions` | resting, selected/hover, shared, unshared, research-finished (absorbed `DocumentCard`) |
| `UnfurlCard` | `Badge`, `Figure` | default, loading, broken-link |

`ResearchCard` → `LibraryRow` is a screen-level swap (Chats composes both), never organism
nesting — `verify-inventory.mjs`'s layering check caught the illegal edge when this was first
modeled as `composes`; see `inventory.json`'s `screen_transition` field on `ResearchCard`
instead.

## Screens: still deferred, unchanged in scope, states corrected

All 6 route placeholders already scaffolded (`Home` needs one — it's a pure server redirect,
no UI to render). `Chats` grew from 6 to 9 states and `Library` from 4 to 6 once the inventory
read every drawn frame instead of the narrower PRD prose list — see `10-routing.md` v1.1.0.
Composing organisms into real screen states is the phase after organisms build, not this one.

## What "build the missing ones" resolves to

User-scoped 2026-08-30 (B-arg) to the atoms + molecules delta only — organisms and screens
stay out of this batch. Bottom-up order: `BrandMark` → `ReadingProgressRail` (2 atoms) → the 7
molecules above (`HeadingAnchor` built against the PRD spec text, no frame target; `HelpResponse`
dropped per the G6 ruling above). `LibraryRow` (absorbing `DocumentCard.tsx`) and the other 5
organisms are a later batch. Each layer's styling-contract,
component-contract, and catalog-capture gates run before the next layer starts, per
`build.md`'s Phase 5/5b/5c exit gates.

## Batch complete — 2 atoms + 7 molecules verified (2026-08-30)

Built: `BrandMark`, `ReadingProgressRail` (atoms); `ConversationRow`,
`DeviceUnreachableBanner`, `SlashCommandPopover`, `LibrarySearchBar`,
`FilterChipBar`, `MobileHeader`, `HeadingAnchor` (molecules). 27/27 atoms and
19/19 molecules now verified. `DeviceStatusIndicator` gained an optional
`detail` prop (backward-compatible) so `DeviceUnreachableBanner` could
compose it instead of reimplementing its dot.

**BLK-07 found and fixed during this batch's verification, not deferred:**
`globals.css`'s `@theme inline` block aliased the PRD's custom spacing scale
directly onto Tailwind's own reserved numbered scale (`--spacing-1..9`).
Steps 1-4 coincidentally matched Tailwind's default; steps 5-9 diverged
sharply, silently inflating every vendored shadcn primitive using `h-6`
through `h-9`, `size-6` through `size-9`, `gap-6+`, `p-6+`, etc. — not just
in this batch, app-wide, retroactively affecting every already-"verified"
component. Caught by *measuring* `FilterChipBar`'s rendered pixel size
(a 64px circle where a 32px pill was expected), not by reading code. Fixed
by removing the aliasing block entirely (Tailwind's default already matches
steps 1-4; the PRD scale stays available via `var(--space-N)`). Re-verified:
`Button size="sm"` 48px→28px, `ToggleGroup` item 64px→32px, all 93 Storybook
stories across the whole library re-rendered via CDP with zero new console
errors, full `vitest` suite green (563 passed), typecheck and biome clean.
See `manifest.json` BLK-07 for full evidence.

Also fixed in `FilterChipBar` itself: the emphasis styling originally used
`data-[state=on]:` selectors, copied from `ui/toggle.tsx`'s own (equally
wrong) convention — Base UI's `Toggle` sets `data-pressed`/`aria-pressed`,
never `data-state`. Switched to `aria-pressed:`, confirmed by measuring the
audit-state "Shared" chip's computed background color (now the real amber
`--primary` token, not a no-op selector that silently never matched).

Verification for this batch, beyond the standard typecheck/biome/fallow
pass: `pnpm run build-storybook` (clean build), then every one of the 9 new
story files' variants driven through a real headless Chrome via CDP —
checked for thrown exceptions and console errors, and 3 of the visually
highest-risk states (`FilterChipBar` audit, `DeviceUnreachableBanner` chats,
`MobileHeader` chats-asleep) confirmed by actual screenshot, not just
"didn't crash."

## Organisms 4/6 (2026-08-30) — NavRail, ResearchCard, LibraryRow, UnfurlCard

Built against `inventory.organisms`' own `composes`/`states`. Two decisions
resolved mid-build rather than guessed:

- **NavRail's `collapsed`**: a boolean prop on the component itself, not a
  separate (app)-shell-swapped component — user confirmed 2026-08-30,
  consistent with the other 3 states already being props on one component.
- **ResearchCard's `cancelled` state**: UC-CHAT-04 AC-4 requires it; no deck
  draws it. Built with engineering judgment (muted rim, outline badge,
  Retry-only) matching `Message.tsx`'s grey "stopped" language rather than
  inventing new visual vocabulary.

`UnfurlCard` is a real caveat, not a gap: its production target is a
Satori-rendered `next/og` `ImageResponse` route (inline styles only, no
Tailwind, `display:flex` required everywhere), not a normal DOM component.
Built the Tailwind/DOM version here for pixel review in this sandbox; the
inline-style Satori rewrite for the actual `opengraph-image.tsx` route does
not exist yet and needs its own pass — tracked, not silently assumed done.

Verification: typecheck, biome (auto-fixed 1 unused-import warning), fallow
boundaries, `build-storybook`, then all 113 stories across the *entire*
library (not just these 4) re-rendered via a fresh headless-Chrome + CDP
pass with zero exceptions/console errors, plus screenshot confirmation of
8 of the highest-risk states. Full `vitest` suite green (563 passed).

**Not built this batch — both flagged, not silently skipped:**

- **Composer** — needs `ai-elements`' `prompt-input`, which fails typecheck
  against this project's Base UI registry (`BLK-01`) and is explicitly
  covered by the standing "no chat yet" instruction.
- **DocumentBody** — ballooned into a substantially bigger decision than the
  other 5 organisms: its contract is exactly `{ markdown, assetBase }`
  (`07-ui-infrastructure.md`), meaning it needs a real `react-markdown@^10`
  + `remark-gfm@^4` + `rehype-sanitize@^6` pipeline (already specified in
  `06-external-dependencies.md`, not newly invented here) plus a custom
  `rehypeAssetUrls` plugin, full-bleed `#wide` marker stripping, tiered
  figure-caption resolution, and — the one genuinely unresolved piece — an
  inline citation markdown syntax that doesn't exist anywhere in the PRD or
  in `packages/platform`'s research/content pipeline yet. That syntax is a
  contract between a future backend content generator and this renderer, so
  it isn't guessed here; raised as its own decision.

## Screens 5/6 (2026-08-31) — Library, Document, PublicReader, SignIn, Home

Built on the user's explicit architecture instruction: screens own only
local UI state, and receive all network-sourced data via props. Concretely:

- **`AppShell`** (new — not a design-inventory item, pure composition/glue)
  wires `NavRail` + `MobileTabBar` + `CommandPalette` into `(app)/layout.tsx`.
  Owns local state only: active destination (derived from `usePathname()`,
  not fetched), rail collapsed, palette open. `conversations`/`device` are
  props, supplied by the layout's own (placeholder) data fetch.
- **`LibraryScreen`** — query/filter state lives in URL `searchParams`
  (`10-routing.md`), read/written via `next/navigation`, not local
  `useState`. `documents`/`totalCount` are the one real network prop.
  Bug caught and fixed during verification: the shared-audit visual
  treatment was applying to every row whenever the Shared filter was
  active, regardless of that row's own share status — an unshared document
  showed a nonsensical "Public since undefined" line. Fixed: the
  shared-audit variant now requires the individual row to actually be
  shared, not just the filter to be active.
- **`DocumentScreen`** — `not-found` has no drawn frame and no matching
  `EmptyState` variant (none of its 5 variants fit "single document
  missing"), so it's a dedicated branch rather than a mismatched reuse of a
  molecule built for different copy.
- **`PublicReaderScreen`** — zero client JS, matching `DocumentBody`'s own
  constraint (no hooks, no `"use client"`). `withdrawn` and `unreachable`
  are separate Next.js files (`not-found.tsx`, `error.tsx`) per
  `10-routing.md`, not sub-states of one component — `not-found.tsx` avoids
  `EmptyState` entirely (it imports `@/components/ui/button`, itself
  `"use client"`-tainted, same class of issue as BLK-08) and hand-builds the
  "withdrawn" copy in plain markup instead; `error.tsx` is the one
  permitted client file and uses `EmptyState` freely.
- **`SignInScreen`** — thin wrapper; all 4 states already lived in
  `SignInForm`'s own `submitting`/`error` props.

**A real Next.js constraint surfaced and was fixed correctly, not worked
around:** Server Components cannot pass plain functions as props to Client
Components. Every mutation callback (`createConversation`, `runSlashCommand`,
`toggleShare`, `toggleDocumentShare`, `signIn`) is a real `"use server"`
Server Action, not an inline closure — `toggleDocumentShare` is passed via
`.bind(null, documentId)` for the per-document argument. Conversely,
`onCopyLink` (clipboard) and "ask about this" (client-side navigation) were
initially miswired as props threaded from the server; both are genuinely
client-only browser operations, so they moved to be handled directly inside
the client screens instead.

No tRPC router or backend exists anywhere in this repo yet (verified: zero
router/procedure files in `packages/platform`), so every `page.tsx` data
fetch is a `TODO(data-wiring)`-flagged placeholder returning empty/default
data — the component boundary is correct and real; the data source is the
explicitly-out-of-scope next step.

**Chats stays deferred** — needs `Composer`, blocked by `BLK-01` and the
standing "no chat yet" instruction.

Verified: typecheck (clean), biome (clean), fallow boundaries (clean),
`build-storybook` succeeded (confirms `next/navigation` mocks resolve for
every client screen), all 131 stories across the whole library re-rendered
via headless Chrome + CDP with zero exceptions, 8 screenshot spot-checks
including the audit-bug fix confirmed before/after. Full `vitest` suite
green (563 passed).

## Organisms 6/6, Screens 6/6 (2026-08-31) — Composer + Chats, inventory complete

Closes the confirmed design inventory: 27/27 atoms, 19/19 molecules, 6/6
organisms, 6/6 screens all verified.

- **`Composer`** — built on this project's own vendored Base UI primitives
  (Textarea, Button, Kbd, Input) per `BLK-01`'s resolution, not
  `ai-elements`' `prompt-input`. Same `SlashCommandPopover` command surface
  as the ⌘K palette, a second mount, not a second implementation.
  Argument-mode and the slash popover are local component state (which
  command is selected, what's typed) — verified with real CDP mouse events
  driving an actual click-to-select-command → argument-mode → Run →
  reset-to-idle sequence, not just prop-driven story snapshots. One story
  bug found and fixed along the way: the popover opens upward (`bottom-full`,
  correct for a bottom-docked chat composer) but the story's decorator gave
  it no headroom, pushing it off-screen — fixed by giving the decorator a
  fixed height with the composer pinned to the bottom, matching where it
  actually sits in production.
- **`ChatsScreen`** — composes `Conversation`/`Message`/`Tool`/`Reasoning`
  (ai-elements, Streamdown-rendered) for chat text, deliberately NOT
  `DocumentBody` (`06-external-dependencies.md`: "third markdown renderer"
  is explicitly banned — chat and documents use two different renderers by
  design). `long-answer` reuses the `.typeset` CSS class built for
  `DocumentBody` to adopt document typography past 500 words, per spec.
  `ResearchCard` → `LibraryRow` renders as a screen-level swap at the same
  list position (`research-dispatched` vs `research-finished` stories),
  never organism nesting, matching `ResearchCard`'s own documented
  `screen_transition`. `command-palette` is not a state owned here — the
  palette is global (`AppShell`), reachable from Library too — so it's
  covered by `CommandPalette`'s own existing stories rather than duplicated.

Verified: typecheck clean, biome clean, fallow boundaries clean,
`build-storybook` succeeded, all 147 stories across the entire library
re-rendered via headless Chrome + CDP with zero exceptions, 9 screenshot
spot-checks across every Chats state, full `vitest` suite green (563
passed).

**What's NOT done, by design, not by omission:** no tRPC router or backend
exists anywhere in this repo (verified directly, zero router/procedure
files) — every mutation across every screen is a real Next.js Server
Action with a `TODO(data-wiring)` body. The component boundary is correct
and complete; wiring a real data source is a distinct, larger next
initiative, not a gap in this build.

## Composer restyled to the Claude/ChatGPT sheet (2026-08-31)

User feedback on `screens-chats--long-answer`: "I don't love how the chat input
is formatted and composed … I'd expect something like we have in claude/chatgpt",
plus the direct question of why `ai-elements`' `prompt-input` was not used.

**Why it looked wrong.** The build hand-rolled a bordered `div` around a raw
`Textarea`. `Textarea`'s own `dark:bg-input/30` + `rounded-lg` were never
cleared, so the sheet rendered as a filled pill nested inside a bordered box —
a box-in-a-box the design reference (`cockpit-dc/15`) does not have.

**What changed.** `Composer` now composes `ui/input-group`, which is the shell
`prompt-input` itself builds from and was already vendored here in the Base UI
flavour: `InputGroupTextarea` carries `bg-transparent border-0 rounded-none`
(kills the nested box) and native `field-sizing-content` auto-grow (no
measure-and-set effect); `InputGroupAddon align="block-end"` turns the group
into a column with a real toolbar row — `/ Commands` left, a round submit right,
flipping to a round destructive Stop while streaming. Argument mode moved onto
the same well (`InputGroupAddon` chip + `InputGroupInput` + Run).

`ChatsScreen` now puts the transcript and the composer on ONE column
(`max-w-[calc(var(--measure)+2rem)]`), so the composer's edges line up with the
text measure instead of spanning the viewport.

**Regression caught and fixed during verification:** the argument-mode chip
rendered `//deep-research` — `SLASH_COMMANDS` names already carry the leading
slash, so the added `/` doubled it.

**Verified:** `tsgo --noEmit` ok · `biome check` clean · `fallow
dead-code --boundary-violations` no issues · `storybook build` completed ·
real-browser round trip on `organisms-composer--idle` (Commands → popover →
`/deep-research` → argument mode → typed argument → Run → back to idle) and
visual check of idle / focused / streaming / quoted-passage / chats-long-answer.

**Verification caveat, stated honestly:** the extension's synthetic mouse clicks
stopped landing on in-flow elements partway through the session (a document-level
capture listener saw no event at the button's own coordinates, while a fixed
probe elsewhere did receive one). The flow above was therefore driven with
dispatched pointer+mouse sequences on the real components in the real browser,
not with driver-generated clicks. The typed-`/` path, which needs no click, was
exercised with real keystrokes.

## BLK-01 lifted — `prompt-input` vendored, `Composer` wraps it (2026-08-31)

User direction: *"I want to use the ai-elements component … its well tested and feature rich …
update our input component to wrap this. I don't want to rebuild it."*

**BLK-01's premise was false.** `prompt-input.tsx` imports **zero** `@radix-ui` packages — only
`@/components/ui/{button,command,dropdown-menu,hover-card,input-group,select}`, i.e. whichever
registry the project already has. The type errors were three API-name differences, not an
incompatibility:

| Upstream (Radix idiom) | Base UI equivalent |
|---|---|
| `<Trigger asChild><el/></Trigger>` | `<Trigger render={<el/>} />` (x2: attachment HoverCard, DropdownMenu) |
| `HoverCard` `openDelay`/`closeDelay` on the Root | `delay`/`closeDelay` on `PreviewCard.Trigger` |

~20 lines in a 1413-line file, each marked `BASE UI ADAPTATION`, then `biome check --write` to match
house format (the same treatment the other five AI Elements items got).

**Install note.** `npx ai-elements@latest add prompt-input` prompts to overwrite `button.tsx` — and
its replacement is the Radix build, which would break all 38 Base UI files under `components/ui`.
The component was installed from the registry JSON directly instead. `git status components/ui/`
confirmed no primitive was touched. **Do this for any future `ai-elements add` in this package.**

**What `Composer` no longer owns:** Enter-to-submit / Shift+Enter newline, IME composition safety,
paste-to-attach, Backspace-removes-last-attachment, the `status`-driven submit/stop icon swap, the
`InputGroup` sheet and auto-grow. **What it still owns:** the `ComposerProps` contract, the
`SlashCommandPopover` surface (one command module, two mounts), and argument mode.

**One deliberate override:** `PromptInputSubmit` hardcodes `type="submit"`; while streaming it is
rendered `type="button"` + `onClick={onStop}`, since Stop ends the turn and must not submit.

**Verified:** `tsgo --noEmit` ok · `biome check` exit 0 · `fallow dead-code
--boundary-violations` no issues · `storybook build` completed · in-browser on the real components:
Enter submits and clears, Shift+Enter does not, `/` opens the popover, Commands opens the popover,
`/deep-research` -> argument mode (chip `/deep-research`, single slash) -> typed argument -> Run ->
idle, and a Stop press fires **no** `submit` event (`{stopType:"button", formSubmittedByStop:false}`).

**Verification caveat:** the browser extension's synthetic clicks and keystrokes intermittently fail
to land on in-flow elements in this Storybook (a document-level capture listener saw no event at a
button's own coordinates while a fixed probe elsewhere did). Interactions were therefore driven with
dispatched pointer/mouse/keyboard events and React's native value setter against the real components
in the real browser, not with driver-generated input.

