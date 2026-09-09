# TASK: READ03-001 — The unfurl head: generateMetadata on /d/[token] plus one pure derivation module (og/twitter set, sentence-bounded description, versioned og:image URL, shared hero nomination)

> **Sprint:** [sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened](./SPRINT.md)
> **Agent:** — · **Type:** FEATURE · **Points:** 3 · **Wave:** B
> **Status:** ✅ Completed
>
> **Commit:** a6b3f55f1022e228e76d6106c49e5ff4913a76cc (merged to main in 67685482, cycle 1 APPROVED)
> **Assignee:** nextjs-implementer · **Priority:** P0 · **Proposed by:** nextjs-planner
> **TDD_MODE:** red_first · **RED_GREEN_REQUIRED:** yes

## What this does

Give /d/[token] a derived unfurl head: one pure module (deriveUnfurlMeta in lib/public-reader/unfurl.ts) plus export async function generateMetadata reusing the page's single origin fetch, emitting exactly-once og:title/og:description/og:image/og:type/og:url + canonical + the twitter set, with a sentence-bounded description and a versioned composed og:image URL.

## Why

A Slackbot fetch of any seeded public token returns a head whose og:title is that document's title verbatim (differing across tokens, mcp- document 10 included), whose og:description is 60-200 characters of real opening prose trimmed at a sentence boundary and never the title, whose article:published_time is byte-equal to the page's <time datetime>, whose og:image is /d/<token>/opengraph-image?v=<updatedAt> with the version key equal to the origin's projected updatedAt, where every og/twitter tag appears exactly once, and where document 11's hostile corpus appears nowhere in the head — all with zero client JavaScript on the path.

## How to verify

- **tests:** `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001"` — exits 0 against the running trunk stack (seed reset; origin on 4111; built Worker on 8788 — externally started)
- **RED evidence:** `with the Worker rebuilt at pre-task HEAD, run the spec and capture the failure on 0 og:title meta elements before any implementation edit` — non-zero exit naming the absent og metadata
- **typecheck:** `pnpm --filter @holocron/web typecheck` — exit 0
- **lint:** `pnpm --filter @holocron/web lint` — exit 0
- **golden:** `pnpm --filter @holocron/web test:golden` — exit 0 — the document-body golden corpus must not regress through the import switch
- **surface:** `python3 ~/Projects/brain/tools/e2e-surface/e2e_surface_check.py --test packages/web/e2e/sprint-04/unfurl-head.spec.ts --policy .spec/e2e-policy/surface.json --governed` — surface_ok=true, exit 0

## Scope

**WRITE-ALLOWED:**

- `packages/web/app/(public)/d/[token]/page.tsx (MODIFY)`
- `packages/web/lib/public-reader/unfurl.ts (NEW)`
- `packages/web/lib/document-body/ (NEW)`
- `packages/web/components/organisms/DocumentBody.tsx (MODIFY)`
- `packages/web/e2e/sprint-04/unfurl-head.spec.ts (NEW)`
- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts`
- `packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts`

**WRITE-PROHIBITED:**

- `packages/web/e2e/document-body-golden.spec.ts and packages/web/e2e/golden/** — the landed golden corpus is the guard, never an edit site`
- `packages/web/app/(public)/d/[token]/opengraph-image* — READ03-004's route (wave C)`
- `packages/web/e2e/sprint-04/opengraph-metadata.spec.ts and packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts — READ03-005's locked-flow specs (wave D)`
- `packages/platform/** — PLAT-010/PLAT-011 own the origin projection and the fixture retitles`
- `.spec/scenarios/** and .spec/prds/**/human-flows.json — locked inputs`

**SUPERSEDES:** — (none)

<details>
<summary>▸ Full agent specification (TASK-TEMPLATE v5.2 — required reading for implementer + reviewer)</summary>

## CRITICAL CONSTRAINTS (Never tier)

- MUST: MUST reuse the page's ONE origin fetch: generateMetadata and the page component share a single fetchOriginArticle pass per request — never a second privileged hop for the head.
- MUST: MUST extract DocumentBody's resolveAssetSrc verbatim into packages/web/lib/document-body/ and import it from BOTH the page renderer and deriveUnfurlMeta, so hero nomination resolves exactly as the body's img src does — one pass, not two.
- MUST: MUST trim og:description at a sentence boundary inside a 60-200 character window — never mid-word, never equal to the title, never a placeholder.
- MUST: MUST key the og:image URL's ?v= on the origin updatedAt (PLAT-010) and leave the PUBLIC_DOCS_ORIGIN override seam present but empty until Sprint 06; canonical og:url derives from the serving request (harness origin http://127.0.0.1:8788).
- NEVER: NEVER add 'use client', hooks, or any client island anywhere on the metadata path — the head is derived server-side in the built Worker only.
- NEVER: NEVER emit a raw /assets/<id> address or an empty og:image — og:image is always the composed versioned card URL (the route itself is READ03-004's, wave C).
- NEVER: NEVER let hostile-corpus payloads reach the head; document 11's body contributes zero occurrences of 'alert(' to any emitted head.
- STRICTLY: Only the five write_allowed paths; the landed document-body golden corpus is the guard for the DocumentBody import switch, never an edit site.
- STRICTLY: No new vitest file this sprint: packages/web/e2e/sprint-04/unfurl-head.spec.ts is this task's only new test and every AC verifies through it with a --grep token.
- STRICTLY: STRICTLY: the two locked-flow specs (opengraph-metadata.spec.ts, no-figure-unfurl.spec.ts) appear in write_allowed only because this task's ACs are flow-bound to them — READ03-005 owns their authorship; this task never weakens their assertions (any assertion change lands via READ03-005).

## SPECIFICATION

**Objective:** Give /d/[token] a derived unfurl head: one pure module (deriveUnfurlMeta in lib/public-reader/unfurl.ts) plus export async function generateMetadata reusing the page's single origin fetch, emitting exactly-once og:title/og:description/og:image/og:type/og:url + canonical + the twitter set, with a sentence-bounded description and a versioned composed og:image URL.

**Success state:** A Slackbot fetch of any seeded public token returns a head whose og:title is that document's title verbatim (differing across tokens, mcp- document 10 included), whose og:description is 60-200 characters of real opening prose trimmed at a sentence boundary and never the title, whose article:published_time is byte-equal to the page's <time datetime>, whose og:image is /d/<token>/opengraph-image?v=<updatedAt> with the version key equal to the origin's projected updatedAt, where every og/twitter tag appears exactly once, and where document 11's hostile corpus appears nowhere in the head — all with zero client JavaScript on the path.

## CAPABILITY CHAIN

- **Touches:** CAP-EDGE-01
- **Provides:** ["web.unfurl.deriveUnfurlMeta — packages/web/lib/public-reader/unfurl.ts, the one pure head derivation: og:title verbatim, sentence-bounded 60-200 description, versioned composed og:image URL keyed on updatedAt, hero nomination, canonical URL with an empty PUBLIC_DOCS_ORIGIN override seam", "web.unfurl.generateMetadata — the exported async generateMetadata on packages/web/app/(public)/d/[token]/page.tsx, reusing the page's ONE origin fetch", "web.document-body.shared-asset-resolution — packages/web/lib/document-body/, the extracted resolveAssetSrc imported by BOTH DocumentBody and deriveUnfurlMeta so the page renderer and the unfurl share ONE pass"]
- **Consumes:** ["platform:article-doc.updatedAt (PLAT-010) — the immutable freshness key for the ?v= card URL", "fixture:unfurl-titles (PLAT-011) — the locked scenario title literals", "web:document-body-renderer — whose asset pass is extracted, never duplicated"]
- **Boundary contracts:

- The unfurl head is DERIVED per token from the one origin fetch — og:title is documents.title verbatim, never a site-wide default or static template; a second token must yield a second title
- Hostile-corpus payloads (document 11's body) never reach the head: og:description derives from prose only and 'alert(' occurs zero times in any emitted head
- The head emits exactly-once og:title/og:description/og:image; og:image is always the composed /d/<token>/opengraph-image?v=<updatedAt> URL, never a raw /assets/ address and never empty; article:published_time is byte-equal to the page's own <time datetime> instant

## FIXTURES (shared seed map)

```json
{
  "seeded_figures_doc": {
    "description": "Document 12 at token share-e2e-figures, retitled by PLAT-011 to 'Edge Inference Cost Curves' with its five-figure body byte-identical (opening prose line beginning 'This seeded article verifies'), its updatedAt projected through the origin ArticleDoc JSON by PLAT-010, served by the built Worker on http://127.0.0.1:8788 and the Hono origin on http://127.0.0.1:4111 after `pnpm seed:e2e --reset`",
    "seed_method": "cli",
    "records": [
      "`pnpm seed:e2e --json` reports \"documents\": 18 and lists share-e2e-figures",
      "origin JSON .updatedAt prints an ISO-8601 instant beginning 20",
      "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-figures` prints 200"
    ]
  },
  "seeded_plain_doc": {
    "description": "Document 11 at token share-e2e-plain, retitled by PLAT-011 to 'Usage-based billing rollout', body byte-identical including the WEB-005 hostile-markdown section and the zero-figure contract; canonical opening line 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.' (80 chars)",
    "seed_method": "cli",
    "records": [
      "`curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'` prints 0",
      "origin JSON carries 'E2E Hostile Markdown Fixture'"
    ]
  },
  "seeded_mcp_doc10": {
    "description": "Document 10 at token mcp-00000000-0000-4000-8000-b0000000000a, titled 'E2E Document 10 (libraries)' — a second public token whose title differs from both unfurl fixtures; the derivation control a site-wide default cannot satisfy",
    "seed_method": "cli",
    "records": [
      "Worker answers 200; page renders 'E2E Document 10 (libraries)'"
    ]
  },
  "neverminted_token": {
    "description": "A grammar-valid token with no document row (share-e2e-neverminted) — the origin-404 branch; the Worker answers the framework withdrawn state at HTTP 404 and the head must fabricate nothing",
    "seed_method": "cli",
    "records": [
      "origin 404; Worker 404"
    ]
  }
}
```

## ACCEPTANCE CRITERIA (TDD beads)

### AC-1: The figures document's head carries the complete derived og and twitter set, exactly once each

**GIVEN:** GIVEN the seeded figures document (PLAT-011 title, PLAT-010 updatedAt) served by the built Worker
**WHEN:** WHEN a crawler fetches /d/share-e2e-figures with a Slackbot user-agent and the locked flow spec plays back
**THEN:** THEN the head carries exactly one each of og:title ('Edge Inference Cost Curves'), og:description (60-200 chars of real opening prose), og:type=article, og:image, og:url, twitter:card=summary_large_image, twitter:title, twitter:description.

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
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "generateMetadata is absent so the raw HTML carries zero og:title meta elements — the sprint's observed red baseline",
      "the head is a static site-wide template with a hardcoded title/description rather than derived from the fetched document",
      "the description falls back to a hardcoded placeholder string instead of the document's markdown-stripped opening prose"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get('http://127.0.0.1:8788/d/share-e2e-figures') with header user-agent 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'",
          "Parse the raw response head's meta tags",
          "Count every og:* and twitter:* tag"
        ]
      },
      "end_state": {
        "must_observe": [
          "response status is 200",
          "og:title count is exactly 1 and its content equals 'Edge Inference Cost Curves'",
          "og:description count is exactly 1, its length is between 60 and 200, and it contains 'This seeded article verifies'",
          "og:type content is 'article'; twitter:card content is 'summary_large_image'; twitter:title and twitter:description counts are each exactly 1"
        ],
        "must_not_observe": [
          "0 og:title meta elements — the pre-sprint head",
          "an og:description equal to the title string or to any site-wide placeholder",
          "2 or more og:title tags (double emission)"
        ]
      }
    }
  ]
}
```

### AC-2: The no-figures document still unfurls with real prose, never the title

**GIVEN:** GIVEN the seeded plain document (zero figures, hostile corpus inside)
**WHEN:** WHEN the locked edge-flow spec plays back
**THEN:** THEN og:title reads 'Usage-based billing rollout' and og:description is at least 60 characters beginning 'Seeded e2e document #11', not equal to the title.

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
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the head is a hardcoded site-wide default, so every token repeats the figures document's title",
      "og:title is sourced from a static template file rather than the fetched documents.title row",
      "the plain document's description is stubbed to the title string, the exact anti-pattern the locked edge scenario bans"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_mcp_doc10",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get the mcp- document-10 token with the Slackbot user-agent",
          "Read og:title from the raw head"
        ]
      },
      "end_state": {
        "must_observe": [
          "og:title content equals 'E2E Document 10 (libraries)'",
          "the fetched og:title differs from 'Edge Inference Cost Curves'"
        ],
        "must_not_observe": [
          "an og:title repeating 'Edge Inference Cost Curves' — the site-wide-default signature",
          "an empty og:title content value"
        ]
      }
    },
    {
      "start_ref": "seeded_plain_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get /d/share-e2e-plain with the Slackbot user-agent",
          "Read og:title and og:description from the raw head"
        ]
      },
      "end_state": {
        "must_observe": [
          "og:title content equals 'Usage-based billing rollout'",
          "og:description length is >= 60 and the description begins 'Seeded e2e document #11'",
          "og:description is not equal to the og:title string"
        ],
        "must_not_observe": [
          "a description equal to the title (the title-repeat stub)",
          "a description shorter than 60 characters",
          "the empty/start signature (0 matches / absent element)"
        ]
      }
    }
  ]
}
```

### AC-3: og:image is the versioned composed card URL; article:published_time shares the page's clock

**GIVEN:** GIVEN the figures document with updatedAt projected through the origin ArticleDoc
**WHEN:** WHEN the locked flow spec reads og:image, og:url, canonical and article:published_time and compares them with the origin JSON and the page's own <time datetime>
**THEN:** THEN og:image matches /d/share-e2e-figures/opengraph-image?v=<updatedAt>, og:url and rel=canonical are the absolute page URL, and article:published_time is byte-equal to the page's <time datetime>.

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
  "primary": false,
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "og:image is emitted as the raw first-asset /assets/<id> address instead of the composed versioned card URL",
      "the ?v= key is empty or a constant, so an edited document would keep advertising a stale card URL",
      "article:published_time is derived by a second clock that drifts from the page's <time datetime> instant"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_figures_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get /d/share-e2e-figures with the Slackbot user-agent; read og:image, og:url, rel=canonical, article:published_time and the page's own <time datetime>",
          "request.get the origin JSON with Accept: application/json; read .updatedAt"
        ]
      },
      "end_state": {
        "must_observe": [
          "og:image is an absolute URL beginning 'http://127.0.0.1:8788/d/share-e2e-figures/opengraph-image?v=' with a non-empty version key",
          "the og:image version key equals the origin JSON's updatedAt string",
          "og:url content and the rel=canonical href both equal 'http://127.0.0.1:8788/d/share-e2e-figures'",
          "article:published_time is byte-equal to the page's <time datetime> attribute value"
        ],
        "must_not_observe": [
          "an og:image value containing '/assets/' — the raw-asset signature",
          "an empty or missing ?v= version key",
          "an og:image value that is a relative URL"
        ]
      }
    }
  ]
}
```

### AC-4: The hostile corpus never reaches the head

**GIVEN:** GIVEN the plain document whose body embeds the WEB-005 hostile-markdown payloads
**WHEN:** WHEN the locked edge-flow spec scans the raw head
**THEN:** THEN it contains 0 occurrences of 'alert(' while og:title and a >=60-char og:description are both present.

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
  "tier": "visible",
  "test_tier": "e2e",
  "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
  "topology": "single-node",
  "negative_control": {
    "would_fail_if": [
      "the description is derived from the raw markdown including the hostile section, leaking 'alert(' payloads into meta content",
      "the derivation skips markdown-stripping and copies the first body line verbatim including markup",
      "the head emission path bypasses the sanitising derivation and interpolates raw body text",
      "a static or hardcoded shell would pass every assertion unchanged"
    ]
  },
  "evidence": {
    "artifact_type": "stdout",
    "required_capture": true
  },
  "cases": [
    {
      "start_ref": "seeded_plain_doc",
      "action": {
        "actor": "api_client",
        "steps": [
          "request.get /d/share-e2e-plain with the Slackbot user-agent",
          "Scan the entire raw response head for 'alert(' and script/event-handler payloads",
          "Read og:title and og:description"
        ]
      },
      "end_state": {
        "must_observe": [
          "the raw head contains exactly 0 occurrences of 'alert('",
          "og:title content equals 'Usage-based billing rollout'",
          "og:description is present with length >= 60"
        ],
        "must_not_observe": [
          "1 or more 'alert(' occurrences in the head",
          "a <script> fragment inside any meta tag content",
          "an absent og:description on the hostile-corpus document",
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
| TC-1 | On /d/share-e2e-figures each of og:title, og:description, og:image, og:url, twitter:card, twitter:title, twitter:description occurs exactly once, and og:type content is 'article'. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 the figures head carries the complet` |
| TC-2 | og:description length is within 60-200, contains 'This seeded article verifies', and equals neither the title string nor any site-wide placeholder. | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 the figures head carries the complet` |
| TC-3 | The mcp- document-10 token's og:title is 'E2E Document 10 (libraries)', differing from the figures document's og:title. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 the head is derived per token not si` |
| TC-4 | The plain document's og:title is 'Usage-based billing rollout' and its og:description begins 'Seeded e2e document #11', has length >= 60, and is not equal to the title. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 the head is derived per token not si` |
| TC-5 | og:image is an absolute URL matching /d/share-e2e-figures/opengraph-image?v= with a non-empty version key equal to the origin's updatedAt, and contains no '/assets/' substring. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 og:image is the versioned card URL a` |
| TC-6 | article:published_time is byte-equal to the page's own <time datetime> attribute value over the same request. | AC-3 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 og:image is the versioned card URL a` |
| TC-7 | The plain document's raw head contains zero occurrences of 'alert(' while its og:title and >= 60-char og:description are both present. | AC-4 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 the hostile corpus never reaches the` |
| TC-8 | /d/share-e2e-neverminted answers 404 with zero og:title meta elements in the raw response. | AC-2 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 a never-minted token emits no unfurl` |
| TC-9 | The mcp- document-10 token's og:title is 'E2E Document 10 (libraries)' and a third token (share-e2e-neverminted) answers 404 with 0 og:title elements — derivation per token and no fabricated withdrawn head (unfurl-head.spec.ts). | AC-1 | `pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep "READ03-001 the head is derived per token not si` |

## READING LIST

- `packages/web/app/(public)/d/[token]/page.tsx`:45-150 — [PRIMARY PATTERN] the file gaining generateMetadata: the ONE origin fetch (fetchOriginArticle) and the pure mapper shape (publicReaderProps) the metadata export must reuse
- `packages/web/components/organisms/DocumentBody.tsx`:78-141 — resolveAssetSrc and the img override to extract verbatim into lib/document-body/; the import-switch site (MODIFY is the import line only)
- `packages/web/e2e/document-body-golden.spec.ts`:46-79, 131-185 — the landed golden corpus (with packages/web/e2e/golden/document-body/) that GUARDS the DocumentBody refactor — read before touching the renderer, never edit
- `.spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md`:148, 361-371 — the unfurl-card contract: composed card URL (never the raw asset), 60-200 description, first-figure hero via the same rewrite pass, token+updatedAt cache key
- `.spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/SPRINT.md`:gate steps 5-16 — the exact head literals, bands and parity rules this task's spec pins (steps 5, 6, 8, 9, 14)
- `packages/web/e2e/j-cold-forward.spec.ts`:85-107, 287-330 — countMeta/extractMetaContent raw-head crawl precedent — attribute-kind-aware (property vs name), order-tolerant; reuse in the new spec

## DESIGN

**References:**

- .spec/prds/web-client/10-technical-requirements/07-ui-infrastructure.md §The unfurl card (361-371) — composed card URL, description in meta never on the image, hero from the same rewrite pass (:148)
- .spec/prds/web-client/tasks/sprint-04-a-share-link-previews-as-a-research-write-up-before-it-is-opened/SPRINT.md — promotion notes: DECLARED DEVIATION on absolute-https/docs.holocrnlib.com literals until Sprint 06's PUBLIC_DOCS_ORIGIN cutover (assert the harness-origin absolute form)
- .spec/prds/web-client/design/build-plan.md (132-135) — the 1200x630 server-rendered card this head advertises

**Pattern:** One pure module, two consumers: deriveUnfurlMeta computes the whole head with zero I/O, and generateMetadata reuses fetchOriginArticle's single origin fetch and maps through it. og:title and the page h1 read documents.title — one source, not two; article:published_time and the page's <time datetime> read one instant. og:* serializes as property= and twitter:* as name= via first-class Next metadata fields (openGraph.article.publishedTime, openGraph.url, alternates.canonical); metadata.other emits name= and would break the property= grep. Next does NOT derive twitter:title/description from openGraph — both tag families are fed from the one derivation module's strings.

**Pattern source:** packages/web/app/(public)/d/[token]/page.tsx:101-130 (publicReaderProps — the pure-mapper-over-one-fetch precedent); publishedFrom cascade reused so og instant and <time datetime> are one source

**Anti-pattern:** Two derivation sites (generateMetadata vs publicReaderProps) independently computing title/publishedAt — a guaranteed drift; also metadata.other for article:published_time (wrong attribute kind for the property= grep).



## AGENT ASSIGNMENT

**Implementer:** nextjs-implementer — 

**Reviewer:** per sprint dispatch (a different specialist than the implementer)

## DEPENDENCIES

- **Depends on:** PLAT-010, PLAT-011
- **Blocks:** READ03-004, READ03-005

## CODING STANDARDS

- AGENTS.md §React & React Native Rules — server-component discipline; no client island on the metadata path
- /Users/justinrich/Projects/brain/docs/kanban/TASK-TEMPLATE.md — TDD micro-cycle + full scenario contract per behavioral AC
- .spec/e2e-policy/surface.json + coldboot.json — governed e2e authoring rules (no page.route/addInitScript/storageState path form/E2E_BASE_URL reassignment)

</details>

<!-- REQUIREMENT-CONTRACT v1 -->
<!--
{
  "version": "1",
  "task_id": "READ03-001",
  "tdd_mode": "red_first",
  "verification_policy": {
    "requires_tests": true,
    "requires_red_evidence": true,
    "requires_seeded_evidence": true
  },
  "fixtures": {
    "seeded_figures_doc": {
      "description": "Document 12 at token share-e2e-figures, retitled by PLAT-011 to 'Edge Inference Cost Curves' with its five-figure body byte-identical (opening prose line beginning 'This seeded article verifies'), its updatedAt projected through the origin ArticleDoc JSON by PLAT-010, served by the built Worker on http://127.0.0.1:8788 and the Hono origin on http://127.0.0.1:4111 after `pnpm seed:e2e --reset`",
      "seed_method": "cli",
      "records": [
        "`pnpm seed:e2e --json` reports \"documents\": 18 and lists share-e2e-figures",
        "origin JSON .updatedAt prints an ISO-8601 instant beginning 20",
        "`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8788/d/share-e2e-figures` prints 200"
      ]
    },
    "seeded_plain_doc": {
      "description": "Document 11 at token share-e2e-plain, retitled by PLAT-011 to 'Usage-based billing rollout', body byte-identical including the WEB-005 hostile-markdown section and the zero-figure contract; canonical opening line 'Seeded e2e document #11 in category competitive-analysis for Maestro Zero reads.' (80 chars)",
      "seed_method": "cli",
      "records": [
        "`curl -s http://127.0.0.1:8788/d/share-e2e-plain | grep -c '<img'` prints 0",
        "origin JSON carries 'E2E Hostile Markdown Fixture'"
      ]
    },
    "seeded_mcp_doc10": {
      "description": "Document 10 at token mcp-00000000-0000-4000-8000-b0000000000a, titled 'E2E Document 10 (libraries)' — a second public token whose title differs from both unfurl fixtures; the derivation control a site-wide default cannot satisfy",
      "seed_method": "cli",
      "records": [
        "Worker answers 200; page renders 'E2E Document 10 (libraries)'"
      ]
    },
    "neverminted_token": {
      "description": "A grammar-valid token with no document row (share-e2e-neverminted) — the origin-404 branch; the Worker answers the framework withdrawn state at HTTP 404 and the head must fabricate nothing",
      "seed_method": "cli",
      "records": [
        "origin 404; Worker 404"
      ]
    }
  },
  "requirements": [
    {
      "id": "AC-1",
      "type": "acceptance_criterion",
      "primary": false,
      "name": "The figures document's head carries the complete derived og and twitter set, exactly once each",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the seeded figures document (PLAT-011 title, PLAT-010 updatedAt) served by the built Worker WHEN WHEN a crawler fetches /d/share-e2e-figures with a Slackbot user-agent and the locked flow spec plays back THEN THEN the head carries exactly one each of og:title ('Edge Inference Cost Curves'), og:description (60-200 chars of real opening prose), og:type=article, og:image, og:url, twitter:card=summary_large_image, twitter:title, twitter:description.",
      "given": "GIVEN the seeded figures document (PLAT-011 title, PLAT-010 updatedAt) served by the built Worker",
      "when": "WHEN a crawler fetches /d/share-e2e-figures with a Slackbot user-agent and the locked flow spec plays back",
      "then": "THEN the head carries exactly one each of og:title ('Edge Inference Cost Curves'), og:description (60-200 chars of real opening prose), og:type=article, og:image, og:url, twitter:card=summary_large_image, twitter:title, twitter:description.",
      "flow_ref": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "test_file": "packages/web/e2e/sprint-04/opengraph-metadata.spec.ts",
      "test_function": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "generateMetadata is absent so the raw HTML carries zero og:title meta elements — the sprint's observed red baseline",
            "the head is a static site-wide template with a hardcoded title/description rather than derived from the fetched document",
            "the description falls back to a hardcoded placeholder string instead of the document's markdown-stripped opening prose"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get('http://127.0.0.1:8788/d/share-e2e-figures') with header user-agent 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)'",
                "Parse the raw response head's meta tags",
                "Count every og:* and twitter:* tag"
              ]
            },
            "end_state": {
              "must_observe": [
                "response status is 200",
                "og:title count is exactly 1 and its content equals 'Edge Inference Cost Curves'",
                "og:description count is exactly 1, its length is between 60 and 200, and it contains 'This seeded article verifies'",
                "og:type content is 'article'; twitter:card content is 'summary_large_image'; twitter:title and twitter:description counts are each exactly 1"
              ],
              "must_not_observe": [
                "0 og:title meta elements — the pre-sprint head",
                "an og:description equal to the title string or to any site-wide placeholder",
                "2 or more og:title tags (double emission)"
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
      "name": "The no-figures document still unfurls with real prose, never the title",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the seeded plain document (zero figures, hostile corpus inside) WHEN WHEN the locked edge-flow spec plays back THEN THEN og:title reads 'Usage-based billing rollout' and og:description is at least 60 characters beginning 'Seeded e2e document #11', not equal to the title.",
      "given": "GIVEN the seeded plain document (zero figures, hostile corpus inside)",
      "when": "WHEN the locked edge-flow spec plays back",
      "then": "THEN og:title reads 'Usage-based billing rollout' and og:description is at least 60 characters beginning 'Seeded e2e document #11', not equal to the title.",
      "flow_ref": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "test_file": "packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts",
      "test_function": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the head is a hardcoded site-wide default, so every token repeats the figures document's title",
            "og:title is sourced from a static template file rather than the fetched documents.title row",
            "the plain document's description is stubbed to the title string, the exact anti-pattern the locked edge scenario bans"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_mcp_doc10",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get the mcp- document-10 token with the Slackbot user-agent",
                "Read og:title from the raw head"
              ]
            },
            "end_state": {
              "must_observe": [
                "og:title content equals 'E2E Document 10 (libraries)'",
                "the fetched og:title differs from 'Edge Inference Cost Curves'"
              ],
              "must_not_observe": [
                "an og:title repeating 'Edge Inference Cost Curves' — the site-wide-default signature",
                "an empty og:title content value"
              ]
            }
          },
          {
            "start_ref": "seeded_plain_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-plain with the Slackbot user-agent",
                "Read og:title and og:description from the raw head"
              ]
            },
            "end_state": {
              "must_observe": [
                "og:title content equals 'Usage-based billing rollout'",
                "og:description length is >= 60 and the description begins 'Seeded e2e document #11'",
                "og:description is not equal to the og:title string"
              ],
              "must_not_observe": [
                "a description equal to the title (the title-repeat stub)",
                "a description shorter than 60 characters",
                "the empty/start signature (0 matches / absent element)"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-3",
      "type": "acceptance_criterion",
      "primary": false,
      "name": "og:image is the versioned composed card URL; article:published_time shares the page's clock",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the figures document with updatedAt projected through the origin ArticleDoc WHEN WHEN the locked flow spec reads og:image, og:url, canonical and article:published_time and compares them with the origin JSON and the page's own <time datetime> THEN THEN og:image matches /d/share-e2e-figures/opengraph-image?v=<updatedAt>, og:url and rel=canonical are the absolute page URL, and article:published_time is byte-equal to the page's <time datetime>.",
      "given": "GIVEN the figures document with updatedAt projected through the origin ArticleDoc",
      "when": "WHEN the locked flow spec reads og:image, og:url, canonical and article:published_time and compares them with the origin JSON and the page's own <time datetime>",
      "then": "THEN og:image matches /d/share-e2e-figures/opengraph-image?v=<updatedAt>, og:url and rel=canonical are the absolute page URL, and article:published_time is byte-equal to the page's <time datetime>.",
      "flow_ref": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "test_file": "packages/web/e2e/sprint-04/opengraph-metadata.spec.ts",
      "test_function": "UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/opengraph-metadata.spec.ts --project=chromium --grep \"UC-READ-03/a-shared-document-emits-complete-opengraph-and-twitter-card-metadata\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "og:image is emitted as the raw first-asset /assets/<id> address instead of the composed versioned card URL",
            "the ?v= key is empty or a constant, so an edited document would keep advertising a stale card URL",
            "article:published_time is derived by a second clock that drifts from the page's <time datetime> instant"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_figures_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-figures with the Slackbot user-agent; read og:image, og:url, rel=canonical, article:published_time and the page's own <time datetime>",
                "request.get the origin JSON with Accept: application/json; read .updatedAt"
              ]
            },
            "end_state": {
              "must_observe": [
                "og:image is an absolute URL beginning 'http://127.0.0.1:8788/d/share-e2e-figures/opengraph-image?v=' with a non-empty version key",
                "the og:image version key equals the origin JSON's updatedAt string",
                "og:url content and the rel=canonical href both equal 'http://127.0.0.1:8788/d/share-e2e-figures'",
                "article:published_time is byte-equal to the page's <time datetime> attribute value"
              ],
              "must_not_observe": [
                "an og:image value containing '/assets/' — the raw-asset signature",
                "an empty or missing ?v= version key",
                "an og:image value that is a relative URL"
              ]
            }
          }
        ]
      }
    },
    {
      "id": "AC-4",
      "type": "acceptance_criterion",
      "primary": false,
      "name": "The hostile corpus never reaches the head",
      "maps_to_ac": null,
      "description": "GIVEN GIVEN the plain document whose body embeds the WEB-005 hostile-markdown payloads WHEN WHEN the locked edge-flow spec scans the raw head THEN THEN it contains 0 occurrences of 'alert(' while og:title and a >=60-char og:description are both present.",
      "given": "GIVEN the plain document whose body embeds the WEB-005 hostile-markdown payloads",
      "when": "WHEN the locked edge-flow spec scans the raw head",
      "then": "THEN it contains 0 occurrences of 'alert(' while og:title and a >=60-char og:description are both present.",
      "flow_ref": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "test_file": "packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts",
      "test_function": "UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/no-figure-unfurl.spec.ts --project=chromium --grep \"UC-READ-03/a-document-with-no-figures-still-unfurls-as-something-worth-clicking\"",
      "test_tier": "e2e",
      "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
      "surface_policy": ".spec/e2e-policy/surface.json",
      "scenario": {
        "primary": false,
        "tier": "visible",
        "test_tier": "e2e",
        "verification_service": "the built vinext Worker (workerd) on 127.0.0.1:8788, the real Hono origin on 127.0.0.1:4111, seeded Postgres, and Chromium's Playwright request context",
        "topology": "single-node",
        "negative_control": {
          "would_fail_if": [
            "the description is derived from the raw markdown including the hostile section, leaking 'alert(' payloads into meta content",
            "the derivation skips markdown-stripping and copies the first body line verbatim including markup",
            "the head emission path bypasses the sanitising derivation and interpolates raw body text",
            "a static or hardcoded shell would pass every assertion unchanged"
          ]
        },
        "evidence": {
          "artifact_type": "stdout",
          "required_capture": true
        },
        "cases": [
          {
            "start_ref": "seeded_plain_doc",
            "action": {
              "actor": "api_client",
              "steps": [
                "request.get /d/share-e2e-plain with the Slackbot user-agent",
                "Scan the entire raw response head for 'alert(' and script/event-handler payloads",
                "Read og:title and og:description"
              ]
            },
            "end_state": {
              "must_observe": [
                "the raw head contains exactly 0 occurrences of 'alert('",
                "og:title content equals 'Usage-based billing rollout'",
                "og:description is present with length >= 60"
              ],
              "must_not_observe": [
                "1 or more 'alert(' occurrences in the head",
                "a <script> fragment inside any meta tag content",
                "an absent og:description on the hostile-corpus document",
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
      "description": "On /d/share-e2e-figures each of og:title, og:description, og:image, og:url, twitter:card, twitter:title, twitter:description occurs exactly once, and og:type content is 'article'.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 the figures head carries the complete derived og and twitter set\""
    },
    {
      "id": "TC-2",
      "type": "test_criterion",
      "description": "og:description length is within 60-200, contains 'This seeded article verifies', and equals neither the title string nor any site-wide placeholder.",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 the figures head carries the complete derived og and twitter set\""
    },
    {
      "id": "TC-3",
      "type": "test_criterion",
      "description": "The mcp- document-10 token's og:title is 'E2E Document 10 (libraries)', differing from the figures document's og:title.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 the head is derived per token not site-wide\""
    },
    {
      "id": "TC-4",
      "type": "test_criterion",
      "description": "The plain document's og:title is 'Usage-based billing rollout' and its og:description begins 'Seeded e2e document #11', has length >= 60, and is not equal to the title.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 the head is derived per token not site-wide\""
    },
    {
      "id": "TC-5",
      "type": "test_criterion",
      "description": "og:image is an absolute URL matching /d/share-e2e-figures/opengraph-image?v= with a non-empty version key equal to the origin's updatedAt, and contains no '/assets/' substring.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 og:image is the versioned card URL and published time matches the page clock\""
    },
    {
      "id": "TC-6",
      "type": "test_criterion",
      "description": "article:published_time is byte-equal to the page's own <time datetime> attribute value over the same request.",
      "maps_to_ac": "AC-3",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 og:image is the versioned card URL and published time matches the page clock\""
    },
    {
      "id": "TC-7",
      "type": "test_criterion",
      "description": "The plain document's raw head contains zero occurrences of 'alert(' while its og:title and >= 60-char og:description are both present.",
      "maps_to_ac": "AC-4",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 the hostile corpus never reaches the head\""
    },
    {
      "id": "TC-8",
      "type": "test_criterion",
      "description": "/d/share-e2e-neverminted answers 404 with zero og:title meta elements in the raw response.",
      "maps_to_ac": "AC-2",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 a never-minted token emits no unfurl head\""
    },
    {
      "id": "TC-9",
      "type": "test_criterion",
      "description": "The mcp- document-10 token's og:title is 'E2E Document 10 (libraries)' and a third token (share-e2e-neverminted) answers 404 with 0 og:title elements — derivation per token and no fabricated withdrawn head (unfurl-head.spec.ts).",
      "maps_to_ac": "AC-1",
      "verify": "pnpm --filter @holocron/web exec playwright test packages/web/e2e/sprint-04/unfurl-head.spec.ts --project=chromium --grep \"READ03-001 the head is derived per token not site-wide\""
    }
  ]
}
-->
