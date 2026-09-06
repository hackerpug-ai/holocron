# DESIGN-006 — evidence pointers (cycle 1)

Real-WebKit measurements against the BUILT vinext Worker (never a dev server),
iPhone 14 descriptor at 390x844 with `prefers-color-scheme: light` (and a
plain 1440px light context for the desktop token end), origin on 127.0.0.1:4211
serving `holocron_nonprod`, worker on 127.0.0.1:8888. Harness:
`node .tmp/DESIGN-006/probe-band.mjs <label> <baseUrl> <outPrefix>`
(observations, not assertions — judgments below are read off the values).

## The temp fixture harness

`packages/web/app/(public)/design006-band-fixture/page.tsx` existed ONLY for
the green run (built into the worker, served at `/design006-band-fixture`,
HTTP 200 — see `cycle-1/green/green-green.jsonl`) and was DELETED before this
commit (`final-teardown-probe.txt`: fixture 404, real page 200,
`public-tree-final.txt`: guard scans 5 files again). It rendered the real
`ProvenanceHeader` with the task's AC-3 fixture props inside the same
`.reading-column`/`.reading-measure-pad` wrappers `PublicReaderScreen` uses —
the caller wire itself is READ02-002's (parallel wave, not landed on main at
292c8941).

## AC-1 — band addressable, inside its own box

- RED  (`cycle-1/red/red-red.jsonl`): `selector: 0` — `[data-provenance-band]`
  matches nothing; the legacy header overflows: `scrollHeight 80 > ceil 64`
  (long), `76 > 64` (figures). The task's author-measured 71 became 76/80 in
  this environment (WebKit 1.62.1 font raster) — same defect, larger here.
- GREEN real page (`cycle-1/green/green-green.jsonl`): `selector: 1`,
  bottom edge `96 <= 211` (`14.5% <= 25%` of 844).
- GREEN fixture (label wired): `scrollHeight 63 <= ceil 64` — overflow FALSE.
  The date format IS the fix, as the task note claimed.
- Screenshot: `green-green-fixture-390.png`, `green-green-long-390.png`.

## AC-2 — token-owned ceiling, no Tailwind literal

- RED: matched rule provenance is `.max-h-16 { max-height: calc(var(--spacing)*16) }`
  and `@media (min-width:40rem) .sm:max-h-[88px] { max-height: 88px }`;
  component source contains both banned strings.
- GREEN: computed `max-block-size` `64px` @390 / `88px` @1440, and the matching
  rules declare `var(--band-block-phone)` / `var(--band-block-desktop)`
  (`ruleDecls` in green-green.jsonl; no max-h rule matches anymore).
  Source grep: `max-h-16` / `max-h-[88px]` absent (recorded in the run log).
  `position: static` — the band stays non-sticky.

## AC-3 — absolute human date, machine instant intact

- RED: `<time>` text is the raw ISO instant on every real page.
- GREEN fixture (`publishedAtLabel="12 March 2026"`,
  `publishedAt="2026-03-12T00:00:00.000Z"`): text `12 March 2026`, attribute
  `2026-03-12T00:00:00.000Z`, `badStrings: []` (no undefined / Invalid Date /
  11 March 2026), no T-separator in the visible time text.
- Screenshot: `green-green-fixture-390.png`.

## AC-4 — zero client JS, no new affordance

- `verify:public-tree` exit 0 with the fixture route present AND after its
  deletion (`tc-5-public-tree.txt`, `public-tree-final.txt`); `error.tsx`
  remains the only client-directive file.
- `affordanceCount: 0` (a/button/input/select/textarea/role=button/role=dialog/
  cookie/sign) inside the band on every probed page and viewport.

## Declared cross-task dependencies (not failures of this task)

1. **TC-1/TC-2/TC-4** (`public-reader-first-screen.spec.ts`) and **TC-3**
   (`theme-token-contract.spec.ts`): both files do not exist yet — the first
   is DESIGN-007's deliverable ("MUST title the test exactly …"), the second
   is Wave-C surface. Recorded verbatim in `green/tc-1-2-4-declared-dependency.txt`
   and `green/tc-3-declared-dependency.txt` ("Error: No tests found").
2. **Real-page `<time>` still shows the raw instant** (long: midnight legacy
   `date`, figures: `createdAt` epoch): `app/(public)/d/[token]/page.tsx`
   consumes the legacy `article.date` field and `PublicReaderScreen` does not
   pass `publishedAtLabel` yet — both files are READ02-002's WRITE scope
   (parallel wave; not on origin/main at fetch time). The origin already
   serves PLAT-006's `publishedAt: 2026-03-12T12:00:00.000Z` (noon UTC), so
   the wire is a one-field rename on their side. Until it lands, the real
   page keeps today's overflow (80/64); gate steps 11–14 measure green only
   after both tasks merge — by design, on the same trunk.
3. `pnpm --filter @holocron/web typecheck` (TC-6) exits 0 with the prop typed
   optional; READ02-002's landing makes the label unconditional at the call
   site without any further change to this component.
