---
stability: ANALYSIS
last_validated: 2026-08-29
prd_version: 1.0.0
source: .spec/prds/web-client/designs/concepts/
---

# Component gaps — use cases with no drawn concept

Cross-reference of the 20 use cases (19 UI-facing) against what the six Claude Design decks in
`concepts/` actually draw and what `10-technical-requirements/07-ui-infrastructure.md` names in its
registry and component-reuse tables.

A **gap** here means an acceptance criterion needs a UI surface that is drawn nowhere in the decks
**and** named nowhere in the registry / reuse tables — or a component that is named but whose
required variant is not drawn.

**Companion files.** All seven gaps are now drawn in `gap-designs.html` (open it in a browser;
G1 carries four alternative treatments with a recommendation). Every concept surface and every gap
is mapped to its shadcn / AI-Elements origin in `RESTYLE-MAP.md`.

## How this was verified — and its limit

The decks were read as source: element extraction of headings, screen labels, large type and
component ids, plus targeted term searches across all six files. Every claim below cites the
evidence that produced it.

**The limit:** this is source inspection, not visual review of rendered screens. A surface drawn
without any of the words searched for would read as a gap here when it is not. Two candidate gaps
were withdrawn this way already — "Ask about this" and "Ask again" both looked absent from screen
labels and turned out to be drawn as real buttons. Before acting on §2, render the decks and look.
Everything in §3 was confirmed present and should not be re-raised.

---

## 1. Gaps by use case

| UC | AC | Missing surface | Severity |
|---|---|---|---|
| `UC-LIB-03` | AC-3 | Citation → source affordance | **blocking** |
| `UC-READ-04` | AC-4 | Citation → source affordance (same component, public surface) | **blocking** |
| `UC-LIB-04` | AC-2 | Quoted-passage state of the chat composer | **blocking** |
| `UC-CHAT-01` | AC-1 | Reasoning disclosure | major |
| `UC-READ-03` | AC-1, AC-2 | Unfurl card — no-hero variant | major |
| `UC-READ-05` | AC-1 | Unfurl card — withdrawn variant | major |
| `UC-LIB-01` | AC-1 | Results-panel loading state (authed) | minor |
| `UC-CHAT-02` | AC-4 | What `/help` renders when executed | minor |
| *cross-cutting* | READ-02 AC-2, a11y table | `prefers-contrast: more` variant pass | minor |

---

## 2. The gaps

### G1 — Citation → source affordance · `UC-LIB-03` AC-3, `UC-READ-04` AC-4 · **blocking**

> AC-3 — Operator can follow a citation from a claim to its source from inside the document view.
> AC-4 — Recipient can follow a citation from a claim to its source from within the shared document.

**Evidence of absence.** `citation`, `Citation`, `References`, `footnote`, `Footnote`, `Sources`
return **zero matches across all six decks**. Absent from the registry-items table. Absent from the
component-reuse table. `ReadingColumn.dc.html` — the module both routes render through — draws body
text, headings, tables and figures, and no citation treatment.

**Why it is the worst of the gaps.** Two acceptance criteria, in two different functional groups,
on two different routes, both resolve to one component that has never been designed. It is also the
only gap with a hard doctrinal constraint on its solution: a citation renders **inside the measure**,
where §"The reading column → Rules" bans box-shadow, gradients, animation, `--facet-*`, `--glow-*`,
`--depth-*` and both `--primary` and `--accent`. Only two accent-derived tokens are allowlisted in
there: `--paper-link` and `--focus-ring`. So the obvious implementations — a popover card, a
hover-glow tooltip, an accent-coloured chip — are each independently banned by the constitution doc.

**What must be decided.** Whether a citation is an inline superscript link, a bracketed numeric link,
or a link on the claim text itself; whether sources collect into a trailing list within the measure;
and what happens on a phone with no hover. The public surface additionally ships **zero client
JavaScript**, so anything interactive must be `<a>`, `<details>`, or the native popover attribute —
the same constraint that shaped the figure-enlarge design.

**Bounded by.** Public surface: no client JS (FR-NEXT-08). Both surfaces: renders through the single
`DocumentBody` module, whose props are exactly `{ markdown, assetBase }` — no variant prop is
available to make the authed citation differ from the public one.

---

### G2 — Quoted-passage state of the chat composer · `UC-LIB-04` AC-2 · **blocking**

> AC-2 — Operator can choose 'Ask about this' and land in Chats with the passage quoted and its
> source document identified.

**Evidence of absence.** The *sending* half is drawn: `Library.dc.html` has a real `Ask about this`
button on a text selection. The *receiving* half is not. `blockquote`, `quoted`, `Quoted` and
`passage` return **zero matches in `Cockpit.dc.html`**; `quote` matches only `ReadingColumn.dc.html`
(blockquote body styling, unrelated). The composer states drawn in Cockpit are exactly three —
`idle · 16px input, focus ring`, `streaming · submit flips to Stop`, and `argument mode`.

**What is undesigned.** How the carried passage renders above the input, how the source document is
named on it, and how it is dismissed if the operator changes their mind before sending. The reuse
table says the passage arrives "into PromptInput as the quote field" but no component in either
table renders a quote field.

**Also unresolved.** AC-3 requires the answer to name the document the passage came from, so the
quote must survive into the sent message and be visible in the transcript afterwards — not only in
the composer before send. That is a second state, on `Message`, also undrawn.

---

### G3 — Reasoning disclosure · `UC-CHAT-01` · major

**Evidence.** Named in the registry (`ai-elements` · `reasoning`, "driven by reasoning-delta.
isStreaming auto-opens then auto-closes"), so the install decision is made — but `Reasoning` /
`reasoning` appear nowhere in the decks as a UI label (the three `reason` matches are body prose in
`ReadingColumn` and `Foundations`).

**Why it needs design rather than just installation.** Its upstream behaviour is a timed state
machine — auto-open on stream start, auto-close ~1s after the stream ends — and §Motion of the
constitution doc rules that motion is bound to state and never to time, with `animation-iteration-count:
infinite` and `animate-*` banned outside an allowlist of exactly two surfaces. The deck draws
`interrupted turn`, `cancelled by the operator` and `tool rows · one collapsed line each`, so the
transcript's disclosure vocabulary is established; reasoning has to join it without importing the
upstream timing behaviour wholesale.

---

### G4 — Unfurl card: no-hero and withdrawn variants · `UC-READ-03` AC-1/AC-2, `UC-READ-05` AC-1 · major

**Evidence.** `Public Reader.dc.html` draws exactly one unfurl card — `Unfurl card · 1200×630`,
the 58/42 split with a hero figure. §"The unfurl card" specifies **three** compositions:

| Variant | Specified | Drawn |
|---|---|---|
| With hero figure — 58/42 split, `object-fit: contain`, facet frame | yes | **yes** |
| Without a figure — title block full width, 8%-opacity facet glyph bottom-right | yes | **no** |
| Withdrawn — mark plus "no longer shared", no title, no hero, `robots: noindex` | yes | **no** |

**Why the undrawn two matter more than they look.** The no-hero variant is the common case for a
transcript or digest, which carry no images. The withdrawn variant is the one that stops a revoked
link leaking its title through a chat client's cached unfurl — a confidentiality behaviour, not a
cosmetic state. Both render server-side through `ImageResponse`, dark in both themes, so neither
inherits anything from the page designs already drawn.

---

### G5 — Results-panel loading state · `UC-LIB-01` · minor

**Evidence.** `skeleton` matches only inside *prohibition* annotations — the Public Reader deck's
"never: spinner · skeleton · cookie banner …" list. The registry names `skeleton` (authed lists only)
and §Motion specifies "Results panel: a `--muted` pulse skeleton … Reduced motion: static `--muted`
block, no pulse". Neither state is drawn. `Library.dc.html` draws results, empty archive, no matches
and device-asleep, but no in-flight state between typing and results.

**Note.** Low risk of being built wrong, high risk of being built *by default* — which on the wrong
side of the route boundary is a stated design bug ("A Skeleton anywhere under `app/(public)/**` is a
design bug"). Worth drawing once so the authed-only boundary is visible.

---

### G6 — What `/help` renders · `UC-CHAT-02` AC-4 · minor

> AC-4 — Operator can run /help and read the full list of commands this client supports.

**Evidence.** The palette is fully drawn — `Cockpit.dc.html` lists all six commands with
descriptions (`/research` "Single-round run. Returns in about two minutes.", `/deep-research`,
`/search`, `/browse`, `/stats`, `/help` "What the agent can execute, and what it cannot."). So AC-2
is covered. AC-2 is *seeing the list in the palette*; AC-4 is *running the command and reading its
output* — a message in the transcript, whose form is not drawn.

**Possible resolution without new design.** If `/help` is defined to open the palette rather than
emit a transcript message, AC-4 collapses into AC-2 and this gap closes with a spec sentence instead
of a component. That is a product decision, not a design one, and it is currently unmade.

---

### G7 — `prefers-contrast: more` variant pass · cross-cutting · minor

**Evidence.** `prefers-contrast` returns **zero matches across all six decks**, while the
accessibility table commits to it: "`--border` steps to `--border-strong`, muted inks step to full
inks, `--paper-rule` steps to `--border-strong`", verified by Playwright contrast emulation plus a
visual check that the reading-column geometry is unchanged.

Not a component — a token-substitution pass over every surface. Cheap if specified alongside the
token table; expensive if discovered at the accessibility gate. Reduced-motion, by contrast, **is**
drawn (`reduced motion · filling`, `reduced motion` in Foundations), so the deck already establishes
that preference variants get drawn rather than assumed.

---

## 3. Verified covered — do not re-raise

Each of these looked like a gap from screen labels alone and is drawn. Evidence given so the check
is not repeated.

| Surface | UC | Evidence |
|---|---|---|
| "Ask about this" selection control | `UC-LIB-04` AC-1 | real `<button>` in `Library.dc.html` |
| Re-ask an interrupted turn | `UC-CHAT-05` AC-3 | "Ask again" as both link and button, `Cockpit.dc.html` |
| Expanded tool row with input + output | `UC-CHAT-01` AC-3 | `Cockpit.dc.html`: `{ "hnsw compaction", k: 12, kind: [...] }` → `output` → `12 hits · 0.31s · top: d/7bK9m2Qx` |
| Collapsed tool row + failure state | `UC-CHAT-01` AC-2, AC-4 | `› searched holocron · 12 results`; `tool rows · one collapsed line each`; `failed` present |
| Slash palette, all six commands + descriptions | `UC-CHAT-02` AC-2 | six `/command` rows with description text, `Cockpit.dc.html` |
| ⌘K reachable from Library | `UC-CHAT-02` AC-1 | `⌘K` chips in `Cockpit`, `Library`, `NavRail` |
| Figure enlarge + dismiss | `UC-READ-01` AC-3 | `@keyframes enlargeIn`, `#pr-enlarged`, `cursor: zoom-out` overlay in `ReadingColumn` |
| Broken-figure state | `UC-READ-01` | `(image unavailable)` inside a `<figure>` retaining its `<figcaption>`, `ReadingColumn` |
| Search-snippet match highlight | `UC-LIB-01` AC-3 | `--paper-mark` values `#3A3213` / `#FDF0CE` present in `Library` + `ReadingColumn` |
| Device-unreachable, both destinations, with retry | `UC-SHELL-02` AC-1–AC-3 | `Retry` + "last seen 4 min ago" in `Cockpit`; "your holocron is asleep" + `Retry` in `Library` |
| Collapsed icon rail | `UC-SHELL-01` AC-2 | `id="rail-collapsed"` in `Cockpit` |
| Sign-in states | `UC-SHELL-01` AC-1 | three `Sign in` treatments incl. a non-button (submitting) state |
| Empty family — asleep / empty archive / no matches / nothing here yet | `UC-SHELL-02`, `UC-LIB-01`, `UC-LIB-02`, `UC-CHAT-01` | `The Empty family` section, `Library.dc.html` |
| Research card: filling / stalled / finished / cancelled / reduced-motion | `UC-CHAT-04` AC-3, AC-4 | five labelled states in `Cockpit.dc.html` |
| Dispatch acknowledgement | `UC-CHAT-04` AC-1 | `dispatch` present in `Cockpit` + `Library` — **confirm on render** which card state carries it |
| Share pip + settle pulse + toasts | `UC-SHARE-01` AC-2, `UC-SHARE-02` AC-3 | `unshared`, `live · pip pulses once when the mutation settles`, `toasts` |
| Withdrawn document page | `UC-READ-05` AC-1 | "This document is no longer shared." in `Public Reader` + `Library` |
| Public reader error state | routing `/d/[token] error` | "This document can't be reached right now." + "Try again", both themes |
| Margin table of contents, desktop only | `UC-READ-04` AC-2 | `toc` prop on `ReadingColumn`, `showToc = desktop && props.toc` |
| Public reader light/dark × desktop/phone | `UC-READ-02` AC-2, AC-3 | four `ReadingColumn` imports across both themes and both modes |

---

## 4. Open questions

1. **Is `/help` a palette or a message?** Decides whether G6 is a component or a spec sentence.
2. **Does a quoted passage persist into the sent message,** or only into the composer? G2's scope
   doubles if it must render in the transcript afterwards.
3. **`ai-elements` · `sources` is marked CONDITIONAL** in the registry — "`ChatStreamPart` has NO
   `source-*` variant, so Sources cannot be stream-driven as specified". If it is dropped, that is a
   decision to record; if it is kept, it is an undrawn component and belongs in §2. Note this is
   independent of G1: G1 is citations inside a *document*, this is sources on a *chat turn*.
4. **Does the reading-progress rail appear on the phone mocks?** `--rail-h` is specified as the only
   fixed element at phone width and `UC-READ-04` AC-3 depends on it. Not confirmable from source
   inspection — it is a 3px element with no text.
