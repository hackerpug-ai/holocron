# Design inventory — holocron web-client

Produced by pixel-perfect build Phase 4a (one whole-design read over rendered frames). 
Durable data: `design/inventory.json` · frames: `design/reference/` · gate: `verify-inventory.mjs` (exit 0). 
**Confirmed** via `B-inv` 2026-08-30 — DocumentCard absorbed into LibraryRow (see Organisms/Molecules
below); 10-routing.md's `/chats` and `/library` state lists updated to match the drawings (v1.1.0).
G6 resolved 2026-08-30 — `/help` opens the ⌘K command palette; HelpResponse retired (not built).

## Sources · frames

| Source | Frames |
|---|---|
| `Foundations.dc.html` | 30 |
| `Cockpit.dc.html` | 17 |
| `Library.dc.html` | 12 |
| `Public Reader.dc.html` | 14 |
| `NavRail.dc.html` | 1 |
| `ReadingColumn.dc.html` | 2 |
| `gap-designs.html` | 18 |
| **Total** | **94** (26 unclaimed — palette/type/decision sheets) |

## Route map

- `/chats/[[...conversationId]]` **Chats** — empty · idle · streaming · tool-in-flight · device-unreachable · cancelled · interrupted · long-answer · command-palette
- `/library` **Library** — results · shared-audit · empty-archive · no-matches · device-asleep · re-query
- `/library/[documentId]` **Document** — document · text-selected · not-found · device-asleep
- `/d/[token]` **PublicReader** — document · figure-enlarged · withdrawn · unreachable
- `/sign-in` **SignIn** — form · submitting · invalid-credentials · backend-unreachable
- `/` **Home** — redirect *(undrawn)*

## Organisms (6)

| Name | Composes | States/Variants | Frames | Note |
|---|---|---|---|---|
| NavRail | BrandMark Kbd ConversationRow DeviceStatusIndicator | expanded-chats-active · expanded-library-active · expanded-asleep · collapsed | navrail-dc/01, cockpit-dc/06, cockpit-dc/08, library-dc/01 |  |
| ResearchCard | Badge Button Progress | dispatched (filling, teal rim, sweep on real progress events) · stalled (no signal 2 min: rim dimmed, warning pip, timer keeps counting, findings count dropped, Cancel + Retry) · finished (transforms in place into LibraryRow's research-finished shape) · reduced-motion (no sweep/arc; colour + step count carry state) | cockpit-dc/13, cockpit-dc/16, foundations-dc/19 | On finish, a screen-level swap — Chats composes both ResearchCard and LibraryRow; never organism-in-organism |
| DocumentBody | Figure Citation SourceList HeadingAnchor Table | rendered · broken-figure (caption + '(image unavailable)' paper-rule box, never silent absence) | library-dc/08, gap-designs/01, gap-designs/02, gap-designs/04, gap-designs/17, gap-designs/18, public-reader-dc/01 |  |
| Composer | Textarea Button Kbd SlashCommandPopover QuotedPassageChip | idle (16px input, focus ring, Send) · streaming (submit flips to destructive-outline Stop — ends the turn only) · argument-mode (command chip + typed argument + <topic> hint + Run) · slash-popover-open · quoted-passage-attached (from Ask about this, dismissible before send) | cockpit-dc/15, cockpit-dc/07, cockpit-dc/08, cockpit-dc/09, cockpit-dc/10, cockpit-dc/11, cockpit-dc/16, cockpit-dc/17, gap-designs/06 |  |
| LibraryRow | Item ShareStatePip Badge SearchMatch LibraryRowActions | resting · selected/hover (amber rim) · shared (green pip, teal rim in audit view) · unshared (hollow pip) · snippet (title + kind badge + date + overflow + snippet with match highlight) · shared-audit (live URL + 'public since' replaces the snippet; stale share ages into warning) · phone-compact (stacked, library-dc/10) · research-finished (absorbed from the retired DocumentCard: research output + share-state badges, title, word/figure count, Open in Library ↗ — one record, exactly one card) | library-dc/01, library-dc/02, library-dc/10, foundations-dc/18, cockpit-dc/13 | Absorbed DocumentCard per B-inv 2026-08-30 |
| UnfurlCard | BrandMark | hero (58/42 split, first image at object-fit: contain with facet-line frame + one facet cut) · no-figure (full-width title, 8%-opacity facet glyph bottom-right — the common case) · withdrawn (no title, no hero, no description, robots noindex) | public-reader-dc/12, public-reader-dc/13, public-reader-dc/14, gap-designs/09, gap-designs/10, gap-designs/11 |  |

## Molecules (19)

| Name | Composes | States/Variants | Frames | Note |
|---|---|---|---|---|
| Figure | Button | default · enlarged (popover over scrim; contained, never cropped; instant close) · broken (caption retained + 1px paper-rule box '(image unavailable)') · measure-width (1px paper-rule frame, radius-md) · full-bleed (authored #wide marker only; edge-to-edge radius 0 below 640px) · first-figure (loading=eager fetchpriority=high; doubles as OG hero) | readingcolumn-dc/01, readingcolumn-dc/02, foundations-dc/23, public-reader-dc/05 |  |
| EmptyState | BrandMark Button | device-unreachable (Retry) · empty-archive (Start a run) · no-matches (Clear filters) · empty-conversation ('/ for commands' kbd hint) · withdrawn (public: left-aligned, reading face on paper, no action — the only member a stranger sees) · not-found ('No document with that id' + Back to the Library) | library-dc/12, cockpit-dc/07, library-dc/03, library-dc/04, library-dc/05, library-dc/09, public-reader-dc/06, public-reader-dc/07, public-reader-dc/08, public-reader-dc/09, public-reader-dc/10, public-reader-dc/11 |  |
| ShareControl | Switch Button | unshared ('no link exists yet') · live (URL + Copy + Open the recipient's page ↗; pip pulses once when the mutation settles) · copied (success toast) · disabled (device asleep — switch greyed, mutation not offered) | library-dc/07, library-dc/09, library-dc/11 |  |
| ShareStatePip | — | shared (green dot) · unshared (hollow ring) · settle-pulse (160ms cross-fade + one 1→1.15→1 scale pulse when the mutation settles — never on the optimistic write) | foundations-dc/22, library-dc/01, library-dc/02, library-dc/07, library-dc/09, cockpit-dc/13 |  |
| ProvenanceHeader | BrandMark Badge | public (mark, wordmark, category badge, publisher name, absolute date, reading time · word count — the entire identity budget, non-sticky, ≤88px desktop / ≤64px phone) · authed (same band + ShareControl slot) · phone (stacked two-line layout) | public-reader-dc/01, public-reader-dc/02, public-reader-dc/03, public-reader-dc/04, library-dc/07, library-dc/11 |  |
| CommandPalette | Command Kbd | open (over scrim, top layer) · filtered (typed query narrows the list) · sections: commands (name + description + ↵ on selection) · go to (Chats, Library) · recent conversations (title + relative time) | cockpit-dc/12 |  |
| AskAboutThis | Button | — | library-dc/08 |  |
| SignInForm | Input Button | form · submitting (button disabled, 'Signing in…', no spinner) · invalid-credentials (which field is wrong is not disclosed) · backend-unreachable (warning banner, credentials-not-sent copy, Retry, password field dropped) | cockpit-dc/01, cockpit-dc/02, cockpit-dc/03, cockpit-dc/04, cockpit-dc/05 |  |
| MobileTabBar | Button | chats-active (amber) · library-active (amber) | cockpit-dc/16, cockpit-dc/17, library-dc/10 |  |
| LibraryRowActions | DropdownMenu Button | — | library-dc/01 |  |
| TableOfContents | — | — | public-reader-dc/01, public-reader-dc/02 |  |
| SuggestedCommands | Kbd | — | cockpit-dc/07 |  |
| ConversationRow | — | resting · active (raised fill) | navrail-dc/01 |  |
| DeviceUnreachableBanner | DeviceStatusIndicator Button | chats ('your holocron is asleep · last seen 4 min ago' + Retry) · library ('your holocron is asleep' + Retry above the degraded panel) | cockpit-dc/10, library-dc/05, library-dc/09 |  |
| SlashCommandPopover | Command | — | cockpit-dc/15 |  |
| LibrarySearchBar | InputGroup Kbd | empty · typed (trailing clear ✕) · kept-through-degradation (query survives device-asleep) | library-dc/01, library-dc/02, library-dc/03, library-dc/04, library-dc/05, library-dc/06, library-dc/10 |  |
| FilterChipBar | ToggleGroup Button | none-active · active (amber outline chips) · audit (Shared chip filled amber pill) · groups divided by hairlines: category · research type · status · share state; 'Clear filters' link at the right | library-dc/01, library-dc/02, library-dc/03, library-dc/04, library-dc/05, library-dc/06, library-dc/10 |  |
| MobileHeader | BrandMark DeviceStatusIndicator | chats (glyph + conversation title + device dot) · library (glyph + 'Library' + document count) | cockpit-dc/16, cockpit-dc/17, library-dc/10 |  |
| HeadingAnchor | — | — | **undrawn** — Drawn only in ReadingColumn.dc source (a '#' affordance beside h2 headings) — no |  |

## Atoms (27)

| Name | Composes | States/Variants | Frames | Note |
|---|---|---|---|---|
| Citation | — | superscript (recommended; plain <a href='#id'>, zero JS) · bracketed (viable if the 44px carve-out is refused) · chip-row (trailing 'Sources 1 2' — pointer:coarse fallback, the only treatment clearing 44px) | gap-designs/01, gap-designs/02, gap-designs/03, gap-designs/17, gap-designs/18 |  |
| SourceList | — | — | gap-designs/04, gap-designs/17, gap-designs/18 |  |
| QuotedPassageChip | — | composer (muted fill, 3px quote bar, doc title + 2-line clamp + 44px dismiss) · transcript (sent: no fill, no dismiss, 3-line clamp — persists on scroll-back) | gap-designs/06, gap-designs/07 |  |
| StreamingCursor | — | blinking (1.06s opacity, step-end — the only persistent motion in the product) · solid (reduced motion) | foundations-dc/20, cockpit-dc/17 |  |
| SearchMatch | — | — | foundations-dc/18, library-dc/01, library-dc/10 |  |
| Kbd | — | — | navrail-dc/01, cockpit-dc/07, cockpit-dc/12, cockpit-dc/15, library-dc/01, library-dc/12 | lib: shadcn/kbd |
| Tool | — | collapsed (one terse line: chevron + summary, 13px muted) · expanded (input/output mono blocks, 140ms ease-out) · running (teal dot + elapsed, no chevron) · failed (destructive text on the collapsed line — legible without expanding) | foundations-dc/21, cockpit-dc/08, cockpit-dc/09, cockpit-dc/14, cockpit-dc/16, cockpit-dc/17 | lib: ai-elements/tool |
| Reasoning | — | streaming (open, bound to isStreaming — no timer; teal dot pulses only while the stream is open) · complete (collapsed resting state, retrospective label 'Reasoned about …', never a duration) | gap-designs/08 | lib: ai-elements/reasoning |
| Conversation | — | — | cockpit-dc/07, cockpit-dc/08, cockpit-dc/09, cockpit-dc/10, cockpit-dc/11, cockpit-dc/16, cockpit-dc/17 | lib: ai-elements/conversation |
| Message | — | user (right-aligned muted bubble) · assistant (card frame with amber facet-line top edge; adopts document typography past 500 words; MessageActions 'copy · ask again' beneath) · interrupted (red dot marker + 'connection dropped after N of M tool calls' + survived-summary + Ask again) · stopped (grey dot marker + 'you pressed Stop at HH:MM' + Ask again) | cockpit-dc/08, cockpit-dc/09, cockpit-dc/10, cockpit-dc/11, cockpit-dc/14, cockpit-dc/16, cockpit-dc/17, gap-designs/07, gap-designs/14 | lib: ai-elements/message |
| DeviceStatusIndicator | — | online (green dot + 'holocron-01 · online') · asleep (amber dot + 'your holocron is asleep · last seen …') | navrail-dc/01, cockpit-dc/06, cockpit-dc/16 |  |
| BrandMark | — | glyph (20px monochrome facet, never a link, never amber) · glyph+wordmark (letter-spaced 0.08em) · outline (EmptyState glyph) · watermark (8% opacity, unfurl no-figure) | cockpit-dc/01, cockpit-dc/05, cockpit-dc/06, cockpit-dc/07, navrail-dc/01, library-dc/03, library-dc/12, library-dc/07, library-dc/11, public-reader-dc/01, public-reader-dc/02, public-reader-dc/03, public-reader-dc/04, public-reader-dc/06, public-reader-dc/07, public-reader-dc/08, public-reader-dc/09, public-reader-dc/10, public-reader-dc/11, public-reader-dc/12, public-reader-dc/13, public-reader-dc/14, cockpit-dc/16, cockpit-dc/17, library-dc/10, gap-designs/09, gap-designs/10, gap-designs/11 |  |
| ReadingProgressRail | — | — | foundations-dc/24, public-reader-dc/02, public-reader-dc/04, public-reader-dc/07 |  |
| Badge | — | kind (research output / digest / transcript) · category (Infrastructure — provenance band) · run status (deep research) | library-dc/01, library-dc/02, library-dc/07, library-dc/10, library-dc/11, cockpit-dc/13, public-reader-dc/01, public-reader-dc/02, public-reader-dc/03, public-reader-dc/04 | lib: shadcn/badge |
| Button | — | primary (filled amber, dark ink) · secondary (outline on card) · destructive-outline (Stop / Cancel — two cancels, two controls, never one label) · link (teal chrome links: Retry, Ask again, Open in Library ↗, Clear filters) | cockpit-dc/01, cockpit-dc/04, cockpit-dc/07, cockpit-dc/09, cockpit-dc/13, cockpit-dc/14, cockpit-dc/15, library-dc/03, library-dc/04, library-dc/07, library-dc/09, gap-designs/06 | lib: shadcn/button |
| Input | — | — | cockpit-dc/01, cockpit-dc/02, cockpit-dc/03, cockpit-dc/05 | lib: shadcn/input |
| Textarea | — | — | cockpit-dc/15 | lib: shadcn/textarea |
| Switch | — | — | library-dc/07, library-dc/09, library-dc/11 | lib: shadcn/switch |
| Progress | — | — | cockpit-dc/13, foundations-dc/19, cockpit-dc/16 | lib: shadcn/progress |
| Skeleton | — | pulse (--muted, shaped like the row it replaces) · static (reduced motion — no pulse) | library-dc/06, gap-designs/12, gap-designs/13 | lib: shadcn/skeleton |
| Toast | — | success ('Link copied') · warning ('No longer shared. The link stops working within 60 seconds.') | library-dc/09, library-dc/07 | lib: shadcn/toast |
| DropdownMenu | — | — | library-dc/01 | lib: shadcn/dropdown-menu |
| Command | — | — | cockpit-dc/12, cockpit-dc/15 | lib: shadcn/command |
| Item | — | — | library-dc/01, library-dc/02, library-dc/10 | lib: shadcn/item |
| InputGroup | — | — | library-dc/01, library-dc/02, library-dc/03, library-dc/04, library-dc/05, library-dc/06, library-dc/10 | lib: shadcn/input-group |
| ToggleGroup | — | — | library-dc/01, library-dc/02, library-dc/03, library-dc/04, library-dc/05, library-dc/06, library-dc/10 | lib: shadcn/toggle-group |
| Table | — | — | **undrawn** — Drawn only in ReadingColumn.dc.html source ('Table 1' — Shard class / Age / Reca | lib: shadcn/table |

## Unclaimed frames

- `foundations-dc/01` — Hue-test decision record (2a amber, chosen) — token specimens only, nothing built from it
- `foundations-dc/02` — Hue-test decision record (2b pink neon, tried and reverted) — rejected palette, nothing built from it
- `foundations-dc/03` — Hue-test decision record (2c hot filament, ruled out) — rejected palette, nothing built from it
- `foundations-dc/04` — Chrome-token palette table — token sheet, no component drawn
- `foundations-dc/05` — Reading-column token palette table — token sheet, no component drawn
- `foundations-dc/06` — The-amber-rule contrast sheet — token usage rule, no component drawn
- `foundations-dc/07` — Type ramp specimen sheet — token sheet, no component drawn
- `foundations-dc/08` — Three-faces typeface sheet — token sheet, no component drawn
- `foundations-dc/09` — Spacing-scale sheet — token sheet, no component drawn
- `foundations-dc/10` — Radius-scale sheet — token sheet, no component drawn
- `foundations-dc/11` — Glow-edge identity-primitive specimen — token sheet, generic card boxes only
- `foundations-dc/12` — Active-glow identity-primitive specimen (running/selected/stalled rims) — token sheet; the rim states are recorded on ResearchCard
- `foundations-dc/13` — Facet-cut identity-primitive specimen (one corner vs rejected four) — token sheet
- `foundations-dc/14` — Facet-line identity-primitive specimen — token sheet
- `foundations-dc/15` — Edge-accent identity-primitive specimen — token sheet
- `foundations-dc/16` — Depth/elevation identity-primitive specimen — token sheet
- `foundations-dc/17` — Focus-ring specimen — token sheet
- `foundations-dc/25` — Zero-motion-zones rule panel — doctrine text, no component drawn
- `foundations-dc/26` — Decision 01 record (publisher string variants) — decisions page; the chosen byline is inventoried on ProvenanceHeader
- `foundations-dc/27` — Decision 02 record (facet-cut spread, rejected variant drawn for rejection) — decisions page
- `foundations-dc/28` — Decision 03 record (cockpit light mode rejected) — decisions page
- `foundations-dc/29` — Decision 04 record (withdrawn page date line rejected) — decisions page; the withdrawn page itself is drawn in public-reader-dc/06-11
- `foundations-dc/30` — Decision 05 record (chrome typeface A vs B) — decisions page
- `gap-designs/05` — G1 'considered and discarded' prose panel (details/popover/tooltip rejections) — decision notes, no component drawn
- `gap-designs/15` — G6 resolution-2 decision panel (/help opens the palette) — decision notes; the illustrative line is not a product surface
- `gap-designs/16` — G7 prefers-contrast:more token-substitution table — token sheet, colour-only substitution, no component

## Notes (decisions for the user)

G1 needs two user rulings: the 44px tap-floor treatment for citation superscripts (carve-out vs pointer:coarse chip-row swap vs bracketed) and whether --paper-mark's licence extends to :target source highlighting. G6 is an unmade product decision — /help as palette-open (one spec sentence, no component) vs a durable transcript HelpResponse; HelpResponse is inventoried but conditional. NavRail 'collapsed' is undecided between a component prop and an (app)-shell layout swap (the deck draws it as separate sibling markup).
