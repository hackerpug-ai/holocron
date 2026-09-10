# TASK: READ03-004 — The /d/[token]/opengraph-image route handler: ImageResponse under vinext, route-owned immutable cache + x-holocron-cache stamp, ungated by construction

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** FEATURE · **Points:** 5 · **Wave:** C
> **Status:** ✅ Completed
>
> **Commit:** 623c13d80c4d1b6be21c8e96ae1888ab5a7a90ed (merged to main in f18de64e, cycle 2 APPROVED; cycle 1 = 94d20870 with one TC-5 clause-3 declaration-comment finding)
> **Assignee:** cloudflare-workers-implementer · **Priority:** P0 · **Proposed by:** cloudflare-workers-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Serve the composed unfurl card at GET /d/[token]/opengraph-image as a plain Next route handler on the built vinext Worker: token through the existing origin client, ArticleDoc and hero bytes over the existing privileged hops, ImageResponse at exactly 1200x630 consuming READ03-003's composition, variants hero/no-figure/neutral derived from READ03-001's nomination, route-owned cache headers per branch, and an x-holocron-cache stamp reusing proxy.ts's exported constant.

## Why

A crawler fetching the og:image URL the page advertises on share-e2e-figures receives 200 image/png, >1000 bytes, a PNG whose IHDR decodes to exactly 1200x630, with cache-control public, max-age=31536000, immutable and Cloudflare-CDN-Cache-Control max-age=31536000, zero set-cookie and zero vary, and an x-holocron-cache stamp that flips MISS to HIT on a repeat; the plain document's card differs byte-wise; the never-minted token answers calm (neutral 200 or cacheable 404, never 500, never a title); a stopped origin yields no-store 502 with no stamp; the page at /d/[token] still carries its untouched 60s posture and proxy.ts/worker/ are byte-unchanged.

## How to verify

- **tests:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004"` — exits 0 (the outage grep run separately per AC-6's arrangement)
- **RED evidence:** `before route.ts exists, the full-lane run exits non-zero naming the missing route; capture to .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/READ03-004-route.red.log (TC-10)` — non-zero exit captured
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **scope:** `git diff --name-only` — subset of write_allowed — wrangler.jsonc compat-flags-only, package.json pin-only
- **policy:** `e2e_surface_check.py --governed + coldboot_check.py --governed over the new spec` — both exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/app/(public)/d/[token]/opengraph-image/route.ts (NEW)`
- `packages/web/wrangler.jsonc (MODIFY)`
- `packages/web/package.json (MODIFY)`
- `packages/web/e2e/sprint-04/opengraph-image-route.spec.ts (NEW)`
- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts`
- `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts`

**WRITE-PROHIBITED:**

- `packages/web/proxy.ts — the ungating is a property of its existing matcher; a copy or edit here is the risk-15 failure`
- `packages/web/worker/** — nested /d/ paths already delegate; zero changes sanctioned`
- `packages/web/app/(public)/d/[token]/page.tsx — READ03-001 owns the page and its generateMetadata`
- `packages/web/components/** — the OG composition belongs to READ03-003; consume, never edit`
- `packages/web/lib/public-reader/unfurl.ts — READ03-001's derivation module; consume, never edit`
- `packages/web/lib/public-reader/origin.ts, lib/share-token.ts, lib/env.server.ts — the privileged-hop boundary is frozen; inherited by import only`
- `packages/platform/** — PLAT-010/011 own the origin and fixtures`
- `.spec/e2e-policy/** and .spec/scenarios/** — governed`
- `Any file not listed in write_allowed`

**SUPERSEDES:** — (none)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST start by running `npx vinext check` from packages/web and record the verdict in the task notes BEFORE writing the handler; if next/og fails under workerd, fall back to the direct @vercel/og ImageResponse (0.8.6 + satori 0.16.0 + @resvg/resvg-wasm 2.4.0 already in pnpm-lock.yaml), touching wrangler.jsonc compat flags ONLY as the wasm renderer needs and package.json ONLY for the forced pin.
- MUST: MUST take every privileged hop through the existing origin client (lib/public-reader/origin.ts): token grammar, CF Access headers and the AbortSignal timeout are inherited, never re-implemented; the ArticleDoc and the hero bytes both ride the existing origin paths — no loopback self-fetch, no new privileged hop.
- MUST: MUST embed the font (and feed the fetched hero bytes as data) into the composition so the render performs zero runtime font I/O and fits comfortably inside the Workers Paid 30s CPU budget.
- NEVER: NEVER widen proxy.ts's matcher, never edit proxy.ts, worker/**, page.tsx, components/**, lib/public-reader/unfurl.ts or packages/platform/** — the ungating is a property of the EXISTING matcher, and worker code already delegates nested /d/ paths.
- NEVER: NEVER implement this as the app-router opengraph-image.tsx file convention — it hides header ownership from this route and risks double-emitting og:image alongside READ03-001's generateMetadata; it is a PLAIN route.ts handler.
- NEVER: NEVER emit a 500 or the document title on the withdrawn/never-minted branch: a cached card URL must re-fetch to something calm (the neutral variant or a cacheable 404); never re-derive the token grammar or Access headers locally.
- STRICTLY: Only the four write_allowed files may be touched; the sprint-02 step-27 purge stays a HUMAN gate-step procedure — the governed coldboot policy forbids it inside test sources.
- STRICTLY: The ?v= branch decision is PRESENCE-based: the route never re-validates ?v against updatedAt — the URL is opaque and the minting discipline is READ03-001's.
- STRICTLY: Withdrawn/never-minted forces the 60s pair even with ?v= present: an immutable withdrawn response could pin a stale title card for a year; the outage branch stamps NEITHER MISS NOR HIT (absence is the truthful 'never participated in caching' signal).
- STRICTLY: STRICTLY: the two locked-flow specs (opengraph-metadata.spec.ts, no-figure-unfurl.spec.ts) appear in write_allowed only because this task's ACs are flow-bound to them — READ03-005 owns their authorship; this task never weakens their assertions (any assertion change lands via READ03-005).

## SPECIFICATION

**Objective:** Serve the composed unfurl card at GET /d/[token]/opengraph-image as a plain Next route handler on the built vinext Worker: token through the existing origin client, ArticleDoc and hero bytes over the existing privileged hops, ImageResponse at exactly 1200x630 consuming READ03-003's composition, variants hero/no-figure/neutral derived from READ03-001's nomination, route-owned cache headers per branch, and an x-holocron-cache stamp reusing proxy.ts's exported constant.

**Success state:** A crawler fetching the og:image URL the page advertises on share-e2e-figures receives 200 image/png, >1000 bytes, a PNG whose IHDR decodes to exactly 1200x630, with cache-control public, max-age=31536000, immutable and Cloudflare-CDN-Cache-Control max-age=31536000, zero set-cookie and zero vary, and an x-holocron-cache stamp that flips MISS to HIT on a repeat; the plain document's card differs byte-wise; the never-minted token answers calm (neutral 200 or cacheable 404, never 500, never a title); a stopped origin yields no-store 502 with no stamp; the page at /d/[token] still carries its untouched 60s posture and proxy.ts/worker/ are byte-unchanged.
**Out of scope:**
- The two locked flows' primary specs — READ03-005 owns both; every AC here carries flow_ref null by ruling.
- robots:noindex / withdrawn HEAD posture — page-level metadata, Sprint-05; this task ships only the calm image branch shape.
- Stale-?v re-render after an in-test content change — SKIPPED as unimplementable in-sprint (it would rewrite a seeded document body, violating the fixture contract); the revocation behaviour is left to the Sprint-05 lane.
- The .wrangler/state purge cold cycle inside the spec — governed coldboot policy forbids it; it stays human gate step 12.

## CAPABILITY CHAIN

- **Touches:** CAP-EDGE-01
- **Provides:** ["web.opengraph-image-route: GET /d/[token]/opengraph-image serving READ03-003's composed 1200x630 card (hero / no-figure / neutral variants) with route-owned cache posture", "edge.og-card-immutability: ?v=-versioned card URLs answered with public, max-age=31536000, immutable + Cloudflare-CDN-Cache-Control: max-age=31536000 while /d/[token] keeps its 60s revocation posture", "edge.og-card-cache-observability: x-holocron-cache MISS|HIT stamped per-branch on the image surface, derived from the branch taken and never stored — the gate-step-12 oracle"]
- **Consumes:** ["web.unfurl-derivation (READ03-001 — versioned og:image URL minting + hero nomination)", "web.og-card-composition (READ03-003 — the OGCard Satori composition with embedded font)", "origin ArticleDoc.updatedAt (PLAT-010 — the immutable ?v= key)", "fixture:unfurl-titles (PLAT-011)", "lib/public-reader/origin.ts fetchPublicDocument + fetchPublicAsset (the only privileged hop; grammar gate + Access headers inherited, never re-implemented)", "lib/share-token.ts + lib/env.server.ts (via the origin client)", "proxy.ts exported CACHE_STATE_HEADER (imported — one wire constant, never copied)"]
- **Boundary contracts:

- UNGATED BY NOT MATCHING: the image route sits outside proxy.ts's matcher (exactly '/d/:token', one segment) and outside worker/index.ts's /^/d/[^/]+$/ document post-processing BY CONSTRUCTION — the route owns its headers outright, the matcher is never widened (risk 15), and worker/ needs zero changes because nested /d/ paths already delegate (worker/document-response.ts:34-51).
- IMMUTABLE-PAIR-COMPOSES-WITH-60S-PAGE-POSTURE: a ?v=-present card URL is immutable for a year while the page at /d/[token] keeps public, max-age=60, s-maxage=60 — safe only because the ?v= key is updatedAt (PLAT-010), so an edit mints a new URL within one 60s TTL and no crawler ever holds a stale card.
- ONE WIRE CONSTANT: the cache-state stamp reuses proxy.ts's exported CACHE_STATE_HEADER; the stored caches.default copy carries no stamp and the value is derived per-request from the branch taken (MISS on fill, HIT on hit, NEITHER on the no-store transient branch) — mirroring proxy.ts's discipline exactly.

## FIXTURES (shared seed map)

```json
{
  "seeded_figures_doc": {
    "description": "Seeded document 12 at token share-e2e-figures: titled 'Edge Inference Cost Curves' (PLAT-011), real PNG assets, ArticleDoc JSON carrying updatedAt (PLAT-010) — served by the built vinext Worker on 8788 against the real Hono origin on 4111.",
    "seed_method": "cli",
    "records": [
      "origin JSON .updatedAt prints an ISO-8601 instant beginning 20",
      "Worker page 200"
    ]
  },
  "seeded_plain_doc": {
    "description": "Seeded document 11 at token share-e2e-plain: titled 'Usage-based billing rollout' (PLAT-011, body byte-identical), ZERO figures by pinned seed contract — the no-hero variant's source document.",
    "seed_method": "cli",
    "records": [
      "document_assets count 0",
      "page <img count 0"
    ]
  },
  "neverminted_token": {
    "description": "share-e2e-neverminted — a grammar-valid token with NO documents row: the withdrawn/never-minted branch's proxy (precedent public-reader-page.spec.ts:58).",
    "seed_method": "cli",
    "records": [
      "page surface 404"
    ]
  },
  "cold_worker_cache": {
    "description": "The sprint-02 step-27 cold-cache purge procedure for the image route, run by a person at a shell — the spec asserts the stamp per-branch and a novel-key MISS-to-HIT flip, and this purge cycle is owned by human gate step 12.",
    "seed_method": "cli",
    "records": [
      "stop Worker; purge wrangler state; restart; first card fetch stamps MISS, the repeat stamps HIT (gate step 12)"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: The versioned card URL serves the composed 1200x630 hero card

**GIVEN:** GIVEN the live stack with READ03-001's head landed, so /d/share-e2e-figures advertises a versioned og:image URL
**WHEN:** WHEN the locked core-flow spec extracts the og:image URL and fetches it
**THEN:** THEN the card URL answers 200 image/png with >1000 bytes and a PNG whose IHDR decodes to exactly 1200x630.

- **FLOW_REF:** UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata
- **TEST_TIER:** e2e
- **VERIFICATION_SERVICE:** the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context
- **SURFACE_POLICY:** .spec/e2e-policy/surface.json
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/e2e/sprint-04/opengraph-metadata.spec.ts
- **TEST_FUNCTION:** `UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"`

**SCENARIO:**
```json
{
  "primary": true,
  "test_tier": "e2e",
  "tier": "visible",
  "verification_service": "the built vinext Worker, the real origin, and Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the route file is absent and every card URL 404s",
      "a static placeholder PNG is returned regardless of token or branch",
      "next/og fails to render under workerd and the handler throws (surfacing 500 or an empty body)"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/share-e2e-figures with the Slackbot user agent; extract the og:image content (the countMeta/extractMetaContent precedent, j-cold-forward.spec.ts:85-107)",
          "GET the extracted versioned card URL",
          "Decode the returned PNG's IHDR from the real bytes; load the same bytes in Chromium and read naturalWidth/naturalHeight"
        ]
      },
      "end_state": {
        "must_observe": [
          "og:image URL matching /d/share-e2e-figures/opengraph-image?v=",
          "HTTP 200",
          "content-type beginning \"image/png\"",
          "body byte count > 1000",
          "decoded PNG IHDR width 1200 and height 630",
          "Chromium naturalWidth 1200 and naturalHeight 630"
        ],
        "must_not_observe": [
          "HTTP 404",
          "HTTP 500",
          "a 0-byte body",
          "content-type text/html"
        ]
      }
    }
  ]
}
```

### AC-2: The no-figure document unfurls as a distinct composed card

**GIVEN:** GIVEN share-e2e-plain live with zero figures and its page advertising the composed card URL
**WHEN:** WHEN the locked edge-flow spec fetches the plain document's card and byte-compares it against the figures card
**THEN:** THEN the plain card is a real 1200x630 PNG whose bytes differ from the figures card — never a 404, never an empty value.

- **FLOW_REF:** UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking
- **TEST_TIER:** e2e
- **VERIFICATION_SERVICE:** the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context
- **SURFACE_POLICY:** .spec/e2e-policy/surface.json
- **TDD_STATE:** none
- **TEST_FILE:** packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts
- **TEST_FUNCTION:** `UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking"`

**SCENARIO:**
```json
{
  "primary": false,
  "test_tier": "e2e",
  "tier": "visible",
  "verification_service": "the built vinext Worker, the real origin, and Chromium",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "one static site-wide image serves every token (the byte compare goes identical)",
      "the no-figure branch 404s instead of rendering the composed no-hero variant",
      "variant selection is disconnected from the document derivation"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_plain_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/share-e2e-plain with the Slackbot user agent; extract the og:image content; assert non-empty",
          "GET that card URL and decode its IHDR"
        ]
      },
      "end_state": {
        "must_observe": [
          "HTTP 200",
          "content-type beginning \"image/png\"",
          "decoded PNG IHDR width 1200 and height 630",
          "body byte count > 1000"
        ],
        "must_not_observe": [
          "HTTP 404",
          "an empty og:image value",
          "content-type text/html"
        ]
      }
    },
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "fetch both documents' advertised card bytes",
          "compare the two byte sequences (the CARDS-DIFFER posture of gate step 15)"
        ]
      },
      "end_state": {
        "must_observe": [
          "the two PNG byte sequences differ — Buffer.compare returns non-zero (CARDS-DIFFER) (count >= 1)"
        ],
        "must_not_observe": [
          "byte-identical cards across the two documents",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```


## TEST CRITERIA

| ID | Statement | Maps to | Verify |
|----|-----------|---------|--------|
| TC-1 | The figures card URL's PNG geometry is decoded from the real response bytes — IHDR width 1200 and height 630 read big-endian at the PNG header, never trusted from a content-type or a `file` output. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 share-e2e-figures versione` |
| TC-2 | The figures card response carries content-type beginning image/png and a body strictly greater than 1000 bytes (the flow's pinned floor), and Chromium decodes the same bytes at naturalWidth 1200 / naturalHeight 630. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 share-e2e-figures versione` |
| TC-3 | The plain document's card bytes differ from the figures document's card bytes (CARDS-DIFFER), so variant selection is document-derived rather than one static site-wide image. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 share-e2e-plain no-figure ` |
| TC-4 | Cache headers are compared by exact full-string equality: 'public, max-age=31536000, immutable' + 'max-age=31536000' on the versioned URL, 'public, max-age=60, s-maxage=60' + 'max-age=60' on the unversioned URL, and zero set-cookie / zero vary on both — substring 'max-age' matching is never used. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 cache posture is route-own` |
| TC-5 | x-holocron-cache is present as MISS or HIT on every cacheable branch, a novel-cache-key URL flips MISS to HIT within the run, and the purge-cycle cold MISS is explicitly declared in the spec as gate step 12's observation. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 cache posture is route-own` |
| TC-6 | The versioned image URL never carries s-maxage=60 or max-age=60 while /d/share-e2e-figures itself still does — the ungated-by-not-matching observable, with proxy.ts and worker/ untouched (scope gate: git diff subset of write_allowed). | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 the image route is ungated` |
| TC-7 | The never-minted token's card URL answers 200-neutral or 404 under the 60s pair, never 500, and no decoded body text contains 'Edge' or either seeded title. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 never-minted and hostile t` |
| TC-8 | A grammar-invalid token's card URL answers the cacheable local 404 with the same 60s pair as the sibling asset route's notShared branch. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 never-minted and hostile t` |
| TC-9 | With the origin stopped (test fail-closes with a named remedy when it is healthy), the card URL answers 502 no-store with NO x-holocron-cache stamp and no title leak. | AC-1 | `(stop the platform origin) && pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-` |
| TC-10 | RED-first record: run before route.ts exists, the spec exits non-zero naming the missing route (404 on every case), with the failing output captured to the sprint evidence tree as READ03-004-route.red.log. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 share-e2e-figures versione` |
| TC-11 | The unversioned card URL carries exactly cache-control 'public, max-age=60, s-maxage=60' + cloudflare-cdn-cache-control 'max-age=60' (the 60s pair), and the withdrawn/never-minted branch answers 200-neutral or 404 under that same pair — never 500, never a title. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 cache posture is route-own` |
| TC-12 | With the origin stopped (fail-closed remedy when healthy), the card URL answers 502 with cache-control exactly 'no-store' and no x-holocron-cache stamp. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "READ03-004 origin outage answers no-s` |

## READING LIST

- `packages/web/app/(public)/d/[token]/assets/[id]/route.ts`:26-85 — [PRIMARY PATTERN] The sibling route handler: route-owned header pairs (cacheableHeaders / notSharedResponse / unavailableResponse), origin headers discarded never forwarded, branch shape the image route mirrors exactly.
- `packages/web/proxy.ts`:64-98, 196-246 — The exported CACHE_STATE_HEADER (line 78 — import it, never copy it), the matcher that is exactly '/d/:token' (96-98, risk 15: never widen), the 200/404-cacheable vs transient-no-store classification, and the MISS-stamped-on-returned-copy-only discipline.
- `packages/web/worker/document-response.ts`:34-51 — DOCUMENT_PATH_PATTERN is single-segment: nested /d/<token>/opengraph-image paths skip the document post-processing and delegate straight to the framework fetch handler — the proof worker/ needs zero changes.
- `packages/web/lib/public-reader/origin.ts`:22-42, 72-172 — The ONLY privileged hop: isOriginShareToken grammar gate, Access headers from env.server.ts, AbortSignal.timeout(10s), and the fetchPublicDocument / fetchPublicAsset result shapes.
- `packages/web/e2e/j-cold-forward.spec.ts`:85-107 — The countMeta / extractMetaContent raw-HTML meta-extraction precedent for reading the advertised og:image URL off the real page.

## DESIGN

**References:**

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md (361-371, 'The unfurl card') — 1200x630 composition, cached immutably keyed on token + updatedAt, the withdrawn neutral variant
- .spec/prds/web-client/10-technical-requirements/09-capability-chains.md (CAP-EDGE-01) — both cache headers on every cacheable response, origin no-store discarded, 502 no-store on outage
- .spec/prds/web-client/10-technical-requirements/08-technical-risks.md (risk 15) — the matcher is a positive allowlist, never widened
- .spec/prds/web-client/10-technical-requirements/10-routing.md (69-72) — the 60s page posture the immutable pair must compose with
- SPRINT.md (steps 7, 10, 11, 12, 15) — the human gate observables this route owns

**Pattern:** Sibling-parity route handler: clone the asset route's branch discipline (cacheable pair / cacheable 404 / no-store 502) and proxy.ts's cache-state stamp discipline, then add the one new dimension — the presence-keyed immutable branch.

**Pattern source:** packages/web/app/(public)/d/[token]/assets/[id]/route.ts (route-owned headers) + packages/web/proxy.ts (per-branch stamp, stored copy carries no claim)

**Anti-pattern:** The app-router opengraph-image.tsx file convention: it hides header ownership, risks double-emitting og:image alongside generateMetadata, and drags framework caching semantics onto a surface whose whole contract is that proxy.ts never sees it.

- NOTE: No user interaction — a crawler's HTTP surface. The human counterpart is gate step 13/16 (a person opens the PNG); this task proves the bytes and headers, READ03-003 proved the pixels.
- NOTE: The og:image URL the head advertises and the route the handler serves share one URL-builder (READ03-001's derivation module), so the ?v= immutable key and absolute origin cannot diverge between tag and route.

## AGENT ASSIGNMENT

**Implementer:** cloudflare-workers-implementer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** PLAT-010, READ03-001, READ03-003
- **Blocks:** READ03-005

## CODING STANDARDS

- The spec resolves its base as (process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8788') and never assigns E2E_BASE_URL; the Worker is externally started
- The spec contains none of the governed banned literals — the loop-guard header name and the wrangler state path appear nowhere in the source, even in comments
- PNG geometry asserted by decoding the IHDR from the fetched bytes (big-endian width at offset 16, height at 20) and cross-checked in Chromium — never via content-type or `file`
- Cache-header assertions are exact full-string equality against the pinned literals
- The handler imports CACHE_STATE_HEADER from '@/proxy' — one wire constant, never a local string
- All privileged hops through lib/public-reader/origin.ts exclusively; the route contains no fetch of its own to the origin

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ03-004",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_figures_doc": {
      "description": "Seeded document 12 at token share-e2e-figures: titled 'Edge Inference Cost Curves' (PLAT-011), real PNG assets, ArticleDoc JSON carrying updatedAt (PLAT-010) — served by the built vinext Worker on 8788 against the real Hono origin on 4111.",
      "seed_method": "cli",
      "records": [
        "origin JSON .updatedAt prints an ISO-8601 instant beginning 20",
        "Worker page 200"
      ]
    },
    "seeded_plain_doc": {
      "description": "Seeded document 11 at token share-e2e-plain: titled 'Usage-based billing rollout' (PLAT-011, body byte-identical), ZERO figures by pinned seed contract — the no-hero variant's source document.",
      "seed_method": "cli",
      "records": [
        "document_assets count 0",
        "page <img count 0"
      ]
    },
    "neverminted_token": {
      "description": "share-e2e-neverminted — a grammar-valid token with NO documents row: the withdrawn/never-minted branch's proxy (precedent public-reader-page.spec.ts:58).",
      "seed_method": "cli",
      "records": [
        "page surface 404"
      ]
    },
    "cold_worker_cache": {
      "description": "The sprint-02 step-27 cold-cache purge procedure for the image route, run by a person at a shell — the spec asserts the stamp per-branch and a novel-key MISS-to-HIT flip, and this purge cycle is owned by human gate step 12.",
      "seed_method": "cli",
      "records": [
        "stop Worker; purge wrangler state; restart; first card fetch stamps MISS, the repeat stamps HIT (gate step 12)"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "name": "The versioned card URL serves the composed 1200x630 hero card",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the live stack with READ03-001's head landed, so /d/share-e2e-figures advertises a versioned og:image URL WHEN WHEN the locked core-flow spec extracts the og:image URL and fetches it THEN THEN the card URL answers 200 image/png with >1000 bytes and a PNG whose IHDR decodes to exactly 1200x630.",
      "given": "GIVEN the live stack with READ03-001's head landed, so /d/share-e2e-figures advertises a versioned og:image URL",
      "when": "WHEN the locked core-flow spec extracts the og:image URL and fetches it",
      "then": "THEN the card URL answers 200 image/png with >1000 bytes and a PNG whose IHDR decodes to exactly 1200x630.",
      "flow_ref": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "test_file": "packages/web/e2e/sprint-04/opengraph-metadata.spec.ts",
      "test_function": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": true,
        "test_tier": "e2e",
        "tier": "visible",
        "verification_service": "the built vinext Worker, the real origin, and Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the route file is absent and every card URL 404s",
            "a static placeholder PNG is returned regardless of token or branch",
            "next/og fails to render under workerd and the handler throws (surfacing 500 or an empty body)"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/share-e2e-figures with the Slackbot user agent; extract the og:image content (the countMeta/extractMetaContent precedent, j-cold-forward.spec.ts:85-107)",
                "GET the extracted versioned card URL",
                "Decode the returned PNG's IHDR from the real bytes; load the same bytes in Chromium and read naturalWidth/naturalHeight"
              ]
            },
            "end_state": {
              "must_observe": [
                "og:image URL matching /d/share-e2e-figures/opengraph-image?v=",
                "HTTP 200",
                "content-type beginning \"image/png\"",
                "body byte count > 1000",
                "decoded PNG IHDR width 1200 and height 630",
                "Chromium naturalWidth 1200 and naturalHeight 630"
              ],
              "must_not_observe": [
                "HTTP 404",
                "HTTP 500",
                "a 0-byte body",
                "content-type text/html"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "name": "The no-figure document unfurls as a distinct composed card",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN share-e2e-plain live with zero figures and its page advertising the composed card URL WHEN WHEN the locked edge-flow spec fetches the plain document's card and byte-compares it against the figures card THEN THEN the plain card is a real 1200x630 PNG whose bytes differ from the figures card — never a 404, never an empty value.",
      "given": "GIVEN share-e2e-plain live with zero figures and its page advertising the composed card URL",
      "when": "WHEN the locked edge-flow spec fetches the plain document's card and byte-compares it against the figures card",
      "then": "THEN the plain card is a real 1200x630 PNG whose bytes differ from the figures card — never a 404, never an empty value.",
      "flow_ref": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "test_file": "packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts",
      "test_function": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "test_tier": "e2e",
        "tier": "visible",
        "verification_service": "the built vinext Worker, the real origin, and Chromium",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "one static site-wide image serves every token (the byte compare goes identical)",
            "the no-figure branch 404s instead of rendering the composed no-hero variant",
            "variant selection is disconnected from the document derivation"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_plain_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/share-e2e-plain with the Slackbot user agent; extract the og:image content; assert non-empty",
                "GET that card URL and decode its IHDR"
              ]
            },
            "end_state": {
              "must_observe": [
                "HTTP 200",
                "content-type beginning \"image/png\"",
                "decoded PNG IHDR width 1200 and height 630",
                "body byte count > 1000"
              ],
              "must_not_observe": [
                "HTTP 404",
                "an empty og:image value",
                "content-type text/html"
              ]
            }
          },
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "fetch both documents' advertised card bytes",
                "compare the two byte sequences (the CARDS-DIFFER posture of gate step 15)"
              ]
            },
            "end_state": {
              "must_observe": [
                "the two PNG byte sequences differ — Buffer.compare returns non-zero (CARDS-DIFFER) (count >= 1)"
              ],
              "must_not_observe": [
                "byte-identical cards across the two documents",
                "the empty/start signature (0 matches / absent element)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "The figures card URL's PNG geometry is decoded from the real response bytes — IHDR width 1200 and height 630 read big-endian at the PNG header, never trusted from a content-type or a `file` output.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 share-e2e-figures versioned opengraph-image serves the composed 1200x630 hero card\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The figures card response carries content-type beginning image/png and a body strictly greater than 1000 bytes (the flow's pinned floor), and Chromium decodes the same bytes at naturalWidth 1200 / naturalHeight 630.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 share-e2e-figures versioned opengraph-image serves the composed 1200x630 hero card\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The plain document's card bytes differ from the figures document's card bytes (CARDS-DIFFER), so variant selection is document-derived rather than one static site-wide image.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 share-e2e-plain no-figure card is distinct and never the figures card\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "Cache headers are compared by exact full-string equality: 'public, max-age=31536000, immutable' + 'max-age=31536000' on the versioned URL, 'public, max-age=60, s-maxage=60' + 'max-age=60' on the unversioned URL, and zero set-cookie / zero vary on both — substring 'max-age' matching is never used.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 cache posture is route-owned and identity-free\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "x-holocron-cache is present as MISS or HIT on every cacheable branch, a novel-cache-key URL flips MISS to HIT within the run, and the purge-cycle cold MISS is explicitly declared in the spec as gate step 12's observation.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 cache posture is route-owned and identity-free\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "The versioned image URL never carries s-maxage=60 or max-age=60 while /d/share-e2e-figures itself still does — the ungated-by-not-matching observable, with proxy.ts and worker/ untouched (scope gate: git diff subset of write_allowed).",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 the image route is ungated by construction\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The never-minted token's card URL answers 200-neutral or 404 under the 60s pair, never 500, and no decoded body text contains 'Edge' or either seeded title.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 never-minted and hostile tokens answer calm never 500 never leaking a title\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "A grammar-invalid token's card URL answers the cacheable local 404 with the same 60s pair as the sibling asset route's notShared branch.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 never-minted and hostile tokens answer calm never 500 never leaking a title\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "With the origin stopped (test fail-closes with a named remedy when it is healthy), the card URL answers 502 no-store with NO x-holocron-cache stamp and no title leak.",
      "maps_to_ac": "AC-1",
      "verify": "(stop the platform origin) && pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 origin outage answers no-store 502 with no cache stamp\"; (restart the origin)"
    },
    {
      "id": "TC-10",
      "type": "test_criterion",
      "description": "RED-first record: run before route.ts exists, the spec exits non-zero naming the missing route (404 on every case), with the failing output captured to the sprint evidence tree as READ03-004-route.red.log.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 share-e2e-figures versioned opengraph-image serves the composed 1200x630 hero card\" 2>&1 | tee .tmp/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/e2e-evidence/READ03-004-route.red.log  # run BEFORE creating route.ts: must exit non-zero"
    },
    {
      "id": "TC-11",
      "type": "test_criterion",
      "description": "The unversioned card URL carries exactly cache-control 'public, max-age=60, s-maxage=60' + cloudflare-cdn-cache-control 'max-age=60' (the 60s pair), and the withdrawn/never-minted branch answers 200-neutral or 404 under that same pair — never 500, never a title.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 cache posture is route-owned and identity-free\""
    },
    {
      "id": "TC-12",
      "type": "test_criterion",
      "description": "With the origin stopped (fail-closed remedy when healthy), the card URL answers 502 with cache-control exactly 'no-store' and no x-holocron-cache stamp.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"READ03-004 origin outage answers no-store 502 with no cache stamp\""
    }
  ]
}
-->

---

## Implementation Notes (REDHAT CHG-008, appended 2026-09-10)

**`npx vinext check` verdict — now captured, not just commented.** The MUST clause "run
`npx vinext check` first and pre-authorize the fallback" was satisfied at authoring time only
as an inline comment (`route.ts:5-7`, "91% compatible, no font/renderer issues"); no captured
output existed. Re-run with output attached: `.gate-evidence/redhat-chg003/vinext-check.txt`
— Overall: 91% compatible (14 supported, 1 partial, 1 issue). The 1 issue is `__dirname`
CommonJS usage in `scripts/verify-*.mjs` (review scripts, not the route path); the 1 partial
is `next/font/google` (CDN loading). Neither touches the card route; "no font/renderer
issues" holds.

**Fallback honesty.** `next/og`'s ImageResponse under vinext was NOT tried first — the route
imported `@vercel/og` directly under the sprint's pre-authorization (SPRINT.md top-risk note:
fallback "possibly with a wrangler compat flag"). The shipped card renders via `@vercel/og`
0.8.6 + satori + resvg-wasm on workerd, verified in the compiled chunk and live lane.

**Post-REDHAT hardening on this route (commits 7d553bd4, 6679560f):** advertised immutable
TTL bounded to 86400 (CHG-002), render materialized inside the guarded path (CHG-009),
server-derived cache-key version (CHG-010), bounded hero read + image/* mime gate (CHG-012),
`x-holocron-hero` stamp + hero-identity/pixel oracles (CHG-004), URL-encoded `?v=` (CHG-005).
