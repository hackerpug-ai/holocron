---
stability: ANALYSIS
last_validated: 2026-08-29
prd_version: 1.0.0
source: .spec/prds/web-client/designs/concepts/
---

# Restyle map — every concept surface → its Open Code origin

For each surface drawn in `concepts/` (and each gap in `COMPONENT-GAPS.md`): the registry item it is
copied from, where the copy lands, and what the restyle actually changes.

**Open Code, not packages.** Nothing here is imported from npm. `shadcn` and `ai-elements` CLIs copy
source into the repo and you edit the copies — the holocron identity *is* those edits. Every CLI
invocation runs with `cwd=packages/web`; an `init` run from the repo root writes config the thin
workspace orchestrator does not own, and one run from `packages/mobile` overwrites the Expo app's
`components.json` and copies Tailwind-v4 source onto a Tailwind-v3 React Native tree.

| Column | Meaning |
|---|---|
| **Restyle** | token swap only — the copy's structure survives, its values come from `tokens.css` |
| **Edit** | the copy's markup or behaviour changes, not just its values |
| **Build** | no registry item exists; hand-written against the token contract |

---

## 1. The structural fact that drives everything below

**The entire public reader maps to zero registry items.** `app/(public)/**` ships no client
JavaScript except `error.tsx`, and no import from `components/ai-elements/**` is permitted there or
inside `DocumentBody`. So every surface in `Public Reader.dc.html` and `ReadingColumn.dc.html` is
**Build**, not restyle.

That inverts the usual expectation: the highest-leverage component in the product — the one module
rendering both `/d/[token]` and `/library/[documentId]` — has no upstream at all, while the cockpit
is almost entirely copied source. Effort lands where the CLI does not reach.

---

## 2. `NavRail.dc.html` → the operator shell

| Concept surface | Registry | Copy lands in | Action | What changes |
|---|---|---|---|---|
| Nav rail, 288px, Chats + Library | `shadcn` · `sidebar` | `components/ui/sidebar.tsx` | **Restyle** | `SidebarProvider` wraps the `(app)` layout; `collapsible="icon"`. Auto-resolves sheet, tooltip, separator, skeleton, button, input as registry dependencies — do not add them separately |
| Collapsed icon rail (`id="rail-collapsed"`) | ↑ same | ↑ | **Restyle** | Built-in `icon` mode; amber active pip is the only identity mark |
| Conversation list rows | `shadcn` · `sidebar` (menu parts) | ↑ | **Restyle** | Truncation + active state; timestamps at `--text-ui-sm` / `--muted-foreground` |
| `⌘K` hint chip | — | — | **Build** | A `<kbd>`-style span at `--text-ui-sm`; not a registry item |

---

## 3. `Cockpit.dc.html` → Chats

| Concept surface | Registry | Copy lands in | Action | What changes |
|---|---|---|---|---|
| Transcript scroller | `ai-elements` · `conversation` | `components/ai-elements/conversation.tsx` | **Restyle** | `Conversation` + `ConversationContent` + `ConversationScrollButton`. Stick-to-bottom scroller; do not force the scroll button to render — it appears only when not at bottom |
| `Nothing here yet` | `shadcn` · `empty` | `components/ui/empty.tsx` | **Restyle** | One of five uses of this component |
| Message bubbles, both roles | `ai-elements` · `message` | `components/ai-elements/message.tsx` | **Edit** | **`Message` takes `from=`, not `role=`** — the registry's highest-frequency false friend. Group-based parent-state styling carries the role distinction |
| Streamed assistant markdown | `ai-elements` · `message` (`MessageResponse`) | ↑ | **Restyle** | Streamdown renderer. **Children must be a string** — it silently renders nothing otherwise |
| Streaming cursor | — | — | **Build** | 1.06s opacity blink on a 2px block glyph; must not render on a closed/cancelled/interrupted stream. Reduced motion → solid, non-blinking |
| Composer: idle / streaming / argument mode | `ai-elements` · `prompt-input` | `components/ai-elements/prompt-input.tsx` | **Edit** | `PromptInputSubmit` takes `status` and flips to a stop icon on `streaming` — that *is* the turn-cancel control, wired to `AbortController`. Enter submits, Shift+Enter newlines. Input at `--text-ui-lg` (16px min prevents iOS zoom-on-focus) |
| Tool row, collapsed | `ai-elements` · `tool` | `components/ai-elements/tool.tsx` | **Edit** | **`defaultOpen={false}`** — upstream ships `true`, which turns every turn into a wall of open panels. `ToolHeader` title carries the human summary (`searched holocron · 12 results`) while `type` stays `tool-<toolName>` so the state badge stays correct |
| Tool row, expanded (input/output) | ↑ same | ↑ | **Edit** | `ToolInput` / `ToolOutput`; mono face at `--text-code` |
| Tool row, failed | ↑ same | ↑ | **Restyle** | `ToolHeader` state `output-error` → `--destructive`. States are exactly `input-streaming \| input-available \| output-available \| output-error`, 1:1 with the wire union |
| Slash popover (inline `/`) | `shadcn` · `command` | `components/ui/command.tsx` | **Edit** | One `CommandList` module, two mounts. Inline popover on `PromptInput`; edited to add argument mode so `/research <topic>` submits in one pass |
| `⌘K` palette (global) | ↑ same | ↑ | **Edit** | `CommandDialog` mounted in the `(app)` layout — not the chat page — so it is reachable from the Library. **Keep the default `DialogTitle`**; stripping it is a known a11y regression. Invoked from Library, routes to `/chats` carrying the command in router state |
| DocumentCard | `shadcn` · `card` + `badge` | `components/ui/{card,badge}.tsx` | **Edit** | Renders from `documents.byId` keyed by record id — never from stream contents. Preferred over AI Elements `Task` because the card must render from the record |
| ResearchCard: filling / stalled / finished / cancelled | `shadcn` · `card` + `progress` + `badge` | `components/ui/{card,progress,badge}.tsx` | **Edit** | `Progress` value from real `research.byId` fields at the server-directed `nextPollAfterMs`. **Never a timer.** The licensed showcase for the holocron treatment: `--glow-active` teal rim under 90s, single 400ms `--facet-line` sweep per reported event |
| ResearchCard cancel | `shadcn` · `button` | `components/ui/button.tsx` | **Build** wiring | `research.cancel` with a client-generated `controlRequestKey` so a double-click cannot double-cancel. **Never conflated with the composer's Stop** — that aborts the turn, this kills the device job |
| Interrupted turn + `Ask again` | `ai-elements` · `message` | `components/ai-elements/message.tsx` | **Edit** | A `MessageContent` variant, not a new component |
| Device unreachable + `Retry` | `shadcn` · `empty` | `components/ui/empty.tsx` | **Restyle** | Retry `Button` inside `EmptyContent` |
| Sign-in form (3 states) | `shadcn` · `field` + `input` + `button` | `components/ui/{field,input,button}.tsx` | **Restyle** | Lives in its own `(auth)` route group |

---

## 4. `Library.dc.html` → the archive

| Concept surface | Registry | Copy lands in | Action | What changes |
|---|---|---|---|---|
| Search field | `shadcn` · `input-group` | `components/ui/input-group.tsx` | **Restyle** | `InputGroupAddon` must sit **after** `InputGroupInput` in the DOM, positioned `align="inline-start"` |
| Filter chips | `shadcn` · `toggle-group` | `components/ui/toggle-group.tsx` | **Edit** | `ToggleGroup type="multiple"` over category / researchType / status / shared. **Not `Badge`** — Badge is display-only and cannot carry pressed state. Bound to URL `searchParams` |
| Result rows | `shadcn` · `item` | `components/ui/item.tsx` | **Edit** | `Item` / `ItemGroup`, **not `Table`, not `Field`** — the shadcn rule is Field only when a form control is inside. `ItemTitle` + `ItemDescription` carry the snippet; `ItemActions` carries share |
| Snippet match highlight | — | — | **Build** | `<mark>` at `--paper-mark`, ink stays `--paper-ink`. The one legitimate highlight inside calm type |
| Share-state pip on a row | `shadcn` · `badge` | `components/ui/badge.tsx` | **Restyle** | Persistent, scannable, never behind a menu. 160ms cross-fade + one 1.0→1.15→1.0 pulse when the mutation **settles** (not on the optimistic write) |
| Row overflow menu | `shadcn` · `dropdown-menu` | `components/ui/dropdown-menu.tsx` | **Restyle** | Open / copy link / unshare. Share **state** never moves in here — actions only |
| Share control | `shadcn` · `switch` + `field` | `components/ui/{switch,field}.tsx` | **Edit** | `Field orientation="horizontal"`; `FieldDescription` states the 60s revocation bound *at the control*, not after the fact. The only form-control surface in the plan |
| Copy confirmation | `shadcn` · `toast` | `components/ui/toast.tsx` | **Edit** | **Not `sonner`** — that slug redirects to toast and the API is the Base UI manager: `toast.add({ title, description })`, never `toast(...)`. Installing under the old name and calling it the old way produces a component that silently does nothing |
| Empty family — asleep / empty archive / no matches | `shadcn` · `empty` | `components/ui/empty.tsx` | **Restyle** | Same copy, three contents |
| `/library/[documentId]` reading column | — | `components/document/` | **Build** | See §5 |
| "Ask about this" selection control | — | — | **Build** | A single button on the selection, outside the measure. The Library's only AI affordance |

---

## 5. `ReadingColumn.dc.html` + `Public Reader.dc.html` → all Build

No registry item applies. `app/(public)/**` ships zero client JS and may not import
`components/ai-elements/**`; `DocumentBody` may not either.

| Concept surface | Action | Constraint that forbids a registry item |
|---|---|---|
| `DocumentBody` (typeset markdown + heading anchors) | **Build** | Props are exactly `{ markdown: string; assetBase: string }` — no className, no style, no children, no variant, no index signature. One module, two mounts. A styling prop is the seam through which the two columns would diverge |
| `Figure` (caption, measure-constrained, full-bleed) | **Build** | Full-bleed authored via a `#wide` title marker, never inferred from dimensions |
| Figure enlarge — **public** | **Build** | `<button popovertarget>` + `popover="auto"` over `--scrim`. Light-dismiss, Esc and backdrop click come free from the platform. Zero client JS |
| Figure enlarge — **authed** | `shadcn` · `dialog` → **Restyle** | The one place the two readers legitimately differ. Same `Figure` component, different enlarge mode |
| `(image unavailable)` state | **Build** | `<figure>` keeps its caption and renders a 1px `--paper-rule` box. Silent absence is the defect being fixed |
| `ProvenanceHeader` (what / who / when) | **Build** | ≤88px desktop / ≤64px phone, three lines of type maximum |
| Margin table of contents (≥1440px) | **Build** | Lives in the gutter track — outside the measure, therefore chrome, but stays quiet |
| Reading-progress rail | **Build** | CSS `animation-timeline: scroll()`. No JS, no scroll listener. Documented reduced-motion carve-out: it is retained |
| Withdrawn page | `shadcn` · `empty` → **Restyle** | The same Empty component in the same visual language with no sign-in prompt — a designed state, not an error page, cacheable at 404 |
| `/d/[token]` error page | **Build** | The only `'use client'` file in the whole `(public)` tree |
| Unfurl card 1200×630 | **Build** | Next `ImageResponse` — server-rendered image, not React components. Dark in both themes |

---

## 6. Gap components (`COMPONENT-GAPS.md`) → where they land

| Gap | UC | Registry | Action | Note |
|---|---|---|---|---|
| **G1** Citation → source | `UC-LIB-03` AC-3, `UC-READ-04` AC-4 | **none** | **Build** | Renders inside the measure where shadows, gradients, animation, `--primary` and `--accent` are all banned, and on the public route with zero client JS. A popover card, a hover-glow tooltip and an accent chip are each independently prohibited. `--paper-link` and `--focus-ring` are the only two accent tokens allowlisted in there |
| **G2** Quoted passage in composer | `UC-LIB-04` AC-2 | `ai-elements` · `prompt-input` (+ `message`) | **Edit** | The quote must also survive into the sent message and stay visible in the transcript — a second state, on `Message` |
| **G3** Reasoning disclosure | `UC-CHAT-01` | `ai-elements` · `reasoning` | **Edit** | Requires the BFF to set `toUIMessageStreamResponse({ sendReasoning })`. Its upstream auto-open/auto-close is *timed*, which collides with the rule that motion binds to state and never to time |
| **G4** Unfurl no-hero + withdrawn variants | `UC-READ-03`, `UC-READ-05` | **none** | **Build** | Same `ImageResponse` route, two more compositions |
| **G5** Results-panel loading | `UC-LIB-01` | `shadcn` · `skeleton` | **Restyle** | Authed lists only. `--muted` pulse; reduced motion → static block. A Skeleton under `app/(public)/**` is a stated design bug |
| **G6** `/help` output | `UC-CHAT-02` AC-4 | `shadcn` · `command` **or** `ai-elements` · `message` | *undecided* | If `/help` opens the palette, this closes with a spec sentence and no component |
| **G7** `prefers-contrast: more` | a11y table | **none** | **Build** | Token substitution in `tokens.css`, not a component |

---

## 7. Do NOT install

Carried from the PRD so a CLI run does not add them by reflex.

| Item | Why |
|---|---|
| `ai-elements` · `loader` | Deprecated in registry 1.8.2 in favour of shadcn `spinner`. Any copy is stale source with no upstream |
| `shadcn add sonner` | Slug redirects to `toast`; the old call form silently does nothing |
| `ai-elements` · `confirmation` / `chain-of-thought` | Plan-ladder surfaces. The agent answers and executes with no approval ladder — settled scope |
| `ai-elements` · `image` | Renders AI-SDK generated images as data URLs. Document figures are markdown images from the asset route |
| `ai-elements` · `task` | Shape is title + file list; the truth model is round / subQuestion / findings from `research.byId` |
| `MessageBranch`, `ConversationDownload`, `Suggestions` | Out of MVP; MessageBranch implies regeneration semantics the BFF lacks |
| `useChat` / `useCompletion` from `@ai-sdk/react` | tRPC transforms every output (issue #6103). AI Elements are prop-driven instead — which is what bounds this cost |
| Any `shadcn init` outside `packages/web` | From the repo root it writes config the thin workspace orchestrator does not own; from `packages/mobile` it collides with the Expo app's `components.json`, `global.css` and `tailwind.config.js` |

**Conditional:** `ai-elements` · `sources` — install only after verifying a search tool's output
shape. `ChatStreamPart` has no `source-*` variant, so it cannot be stream-driven as specified.

---

## 8. Counts

| | Surfaces |
|---|---|
| **Restyle** (token swap only) | 16 |
| **Edit** (markup or behaviour changes) | 15 |
| **Build** (no upstream) | 18 |

Roughly half the product has no registry item behind it — concentrated entirely in the reading
column and the public tree, which is exactly where the PRD says the rewrite's value lives.
