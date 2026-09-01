# Whole-app inventory — every composition drawn, cross-checked against what's built

Written by a screen-by-screen visual audit of `Cockpit.dc.html`, `Library.dc.html`, and
`Public Reader.dc.html`, rendered for real in headless Chrome — not read as text. This
supersedes the earlier molecule-identification pass, which sourced its list only from the
PRD's "Component reuse" table (components named as reused ≥2 times) rather than from the
decks themselves. `COMPONENT-GAPS.md` (gaps vs. the 20 use cases) and `RESTYLE-MAP.md`
(registry mapping) are not re-litigated here except where this audit found something they
missed or got wrong.

**Foundations.dc.html** was checked for section headings only (Colour, Type, Space &
radius, Identity primitives, Motion, Decisions 1–5) — no component composition beyond what
the other three decks already show. Not re-audited for token/palette content, per scope.

---

## Cockpit.dc.html — 14 screens

| # | Screen | Composition | Covered by | Gap level |
|---|---|---|---|---|
| 01–03 | `/sign-in` (form · submitting/invalid/unreachable · 390×844) | Email + password fields, submit button, error text, three states | **Nothing** | **Molecule** — `SignInForm`. Reused nowhere else, but it's a real multi-state form (idle/submitting/invalid/backend-unreachable), too much to inline in a screen file cleanly |
| 04 | NavRail (context for all Chats screens) | Sidebar: wordmark, ⌘K chip, nav rows with **single-letter `Kbd` shortcuts** (C/L), a `+` add-conversation control, conversation list rows (title + relative timestamp) | Not built (organism, correctly deferred). `ConversationRow`-shaped item not yet a component | **Organism** (already tracked as deferred) — note the Kbd-shortcut-per-row detail and the `+` control for whoever builds it |
| 05–06 | `/chats` empty · idle thread | "Nothing here yet" + description + **a row of suggested command chips** (`/deep-research`, `/search`, `⌘K`) below it | `EmptyState` (`empty-conversation` variant) covers the text; the **suggested-chips row is new**, not in `EmptyState.tsx` | **Molecule addition** — either extend `EmptyState`'s `empty-conversation` variant with an optional chips slot, or a tiny `SuggestedCommands` row |
| — | composer footer, every Chats screen | A status line: coloured dot + `holocron-01 · online` / `· asleep` | **Nothing** | **Atom** — `DeviceStatusIndicator` (dot + label, 2 states). Small, but appears on every single Chats screen |
| 07–08 | streaming turn / device unreachable | Tool rows composing into a transcript, composer flips to Stop | `Tool` atom (already built and edited), `StreamingCursor` atom — covered | none |
| 09 | long answer (>500 words) | Annotation: **"the text inside the frame adopts document typography"** — long assistant answers render with `.measure`-style typeset rules, not plain chrome text | Not wired anywhere | **Detail for organism/screen wiring**, not a new component — note when `MessageResponse` is composed into a real thread that long answers need the document type ramp, not chrome type |
| 10 | `⌘K` command palette | Matches built `CommandPalette` molecule closely | `CommandPalette.tsx` | none |
| 11 | ResearchCard states (filling/stalled/finished/reduced-motion) | Confirms the organism-level scope already decided in `build-plan.md` — bullet+title, meta line, progress fill, and on finish: `research output` badge + `unshared` badge + title + word/figure count + "Open in Library ↗". **Note:** "the run card *becomes* the document card in place — a given record appears exactly once, never a second copy" | Correctly deferred to organisms (`ResearchCard`) | none — confirms scope, adds an in-place-transition behavioural requirement for the organism to honour |
| 12 | Interrupted turn / Cancelled turn / Tool rows | **Two distinct outcome states**, not one: "Interrupted" (red, "connection dropped after N of M tool calls") vs. "Stopped" / **"Cancelled by the operator"** (neutral grey, "you pressed Stop at 14:33") — different colour and copy, both with an "Ask again" action. Tool rows expanded (input/output JSON) match the built `Tool` atom | `Tool` atom covered. The two turn-outcome cards are **not** — `RESTYLE-MAP.md` only names one "interrupted-turn `MessageContent` variant" | **Organism/molecule-wiring detail** — when `Message` gets its interrupted-turn variant built, it needs *two* named states (interrupted vs. cancelled), not one |
| 13–14 | composer states + **mobile `/chats` layout** | Idle/streaming/slash-popover/argument-mode composer (inline — deferred with `PromptInput`, correctly tracked). **Screen 14 is the significant one**: at 390×844 the desktop NavRail sidebar is gone — "the rail becomes a header, the two destinations become a bottom pair." Mobile shows a top header (conversation title + status dot) and a **two-item bottom tab bar (Chats / Library)** | **Nothing.** No bottom-tab-bar component exists anywhere in the current 10 atoms + 8 molecules | **Molecule, significant** — `MobileTabBar` (or similar). This is the single biggest miss: mobile navigation is structurally different from desktop NavRail, not a responsive collapse of it, and nothing in the reuse-table-derived molecule list mentioned it because the PRD prose never named it explicitly |

## Library.dc.html — 7 screens

| # | Screen | Composition | Covered by | Gap level |
|---|---|---|---|---|
| 01 | `/library` results | Search input + filter-chip row (Infrastructure/Distributed systems, Deep research/Single-round, Verified, Shared/Unshared) + result rows: **leading status dot** + title + kind badge + snippet with match-highlight + date + **`···` overflow menu (Open / Copy link)** | `SearchMatch` atom covers the highlight. **Overflow menu is new** — `RESTYLE-MAP.md` named it ("Row overflow menu... shadcn dropdown-menu") but it was never built as a molecule | **Molecule** — `LibraryRowActions` (or fold into `DocumentCard`), composed from `DropdownMenu`. Confirmed by rendering, not just inferred |
| — | same rows | The leading dot on every row is the **share-state pip, rendered as a bare colour dot** (filled = shared, outline = unshared) — no text | `ShareStatePip.tsx` exists but renders a **text badge** ("Shared"/"Unshared"), not a dot | **Fidelity mismatch in an already-built molecule** — `ShareStatePip` needs a compact `variant="dot"` for list-row density; the labelled-badge form may belong only on `ShareControl`'s own surface, not the archive rows |
| 02 | `/library?shared=1` | Same row shape, filtered. No new composition | covered | none |
| 03 | empty archive / no matches / device asleep | **This screen is the deck's own canonical reference for `EmptyState`** — confirms 4 of the 5 variants with their exact actions (see rollup below) | `EmptyState.tsx` | **Confirmed bug, not a gap** — see rollup |
| 04–05 | `/library/[id]` document + selection | Matches `Figure`, `ProvenanceHeader`+`ShareControl` composition. "Same reading column as the public page, pixel for pixel" | covered | none |
| — | same screen, not-found state | **"No document with that id" / "It may have been rebuilt under a new id by a later run." / "Back to the Library" link** | Not in `EmptyState.tsx`'s 5 variants | **New `EmptyState` variant**: `document-not-found` |
| 06 | ShareControl states (unshared/live/copied/asleep) | Confirms built `ShareControl` closely. New detail: **"the switch is disabled while the device is away — that cannot be confirmed is not offered"** | `ShareControl.tsx` has `pending` (transient) but no permanent device-asleep disabled state | **Prop addition**, not a new component — `ShareControl` needs a `deviceAsleep?: boolean` to disable the switch outright |
| 07 | mobile `/library` + `/library/[id]` | Same composition at 390×844, no new pattern | covered | none |

## Public Reader.dc.html — 11 screens

| # | Screen | Composition | Covered by | Gap level |
|---|---|---|---|---|
| 01–02 | `/d/[token]` document, light+dark | Provenance band, **left-margin table of contents** ("What actually degrades / Recall at fixed k / Neighbourhood churn / What we changed", ≥1440px only), body text | `ProvenanceHeader` covers the band. **No component anywhere covers the TOC list** — `COMPONENT-GAPS.md` §3 marked this "verified covered" because the `ReadingColumn` mockup carries a `toc` *prop*, but no actual heading-list component exists in the real 10+8 inventory | **Molecule, real** — `TableOfContents` (heading links, active-section state). This is the one place the earlier "verified covered" call in `COMPONENT-GAPS.md` was wrong: a mockup prop is not a built component |
| 03–04 | withdrawn / unreachable | Matches `EmptyState`-style withdrawn/unreachable copy already tracked (organism/route-level, G4) | tracked | none |
| 05 | figure enlarge (public, native popover) | Matches built `Figure` molecule's `mode="public"` path | `Figure.tsx` | none |
| 06–08 | withdrawn detail, mobile withdrawn/unreachable | Same states at 390×844 | tracked | none |
| 09–11 | unfurl card (with hero / no hero / withdrawn) | Matches `gap-designs.html` G4 designs exactly | tracked (G4, deferred to route infra) | none |

---

## Rollup — new items this audit surfaces

### New atoms
| Atom | Justified by |
|---|---|
| `DeviceStatusIndicator` | Cockpit screens 04–14 (composer footer, every Chats screen) — a coloured dot + `online`/`asleep` label |

### New molecules
| Molecule | Justified by | Composed from |
|---|---|---|
| `SignInForm` | Cockpit screens 01–03 | `Field`, `Input`, `Button`, error text |
| `MobileTabBar` | Cockpit screen 14 — mobile nav replaces NavRail entirely | two nav items, active state |
| `LibraryRowActions` | Library screen 01 — the `···` overflow menu, named in `RESTYLE-MAP.md` but never built | `DropdownMenu` |
| `TableOfContents` | Public Reader screens 01–02 — left-margin heading nav at ≥1440px | plain `<a>` list, active-section highlight |
| `SuggestedCommands` (or extend `EmptyState`) | Cockpit screens 05–06 — chip row under "Nothing here yet" | `Kbd`/badge-style chips |

### New organisms
None beyond what's already tracked (`DocumentBody`, `ResearchCard`). The mobile-nav finding
(`MobileTabBar`) is molecule-scale, not organism-scale — it has no significant internal
state, just an active-route prop.

### Confirmed bugs in already-built code (not gaps — errors)
1. **`EmptyState.tsx`** — the deck's own reference sheet ("The Empty family... one
   composition · five uses · glyph, one line of consequence, **at most one action**")
   shows every non-trivial variant gets an action: `device-asleep` → Retry (built),
   `empty-archive` → **"Start a run"** (missing), `no-matches` → **"Clear filters"**
   (missing), `empty-conversation` → a `/ for commands` hint (not an action button, fine
   as-is). The current component only wires an action for `device-asleep`. Exact copy also
   differs from what's hardcoded (e.g. real copy is "Everything here needs the device.
   Nothing has been lost.", not what's currently in the component).
2. **`ShareStatePip.tsx`** — renders a text badge; the deck's actual Library rows show a
   bare colour dot with no text. Needs a `variant="dot"` for row density.
3. **`ShareControl.tsx`** — missing a permanent `deviceAsleep` disabled state (currently
   only has transient `pending`).

---

## Total: 32 screens reviewed across 3 decks. 1 new atom, 5 new molecules, 0 new organisms, 3 confirmed bugs in existing components.
