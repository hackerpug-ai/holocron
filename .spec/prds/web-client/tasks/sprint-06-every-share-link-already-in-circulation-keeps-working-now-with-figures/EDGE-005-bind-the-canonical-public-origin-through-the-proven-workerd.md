# TASK: EDGE-005 — Bind the canonical public origin through the proven workerd accessor and delete the unproven module-scope process.env read

> **Sprint:** [sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures](./SPRINT.md)
> **Agent:** nextjs-implementer · **Type:** CONFIG · **Points:** 5 · **Wave:** B
> **Status:** ✅ Completed
> **Commit:** ae4297fb749382cebdb1cfa7d140ca5c86ef8813
> **Priority:** P0 · **Assignee:** nextjs-implementer · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Move the public reader's canonical origin off an unproven module-scope `process.env` read and onto the one binding accessor this repo has already proven under workerd, reading it INSIDE a request-scoped function so the value cannot freeze at module-evaluation time. Bind it in the managed harness so the mechanism is demonstrated in a built Worker on real workerd BEFORE any production variable depends on it, and re-point the four sprint-04 head specs at the absolute literal — the discharge sprints 03, 04 and 05 each promised and each deferred.

## Why

`unfurl.ts:46` reads `process.env.PUBLIC_DOCS_ORIGIN` at MODULE SCOPE, a mechanism red-hat F-024 calls unproven under vinext on workerd, while the one proven accessor sits unused for it: `env.server.ts:12,25-27` imports `env` from `cloudflare:workers` and reads it lazily per call. Rather than prove a mechanism nobody trusts, delete it. This also structurally closes red-hat F-006: the head becomes a constant of the document instead of a function of the request.

## How to verify

- **AC-1:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/canonical-origin-is-request-scoped"` — exit 0, 1 passed
- **AC-2:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/head-is-invariant-under-host-spoofing"` — exit 0, 1 passed
- **AC-3:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/absent-binding-falls-back-to-the-serving-request"` — exit 0, 1 passed
- **AC-4:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"` — exit 0, 1 passed

## Scope

**WRITE-ALLOWED:**

- `packages/web/lib/env.server.ts`
- `packages/web/lib/public-reader/unfurl.ts`
- `packages/web/app/(public)/d/[token]/page.tsx`
- `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts`
- `packages/web/e2e/sprint-04/unfurl-head.spec.ts`
- `packages/web/e2e/sprint-04/og-card-variants.spec.ts`
- `packages/web/e2e/sprint-04/opengraph-image-route.spec.ts`
- `scripts/lib/e2e-web/harness.mjs`

**WRITE-PROHIBITED:**

- packages/platform/src/public-docs.ts and packages/mobile/app/zero/platform.ts — asserted verbatim by three lockstep tests; MCP-004 owns the first
- scripts/lib/e2e-web/harness.mjs:162 EXPECTED_SEED — PLAT-014's region
- packages/web/wrangler.jsonc — EDGE-006/EDGE-007's
- Any file not explicitly listed in WRITE-ALLOWED

**SUPERSEDES** (existing files this task deliberately changes):

- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts`
- `packages/web/e2e/sprint-04/unfurl-head.spec.ts`
- `packages/web/e2e/sprint-04/og-card-variants.spec.ts`
- `packages/web/e2e/sprint-04/opengraph-image-route.spec.ts`
- `scripts/lib/e2e-web/harness.mjs`

## CRITICAL CONSTRAINTS (Never tier)

- REQUEST SCOPE IS THE WHOLE POINT — THIS IS THE LOAD-BEARING CONSTRAINT. Swapping `const X = process.env.PUBLIC_DOCS_ORIGIN` for `const X = env.PUBLIC_DOCS_ORIGIN` at the same top-level position FIXES NOTHING: a top-level `const` still evaluates at module-evaluation time regardless of which accessor it calls, so the binding can be read before workerd attaches it and the value freezes empty for the life of the isolate. The read MUST live inside a function that runs PER REQUEST — `getPublicDocsOrigin()` in `lib/env.server.ts`, called from `canonicalOrigin()` in `page.tsx`, exactly as `getOriginBaseUrl()` (`env.server.ts:40-43`) and `getOriginAccessHeaders()` (`:53-60`) already do via `bindings()` at `:25-27`. AC-1's oracle is designed to FAIL if a top-level const survives.

- DELETE, DO NOT REDIRECT. `unfurl.ts:46`'s module-scope constant and the override branch at `unfurl.ts:182-186` are both REMOVED. `deriveUnfurlMeta` keeps receiving ONE already-resolved `servingOrigin` argument and stays pure with zero I/O, so its existing unit tests are untouched and it never imports `server-only`.

- NEVER modify `packages/platform/src/public-docs.ts:2` or `packages/mobile/app/zero/platform.ts:12`. Those constants are asserted verbatim by `tests/unit/public-share-mcp-tools.test.ts:81-82`, `tests/unit/public-share-mcp-tools-rn-parity.test.ts:81-82` and `tests/integration/s-rewrite-02-documents-cluster.test.ts:97-111`. The cutover changes WHICH Worker serves the hostname; the string does not change. MCP-004 owns the first file in an adjacent wave.

- STRICTLY: the ONLY region of `scripts/lib/e2e-web/harness.mjs` this task may touch is the run-scoped `.dev.vars` writer near line 345. `EXPECTED_SEED` at line 162 is PLAT-014's. This task was moved wave A → B precisely so the two edits do not collide.

- THE FOUR SPRINT-04 SPECS ARE RE-POINTED, NOT WEAKENED. `opengraph-metadata.spec.ts:46-48,187,193` and `unfurl-head.spec.ts:34,197,226-229` assert `og:url`/`rel=canonical` equal a `resolveWorkerBaseUrl()`-derived `PAGE_URL`; those become the absolute literal. `og-card-variants.spec.ts` and `opengraph-image-route.spec.ts` DERIVE card URLs from the head and would otherwise try to FETCH `https://docs.holocrnlib.com/...` from a local harness — they must assert the absolute host as a STRING and fetch at the serving base. Assertion strength may not drop: no `expect.any`, no substring where an equality stood, no skip.

- NEVER write `CF_ACCESS_CLIENT_ID` or `CF_ACCESS_CLIENT_SECRET` into any config. `PUBLIC_DOCS_ORIGIN` and `ORIGIN_BASE_URL` are routing configuration and may be plain vars; the Access pair are SECRETS and are EDGE-006's — `env.server.ts:14-18` states that contract.

## SPECIFICATION

**Objective.** The canonical public origin is a constant of the document, read per request from the proven binding, with the sprint 03/04/05 deviations discharged rather than deferred a fourth time.

**Success state.** `curl` against the built Worker at 127.0.0.1:8788 returns `rel=canonical` of `https://docs.holocrnlib.com/d/share-e2e-figures`, byte-identical under `Host: evil.example` and `X-Forwarded-Proto: javascript`; `unfurl.ts` contains no module-scope environment read; `deriveUnfurlMeta` is still pure and its unit tests are untouched; all four sprint-04 head specs pass against the absolute literal.

## ACCEPTANCE CRITERIA (TDD beads — happy-path first)

### AC-1 — PRIMARY

GIVEN the built Worker on real workerd with the binding set WHEN a COLD isolate serves its first `/d/share-e2e-figures` request THEN `rel=canonical`, `og:url` and the `og:image` base are all `https://docs.holocrnlib.com`-rooted — never the harness origin and never an empty-origin string.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- **TEST_FUNCTION:** `EDGE-005/canonical-origin-is-request-scoped`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd at 127.0.0.1:8788 with a run-scoped .dev.vars, fronting the real Hono platform origin on 127.0.0.1:4111 over real Postgres seeded by `pnpm seed:e2e --reset`
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/canonical-origin-is-request-scoped"`
- **GATE STEPS:** 6

**SCENARIO**

```json
{
  "id": "EDGE-005/canonical-origin-is-request-scoped",
  "primary": true,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Built vinext Worker on real workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the binding is read at module scope as a top-level const, so the value is captured before workerd attaches bindings and the head falls back to the serving request \u2014 the canonical href reads http://127.0.0.1:8788/d/share-e2e-figures instead of the absolute literal",
      "the accessor is swapped from process.env to env but left at the SAME top-level const position \u2014 a no-op change that leaves the module-evaluation-time freeze in place",
      "PUBLIC_DOCS_ORIGIN is hardcoded as a literal inside unfurl.ts instead of read from the binding, so AC-3's fallback case cannot degrade and returns the absolute string with the binding absent",
      "the override branch is removed but deriveUnfurlMeta is given an empty servingOrigin, producing a canonical href of /d/share-e2e-figures with no origin at all"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "worker-with-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "Issue the FIRST request this Worker isolate has served: GET http://127.0.0.1:8788/d/share-e2e-figures with Accept: text/html",
          "Parse the raw HTML head for link rel=canonical href, meta og:url content and meta og:image content"
        ]
      },
      "end_state": {
        "must_observe": [
          "rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-figures`",
          "og:url content == `https://docs.holocrnlib.com/d/share-e2e-figures`",
          "og:image content begins with `https://docs.holocrnlib.com/d/share-e2e-figures/opengraph-image?v=`",
          "exactly 1 rel=canonical element in the document head"
        ],
        "must_not_observe": [
          "any head URL containing `127.0.0.1:8788`",
          "a canonical href of `/d/share-e2e-figures` with an empty origin prefix",
          "0 canonical elements in the head",
          "a PUBLIC_DOCS_ORIGIN literal appearing in any client-bundle asset served from /_next/"
        ]
      }
    },
    {
      "start_ref": "worker-with-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "Issue a SECOND GET http://127.0.0.1:8788/d/share-e2e-plain against the same WARM isolate",
          "Parse link rel=canonical href from the raw HTML"
        ]
      },
      "end_state": {
        "must_observe": [
          "rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-plain`",
          "the origin prefix is byte-identical to the prefix the cold first request produced \u2014 both the literal `https://docs.holocrnlib.com`"
        ],
        "must_not_observe": [
          "a canonical href containing 127.0.0.1:8788",
          "a canonical href carrying the previous request's token share-e2e-figures",
          "an empty href attribute"
        ]
      }
    }
  ]
}
```

### AC-2

GIVEN the binding set WHEN the same document is fetched with a spoofed `Host: evil.example` and again with `X-Forwarded-Proto: javascript` THEN the head bytes are IDENTICAL to the unspoofed response — closing red-hat F-006's head-reflection exposure.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- **TEST_FUNCTION:** `EDGE-005/head-is-invariant-under-host-spoofing`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd at 127.0.0.1:8788 fronting the real Hono origin over real Postgres
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/head-is-invariant-under-host-spoofing"`
- **GATE STEPS:** 6

**SCENARIO**

```json
{
  "id": "EDGE-005/head-is-invariant-under-host-spoofing",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Built vinext Worker on real workerd + real Hono origin + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "page.tsx:138-143 still reflects the request host header verbatim, so the spoofed request returns a canonical href of http://evil.example/d/share-e2e-figures",
      "x-forwarded-proto is still echoed into the scheme, so the head emits javascript:// as a URL scheme",
      "the binding read is removed entirely and the head is left static and hardcoded, which passes this invariance check while breaking AC-3's fallback case"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "worker-with-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/share-e2e-figures with no extra headers; capture the head block",
          "GET the same with Host: evil.example; capture the head block",
          "Compare the two head blocks byte for byte"
        ]
      },
      "end_state": {
        "must_observe": [
          "the 2 captured head blocks are byte-identical",
          "the spoofed response's rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-figures`",
          "the spoofed response status == 200"
        ],
        "must_not_observe": [
          "the string `evil.example` anywhere in the spoofed response body",
          "0 canonical elements in the spoofed response",
          "a difference of 1 or more bytes between the two head blocks"
        ]
      }
    },
    {
      "start_ref": "worker-with-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET /d/share-e2e-figures with X-Forwarded-Proto: javascript",
          "Extract every absolute URL from the head"
        ]
      },
      "end_state": {
        "must_observe": [
          "every head URL begins with the 8-character scheme prefix `https://`",
          "rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-figures`"
        ],
        "must_not_observe": [
          "the substring `javascript:` anywhere in the head",
          "0 head URLs extracted",
          "an empty canonical href"
        ]
      }
    }
  ]
}
```

### AC-3

GIVEN the binding ABSENT WHEN `/d/share-e2e-figures` is fetched THEN `rel=canonical` degrades to the SERVING request `http://127.0.0.1:8788/d/share-e2e-figures` — proving the value is genuinely read from the binding and is not a hardcoded literal.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-06/canonical-origin.spec.ts`
- **TEST_FUNCTION:** `EDGE-005/absent-binding-falls-back-to-the-serving-request`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Built vinext Worker on real workerd started WITHOUT the PUBLIC_DOCS_ORIGIN line, fronting the real Hono origin
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/absent-binding-falls-back-to-the-serving-request"`
- **GATE STEPS:** 6

**SCENARIO**

```json
{
  "id": "EDGE-005/absent-binding-falls-back-to-the-serving-request",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Built vinext Worker on real workerd (binding omitted) + real Hono origin + real Postgres",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the absolute origin is HARDCODED in unfurl.ts rather than read from the binding, so the canonical href stays https://docs.holocrnlib.com/... even with the binding omitted \u2014 the static-value tell",
      "the fallback produces an empty origin, yielding a relative canonical href of /d/share-e2e-figures",
      "the missing binding is treated as fatal and the route answers 502 instead of degrading"
    ]
  },
  "evidence": {
    "artifact_type": "api_response",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "worker-without-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "GET http://127.0.0.1:8788/d/share-e2e-figures with Accept: text/html",
          "Extract link rel=canonical href"
        ]
      },
      "end_state": {
        "must_observe": [
          "response status == 200",
          "rel=canonical href == `http://127.0.0.1:8788/d/share-e2e-figures`",
          "exactly 1 canonical element in the head"
        ],
        "must_not_observe": [
          "a canonical href of https://docs.holocrnlib.com/d/share-e2e-figures while the binding is absent",
          "a relative canonical href with no origin",
          "status 502 or an empty body of 0 bytes"
        ]
      }
    }
  ]
}
```

### AC-4

GIVEN the four sprint-04 head specs re-pointed at the absolute literal WHEN each runs against the bound harness THEN all four pass with no assertion weakened — discharging the deviations sprints 03, 04 and 05 each deferred to this sprint.

- **TDD_STATE:** RED → GREEN
- **FLOW_REF:** `null`
- **TEST_FILE:** `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts`
- **TEST_FUNCTION:** `UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata`
- **TEST_TIER:** `e2e`
- **VERIFICATION_SERVICE:** Managed harness `pnpm e2e:web` topology — real Postgres, real Hono origin, built vinext Worker on real workerd with the run-scoped .dev.vars carrying PUBLIC_DOCS_ORIGIN
- **SURFACE_POLICY:** `.spec/e2e-policy/surface.json`
- **VERIFY:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"`
- **GATE STEPS:** 7

**SCENARIO**

```json
{
  "id": "EDGE-005/sprint-04-head-specs-assert-the-absolute-literal",
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "Managed harness: real Postgres + real Hono origin + built vinext Worker on real workerd",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the spec's PAGE_URL is left derived from resolveWorkerBaseUrl() while the binding is set, so the equality assertion compares the harness origin against the absolute literal and fails",
      "the equality assertion is weakened to a substring or expect.any to absorb the change \u2014 an assertion-strength regression, not a discharge",
      "og-card-variants.spec.ts keeps deriving its fetch target from the head and tries to fetch https://docs.holocrnlib.com/... from the local harness, producing a network error rather than an image",
      "the four specs are deleted or skipped instead of re-pointed"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "worker-with-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "Run the sprint-04 opengraph-metadata spec by its own flow-id grep against the bound harness",
          "Read the asserted og:url and rel=canonical values from the raw HTML head"
        ]
      },
      "end_state": {
        "must_observe": [
          "the spec run reports `1 passed`",
          "og:url == `https://docs.holocrnlib.com/d/share-e2e-figures`",
          "rel=canonical == `https://docs.holocrnlib.com/d/share-e2e-figures`",
          "twitter:card content == `summary_large_image`"
        ],
        "must_not_observe": [
          "`0 passed` or any skipped test in the run",
          "an og:url containing 127.0.0.1",
          "a test.skip( or test.fixme( token anywhere in the four re-pointed specs"
        ]
      }
    },
    {
      "start_ref": "worker-with-canonical-binding",
      "action": {
        "actor": "api_client",
        "steps": [
          "Run the sprint-04 og-card-variants spec by its own flow-id grep",
          "Observe that the card URL parsed from og:image is re-rooted onto the serving base before it is fetched"
        ]
      },
      "end_state": {
        "must_observe": [
          "the spec run reports `1 passed`",
          "the fetched card response status == 200",
          "the fetched card content-type == `image/png`",
          "the asserted og:image string begins with `https://docs.holocrnlib.com/d/`"
        ],
        "must_not_observe": [
          "a fetch attempt whose target host is docs.holocrnlib.com",
          "a card response of 0 bytes",
          "a network error or DNS failure in the run log"
        ]
      }
    }
  ]
}
```

## TEST CRITERIA

| ID | Maps to | Boolean statement | Verify |
|----|---------|-------------------|--------|
| TC-1 | AC-1 | env.server.ts exports getPublicDocsOrigin() reading bindings().PUBLIC_DOCS_ORIGIN inside the function body, and unfurl.ts contains zero module-scope environment reads. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/canonical-origin-is-request-scoped"` |
| TC-2 | AC-1 | The first request served by a cold isolate already carries the absolute canonical origin — the binding is not lost to module-evaluation ordering. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/canonical-origin-is-request-scoped"` |
| TC-3 | AC-2 | Head bytes are identical across unspoofed, Host: evil.example and X-Forwarded-Proto: javascript requests for the same token. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/head-is-invariant-under-host-spoofing"` |
| TC-4 | AC-3 | With the binding omitted the canonical href is the serving origin, never the absolute literal and never a relative path. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/absent-binding-falls-back-to-the-serving-request"` |
| TC-5 | AC-4 | sprint-04 opengraph-metadata.spec.ts passes with og:url and rel=canonical asserted equal to the absolute literal. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata"` |
| TC-6 | AC-4 | sprint-04 unfurl-head.spec.ts passes with its head-origin assertions re-pointed and their strength unchanged. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "UC-READ-03"` |
| TC-7 | AC-4 | sprint-04 og-card-variants.spec.ts passes, fetching the card at the serving base while asserting the absolute host as a string. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep "UC-READ-03"` |
| TC-8 | AC-4 | sprint-04 opengraph-image-route.spec.ts passes with its derived card fetches re-rooted onto the serving base. | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep "UC-READ-03"` |
| TC-9 | AC-1 | The governed surface and coldboot checkers both PASS on the new spec. | `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/canonical-origin.spec.ts --policy .spec/e2e-policy/surface.json --governed` |

## READING LIST

- `packages/web/lib/env.server.ts:12,25-27,40-43,53-60` — The ONE proven accessor and the per-call bindings() pattern this task must copy. Read before writing a single line.
- `packages/web/lib/public-reader/unfurl.ts:46,182-186` — The module-scope read and the override branch this task DELETES.
- `packages/web/app/(public)/d/[token]/page.tsx:138-143` — requestOrigin() — the Host reflection that becomes canonicalOrigin().
- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts:46-48,187,193` — The PAGE_URL equality assertions being re-pointed. Strength may not drop.
- `scripts/lib/e2e-web/harness.mjs:345` — The run-scoped .dev.vars writer — the ONLY region of this file this task may touch.

## DESIGN

**Pattern.** Lazy, request-scoped binding read through the single server-only accessor module, with the pure derivation function receiving one already-resolved origin argument so it stays testable and I/O-free.

**Anti-pattern.** Swapping the accessor at the same top-level const position. That is a no-op against the actual defect — module-evaluation-time capture — and reintroduces F-024 under a different API.

**Interaction notes.**

- This task was moved wave A → B at expansion so its harness.mjs edit does not collide with PLAT-014's EXPECTED_SEED edit in the same wave.
- Binding in the HARNESS (not production-only) is deliberate: it proves the mechanism inside a built Worker on real workerd BEFORE the production var flip, so EDGE-007's flip is a repeat rather than a first attempt. The price is the four sprint-04 supersedes, and the deviations are discharged here rather than a fourth time.

## AGENT INSTRUCTIONS (TDD flow per AC)

For each AC in order: write the failing assertion FIRST, capture the RED log under `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/`, then implement the minimum that turns it green, then refactor. A file-absence failure (`no tests found`, `MODULE_NOT_FOUND`) is NOT an accepted RED proof — the assertion must fail on a VALUE.

**RED PROOF.** Author `canonical-origin.spec.ts` FIRST with all three tests intact and run it against current main. AC-1 fails because `unfurl.ts:46` reads at module scope and the head falls back to the harness origin — the canonical href reads `http://127.0.0.1:8788/...` where the assertion demands the absolute literal. AC-2 fails because `page.tsx:138-143` reflects the Host header, so the spoofed response carries `evil.example`. Capture to `.tmp/sprint-06-every-share-link-already-in-circulation-keeps-working-now-with-figures/e2e-evidence/canonical-origin.red.log`. A `no tests found` exit is a FILE-ABSENCE failure and is NOT accepted — the assertions must fail on VALUES.

## VERIFICATION GATES

- **canonical origin:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/canonical-origin-is-request-scoped"` — exit 0, 1 passed
- **host-spoof invariance:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/head-is-invariant-under-host-spoofing"` — exit 0, 1 passed
- **fallback:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep "EDGE-005/absent-binding-falls-back-to-the-serving-request"` — exit 0, 1 passed
- **sprint-04 discharge:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/ --project=chromium` — exit 0 — all four head specs pass against the absolute literal
- **lockstep untouched:** `pnpm exec vitest run --project unit tests/unit/public-share-mcp-tools.test.ts tests/unit/public-share-mcp-tools-rn-parity.test.ts` — exit 0 — the origin string and its RN twin are unchanged
- **governed surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/canonical-origin.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0

## REVIEW CRITERIA

- Confirm the binding read is INSIDE a function that runs per request. A top-level `const` calling `env.X` is the same defect wearing a different API — this is the single most important thing to check in this task.
- Confirm `unfurl.ts:46` and the override branch at 182-186 are DELETED, not redirected, and that `deriveUnfurlMeta` is still pure with zero I/O.
- Confirm AC-3's fallback actually degrades. If the canonical href stays absolute with the binding omitted, the value is hardcoded and AC-1 is passing for the wrong reason.
- Confirm no sprint-04 assertion was weakened — diff each re-pointed line and reject any substring where an equality stood.
- Confirm only the .dev.vars region of harness.mjs was touched; EXPECTED_SEED at line 162 belongs to PLAT-014.
- Confirm packages/platform/src/public-docs.ts and packages/mobile/app/zero/platform.ts are untouched.

## DEPENDENCIES

- **Depends on:** PLAT-014
- **Blocks:** READ06-001, READ06-002, READ06-003

## NOTES

- Discharges the declared deviation recorded by sprint 03 (READ04-005), sprint 04 (READ03-001) and sprint 05 — each deferred the absolute `https://docs.holocrnlib.com` literal to 'Sprint 06's PUBLIC_DOCS_ORIGIN cutover'. This is that cutover.

- The `cloudflare-workers-planner` lens raised the request-scope risk that this task's first constraint now encodes; it would otherwise have reintroduced F-024 under a different accessor.

## REQUIREMENT-CONTRACT v1 (machine-readable)

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "EDGE-005",
  "tdd_mode": "red_first",
  "supersedes": [
    "packages/web/e2e/sprint-04/opengraph-metadata.spec.ts",
    "packages/web/e2e/sprint-04/unfurl-head.spec.ts",
    "packages/web/e2e/sprint-04/og-card-variants.spec.ts",
    "packages/web/e2e/sprint-04/opengraph-image-route.spec.ts"
  ],
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded-figures-document": {
      "description": "The e2e corpus immediately after `pnpm seed:e2e --reset`: seed_version 19, 19 documents, document 12 public under share-e2e-figures with title `Edge Inference Cost Curves`.",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --reset --json` prints `\"ok\": true`, `\"seed_version\": 19`, `\"documents\": 19`",
        "SELECT share_token FROM documents WHERE title = 'Edge Inference Cost Curves' returns share-e2e-figures"
      ]
    },
    "worker-with-canonical-binding": {
      "description": "The built vinext Worker on real workerd at 127.0.0.1:8788 with PUBLIC_DOCS_ORIGIN and ORIGIN_BASE_URL written into the run-scoped .dev.vars by the harness, fronting the real Hono origin on 4111.",
      "seed_method": "cli",
      "records": [
        "packages/web/.dev.vars contains the line PUBLIC_DOCS_ORIGIN=https://docs.holocrnlib.com",
        "curl of http://127.0.0.1:8788/d/share-e2e-figures prints 200"
      ]
    },
    "worker-without-canonical-binding": {
      "description": "The same built Worker started with PUBLIC_DOCS_ORIGIN ABSENT from .dev.vars \u2014 the fallback path, proving the binding is optional and the head degrades to the serving request rather than to an empty string.",
      "seed_method": "cli",
      "records": [
        "grep -c PUBLIC_DOCS_ORIGIN packages/web/.dev.vars prints 0",
        "curl of http://127.0.0.1:8788/d/share-e2e-figures prints 200"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": true,
      "description": "GIVEN the built Worker on real workerd with the binding set WHEN a COLD isolate serves its first `/d/share-e2e-figures` request THEN `rel=canonical`, `og:url` and the `og:image` base are all `https://docs.holocrnlib.com`-rooted \u2014 never the harness origin and never an empty-origin string.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/canonical-origin.spec.ts",
      "test_function": "EDGE-005/canonical-origin-is-request-scoped",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/canonical-origin-is-request-scoped\"",
      "test_tier": "e2e",
      "verification_service": "Built vinext Worker on real workerd at 127.0.0.1:8788 with a run-scoped .dev.vars, fronting the real Hono platform origin on 127.0.0.1:4111 over real Postgres seeded by `pnpm seed:e2e --reset`",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-005/canonical-origin-is-request-scoped",
        "primary": true,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Built vinext Worker on real workerd (127.0.0.1:8788) + real Hono origin (127.0.0.1:4111) + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the binding is read at module scope as a top-level const, so the value is captured before workerd attaches bindings and the head falls back to the serving request \u2014 the canonical href reads http://127.0.0.1:8788/d/share-e2e-figures instead of the absolute literal",
            "the accessor is swapped from process.env to env but left at the SAME top-level const position \u2014 a no-op change that leaves the module-evaluation-time freeze in place",
            "PUBLIC_DOCS_ORIGIN is hardcoded as a literal inside unfurl.ts instead of read from the binding, so AC-3's fallback case cannot degrade and returns the absolute string with the binding absent",
            "the override branch is removed but deriveUnfurlMeta is given an empty servingOrigin, producing a canonical href of /d/share-e2e-figures with no origin at all"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "worker-with-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "Issue the FIRST request this Worker isolate has served: GET http://127.0.0.1:8788/d/share-e2e-figures with Accept: text/html",
                "Parse the raw HTML head for link rel=canonical href, meta og:url content and meta og:image content"
              ]
            },
            "end_state": {
              "must_observe": [
                "rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-figures`",
                "og:url content == `https://docs.holocrnlib.com/d/share-e2e-figures`",
                "og:image content begins with `https://docs.holocrnlib.com/d/share-e2e-figures/opengraph-image?v=`",
                "exactly 1 rel=canonical element in the document head"
              ],
              "must_not_observe": [
                "any head URL containing `127.0.0.1:8788`",
                "a canonical href of `/d/share-e2e-figures` with an empty origin prefix",
                "0 canonical elements in the head",
                "a PUBLIC_DOCS_ORIGIN literal appearing in any client-bundle asset served from /_next/"
              ]
            }
          },
          {
            "start_ref": "worker-with-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "Issue a SECOND GET http://127.0.0.1:8788/d/share-e2e-plain against the same WARM isolate",
                "Parse link rel=canonical href from the raw HTML"
              ]
            },
            "end_state": {
              "must_observe": [
                "rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-plain`",
                "the origin prefix is byte-identical to the prefix the cold first request produced \u2014 both the literal `https://docs.holocrnlib.com`"
              ],
              "must_not_observe": [
                "a canonical href containing 127.0.0.1:8788",
                "a canonical href carrying the previous request's token share-e2e-figures",
                "an empty href attribute"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-2",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the binding set WHEN the same document is fetched with a spoofed `Host: evil.example` and again with `X-Forwarded-Proto: javascript` THEN the head bytes are IDENTICAL to the unspoofed response \u2014 closing red-hat F-006's head-reflection exposure.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/canonical-origin.spec.ts",
      "test_function": "EDGE-005/head-is-invariant-under-host-spoofing",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/head-is-invariant-under-host-spoofing\"",
      "test_tier": "e2e",
      "verification_service": "Built vinext Worker on real workerd at 127.0.0.1:8788 fronting the real Hono origin over real Postgres",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-005/head-is-invariant-under-host-spoofing",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Built vinext Worker on real workerd + real Hono origin + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "page.tsx:138-143 still reflects the request host header verbatim, so the spoofed request returns a canonical href of http://evil.example/d/share-e2e-figures",
            "x-forwarded-proto is still echoed into the scheme, so the head emits javascript:// as a URL scheme",
            "the binding read is removed entirely and the head is left static and hardcoded, which passes this invariance check while breaking AC-3's fallback case"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "worker-with-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/share-e2e-figures with no extra headers; capture the head block",
                "GET the same with Host: evil.example; capture the head block",
                "Compare the two head blocks byte for byte"
              ]
            },
            "end_state": {
              "must_observe": [
                "the 2 captured head blocks are byte-identical",
                "the spoofed response's rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-figures`",
                "the spoofed response status == 200"
              ],
              "must_not_observe": [
                "the string `evil.example` anywhere in the spoofed response body",
                "0 canonical elements in the spoofed response",
                "a difference of 1 or more bytes between the two head blocks"
              ]
            }
          },
          {
            "start_ref": "worker-with-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET /d/share-e2e-figures with X-Forwarded-Proto: javascript",
                "Extract every absolute URL from the head"
              ]
            },
            "end_state": {
              "must_observe": [
                "every head URL begins with the 8-character scheme prefix `https://`",
                "rel=canonical href == `https://docs.holocrnlib.com/d/share-e2e-figures`"
              ],
              "must_not_observe": [
                "the substring `javascript:` anywhere in the head",
                "0 head URLs extracted",
                "an empty canonical href"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the binding ABSENT WHEN `/d/share-e2e-figures` is fetched THEN `rel=canonical` degrades to the SERVING request `http://127.0.0.1:8788/d/share-e2e-figures` \u2014 proving the value is genuinely read from the binding and is not a hardcoded literal.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-06/canonical-origin.spec.ts",
      "test_function": "EDGE-005/absent-binding-falls-back-to-the-serving-request",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/absent-binding-falls-back-to-the-serving-request\"",
      "test_tier": "e2e",
      "verification_service": "Built vinext Worker on real workerd started WITHOUT the PUBLIC_DOCS_ORIGIN line, fronting the real Hono origin",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-005/absent-binding-falls-back-to-the-serving-request",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Built vinext Worker on real workerd (binding omitted) + real Hono origin + real Postgres",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the absolute origin is HARDCODED in unfurl.ts rather than read from the binding, so the canonical href stays https://docs.holocrnlib.com/... even with the binding omitted \u2014 the static-value tell",
            "the fallback produces an empty origin, yielding a relative canonical href of /d/share-e2e-figures",
            "the missing binding is treated as fatal and the route answers 502 instead of degrading"
          ]
        },
        "evidence": {
          "artifact_type": "api_response",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "worker-without-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "GET http://127.0.0.1:8788/d/share-e2e-figures with Accept: text/html",
                "Extract link rel=canonical href"
              ]
            },
            "end_state": {
              "must_observe": [
                "response status == 200",
                "rel=canonical href == `http://127.0.0.1:8788/d/share-e2e-figures`",
                "exactly 1 canonical element in the head"
              ],
              "must_not_observe": [
                "a canonical href of https://docs.holocrnlib.com/d/share-e2e-figures while the binding is absent",
                "a relative canonical href with no origin",
                "status 502 or an empty body of 0 bytes"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "description": "GIVEN the four sprint-04 head specs re-pointed at the absolute literal WHEN each runs against the bound harness THEN all four pass with no assertion weakened \u2014 discharging the deviations sprints 03, 04 and 05 each deferred to this sprint.",
      "flow_ref": null,
      "test_file": "packages/web/e2e/sprint-04/opengraph-metadata.spec.ts",
      "test_function": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\"",
      "test_tier": "e2e",
      "verification_service": "Managed harness `pnpm e2e:web` topology \u2014 real Postgres, real Hono origin, built vinext Worker on real workerd with the run-scoped .dev.vars carrying PUBLIC_DOCS_ORIGIN",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "unit_test_justified": null,
      "scenario": {
        "id": "EDGE-005/sprint-04-head-specs-assert-the-absolute-literal",
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "Managed harness: real Postgres + real Hono origin + built vinext Worker on real workerd",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the spec's PAGE_URL is left derived from resolveWorkerBaseUrl() while the binding is set, so the equality assertion compares the harness origin against the absolute literal and fails",
            "the equality assertion is weakened to a substring or expect.any to absorb the change \u2014 an assertion-strength regression, not a discharge",
            "og-card-variants.spec.ts keeps deriving its fetch target from the head and tries to fetch https://docs.holocrnlib.com/... from the local harness, producing a network error rather than an image",
            "the four specs are deleted or skipped instead of re-pointed"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "worker-with-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "Run the sprint-04 opengraph-metadata spec by its own flow-id grep against the bound harness",
                "Read the asserted og:url and rel=canonical values from the raw HTML head"
              ]
            },
            "end_state": {
              "must_observe": [
                "the spec run reports `1 passed`",
                "og:url == `https://docs.holocrnlib.com/d/share-e2e-figures`",
                "rel=canonical == `https://docs.holocrnlib.com/d/share-e2e-figures`",
                "twitter:card content == `summary_large_image`"
              ],
              "must_not_observe": [
                "`0 passed` or any skipped test in the run",
                "an og:url containing 127.0.0.1",
                "a test.skip( or test.fixme( token anywhere in the four re-pointed specs"
              ]
            }
          },
          {
            "start_ref": "worker-with-canonical-binding",
            "action": {
              "actor": "api_client",
              "steps": [
                "Run the sprint-04 og-card-variants spec by its own flow-id grep",
                "Observe that the card URL parsed from og:image is re-rooted onto the serving base before it is fetched"
              ]
            },
            "end_state": {
              "must_observe": [
                "the spec run reports `1 passed`",
                "the fetched card response status == 200",
                "the fetched card content-type == `image/png`",
                "the asserted og:image string begins with `https://docs.holocrnlib.com/d/`"
              ],
              "must_not_observe": [
                "a fetch attempt whose target host is docs.holocrnlib.com",
                "a card response of 0 bytes",
                "a network error or DNS failure in the run log"
              ]
            }
          }
        ]
      },
      "maps_to_ac": null
    },
    {
      "id": "TC-1",
      "type": "test_criterion",
      "description": "env.server.ts exports getPublicDocsOrigin() reading bindings().PUBLIC_DOCS_ORIGIN inside the function body, and unfurl.ts contains zero module-scope environment reads.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/canonical-origin-is-request-scoped\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "The first request served by a cold isolate already carries the absolute canonical origin \u2014 the binding is not lost to module-evaluation ordering.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/canonical-origin-is-request-scoped\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "Head bytes are identical across unspoofed, Host: evil.example and X-Forwarded-Proto: javascript requests for the same token.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/head-is-invariant-under-host-spoofing\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "With the binding omitted the canonical href is the serving origin, never the absolute literal and never a relative path.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-06/canonical-origin.spec.ts --project=chromium --grep \"EDGE-005/absent-binding-falls-back-to-the-serving-request\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "sprint-04 opengraph-metadata.spec.ts passes with og:url and rel=canonical asserted equal to the absolute literal.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "sprint-04 unfurl-head.spec.ts passes with its head-origin assertions re-pointed and their strength unchanged.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"UC-READ-03\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "sprint-04 og-card-variants.spec.ts passes, fetching the card at the serving base while asserting the absolute host as a string.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/og-card-variants.spec.ts --project=chromium --grep \"UC-READ-03\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "sprint-04 opengraph-image-route.spec.ts passes with its derived card fetches re-rooted onto the serving base.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-image-route.spec.ts --project=chromium --grep \"UC-READ-03\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "The governed surface and coldboot checkers both PASS on the new spec.",
      "maps_to_ac": "AC-1",
      "verify": "python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-06/canonical-origin.spec.ts --policy .spec/e2e-policy/surface.json --governed"
    }
  ]
}
-->

## Amendments (cycle 1, 2026-09-12 — probe-confirmed by nextjs-reviewer)

**AC-2 — Host-spoof invariance is blocked in `packages/web/proxy.ts`, outside this task's write set.** The reviewer reproduced live: spoofed-Host fetch → 502 vs 200, root cause at `proxy.ts:110-111` (cache key built from `new URL(request.url).origin` — host-derived key fragmentation) and `:170` (fill via `fetch(request.url)` — spoofed host makes workerd classify the fetch remote → 502 before the head is derived). The in-scope head work is correct (the bound head no longer derives from `requestOrigin`; the `X-Forwarded-Proto` sub-case targets that path; genuine pre-impl RED at `red/ac2.bound.preimpl.log`). Replacement criterion: AC-2 turns green as written once the in-flight **FIX-EDGE-006-1** pins the fill and cache key to the serving origin — the spec is already the correct oracle and is not modified. Fix and proof land with FIX-EDGE-006-1's real-edge verification.

## Correction (GATE06-AMEND cycle 4, 2026-09-12)

This task's WRITE-ALLOWED modified a file that already existed at sprint planning time (packages/web/e2e/sprint-04/opengraph-metadata.spec.ts, unfurl-head.spec.ts, og-card-variants.spec.ts, opengraph-image-route.spec.ts), which its own REQUIREMENT-CONTRACT never declared in `supersedes`. `flow_coverage_check.py --task-plan` correctly flagged this as `SUPERSEDE_UNDECLARED` when GATE06-AMEND's cycle-4 reconstruction script checked existence against SPRINT.md's own `planned_from_source_sha` rather than inferring from current disk state. The `supersedes` field above has been added retroactively to close the finding; no behavior, code, or acceptance criterion in this task changes.
