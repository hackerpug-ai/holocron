# FIX-GATE-12 — gate step 12: sprint-10 chips collector trips on sprint-13's summary span

- **status**: fix
- **sprint**: sprint-13 — what is public under his name is answerable by scanning
- **amends**: `packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts` (collector logic only)

## The failure

The human gate's step 12 re-runs sprint 10's locked chips spec to prove the paged
list kept sprint 10's first page:

```
E2E_SEARCH_GATED=1 E2E_BASE_URL=http://127.0.0.1:8788 \
E2E_ORIGIN_URL=http://127.0.0.1:14112 E2E_HOLO_KEY_WEB=e2e-web-bff-key \
HOLO_DANGEROUS_ALLOW_PROD_DB=1 DATABASE_URL="$DATABASE_URL" \
pnpm --filter @holocron/web exec playwright test \
  packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts \
  --project=chromium \
  --grep "UC-LIB-02/chips-narrow-the-archive-and-combine-with-a-query"
```

Deterministic 2/2 failure. The spec's filter-row collector
(`chips-narrow-and-combine.spec.ts` ~:224-233) reads the Library filter bar and
receives `["Category","Research type","Status","Share state", null]` — five
matches for `[data-testid^="library-filter-"]` where the ruled order expects
four labeled controls.

## Root cause

Sprint-13's DESIGN13-002 added a FilterFacet `summary` render inside the facet
trigger — `packages/web/components/molecules/FilterBar.tsx` ~:114-130. The
summary span carries `data-testid="library-filter-share-summary"` (line 126),
which also matches the spec's `[data-testid^="library-filter-"]` prefix locator,
and it has no `aria-label`, so it appends a fifth, label-less `null` entry. The
span is aria-live metadata (`aria-live="polite"`, the `26 public` count) inside
the Share state combobox trigger — it is not a facet control.

The spec's behavioral pins still hold: the blind judge confirmed first paint
still reads `50 of 200 documents`, and the chip-combining pins are untouched.
Only the collector trips.

## Approved amendment

Amend ONLY the collector logic in
`packages/web/e2e/sprint-10/chips-narrow-and-combine.spec.ts`: the filter-row
collector skips elements that carry no accessible label. No behavioral
assertion changes — every pin (first paint 50/200, Shared 26 documents, Unshared
50 of 174, chip combining) remains byte-identical. One comment names the
sprint-13 summary span as the reason.

GREEN exposed a second consumer of the same list: the single-row layout reading
(~:260-272) maps `offsetTop` over the same `[data-testid^="library-filter-"]`
matches, so the label-less span registered as a second row and tripped the
"single row" pin. The same label-less-element skip was applied there; the
assertion statements themselves are untouched.

## Verification (real held world)

1. RED before GREEN: step-12 command run BEFORE the fix, failing output saved
   under `.tmp/FIX-GATE-12/red/`.
2. After the fix: step-12 command passes (`1 passed`), saved under
   `.tmp/FIX-GATE-12/green/`; the full chips spec (same file, no grep) proves
   no other test in it regressed.
3. World proof by psql on the private cluster: 200 published | 26 shared |
   174 unshared, doc …c8 not public.
4. Gates: `biome check` on the touched file and `pnpm --filter @holocron/web
   typecheck` exit 0.
