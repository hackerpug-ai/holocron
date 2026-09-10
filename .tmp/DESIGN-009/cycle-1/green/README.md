# DESIGN-009 cycle-1 GREEN evidence (final source, 2026-09-10)

Environment: real built vinext Worker from THIS worktree's final source
(`pnpm --filter @holocron/web build:worker` + `dev:worker`, port 8788) with
the real platform origin up (`HOLO_ORIGIN_REQUEST_LOG=1 HOLO_KEY_MCP=… bun
packages/platform/src/index.ts`, port 4111, `holocron_nonprod` DB) — SPRINT
gate steps 1-5 environment, never next dev, never a mocked transport.
Token: `share-e2e-neverminted` (grammar-valid, absent at the origin — the
byte-identical branch to a revoked token). Fresh renders verified via
`x-holocron-cache: MISS` after waiting out the 60s negative-cache TTL
(`rm -rf packages/web/.wrangler/state` is blocked by the Critical-File Guard
in this session; TTL expiry is the equivalent cold-edge observation).

## All oracles green

| Oracle | Required | Observed |
|---|---|---|
| Tab title (`title.txt`) | `<title>This document is no longer shared</title>` | exactly that |
| og/twitter meta (`og-twitter-count.txt`) | 0 | 0 |
| Whole-document text (`body-char-count.txt`) | > 40 | 117 (`This document is no longer shared This document is no longer shared. The author has withdrawn it from public sharing.`) |
| Status (`headers.txt`) | 404 | 404 |
| Sign-in/log-in/account copy | 0 | 0 |
| Seeded prose leak | 0 | 0 |
| `<h1>` count | 1 | 1 |
| Colour-scheme run (`colour-scheme.txt`) | 1 passed | 1 passed — 404 + opaque rgb(255,255,255) oracles hold, exact-true pin resolves on the two-tier markup |
| `verify:public-tree` | exit 0 | exit 0 (`verify-public-tree.txt`) |
| `typecheck` | exit 0 | exit 0 (`typecheck.txt`) |
| `lint` | exit 0 | exit 0 (`lint.txt`; 18 pre-existing warnings in untouched files) |

## Implementation notes

- `not-found.tsx`: two-tier markup (h1 `text-h3` verbatim primary + one
  `text-body text-paper-ink-muted` supporting line), measure-constrained
  column, ShareIcon retained, token-only classes, zero JavaScript.
- The truthful tab title needed a SECOND mechanism beyond the task's assumed
  one: under vinext, a 404 renders through the not-found boundary whose head
  is assembled from layouts + the boundary module — the page's
  `generateMetadata` never runs once the page throws `notFound()` (verified:
  `page.tsx` withdrawn-branch title alone still served `<title>holocron</title>`).
  Fixed with a static `metadata` export on `not-found.tsx` (the boundary leaf
  source, `app-page-http-access-fallback-metadata.js`), the literal verbatim.
  The `page.tsx` withdrawn-branch `{ title }` return required by the task's
  MUST is kept and returns only the title field.
