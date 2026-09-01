# design-deconstruct — preflight audit & run plan

Written by `pixel-perfect:design-deconstruct` before execution. Nothing has been rendered,
deconstructed or generated yet; this file is the analysis behind the four decisions asked in chat.

Source: `.spec/prds/web-client/designs/concepts/`

---

## 1. Settled facts (evidence on disk — not asked)

| Fact | Value | Evidence |
|---|---|---|
| Engine | `deconstruct-engine` (ships in-plugin, always used) | workflow Step 0.1 |
| Renderer | Chrome headless available → full PNG/PDF renders | `/Applications/Google Chrome.app/…` present; node v24.14.0, python3 3.14.7, PIL 12.2.0 |
| Source kind | Claude Design HTML decks (`<x-dc>`, `design_doc_mode="canvas"`), **not** bundled | no `__bundler/template` in any file; `support.js` is the dc-runtime |
| Legacy manifest | migrated | `design/manifest.yaml` → `design/manifest.json` v5.0.0 (see §5) |

## 2. What the six decks actually are

Each deck is one wide canvas `<section>` of stacked screens. Two of them are **partials**
pulled into the others at runtime via `<dc-import name="…">`, so they are not standalone screens:

| File | Role | Evidence |
|---|---|---|
| `Foundations.dc.html` (115 KB) | **Design-system deck** — colour tokens, chrome tokens, type scale, palette decisions | headings: "Colour", "Chrome tokens", "Decision · 2a, amber held"; two `<section>`s, 1600px |
| `Cockpit.dc.html` (81 KB) | Product surface — authed cockpit: chats, streaming, cancel, sign-in, device-asleep | heading "The operator cockpit"; 6× `<dc-import name="NavRail">` incl. `asleep="{{true}}"` |
| `Library.dc.html` (71 KB) | Product surface — `/library` results/filters + `/library/[documentId]` | 4× `NavRail active="library"`, 2× `ReadingColumn` (desktop + phone) |
| `Public Reader.dc.html` (33 KB) | Product surface — `/d/[token]` | heading "The page the stranger sees"; 4× `ReadingColumn` = light/dark × desktop/phone |
| `NavRail.dc.html` (6.6 KB) | **Partial**, imported by Cockpit + Library | no `<section>`; imported 10× |
| `ReadingColumn.dc.html` (18 KB) | **Partial**, imported by Library + Public Reader | no `<section>`; imported 6× |

**Consequence for Step 1 (normalize).** The engine consumes **one** concept HTML, and
`<dc-import>` is resolved by `support.js` against **sibling files**. So the whole folder is copied
to `design/concepts/` (or the chosen output's `concepts/`) preserving `support.js` and both
partials, and one merged concept HTML concatenates the three product decks' `<section>`s. Copying a
single deck out on its own would break its imports and preflight would fail closed on a partial
render.

`Foundations.dc.html` is passed separately as `--tokens-from`, which is exactly the flag's purpose:
Phases 1–2 read the system deck for tokens/atoms while Phases 3–5 read the product concept.

**Frame selector.** No `class="fr"` elements exist in these decks, so the engine's default
`FRAME_SELECTOR=.fr` matches nothing and preflight would fall back to one full-page reference frame
per deck (a ~3040 × very-tall capture). The run will set `FRAME_SELECTOR` to the canvas' own screen
wrapper so reference frames are per-screen rather than one giant image.

## 3. The four open decisions

### D1 — Where the output goes, and whether the root manifest is touched

The repo root `design/` belongs to the **mobile** (Expo / NativeWind / rn-reusables) pixel-perfect
project — its manifest lists 17 atoms and 7 screens at phase `integrate`. The workflow's default
paths (`design/system/`, `design/theme-seed.json`, `design/deconstruction.json`, plus Step 3.3's
`deconstructed: true` marker on `design/manifest.json`) would write this **web** design system into
the **mobile** project's namespace and mark the mobile manifest as deconstructed from a web deck.
That is why the location is asked rather than defaulted.

### D2 — HTML-only vs native reconstruct

Step 0.3 resolves the target framework by detection. Detection here finds the **root
`package.json`, which post-monorepo is a thin pnpm workspace orchestrator** (the Expo React Native
app is `packages/mobile`) — either way, the wrong answer for this design. The PRD
declares the real target (`10-technical-requirements/07-ui-infrastructure.md`): Next.js App Router +
shadcn/ui + AI Elements Open Code, all under `packages/web`. **`packages/web` today is only the
private `@holocron/web` placeholder** created by the monorepo migration — a `package.json` and a
README, no app code. Native mode (Step 2.5) would have to
scaffold that whole app and run every layer gate — which is what `init → scaffold → build` exist to
do — so html-only is proposed.

### D3 — Whether Phase 5 is gated by a view inventory

`--views-from` makes an external route→state inventory the checklist for Phase 5, verified by
`_coverage.mjs`. Without it, Phase 5 emits a folder per drawn frame, passes every audit, and can
silently under-cover the product.

`10-technical-requirements/10-routing.md` has the content (9 UI routes with rich state lists) but
**not the format**: `_coverage.mjs` requires per-route `##`/`###` sections each containing a table
whose header row starts `| # | State |` or `| # | Variant |`. The routing doc's table is
`| Route | Path | Kind | Rendering | States | … |`, so passing it directly exits 2 and the run falls
back to deck-driven views with an explicit "coverage unknown" warning.

The routes and their documented states, ready to be transcribed into the required format:

| Route | States |
|---|---|
| `/d/[token]` | document · withdrawn (404) · device unreachable (5xx) |
| `/chats/[[...conversationId]]` | empty · idle thread · streaming turn · tool call in flight · device unreachable · cancelled |
| `/library` | results · empty archive · no matches · device asleep |
| `/library/[documentId]` | document · not found · device asleep · text-selection ("Ask about this") |
| `/sign-in` | form · submitting · invalid credentials · auth backend unreachable |

Plus the non-screen routes (`/d/[token]/assets/[id]`, `/`, `/api/trpc/[trpc]`, `/api/auth/[...all]`)
which are handlers/redirects and are not mocked.

### D4 — Doctrine

`--doctrine` files are injected **verbatim** into every design-execution preamble and **override the
concept on conflict**. `07-ui-infrastructure.md` is an unusually good fit: it is marked
`stability: CONSTITUTION` and contains the exact banned-primitive material the flag exists for —
the chrome/column rule, the full token table with both themes, the "no chrome inside the measure"
ban list, the identity-primitive forbidden-inside-measure column, the motion table, and a "Do NOT
build" list. `10-routing.md` (also CONSTITUTION) adds the route/state discriminator.

## 4. Run shape once decided

```
copy concepts/ (6 decks + support.js) → <output-root>/concepts/
author merged concept  →  <output-root>/concepts/web-client.html   (3 product decks)
preflight (FRAME_SELECTOR set)  →  reference frames, fails closed on blank
engine: web-client.html --tokens-from Foundations.dc.html [--views-from …] [--doctrine …]
  T1 tokens → T2 atoms → T3 molecules → T4 organisms → T5 views   (sequential first run)
final audit: _audit.mjs · _sanity.py · [_coverage.mjs] · _build-catalog.mjs
```

`--parallel` is left off (engine guidance: run a new concept's atoms sequentially first).
`--fidelity` is left off (advisory vision pass; can be added on a re-run).

## 5. Manifest migration performed (mandated, data-preserving)

`design/manifest.yaml` → `design/manifest.json`, version `5.0.0`, `platforms` array → object
(`mobile-ios`, `mobile-android`). Two deviations from the literal migration recipe, both recorded in
the manifest's own `migration_notes`:

- The non-standard `integrate` phase/gate is **kept** per platform. The recipe's copy-list
  (scaffold, plan, atoms, molecules, compose) does not mention it, and dropping it would lose the
  project's actual current state.
- Screen `atoms: [...]` arrays were renamed `atoms_hint` and `controls: true` flags dropped, per the
  v8 rule that authored composition edges and stored `controls` flags are **not** gate authority.

**Not performed:** the pre-8.0 catalog-capture migration (`capture` block + `design/goldens/`) for
the mobile platforms. It requires a real `sandbox:capture` command that does not exist and a real
baseline run over the shipping mobile app — unrelated work on a different platform. Until it is run,
`pixel-perfect:status` / `verify` on `mobile-*` cannot be trusted. Flagged, not silently skipped.
