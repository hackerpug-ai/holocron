# DESIGN-009 cycle-1 RED evidence (incumbent build, 2026-09-10)

Environment: real built vinext Worker (`pnpm --filter @holocron/web build:worker`
+ `dev:worker`, port 8788) with the real platform origin up
(`bun packages/platform/src/index.ts`, port 4111, `holocron_nonprod` DB) —
SPRINT gate steps 1-5 environment, never next dev, never a mocked transport.
Token: `share-e2e-neverminted` (grammar-valid, absent at the origin — the
byte-identical branch to a revoked token).

## Failing oracles today

| Oracle | Required | Observed (red) |
|---|---|---|
| Tab title (`title.txt`) | `<title>This document is no longer shared</title>` | `<title>holocron</title>` — the root layout fallback falls through |
| Designed two-tier state | promoted statement + supporting line | one 34-character `<p>` only (no heading element, no supporting tier) |

## Holding oracles today (must not regress)

| Oracle | Required | Observed |
|---|---|---|
| og/twitter meta count (`og-twitter-count.txt`) | 0 | 0 |
| Status (`headers.txt`) | 404 | 404 |
| Whole-document text extraction (`body-char-count.txt`) | > 40 | 43 — but only because the extraction includes the fallback `<title>holocron</title>` text; the page's own visible copy is 34 characters, under the locked scenario's > 40 floor |

## Baseline colour-scheme run (`colour-scheme-baseline.txt`)

`playwright test colour-scheme.spec.ts --project=chromium --grep "withdrawn"`
against the incumbent one-tier markup: 1 passed — the incumbent SUBSTRING
getByText pin matches the single line. This is the baseline the pin moves from;
after the move to `{ exact: true }` the pin targets the promoted primary
statement only, and the 404 + opaque rgb(255,255,255) oracles are unchanged.
