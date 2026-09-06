# Public reader — colour-scheme states

One view, three colour-scheme states. This document is the design contract for
`packages/web/styles/tokens.css` on the public reader surface (`/d/<token>`):
how light, dark and no-preference are expressed, why the reader gets no
affordance, and what each state must measure.

Design artifacts: `Foundations.dc.html`, `ReadingColumn.dc.html`,
`Public Reader.dc.html` (same directory).

## State matrix

| State | Token source | `color-scheme` | Who consumes it |
|---|---|---|---|
| **Light** | `:root` | `light` | Every consumer by default; the public tree when the OS reports light (or no preference) |
| **Dark (OS)** | `@media (prefers-color-scheme: dark) { :root { … } }` | `dark` | The public tree following the reader's operating system |
| **Dark (class)** | `.dark` | `dark` | The class-locked operator shell only — never the public tree |
| **No-preference** | *not a block* — the absence of a dark media match resolves to `:root` | resolves to `light` | Readers whose OS reports no preference |

Light is `:root`. Dark is declared twice for two different consumers — the
media block for the public tree, the `.dark` class for the operator shell —
and the two dark blocks are one **matched set**: identical property set,
whitespace-collapsed identical values, `color-scheme` included. The
`--facet-line` gradient is formatted identically in both dark sources so the
pair is byte-identical, not merely value-identical. No-preference is not a
third block; it is what the cascade already does when the dark media query
does not match.

## No affordance, by design

There is no interaction here. The state matrix is driven entirely by the
reader's operating system through `prefers-color-scheme`: **no toggle, no
control, no persistence, no theme class, no inline theme script, no flash.**
The absence of an affordance is the design decision — a public reader follows
the reader's own machine, and the governed surface policy
(`.spec/e2e-policy/surface.json`) enforces the corollary: `?theme=`,
`localStorage.setItem` and `classList.add('dark')` are banned patterns on this
surface. `.dark` exists for the operator shell; nothing in the public tree may
set it.

## Prose links resolve from the design system

Body-prose anchors resolve `var(--paper-link)` with `:visited` pinned to the
same ink (`.typeset a, .typeset a:visited`), because the UA palette fails the
dark paper: default blue ≈ 2.06:1, `:visited` purple ≈ 1.76:1. Measured pairs
against `--paper`:

| Pair | Light | Dark | Floor |
|---|---|---|---|
| `--paper-ink` (body ink) | 17.96:1 | 16.11:1 | ≥ 7:1 |
| `--paper-link` | 7.50:1 | 12.05:1 | ≥ 7:1 |
| `--paper-ink-muted` | 7.47:1 (`#4f5563`, retuned from `#5a6170` at 6.22:1) | 8.66:1 (`#a6aebc`, untouched) | ≥ 7:1 |

The muted-ink retune exists because the provenance band is the entire
what/who/when budget on this surface, rendered at a measured ~14px.

## The phone measure

The reading column at 390px is viewport-minus-gutters, so on a phone the
gutter **is** the measure. `--gutter` is
`clamp(0.25rem, 2.75vw - 7px, 2rem)`: the phone end drops to 4px (column
382px), the mid term crosses the 2rem max at ≈1418px, so `--gutter` still
resolves to exactly 32px at 1440px. `--text-body` and `--text-lead` are
CONSTITUTION values and are not touched; the measure is bought with the gutter
alone.

### Gutter retune — measured against the seeded document

- **Method.** DOM Range line walk (gate-step-15 snippet, verbatim): character-by-character
  over the first >300-character paragraph's first text node, grouped by line-box top, ragged
  final line dropped. The instrument exists because character counts move with word length —
  the fixture prose is what the assertion sees.
- **Pre-integration bounds (recorded, real WebKit).** Baseline at a 350px column:
  min 36 / max 45 / avg 40.4 — the max sat exactly on the floor with 0 margin. Full-bleed
  bound at a 390px column (`--gutter: 0px`): max 49 / avg 43.6 — the decisive bound proving
  the 45-average is unreachable at 390px within the PRD type scale, which is why the
  contract gates MAXIMUM. These two bounds motivated the retune; the result below is no
  longer interpolated from them.
- **Result (measured, cycle 2).** Real WebKit at 390×844, light, against the built Worker
  serving the real seeded `share-e2e-long` document (4,200+ words, first >300-char
  paragraph = 1,338 characters, 29 full lines): **min 38 / max 51 / avg 43.1**. Max clears
  the 45-character floor with a 6-character margin and sits inside the gate band
  (45–75, target ≥ 48); avg 43.1 lands where the gate expects (~43–44). A repeat run
  reproduced the identical triple. Artifact: `.tmp/DESIGN-005/cycle-2/rangewalk-green.json`
  (full per-line length array; derived min/max/avg recomputable from it). Token-level
  values verified in real WebKit against the built Worker this pass: the `--gutter`
  expression is unchanged and its used value resolves 4px at 390 / 32px at 1440 (cycle-1
  probe); `.typeset p` font-size unchanged (18.169px in both RED and GREEN states
  without `-webkit-text-size-adjust`).

## Band geometry tokens (for DESIGN-006)

`--band-block-phone: 64px` and `--band-block-desktop: 88px` ceiling the
provenance band's block size, phone and desktop ends. They are layout tokens,
colour-independent, so they live in `:root` only — the dark blocks carry
palette, not geometry.

## Column-bound title

The public reader's `<h1 class="reading-title">` renders outside `.typeset`
(READ02-002). It shares the reading-column title treatment by selector-list
widening — `.typeset h1, .reading-title` — one declaration block, no
duplicate: `--text-title`, `--leading-title`, weight 700,
`text-wrap: balance`, verified in real WebKit this pass (UA default was
2em/400/no balance).
