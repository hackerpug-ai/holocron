# DESIGN-010 — cycle 1 evidence

## System under test (real services, no stubs)

The named verification service, booted by hand because the turnkey harness
refuses to run in this worktree (see "Harness note" below):

```
Playwright (WebKit + Chromium, 1.62.1)
  -> built vinext Worker on wrangler --local workerd, 127.0.0.1:8788
     (`pnpm --filter @holocron/web run build:worker` then
      `pnpm exec wrangler dev --local --port 8788
         --var ORIGIN_BASE_URL:http://127.0.0.1:4131`)
     -> packages/web/lib/public-reader/origin.ts  GET /article/share-e2e-long
        -> Hono platform origin, 127.0.0.1:4131
           (`PORT=4131 bun packages/platform/src/index.ts`)
           -> Postgres holocron_nonprod
```

Proof the target is the real seeded document, not a shell:

```
$ curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-long
200
112246 bytes; 14 `href="#..."` heading anchors; contains
`memory-bandwidth-the-quiet-ceiling`
```

Proof the floor is CSS the build actually emitted — from the served stylesheet
`/_next/static/css/layout.DjybWn_V.css`:

```css
@media (pointer:coarse){
  .pointer-coarse\:min-h-\[var\(--tap-min\)\]{min-height:var(--tap-min)}
  .pointer-coarse\:min-w-\[var\(--tap-min\)\]{min-width:var(--tap-min)}
  .pointer-coarse\:items-center{align-items:center}
  .pointer-coarse\:justify-center{justify-content:center}
  .pointer-coarse\:opacity-60{opacity:.6}
}
```

`--tap-min` resolves to `44px` from `styles/tokens.css:150`; no literal `44px`
appears in the component.

## RED (HEAD, before the component changed)

`cycle-1/red/playwright-red.json` — 8 results, `expected: 2, unexpected: 6`.

| test | chromium | webkit |
|---|---|---|
| every-heading-anchor-clears-the-44px-tap-floor-at-coarse-pointers | failed | failed |
| the-fine-pointer-glyph-keeps-its-typographic-box-and-hover-reveal | passed | passed |
| the-tap-floor-holds-with-javascript-disabled | failed | failed |
| the-coarse-pointer-glyph-is-visible-not-suppressed | failed | failed |

The fine-pointer case is the control: it is green at HEAD by design and turns
red only if the coarse floor leaks across the media query.

Failure text, AC-1 (webkit):

```
Error: the narrowest of 14 coarse-pointer anchors is 14.1875px wide
       (href #why-inference-cost-curves-decide-where-models-run); --tap-min is 44
Expected: >= 44
Received:    14.1875
```

Failure text, AC-4 (both engines):

```
Error: HeadingAnchor's doc comment must quote
  .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md:383 verbatim
```

## GREEN (after the change, Worker rebuilt)

`cycle-1/green/playwright-green.json` — `expected: 8, unexpected: 0, skipped: 0`.
All four tests pass in BOTH projects.

## Measured, RED -> GREEN

| measurement | engine | RED | GREEN |
|---|---|---|---|
| coarse anchor box (min of 14) | webkit | 14.19 x 27.81 | **44.00 x 44.00** |
| coarse anchor box (min of 14) | chromium | 14.17 x 27.83 | **44.00 x 44.00** |
| coarse computed `opacity` | both | 0.6 | 0.6 (unchanged) |
| coarse computed `min-width` | both | 0px | 44px |
| **fine** anchor box at rest | webkit | 16.75 x 32.5 @ opacity 0 | 16.75 x 32.5 @ opacity 0 |
| **fine** anchor box at rest | chromium | 16.75 x 32.5 @ opacity 0 | 16.75 x 32.5 @ opacity 0 |
| **fine** parent `h2` box | webkit | 664.0625 x 35.53125 | 664.0625 x 35.53125 |
| **fine** parent `h2` box | chromium | 672 x 35.46875 | 672 x 35.46875 |

The fine-pointer h2 box is byte-identical across the change in both engines —
that is AC-2's "nothing inside `.measure` changes" claim, measured rather than
asserted.

## Correction to the task file's design note

The task states the growth is "in min-size on an already-`inline-flex` box, not
padding, so the heading's own line box and baseline are untouched." The first
half holds; the second does not, and the measurement says so:

| coarse `h2` line box height | RED | GREEN |
|---|---|---|
| single-line headings (webkit) | 30.34 | 44.00 |
| two-line headings (webkit) | 58.16 | 71.81 |
| single-line headings (chromium) | 30.05 | 44.00 |
| two-line headings (chromium) | 57.88 | 71.83 |

An in-flow inline-level box always contributes its own height to the line box
that contains it, whatever `vertical-align` does with it — so ANY 44px-tall
in-flow anchor grows the phone heading by ~13.7px. Avoiding that needs the box
out of flow (`position: absolute`), which this task's anti-pattern list
forbids. No acceptance criterion grades the coarse `h2` box, so this is
reported, not resolved. Fine pointers are unaffected (table above).

## Gates

| gate | command | result |
|---|---|---|
| 1 RED first | see above | 6/8 red at HEAD, incl. both primary-AC results |
| 2 one test per AC | `playwright test --list` | exactly 4 tests, exact titles |
| 3 governed surface | `e2e_surface_check.py --governed` | `surface_ok=true`, exit 0 |
| 4 zero client JS | `pnpm --filter @holocron/web verify:public-tree` | exit 0, `allowed_client_files: 1` (`error.tsx`) |
| 4 typecheck | `pnpm typecheck` (root) and `--filter @holocron/web typecheck` | exit 0 |
| 4 lint | `biome check` over the 3 touched files | exit 0, no findings |
| 5 scope | `git diff --name-only` | 3 write-allowed paths + `.tmp/DESIGN-010` evidence |
| — boundaries | `pnpm --filter @holocron/web fallow:boundaries` | `No issues found` |

### Repo-wide lint: pre-existing, reproduced

`pnpm lint` (root, repo-wide) exits 254 `Linter process terminated abnormally
(possibly out of memory)`. Reproduced identically on a subtree this task never
touched: `pnpm exec biome check packages/platform/src` -> 254, same message
(`cycle-1/green/lint-untouched-platform.log`).

`pnpm --filter @holocron/web lint` completes and reports 6 pre-existing errors
in five files, none of them touched by this task and four of them explicitly
write-prohibited by it (`cycle-1/green/lint-web.log`):

```
components/ui/ai-elements/prompt-input.tsx  useOptionalChain, noImgElement, noExplicitAny
components/ui/scroll-area.tsx               noUnusedImports
components/ui/sidebar.tsx                   noDocumentCookie
scripts/verify-hostile-public-boundary.mjs  organizeImports, noUselessEscapeInRegex, noUnusedVariables
scripts/verify-origin-boundary.mjs          noUnusedVariables
styles/tokens.css                           noImportantStyles   (write-prohibited: READ04-002 owns it)
```

The pre-commit hook lints STAGED files only, so it gates exactly the three
files this change touches; all three are clean.

## Harness note (why the stack was booted by hand)

`pnpm e2e:web` fails closed before Playwright with exit 5:

```
e2e-web: FAILED — run-scoped worker binding provisioning refused
  detail: a .dev.vars with non-harness content already exists in packages/web —
  the harness provisions its own run-scoped bindings and refuses to overwrite an
  operator-provisioned file; remove it first if the harness should manage
  bindings for this run
```

`packages/web/.dev.vars` is an operator file carrying a REAL
`CF_ACCESS_CLIENT_SECRET` (not the harness's local placeholder), so it was left
untouched — a credential file is not something a task moves aside on its own.
The stack was therefore booted directly with the harness's own commands, and
port 4111 was left alone (occupied by a sibling session's `holo service:up`,
whose `/article/:token` returns 500 — a different database).
`--var ORIGIN_BASE_URL:...` overrides the `.dev.vars` value at wrangler dev
without writing to the file.
