# EDGE-003 — RED/GREEN evidence (cycle 1)

## RED (`red/verify.log`)

Captured against the real cold stack (workerd on 127.0.0.1:8988, real Hono origin
on 127.0.0.1:4311, seeded `holocron_nonprod` with `share-e2e-long` present — the
document was seeded, so this RED is not a missing-row red).

The failure is the AC-3 anti-vacuity mutation: a `<div class="skeleton">` was
injected into the document for the first ~800ms (a loading placeholder) and
removed before load. The per-frame census recorded a maximum placeholder count
of **1**, so the spec failed:

```
Error: the maximum per-frame placeholder/dialog/spinner count is zero
  Expected: 0
  Received: 1
```

This proves the per-frame census is the oracle, not decoration: a post-load
`querySelectorAll` on the same selectors returns 0 in this state (the injected
element is gone by load), so a spec that only queried post-load would have
passed vacuously. Exit code was 1.

## GREEN (`green/verify.log`)

After removing the injected skeleton, the identical locked command passes
against the cold stack:

```
1 passed (4.1s)
```

The navigation read `x-holocron-cache: MISS`, the first contentful paint
element was a `<p>` (`Every deployment decision for a language model…`), the
per-frame placeholder maximum was 0 across 202 frames, zero Set-Cookie, no
redirect, and the JavaScript-disabled raw body contained `Batch size above 32`.
Exit code was 0.

## Warm-path (AC-2 / TC-2) — observed, not persisted here

Pre-warming the key (`curl -si …/d/share-e2e-long`) then re-running the locked
command produced `attempts: 2` with `cacheStates: [HIT, MISS]`, the second
navigation landing at `atMs: 62914` (within the 58s–65s window), and the same
GREEN pass. This confirms the TTL wait-out path works and is not the flaky path
a retry would paper over.
